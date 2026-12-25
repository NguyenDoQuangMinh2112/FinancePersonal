import { z } from 'zod';
import { dateOnlySchema } from '@finmate/contracts';
import type { AccountsService } from '../../accounts/accounts.service';
import type { CategoriesService } from '../../categories/categories.service';
import { resolveCategoryId, resolveAccountId } from '../category-account-resolver';
import { formatDateVi } from './format';
import {
  defineTool,
  ToolError,
  type AnyToolDefinition,
  type TransactionProposalDraft,
} from './types';

export interface ProposeTransactionToolDeps {
  accounts: Pick<AccountsService, 'list'>;
  categories: Pick<CategoriesService, 'list'>;
}

const itemSchema = z.object({
  type: z.enum(['INCOME', 'EXPENSE']),
  amount: z.number().positive().max(1_000_000_000_000).describe('VND nguyên, ví dụ 450000.'),
  transactionDate: dateOnlySchema.describe('YYYY-MM-DD'),
  description: z.string().trim().min(1).max(200).optional().describe('Mô tả ngắn.'),
  categoryName: z.string().trim().min(1).max(60).optional().describe('Tên danh mục gợi ý.'),
  accountName: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .optional()
    .describe('Tài khoản, chỉ khi người dùng nêu rõ hoặc có trong ghi nhớ.'),
});
type ProposalItem = z.infer<typeof itemSchema>;

/** Named or default account + per-item category, or a ToolError the model/user can act on. */
async function buildProposalDrafts(
  deps: ProposeTransactionToolDeps,
  userId: string,
  items: ProposalItem[],
): Promise<TransactionProposalDraft[]> {
  const { data: accounts } = await deps.accounts.list(userId, { includeArchived: false });
  if (accounts.length === 0) {
    throw new ToolError(
      'Người dùng chưa có tài khoản đang hoạt động. Hãy tạo tài khoản trước khi ghi giao dịch.',
    );
  }
  const { data: categories } = await deps.categories.list(userId, { includeArchived: false });
  return items.map((item) => {
    const accountId = resolveAccountId(accounts, item.accountName)!;
    const categoryId = resolveCategoryId(categories, item.type, item.categoryName);
    if (!categoryId) {
      throw new ToolError(
        'Người dùng chưa có danh mục phù hợp cho khoản này. Hãy tạo danh mục trước khi ghi giao dịch.',
      );
    }
    const amount = Math.round(item.amount);
    const description =
      item.description?.trim() || (item.type === 'EXPENSE' ? 'Khoản chi' : 'Khoản thu');
    const payload = {
      type: item.type,
      amount: String(amount),
      categoryId,
      accountId,
      transactionDate: item.transactionDate,
      description: description.slice(0, 200),
    };
    const summaryVi = `${item.type === 'EXPENSE' ? 'Chi' : 'Thu'} ${new Intl.NumberFormat(
      'vi-VN',
    ).format(amount)}đ — ${payload.description} (${formatDateVi(item.transactionDate)})`;
    return { actionType: 'create_transaction' as const, summaryVi, payload };
  });
}

/**
 * L2 tool: NEVER writes a transaction. It only returns a proposal draft that
 * the orchestrator persists as a PENDING `AiActionProposal` (TTL 15m, hash,
 * atomic single-approve guard) and the user must explicitly approve in the UI.
 */
export function createProposeTransactionTool(deps: ProposeTransactionToolDeps): AnyToolDefinition {
  return defineTool({
    name: 'propose_transaction',
    description: 'Đề xuất ghi MỘT khoản thu/chi có số tiền; người dùng bấm Lưu mới ghi vào sổ.',
    inputSchema: itemSchema,
    level: 'L2',
    statusMessage: 'Milo đang chuẩn bị đề xuất giao dịch...',
    async execute(args, ctx) {
      const [draft] = await buildProposalDrafts(deps, ctx.userId, [args]);
      if (!draft) throw new ToolError('Không tạo được đề xuất giao dịch.');
      const { summaryVi, payload } = draft;
      return {
        content: JSON.stringify({
          status: 'PROPOSED',
          note: 'Đây chỉ là đề xuất đang chờ người dùng duyệt, chưa phải giao dịch thật.',
          summaryVi,
          payload,
        }),
        fallbackText: `Mình đã chuẩn bị đề xuất: ${summaryVi}. Bạn kiểm tra rồi bấm Lưu nhé!`,
        suggestedMood: 'saving',
        proposal: { actionType: 'create_transaction', summaryVi, payload },
      };
    },
  });
}

/**
 * L2 batch: "ăn trưa 30k, uống nước 35k, mua rau 23k" in one message. Still NEVER
 * writes: every item becomes its own PENDING proposal the user approves one by one.
 */
export function createProposeTransactionsTool(deps: ProposeTransactionToolDeps): AnyToolDefinition {
  return defineTool({
    name: 'propose_transactions',
    description:
      'Đề xuất ghi TỪ 2 khoản thu/chi trong cùng tin nhắn, mỗi khoản một mục; người dùng duyệt từng khoản.',
    inputSchema: z.object({
      items: z.array(itemSchema).min(2).max(10),
    }),
    level: 'L2',
    statusMessage: 'Milo đang chuẩn bị các đề xuất giao dịch...',
    async execute(args, ctx) {
      const proposals = await buildProposalDrafts(deps, ctx.userId, args.items);
      const totals = { EXPENSE: 0n, INCOME: 0n };
      for (const proposal of proposals)
        totals[proposal.payload.type] += BigInt(proposal.payload.amount);
      const format = (value: bigint) => `${new Intl.NumberFormat('vi-VN').format(value)}đ`;
      const totalLine = [
        totals.EXPENSE > 0n ? `tổng chi ${format(totals.EXPENSE)}` : null,
        totals.INCOME > 0n ? `tổng thu ${format(totals.INCOME)}` : null,
      ]
        .filter(Boolean)
        .join(', ');
      return {
        content: JSON.stringify({
          status: 'PROPOSED',
          note: 'Đây chỉ là các đề xuất đang chờ người dùng duyệt, chưa phải giao dịch thật.',
          proposals: proposals.map(({ summaryVi, payload }) => ({ summaryVi, payload })),
        }),
        fallbackText: `Mình đã tách thành ${proposals.length} khoản (${totalLine}):\n${proposals
          .map((proposal) => `• ${proposal.summaryVi}`)
          .join('\n')}\nBạn kiểm tra rồi bấm Lưu từng khoản, hoặc Lưu tất cả nhé!`,
        suggestedMood: 'saving',
        proposals,
      };
    },
  });
}
