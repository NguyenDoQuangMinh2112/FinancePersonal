import { z } from 'zod';
import { dateOnlySchema, type AccountDto } from '@finmate/contracts';
import { normalizeVnText } from '../../../domain/assistant/vn-date-range';
import type { AccountsService } from '../../accounts/accounts.service';
import type { SavingsGoalsService } from '../../savings-goals/savings-goals.service';
import type { TransactionsService } from '../../transactions/transactions.service';
import { resolveAccount } from '../category-account-resolver';
import { formatDateVi } from './format';
import {
  defineTool,
  ToolError,
  type AnyToolDefinition,
  type ToolProposalDraft,
  type ToolResult,
} from './types';

export interface MoneyMoveToolDeps {
  accounts: Pick<AccountsService, 'list'>;
  savingsGoals: Pick<SavingsGoalsService, 'list'>;
  transactions: Pick<TransactionsService, 'list'>;
}

const amount = z.number().positive().max(1_000_000_000_000).describe('VND nguyên.');
const transactionDate = dateOnlySchema.describe('YYYY-MM-DD');
const name = z.string().trim().min(1).max(80);

const money = (value: number) => `${new Intl.NumberFormat('vi-VN').format(value)}đ`;

/**
 * Money leaves or enters a wallet, so there is no default: the named wallet must match exactly
 * one of the user's, otherwise the user is asked.
 */
function requireAccount(accounts: AccountDto[], requestedName: string): AccountDto {
  const { accountId, warning } = resolveAccount(accounts, { requestedName });
  const account = accounts.find((item) => item.id === accountId);
  if (!account || warning) {
    const choices = (warning?.availableAccountNames ?? accounts.map((item) => item.name)).join(
      ', ',
    );
    throw new ToolError(
      `Chưa xác định được ví "${requestedName}". Hãy hỏi người dùng chọn một trong: ${choices}.`,
    );
  }
  return account;
}

function proposed(draft: ToolProposalDraft): ToolResult {
  return {
    content: JSON.stringify({
      status: 'PROPOSED',
      note: 'Đây chỉ là đề xuất đang chờ người dùng duyệt, chưa thực hiện.',
      summaryVi: draft.summaryVi,
    }),
    fallbackText: `Mình đã chuẩn bị đề xuất: ${draft.summaryVi}. Bạn kiểm tra rồi bấm Lưu nhé!`,
    suggestedMood: 'saving',
    proposal: draft,
  };
}

/**
 * L2 tools for moving money. Like `propose_transaction`, none of them writes: each returns a
 * draft the user has to approve, and approval runs the same service as the normal page.
 */
export function createMoneyMoveTools(deps: MoneyMoveToolDeps): AnyToolDefinition[] {
  const activeAccounts = async (userId: string) =>
    (await deps.accounts.list(userId, { includeArchived: false })).data;

  const transfer = defineTool({
    name: 'propose_transfer',
    description: 'Đề xuất chuyển tiền giữa hai ví của người dùng; họ bấm Lưu mới ghi.',
    inputSchema: z.object({
      amount,
      transactionDate,
      fromAccountName: name.describe('Ví nguồn người dùng nêu.'),
      toAccountName: name.describe('Ví đích người dùng nêu.'),
    }),
    level: 'L2',
    statusMessage: 'Milo đang chuẩn bị đề xuất chuyển tiền...',
    async execute(args, ctx) {
      const accounts = await activeAccounts(ctx.userId);
      const from = requireAccount(accounts, args.fromAccountName);
      const to = requireAccount(accounts, args.toAccountName);
      if (from.id === to.id) throw new ToolError('Ví nguồn và ví đích phải khác nhau.');
      const value = Math.round(args.amount);
      return proposed({
        actionType: 'create_transfer',
        summaryVi: `Chuyển ${money(value)} từ ${from.name} sang ${to.name} (${formatDateVi(args.transactionDate)})`,
        payload: {
          fromAccountId: from.id,
          toAccountId: to.id,
          amount: String(value),
          transferDate: args.transactionDate,
        },
      });
    },
  });

  const contribution = defineTool({
    name: 'propose_goal_contribution',
    description: 'Đề xuất nạp hoặc rút một quỹ tiết kiệm; người dùng bấm Lưu mới ghi.',
    inputSchema: z.object({
      amount,
      transactionDate,
      direction: z.enum(['CONTRIBUTE', 'WITHDRAW']).describe('CONTRIBUTE là nạp, WITHDRAW là rút.'),
      goalName: name.describe('Tên quỹ.'),
      accountName: name.describe('Ví trích tiền khi nạp, ví nhận tiền khi rút.'),
    }),
    level: 'L2',
    statusMessage: 'Milo đang chuẩn bị đề xuất cho quỹ...',
    async execute(args, ctx) {
      const { data: goals } = await deps.savingsGoals.list(ctx.userId, {});
      const wanted = normalizeVnText(args.goalName).replace(/^(?:quy|muc tieu)\s+/, '');
      const names = goals.map((goal) => ({
        goal,
        key: normalizeVnText(goal.name).replace(/^(?:quy|muc tieu)\s+/, ''),
      }));
      const exact = names.filter(({ key }) => key === wanted);
      const matches = exact.length > 0 ? exact : names.filter(({ key }) => key.includes(wanted));
      const goal = matches.length === 1 ? matches[0]!.goal : null;
      if (!goal) {
        throw new ToolError(
          goals.length === 0
            ? 'Người dùng chưa có quỹ tiết kiệm nào. Hãy tạo quỹ ở trang Mục tiêu trước.'
            : `Chưa xác định được quỹ "${args.goalName}". Hãy hỏi người dùng chọn một trong: ${goals.map((item) => item.name).join(', ')}.`,
        );
      }
      const account = requireAccount(await activeAccounts(ctx.userId), args.accountName);
      if (account.id === goal.account.id) {
        throw new ToolError('Ví dùng để nạp/rút phải khác tài khoản của quỹ.');
      }
      const value = Math.round(args.amount);
      const adding = args.direction === 'CONTRIBUTE';
      return proposed({
        actionType: 'create_goal_contribution',
        summaryVi: `${adding ? 'Nạp' : 'Rút'} ${money(value)} ${adding ? 'vào' : 'từ'} quỹ ${goal.name}, ${adding ? 'trích từ' : 'nhận vào'} ${account.name} (${formatDateVi(args.transactionDate)})`,
        payload: {
          goalId: goal.id,
          direction: args.direction,
          amount: String(value),
          contributionDate: args.transactionDate,
          ...(adding ? { fromAccountId: account.id } : { toAccountId: account.id }),
        },
      });
    },
  });

  const refund = defineTool({
    name: 'propose_refund',
    description: 'Đề xuất ghi hoàn tiền cho MỘT khoản chi đã có; người dùng bấm Lưu mới ghi.',
    inputSchema: z.object({
      amount: amount.describe('Số tiền được hoàn, VND nguyên.'),
      transactionDate: transactionDate.describe('Ngày nhận hoàn tiền.'),
      originalDescription: z
        .string()
        .trim()
        .min(2)
        .max(200)
        .describe('Từ khoá trong mô tả khoản chi gốc.'),
      originalDate: dateOnlySchema.optional().describe('Ngày của khoản chi gốc, nếu biết.'),
    }),
    level: 'L2',
    statusMessage: 'Milo đang tìm khoản chi gốc...',
    async execute(args, ctx) {
      const value = Math.round(args.amount);
      const { data } = await deps.transactions.list(ctx.userId, {
        type: 'EXPENSE',
        search: args.originalDescription,
        ...(args.originalDate ? { from: args.originalDate, to: args.originalDate } : {}),
        sort: 'date_desc',
        page: 1,
        pageSize: 10,
      });
      const matches = data.filter((item) => Number(item.remainingRefundable ?? 0) >= value);
      const original = matches.length === 1 ? matches[0]! : null;
      if (!original) {
        throw new ToolError(
          matches.length === 0
            ? `Không tìm thấy khoản chi nào khớp "${args.originalDescription}" còn đủ số tiền để hoàn. Hãy hỏi lại người dùng.`
            : `Có nhiều khoản chi khớp. Hãy hỏi người dùng khoản ngày nào: ${matches.map((item) => `${item.description} (${formatDateVi(item.transactionDate)})`).join('; ')}.`,
        );
      }
      return proposed({
        actionType: 'create_refund',
        summaryVi: `Hoàn ${money(value)} cho khoản "${original.description}" ngày ${formatDateVi(original.transactionDate)}, vào ${original.account.name}`,
        payload: {
          transactionId: original.id,
          amount: String(value),
          transactionDate: args.transactionDate,
        },
      });
    },
  });

  return [transfer, contribution, refund];
}
