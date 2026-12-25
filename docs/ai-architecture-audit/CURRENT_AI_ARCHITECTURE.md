# Kiến trúc AI hiện tại của FinMate

> Audit ngày 24/12/2026, nhánh `feat/next-phase-phase-a`, commit `4cfbbf8` **cộng với thay đổi chưa commit** trong working tree.
> Đường dẫn code không ghi gốc được tính từ `apps/api/src/`. Mã `F-xx` trỏ tới sổ phát hiện trong [TECHNICAL_ASSESSMENT.md](TECHNICAL_ASSESSMENT.md#2-sổ-phát-hiện).
> Phần 1–8 chỉ mô tả **những gì code đang làm**. Kiến trúc đề xuất nằm riêng ở phần 9.

**Nhãn trạng thái dùng trong cả bộ tài liệu**

| Nhãn | Nghĩa |
| --- | --- |
| IMPLEMENTED | Đã triển khai, đã đọc được logic trong code |
| PARTIALLY IMPLEMENTED | Có một phần, thiếu phần nào được nêu rõ |
| CONFIGURED | Có biến cấu hình hoặc dependency, chưa có code dùng tới |
| PLANNED | Chỉ có trong tài liệu |
| NOT FOUND | Tìm trong repo không thấy |
| UNVERIFIED | Có dấu hiệu nhưng chưa đủ bằng chứng |

## 1. Trả lời nhanh các câu hỏi kiến trúc

| Câu hỏi | Trả lời | Bằng chứng |
| --- | --- | --- |
| AI Service nằm ở đâu? | Trong cùng tiến trình NestJS với phần còn lại của backend. Không có service AI riêng. | `modules/ai/ai.module.ts`, `modules/ai/llm/llm.module.ts` |
| Backend giao tiếp với AI thế nào? | Gọi hàm trực tiếp qua Dependency Injection. Không có HTTP nội bộ, queue hay message bus. | Constructor của `AiOrchestratorService` (`modules/ai/ai-orchestrator.service.ts:45`) |
| Tích hợp LLM Provider thế nào? | Mọi lời gọi chat đi qua `LlmGatewayService.generate`. Adapter viết tay bằng `fetch`, không dùng SDK. | `modules/ai/llm/llm-gateway.service.ts:104` |
| Single-Agent hay Multi-Agent? | **Single-Agent.** Có đúng một vòng lặp LLM + tool, tên là Milo. | `modules/ai/agent-loop.ts:426` là vòng lặp duy nhất |
| Có Supervisor/Orchestrator không? | Có class tên `AiOrchestratorService`, nhưng nó điều phối **một lượt chat**, không điều phối nhiều Agent. Supervisor Agent: NOT FOUND. | `modules/ai/ai-orchestrator.service.ts:59` |
| Tập trung hay phân cấp? | Tập trung, một tầng. | như trên |
| Các Agent giao tiếp với nhau thế nào? | Không áp dụng: chỉ có một Agent. | — |
| State nằm ở đâu? | Lịch sử và đề xuất ở PostgreSQL. State của lượt chat là biến cục bộ trong generator. Circuit breaker và rate limit ở RAM. | `apps/api/prisma/schema.prisma:675-761`, `modules/ai/llm/circuit-breaker.ts:23` |
| Dữ liệu truyền giữa các bước thế nào? | Object TypeScript. Riêng kết quả tool đưa cho LLM là chuỗi JSON bọc trong `<user_data>`. | `modules/ai/agent-loop.ts:304`, `modules/ai/tools/types.ts` |

## 2. Sơ đồ tổng thể (hiện tại)

```mermaid
flowchart TB
  subgraph Web["Frontend: React 19 (apps/web)"]
    Chat["MiloChatWorkspace + sse-client"]
    Mem["MemoryDialog"]
    Modals["MiloInsightCard, BudgetAiSuggestModal, ShoppingMiloAdvice, lịch lễ"]
    Capture["features/assistant: nháp sự kiện"]
  end

  subgraph Api["Backend: NestJS 11, một tiến trình"]
    Guard["AuthGuard: JWT sang userId"]
    AiCtl["AiController: SSE, proposals, memories"]
    Orch["AiOrchestratorService: điều phối 1 lượt"]
    Loop["runAgentLoop: Milo, Agent duy nhất"]
    Router["routeVnIntent: từ khoá, không LLM"]
    Verify["verifyAnswer: kiểm số liệu, không LLM"]
    Rules["RulesAssistantService: fallback không LLM"]
    Registry["ToolRegistryService: 29 tool"]
    Prop["ProposalService: duyệt L2"]
    MemS["MemoryService"]
    Narr["4 dịch vụ diễn giải: 1 lời gọi LLM, không tool"]
    Draft["EventDraftsService: chỉ dùng rules"]
    Domain["Service nghiệp vụ: transactions, budgets, forecast, events..."]
    GW["LlmGatewayService + circuit breaker"]
    Emb["EmbeddingsService"]
  end

  subgraph Data["PostgreSQL 16 + pgvector"]
    Tables["bảng nghiệp vụ"]
    AiT["ai_conversations, ai_messages, ai_action_proposals, ai_insight_cache"]
    MemT["ai_memories: cột vector"]
  end

  subgraph Ext["Nhà cung cấp LLM bên ngoài"]
    P["Groq, Cloudflare, Mistral, Gemini, OpenRouter"]
    BGE["Cloudflare bge-m3"]
  end

  Chat --> Guard
  Mem --> Guard
  Modals --> Guard
  Capture --> Guard
  Guard --> AiCtl
  Guard --> Narr
  Guard --> Draft
  AiCtl --> Orch
  AiCtl --> Prop
  AiCtl --> MemS
  Orch --> Loop
  Orch --> Rules
  Orch --> MemS
  Loop --> Router
  Loop --> Registry
  Loop --> Verify
  Loop --> GW
  Rules --> Registry
  Registry --> Domain
  Prop --> Domain
  Narr --> GW
  MemS --> Emb
  GW --> P
  Emb --> BGE
  Domain --> Tables
  Orch --> AiT
  Prop --> AiT
  Narr --> AiT
  MemS --> MemT
```

## 3. Các thành phần

| Lớp | Thành phần | Bản chất | Trạng thái |
| --- | --- | --- | --- |
| Frontend | `apps/web/src/features/milo-chat/MiloChatWorkspace.tsx`, `sse-client.ts` | UI chat, đọc SSE, thẻ đề xuất, giọng nói qua Web Speech API của trình duyệt | IMPLEMENTED |
| API | `modules/ai/ai.controller.ts` | REST + SSE, rate limit, kiểm tra input bằng Zod | IMPLEMENTED |
| Điều phối lượt | `AiOrchestratorService.handleMessage` | Workflow tuần tự viết bằng code | IMPLEMENTED |
| Agent | `runAgentLoop` | LLM + tool trong vòng lặp có giới hạn | IMPLEMENTED |
| Router | `routeVnIntent` (`domain/assistant/vn-intent-router.ts:382`) | Bộ khớp cụm từ tiếng Việt, không dùng LLM | IMPLEMENTED |
| Tool layer | `ToolRegistryService` (`modules/ai/tool-registry.service.ts:57`) | Danh mục 29 tool, validate bằng Zod | IMPLEMENTED |
| Verifier | `verifyAnswer` (`domain/assistant/answer-verifier.ts:211`) | Luật kiểm số liệu, regex, không dùng LLM | IMPLEMENTED (chỉ cho chat, F-03) |
| Fallback | `RulesAssistantService` (`modules/ai/rules-assistant.service.ts`) | Trả lời bằng luật, dùng cùng registry | IMPLEMENTED |
| Human approval | `ProposalService` (`modules/ai/proposal.service.ts:55`) | Đề xuất chờ duyệt, hết hạn sau 15 phút | IMPLEMENTED |
| LLM gateway | `LlmGatewayService`, `ProviderCircuitBreaker` | Fallback tuần tự 5 provider rồi tới `rules` | IMPLEMENTED |
| Memory | `MemoryService`, `EmbeddingsService` | Ghi nhớ có đồng ý, truy hồi bằng pgvector | IMPLEMENTED |
| Supervisor / domain agents | — | Có trong `report_next_phase.md` §4 | PLANNED |
| Queue, event bus, Redis | — | — | NOT FOUND |
| Tracing LLM (Langfuse, OpenTelemetry), Sentry | Có trong `docs/AI_AGENT_FREE_SERVICES.md` | — | PLANNED |

## 4. Luồng một lượt chat

```mermaid
sequenceDiagram
  autonumber
  participant U as Người dùng
  participant C as AiController
  participant O as Orchestrator
  participant M as MemoryService
  participant L as runAgentLoop
  participant G as LlmGateway
  participant T as ToolRegistry
  participant V as verifyAnswer
  participant DB as PostgreSQL

  U->>C: POST /ai/chat/stream
  C->>C: AuthGuard, rate limit, Zod
  C->>O: handleMessage(userId, conversationId, message)
  O->>DB: tìm hoặc tạo conversation theo userId
  O->>M: recall(userId, message), tối đa 8 mục
  O->>L: message, ctx, categories, memories
  L->>L: suy ra ngày, số tiền, tháng bằng TypeScript
  L->>L: routeVnIntent chọn tối đa 8 tool
  loop tối đa 4 lần
    L->>G: system + messages + tools
    G-->>L: tool calls hoặc câu trả lời
    alt LLM gọi tool L0/L1
      L->>T: execute(args, ctx.userId)
      T-->>L: JSON kết quả
    else LLM gọi tool L2
      T-->>L: bản nháp đề xuất, dừng vòng lặp
    else LLM trả lời
      L->>V: kiểm số tiền, %, câu "đã lưu", rò rỉ
      V-->>L: đạt, hoặc sửa 1 lần, hoặc thay bằng text của tool
    end
  end
  Note over O: Mọi provider hỏng thì chạy RulesAssistantService
  O->>DB: một transaction: 2 tin nhắn + đề xuất
  O-->>C: SSE: mood, text, ui_payload, proposal, done
  C-->>U: hiển thị
```

Điểm cần biết khi tiếp quản:

- **Mô hình chỉ thấy tin nhắn hiện tại.** `messages` khởi tạo với đúng một phần tử (`modules/ai/agent-loop.ts:445`). Lịch sử được lưu và hiển thị, nhưng không gửi cho LLM. Câu nối tiếp như "Cái đó thế nào rồi?" mất ngữ cảnh (F-02).
- **Ngày và số tiền do TypeScript quyết định.** `applyDeterministicOverrides` (`:323`) ghi đè tham số mà mô hình đưa ra khi code đã suy ra được giá trị.
- **"Streaming" là stream sự kiện, không phải stream token.** Cả câu trả lời nằm trong một `text_delta` (`modules/ai/ai-orchestrator.service.ts:224`). Đây là hệ quả tất yếu của việc phải kiểm câu trả lời trước khi gửi.
- **Tool chạy tuần tự** kể cả khi mô hình yêu cầu nhiều tool cùng lúc (`modules/ai/agent-loop.ts:540`).
- **Tin nhắn chỉ được lưu ở cuối lượt.** Nếu lượt ném lỗi giữa chừng, tin nhắn người dùng mất, còn dòng conversation rỗng ở lại (F-21).
- **Rời trang không dừng LLM.** Không có xử lý ngắt kết nối (F-12).

## 5. Luồng phê duyệt hành động ghi

```mermaid
stateDiagram-v2
  [*] --> PENDING: tool L2 tạo đề xuất
  PENDING --> APPROVED: người dùng bấm Lưu, UPDATE nguyên tử
  PENDING --> REJECTED: người dùng bỏ qua
  PENDING --> EXPIRED: duyệt sau 15 phút
  APPROVED --> FAILED: service nghiệp vụ ném lỗi
  APPROVED --> [*]: ghi xong, có executedAt
```

`ProposalService.approve` (`modules/ai/proposal.service.ts:99`) làm lần lượt: lọc theo `{ id, userId }`, kiểm trạng thái và hạn, gộp chỉnh sửa rồi validate lại toàn bộ bằng schema của endpoint thường, chuyển `PENDING → APPROVED` bằng một câu `UPDATE ... WHERE status = 'PENDING'` (`:142-148`), cuối cùng gọi đúng service mà UI thường dùng.

Điều này chặn được bấm đúp. Nó **không** nguyên tử từ đầu tới cuối: bước ghi nghiệp vụ và bước đánh dấu `executedAt` là hai transaction khác nhau (F-10).

`EXPIRED` chỉ được đặt khi người dùng bấm duyệt đề xuất quá hạn. Không có job quét.

## 6. Các luồng AI ngoài chat

| Endpoint | Service | LLM làm gì | Kết quả khi LLM hỏng |
| --- | --- | --- | --- |
| `POST /reports/ai-insights` | `AiInsightsService` | Viết nhận xét từ số liệu đã tính | Văn bản mẫu |
| `POST /budgets/ai-suggest` | `BudgetAiSuggestService` | Viết lý do cho hạn mức đã tính | Lý do mẫu |
| `POST /shopping-items/:id/ai-evaluate` | `ShoppingAiEvaluateService` | Viết lời khuyên cho kết luận đã tính | Lời khuyên mẫu |
| `POST /events/ai-plan-holiday` | `EventsHolidayService` | Đề xuất checklist và **một con số ngân sách** (được chặn trần) | Kế hoạch mẫu |
| `POST /assistant/event-drafts` | `EventDraftsService` | Không gọi LLM | — |

Bốn service đầu là **một lời gọi LLM, không có tool**, không phải Agent. Chi tiết ở [AGENT_INVENTORY.md](AGENT_INVENTORY.md).

**Không có lời gọi LLM nào chạy nền.** Notification engine, email digest và đồng bộ lịch không tham chiếu tới gateway. Mọi lời gọi đều do người dùng bấm.

## 7. State và dữ liệu

| Dữ liệu | Nơi lưu | Vòng đời | Ghi chú |
| --- | --- | --- | --- |
| Tin nhắn, metadata mỗi lượt | `ai_messages` | Không có hạn | Văn bản thường, người dùng xoá theo hội thoại |
| Đề xuất | `ai_action_proposals` | Duyệt được trong 15 phút, dòng không bị dọn | |
| Cache nhận xét | `ai_insight_cache` | Không có hạn | Khoá theo hash số liệu (F-05, F-15) |
| Ghi nhớ | `ai_memories` | Đến khi người dùng xoá, tối đa 200 | |
| Nháp sự kiện | `agent_event_drafts` | 24 giờ, dọn sau 30 ngày | Bảng AI duy nhất có dọn dẹp |
| Tool result, evidence, hints | RAM, trong một lượt | Hết lượt là mất | Working memory |
| Circuit breaker, rate limit | RAM của tiến trình | Mất khi restart, không chia sẻ giữa instance | F-14 |

Nhận diện người dùng: `ToolContext.userId` luôn lấy từ JWT (`modules/ai/tools/types.ts:10`). Không tool nào nhận `userId` trong schema.

**Couple space: NOT FOUND.** README gọi dự án là CoupleOS, nhưng code không có khái niệm không gian chung. `familyId` trong JWT là "họ" của refresh token (phiên đăng nhập), không phải gia đình. PRD §2.2 xếp nhiều người dùng chung vào ngoài phạm vi.

## 8. Tài liệu cũ và thực tế

| Tài liệu nói | Code cho thấy | Trạng thái |
| --- | --- | --- |
| "1 Supervisor + domain agents" (`report_next_phase.md` §4.1–4.2) | Một Agent, một router từ khoá, tám nhóm tool và vài dòng hướng dẫn theo domain (`modules/ai/agent-loop.ts:160`) | PLANNED |
| LLM phân loại câu mơ hồ (`report_next_phase.md` §4) | Câu mơ hồ nhận nhóm tool `general` | PLANNED |
| Couple workspace (`finmate_ai_agent_architecture_v2_0.md` §3) | Không có | NOT FOUND |
| Tool sửa giao dịch, ngân sách, quỹ (blueprint §5.2) | Chỉ có 5 tool tạo mới | PLANNED |
| Thông báo do LLM viết (blueprint §5.3) | Thông báo dùng mẫu cố định | PLANNED |
| Chọn mô hình theo tác vụ (blueprint §8) | Một chuỗi fallback chung | PLANNED |
| "Chưa có memory, eval, rate limit" (blueprint §11.4) | Cả ba đã có | Tài liệu lỗi thời |
| "Không gửi số dư cho LLM" (`docs/AI_AGENT_FREE_SERVICES.md` §6) | Có gửi số dư qua kết quả tool và kế hoạch ngày lễ | **Mâu thuẫn**, F-07 |
| `agent_captures`, `ExpenseParserProvider`, transcription (PRD D17, D18) | Chỉ còn biến môi trường | CONFIGURED |

## 9. Kiến trúc đề xuất (CHƯA CÓ trong code)

Khuyến nghị: **giữ Single-Agent**, vá những lỗ hổng quanh nó. Sơ đồ chỉ thể hiện phần khác với hiện tại; khối nét đứt là phần mới.

```mermaid
flowchart LR
  Msg["Tin nhắn"] --> R["Router từ khoá: giữ nguyên"]
  R -->|"rõ ý định"| A["Milo: một Agent"]
  R -->|"mơ hồ"| Cls["LLM phân loại domain"]
  R -->|"sửa, xoá, chuyển khoản, nạp quỹ"| Guard2["Từ chối có hướng dẫn, sau này là tool L2 riêng"]
  Cls --> A
  Hist["Cửa sổ 6 tin gần nhất"] --> A
  A --> Reg["ToolRegistry: giữ nguyên"]
  A --> Ver["Verifier dùng chung"]
  Narr2["4 dịch vụ diễn giải"] --> Ver
  A --> GW2["Gateway: thêm nhãn feature và hạn thời gian mỗi lượt"]
  Narr2 --> GW2
  style Cls stroke-dasharray: 5 5
  style Guard2 stroke-dasharray: 5 5
  style Hist stroke-dasharray: 5 5
```

Vì sao không tách nhiều Agent lúc này: router đã giới hạn mỗi lượt còn tối đa 8 tool, nên lợi ích chính của domain agent (bớt tool, prompt gọn) đã đạt được. Tách Agent sẽ thêm ít nhất một lời gọi LLM mỗi lượt, trong khi hạn mức free tier của Groq là nút thắt. Điều kiện để xem lại quyết định này nằm ở [AI_ROADMAP.md](AI_ROADMAP.md).
