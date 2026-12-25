import { dateOnlySchema, saveMemorySchema } from '@finmate/contracts';
import { addDaysToDateOnly, zonedToUtc } from '../../../common/date';
import {
  hasSensitiveData,
  SENSITIVE_MEMORY_MESSAGE,
} from '../../../domain/assistant/memory-safety';
import type { MemoryService } from '../memory/memory.service';
import { formatDateVi } from './format';
import { defineTool, ToolError, type AnyToolDefinition } from './types';

/** The first moment after `date` in the user's timezone. */
function endOfLocalDay(date: string, timezone: string): Date {
  const [year = 0, month = 1, day = 1] = addDaysToDateOnly(date, 1).split('-').map(Number);
  return zonedToUtc({ year, month, day }, timezone);
}

export interface ProposeMemoryToolDeps {
  memories: Pick<MemoryService, 'has'>;
}

/**
 * L2 tool: NEVER saves a memory. It returns a proposal draft the orchestrator persists as a
 * PENDING `AiActionProposal`; approving it in the UI is the user's consent.
 */
export function createProposeMemoryTool(deps: ProposeMemoryToolDeps): AnyToolDefinition {
  return defineTool({
    name: 'propose_memory',
    description:
      'Đề xuất ghi nhớ điều người dùng CHỦ ĐỘNG dặn nhớ; người dùng bấm Lưu mới được lưu. Không tự suy diễn điều người dùng không dặn.',
    inputSchema: saveMemorySchema.extend({
      key: saveMemorySchema.shape.key.describe('Tên ngắn, ví dụ "Ví ăn uống mặc định".'),
      value: saveMemorySchema.shape.value.describe('Điều cần nhớ, giữ đúng ý người dùng.'),
      expiresAt: dateOnlySchema
        .optional()
        .describe('YYYY-MM-DD, ngày cuối còn hiệu lực; chỉ khi người dùng nói rõ thời hạn.'),
    }),
    level: 'L2',
    statusMessage: 'Milo đang soạn mục ghi nhớ...',
    async execute(args, ctx) {
      const lastDay = args.expiresAt;
      if (lastDay && lastDay < ctx.todayLocal) {
        throw new ToolError('Ngày hết hạn của ghi nhớ phải từ hôm nay trở đi.');
      }
      const parsed = saveMemorySchema.safeParse({
        ...args,
        expiresAt: lastDay ? endOfLocalDay(lastDay, ctx.timezone).toISOString() : undefined,
      });
      if (!parsed.success) throw new ToolError('Nội dung cần nhớ không hợp lệ.');
      const payload = parsed.data;
      if (hasSensitiveData(`${payload.key} ${payload.value}`)) {
        throw new ToolError(SENSITIVE_MEMORY_MESSAGE);
      }
      const replaces = await deps.memories.has(ctx.userId, payload.key);
      const summaryVi = `${replaces ? 'Thay mục ghi nhớ' : 'Ghi nhớ'} “${payload.key}”: ${payload.value}${lastDay ? ` (đến hết ${formatDateVi(lastDay)})` : ''}`;
      return {
        content: JSON.stringify({ status: 'PROPOSED', summaryVi }),
        fallbackText: `Bạn muốn mình nhớ điều này chứ? ${summaryVi}. Bấm Lưu thì mình mới ghi nhớ nhé!`,
        suggestedMood: 'thinking',
        proposal: { actionType: 'create_memory', summaryVi, payload },
      };
    },
  });
}
