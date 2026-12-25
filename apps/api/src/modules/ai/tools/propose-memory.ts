import { saveMemorySchema } from '@finmate/contracts';
import type { MemoryService } from '../memory/memory.service';
import { defineTool, ToolError, type AnyToolDefinition } from './types';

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
    }),
    level: 'L2',
    statusMessage: 'Milo đang soạn mục ghi nhớ...',
    async execute(args, ctx) {
      const parsed = saveMemorySchema.safeParse(args);
      if (!parsed.success) throw new ToolError('Nội dung cần nhớ không hợp lệ.');
      const payload = parsed.data;
      const replaces = await deps.memories.has(ctx.userId, payload.key);
      const summaryVi = `${replaces ? 'Thay mục ghi nhớ' : 'Ghi nhớ'} “${payload.key}”: ${payload.value}`;
      return {
        content: JSON.stringify({ status: 'PROPOSED', summaryVi }),
        fallbackText: `Bạn muốn mình nhớ điều này chứ? ${summaryVi}. Bấm Lưu thì mình mới ghi nhớ nhé!`,
        suggestedMood: 'thinking',
        proposal: { actionType: 'create_memory', summaryVi, payload },
      };
    },
  });
}
