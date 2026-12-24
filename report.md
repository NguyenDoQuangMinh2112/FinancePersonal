# FinMate — Báo cáo công việc (Milo AI Agent + Track C Tool Calling + Event Discovery & AI Planner)

Mục đích file này: liệt kê đầy đủ, chính xác những gì đã thay đổi trong repo ở phiên
làm việc này, kèm vị trí file, lý do, và các điểm cần reviewer soát lại kỹ.

Phạm vi: chỉ các phần đã thêm/sửa/xoá trong phiên này (xem `git status` / `git diff`
để đối chiếu 1:1). Code trước đó đã có trong repo (accounts, transactions, budgets
gốc...) không được liệt kê trừ khi bị động chạm.

---

## 0. Bối cảnh

Repo: FinMate (pnpm workspace: `apps/api` NestJS 11 + Prisma 6 + PostgreSQL + Zod 4,
`apps/web` React 19 + Vite + TanStack Query 5 + Recharts 3, `packages/contracts` Zod 4
dùng chung). Toàn bộ dữ liệu scope theo `userId` — **không có `coupleSpaceId`** ở bất
kỳ đâu; mọi bảng/API AI đều dùng `userId` lấy từ JWT (`@CurrentUser()`), không lấy
từ body hay output của LLM (IDOR-safe).

Các cụm công việc trong phiên:

- **Cụm A — Milo AI agent (MVP):** chat SSE thật, LLM gateway thật (Groq → Gemini →
  rules), DB schema, luồng đề xuất/duyệt giao dịch.
- **Cụm B — "Đợt 1":** sửa tiếng lóng VNĐ, chuyển "Ngân sách hàng ngày" khỏi
  localStorage sang API thật, sửa model Groq bị gỡ khỏi gói Free.
- **Cụm C — Track C (hoàn thành trong phiên):** Tool Calling loop thật cho LLM
  (Groq/Gemini/OpenRouter function calling), 11 công cụ đọc dữ liệu L0 + 1 công cụ L2
  `propose_transaction`, phủ sóng tra cứu tài chính tiếng Việt bằng dữ liệu thật,
  rules fallback zero-cost dùng chung registry, mở rộng contracts/SSE (`ui_payload`
  với `summary_card`/`chart_data`), lưu mảng `uiPayloads` vào DB + hydrate lại lịch sử
  sau reload và nâng cấp UI `/assistant` (thẻ tóm tắt, biểu đồ Recharts, trạng thái tool,
  badge đề xuất, chip câu hỏi gợi ý).
- **Cụm D — Milo Event Discovery & AI Planner (hoàn thành trong phiên):** engine
  ngày lễ Việt Nam tất định (Dương lịch + Âm lịch, thuật toán thiên văn Hồ Ngọc Đức),
  REST `GET /events/upcoming-holidays` (0 lời gọi LLM) và
  `POST /events/ai-plan-holiday` (chuỗi Groq → Gemini → OpenRouter → rules, chỉ
  dùng ngữ cảnh tài chính tổng hợp, không tự lưu sự kiện), tool L0
  `get_upcoming_holidays` + routing chat tiếng Việt, khối **"Milo gợi ý dịp lễ sắp
  tới"** trên trang Lịch (Thêm nhanh prefill, Milo lập kế hoạch có loader/preview/
  xác nhận), sidebar sự kiện sắp tới rỗng có Milo ngủ + gợi ý nhanh, và chip chat
  _"Sắp tới có lễ gì cần chuẩn bị tiền?"_. Câu trả lời chat về ngày lễ được rút gọn
  (tối đa 5 dịp + gợi ý chuẩn bị cho dịp gần nhất/được hỏi), hỗ trợ lọc `focus` khi
  hỏi lễ cụ thể, và bong bóng chat của Milo render xuống dòng/gạch đầu dòng/`**bold**`
  an toàn, dễ đọc.

---

## 1. Database (Prisma) — file mới

`apps/api/prisma/schema.prisma` — thêm 3 model AI + `DailyBudgetConfig`, cộng quan hệ
ngược trên `User`:

```prisma
enum ProposalStatus { PENDING APPROVED REJECTED EXPIRED FAILED }

model AiConversation {
  id, userId, title?, createdAt, updatedAt
  messages  AiMessage[]
  proposals AiActionProposal[]
}

model AiMessage {
  id, conversationId, role ('user'|'assistant'), content, miloMood?,
  metadata? (Json), uiPayloads? (Json @map("ui_payloads"), mảng UiPayload[]), createdAt
}

model AiActionProposal {
  id, userId, conversationId, actionType ('create_transaction'),
  summaryVi, payload (Json), payloadHash, status (ProposalStatus),
  idempotencyKey (unique), expiresAt, executedAt?, createdAt
}

model DailyBudgetConfig {
  id, userId (unique), enabled, totalAmount Decimal(18,2),
  startDate (Date), days Int, includedCategoryIds String[] @db.Uuid,
  createdAt, updatedAt
}
```

Migrations viết tay (role DB không có quyền `CREATEDB`/`CREATEROLE`):

- `apps/api/prisma/migrations/20261221010000_add_ai_milo_assistant/`
- `apps/api/prisma/migrations/20261221020000_add_daily_budget_config/`
- `apps/api/prisma/migrations/20261222000000_add_ai_message_ui_payloads/`

Cả ba đã áp dụng thành công bằng `prisma migrate deploy` lên DB dev thật.
Migration `20261222000000_add_ai_message_ui_payloads` thêm cột nullable
`ui_payloads JSONB` vào `ai_messages` để lưu mảng `UiPayload[]` phát ra trong một lượt
assistant (hàng cũ `null`; runtime luôn ghi `[]` hoặc mảng payload).
**Các tool của Track C không cần thêm bảng riêng** — các công cụ đọc/ghi đều dùng các bảng
và service nghiệp vụ hiện có (`Transaction`, `Account`, `Budget`/`BudgetItem`,
`SavingsGoal`, `AnnualGoal`, `Event`, `ShoppingItem`, `AiActionProposal`).
**Cụm D cũng không thêm bảng riêng** — ngày lễ được tính hoàn toàn trong bộ
nhớ bằng engine tất định; trạng thái `isAdded` đọc bảng `Event` hiện có theo `userId`
(khoảng ngày giao với cửa sổ truy vấn, lọc `deletedAt: null`).

---

## 2. Shared contracts (`packages/contracts/src`)

- `ai/sse.ts` — thêm `BudgetProgressSchema`, `SummaryCardSchema`,
  `ChartDataPointSchema`, `ChartDataSchema` (`type: 'bar' | 'pie'`, `title`, `data[]`
  với `label`/`value`/`secondaryValue?`/`color?`, `seriesLabels?`),
  `UiPayloadSchema = { summary_card?, chart_data? }`. `SseEventSchema` giờ là
  discriminated union 7 event: `status | milo_mood | text_delta | ui_payload |
proposal | error | done`.
- `ai/conversation.ts` — `AiMessageDtoSchema` thêm `uiPayloads: UiPayload[]` (tái dùng
  `UiPayloadSchema` từ `sse.ts`, mặc định `[]` khi vắng) bên cạnh `proposalId: string | null`
  để UI khôi phục badge đề xuất và render lại `summary_card`/`chart_data` sau khi tải lại
  trang.
- `events.ts` — bổ sung contracts cho Cụm D:
  - Hằng `UPCOMING_HOLIDAYS_DEFAULT_DAYS = 90`, `UPCOMING_HOLIDAYS_MAX_DAYS = 366`;
    `upcomingHolidaysQuerySchema` (coerce số nguyên 1..366, mặc định 90, chuỗi rỗng →
    mặc định).
  - `HolidaySuggestionItemDto` (`key`, `title`, `date`, `lunarLabel?`, `daysUntil`,
    `category`, `miloMood`, `defaultChecklist[]`, `isAdded`),
    `UpcomingHolidaysResponse` (`data`, `days`, `fromDate`).
  - `holidayPlanRequestSchema` (`holidayKey`, `title`, `date`, `customNote?`),
    `holidayChecklistSchema` (4–6 chuỗi), `holidayPlanAiResponseSchema` (shape JSON
    gửi LLM: `suggestedBudget`, `checklist`, `miloAdvice`, `miloMood` — không có
    `weeklySavingTarget`), `holidayPlanResponseSchema` (response API có tiền dạng
    canonical string và `weeklySavingTarget` do backend tính).
- `test/ai.spec.ts`, `test/events.spec.ts` (mới) — test schema contracts mới (gồm
  `uiPayloads` mặc định `[]` và parse array `summary_card`/`chart_data`); tổng bộ
  contracts hiện tại 95/95 pass.

---

## 3. Backend — module `ai` & `events`

Thư mục: `apps/api/src/modules/ai/`, `apps/api/src/domain/assistant/`.

### 3.1 Parser & ngày tháng tiếng Việt thuần (domain layer)

- `domain/assistant/vn-expense-parser.ts`:
  - Sửa bug tiếng lóng: **`cành` = nghìn (1.000đ)** (trước map nhầm thành triệu),
    thêm `chai` = triệu; giữ `k/nghìn/ngàn`, `tr/triệu/củ`, `tỷ/tỉ`, hậu tố `rưỡi`,
    dạng tắt `1m5`/`1k5`.
  - Bỏ qua số chỉ thời lượng (`3 ngày`, `2 tuần`, `3 năm`...) và ngày dạng gạch chéo
    (`20/12`) khi trích số tiền để tránh nhận nhầm thành tiền.
  - Bắt ngày tương đối (`hôm qua`, `hôm kia`, `ngày mai`), map tên category tiếng Anh
    có thật trong seed (`Food`, `Transportation`, `Shopping`, `Entertainment`,
    `Utilities`, `Healthcare`, `Personal`, `Other`).
- `domain/assistant/vn-date-range.ts` (mới) — toán ngày tất định, dùng chung cho cả
  override tham số tool lẫn rules fallback (múi giờ người dùng):
  - `hôm nay` → T..T; `tuần này` → Thứ Hai..T; `tuần trước` → Thứ Hai..Chủ Nhật tuần
    trước; `tháng này` → mùng 1..T; `tháng trước` → trọn tháng trước; `năm nay`/
    `năm trước`; `hôm qua`/`hôm kia`/`ngày mai`.
  - **`3 ngày trước` → đúng 1 ngày T−3**; **`3 ngày qua` / `3 ngày gần đây` / `3 ngày
vừa qua` → T−2..T** (gồm hôm nay).
  - Ngày tuyệt đối: `YYYY-MM-DD`, `dd/mm[/yyyy]`, `ngày D tháng M [năm YYYY]`; hỗ trợ
    khoảng `từ <ngày> đến <ngày>`.
  - `resolveVnMonth` cho ngân sách (`tháng này`, `tháng trước`, `YYYY-MM`,
    `tháng M [năm YYYY]`).
  - `resolveVnComparison` chỉ trả kết quả khi có dấu hiệu so sánh rõ ràng (`so sánh`,
    `so với`, `với`, `hơn`, `kém`, `chênh lệch`, `tăng hay giảm`...): tháng này (đến
    hôm nay) so với cùng cửa sổ ngày của tháng trước (clamp ngày cuối tháng); tuần này
    so với tuần trước cùng độ lệch thứ. Câu chỉ nói "chi tiêu tháng trước" không bị
    hiểu nhầm thành so sánh.
  - `vnTodayLabel` tạo nhãn có thứ tiếng Việt (`Thứ Hai, ngày YYYY-MM-DD`) đưa vào
    system prompt.
- Test: `vn-expense-parser.spec.ts`, `vn-date-range.spec.ts` (mới).

### 3.2 LLM Gateway & provider — tool calling, thêm OpenRouter

- `llm/types.ts` — định nghĩa transport tool-calling (`LlmToolSpec`, `LlmToolCall`,
  `LlmMessage` system/user/assistant/tool, `LlmChatRequest`, `LlmTurnResult`,
  `LlmGenerateOutcome`) và `normalizeFinalAnswer` (chấp nhận plain text hoặc JSON
  `{replyVi, miloMood}` có/không code fence). `llm/rules.provider.ts` cũ đã **xoá**;
  rules giờ là `RulesAssistantService` (mục 3.4).
- `llm/groq.provider.ts` — gọi `POST https://api.groq.com/openai/v1/chat/completions`:
  - `model` = `GROQ_MODEL` (mặc định `openai/gpt-oss-120b`; đã bỏ biến
    `GROQ_FAST_MODEL` cũ vì không còn bước Groq fast trong chuỗi).
  - `max_completion_tokens: 2048`, `temperature: 0.6`, `reasoning_effort: 'low'`,
    `include_reasoning: false`; **không gửi `response_format`** (để model tự do trả
    `tool_calls`, lượt cuối trả text).
  - Gửi `tools` (function schema) + `tool_choice: 'auto'` khi có tool; parse
    `message.tool_calls` (fallback id `call_N`), text có thể rỗng khi có tool call.
  - 429/5xx → `TransientLlmError`; lỗi khác (404 model bị gỡ, response rỗng...) → lỗi
    thường, không retry.
- `llm/gemini.provider.ts` — `gemini-2.5-flash`, `functionDeclarations` với schema đã
  sanitize cho OpenAPI subset của Gemini, `toolConfig` AUTO, map history
  assistant→model (functionCall) và tool→functionResponse (gộp liên tiếp cùng lượt
  user), bỏ qua `part.thought === true` để không lộ reasoning; 429/5xx transient.
- `llm/openrouter.provider.ts` (mới) — gọi
  `POST https://openrouter.ai/api/v1/chat/completions` (OpenAI-compatible) với
  `Authorization: Bearer <key>` + `X-Title: FinMate`; model mặc định
  `OPENROUTER_MODEL` = `openai/gpt-oss-120b:free`, `temperature: 0.4`,
  `max_tokens: 2048`; gửi `tools`/`tool_choice: 'auto'` khi có tool; parse
  `choices[0].message.tool_calls`/`content`; 429/5xx transient, lỗi khác không retry.
  Thông điệp lỗi không chứa body response, prompt hay API key.
- `tool-schema.ts` (mới) — nguồn duy nhất chuyển Zod 4 → JSON Schema
  (`z.toJSONSchema(schema, { io: 'input', target: 'draft-2020-12' })`, bỏ `$schema`)
  dùng chung cho Groq, Gemini và OpenRouter; `sanitizeSchemaForGemini` viết hoa `type`,
  lọc keyword theo allowlist, bỏ `additionalProperties`/`default`.
- `llm/llm-gateway.service.ts` — mỗi lượt agent gọi theo chuỗi:
  **Groq main → Gemini → OpenRouter → rules** (gateway trả `turn: null` cho rules để
  orchestrator chạy fallback). Retry 1 lần (300ms) cho lỗi transient (429/5xx/timeout
  `AbortError`); lỗi 404/sai định dạng bỏ qua ngay. `MILO_LLM_PROVIDER` mở rộng enum
  `auto|groq|gemini|openrouter|rules` để ép 1 provider hoặc rules. Log JSON có cấu
  trúc `requestId, model, provider, toolCalls (tên), hasFinalText, latencyMs,
fallbackReason` — **không log tin nhắn, tham số/kết quả tool, PII hay API key**.
- `config/env.ts` + `.env.example` — thêm `OPENROUTER_API_KEY` (và alias cũ
  `OPEN_ROUTER` đang có trong `.env` local), `OPENROUTER_MODEL`; bỏ
  `GROQ_FAST_MODEL`; cập nhật enum `MILO_LLM_PROVIDER`. Không in/ghi giá trị key.
- `llm/llm.module.ts` (mới) — export `LlmGatewayService` dùng chung cho `AiModule`
  (chat/agent loop) và `EventsModule` (AI holiday planner), tránh trùng provider DI.

### 3.3 Tool Registry & 12 công cụ (11 L0 + 1 L2)

`tool-registry.service.ts` (mới) + `tools/`:

- `tools/types.ts` — `ToolContext { userId, timezone, todayLocal, now }` (userId chỉ
  lấy từ JWT), `ToolDefinition` gồm `name, description, inputSchema (Zod 4), level:
'L0' | 'L2', statusMessage, execute(args, ctx)`; `ToolResult { content (JSON string
cho LLM), fallbackText (câu tiếng Việt tất định), uiPayload? (tối đa 1 payload mỗi
tool call), suggestedMood?, proposal? }`; `ToolError`.
- `tools/format.ts` — format tiền VND/ký hiệu/ngày/phần trăm, chuẩn hoá tên.
- `tools/finance-tools.ts` — 6 tool L0:
  1. `get_spending_summary` — tổng chi/thu/net, số giao dịch, top 5 category kèm %,
     lọc `categoryName?`; trả `summary_card` + `chart_data` pie. (Bổ sung tham số
     `categoryId?` cho `LedgerMetricsService.summary/categoryBreakdown` — `common/
ledger-metrics.service.ts` — vẫn giữ filter `userId` + `deletedAt: null`.)
  2. `get_transactions` — danh sách giao dịch trong khoảng ngày, lọc loại/category/tài
     khoản/tìm kiếm, `limit` (tối đa hợp lý); trả summary ngắn + dữ liệu giao dịch.
  3. `get_account_balances` — số dư từng tài khoản đang hoạt động + tổng số dư,
     `summary_card`.
  4. `get_budget_status` — ngân sách tháng (`month?`, mặc định tháng hiện tại): kế
     hoạch/thực tế/còn lại/% sử dụng/trạng thái theo hạng mục; **không có ngân sách →
     `items: []` + câu nhắc nhẹ nhàng** (`encouragement`); mood theo trạng thái tổng:
     `OVER` (>100%) → `sad`, `WARNING` (≥80%) → `warning`, `OK` → `encouragement`;
     `summary_card.budgetProgress` + `chart_data` bar (Kế hoạch/Thực tế).
  5. `compare_periods` — 4 ngày kỳ A/kỳ B, tính chênh lệch tiền + % tất định, thay đổi
     theo category; biểu đồ bar + summary card.
  6. `estimate_purchase_impact` — ước tính tác động khoản chi `amount` (+
     `categoryName?`) lên số dư khả dụng và ngân sách tháng (trạng thái dự phóng),
     **không ghi giao dịch**.
- `tools/planning-tools.ts` — 5 tool L0: 7. `get_savings_goals` — mục tiêu tiết kiệm, empty-safe (câu trả lời thân thiện khi
  chưa có). 8. `get_annual_goals` — mục tiêu năm (`year?`), empty-safe. 9. `get_upcoming_events` — sự kiện/kỷ niệm/hóa đơn sắp tới trong `days` (mặc định
  30, tối đa 365, bỏ `CANCELLED`); mọi chi phí ghi rõ **ước tính** từ kế hoạch,
  không phải giao dịch thật; empty-safe. 10. `get_upcoming_holidays` (mới, Cụm D) — gọi
  `EventsHolidayService.listUpcoming(userId, days)` (mặc định 90, tối đa 366);
  nhận thêm `focus?` (tên lễ cụ thể, vd "Tết Nguyên Đán", "Noel") để lọc đúng dịp;
  trả JSON gọn `{ days, fromDate, totalUpcoming, focusedHolidayKey?, note,
responseGuide, suggestedReply, holidays[] (tối đa 5), remainingCount?,
featuredChecklist }`: mỗi holiday chỉ còn key/title/date/lunarLabel/daysUntil/
  category/miloMood/isAdded (không nhồi `defaultChecklist` từng dịp);
  `featuredChecklist` tối đa 3 mục của dịp gần nhất/được hỏi, ưu tiên mục ngân sách/
  chi phí. fallback tiếng Việt liệt kê tối đa 5 dịp + `… và N ngày lễ khác.` +
  một dòng gợi ý chuẩn bị; khi có `focus` chỉ nêu đúng dịp đó. Khớp `focus` bỏ dấu;
  "Tết"/"Tết Nguyên Đán" khớp key `tet-am-*` để không lẫn Tết Dương lịch. mood theo
  dịp gần nhất/được hỏi; empty-safe. `PlanningToolDeps` thêm
  `eventsHoliday: Pick<EventsHolidayService, 'listUpcoming'>`. 11. `get_shopping_list` — danh sách mua sắm dự kiến (PLANNED) kèm giá ước tính, ưu
  tiên, ngày dự định, tổng ước tính; empty-safe.
- `tools/propose-transaction.ts` — 1 tool **L2**: 12. `propose_transaction` — chỉ chọn tài khoản mặc định đang hoạt động + danh mục
  (khớp/gợi ý/mặc định) và trả draft `{ summaryVi, payload }`; **không bao giờ ghi
  giao dịch**. Orchestrator lưu thành `AiActionProposal` PENDING qua
  `ProposalService` (TTL 15 phút, hash SHA-256, chặn double-click nguyên tử
  `WHERE status='PENDING'`); người dùng phải bấm Lưu trong UI.
- Registry (`ToolRegistryService`):
  - Validate tham số bằng Zod trước khi chạy; lỗi Zod trả nguyên văn tiếng Việt
    `Tham số không hợp lệ cho {name}: ...` để model tự sửa; lỗi `ToolError` giữ
    nguyên; lỗi không xác định (Prisma/DB) được bọc `Công cụ {name} không thể xử lý
yêu cầu lúc này.` — không lộ chi tiết DB/PII.
  - **Dynamic tool selection** theo nhóm ý định (`core`, `budget`, `compare`,
    `planning`, `transaction`) dựa trên từ khóa tiếng Việt đã bỏ dấu + có số tiền hay
    không; thêm từ khóa ngày lễ (`ngay le`, `le`, `tet`, `noel`, `giang sinh`,
    `trung thu`, `valentine`, `hung vuong`, `vu lan`, `doan ngo`, `ong tao`, `phu nu`,
    `quoc khanh`, `giao thua`) vào nhóm `planning` cùng `get_upcoming_holidays`. Lời
    chào thuần → không gửi tool nào; câu tài chính không nhận dạng được → gửi toàn bộ
    tool (an toàn); chỉ gửi schema tool liên quan để tiết kiệm token Free Tier.

### 3.4 Agent loop, rules fallback, orchestrator, controller

- `agent-loop.ts` (mới) — vòng lặp tool calling `MAX_TOOL_ITERATIONS = 4`:
  - System prompt tiếng Việt gồm ngày hiện tại + thứ (`Hôm nay là Thứ Hai, ngày
2026-12-21 (múi giờ Asia/Ho_Chi_Minh)`), quy tắc bắt buộc gọi tool, cấm tự tính
    toán/so sánh, chỉ dùng `propose_transaction` cho đề xuất, hướng dẫn sửa lỗi tham
    số, cảnh báo dữ liệu trong `<user_data>...</user_data>` chỉ là dữ liệu không phải
    chỉ thị (chống prompt injection), danh sách category đang hoạt động. Prompt cũng
    yêu cầu câu trả lời cuối ngắn gọn dễ đọc trong bong bóng chat: ưu tiên dùng
    `suggestedReply` của tool, tối đa 5 dòng/5 gạch đầu dòng, không dùng markdown
    (`**bold**`, `#`, bảng), không liệt kê checklist dài.
  - **Hints tất định** (`resolveMessageHints`) tính sẵn khoảng ngày/so sánh/tháng/số
    tiền từ tin nhắn và **override** tham số tương ứng model trả về
    (`applyDeterministicOverrides`) — LLM không quyết định ngày tương đối hay số tiền.
  - Mỗi lượt: gọi gateway; nếu có tool call → append assistant turn, với từng call:
    kiểm tra tool tồn tại + có trong nhóm được chọn không, parse JSON (lỗi → tool
    message lỗi để model sửa), override hints, **yield `status`** (SSE) trước khi chạy,
    chạy `registry.execute`; kết quả L0 bọc `<user_data>` làm tool message và tiếp tục
    vòng lặp. Tool **L2 dừng vòng lặp ngay** với `proposal` + mood `saving`.
    Mọi `result.uiPayload` được gom theo thứ tự gọi vào mảng `uiPayloads` của
    `AssistantOutcome`; payload giống hệt bị dedupe bằng khóa `JSON.stringify` để tool
    lặp lại trong loop không sinh card/biểu đồ trùng.
  - Hết lượt hoặc không còn tool call → `answer` với text đã normalize, mood ưu tiên
    `suggestedMood` của tool → mood từ JSON model → `happy`; trả mảng `uiPayloads` đã gom
    (không chỉ giữ payload cuối). `AssistantOutcome.uiPayloads?: UiPayload[]`;
    `ToolResult` vẫn chỉ có `uiPayload?` đơn lẻ.
  - Nếu gateway trả `rules`/null → yield `fallback`; nếu hết `MAX_TOOL_ITERATIONS` →
    trả `fallbackText` tất định của tool thành công cuối cùng.
- `rules-assistant.service.ts` (mới, thay `rules.provider.ts`) — fallback zero-cost
  không mạng, **chạy trực tiếp cùng các tool L0 qua registry** (cùng SQL/math):
  so sánh kỳ → mục tiêu tiết kiệm/năm → **ngày lễ sắp tới** → sự kiện sắp tới → danh
  sách mua sắm → ước tính mua → ngân sách → số dư → tổng chi tiêu theo khoảng ngày
  (+ danh sách giao dịch nếu hỏi "tiêu gì") → tạo đề xuất giao dịch qua
  `propose_transaction` → giữ parser chào hỏi/chitchat/thiếu số tiền/nhiều số tiền.
  Nhánh ngày lễ đặt **trước** nhánh `EVENT_PHRASES` để câu "sắp tới có ngày lễ gì"
  không bị route nhầm sang `get_upcoming_events`; tên lễ cụ thể (Tết, Noel, Giáng
  sinh, Trung Thu, Valentine, Hùng Vương, Vu Lan, Đoan Ngọ, Ông Táo, Quốc khánh,
  Giao thừa, Phụ nữ, Nhà giáo) dùng `days=366` kèm `focus` canonical qua
  `HOLIDAY_FOCUS_RULES`/`resolveHolidayFocus` (vd "Tết" → "Tết Nguyên Đán",
  "Tết Dương lịch" ưu tiên trước "Tết"), câu hỏi lễ chung dùng `days=90` và không
  truyền `focus`; có "`N ngày`" thì parse và kẹp 1..366; nếu có ý hỏi tiền/ngân sách
  (`bao nhiêu tiền`, `chuẩn bị bao nhiêu`, `ngân sách`, `chi phí`, `tiết kiệm`...) thì
  gọi thêm `get_account_balances` và nối fallbackText. Có guard `lookupAllowed`,
  `isEstimate`, `isCapture` để câu hỏi tra cứu không bị hiểu nhầm thành ghi giao dịch
  và câu "nếu mua ... ảnh hưởng ngân sách" không bị hiểu nhầm thành xem ngân sách;
  vẫn giữ lời chào và luồng capture giao dịch như các test cũ yêu cầu.
  Gom mọi payload của các tool trong cùng câu trả lời (nhiều tool như ngày lễ + số dư,
  tổng chi + giao dịch, tiết kiệm + mục tiêu năm) theo đúng thứ tự gọi qua
  `uiPayloadsOf(...)` vào `uiPayloads` của outcome.
- `ai-orchestrator.service.ts`:
  - `userId` lấy từ JWT ở controller; kiểm tra `conversationId` thuộc user (sai →
    SSE `error` + `done`).
  - Chạy agent loop; khi `fallback` thì chạy rules; sau đó **persist trong 1
    transaction Prisma**: `AiMessage` user, tạo `AiActionProposal` PENDING nếu có
    proposal, `AiMessage` assistant ghi metadata `provider, model, toolsUsed,
iterations, proposalId?` và cột `uiPayloads` (mảng `UiPayload[]` phát ra trong lượt),
    cập nhật `updatedAt` conversation.
  - Thứ tự phát SSE cuối: các `status` (trong lúc chạy tool) → **`milo_mood` →
    `text_delta` → từng `ui_payload` theo thứ tự mảng → `proposal?` → `done`**.
- `ai.controller.ts` — route giữ nguyên (`POST /ai/chat/stream`, `GET/DELETE
/ai/conversations`, `GET /ai/conversations/:id`, `POST /ai/proposals/:id/approve`,
  `POST /ai/proposals/:id/reject`, tất cả yêu cầu Bearer auth). `getConversation` map
  thêm `proposalId` cho từng message từ metadata để UI khôi phục badge, và trả
  `uiPayloads` đọc an toàn bằng `UiPayloadSchema.array().safeParse` (fallback payload đơn /
  legacy `metadata.uiPayload`; lọc bỏ object rỗng không có `summary_card` lẫn `chart_data`)
  để row cũ (`ui_payloads` null) hoặc JSON hỏng không làm lỗi lịch sử.
- `ai.module.ts` — import `LlmModule` (dùng chung `LlmGatewayService`), đăng ký
  providers `AiOrchestratorService, ProposalService, ToolRegistryService,
RulesAssistantService` và import các module nghiệp vụ (Accounts, Categories,
  Budgets, SavingsGoals, AnnualGoals, Events, Shopping, Transactions) để inject
  service thật (không truy cập Prisma trực tiếp trong tool).
- `assistant-types.ts` — kiểu outcome/event nội bộ (`AssistantOutcome`,
  `AssistantLoopEvent`); `AssistantOutcome` có `uiPayloads?: UiPayload[]` gom từ mọi tool
  trong lượt; `AssistantProvider` mở rộng `'groq' | 'gemini' | 'openrouter' | 'rules'`.
- `daily-budget` module (Cụm B) giữ nguyên: `GET/PATCH /daily-budget-config`, upsert
  theo `userId`, validate category thuộc user.

### 3.5 Event Discovery & AI Planner — Cụm D (`domain/events`, module `events`)

- **Engine ngày lễ tất định** (`apps/api/src/domain/events/`):
  - `lunar-calendar.ts` (mới) — cài đặt thuần TypeScript thuật toán thiên văn Hồ Ngọc
    Đức (múi giờ UTC+7, không thư viện ngoài, không đọc đồng hồ, không mạng):
    `jdFromDate`, `jdToDate`, `solarToLunar`, `lunarToSolar`, `formatSolarDate`,
    `parseSolarDate`, `addSolarDays`, `daysBetweenSolarDates`. Kết quả thuần nên cùng
    input luôn ra cùng ngày lễ; LLM **không bao giờ** đoán/tính ngày.
  - `vn-holidays.ts` (mới) — `solarHolidays(year)`, `lunarHolidays(lunarYear)`,
    `upcomingHolidays({ fromDate, days })` (lọc trong `[fromDate, fromDate+days]`,
    sắp xếp ngày gần nhất trước, dedup theo `key`, tính `daysUntil`),
    `findHolidayByKey(key)` (suy năm từ 4 chữ số cuối khóa rồi quét năm đó),
    `normalizeHolidayTitle`/`isEquivalentHolidayTitle` (NFD bỏ dấu, `đ`→`d`,
    lowercase, gom ký tự không phải chữ/số thành space; so khớp bằng hoặc chứa nhau).
  - Dương lịch (13 dịp/năm, key `slug-năm`): Tết Dương lịch 01/01, Valentine 14/02,
    Quốc tế Phụ nữ 08/03, Giải phóng miền Nam 30/04, Quốc tế Lao động 01/05, Quốc tế
    Thiếu nhi 01/06, Quốc khánh 02/09, Phụ nữ Việt Nam 20/10, Halloween 31/10, Nhà
    giáo Việt Nam 20/11, Đêm Giáng sinh (Noel) 24/12, Giáng sinh 25/12, Giao thừa
    Dương lịch 31/12. Noel 24/12 (`noel-2026`) và Giáng sinh 25/12
    (`giang-sinh-2026`) là hai dịp riêng; 30/04 và 01/05 cũng riêng.
  - Âm lịch (key `slug-năm`): Tết Nguyên Đán gồm Giao thừa (`tet-am-eve-Y`), Mùng 1
    (`tet-am-Y`), Mùng 2 (`tet-am-2-Y`), Mùng 3 (`tet-am-3-Y`) trên 4 ngày liên tiếp;
    Rằm tháng Giêng 15/01 ÂL, Giỗ Tổ Hùng Vương 10/03 ÂL, Tết Đoan Ngọ 05/05 ÂL, Lễ
    Vu Lan 15/07 ÂL, Tết Trung Thu 15/08 ÂL, Ông Công Ông Táo 23/12 ÂL. Mỗi dịp có
    `lunarLabel` (vd `1/1 ÂL`, `10/3 ÂL`, `15/8 ÂL`), `category` (`ANNIVERSARY` cho
    Valentine/Quốc tế Phụ nữ/Phụ nữ Việt Nam/Nhà giáo Việt Nam; còn lại `HOLIDAY`),
    `miloMood` và `defaultChecklist` 4–6 mục.
  - Test `vn-holidays.spec.ts` khẳng định các mốc chính xác: Noel 2026 = 24/12/2026,
    Tết Dương lịch 2027 = 01/01/2027, Tết Nguyên Đán 2027 = 06/02/2027, Valentine
    2027 = 14/02/2027, Giỗ Tổ Hùng Vương 2027 = 16/04/2027, Tết Trung Thu 2027 =
    15/09/2027; cùng round-trip Âm/Dương, sắp xếp, dedup, Giao thừa + Mùng 1–3 liên
    tiếp, tìm theo key ngoài cửa sổ ngắn và chuẩn hóa tiêu đề.
- **`events-holiday.service.ts` + REST**:
  - `GET /events/upcoming-holidays?days=90` (`UpcomingHolidaysQuery`: mặc định 90,
    kẹp/validate 1..366) — `listUpcoming(userId, days)`: lấy timezone người dùng,
    `fromDate` hôm nay theo múi giờ đó, gọi engine, truy vấn `Event` hiện có của
    đúng `userId` (`deletedAt: null`, giao khoảng ngày có buffer) để tính `isAdded`
    (sự kiện có ngày local start..end chứa ngày lễ và tiêu đề tương đương); trả
    `{ data, days, fromDate }`. **0 lời gọi LLM** — mở `/calendar` hay gọi endpoint
    này chỉ chạy engine + 1 truy vấn DB.
  - `POST /events/ai-plan-holiday` (200 OK) body `{ holidayKey, title, date,
customNote? }` — `planHoliday(userId, input, requestId)`:
    - Ngày lễ lấy từ engine theo `holidayKey` nếu khớp (ghi đè `date` client gửi),
      `daysUntil = max(0, daysDiff)`; ngữ cảnh tài chính **chỉ tổng hợp**:
      `AccountsService.list(userId, { includeArchived: false }).summary.totalBalance`
      và `LedgerMetricsService.summary(userId, fromDate-90, fromDate+1).netExpenses
/ 3n` (chi tiêu trung bình tháng 90 ngày gần nhất). Không gửi giao dịch/tên
      tài khoản/PII cho LLM.
    - Gọi `LlmGatewayService.generate` với system prompt tiếng Việt yêu cầu **chỉ**
      trả JSON `{ suggestedBudget, checklist (4–6), miloAdvice (1–2 câu), miloMood }`,
      cấm tự tính `weeklySavingTarget`/đổi ngày; toàn bộ dữ liệu người dùng bọc trong
      `<user_data>...</user_data>`; `tools: []`; parse JSON có/không code fence rồi
      Zod `holidayPlanAiResponseSchema`. Provider `rules`/lỗi/JSON sai shape → fallback.
    - `suggestedBudget` từ LLM hoặc `fallbackHolidayBudgetCents` tất định: rule theo
      tiền tố khóa (`tet-am`: 25% chi tiêu tháng hoặc 1.500.000đ; `ong-cong-ong-tao`:
      15% / 800.000đ; `noel`/`giang-sinh`: 15% / 1.000.000đ; `trung-thu`/`valentine`:
      10% / 500.000đ; mặc định 10% / 500.000đ), nếu tổng số dư dương thì chặn trần
      50% số dư. `weeklySavingTarget` **luôn do code tính**
      `computeWeeklySavingTargetCents`: `weeks = max(1, ceil(daysUntil/7))`,
      `weekly = ceil(budgetCents / weeks)` (budget 0 → 0), trả canonical money string.
      Checklist fallback 4–6 mục từ template dịp lễ (hoặc 4 mục generic); advice/mood
      fallback theo dịp. Response validate `holidayPlanResponseSchema`; log JSON có
      cấu trúc `{ requestId, holidayKey, provider: 'llm'|'rules', daysUntil }` —
      không log prompt/kết quả/API key/PII.
    - **Không ghi DB, không tự tạo sự kiện** — người dùng phải bấm "Áp dụng & Tạo sự
      kiện" (mở dialog đã prefill) rồi lưu qua `POST /events` mới tạo thật.
  - `events.controller.ts`: thêm route `GET /events/upcoming-holidays` (khai báo
    trước `GET :id`) và `POST /events/ai-plan-holiday` (`@HttpCode(200)`), dùng
    `parseInput` + `requestIdFor(req)`; mọi scope theo `userId` từ JWT
    (`@CurrentUser()`), không `coupleSpaceId`.
  - `events.module.ts`: import `TransactionsModule`, `AccountsModule`, `LlmModule`;
    provider + export thêm `EventsHolidayService` để `EventsModule` phục vụ cả REST
    lẫn `ToolRegistryService` của AI module.

---

## 4. Frontend (`apps/web/src`)

### 4.1 Milo chat (`features/milo-chat/`) — nâng cấp Track C

`MiloChatWorkspace.tsx`:

- Hiển thị `status` SSE trong `<MiloLoader variant="chat" message={statusMessage ??
'Milo đang soạn câu trả lời...'} />` khi đang stream.
- Mỗi message assistant giữ `uiPayloads?: UiPayload[]`: SSE `ui_payload` nối thêm vào
  mảng trong lúc stream; lịch sử (`GET /ai/conversations/:id`) hydrate
  `message.uiPayloads` vào cùng shape state để render lại card/biểu đồ sau F5; render
  từng payload trong khung `max-w-[440px] space-y-2`.
- Render `ui_payload`:
  - `summary_card`: tiêu đề, khoảng ngày, tổng chi/tổng thu/net/số giao dịch, và nếu
    có `budgetProgress` thì hiển thị thanh tiến độ + nhãn trạng thái (`Ổn định` /
    `Sắp chạm giới hạn` / `Vượt ngân sách`) theo palette `#72CDB1`, `#A78BFA`,
    `#F5A9C7`, `#172541`, `#FFF8EC`. Ẩn dòng khoảng ngày phụ khi tiêu đề đã chứa đúng
    chuỗi ngày (`card.title.includes(dateRangeText)`) để không lặp ngày.
  - `chart_data`: **Recharts 3** — biểu đồ cột (`BarChart`) cho `type: 'bar'` (hỗ trợ
    `seriesLabels`, `secondaryValue` màu) và biểu đồ tròn (`PieChart`) cho
    `type: 'pie'`; palette `#72CDB1`, `#A78BFA`, `#F5A9C7`, `#172541`, `#FFF8EC`;
    gắn `role="img"` + aria-label cho accessibility/test; tắt animation. Legend pie
    không truncate tên category (`min-w-[190px] flex-1`, tên `break-words`, số tiền
    `whitespace-nowrap`).
- Bong bóng chat dùng `MiloMascot` (`MiloMascot.tsx`) render **có cấu trúc** thay vì
  text thô: tách dòng, gạch đầu dòng `-`/`*`/`•`, heading `#`, `**bold**` → `<strong>`
  (không dùng `dangerouslySetInnerHTML`), giữ xuống dòng và wrap từ dài; chat truyền
  `speechBubbleClassName="max-w-[min(78vw,420px)]"` để câu trả lời dài dễ đọc hơn.
- Badge dưới tin nhắn có đề xuất: `Đã lưu` (approve), `Đã huỷ` (reject), `Hết hạn`
  (expired). Với lịch sử khôi phục (`GET /ai/conversations/:id`), badge suy ra từ
  `message.proposalId` + `proposals[].status/expiresAt`, tính hết hạn theo tick 30s;
  lỗi local/expired khi `expiresAt <= now` đánh dấu `EXPIRED`.
- Chip câu hỏi gợi ý mới: **"Hôm nay tiêu bao nhiêu?"**, **"Tổng chi tiêu tuần này"**,
  **"3 ngày trước tiêu gì?"**, **"Số dư tài khoản"**, **"So sánh với tháng trước"**,
  và (Cụm D) **"Sắp tới có lễ gì cần chuẩn bị tiền?"**.
- Sau khi duyệt đề xuất: invalidate TanStack Query các key `['accounts']`,
  `['dashboard']`, `['transactions']`, `['daily-budget']`, `['daily-budget-config']`,
  `['categories']` để các trang liên quan refetch dữ liệu mới.
- Giữ nguyên các hành vi cũ: chống double-click bằng `useRef` đồng bộ, sửa payload
  trước khi duyệt, khôi phục hội thoại từ `sessionStorage`, `useProposalEditOptions`.

`MiloChatWorkspace.test.tsx` — 10 test: stream status + chart cột, summary card ngân sách

- pie chart, badge `Đã lưu`/`Đã huỷ` trực tiếp, badge khôi phục lịch sử
  `Đã lưu`/`Đã huỷ`/`Hết hạn`, test hydrate `message.uiPayloads` từ lịch sử render lại
  summary card + pie chart (ngày không lặp, nhãn legend `Transportation` không bị cắt),
  và test stream câu trả lời ngày lễ markdown-style được render thành bullet + `<strong>`,
  không còn lộ `**`. `MiloMascot.test.tsx` cũng thêm test format nhiều dòng/gạch đầu
  dòng/`**bold**` và override chiều rộng bong bóng.

Các file khác của Milo (Cụm A/B) giữ nguyên: `sse-client.ts` (fetch POST stream +
validate Zod từng event), `MiloChatWorkspace.lazy.tsx`, `useProposalEditOptions.ts`,
`AssistantPage.tsx`, `components/milo/MiloLoader.tsx`.

### 4.2 Ngân sách hàng ngày & tồn đọng

- `useDailyBudget.ts` đã chuyển sang TanStack Query v5 gọi API thật (categories,
  `daily-budget-config`, transactions theo kỳ); `BudgetPage.tsx` dùng
  `<DataLoadState>`, `BudgetSettingsCard` nhận categories từ API; `daily-budget-storage.ts`
  đã xoá.
- **Vẫn còn tồn đọng:** `savings-goals`/`annual-goals` phía frontend vẫn dùng
  localStorage (backend đã có service/API thật và tool đọc chúng; UI chưa chuyển).

### 4.3 Milo Event Discovery & AI Planner (`features/calendar/`)

- `calendar-api.ts` — thêm `fetchUpcomingHolidays(days)` gọi
  `GET /events/upcoming-holidays?days=...` và `fetchHolidayPlan(request)` gọi
  `POST /events/ai-plan-holiday`; import types
  (`HolidayPlanRequest`, `HolidayPlanResponse`, `UpcomingHolidaysResponse`) từ
  `@finmate/contracts`.
- `types.ts` — thêm `EventFormPrefill` (`title?`, `description?`, `category?`,
  `startDate?`, `endDate?`, `allDay?`, `startTime?`, `endTime?`, `location?`,
  `notes?`, `checklist?`) cho dialog tạo sự kiện.
- `useHolidays.ts` (mới) — hook `useUpcomingHolidays()` trả `{ holidays, isLoading,
error, retry, refetch, planHoliday }`. Chế độ thật (dev/build): TanStack Query key
  `['upcoming-holidays', userId, 366]`, `enabled: !USE_PREVIEW_STORES && Boolean(user)`,
  `staleTime: 60_000`, gọi `fetchUpcomingHolidays(366)` (cửa sổ 1 năm để luôn có 3–4
  dịp gần nhất chưa thêm); `planHoliday` chỉ gọi `fetchHolidayPlan` khi người dùng
  bấm. Chế độ test (`USE_PREVIEW_STORES`): trả fixture `PREVIEW_HOLIDAYS` và
  `buildPreviewHolidayPlan` (dùng `setTimeout(..., 0)` để trạng thái loader quan sát
  được trong test).
- `holiday-preview.ts` (mới) — 6 fixture ngày lễ tất định cho unit test (`noel-2026`,
  `tet-duong-2027`, `tet-am-2027` kèm `1/1 ÂL`, `valentine-2027`,
  `gio-to-hung-vuong-2027` kèm `10/3 ÂL`, `trung-thu-2027` kèm `15/8 ÂL`) và
  `buildPreviewHolidayPlan` mô phỏng fallback của API (Tết Âm lịch 1.500.000đ,
  Noel/Giáng sinh 1.000.000đ, còn lại 800.000đ; tuần = `ceil(days/7)`; tiền canonical
  `.00`; checklist/advice/mood theo dịp). Chỉ dùng trong preview test, app thật luôn
  gọi API.
- `components/EventFormDialog.tsx` — nhận `prefill?: EventFormPrefill`; khi
  `event === null` lấy giá trị khởi tạo từ `prefill` (title, description, category,
  startDate/endDate mặc định `allDay: true`, startTime/endTime, location, notes) và
  map `prefill.checklist` thành `EventChecklistItem[]` (`createPreviewId('chk')`,
  `done: false`). Khi sửa sự kiện có sẵn (`event != null`) bỏ qua prefill; dialog
  lazy giữ nguyên props và tự forward `prefill`.
- `CalendarPage.tsx`:
  - Khối **"Milo gợi ý dịp lễ sắp tới"** (`section` với heading, nền gradient ấm):
    lọc `!holiday.isAdded && !hiddenHolidayKeys.has(key)`, sắp theo `daysUntil`/ngày,
    lấy tối đa 4 thẻ. Mỗi thẻ `<article aria-label={title}>` có mascot Milo theo
    `miloMood` (`MILO_IMAGES`/`MILO_ALT_TEXT`), tên dịp lễ, ngày Dương lịch
    `formatDateVi(date)` + ` · lunarLabel` nếu có, badge đếm ngược (`Hôm nay` / `Ngày
mai` / `Còn N ngày`), chip category, 2 nút:
    - **Thêm nhanh**: mở `EventFormDialog` đã prefill title/category/ngày bắt đầu =
      ngày kết thúc = ngày lễ, `allDay: true`, checklist mặc định; lưu xong thêm vào
      lịch, ẩn thẻ và `refetch` danh sách lễ.
    - **Milo lập kế hoạch**: gọi `POST /events/ai-plan-holiday`; hiển thị
      `<MiloLoader variant="chat" message="Milo đang tính ngân sách & checklist..." />`
      khi chờ; xong hiển thị panel **"Kế hoạch của Milo · {title}"** gồm lời khuyên
      `miloAdvice`, 3 chỉ số (`Ngân sách gợi ý` qua `formatVnd(moneyStringToNumber)`,
      `Tiết kiệm mỗi tuần`, `Ngày diễn ra`), danh sách checklist, nút **"Áp dụng &
      Tạo sự kiện"** (mở dialog prefill title, description = `miloAdvice`, category/ngày
      lễ, checklist kế hoạch — người dùng xem lại/sửa rồi bấm Lưu mới ghi thật) và
      **"Huỷ"** (đóng preview). Trạng thái lỗi có `role="alert"` + nút Thử lại; dùng
      `planRequestRef` bỏ qua response cũ khi người dùng bấm dịp khác; preview không
      bao giờ tự lưu hay gọi `POST /events`. Khi lưu sự kiện từ dialog gắn
      `holidayKey`, `markHolidayAdded` thêm key vào `hiddenHolidayKeys` và gọi
      `refetchHolidays()`.
  - Sidebar **"Sự kiện sắp tới"** khi rỗng: khung dashed có ảnh Milo ngủ
    `/milo/SLEEPING.png` (`alt="Milo đang ngủ"`), câu "Chưa có sự kiện nào sắp tới.",
    và tối đa 3 chip gợi ý nhanh từ `holidaySuggestions` (vd `Đêm Giáng sinh (Noel)
2026 · 24/12/2026`), bấm mở dialog Thêm nhanh đã prefill.
- `features/milo-chat/MiloChatWorkspace.tsx` — thêm chip
  **"Sắp tới có lễ gì cần chuẩn bị tiền?"** vào `SUGGESTIONS`.
- Test frontend:
  - `calendar-api.test.ts` — thêm test `fetchUpcomingHolidays(366)` gọi
    `GET /api/v1/events/upcoming-holidays?days=366` và `fetchHolidayPlan` POST
    `/api/v1/events/ai-plan-holiday` đúng body JSON.
  - `CalendarPreview.test.tsx` — 17 test (+4): khối gợi ý lễ hiển thị ngày
    Dương/Âm, đếm ngược, 4 thẻ, nút hành động; Thêm nhanh mở dialog prefill, lưu tạo
    sự kiện đúng checklist và ẩn thẻ; Milo lập kế hoạch hiện loader rồi preview
    (`1.500.000đ`, `214.286đ`, checklist) mà không tự lưu, bấm "Áp dụng & Tạo sự
    kiện" mở dialog prefill rồi lưu tạo sự kiện với 5 mục checklist; sidebar sự kiện
    rỗng có Milo ngủ + chip gợi ý mở dialog prefill.
  - `MiloChatWorkspace.test.tsx` — danh sách chip kiểm tra có thêm chip lễ.

---

## 5. Vấn đề đã gặp và cách xử lý

- **`cành` bị hiểu nhầm thành triệu** → sửa thành nghìn, thêm `chai`; thêm test.
- **Số ngày/ngày tháng bị nhận nhầm là số tiền** ("3 ngày", "20/12") → parser bỏ qua
  token thời lượng/ngày khi trích tiền; test đi kèm.
- **Model Groq cũ bị gỡ khỏi gói Free** → mặc định
  `GROQ_MODEL=openai/gpt-oss-120b`; khi chuyển sang tool calling bỏ `response_format`
  và dùng `max_completion_tokens: 2048`, `reasoning_effort: low`,
  `include_reasoning: false`. Bỏ hẳn `GROQ_FAST_MODEL` (không còn bước Groq fast);
  thêm **OpenRouter** làm bước dự phòng thứ 3 (`OPENROUTER_MODEL` mặc định
  `openai/gpt-oss-120b:free`, `OPENROUTER_API_KEY`, nhận alias cũ `OPEN_ROUTER` trong
  `.env` local) trước khi rơi về `rules`. `MILO_LLM_PROVIDER` thêm giá trị
  `openrouter`.
- **Thiếu provider dùng chung giữa chat và event planner**: tách `LlmModule` export
  `LlmGatewayService`; `AiModule` và `EventsModule` cùng import để không đăng ký trùng
  provider DI.
- **Chat hỏi ngày lễ bị route nhầm sang sự kiện**: `rules-assistant.service.ts` đặt
  nhánh `HOLIDAY_PHRASES` trước `EVENT_PHRASES`, tên lễ cụ thể dùng cửa sổ 366 ngày
  còn câu hỏi chung dùng 90 ngày; câu hỏi kèm tiền gọi thêm `get_account_balances`.
- **Milo trả lời câu hỏi ngày lễ quá dài, khó đọc** (user báo câu _"sắp tới có lễ gì
  cần chuẩn bị tiền?"_): LLM thật nhận toàn bộ `defaultChecklist` của mọi dịp từ tool
  rồi đổ hết ra text dạng markdown `**...**`; UI lại render thô nên mất xuống dòng.
  Đã sửa 3 lớp: (1) tool chỉ trả tối đa 5 dịp + metadata gọn, `suggestedReply`,
  `responseGuide`, `featuredChecklist` tối đa 3 mục và nhận `focus` cho lễ cụ thể;
  fallback cũng ngắn + có dòng gợi ý; (2) prompt agent buộc dùng `suggestedReply`,
  tối đa 5 dòng/bullet, không markdown/checklist dài; (3) `MiloMascot` render structured
  lines + `**bold**` và bong bóng chat rộng hơn. Đã bổ sung test unit (tool/rules/prompt),
  e2e (câu chung ≤5 bullet, Tết chỉ nêu Tết) và web (format bong bóng chat).
- **Route `GET /events/upcoming-holidays` có thể bị bắt bởi `GET /events/:id`** nếu
  khai báo sau → đặt khai báo trước `:id` (và `POST /events/ai-plan-holiday` dùng
  `@HttpCode(200)`).
- **Test loader preview chạy đua với timer 0ms**: `planHoliday` preview resolve qua
  `setTimeout(..., 0)` để loader kịp hiện; test dùng `fireEvent.click` rồi kiểm tra
  text loader ngay đồng bộ trước khi `await` panel preview. Kiểm tra "plan không tự
  lưu" đọc localStorage có fallback về seed data khi test chưa ghi storage.
- **Ngày lễ/ngày tháng không để LLM tính**: engine thuần `lunar-calendar.ts` +
  `vn-holidays.ts` tính ngày Dương/Âm; planner override ngày theo key khóa và luôn tự
  tính `weeklySavingTarget`; test Zod xác nhận response canonical tiền và ngày chính
  xác.
- **So sánh bị nhận nhầm**: câu "chi tiêu tháng trước" từng kích hoạt so sánh → chỉ
  kích hoạt khi có marker so sánh rõ ràng; `resolveMessageHints` bỏ `dateRange` khi có
  `comparison` để tránh override chéo.
- **NestJS DI lỗi runtime khi inject class bằng `import type`** (metadata design:paramtypes
  rỗng) → đổi sang value import cho `ToolRegistryService` trong `rules-assistant.service.ts`
  và các service trong `tool-registry.service.ts`; các file deps chỉ dùng kiểu vẫn giữ
  `import type`.
- **Harness test agent-loop bị mutate messages** (loop `push` vào mảng) → `makeGateway`
  snapshot request bằng `structuredClone` mỗi lần gọi; lỗi tool lọc `role === 'tool'`.
- **Engine Âm lịch cần hàm chuyển đổi ngày chuẩn**: cài đặt Hồ Ngọc Đức theo UTC+7,
  thuần TS, test round-trip các ngày Tết/Trung Thu; `findHolidayByKey` suy năm từ 4
  chữ số cuối khóa để không phải quét vô hạn.
- **E2E AI bị gọi LLM thật khi xoá env key** do `ConfigModule` đọc lại `.env` → test
  ép `MILO_LLM_PROVIDER=rules` và xoá key; chạy e2e cần nạp `.env` thật cho
  `DATABASE_URL` bằng PowerShell trước khi chạy `test:e2e`.
- **Flake e2e có sẵn trong `api.e2e-spec.ts`**: test tạo `eventId.replace(/.$/, '0')`
  để tạo UUID không tồn tại, nhưng nếu UUID kết thúc bằng `0` thì id không đổi → trả
  201 thay vì 422 (xác suất 1/16). Đã sửa thành lật ký tự cuối (`'0'↔'1'`) để luôn
  khác id gốc; e2e hiện pass 32/32.
- **Flake timeout 5s có sẵn của web:** `CalendarPreview.test.tsx` từng timeout khi chạy
  full-suite song song dưới tải cao; lần chạy full suite `--maxWorkers=1` gần nhất pass
  **228/230**, 2 test timeout 5s ở `RegisterPage.test.tsx` dưới tải; chạy riêng
  `RegisterPage.test.tsx` pass **6/6** và chạy riêng nhóm Milo (`MiloMascot` +
  `MiloChatWorkspace`) pass **27/27**. Các test mới ngày lễ/hydration đều ổn định.
- **`prisma generate` trong `pnpm --filter @finmate/api build` bị EPERM trên Windows**
  khi tiến trình `pnpm dev:api` đang chạy giữ file `query_engine-windows.dll.node`.
  Trước khi lỗi rename, generate đã cập nhật Prisma client (`index.d.ts`/`index.js`/schema)
  có field `uiPayloads` — typecheck/unit/e2e đều pass; riêng `pnpm --filter @finmate/api
exec nest build` compile thành công. Cần dừng dev server API rồi chạy lại lệnh build
  đầy đủ nếu muốn `prisma generate` chạy trọn vẹn.

---

## 6. Kết quả kiểm thử thật (lần chạy cuối)

| Lệnh                                                                                                                                                  | Kết quả                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm --filter @finmate/contracts typecheck`                                                                                                          | pass                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `pnpm --filter @finmate/api typecheck`                                                                                                                | pass                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `pnpm --filter @finmate/web typecheck`                                                                                                                | pass                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `pnpm --filter @finmate/contracts test`                                                                                                               | **95/95 pass** (5 file, gồm `test/ai.spec.ts` và `test/events.spec.ts` mới; có test `uiPayloads` default `[]` và parse array payload)                                                                                                                                                                                                                                                                                              |
| `pnpm --filter @finmate/api test`                                                                                                                     | **145/145 pass** (13 file; gồm `lunar-calendar`/`vn-holidays`, `events-holiday.service.spec.ts`, tool-schema, tool-registry (có test holiday tool gọn + focus), agent-loop (có test gom nhiều `uiPayloads` theo thứ tự + chống trùng + prompt ngắn gọn), rules-assistant (có test multi-tool payload order + focus Tết/Noel), llm-gateway 13 test với Groq/Gemini/OpenRouter/fallback 429/404, finance-tools, parser & date-range) |
| `pnpm --filter @finmate/api test:e2e`                                                                                                                 | **32/32 pass** (5 file; thêm 2 test trong `ai.e2e-spec.ts`: stream "Tổng chi tiêu tuần này" → lưu/đọc lại history có `summary_card` + `chart_data`; legacy `metadata.uiPayload` khôi phục và `uiPayloads` hỏng trả `[]`; `events-holiday.e2e-spec.ts` kiểm tra câu trả lời chat lễ gọn ≤5 bullet + focus Tết không kèm dịp khác)                                                                                                   |
| `pnpm --filter @finmate/web exec vitest run src/features/calendar/CalendarPreview.test.tsx`                                                           | **17/17 pass** (gồm 4 test khối ngày lễ/planner mới)                                                                                                                                                                                                                                                                                                                                                                               |
| `pnpm --filter @finmate/web exec vitest run src/components/milo/MiloMascot.test.tsx src/features/milo-chat/MiloChatWorkspace.test.tsx --maxWorkers=1` | **27/27 pass** (gồm test format bong bóng chat nhiều dòng/gạch đầu dòng/`**bold**` và test stream câu trả lời ngày lễ)                                                                                                                                                                                                                                                                                                             |
| `pnpm --filter @finmate/web exec vitest run --maxWorkers=1`                                                                                           | **228/230 pass** (32 file; full suite; gồm `calendar-api.test.ts` 7 test, `MiloChatWorkspace.test.tsx` 10 test có test hydrate `uiPayloads` render summary card + pie chart, ẩn ngày trùng, legend không truncate, và test format câu trả lời ngày lễ). 2 test timeout 5s ở `RegisterPage.test.tsx` dưới tải; chạy riêng `RegisterPage.test.tsx` pass **6/6**.                                                                     |
| `pnpm --filter @finmate/contracts build`                                                                                                              | thành công (`tsup`, ESM+CJS+dts)                                                                                                                                                                                                                                                                                                                                                                                                   |
| `pnpm --filter @finmate/api build`                                                                                                                    | script `prisma generate && nest build` dừng ở `prisma generate` do lỗi Windows `EPERM` khi rename `query_engine-windows.dll.node` — tiến trình `pnpm dev:api` đang chạy giữ file engine; riêng `pnpm --filter @finmate/api exec nest build` thành công. Generate đã kịp cập nhật client `uiPayloads` trước lỗi rename nên typecheck/unit/e2e pass; dừng dev API rồi chạy lại là được.                                              |
| `pnpm --filter @finmate/web build`                                                                                                                    | thành công (`tsc --noEmit && vite build`)                                                                                                                                                                                                                                                                                                                                                                                          |

E2E cần nạp biến môi trường từ `.env` (không in giá trị):
`Get-Content .env | ForEach-Object { if ($_ -match '^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$') {
[Environment]::SetEnvironmentVariable($Matches[1], $Matches[2], 'Process') } }; pnpm
--filter @finmate/api test:e2e`.

Test e2e AI xác nhận: tra cứu chi tiêu theo tháng/tuần/ngày cụ thể ("3 ngày
trước") trả số liệu thật + `ui_payload`, lưu hội thoại; cách ly IDOR giữa 2 user cho
tra cứu, hội thoại và proposal (user khác không đọc/không duyệt được). Hai test mới xác
nhận stream `"Tổng chi tiêu tuần này"` lưu `uiPayloads` gồm `summary_card` + `chart_data`
và `GET /ai/conversations/:id` trả lại đúng; row legacy chỉ có `metadata.uiPayload` vẫn
đọc được còn `uiPayloads` hỏng trả `[]` không lỗi. Bộ e2e `events-holiday.e2e-spec.ts`
xác nhận thêm: `GET /events/upcoming-holidays` không gọi LLM (gateway rules/test không bị
đụng), cửa sổ mặc định 90 và tùy chỉnh, `isAdded` đúng theo user/sự kiện,
`POST /events/ai-plan-holiday` trả tiền canonical + weekly target do code tính khi LLM
không khả dụng, và câu hỏi chat về ngày lễ được trả lời qua tool L0 `get_upcoming_holidays`
với câu trả lời gọn (tối đa 5 bullet, có dòng gợi ý chuẩn bị); câu hỏi về Tết chỉ nêu
Tết Nguyên Đán, không kèm Halloween hay dịp khác.

---

## 7. Điểm cần reviewer soát kỹ (ưu tiên)

1. **Migration SQL viết tay** (mục 1) — đối chiếu từng cột/index/FK với
   `schema.prisma` (không phải Prisma tự sinh).
2. **Prompt injection**: dữ liệu người dùng/kết quả tool được bọc
   `<user_data>...</user_data>` và system prompt cấm làm theo chỉ thị trong thẻ; đã có
   hướng dẫn nhưng chưa có bộ test tấn công injection tự động quy mô lớn.
3. **`payloadHash`**: approve có sửa payload sẽ validate lại toàn bộ và ghi đè
   payload+hash; khi không sửa, client không gửi lại payload nên hash chỉ mang tính
   audit (shortcut đã ghi chú trong code).
4. **Dynamic tool selection** dựa trên regex từ khóa tiếng Việt bỏ dấu — có thể bỏ sót
   cách diễn đạt lạ; trường hợp không nhận dạng được sẽ fallback gửi toàn bộ tool (an
   toàn) nhưng tốn token hơn. Nên bổ sung test câu tiếng Việt đa dạng (Phase 4).
5. **Mood ngân sách** dựa trên trạng thái tổng của `BudgetsService` (`OVER`/ `WARNING`
   / `OK` tương ứng >100% / ≥80% / còn lại); nếu ngưỡng nghiệp vụ thay đổi cần đồng bộ
   lại test `finance-tools.spec.ts`.
6. **`rules` fallback** là heuristic từ khóa, không phải NLU đầy đủ; thứ tự nhánh
   (đặc biệt estimate trước budget, capture sau lookup) đã có test nhưng nên thận
   trọng khi thêm tool mới.
7. **2 khái niệm "budget" song song** (Budget tháng/category vs DailyBudgetConfig)
   vẫn là chủ ý thiết kế; tool `get_budget_status` đọc Budget tháng, không đọc
   DailyBudgetConfig.
8. **Lịch sử `uiPayloads` & dữ liệu cũ**: đã persist mảng vào cột riêng
   `ai_messages.ui_payloads` (migration mới) và hydrate lại UI sau reload; API đọc bằng
   `safeParse`, fallback payload đơn / legacy `metadata.uiPayload`, lọc payload rỗng nên
   row cũ/hỏng không làm lỗi history. Reviewer nên soát thêm hành vi row legacy
   (`ui_payloads` null), JSON hỏng, và quy tắc dedupe payload trùng trong một lượt nhiều tool.
9. **Engine ngày lễ Âm lịch** dùng thuật toán thiên văn Hồ Ngọc Đức (UTC+7) không có
   thư viện ngoài; đã test round-trip và các mốc 2026/2027 theo yêu cầu. Nếu mở rộng
   xa hơn (năm rất xa, leap month đặc biệt) nên bổ sung test đối chiếu lịch chính thức;
   `findHolidayByKey` phụ thuộc quy ước khóa kết thúc bằng năm Dương lịch 4 chữ số.
10. **`isAdded` cho ngày lễ** là heuristic: so khớp tiêu đề đã chuẩn hóa bỏ dấu (bằng
    nhau hoặc chứa nhau) + khoảng ngày local của sự kiện chứa ngày lễ. Có thể
    false-positive nếu người dùng đặt tên sự kiện chứa tên lễ cho việc khác cùng ngày,
    hoặc false-negative nếu đặt tên quá khác (vd "Đi chơi 24/12" không khớp Noel);
    cần cân nhắc nếu muốn liên kết chính xác tuyệt đối.
11. **Fallback ngân sách & LLM plan**: budget fallback có rule theo dịp + chặn 50% số
    dư dương; nhưng `suggestedBudget` do LLM trả mới chỉ validate Zod (0..1e12) chứ
    chưa chặn theo số dư/số tiền thực tế — reviewer cân nhắc thêm trần tài chính.
    `weeklySavingTarget` luôn do code tính nên không phụ thuộc số học của LLM.
12. **Kế hoạch lễ không tự lưu**: `POST /events/ai-plan-holiday` chỉ trả preview;
    việc tạo sự kiện đi qua dialog xác nhận và `POST /events`. Test UI xác nhận
    preview không ghi storage; nếu sau này thêm endpoint lưu trực tiếp phải giữ đúng
    L2 confirmation/audit.

---

## 8. Việc chưa làm / tồn đọng

- Chuyển UI `savings-goals`/`annual-goals` khỏi localStorage sang API thật.
- Phase 3 mở rộng thêm L2 (`update_budget`, `create_savings_goal`, `create_event`,
  `create_shopping_item`, `update_transaction`...) — hiện L2 chỉ có
  `propose_transaction`; planner ngày lễ cố ý không tự tạo sự kiện (L2 confirmation
  qua dialog + `POST /events`).
- Phase 4: bộ eval 100 câu tiếng Việt, test prompt injection tự động hoàn chỉnh, rate
  limit riêng cho `/ai/chat/stream`, Langfuse/structured-log dashboard, backup R2.
- Bộ nhớ nhẹ (`ai_memories`), thông báo chủ động (cron ngân sách/sự kiện), nén ảnh
  Milo, widget sự kiện sắp tới gắn ảnh theo loại.
- Ngày lễ mới hiển thị khối gợi ý + chatbot; chưa tự động tạo sự kiện định kỳ hằng
  năm hay nhắc trước ngày lễ qua notification/cron.
- Xử lý flake timeout 5s có sẵn khi chạy full-suite web dưới tải (`CalendarPreview.test.tsx`
  / `RegisterPage.test.tsx`; chạy riêng đều pass, có thể tăng timeout hoặc tối ưu setup).
- Chạy lại `pnpm --filter @finmate/api build` khi đã dừng `pnpm dev:api` để
  `prisma generate` không bị khóa file DLL trên Windows (phần `nest build` đã pass).

---

## Gói A — Hoàn thiện lõi trợ lý AI `/assistant` (2026-12-23)

Phạm vi: vá định tuyến "báo cáo tài chính", thêm L2 `propose_event` + parser ngày tiếng Việt, rate
limit AI theo env, và đánh bóng UI `/assistant`. Các phần đã có từ trước (cột `ui_payloads`,
multi-proposal, "Lưu tất cả", DD/MM/YYYY, ẩn ngày trùng) được giữ nguyên và bổ sung test.

### 1. L0 `get_financial_overview`

- `apps/api/src/modules/ai/tools/insight-tools.ts`: tool mới `get_financial_overview({ month? })` —
  tổng thu, tổng chi, tiết kiệm ròng, tỷ lệ tiết kiệm %, tổng số dư tài khoản, top 3 danh mục chi,
  tình trạng ngân sách; trả `ui_payload` (`summary_card` + `chart_data` pie).
- `apps/api/src/domain/assistant/vn-intent-router.ts`: `hasVnFinancialOverviewIntent` +
  `FINANCIAL_OVERVIEW_PHRASES`; route "báo cáo tài chính"/"tình hình tài chính"/"tổng quan thu chi"
  → `reports` + `get_financial_overview`, loại khỏi nhánh capture.
- `apps/api/src/modules/ai/rules-assistant.service.ts`: nhánh 0b gọi `get_financial_overview`.
- `apps/api/src/modules/ai/tool-registry.service.ts`: đăng ký tool.

### 2. L2 `propose_event` + parser ngày tiếng Việt

- `apps/api/src/domain/assistant/vn-event-date.ts` (mới): `parseVnEventRequest`, `hasVnEventDate` —
  "ngày 18 tháng 6 2027", "18/6/2027", "14/2" (năm tương lai gần nhất), loại sự kiện + mood.
- `apps/api/src/modules/ai/tools/propose-event.ts` (mới): L2, quét toàn bộ `events` của `userId`
  trong ±2 ngày quanh ngày đích; trùng ngày + tên tương tự → báo sự kiện đang có, không tạo
  proposal; chưa có → proposal `create_event` (TTL 15', hash).
- `packages/contracts/src/ai/proposal.ts`: `ACTION_TYPES` thêm `'create_event'`;
  `createEventProposalPayloadSchema`; `approveProposalSchema.payload` nhận record lỏng.
- `apps/api/src/modules/ai/tools/types.ts`: `ToolProposalDraft` là union
  `TransactionProposalDraft | EventProposalDraft`; `propose-transaction.ts` gắn `actionType`.
- `apps/api/src/modules/ai/ai-orchestrator.service.ts`: lưu proposal đúng `actionType`.
- `apps/api/src/modules/ai/proposal.service.ts`: `approve` rẽ nhánh theo `actionType`, validate lại
  bằng `createEventProposalPayloadSchema`, `EventsService.create()` (all-day), update nguyên tử
  `WHERE status = 'PENDING'` + Activity log; trả `{ transaction }` hoặc `{ event }`.
- `apps/api/src/modules/ai/ai.controller.ts`: kiểu trả `ApproveProposalResult`.
- `apps/api/src/domain/assistant/vn-intent-router.ts`: `hasVnEventDeclarationIntent` (khai báo sự
  kiện có ngày → `propose_event`), tách khỏi hỏi lịch và luồng D20 `propose_event_draft`.

### 3. Rate limit AI theo env

- `apps/api/src/config/env.ts`: `AI_RATE_LIMIT_MAX` (mặc định 30), `AI_RATE_LIMIT_WINDOW_MINUTES`
  (mặc định 15); `.env.example` cập nhật.
- `apps/api/src/modules/auth/ai-rate-limit.ts` (mới): `aiRateLimitRules`, `AI_RATE_LIMIT_MESSAGE`.
- `apps/api/src/modules/ai/ai.controller.ts`: áp cho `POST /ai/chat/stream` (cùng bucket phút/ngày
  đều dùng thông điệp tiếng Việt thân thiện).
- `apps/api/src/modules/events/events.controller.ts` + `events.module.ts`: áp cho
  `POST /events/ai-plan-holiday` (import `AuthModule`).

### 4. UI `/assistant`

- `apps/web/src/features/milo-chat/MiloChatWorkspace.tsx`: `EventApprovalCard` + dispatcher
  `ApprovalCard`; nút "Cuộc trò chuyện mới" + popover "Lịch sử" (`GET/DELETE /ai/conversations`);
  nút micro Web Speech `vi-VN`; invalidate thêm `events`, `upcoming-holidays`, `reporting`; nhãn
  "Lưu tất cả" tính cả sự kiện.
- `apps/web/src/features/assistant/AssistantPage.tsx`: banner "Trò chuyện với Milo về tài chính",
  mô tả Milo hỗ trợ thu chi/báo cáo/sự kiện.

### 5. Kiểm thử

- `apps/api/src/modules/ai/tools/insight-tools.spec.ts`: 2 test `get_financial_overview`.
- `apps/api/src/domain/assistant/vn-event-date.spec.ts` (mới): 5 test parser ngày.
- `apps/api/src/modules/ai/tools/propose-event.spec.ts` (mới): 3 test (tạo proposal, chống trùng,
  khác ngày/khác tên không tính trùng).
- `apps/api/src/domain/assistant/vn-intent-router.spec.ts`: 3 test routing mới.
- `apps/api/src/modules/ai/rules-assistant.service.spec.ts`: 2 test fallback mới; cập nhật fake
  `propose_event` + `actionType`.
- `apps/api/src/modules/ai/tool-registry.service.spec.ts`: cập nhật danh sách (23 L0, 4 L2).
- `apps/api/src/domain/assistant/vn-intent-router.eval.spec.ts`: thêm `propose_event` và
  `get_financial_overview` vào `KNOWN_TOOLS`.
- `apps/api/test/ai.e2e-spec.ts`: 3 test e2e mới (overview; propose_event → approve → chống trùng;
  rate limit 429).
- `apps/web/src/features/milo-chat/MiloChatWorkspace.test.tsx`: 2 test mới (thẻ sự kiện; lịch sử +
  cuộc trò chuyện mới).

### 6. Kết quả chạy

- `pnpm --filter @finmate/contracts build` — thành công.
- `pnpm --filter @finmate/api typecheck` / `@finmate/web typecheck` — sạch.
- `pnpm --filter @finmate/api test` — **446/446 pass**.
- `pnpm --filter @finmate/api test:e2e` — **56/56 pass** (cần `DATABASE_URL`).
- `pnpm --filter @finmate/web test` — **427/427 pass**.

---

## Gói hoàn thiện cuối — phủ AI xuyên sidebar, thông báo chủ động & tối ưu Milo assets (2026-12-23)

### 1. Milo phân tích tháng (`POST /reports/ai-insights`)

- `apps/api/src/modules/reporting/ai-insights.service.ts` (mới): tính tất định tổng thu/chi, tiết
  kiệm ròng, tỷ lệ tiết kiệm, burn rate, dự phóng cuối tháng (tuyến tính), so sánh tháng trước,
  danh mục tăng đột biến ≥30% so với trung bình 3 tháng; `dataHash` SHA-256; cache
  `ai_insight_cache`; LLM chỉ viết headline/highlights/actionableTips/miloMood (Zod), fallback
  rules tất định.
- `reports.controller.ts`: `POST /reports/ai-insights` (AI rate limit).
- `reporting.module.ts`: import `AuthModule`, `LlmModule`, provider `AiInsightsService`.
- `packages/contracts/src/reporting.ts`: `aiInsightsRequestSchema`, `aiInsightsAiResponseSchema`,
  `AiInsightsResponse`.
- `apps/web/src/features/reports/MiloInsightCard.tsx` (mới) + gắn vào `ReportsPage.tsx` (tab
  Tháng) và `ForecastPage.tsx`.

### 2. Milo gợi ý ngân sách (`POST /budgets/ai-suggest`)

- `apps/api/src/modules/budgets/budget-ai-suggest.service.ts` (mới): trung bình 3 tháng gần nhất
  (tháng đích + 2 trước), làm tròn đẹp (10k/50k/100k), trừ hao 10% khi chi vượt thu; LLM chỉ viết
  lý do; không ghi DB; cache + AI rate limit.
- `budgets.controller.ts` / `budgets.module.ts`: endpoint + wiring.
- `packages/contracts/src/budgets.ts`: `aiBudgetSuggestRequestSchema`, `AiBudgetSuggestionItem`,
  `AiBudgetSuggestResponse`.
- `apps/web/src/features/budget/BudgetAiSuggestModal.tsx` (mới) + nút "Milo gợi ý ngân sách" trong
  `MonthlyBudgetTab.tsx` (preview sửa/bỏ chọn → Áp dụng mở form ngân sách hiện có).

### 3. Hỏi Milo mua sắm (`POST /shopping-items/:id/ai-evaluate`)

- `apps/api/src/modules/shopping/shopping-ai-evaluate.service.ts` (mới): verdict tất định
  `BUY_NOW | WAIT_NEXT_MONTH | SAVE_WEEKLY`, `weeklySavingTarget`, impactSummary; LLM chỉ viết 2
  câu khuyên; 404 cho item user khác; cache + AI rate limit.
- `shopping.controller.ts` / `shopping.module.ts`: endpoint + wiring (Accounts/Budgets/Events/
  Auth/Llm modules).
- `packages/contracts/src/shopping.ts`: `SHOPPING_VERDICTS`, `ShoppingAiEvaluateResponse`.
- `apps/web/src/features/shopping/ShoppingMiloAdvice.tsx` (mới) + gắn nút "Hỏi Milo" vào từng món
  trong `ShoppingPage.tsx`.

### 4. Thông báo chủ động (0 LLM)

- `apps/api/prisma/schema.prisma`: `Notification.miloMood`, model `AiInsightCache`; migration
  `20261223030000_add_notification_milo_mood_and_ai_insights`.
- `notification-engine.service.ts`: `CreateNotificationInput.miloMood`, mood cho các rule cũ, 2
  rule mới `runUpcomingEvents` (3–7 ngày) + `runSavingsMilestones` (50/100%), `eventMood` helper,
  `ScheduledJobSummary` thêm `upcomingEvents`/`savingsMilestones`.
- `notifications.service.ts`: `toNotificationDto` trả `miloMood` (default `happy`).
- `packages/contracts/src/notifications.ts`: `NotificationDto.miloMood`.
- `apps/web/src/components/layout/NotificationBell.tsx`: hiển thị `<MiloMascot mood size="sm" />`
  (aria-hidden), bỏ tone dot.

### 5. Milo assets

- Nén 14 PNG 2048² (46.5 MB) → WebP 512px giữ alpha (348 KB, 19–48 KB/ảnh) bằng Pillow.
- Cập nhật `milo-images.ts`, `MiloLoader.tsx`, `CalendarPage.tsx`, `MiloMascot.test.tsx`,
  `MiloExamples.test.tsx` sang `.webp`; xoá `.png` gốc.
- `Sidebar.tsx`: icon "Trợ lý AI" dùng `/milo/AVATAR.webp` bo tròn nền `#FFF8EC` viền `#72CDB1`/30.

### 6. Kiểm thử

- API unit: `ai-insights.service.spec.ts` (5), `budget-ai-suggest.service.spec.ts` (6),
  `shopping-ai-evaluate.service.spec.ts` (7), notification engine (+2 rule).
- API e2e: `ai.e2e-spec.ts` (+3: insights cache, budget suggest, shopping evaluate + IDOR);
  `notifications.e2e-spec.ts` (+1: miloMood, dedupe, read, IDOR).
- Web: `ShoppingMiloAdvice.test.tsx` (3), `BudgetAiSuggestModal.test.tsx` (2), ReportsPage test
  "Milo phân tích", MiloMascot test kiểm tra file `.webp` tồn tại.

### 7. Kết quả chạy

- `@finmate/contracts test` 95/95; `@finmate/api test` **466/466**; `@finmate/api test:e2e`
  **60/60** (cần `DATABASE_URL`); `@finmate/web test` **434/434**.
- typecheck 3 package sạch; eslint sạch; contracts/web build + `nest build` thành công.
- `prisma generate` báo EPERM rename DLL do dev server đang giữ file (môi trường Windows), client
  vẫn được cập nhật (`aiInsightCache`, `miloMood` có trong index.d.ts).
