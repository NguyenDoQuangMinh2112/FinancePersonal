# FinMate (CoupleOS) — AI Agent Architecture Blueprint

**Version:** 2.1 (Aligned with Actual Monorepo Stack & Free-First)  
**Purpose:** Tài liệu kiến trúc kỹ thuật và thiết kế triển khai hệ thống AI Agent cho FinMate (CoupleOS), tích hợp trực tiếp vào monorepo TypeScript hiện tại (`apps/web`, `apps/api`, `packages/contracts`), tối ưu chi phí vận hành (Free-First), bảo mật dữ liệu tài chính và trải nghiệm tiếng Việt tự nhiên cùng linh vật Milo.

---

## 1. Product Context & Current Tech Stack

FinMate là ứng dụng quản lý tài chính cá nhân và lập kế hoạch cuộc sống dùng chung cho các cặp đôi. Hệ thống AI đóng vai trò là **trợ lý thông minh (Milo)** giúp người dùng ghi chép thu chi, theo dõi ngân sách, lập kế hoạch tiết kiệm, quản lý sự kiện và hỏi đáp bằng tiếng Việt tự nhiên.

### Hạ tầng & Công nghệ hiện tại của Repo

- **Monorepo:** `pnpm` workspace (`pnpm 10`, `Node ≥ 22`), **TypeScript 5.9**, `ESLint 9`, `Prettier 3`, GitHub Actions CI.
- **Shared Contracts (`packages/contracts`):** `@finmate/contracts` chứa **Zod 4** schemas & DTO dùng chung giữa Web và API (build bằng `tsup`).
- **Frontend (`apps/web`):** React 19, React Router 7, Vite 7, Tailwind CSS 4, Radix UI, TanStack React Query 5, React Hook Form + Zod, Recharts 3, Web Speech API (thu âm giọng nói).
- **Backend (`apps/api`):** NestJS 11 (Express), **Prisma 6**, PostgreSQL 16 (`pg_trgm`), JWT + Refresh Token (HttpOnly cookie), Argon2, Zod 4, Helmet, Rate Limiting.
- **Domain Modules sẵn có:** `accounts`, `transactions`, `transfers`, `budgets`, `categories`, `events`, `shopping`, `savings-goals`, `annual-goals`, `recurring-transactions`, `reporting`, `activity`, `auth`, `health`.

> **Nguyên tắc cốt lõi:** Tầng AI chỉ đóng vai trò hiểu ngôn ngữ, điều phối công cụ và giải thích kết quả. **PostgreSQL (qua Prisma 6) và NestJS Domain Services luôn là nguồn chân lý duy nhất (Single Source of Truth).**

---

## 2. Core Architecture Principles

1. **100% TypeScript Monorepo (Không tách Python FastAPI):** Tích hợp AI trực tiếp thành `AiModule` bên trong `apps/api` (NestJS 11). Tận dụng tối đa `@finmate/contracts` (Zod 4), gọi thẳng Domain Services qua Dependency Injection, không tốn chi phí mạng nội bộ, không cần HMAC liên dịch vụ và giảm 50% RAM Docker.
2. **Source of Truth nằm ở Backend/Database:** Mọi dữ liệu tài chính (kể cả `savings-goals`, `budgets` và lịch sử chat AI) phải lưu trên PostgreSQL, **loại bỏ hoàn toàn `localStorage`** cho dữ liệu nghiệp vụ để AI đọc được và đồng bộ giữa 2 người dùng.
3. **Tính toán tất định nằm ở Code (Deterministic Math):** Mọi phép cộng trừ, tỷ lệ ngân sách, báo cáo phải chạy bằng Prisma/SQL/TypeScript; LLM chỉ giải thích con số và giả định.
4. **Dynamic Tool Injection (Tiết kiệm Token):** Không nạp toàn bộ tools vào một prompt. Chỉ nạp nhóm tool phù hợp với ý định (Intent) để giảm 60–70% lượng token.
5. **Human-in-the-Loop (L2 Approval):** Mọi hành động ghi/sửa/xóa dữ liệu tài chính đều phải tạo bản đề xuất (`AiActionProposal`) có thời hạn (15 phút) và yêu cầu người dùng bấm xác nhận rõ ràng.
6. **Free-First & Zero-Cost Fallback:** Mọi LLM đi qua `LlmGatewayService` với chuỗi fallback: **`Groq Free Tier` → `Google Gemini Free Tier` → `Rules Parser` (có sẵn trong repo, 0 đồng)**.

---

## 3. High-Level System Architecture

Hệ thống áp dụng **Modular Agentic Architecture** nằm gọn trong NestJS 11:

- **1 Orchestrator (`AiOrchestratorService`):** Phân loại ý định, nạp đúng nhóm tool và stream SSE về Frontend.
- **3 Domain Tool-Groups:** `Finance & Budget`, `Planning & Events`, `Analytics & Insights` (gọi thẳng NestJS Services).
- **1 Deterministic Notification Engine:** Cron/Rule Engine kiểm tra ngưỡng ngân sách & lịch sự kiện; chỉ gọi LLM để viết câu chữ cho Milo.

```mermaid
flowchart TB
    U[Web User - Couple] --> FE[apps/web: React 19 + TanStack Query + Milo UI]
    FE <-->|JWT + SSE Stream| API[apps/api: NestJS 11]
    FE -.->|Shared Zod 4| CON[packages/contracts]
    API -.->|Shared Zod 4| CON

    subgraph NestJS_Backend [apps/api - Single Backend]
        API --> AUTH[Auth & Couple Workspace Guard]
        API --> AI[AiModule / Orchestrator]

        AI --> PRE[VN Pre-processor & PII Guard]
        AI --> GW[LlmGatewayService]
        AI --> TR[Dynamic Tool Registry]
        AI --> PROP[ProposalService - L2 Approval]

        TR -->|Direct DI Call - No HTTP| DOM[Domain Services: transactions, budgets, savings-goals, events, shopping, reporting]
    end

    GW -->|1. Fast / Extract| GROQ[Groq Cloud Free Tier]
    GW -->|2. Reasoning VN| GEM[Google Gemini Free Tier]
    GW -->|3. Zero-Cost Fallback| RULES[Existing Rules Parser]

    DOM --> PRISMA[Prisma 6]
    PROP --> PRISMA
    AI -->|Chat History| PRISMA
    PRISMA --> DB[(PostgreSQL 16 + pg_trgm)]
```

---

## 4. Data Flow & L2 Approval Flow

Luồng xử lý một yêu cầu có ghi dữ liệu (ví dụ: _"Hôm qua ăn lẩu hết 450k"_):

```mermaid
sequenceDiagram
    actor User
    participant FE as apps/web (React 19 + Milo)
    participant AI as apps/api (AiModule)
    participant LLM as LlmGateway (Groq/Gemini/Rules)
    participant DOM as NestJS Domain Services
    participant DB as PostgreSQL (Prisma 6)

    User->>FE: "Hôm qua ăn lẩu hết 450k"
    FE->>AI: POST /api/ai/chat/stream (JWT)
    AI->>AI: Verify JWT & Workspace + Normalize VN (450k, yesterday)
    AI->>LLM: Route Intent -> Finance Tool Group
    LLM-->>AI: ToolCall: prepare_transaction(450000, "ăn lẩu", yesterday)
    AI->>DOM: Validate Account, Category & Workspace Rules
    DOM-->>AI: Validated Payload
    AI->>DB: Prisma: Insert AiActionProposal (PENDING, TTL 15m)
    AI-->>FE: SSE: {event: "milo_mood", data: {mood: "saving"}}
    AI-->>FE: SSE: {event: "proposal", data: {proposalId, summaryVi}}
    FE-->>User: Hiện Milo (SAVING) + Thẻ xác nhận [Lưu] / [Hủy]
    User->>FE: Bấm [Lưu]
    FE->>AI: POST /api/ai/proposals/:id/approve (JWT)
    AI->>DB: Verify Hash, TTL, Idempotency -> Create Transaction + Audit Log
    AI-->>FE: 200 OK (Invalidate React Query Cache)
```

---

## 5. Module Responsibilities

### 5.1 AI Orchestrator (`AiOrchestratorService`)

- **Nhiệm vụ:** Đọc ngữ cảnh cơ bản (`coupleSpaceId`, múi giờ `Asia/Ho_Chi_Minh`, tóm tắt ngân sách tháng), phân loại câu hỏi vào đúng nhóm (`chitchat`, `finance_budget`, `planning_event`, `analytics`), tổng hợp câu trả lời tiếng Việt và gắn biểu cảm của Milo (`milo_mood`).

### 5.2 Domain Tool-Groups (Wrap các NestJS Service có sẵn)

1. **Finance & Budget Tools:**
   - `L0 (Read)`: `get_transactions`, `get_account_balance`, `get_budget_usage`, `get_savings_goals`.
   - `L2 (Write via Proposal)`: `prepare_create_transaction`, `prepare_update_transaction`, `prepare_budget_adjustment`.
   - _VN Pre-processor:_ Chuẩn hóa tiền tệ (`250k` → `250000`, `1 củ 5` → `1500000`) và ngày tương đối (`hôm qua`, `tuần trước`) bằng code tất định trước khi đưa vào LLM.
2. **Planning & Events Tools:**
   - `L0 (Read)`: `get_annual_goals`, `get_calendar_events`, `get_shopping_list`, `simulate_purchase_impact`.
   - `L2 (Write via Proposal)`: `prepare_create_event`, `prepare_create_shopping_item`, `prepare_savings_goal`.
   - _Ranh giới:_ Chi phí dự kiến của sự kiện hoặc món đồ trong `shopping` **không phải** giao dịch thực tế.
3. **Analytics & Insights Tools:**
   - `L0 (Read)`: Gọi trực tiếp `ReportingService` để lấy báo cáo tháng/năm, so sánh kế hoạch vs thực tế, trả về JSON chuẩn cho **Recharts 3** trên Frontend.

### 5.3 Deterministic Notification Engine

- Sử dụng `@nestjs/schedule` kiểm tra định kỳ hóa đơn, sự kiện sắp tới (`events`), hoặc ngân sách vượt 80% (`budgets`).
- Chỉ gọi LLM (Groq 8B) để viết câu nhắc nhở ngắn gọn hiển thị cùng Milo (`REMINDER`, `WARNING`, `LOVE`, `CELEBRATION`).

---

## 6. Guardrails, Security & Prisma Schema

### 6.1 Phân cấp hành động (Action Levels)

| Level  | Loại hành động                            | Chính sách                                                   |
| :----- | :---------------------------------------- | :----------------------------------------------------------- |
| **L0** | Đọc dữ liệu, xem báo cáo, hỏi đáp         | Cho phép ngay sau khi xác thực JWT & Workspace.              |
| **L1** | Đề xuất kế hoạch, mô phỏng kịch bản       | Không ghi DB; trả về bản xem trước.                          |
| **L2** | Tạo, sửa, xóa giao dịch/ngân sách/sự kiện | **Bắt buộc tạo `AiActionProposal` & chờ User bấm xác nhận.** |

### 6.2 Bảo mật & Chống Prompt Injection

- **Workspace Isolation:** Mọi tool đều nhận `userId` và `coupleSpaceId` từ `@CurrentUser()` của NestJS Guard, **tuyệt đối không** cho LLM tự truyền ID người dùng hoặc ID cặp đôi.
- **Chống Prompt Injection:** Dữ liệu do người dùng nhập (ghi chú giao dịch, tên sự kiện) khi đưa vào prompt đều được bọc trong thẻ `<user_data>...</user_data>` kèm chỉ thị hệ thống không bao giờ thực thi mệnh lệnh nằm bên trong thẻ này.

### 6.3 Prisma 6 Schema bổ sung (`apps/api/prisma/schema.prisma`)

```prisma
enum ProposalStatus {
  PENDING
  APPROVED
  REJECTED
  EXPIRED
  FAILED
}

model AiConversation {
  id            String   @id @default(uuid())
  coupleSpaceId String
  userId        String
  title         String?
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt

  messages  AiMessage[]
  proposals AiActionProposal[]

  @@index([coupleSpaceId, updatedAt])
}

model AiMessage {
  id             String   @id @default(uuid())
  conversationId String
  role           String   // 'user' | 'assistant'
  content        String
  miloMood       String?  // 'happy' | 'saving' | 'warning' | ...
  metadata       Json?    // token usage, provider, tool calls
  uiPayloads     Json?    // mảng UiPayload[] đã emit trong lượt (khôi phục card/biểu đồ)
  createdAt      DateTime @default(now())

  conversation AiConversation @relation(fields: [conversationId], references: [id], onDelete: Cascade)

  @@index([conversationId, createdAt])
}

model AiActionProposal {
  id             String         @id @default(uuid())
  coupleSpaceId  String
  createdById    String
  conversationId String
  actionType     String         // 'create_transaction' | 'update_budget' | 'create_event'
  summaryVi      String         // Mô tả tiếng Việt hiển thị trên thẻ xác nhận
  payload        Json           // Dữ liệu đã validate bằng Zod 4
  payloadHash    String         // SHA-256 chống sửa đổi payload
  status         ProposalStatus @default(PENDING)
  idempotencyKey String         @unique
  expiresAt      DateTime       // Mặc định +15 phút
  executedAt     DateTime?
  createdAt      DateTime       @default(now())

  conversation AiConversation @relation(fields: [conversationId], references: [id], onDelete: Cascade)

  @@index([coupleSpaceId, status])
}
```

---

## 7. Shared Contracts (`@finmate/contracts`) & SSE Streaming

Đặt tại `packages/contracts/src/ai/milo.schema.ts` để cả `apps/web` và `apps/api` dùng chung 1 nguồn kiểu dữ liệu (Zod 4):

```typescript
import { z } from 'zod';

export const MiloMoodSchema = z.enum([
  'happy',
  'celebration',
  'saving',
  'reminder',
  'warning',
  'thinking',
  'sleeping',
  'love',
  'travel',
  'encouragement',
  'sad',
  'welcome',
]);

export type MiloMood = z.infer<typeof MiloMoodSchema>;

export const ActionProposalSchema = z.object({
  proposalId: z.string().uuid(),
  actionType: z.enum(['create_transaction', 'update_budget', 'create_event']),
  summaryVi: z.string(),
  payload: z.record(z.string(), z.unknown()),
  expiresAt: z.string().datetime(),
});

export const SseEventSchema = z.discriminatedUnion('event', [
  z.object({ event: z.literal('status'), data: z.object({ message: z.string() }) }),
  z.object({ event: z.literal('milo_mood'), data: z.object({ mood: MiloMoodSchema }) }),
  z.object({ event: z.literal('text_delta'), data: z.object({ delta: z.string() }) }),
  z.object({ event: z.literal('proposal'), data: ActionProposalSchema }),
  z.object({ event: z.literal('error'), data: z.object({ message: z.string() }) }),
  z.object({ event: z.literal('done'), data: z.object({ conversationId: z.string() }) }),
]);
```

---

## 8. LLM Gateway & Free-First Fallback Strategy

Mở rộng biến môi trường `AGENT_PROVIDER` hiện có thành `LlmGatewayService` trong `apps/api/src/modules/ai/llm/`:

```typescript
export type LlmTaskType = 'routing' | 'extraction' | 'reasoning' | 'copywriting';

export const MODEL_FALLBACK_CHAINS: Record<
  LlmTaskType,
  Array<{ provider: 'groq' | 'gemini' | 'rules'; model: string }>
> = {
  routing: [
    { provider: 'groq', model: 'llama-3.1-8b-instant' },
    { provider: 'gemini', model: 'gemini-2.5-flash-lite' },
    { provider: 'rules', model: 'local-rules-v1' },
  ],
  extraction: [
    { provider: 'groq', model: 'llama-3.3-70b-versatile' },
    { provider: 'gemini', model: 'gemini-2.5-flash' },
    { provider: 'rules', model: 'local-rules-v1' },
  ],
  reasoning: [
    { provider: 'gemini', model: 'gemini-2.5-flash' },
    { provider: 'groq', model: 'llama-3.3-70b-versatile' },
    { provider: 'rules', model: 'local-rules-v1' },
  ],
  copywriting: [
    { provider: 'groq', model: 'llama-3.1-8b-instant' },
    { provider: 'gemini', model: 'gemini-2.5-flash-lite' },
    { provider: 'rules', model: 'local-rules-v1' },
  ],
};
```

_Khi Groq hoặc Gemini Free Tier trả về lỗi `429 Too Many Requests` hoặc timeout (>12s), Gateway tự động chuyển sang provider kế tiếp, và cuối cùng rơi về `rules` parser có sẵn để app không bao giờ chết tính năng._

---

## 9. Optimized Project Structure (Khớp Monorepo hiện tại)

```text
finmate/
├── packages/
│   └── contracts/src/
│       └── ai/
│           ├── milo.schema.ts         # Enum 12 trạng thái MiloMood
│           ├── sse.schema.ts          # Zod 4 schemas cho SSE stream
│           └── proposal.schema.ts     # Zod 4 schemas cho L2 ActionProposal
├── apps/
│   ├── web/
│   │   ├── public/milo/               # 12 ảnh mascot + AVATAR.png
│   │   └── src/features/ai-chat/      # Chat UI, SSE client, Approval Cards, MiloMascot
│   └── api/
│       ├── prisma/schema.prisma       # Bổ sung AiConversation, AiMessage, AiActionProposal
│       └── src/modules/ai/
│           ├── llm/
│           │   ├── llm-gateway.service.ts
│           │   ├── groq.provider.ts
│           │   ├── gemini.provider.ts
│           │   └── rules.provider.ts  # Tận dụng rules parser hiện có làm fallback
│           ├── tools/                 # Wrap Domain Services thành typed tools
│           ├── proposal.service.ts    # Quản lý duyệt L2 + Idempotency + Audit
│           ├── ai-orchestrator.service.ts
│           └── ai.controller.ts       # POST /ai/chat/stream, POST /ai/proposals/:id/approve
└── docker-compose.yml                 # Giữ gọn 3 container: db (postgres:16-alpine), api, web
```

---

## 10. Implementation Roadmap (Theo thứ tự ưu tiên thực tế)

- **Phase 0: Environment & Sync (1–2 ngày)**
  - Nâng Node local lên **Node 22 LTS** để khớp với `pnpm`, Docker và GitHub Actions CI.
  - Chuyển `savings-goals`, `budgets` trên `apps/web` từ `localStorage` sang gọi API thật của `apps/api` qua TanStack React Query 5.
- **Phase 1: Database & Contracts (Tuần 1)**
  - Thêm `AiConversation`, `AiMessage`, `AiActionProposal` vào `schema.prisma` và chạy Prisma migration.
  - Định nghĩa `MiloMoodSchema`, `SseEventSchema`, `ActionProposalSchema` trong `@finmate/contracts`.
- **Phase 2: LLM Gateway & First End-to-End Flow (Tuần 2–3)**
  - Xây dựng `LlmGatewayService` (Groq → Gemini → Rules).
  - Hoàn thiện 1 luồng chạy thật: **Ghi chép thu chi tiếng Việt → Preview (Milo `SAVING`) → Duyệt L2 → Lưu DB & Invalidate React Query**.
  - Gắn bộ chuẩn hóa tiền tệ/ngày tiếng Việt.
- **Phase 3: Planning, Events & Analytics (Tuần 4–5)**
  - Kết nối nhóm tool `budgets`, `savings-goals`, `events`, `shopping`, `reporting`.
  - Trả về dữ liệu biểu đồ cho Recharts 3 và gắn `MiloMascot` theo ngữ cảnh (`WARNING`, `REMINDER`, `LOVE`, `CELEBRATION`).
- **Phase 4: Evaluation & Production Hardening (Tuần 6)**
  - Viết bộ test 100 câu tiếng Việt bằng **Vitest** (đo độ chính xác trích xuất, test Prompt Injection, test IDOR).
  - Tích hợp **Langfuse Cloud Free Tier** (hoặc structured logs) để theo dõi token/latency và thiết lập auto-backup PostgreSQL lên Cloudflare R2 Free (10GB).

---

## 11. Tình trạng triển khai thực tế (cập nhật 2026-12-23)

> Phần này đối chiếu bản thiết kế ở trên với code thật trong repo (`apps/api/src/modules/ai/`,
> `apps/api/src/domain/assistant/`, `apps/api/src/domain/events/`, `apps/api/src/modules/events/`,
> `apps/web/src/features/milo-chat/`, `apps/web/src/features/calendar/`, `packages/contracts/src/ai/`,
> `packages/contracts/src/events.ts`). Mục 11.1–11.2 là phần đã chạy được và có test thật; 11.3 là
> sai khác có chủ đích so với bản thiết kế gốc; 11.4 là phần chưa làm.

### 11.1 Đã hoàn thành — Phase 0, 1, 2, Track C (tool calling + 12 tool) và Milo Event Discovery & AI Planner

**Phase 0 — Environment & Sync**

- Node local đã là `v22.14.0`, khớp yêu cầu `>=22.0.0` trong `package.json` — không cần nâng cấp.
- `budgets` ("Ngân sách hàng ngày") đã chuyển khỏi `localStorage` sang API thật
  (`/daily-budget-config`) + TanStack Query v5. `savings-goals`/`annual-goals` phía frontend
  **vẫn còn** dùng `localStorage` (xem 11.4).

**Phase 1 — Database & Contracts**

- `apps/api/prisma/schema.prisma`: `enum ProposalStatus`, `model AiConversation`,
  `model AiMessage` (thêm `uiPayloads Json? @map("ui_payloads")` lưu mảng payload của lượt
  assistant), `model AiActionProposal` (migration `20261221010000_add_ai_milo_assistant`),
  `model DailyBudgetConfig` (migration `20261221020000_add_daily_budget_config`) và migration
  `20261222000000_add_ai_message_ui_payloads` (`ALTER TABLE "ai_messages" ADD COLUMN
"ui_payloads" JSONB;`) — đúng tinh thần §6.3, **trừ khác biệt về khóa phạm vi**, xem 11.3.
  Track C/Cụm Event Discovery-AI Planner không thêm bảng riêng (ngày lễ tính trong bộ nhớ;
  `isAdded` đọc bảng `Event` hiện có theo `userId`).
- `packages/contracts/src/ai/`:
  - `milo.ts`: `MILO_MOODS`/`MiloMoodSchema` (12 mood đúng §7).
  - `proposal.ts`: `ActionProposalSchema`, `approveProposalSchema`.
  - `sse.ts`: 7 event `status`, `milo_mood`, `text_delta`, `ui_payload` (mới: `summary_card` +
    `chart_data` bar/pie), `proposal`, `error`, `done`.
  - `conversation.ts`: `ConversationDetailDto` (message có thêm `proposalId` để khôi phục badge
    đề xuất và `uiPayloads: UiPayload[]` — tái dùng `UiPayloadSchema` từ `sse.ts`, mặc định
    `[]` — để render lại card/biểu đồ sau reload), `ConversationSummaryDto`.
  - `test/ai.spec.ts` (mới) test schema SSE/`ui_payload`/conversation (gồm `uiPayloads` default
    `[]` và parse array `summary_card`/`chart_data`).
- `packages/contracts/src/events.ts` (bổ sung cho Event Discovery & AI Planner):
  - `UPCOMING_HOLIDAYS_DEFAULT_DAYS = 90`, `UPCOMING_HOLIDAYS_MAX_DAYS = 366`,
    `upcomingHolidaysQuerySchema`, `HolidaySuggestionItemDto` (`key`, `title`, `date`,
    `lunarLabel?`, `daysUntil`, `category`, `miloMood`, `defaultChecklist[]`, `isAdded`),
    `UpcomingHolidaysResponse`.
  - `holidayPlanRequestSchema` (`holidayKey`, `title`, `date`, `customNote?`),
    `holidayChecklistSchema` (4–6 mục), `holidayPlanAiResponseSchema` (JSON LLM:
    `suggestedBudget`, `checklist`, `miloAdvice`, `miloMood`), `holidayPlanResponseSchema`
    (response có tiền canonical + `weeklySavingTarget` do code tính).
  - `test/events.spec.ts` (mới) test các schema/contracts trên.

**Phase 2 — LLM Gateway & luồng end-to-end (đã nâng lên tool calling)**

- `LlmGatewayService` (`apps/api/src/modules/ai/llm/llm-gateway.service.ts`): mỗi lượt gọi
  chuỗi **Groq main → Gemini → OpenRouter → rules** (rules do orchestrator chạy). Model mặc định
  `GROQ_MODEL=openai/gpt-oss-120b`, Gemini `gemini-2.5-flash`, OpenRouter
  `OPENROUTER_MODEL=openai/gpt-oss-120b:free` (`llama-3.3-70b-versatile` đã bị Groq gỡ khỏi gói
  Free; đã bỏ `GROQ_FAST_MODEL`). Timeout `MILO_LLM_TIMEOUT_MS` (mặc định 12000ms) qua
  `AbortController`; retry 1 lần (300ms) cho lỗi transient (429/5xx/timeout); 404/sai định dạng
  bỏ qua ngay. `MILO_LLM_PROVIDER` = `auto|groq|gemini|openrouter|rules`; key OpenRouter đọc
  `OPENROUTER_API_KEY` hoặc alias cũ `OPEN_ROUTER`. Log JSON có cấu trúc (`requestId, provider,
model, toolCalls (tên), hasFinalText, latencyMs, fallbackReason`) — không log API key, tin
  nhắn, tham số/kết quả tool, PII.
- `groq.provider.ts`: gọi chat completions với `tools`/`tool_choice: auto`; `max_completion_tokens:
2048`, `reasoning_effort: 'low'`, `include_reasoning: false`; không gửi `response_format`.
  `gemini.provider.ts`: `gemini-2.5-flash`, `functionDeclarations` (schema sanitize cho OpenAPI
  subset), bỏ qua part `thought`, map `functionResponse` gộp lượt. `openrouter.provider.ts`
  (mới): gọi `https://openrouter.ai/api/v1/chat/completions` OpenAI-compatible kèm `Authorization:
Bearer`, `X-Title: FinMate`, `tools`/`tool_choice: auto` khi có tool, parse `tool_calls`/`content`;
  429/5xx transient, lỗi khác không retry. `tool-schema.ts`: chuyển Zod 4 → JSON Schema dùng
  chung cho cả ba provider. `llm.module.ts` (mới): export `LlmGatewayService` dùng chung cho
  `AiModule` và `EventsModule`.
- `apps/api/src/domain/assistant/vn-expense-parser.ts`: bộ chuẩn hoá tiền tệ/ngày tất định, độc
  lập Nest/Prisma. Hỗ trợ số có đơn vị (`k, nghìn, ngàn, triệu, tr, tỷ, tỉ, vnd, đồng, đ`),
  tiếng lóng (`củ`, `chai` = triệu; **`cành` = nghìn** — đã sửa), `rưỡi`, `1m5`/`1k5`, nhóm chục
  nghìn; bỏ qua số chỉ thời lượng (`3 ngày`, `2 tuần`...) và ngày (`20/12`) để không nhận nhầm
  thành tiền; ngày tương đối (`hôm qua, hôm kia, hôm nay, ngày mai`). `vn-date-range.ts` (mới)
  giải khoảng ngày/tháng/so sánh tất định theo múi giờ người dùng (`3 ngày trước` = đúng T−3;
  `3 ngày qua/gần đây` = T−2..T; tuần = Thứ Hai..T; tháng trước trọn tháng; so sánh tháng này
  với cùng cửa sổ ngày tháng trước; ngày tuyệt đối ISO/dd/mm/`ngày D tháng M`).
- `AiOrchestratorService` + `ProposalService` + `AiController`: luồng _"hôm qua ăn lẩu hết 450k"_ →
  `propose_transaction` (L2) → proposal PENDING (TTL 15m, hash SHA-256, chặn double-click nguyên
  tử `WHERE status='PENDING'`) → `POST /ai/proposals/:id/approve` → giao dịch thật qua
  `TransactionsService.create()` → `ActivityService` log; approve có thể sửa payload và validate
  lại toàn bộ. 100% `userId` lấy từ JWT, không có `coupleSpaceId`.
- Routes: `POST /ai/chat/stream` (SSE), `GET /ai/conversations`, `GET /ai/conversations/:id`,
  `DELETE /ai/conversations/:id`, `POST /ai/proposals/:id/approve`,
  `POST /ai/proposals/:id/reject`.

**Track C — Tool calling loop, 11 tool L0 + 1 tool L2, rules fallback, UI**

- `agent-loop.ts`: vòng lặp tool calling `MAX_TOOL_ITERATIONS = 4`:
  - System prompt có ngày hiện tại + thứ tiếng Việt (`Hôm nay là Thứ Hai, ngày 2026-12-21 (múi giờ
Asia/Ho_Chi_Minh)`), cấm LLM tự cộng/trừ/%; hướng dẫn dùng tool; dữ liệu bọc trong
    `<user_data>...</user_data>` để chống prompt injection. Câu trả lời cuối ngắn gọn, ưu tiên
    `suggestedReply` của tool, tối đa 5 dòng/5 gạch đầu dòng, không markdown/checklist dài.
  - Hints ngày/tháng/số tiền tính tất định trong TS (`resolveMessageHints`) và override tham số
    tool (`applyDeterministicOverrides`) — LLM không quyết định ngày tương đối/số tiền.
  - Emit `status` khi gọi tool; lỗi JSON/Zod/unknown/unselected tool được trả lại model dưới dạng
    tool message để tự sửa; L0 chạy trực tiếp và kết quả append vào lịch sử; L2 dừng loop ngay với
    `proposal` + mood `saving`; hết 4 vòng dùng `fallbackText` tất định của tool cuối; mọi provider
    lỗi → yield `fallback` để orchestrator chạy rules. Mọi `result.uiPayload` được gom theo thứ tự
    gọi vào `AssistantOutcome.uiPayloads?: UiPayload[]`, dedupe payload giống hệt bằng khóa
    `JSON.stringify` (tool lặp lại trong loop không sinh card/biểu đồ trùng); `ToolResult` vẫn
    chỉ có `uiPayload?` đơn lẻ.
  - Thứ tự SSE cuối: `milo_mood` → `text_delta` → từng `ui_payload` theo thứ tự mảng →
    `proposal?` → `done`; orchestrator persist `AiMessage` (user + assistant + metadata
    provider/model/toolsUsed/iterations/proposalId + cột `uiPayloads` mảng) và proposal PENDING
    trong 1 transaction.
- `tool-registry.service.ts` + `tools/`: registry validate Zod, lỗi tiếng Việt trả model, lỗi
  không xác định bọc kín không lộ DB/PII; **Dynamic Tool Selection** theo nhóm ý định (`core`,
  `budget`, `compare`, `planning`, `transaction`) bằng từ khóa tiếng Việt bỏ dấu + có số tiền hay
  không (đã thêm từ khóa ngày lễ vào nhóm `planning`). 12 tool:
  - L0: `get_spending_summary`, `get_transactions`, `get_account_balances`, `get_budget_status`
    (không có ngân sách → items rỗng + câu nhắc nhẹ; >100% → `sad`, ≥80% → `warning`, ổn định →
    `encouragement`), `get_savings_goals` (empty-safe), `get_annual_goals` (empty-safe),
    `get_upcoming_events` (chi phí ghi rõ **ước tính**), `get_upcoming_holidays` (mới — ngày lễ
    Việt Nam tất định trong `days`, mặc định 90/tối đa 366; nhận `focus?` để lọc lễ cụ thể;
    trả JSON gọn tối đa 5 dịp kèm `lunarLabel`/`daysUntil`/`isAdded`, `suggestedReply`,
    `responseGuide`, `featuredChecklist` tối đa 3 mục, không nhồi checklist từng dịp),
    `get_shopping_list`, `estimate_purchase_impact` (không ghi giao dịch),
    `compare_periods`.
  - L2: `propose_transaction` (chỉ trả draft, không ghi DB; orchestrator lưu PENDING qua
    `ProposalService`).
- `rules-assistant.service.ts` (thay `llm/rules.provider.ts` đã xoá): fallback zero-cost chạy
  cùng 11 tool L0 qua registry cho tổng chi tiêu, số dư, ngân sách, ngày lễ, sự kiện, so sánh,
  mục tiêu, danh sách mua, ước tính mua; vẫn giữ chào hỏi và luồng capture giao dịch qua
  `propose_transaction`. Nhánh ngày lễ đặt trước nhánh sự kiện; tên lễ cụ thể dùng `days=366`
  kèm `focus` canonical (`HOLIDAY_FOCUS_RULES`/`resolveHolidayFocus`), câu chung `days=90`
  không `focus`, câu hỏi kèm tiền gọi thêm `get_account_balances`. Gom mọi payload của
  nhiều tool trong cùng câu trả lời (ngày lễ + số dư, tổng chi + giao dịch, tiết kiệm + mục tiêu
  năm...) theo thứ tự gọi qua `uiPayloadsOf(...)` vào `uiPayloads`.
- `ai.controller.ts` (`GET /ai/conversations/:id`): trả `uiPayloads` đọc an toàn bằng
  `UiPayloadSchema.array().safeParse`, fallback payload đơn / legacy `metadata.uiPayload`, lọc
  object rỗng không có `summary_card` hay `chart_data` — row legacy (`ui_payloads` null) hoặc
  JSON hỏng trả `[]` thay vì lỗi history.
- Frontend `apps/web/src/features/milo-chat/MiloChatWorkspace.tsx`:
  - Hiển thị `status` trong `<MiloLoader variant="chat" />`.
  - Message assistant giữ `uiPayloads?: UiPayload[]`: SSE `ui_payload` append vào mảng; hydrate
    `message.uiPayloads` từ `GET /ai/conversations/:id` vào cùng shape state để render lại card/
    biểu đồ sau F5; render từng payload trong wrapper `max-w-[440px] space-y-2`.
  - Render `summary_card` + biểu đồ Recharts 3 (bar/pie) theo palette `#72CDB1`, `#FFF8EC`,
    `#172541`, `#F5A9C7`, `#A78BFA`; ẩn dòng khoảng ngày phụ khi tiêu đề đã chứa đúng chuỗi ngày;
    legend pie không truncate tên category (`min-w-[190px] flex-1`, `break-words`, tiền
    `whitespace-nowrap`).
  - Bong bóng chat `MiloMascot`: render có cấu trúc (xuống dòng, bullet `-`/`*`/`•`, heading
    `#`, `**bold**` → `<strong>`, không `dangerouslySetInnerHTML`); chat dùng bong bóng rộng
    hơn `max-w-[min(78vw,420px)]` để câu trả lời dài dễ đọc.
  - Badge dưới tin nhắn có đề xuất: `Đã lưu` / `Đã huỷ` / `Hết hạn` (live + khôi phục lịch sử qua
    `proposalId` + `proposals[]`, tick 30s cho hết hạn).
  - Chip gợi ý: "Hôm nay tiêu bao nhiêu?", "Tổng chi tiêu tuần này", "3 ngày trước tiêu gì?", "Số
    dư tài khoản", "So sánh với tháng trước", "Sắp tới có lễ gì cần chuẩn bị tiền?".
  - Invalidate sau khi duyệt: `['accounts']`, `['dashboard']`, `['transactions']`,
    `['daily-budget']`, `['daily-budget-config']`, `['categories']`.
  - Test `MiloChatWorkspace.test.tsx` 10 test, gồm test hydrate `uiPayloads` từ lịch sử render
    summary card + pie chart (ngày không lặp, legend `Transportation` không bị cắt) và test stream
    câu trả lời ngày lễ markdown-style render bullet + `<strong>` không lộ `**`;
    `MiloMascot.test.tsx` có test format nhiều dòng/gạch đầu dòng/`**bold**` + override chiều rộng.

**Milo Event Discovery & AI Planner (Cụm D — hoàn thành trong phiên)**

- **Engine ngày lễ Việt Nam tất định** (`apps/api/src/domain/events/`):
  - `lunar-calendar.ts`: cài thuật toán thiên văn Hồ Ngọc Đức thuần TS, UTC+7, không thư viện
    ngoài/không đọc đồng hồ/không mạng (`jdFromDate`, `jdToDate`, `solarToLunar`, `lunarToSolar`,
    `formatSolarDate`, `parseSolarDate`, `addSolarDays`, `daysBetweenSolarDates`).
  - `vn-holidays.ts`: `upcomingHolidays({ fromDate, days })` sắp xếp gần nhất trước, dedup theo
    `key`, tính `daysUntil`; `findHolidayByKey`; `isEquivalentHolidayTitle` (NFD bỏ dấu, `đ`→`d`,
    lowercase, gom ký tự đặc biệt). Gồm 13 dịp Dương lịch (Tết Dương lịch, Valentine, Quốc tế Phụ
    nữ, Giải phóng miền Nam, Quốc tế Lao động, Quốc tế Thiếu nhi, Quốc khánh, Phụ nữ Việt Nam,
    Halloween, Nhà giáo Việt Nam, Đêm Giáng sinh 24/12, Giáng sinh 25/12, Giao thừa Dương lịch) +
    Âm lịch (Tết Nguyên Đán gồm Giao thừa + Mùng 1–3 liên tiếp, Rằm tháng Giêng 15/01, Giỗ Tổ
    Hùng Vương 10/03, Tết Đoan Ngọ 05/05, Lễ Vu Lan 15/07, Tết Trung Thu 15/08, Ông Công Ông Táo
    23/12), mỗi dịp có `key` kết thúc năm Dương lịch, `category`, `miloMood`, checklist 4–6 mục,
    `lunarLabel` cho dịp Âm lịch. Test khẳng định đúng Noel 2026=24/12/2026, Tết Dương lịch
    2027=01/01/2027, Tết Nguyên Đán 2027=06/02/2027, Valentine 2027=14/02/2027, Giỗ Tổ Hùng Vương
    2027=16/04/2027, Trung Thu 2027=15/09/2027.
- **REST + AI planner** (`apps/api/src/modules/events/`):
  - `GET /events/upcoming-holidays?days=90` (1..366, mặc định 90): engine + DB `isAdded` theo
    `userId` (sự kiện chưa xoá giao khoảng ngày, ngày local start..end chứa ngày lễ, tiêu đề tương
    đương) — **zero LLM**, không ghi DB.
  - `POST /events/ai-plan-holiday` (200): body `{ holidayKey, title, date, customNote? }`; chỉ
    gọi LLM khi người dùng bấm "Milo lập kế hoạch"; ngữ cảnh chỉ tổng số dư (AccountsService) +
    chi tiêu trung bình tháng 90 ngày gần nhất (`netExpenses/3`); dữ liệu bọc `<user_data>`; ép
    JSON `{ suggestedBudget, checklist (4–6), miloAdvice, miloMood }` validate Zod; gateway
    Groq→Gemini→OpenRouter→rules; fallback tất định theo dịp (luật %/mặc định + chặn 50% số dư
    dương); `weeklySavingTarget` luôn do code tính (`ceil(budget/ceil(days/7))`, budget 0 → 0);
    ngày lễ lấy từ engine theo `holidayKey`; **không tự lưu/tạo event**; log PII-free.
  - `EventsModule` import `TransactionsModule`, `AccountsModule`, `LlmModule`; export
    `EventsHolidayService` cho controller và tool registry.
- **Tool L0 `get_upcoming_holidays`** (`tools/planning-tools.ts`) + routing chat tiếng Việt:
  nhận `days` + `focus?`; trả JSON gọn tối đa 5 dịp (metadata + `isAdded`, không kèm
  `defaultChecklist` từng dịp) cùng `suggestedReply`, `responseGuide` và `featuredChecklist`
  tối đa 3 mục (ưu tiên mục ngân sách/chi phí); fallback tiếng Việt ngắn gọn (≤5 bullet +
  `… và N ngày lễ khác.` + 1 dòng gợi ý; có `focus` thì chỉ nêu đúng dịp); khớp `focus` bỏ dấu,
  "Tết" khớp key `tet-am-*`; nhóm `planning` mở rộng từ khóa ngày lễ; rules-assistant trả lời câu
  hỏi ngày lễ (kèm tiền → thêm `get_account_balances`).
- **Frontend trang `/calendar`**:
  - `calendar-api.ts`: `fetchUpcomingHolidays(days)` + `fetchHolidayPlan(request)`;
    `useHolidays.ts`: TanStack Query `['upcoming-holidays', userId, 366]`, staleTime 60s, preview
    fixture cho Vitest; `holiday-preview.ts`: 6 fixture ngày lễ + planner tất định preview.
  - Khối **"Milo gợi ý dịp lễ sắp tới"**: tối đa 4 dịp kế tiếp chưa thêm, ảnh mascot theo
    `miloMood`, ngày Dương + Âm lịch, đếm ngược (`Hôm nay`/`Ngày mai`/`Còn N ngày`), chip category;
    nút **Thêm nhanh** mở `EventFormDialog` prefill (title/category/ngày/allDay/checklist);
    nút **Milo lập kế hoạch** hiện `<MiloLoader variant="chat" message="Milo đang tính ngân sách &
checklist..." />`, rồi preview lời khuyên/ngân sách/tuần/ngày/checklist với **"Áp dụng & Tạo sự
    kiện"** (mở dialog prefill, sửa/lưu sau) và **"Huỷ"**; lỗi có thử lại; bỏ response cũ bằng
    request ref; lưu sự kiện gắn `holidayKey` thì ẩn thẻ + refetch; **không auto-save**.
  - `EventFormDialog` nhận `prefill?: EventFormPrefill`; sidebar "Sự kiện sắp tới" rỗng hiển thị
    Milo ngủ (`/milo/SLEEPING.png`) + tối đa 3 chip gợi ý nhanh ngày lễ mở dialog prefill.

**Việc phần cứng hoá bổ sung (đã làm thêm)**

- Đổi tên biến môi trường `GEMINI_STUDO_API_KEY` → `GEMINI_API_KEY`; thêm
  `MILO_LLM_PROVIDER` (`auto|groq|gemini|openrouter|rules`), `MILO_LLM_TIMEOUT_MS`,
  `OPENROUTER_API_KEY` (alias cũ `OPEN_ROUTER`) và `OPENROUTER_MODEL`; bỏ `GROQ_FAST_MODEL`.
- Thẻ đề xuất sửa được trước khi Lưu; validate lại bằng đúng schema `POST /transactions`, ghi đè
  payload + hash SHA-256.
- Chống double-click 2 lớp: frontend (`useRef` đồng bộ) + backend (`updateMany ... WHERE status =
'PENDING'` trong Postgres).
- Khôi phục lịch sử hội thoại từ `sessionStorage` (`GET /ai/conversations/:id`), badge trạng thái
  đề xuất; hydrate `message.uiPayloads` vào state chat để render lại summary card/chart sau
  reload; ẩn dòng ngày trùng tiêu đề và không cắt tên category ở legend pie.

**Gói A — hoàn thiện lõi trợ lý AI `/assistant` (2026-12-23)**

- **L0 `get_financial_overview({ month? })`** (`tools/insight-tools.ts`): một lần gọi trả tổng thu,
  tổng chi, tiết kiệm ròng, tỷ lệ tiết kiệm `%`, tổng số dư tài khoản, top 3 danh mục chi nhiều
  nhất và tình trạng ngân sách tháng (nếu có), kèm `ui_payload` (`summary_card` + `chart_data` pie).
  Router (`vn-intent-router.ts`, `hasVnFinancialOverviewIntent`) bắt "báo cáo tài chính", "tình hình
  tài chính", "tổng quan thu chi" → domain `reports` + `get_financial_overview`, **không bao giờ**
  rơi vào `propose_transaction`/`get_transactions`; `rules-assistant.service.ts` có nhánh 0b gọi
  đúng tool này.
- **L2 `propose_event`** (`tools/propose-event.ts`) + parser ngày tiếng Việt thuần
  (`domain/assistant/vn-event-date.ts`): hỗ trợ "ngày 18 tháng 6 2027", "18/6/2027", "14/2" (năm
  tương lai gần nhất nếu ngày đã qua), nhận diện loại sự kiện (BIRTHDAY/ANNIVERSARY/TRAVEL/…) và
  `milo_mood` (`love`/`travel`/`reminder`). Tách ý định **khai báo sự kiện có ngày**
  (`hasVnEventDeclarationIntent` → `propose_event`) khỏi **hỏi lịch** (`get_upcoming_events`) và
  khỏi luồng D20 `propose_event_draft` (giữ ưu tiên cho câu lệnh "nhắc…/thêm… vào lịch").
  Trước khi đề xuất, tool quét **toàn bộ** bảng `events` của `userId` trong cửa sổ ±2 ngày quanh
  ngày đích (không giới hạn 30 ngày): trùng ngày + tên tương tự → báo lại sự kiện đang có, không
  tạo proposal. `ToolProposalDraft` giờ là union `create_transaction | create_event`; orchestrator
  lưu đúng `actionType`; `ProposalService.approve` rẽ nhánh theo `actionType`, validate lại bằng
  `createEventProposalPayloadSchema` (contracts) rồi `EventsService.create()` (all-day, 00:00–24:00
  giờ người dùng), update nguyên tử `WHERE status = 'PENDING'` + `ActivityService` log.
- **Contracts**: `ACTION_TYPES` thêm `'create_event'`; `createEventProposalPayloadSchema`
  (`title`, `date`, `category`, `estimatedCost` mặc định `'0'`, `notes?`, `checklist?`);
  `approveProposalSchema.payload` nhận record lỏng (server re-validate theo `actionType`).
- **UI `/assistant`**: thẻ đề xuất sự kiện (`EventApprovalCard`, sửa tiêu đề/ngày/loại/chi phí dự
  kiến trước khi Lưu), `ApprovalCard` tách dispatcher theo `actionType`; nút **"Cuộc trò chuyện
  mới"** + popover **"Lịch sử"** nối `GET /ai/conversations` / `DELETE /ai/conversations/:id`;
  nút micro (Web Speech API `vi-VN`, ẩn nếu trình duyệt không hỗ trợ) cạnh ô nhập; banner đổi thành
  "Trò chuyện với Milo về tài chính" (Milo hỗ trợ chung thu chi, báo cáo, sự kiện); invalidate thêm
  `events`, `upcoming-holidays`, `reporting` sau khi duyệt.
- **Rate limit AI** (`modules/auth/ai-rate-limit.ts`): `AI_RATE_LIMIT_MAX` (mặc định 30) /
  `AI_RATE_LIMIT_WINDOW_MINUTES` (mặc định 15) theo `userId` cho `POST /ai/chat/stream` và
  `POST /events/ai-plan-holiday`; HTTP 429 `RATE_LIMITED` với thông điệp tiếng Việt thân thiện
  (`AI_RATE_LIMIT_MESSAGE`) — áp cho cả bucket phút/ngày của chat để UI luôn hiển thị gọn.

**Gói hoàn thiện cuối — phủ AI xuyên sidebar, thông báo chủ động, tối ưu Milo assets (2026-12-23)**

- **AI insights theo tháng** (`POST /reports/ai-insights`, `modules/reporting/ai-insights.service.ts`):
  code/Prisma tính tất định tổng thu, tổng chi, tiết kiệm ròng, tỷ lệ tiết kiệm, burn rate
  (chi/ngày), dự phóng cuối tháng (tuyến tính), biến động so với tháng trước và danh mục tăng
  đột biến ≥ 30% so với trung bình 3 tháng; `dataHash` SHA-256 của toàn bộ số liệu; cache
  `ai_insight_cache (userId, kind, scopeKey, dataHash)` → lần gọi thứ hai trả `cached: true`
  với **0 LLM call**. LLM chỉ viết `headline`/`highlights`/`actionableTips`/`miloMood` (Zod
  validate), fallback `rules` tất định khi cả 3 provider lỗi. Có AI rate limit.
- **Gợi ý ngân sách** (`POST /budgets/ai-suggest`, `budgets/budget-ai-suggest.service.ts`):
  trung bình chi 3 tháng gần nhất (tháng đích + 2 tháng trước), làm tròn đẹp (10k/50k/100k),
  trừ hao 10% khi tháng gần nhất chi vượt thu; LLM chỉ viết lý do từng danh mục + tổng lời
  khuyên; **không ghi DB** — UI mở form ngân sách để user sửa/bỏ chọn rồi bấm Áp dụng. Có cache
  và AI rate limit.
- **Đánh giá mua sắm** (`POST /shopping-items/:id/ai-evaluate`,
  `shopping/shopping-ai-evaluate.service.ts`): tái dùng số liệu của `estimate_purchase_impact` /
  `get_account_balances` / `get_budget_status` / `get_upcoming_holidays(30 ngày)`; verdict tất
  định `BUY_NOW | WAIT_NEXT_MONTH | SAVE_WEEKLY` + `weeklySavingTarget`; LLM chỉ viết 2 câu
  khuyên; 404 cho item của user khác (IDOR). Có cache và AI rate limit.
- **Thông báo chủ động** (`notifications`): thêm cột `notifications.milo_mood`; rule engine tất
  định (0 LLM) thêm 2 rule: sự kiện 3–7 ngày tới (`EVENT_REMINDER`, mood theo category:
  love/travel/reminder) và mốc quỹ tiết kiệm 50%/100% (`GOAL_DEADLINE`, mood `celebration`,
  chỉ với goal có thật trong Postgres); các rule cũ gắn mood (budget near=warning, exceeded=sad,
  shopping/goal deadline=reminder). Chống trùng bằng `dedupeKey`; bell hiển thị
  `<MiloMascot mood={item.miloMood} size="sm" />` (aria-hidden) và badge đỏ số chưa đọc.
- **Milo assets**: 14 ảnh PNG 2048² (46.5 MB) nén sang WebP 512px giữ alpha (348 KB, mỗi ảnh
  19–48 KB); `MILO_IMAGES`, `MiloLoader`, `CalendarPage`, test đều trỏ `.webp`; xoá `.png` gốc;
  icon mục "Trợ lý AI" ở sidebar đổi sang `/milo/AVATAR.webp` bo tròn nền `#FFF8EC` viền
  `#72CDB1`/30.
- **Migration**: `20261223030000_add_notification_milo_mood_and_ai_insights` (cột `milo_mood`,
  bảng `ai_insight_cache` + unique `(user_id, kind, scope_key, data_hash)` + FK user cascade).

### 11.2 Kết quả kiểm thử thật (lần chạy cuối)

- `pnpm --filter @finmate/contracts typecheck` / `@finmate/api typecheck` / `@finmate/web typecheck`
  — sạch cả 3.
- `pnpm --filter @finmate/contracts test` — **95/95 pass** (5 file, gồm `test/ai.spec.ts` và
  `test/events.spec.ts` mới; có test `uiPayloads` default `[]` + parse array payload).
- `pnpm --filter @finmate/api test` — **466/466 pass** (47 file; thêm `ai-insights.service.spec`
  (5 test: metrics/cache/fallback/spike/empty), `budget-ai-suggest.service.spec` (6),
  `shopping-ai-evaluate.service.spec` (7), notification engine (2 rule mới: upcoming events,
  savings milestones)); `@finmate/contracts test` 95/95; `@finmate/web test` **434/434** (67 file;
  thêm `ShoppingMiloAdvice.test.tsx` 3 test, `BudgetAiSuggestModal.test.tsx` 2 test, ReportsPage
  test "Milo phân tích", MiloMascot test kiểm tra file `.webp` tồn tại).
- `pnpm --filter @finmate/api test:e2e` — **60/60 pass** (10 file; thêm 4 test: `POST
/reports/ai-insights` cache hit 0 LLM call + cô lập user; `POST /budgets/ai-suggest` không ghi
  DB + cache; `POST /shopping-items/:id/ai-evaluate` verdict + 404 IDOR; notification `miloMood`
  - dedupe + read + IDOR).
- (Lần chạy 2026-12-23, Gói A) `pnpm --filter @finmate/api test` — **446/446 pass** (44 file; gồm `get_financial_overview`,
  `vn-event-date` (5 test), `propose-event` (3 test), router (overview + dated event declaration),
  rules fallback (overview + propose_event), registry (23 L0 + 4 L2), cùng toàn bộ bộ cũ).
- (Lần chạy 2026-12-22, giữ lại để đối chiếu) `pnpm --filter @finmate/api test` — **145/145 pass** (13 file; gồm parser tiếng Việt, date-range,
  `lunar-calendar`/`vn-holidays`, `events-holiday.service.spec.ts`, tool-schema, tool-registry
  (có test holiday tool gọn + focus), agent-loop (có test gom nhiều `uiPayloads` theo thứ tự +
  dedupe + prompt trả lời ngắn không markdown), rules-assistant (có test multi-tool payload order
  - focus Tết/Noel), llm-gateway 13 test với Groq/Gemini/OpenRouter/`MAX_TOOL_ITERATIONS`/
    fallback 429/404, finance-tools date/budget).
- `pnpm --filter @finmate/api test:e2e` — **56/56 pass** (10 file; `ai.e2e-spec.ts` thêm 3 test:
  "báo cáo tài chính" trả overview card + pie chart không tạo proposal; `propose_event` → approve
  thành sự kiện thật → hỏi lại không tạo trùng (chỉ 1 sự kiện trong lịch); rate limit 429 với
  thông điệp tiếng Việt + `Retry-After`).
- `pnpm --filter @finmate/web test` — **427/427 pass** (65 file; `MiloChatWorkspace.test.tsx` 18
  test, thêm test thẻ đề xuất sự kiện approve → "Đã thêm sự kiện vào Lịch & Sự kiện!" và test
  popover lịch sử + "Cuộc trò chuyện mới").
- (Lần chạy 2026-12-22) `pnpm --filter @finmate/api test:e2e` — **32/32 pass** (5 file; `ai.e2e-spec.ts` gồm L2 cũ, tra
  cứu tiếng Việt với dữ liệu thật + `ui_payload`, IDOR cách ly tra cứu/hội thoại/proposal giữa
  2 user, 2 test mới: stream "Tổng chi tiêu tuần này" lưu/đọc lại history có `summary_card` +
  `chart_data`; legacy `metadata.uiPayload` khôi phục và `uiPayloads` hỏng trả `[]`;
  `events-holiday.e2e-spec.ts` 4/4 gồm upcoming-holidays mặc định/tùy chỉnh không gọi LLM,
  `isAdded` đúng user/sự kiện, AI plan rules fallback tiền canonical + weekly target code tính,
  chat hỏi lễ qua tool L0 với câu trả lời gọn ≤5 bullet và câu hỏi Tết chỉ nêu Tết Nguyên Đán).
  Đã sửa 1 flake có sẵn ở `api.e2e-spec.ts` (UUID thay ký tự cuối có thể trùng id cũ khi UUID
  kết thúc bằng `0`).
- `pnpm --filter @finmate/web exec vitest run --maxWorkers=1` — **228/230 pass** (32 file; full
  suite; gồm `calendar-api.test.ts` 7 test, `MiloChatWorkspace.test.tsx` 10 test có test hydrate
  `uiPayloads` render summary card + pie chart, ẩn ngày trùng, legend không truncate, và test
  stream câu trả lời ngày lễ render bullet + `<strong>`). 2 test timeout 5s ở
  `RegisterPage.test.tsx` dưới tải; chạy riêng `RegisterPage.test.tsx` pass **6/6**; chạy riêng
  nhóm Milo (`MiloMascot.test.tsx` + `MiloChatWorkspace.test.tsx`) pass **27/27** (gồm test format
  bong bóng nhiều dòng/gạch đầu dòng/`**bold**`).
- `pnpm --filter @finmate/contracts build` / `@finmate/web build` — thành công (`tsup`;
  `tsc --noEmit && vite build`). `pnpm --filter @finmate/api build`: script `prisma generate &&
nest build` dừng ở `prisma generate` do Windows `EPERM` khi rename
  `query_engine-windows.dll.node` — tiến trình `pnpm dev:api` đang chạy trong terminal VS Code
  giữ file engine (không phải lỗi code/type); generate đã cập nhật Prisma client có field
  `uiPayloads` trước lỗi rename nên typecheck/unit/e2e pass, và `pnpm --filter @finmate/api exec
nest build` compile thành công. Dừng dev server API rồi chạy lại sẽ pass trọn vẹn.

### 11.3 Sai khác có chủ đích so với bản thiết kế gốc

- **Không có `coupleSpaceId`**: toàn bộ codebase chỉ có khái niệm `userId` (giống `Category`,
  `Account`, `Transaction`...), chưa có khái niệm cặp đôi/workspace chung. `AiConversation`/
  `AiActionProposal` dùng `userId` và luôn lấy từ JWT. Nếu sau này có couple-space phải thêm cột
  và migrate.
- **Không tách 4 chuỗi theo `LlmTaskType`**: hiện dùng 1 transport tool-calling chung
  (`LlmChatRequest`/`LlmMessage`) cho mọi lượt; chuỗi fallback mỗi lượt là
  `Groq (gpt-oss-120b) → Gemini (2.5 Flash) → OpenRouter (gpt-oss-120b:free) → rules` (thêm
  OpenRouter free-tier thay cho Groq fast cũ để tăng khả năng dự phòng khi quota Groq hết).
- **12 tool thay vì danh sách §5.2**: giữ 11 tool L0 (`get_spending_summary`, `get_transactions`,
  `get_account_balances`, `get_budget_status`, `get_savings_goals`, `get_annual_goals`,
  `get_upcoming_events`, `get_upcoming_holidays`, `get_shopping_list`, `estimate_purchase_impact`,
  `compare_periods`) + 1 tool L2 `propose_transaction`; không có `get_monthly_report` riêng (báo
  cáo tháng dùng `get_spending_summary`/`compare_periods`/`get_budget_status`). L2 khác
  (`update_budget`, `create_savings_goal`, `create_event`, `create_shopping_item`...) chưa làm.
- **Ngày lễ do engine tất định, không do LLM**: thuật toán Âm lịch Hồ Ngọc Đức (UTC+7) chạy trên
  backend cho cả API discovery lẫn tool/planner; LLM chỉ viết lời khuyên/checklist/đề xuất ngân
  sách từ ngữ cảnh tài chính tổng hợp. `weeklySavingTarget` luôn tính bằng code; planner không ghi
  DB, người dùng xác nhận qua dialog mới tạo sự kiện. `isAdded` là heuristic so khớp tiêu đề
  chuẩn hóa + khoảng ngày local (có thể false-positive/negative với tên sự kiện khác lạ).
- **Ngày/số tiền được override tất định**: LLM nhận hints nhưng tham số ngày/tháng/số tiền bị
  ghi đè bằng kết quả TS (`vn-date-range.ts`, `vn-expense-parser.ts`) — mạnh hơn bản thiết kế
  "chỉ dặn LLM".
- **Rules fallback dùng chung registry/tool L0** (thay vì một parser riêng): đảm bảo số liệu
  zero-cost giống hệt đường LLM; `llm/rules.provider.ts` cũ đã xoá. Rules vẫn là heuristic từ
  khóa, không phải NLU đầy đủ.
- **`payloadHash` được tính lại khi duyệt có sửa payload**: hash phản ánh bản cuối đã thực thi;
  khi không gửi payload, hash chỉ để audit.
- **Tên thư mục UI `features/milo-chat/`** (không phải `features/ai-chat/` như §9) để khớp route
  `/assistant` hiện có.
- **Lịch sử hội thoại trả `uiPayloads`**: persist mảng payload của lượt vào cột riêng
  `ai_messages.ui_payloads` (không nhét `metadata`), DTO trả `uiPayloads` (default `[]`) và UI
  hydrate lại card/biểu đồ sau reload; API đọc `safeParse` + fallback legacy `metadata.uiPayload`
  - lọc payload rỗng. `ToolResult` vẫn mang 1 `uiPayload?`; agent-loop/rules gom nhiều tool thành
    mảng, dedupe payload giống hệt trong loop.

- **AI chỉ chạy khi người dùng bấm (zero LLM nền)**: cả 3 endpoint AI mới (`/reports/ai-insights`,
  `/budgets/ai-suggest`, `/shopping-items/:id/ai-evaluate`) đều là POST do người dùng chủ động gọi,
  cache theo `dataHash` trong bảng `ai_insight_cache` (lần gọi lại cùng dữ liệu = 0 LLM call), và
  chỉ truyền số liệu tổng hợp bọc `<user_data>` — không gửi ghi chú giao dịch thô/PII. Mọi con số
  (burn rate, dự phóng, spike, hạn mức gợi ý, verdict mua sắm, weeklySavingTarget) do code tính;
  LLM chỉ viết chữ.
- **Thông báo proactive là rule engine tất định** (không LLM): thêm 2 rule sự kiện 3–7 ngày và mốc
  quỹ 50/100%, mood lưu ở cột `notifications.milo_mood`; rule quỹ chỉ chạy khi goal có thật trong
  Postgres (UI mục tiêu tiết kiệm vẫn dùng localStorage nên bảng có thể trống — engine bỏ qua êm).

### 11.4 Chưa làm — Phase 3 mở rộng, Phase 4 và các hạng mục khác

- **UI `savings-goals`/`annual-goals`**: backend service + tool đọc đã có, nhưng frontend vẫn
  dùng `localStorage` cho 2 tính năng này.
- **L2 mở rộng**: đã có `propose_transaction`, `propose_transactions`, `propose_event_draft` (D20)
  và `propose_event` (`create_event`, 2026-12-23); chưa có `update_budget`, `create_savings_goal`,
  `create_shopping_item`, `update_transaction`.
- **Phase 4 — chưa bắt đầu:** chưa có `apps/api/src/modules/ai/evals/` hay bộ 100 câu tiếng Việt
  (hiện có 145 unit + 32 e2e); chưa có test prompt injection tự động quy mô lớn; chưa tích hợp
  Langfuse/structured-log dashboard ngoài log JSON theo request; chưa auto-backup PostgreSQL lên
  Cloudflare R2.
- **Bảo mật/vận hành:** chưa có rate limit riêng cho `POST /ai/chat/stream` (mới có rate limit
  chung ở `auth`). Chống injection đã cài `<user_data>` trong prompt (cả tool lẫn holiday
  planner) nhưng chưa có bộ test tấn công riêng.
- **Bộ nhớ nhẹ (`ai_memories`), thông báo chủ động:** chưa có bảng `AiMemory`/cron kiểm tra ngưỡng
  ngân sách hay sự kiện/ngày lễ sắp tới.
- **Hình ảnh Milo:** 12 ảnh mascot hiện có nặng 2.8–6MB mỗi ảnh (chưa nén/webp); khối gợi ý ngày
  lễ đã dùng ảnh theo mood nhưng widget "Sự kiện sắp tới" chung chưa gắn ảnh theo loại sự kiện.
- **Event Discovery & AI Planner còn để mở:** chưa có sự kiện định kỳ hằng năm/notification nhắc
  trước ngày lễ; `suggestedBudget` từ LLM mới validate Zod (0..1e12) chưa chặn theo số dư như
  fallback; engine chưa có bộ đối chiếu lịch chính thức cho năm rất xa/leap month đặc biệt.
- **Flake test có sẵn:** timeout 5s khi chạy full-suite web dưới tải cao (`CalendarPreview.test.tsx`
  / `RegisterPage.test.tsx`); lần chạy `--maxWorkers=1` gần nhất pass 228/230 (2 test
  `RegisterPage` timeout), chạy riêng `RegisterPage` pass 6/6; các test Milo mới ổn định.
- **Build API trên Windows:** `prisma generate` trong script build cần dừng `pnpm dev:api` đang
  giữ file engine DLL (generate vẫn cập nhật client `uiPayloads` trước lỗi rename); `pnpm
--filter @finmate/api exec nest build` đã pass.
