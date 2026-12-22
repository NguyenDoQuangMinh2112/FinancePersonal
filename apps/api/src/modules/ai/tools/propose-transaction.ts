import { z } from 'zod';
import { dateOnlySchema } from '@finmate/contracts';
import type { AccountsService } from '../../accounts/accounts.service';
import type { CategoriesService } from '../../categories/categories.service';
import { resolveCategoryId, resolveDefaultAccountId } from '../category-account-resolver';
import { defineTool, ToolError, type AnyToolDefinition } from './types';

export interface ProposeTransactionToolDeps {
  accounts: Pick<AccountsService, 'list'>;
  categories: Pick<CategoriesService, 'list'>;
}

/**
 * L2 tool: NEVER writes a transaction. It only returns a proposal draft that
 * the orchestrator persists as a PENDING `AiActionProposal` (TTL 15m, hash,
 * atomic single-approve guard) and the user must explicitly approve in the UI.
 */
export function createProposeTransactionTool(
  deps: ProposeTransactionToolDeps,
): AnyToolDefinition {
  return defineTool({
    name: 'propose_transaction',
    description:
      'Đề xuất ghi một khoản thu/chi (L2) để người dùng tự kiểm tra và bấm Lưu/approve — KHÔNG tự ghi vào sổ. Dùng khi tin nhắn mô tả một giao dịch có số tiền và loại (INCOME/EXPENSE). Trả về đề xuất đang chờ duyệt (proposal).',
    inputSchema: z.object({
      type: z
        .enum(['INCOME', 'EXPENSE'])
        .describe('EXPENSE là khoản chi, INCOME là khoản thu.'),
      amount: z
        .number()
        .positive()
        .max(1_000_000_000_000)
        .describe('Số tiền VND nguyên (ví dụ 450000), KHÔNG kèm đơn vị.'),
      transactionDate: dateOnlySchema.describe('Ngày giao dịch YYYY-MM-DD (múi giờ người dùng).'),
      description: z
        .string()
        .trim()
        .min(1)
        .max(200)
        .optional()
        .describe('Mô tả ngắn gọn khoản thu/chi.'),
      categoryName: z
        .string()
        .trim()
        .min(1)
        .max(60)
        .optional()
        .describe('Tên danh mục gợi ý (hệ thống sẽ khớp với danh mục thật hoặc dùng mặc định).'),
    }),
    level: 'L2',
    statusMessage: 'Milo đang chuẩn bị đề xuất giao dịch...',
    async execute(args, ctx) {
      const { data: accounts } = await deps.accounts.list(ctx.userId, { includeArchived: false });
      const accountId = resolveDefaultAccountId(accounts);
      if (!accountId) {
        throw new ToolError(
          'Người dùng chưa có tài khoản đang hoạt động. Hãy tạo tài khoản trước khi ghi giao dịch.',
        );
      }

      const { data: categories } = await deps.categories.list(ctx.userId, {
        includeArchived: false,
      });
      const categoryId = resolveCategoryId(categories, args.type, args.categoryName);
      if (!categoryId) {
        throw new ToolError(
          'Người dùng chưa có danh mục phù hợp cho khoản này. Hãy tạo danh mục trước khi ghi giao dịch.',
        );
      }

      const amount = Math.round(args.amount);
      const description =
        args.description?.trim() || (args.type === 'EXPENSE' ? 'Khoản chi' : 'Khoản thu');
      const payload = {
        type: args.type,
        amount: String(amount),
        categoryId,
        accountId,
        transactionDate: args.transactionDate,
        description: description.slice(0, 200),
      };
      const summaryVi = `${args.type === 'EXPENSE' ? 'Chi' : 'Thu'} ${new Intl.NumberFormat(
        'vi-VN',
      ).format(amount)}đ — ${payload.description} (${args.transactionDate})`;

      return {
        content: JSON.stringify({
          status: 'PROPOSED',
          note: 'Đây chỉ là đề xuất đang chờ người dùng duyệt, chưa phải giao dịch thật.',
          summaryVi,
          payload,
        }),
        fallbackText: `Mình đã chuẩn bị đề xuất: ${summaryVi}. Bạn kiểm tra rồi bấm Lưu nhé!`,
        suggestedMood: 'saving',
        proposal: { summaryVi, payload },
      };
    },
  });
}
