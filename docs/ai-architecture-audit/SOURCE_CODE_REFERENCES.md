# Tham chiếu mã nguồn

> Số dòng đúng với working tree ngày 24/12/2026 (commit `4cfbbf8` cộng thay đổi chưa commit) và sẽ lệch dần. Khi lệch, tìm theo tên hàm.
> Đường dẫn tính từ `apps/api/src/`, trừ khi bắt đầu bằng `apps/`, `packages/` hoặc `docs/`.

## Mọi nơi gọi LLM

| Nơi gọi | Tính năng |
| --- | --- |
| `modules/ai/agent-loop.ts:480` | Chat Milo |
| `modules/reporting/ai-insights.service.ts:335` | Nhận xét báo cáo |
| `modules/budgets/budget-ai-suggest.service.ts:284` | Gợi ý ngân sách |
| `modules/shopping/shopping-ai-evaluate.service.ts:254` | Đánh giá món mua |
| `modules/events/events-holiday.service.ts:380` | Kế hoạch ngày lễ |
| `modules/ai/eval/main.ts:80` | Eval, chạy tay |
| `modules/ai/memory/memory.service.ts:146` | Embedding, nơi duy nhất |

## Agent và điều phối

| File | Ký hiệu | Dòng |
| --- | --- | --- |
| `modules/ai/ai.controller.ts` | Danh sách hội thoại; duyệt; từ chối; ghi nhớ | `:155`; `:235`; `:245`; `:250` |
| `modules/ai/ai-orchestrator.service.ts` | `AiOrchestratorService.handleMessage`; transaction lưu; log `milo_turn` | `:59`; `:155`; `:206` |
| `modules/ai/agent-loop.ts` | `MAX_TOOL_ITERATIONS` | `:47` |
| | `resolveMessageHints` | `:130` |
| | `DOMAIN_GUIDANCE` | `:160` |
| | `buildAgentSystemPrompt` | `:219` |
| | `defangUserData`, `wrapUserData` | `:300`, `:304` |
| | `applyDeterministicOverrides` | `:323` |
| | `canAffordRewrite` | `:390` |
| | `runAgentLoop`; khởi tạo `messages` | `:426`; `:445` |
| `modules/ai/rules-assistant.service.ts` | `RulesAssistantService` | — |
| `modules/ai/proposal.service.ts` | `create`, `approve`, `execute`, `reject` | `:69`, `:99`, `:174`, `:202` |
| `modules/ai/category-account-resolver.ts` | `resolveCategoryId`, `resolveAccountId` | — |

## Logic thuần (không Nest, không Prisma)

| File | Ký hiệu | Dòng |
| --- | --- | --- |
| `domain/assistant/vn-intent-router.ts` | `MAX_TOOLS_PER_TURN`, `DOMAIN_TOOL_PACKS`, `routeVnIntent` | `:36`, `:38`, `:382` |
| `domain/assistant/answer-verifier.ts` | `addToolEvidence`, `verifyAnswer`, `correctionMessage` | `:166`, `:211`, `:239` |
| `domain/assistant/vn-expense-parser.ts` | `extractVnAmounts`, `parseVnExpense`, `parseVnExpenseItems` | `:410`, `:474`, `:620` |
| `domain/assistant/vn-date-range.ts` | `resolveVnDateRange`, `resolveVnMonth`, `resolveVnComparison` | `:181`, `:280`, `:328` |
| `domain/assistant/memory-recall.ts` | `keywordScore`, `topByScore` | `:18`, `:24` |
| `domain/forecast/forecast.ts` | `simulateForecast` | `:57` |
| `domain/budget/daily-allowance.ts` | Hạn mức ngày | `:51` |

## Tool

| File | Nội dung |
| --- | --- |
| `modules/ai/tool-registry.service.ts` | `selectForIntent` `:119`, `toLlmTools` `:124`, `execute` `:132` |
| `modules/ai/tool-schema.ts` | `zodToToolSchema`, `compactToolSchema`, `sanitizeSchemaForGemini` |
| `modules/ai/tools/types.ts` | `ToolContext`, `ToolResult`, `ToolDefinition`, `ToolError` |
| `modules/ai/tools/finance-tools.ts` | 5 tool |
| `modules/ai/tools/insight-tools.ts` | 8 tool |
| `modules/ai/tools/planning-tools.ts` | 7 tool |
| `modules/ai/tools/recurring-tools.ts` | 3 tool |
| `modules/ai/tools/holiday-event-tools.ts` | 2 tool |
| `modules/ai/tools/propose-transaction.ts` | 2 tool |
| `modules/ai/tools/propose-event.ts`, `modules/ai/tools/propose-memory.ts` | 1 tool mỗi file |

## LLM gateway

| File | Nội dung |
| --- | --- |
| `modules/ai/llm/llm-gateway.service.ts` | `LlmGatewayService.generate` `:104`, `tryProvider` `:159`, `withTimeout` `:178` |
| `modules/ai/llm/circuit-breaker.ts` | `ProviderCircuitBreaker` `:23` |
| `modules/ai/llm/llm-errors.ts` | `LlmHttpError`, `failureReason` `:42` |
| `modules/ai/llm/openai-compatible.ts` | `callOpenAiCompatible`, `MAX_COMPLETION_TOKENS` `:11` |
| `modules/ai/llm/groq.provider.ts`, `modules/ai/llm/cloudflare.provider.ts`, `modules/ai/llm/mistral.provider.ts`, `modules/ai/llm/gemini.provider.ts`, `modules/ai/llm/openrouter.provider.ts` | Adapter |
| `modules/ai/llm/types.ts` | `LLM_PROVIDER_NAMES`, `LlmChatRequest`, `LlmTurnResult` |
| `modules/ai/embeddings/embeddings.service.ts` | `EmbeddingsService` `:19` |
| `config/env.ts` | Biến môi trường |

## Memory, database, bảo mật

| File | Nội dung |
| --- | --- |
| `modules/ai/memory/memory.service.ts` | `save` `:65`, `remove` `:99`, `recall` `:117`, `closest` `:136` |
| `apps/api/prisma/schema.prisma` | `AiConversation` `:675`, `AiMessage` `:690`, `AiInsightCache` `:707`, `AiActionProposal` `:723`, `AiMemory` `:761`, `AgentEventDraft` `:952` |
| `apps/api/prisma/migrations/20261224010000_add_ai_memories` | pgvector |
| `modules/auth/auth.guard.ts` | JWT sang `userId` |
| `modules/auth/ai-rate-limit.ts`, `modules/auth/rate-limit.service.ts` | Rate limit |
| `common/money.ts`, `common/ledger-metrics.service.ts`, `common/account-balance.service.ts` | Tính tiền |
| `common/error.filter.ts` | `x-request-id` |

## Shared contracts và web

| File | Nội dung |
| --- | --- |
| `packages/contracts/src/ai/chat.ts`, `packages/contracts/src/ai/proposal.ts`, `packages/contracts/src/ai/memory.ts` | Schema AI |
| `apps/web/src/features/milo-chat/MiloChatWorkspace.tsx` | UI chat, thẻ đề xuất, giọng nói |
| `apps/web/src/features/milo-chat/sse-client.ts` | Đọc SSE |
| `apps/web/src/features/milo-chat/MemoryDialog.tsx` | Quản lý ghi nhớ |
| `apps/web/src/features/reports/MiloInsightCard.tsx`, `apps/web/src/features/budget/BudgetAiSuggestModal.tsx`, `apps/web/src/features/shopping/ShoppingMiloAdvice.tsx` | UI của dịch vụ diễn giải |

## Test và eval

| File | Phạm vi |
| --- | --- |
| `domain/assistant/vn-intent-router.eval.spec.ts` | Định tuyến ý định, trong CI |
| `domain/assistant/answer-verifier.spec.ts` | Verifier |
| `modules/ai/agent-loop.spec.ts` | Vòng lặp |
| `modules/ai/prompt-injection.spec.ts`, `modules/ai/phase-c-isolation.spec.ts` | Injection, cô lập |
| `modules/ai/llm/llm-gateway.service.spec.ts` | Fallback, circuit breaker |
| `modules/ai/eval/eval-llm.ts`, `modules/ai/eval/main.ts` | 25 ca, gọi thật, chạy tay |
| `apps/api/test/ai.e2e-spec.ts`, `apps/api/test/ai-memory.e2e-spec.ts` | E2E |
| `.github/workflows/ci.yml` | CI |

## Tài liệu đã đối chiếu

`README.md`, `CLAUDE.md`, `finmate_ai_agent_architecture_v2_0.md`, `report_next_phase.md`, `docs/PRD.md`, `docs/AI_AGENT_FREE_SERVICES.md`, `docs/DEPLOYMENT.md`, `docs/SYSTEM_ARCHITECTURE.md`, `docs/BACKEND.md`.

## Cách tái hiện

```bash
# Unit test liên quan tới AI. Không gọi LLM, không cần database
cd apps/api
pnpm exec vitest run src/modules/ai src/domain/assistant src/modules/reporting src/modules/budgets src/modules/shopping src/modules/events
```

F-01: gọi `routeVnIntent` và `RulesAssistantService.respond` với năm câu trong [TECHNICAL_ASSESSMENT.md](TECHNICAL_ASSESSMENT.md#3-bảng-tái-hiện-f-01). F-09: tạo một đề xuất giao dịch, duyệt mà không sửa, rồi xem `activity_logs.summary`.
