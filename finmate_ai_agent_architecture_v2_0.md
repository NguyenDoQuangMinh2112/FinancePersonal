# FinMate (CoupleOS) — AI Agent Architecture Blueprint

**Version:** 2.1 (Aligned with Actual Monorepo Stack & Free-First)  
**Purpose:** Tài liệu kiến trúc kỹ thuật và thiết kế triển khai hệ thống AI Agent cho FinMate (CoupleOS), tích hợp trực tiếp vào monorepo TypeScript hiện tại (`apps/web`, `apps/api`, `packages/contracts`), tối ưu chi phí vận hành (Free-First), bảo mật dữ liệu tài chính và trải nghiệm tiếng Việt tự nhiên cùng linh vật Milo.

---

## 1. Product Context & Current Tech Stack

FinMate là ứng dụng quản lý tài chính cá nhân và lập kế hoạch cuộc sống dùng chung cho các cặp đôi. Hệ thống AI đóng vai trò là **trợ lý thông minh (Milo)** giúp người dùng ghi chép thu chi, theo dõi ngân sách, lập kế hoạch tiết kiệm, quản lý sự kiện và hỏi đáp bằng tiếng Việt tự nhiên.

### Hạ tầng & Công nghệ hiện tại của Repo
* **Monorepo:** `pnpm` workspace (`pnpm 10`, `Node ≥ 22`), **TypeScript 5.9**, `ESLint 9`, `Prettier 3`, GitHub Actions CI.
* **Shared Contracts (`packages/contracts`):** `@finmate/contracts` chứa **Zod 4** schemas & DTO dùng chung giữa Web và API (build bằng `tsup`).
* **Frontend (`apps/web`):** React 19, React Router 7, Vite 7, Tailwind CSS 4, Radix UI, TanStack React Query 5, React Hook Form + Zod, Recharts 3, Web Speech API (thu âm giọng nói).
* **Backend (`apps/api`):** NestJS 11 (Express), **Prisma 6**, PostgreSQL 16 (`pg_trgm`), JWT + Refresh Token (HttpOnly cookie), Argon2, Zod 4, Helmet, Rate Limiting.
* **Domain Modules sẵn có:** `accounts`, `transactions`, `transfers`, `budgets`, `categories`, `events`, `shopping`, `savings-goals`, `annual-goals`, `recurring-transactions`, `reporting`, `activity`, `auth`, `health`.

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
* **1 Orchestrator (`AiOrchestratorService`):** Phân loại ý định, nạp đúng nhóm tool và stream SSE về Frontend.
* **3 Domain Tool-Groups:** `Finance & Budget`, `Planning & Events`, `Analytics & Insights` (gọi thẳng NestJS Services).
* **1 Deterministic Notification Engine:** Cron/Rule Engine kiểm tra ngưỡng ngân sách & lịch sự kiện; chỉ gọi LLM để viết câu chữ cho Milo.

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

Luồng xử lý một yêu cầu có ghi dữ liệu (ví dụ: *"Hôm qua ăn lẩu hết 450k"*):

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
* **Nhiệm vụ:** Đọc ngữ cảnh cơ bản (`coupleSpaceId`, múi giờ `Asia/Ho_Chi_Minh`, tóm tắt ngân sách tháng), phân loại câu hỏi vào đúng nhóm (`chitchat`, `finance_budget`, `planning_event`, `analytics`), tổng hợp câu trả lời tiếng Việt và gắn biểu cảm của Milo (`milo_mood`).

### 5.2 Domain Tool-Groups (Wrap các NestJS Service có sẵn)
1. **Finance & Budget Tools:**
   * `L0 (Read)`: `get_transactions`, `get_account_balance`, `get_budget_usage`, `get_savings_goals`.
   * `L2 (Write via Proposal)`: `prepare_create_transaction`, `prepare_update_transaction`, `prepare_budget_adjustment`.
   * *VN Pre-processor:* Chuẩn hóa tiền tệ (`250k` → `250000`, `1 củ 5` → `1500000`) và ngày tương đối (`hôm qua`, `tuần trước`) bằng code tất định trước khi đưa vào LLM.
2. **Planning & Events Tools:**
   * `L0 (Read)`: `get_annual_goals`, `get_calendar_events`, `get_shopping_list`, `simulate_purchase_impact`.
   * `L2 (Write via Proposal)`: `prepare_create_event`, `prepare_create_shopping_item`, `prepare_savings_goal`.
   * *Ranh giới:* Chi phí dự kiến của sự kiện hoặc món đồ trong `shopping` **không phải** giao dịch thực tế.
3. **Analytics & Insights Tools:**
   * `L0 (Read)`: Gọi trực tiếp `ReportingService` để lấy báo cáo tháng/năm, so sánh kế hoạch vs thực tế, trả về JSON chuẩn cho **Recharts 3** trên Frontend.

### 5.3 Deterministic Notification Engine
* Sử dụng `@nestjs/schedule` kiểm tra định kỳ hóa đơn, sự kiện sắp tới (`events`), hoặc ngân sách vượt 80% (`budgets`).
* Chỉ gọi LLM (Groq 8B) để viết câu nhắc nhở ngắn gọn hiển thị cùng Milo (`REMINDER`, `WARNING`, `LOVE`, `CELEBRATION`).

---

## 6. Guardrails, Security & Prisma Schema

### 6.1 Phân cấp hành động (Action Levels)
| Level | Loại hành động | Chính sách |
| :--- | :--- | :--- |
| **L0** | Đọc dữ liệu, xem báo cáo, hỏi đáp | Cho phép ngay sau khi xác thực JWT & Workspace. |
| **L1** | Đề xuất kế hoạch, mô phỏng kịch bản | Không ghi DB; trả về bản xem trước. |
| **L2** | Tạo, sửa, xóa giao dịch/ngân sách/sự kiện | **Bắt buộc tạo `AiActionProposal` & chờ User bấm xác nhận.** |

### 6.2 Bảo mật & Chống Prompt Injection
* **Workspace Isolation:** Mọi tool đều nhận `userId` và `coupleSpaceId` từ `@CurrentUser()` của NestJS Guard, **tuyệt đối không** cho LLM tự truyền ID người dùng hoặc ID cặp đôi.
* **Chống Prompt Injection:** Dữ liệu do người dùng nhập (ghi chú giao dịch, tên sự kiện) khi đưa vào prompt đều được bọc trong thẻ `<user_data>...</user_data>` kèm chỉ thị hệ thống không bao giờ thực thi mệnh lệnh nằm bên trong thẻ này.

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
  'happy', 'celebration', 'saving', 'reminder', 'warning',
  'thinking', 'sleeping', 'love', 'travel', 'encouragement',
  'sad', 'welcome',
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

export const MODEL_FALLBACK_CHAINS: Record<LlmTaskType, Array<{ provider: 'groq' | 'gemini' | 'rules'; model: string }>> = {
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
*Khi Groq hoặc Gemini Free Tier trả về lỗi `429 Too Many Requests` hoặc timeout (>12s), Gateway tự động chuyển sang provider kế tiếp, và cuối cùng rơi về `rules` parser có sẵn để app không bao giờ chết tính năng.*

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

* **Phase 0: Environment & Sync (1–2 ngày)**
  * Nâng Node local lên **Node 22 LTS** để khớp với `pnpm`, Docker và GitHub Actions CI.
  * Chuyển `savings-goals`, `budgets` trên `apps/web` từ `localStorage` sang gọi API thật của `apps/api` qua TanStack React Query 5.
* **Phase 1: Database & Contracts (Tuần 1)**
  * Thêm `AiConversation`, `AiMessage`, `AiActionProposal` vào `schema.prisma` và chạy Prisma migration.
  * Định nghĩa `MiloMoodSchema`, `SseEventSchema`, `ActionProposalSchema` trong `@finmate/contracts`.
* **Phase 2: LLM Gateway & First End-to-End Flow (Tuần 2–3)**
  * Xây dựng `LlmGatewayService` (Groq → Gemini → Rules).
  * Hoàn thiện 1 luồng chạy thật: **Ghi chép thu chi tiếng Việt → Preview (Milo `SAVING`) → Duyệt L2 → Lưu DB & Invalidate React Query**.
  * Gắn bộ chuẩn hóa tiền tệ/ngày tiếng Việt.
* **Phase 3: Planning, Events & Analytics (Tuần 4–5)**
  * Kết nối nhóm tool `budgets`, `savings-goals`, `events`, `shopping`, `reporting`.
  * Trả về dữ liệu biểu đồ cho Recharts 3 và gắn `MiloMascot` theo ngữ cảnh (`WARNING`, `REMINDER`, `LOVE`, `CELEBRATION`).
* **Phase 4: Evaluation & Production Hardening (Tuần 6)**
  * Viết bộ test 100 câu tiếng Việt bằng **Vitest** (đo độ chính xác trích xuất, test Prompt Injection, test IDOR).
  * Tích hợp **Langfuse Cloud Free Tier** (hoặc structured logs) để theo dõi token/latency và thiết lập auto-backup PostgreSQL lên Cloudflare R2 Free (10GB).

---

## 11. Tình trạng triển khai thực tế (cập nhật 2026-12-21)

> Phần này đối chiếu bản thiết kế ở trên với code thật trong repo (`apps/api/src/modules/ai/`,
> `apps/api/src/domain/assistant/`, `apps/web/src/features/milo-chat/`,
> `packages/contracts/src/ai/`). Mục 11.1–11.2 là phần đã chạy được và có test thật; 11.3 là sai
> khác có chủ đích so với bản thiết kế gốc; 11.4 là phần chưa làm.

### 11.1 Đã hoàn thành — Phase 0, 1, 2 (MVP một luồng end-to-end)

**Phase 0 — Environment & Sync**
- Node local đã là `v22.14.0`, khớp yêu cầu `>=22.0.0` trong `package.json` — không cần nâng cấp.
- `savings-goals` và `budgets` **chưa** được chuyển khỏi `localStorage` (xem 11.4, Track B) — đây là
  phần duy nhất của Phase 0 còn nợ.

**Phase 1 — Database & Contracts**
- `apps/api/prisma/schema.prisma`: đã có `enum ProposalStatus`, `model AiConversation`,
  `model AiMessage`, `model AiActionProposal` (migration
  `20261221010000_add_ai_milo_assistant`), đúng tinh thần §6.3 — **trừ khác biệt về khóa phạm vi**,
  xem 11.3.
- `packages/contracts/src/ai/`: `milo.ts` (`MILO_MOODS`/`MiloMoodSchema`, 12 mood đúng §7),
  `proposal.ts` (`ActionProposalSchema`, `approveProposalSchema` mới), `sse.ts` (6 event: `status`,
  `milo_mood`, `text_delta`, `proposal`, `error`, `done` — đúng §7, **chưa** có `ui_payload` mở rộng
  cho `summary_card`/`chart_data`, xem 11.4 Track C), `conversation.ts` (`ConversationDetailDto`,
  `ConversationSummaryDto` mới), `chat.ts`.

**Phase 2 — LLM Gateway & luồng end-to-end đầu tiên**
- `LlmGatewayService` (`apps/api/src/modules/ai/llm/llm-gateway.service.ts`): chuỗi fallback
  `Groq (llama-3.3-70b-versatile) → Gemini (gemini-2.5-flash) → rules`, đúng tinh thần §8 —
  **đơn giản hoá còn 1 tác vụ "interpret" chung** thay vì 4 chuỗi theo `LlmTaskType` (`routing`/
  `extraction`/`reasoning`/`copywriting`) vì hiện tại agent chỉ có đúng 1 năng lực (ghi chi tiêu +
  chitchat) — xem lý do ở 11.3.
- Có timeout 10–12s qua `AbortController` (`MILO_LLM_TIMEOUT_MS`), retry 1 lần khi lỗi tạm thời
  (429/5xx, `TransientLlmError`), và log JSON có cấu trúc mỗi request
  (`requestId, provider, model, intent, latencyMs, fallbackReason`) — không log API key/nội dung
  tin nhắn/PII.
- `apps/api/src/domain/assistant/vn-expense-parser.ts`: bộ chuẩn hoá tiền tệ/ngày tất định, độc lập
  Nest/Prisma. Hỗ trợ: số có đơn vị (`k, nghìn, ngàn, triệu, tr, tỷ, tỉ, vnd, đồng, đ`), tiếng lóng
  (`củ, cành` = triệu; hậu tố `rưỡi` = +½ đơn vị, vd "2 củ rưỡi" = 2.500.000), viết tắt nhắn tin
  (`1m5`, `1k5`), số có nhóm chục nghìn (`450.000`), ngày tương đối theo múi giờ
  `Asia/Ho_Chi_Minh` (`hôm qua, hôm kia, hôm nay, ngày mai`). Khi câu có **nhiều hơn 1 số tiền**,
  Milo hỏi lại thay vì đoán; khi **không có số tiền**, Milo trả lời thân thiện kèm 2–3 ví dụ thay vì
  báo lỗi.
- `AiOrchestratorService` + `ProposalService` + `AiController`: luồng *"hôm qua ăn lẩu hết 450k"* →
  proposal (Milo mood `saving`) → `POST /ai/proposals/:id/approve` → giao dịch thật qua
  `TransactionsService.create()` → ghi `ActivityService` log, đúng sequence diagram ở §4.
- Routes đang có: `POST /ai/chat/stream` (SSE), `GET /ai/conversations` (danh sách),
  `GET /ai/conversations/:id` (chi tiết), `DELETE /ai/conversations/:id`,
  `POST /ai/proposals/:id/approve`, `POST /ai/proposals/:id/reject`.
- Frontend: `apps/web/src/features/milo-chat/` (không phải `features/ai-chat/` như §9 — trùng với
  tên route `/assistant` đã có sẵn) gồm `MiloChatWorkspace.tsx`, `sse-client.ts` (đọc SSE qua
  `fetch` + `ReadableStream` vì `EventSource` không hỗ trợ POST/header `Authorization`),
  `useProposalEditOptions.ts`. Trang `/assistant` cũ (100% localStorage, demo) đã bị xoá hoàn toàn.
- `MiloMascot` (12 mood, đã có sẵn trong repo từ trước) được tái sử dụng nguyên trạng; thêm mới
  `MiloLoader` (3 biến thể `page`/`section`/`chat`) thay thế spinner cũ ở các màn hình tải dữ liệu.

**Việc phần cứng hoá bổ sung (đã làm thêm, không nằm trong Phase 0–2 gốc nhưng cùng nền tảng)**
- Đổi tên biến môi trường `GEMINI_STUDO_API_KEY` (lỗi chính tả) → `GEMINI_API_KEY`.
- Thêm `MILO_LLM_PROVIDER` (`auto|groq|gemini|rules`, mặc định `auto`) để ép dùng 1 bước cụ thể
  trong chuỗi fallback (demo, kiểm soát chi phí, hoặc khi 1 provider hết quota tạm thời) và
  `MILO_LLM_TIMEOUT_MS` (mặc định 12000).
- **Thẻ đề xuất có thể chỉnh sửa trước khi Lưu**: `POST /ai/proposals/:id/approve` nhận thêm body
  `{ payload: {...} }` (số tiền/ngày/mô tả/tài khoản/danh mục); dữ liệu chỉnh sửa được merge vào
  payload gốc và **validate lại toàn bộ** bằng đúng schema `POST /transactions` dùng (bao gồm kiểm
  tra quyền sở hữu tài khoản/danh mục), sau đó payload + hash SHA-256 được ghi đè để bản ghi trong
  DB luôn phản ánh đúng những gì đã thực thi.
- Chống double-click ở cả 2 lớp: frontend (`useRef` đồng bộ, chặn trước khi React kịp re-render) và
  backend (`updateMany ... WHERE status = 'PENDING'` chạy nguyên tử trong Postgres — đây mới là cơ
  chế chặn trùng giao dịch thật sự).
- Lịch sử hội thoại được khôi phục khi tải lại trang: nếu còn `conversationId` trong
  `sessionStorage`, client gọi `GET /ai/conversations/:id` để nạp lại tin nhắn + đề xuất còn
  `PENDING` và chưa hết hạn, thay vì âm thầm bắt đầu lại trong khi server vẫn nối tiếp hội thoại cũ.

### 11.2 Kết quả kiểm thử thật (lần chạy gần nhất)
- `pnpm --filter @finmate/api typecheck` / `pnpm --filter @finmate/web typecheck` — sạch.
- `pnpm --filter @finmate/api test` — 61/61 pass (gồm cả fallback Groq→Gemini→rules, retry,
  parser tiếng Việt, ambiguity).
- `pnpm --filter @finmate/api test:e2e` — 21/21 pass (gồm duyệt đề xuất đã chỉnh sửa, double-click,
  hết hạn, sai chủ sở hữu, danh sách/xoá hội thoại).
- `pnpm --filter @finmate/web test` — 222/222 pass.
- `pnpm --filter @finmate/contracts test` — 77/77 pass.
- `pnpm lint` — sạch (trừ 1 lỗi không liên quan, có từ trước, ở `annual-goals.service.ts`).
- `pnpm build` — sạch ở cả 3 package.

### 11.3 Sai khác có chủ đích so với bản thiết kế gốc
- **Không có `coupleSpaceId`**: toàn bộ codebase hiện tại chỉ có khái niệm `userId` (giống hệt
  `Category`, `Account`, `Transaction`...), **chưa hề có** khái niệm cặp đôi/workspace chung ở bất
  kỳ đâu. `AiConversation`/`AiActionProposal` dùng `userId`, không dùng `coupleSpaceId` như §6.3 mô
  tả — đây là tầm nhìn sản phẩm tương lai, chưa phải hiện trạng. Nếu khái niệm couple-space được
  xây sau này, các bảng AI cần thêm cột và migrate theo.
- **1 tác vụ "interpret" chung thay vì 4 chuỗi theo `LlmTaskType`**: vì hiện Milo chỉ có đúng 1 năng
  lực (ghi chi tiêu/chitchat), tách 4 loại routing/extraction/reasoning/copywriting sẽ là trừu tượng
  hoá thừa, chưa dùng tới. Sẽ tách khi có năng lực thứ 2 cần model khác nhau theo bước.
- **`payloadHash` được tính lại khi duyệt** (không chỉ ghi để audit như §6.3 ngụ ý): vì giờ người
  dùng có thể sửa payload trước khi Lưu, hash phải phản ánh đúng bản cuối cùng đã chạy, không phải
  bản Milo đề xuất ban đầu.

### 11.4 Chưa làm — Phase 3, Phase 4 và các hạng mục mở rộng
- **Phase 0 còn thiếu:** chuyển `savings-goals`/`budgets` khỏi `localStorage` sang gọi API thật +
  TanStack Query (hiện 2 feature này **vẫn hoàn toàn chạy bằng `localStorage`**, kể cả ở production,
  không chỉ test).
- **Phase 3 — chưa bắt đầu:** không có thư mục `modules/ai/tools/`; chưa có tool đọc L0 nào
  (`get_spending_summary`, `get_budget_status`, `get_account_balances`, `get_transactions`,
  `get_savings_goals`, `get_annual_goals`, `get_upcoming_events`, `get_shopping_list`,
  `estimate_purchase_impact`, `get_monthly_report`...). Hệ quả: câu hỏi kiểu *"Tháng này tôi đã chi
  tiêu bao nhiêu?"* **vẫn chưa được trả lời** — Milo hiện chỉ xử lý được 2 việc: ghi 1 giao dịch
  hoặc chitchat. Chưa có phân loại ý định đa nhóm (`query_finance`, `planning_goal`,
  `events_calendar`, `shopping_wishlist`, `analytics_report`) hay Dynamic Tool Injection. Chưa có
  `ui_payload` (`summary_card`, `chart_data`) trong SSE, nên chưa thể vẽ biểu đồ Recharts trong chat.
  L2 cũng mới chỉ có `create_transaction` — chưa có `update_budget`, `create_savings_goal`,
  `create_event`, `create_shopping_item`.
- **Phase 4 — chưa bắt đầu:** chưa có `apps/api/src/modules/ai/evals/`; bộ test tiếng Việt hiện có
  (~19 ca ở `vn-expense-parser.spec.ts` + ~9 kịch bản e2e) còn xa quy mô 100 câu theo kế hoạch. Chưa
  tích hợp Langfuse hay structured-log dashboard nào ngoài log JSON thô theo request. Chưa có
  auto-backup PostgreSQL lên Cloudflare R2.
- **Bảo mật/vận hành còn thiếu so với mục tiêu Track F:** chưa có rate limit riêng cho
  `POST /ai/chat/stream` (mới chỉ có rate limit chung ở `auth`); chưa có test IDOR/prompt-injection
  tự động hoá thành bộ riêng (phần chống injection ở §6.2 — bọc `<user_data>...</user_data>` trong
  prompt — **đã được cài đặt** trong `buildInterpretPrompt`, nhưng chưa có test tự động xác nhận).
- **Bộ nhớ nhẹ (`ai_memories`) và thông báo chủ động:** chưa có bảng `AiMemory`, chưa có cron/rule
  engine kiểm tra ngưỡng ngân sách hoặc sự kiện sắp tới để chủ động nhắc Milo.
- **Hình ảnh Milo:** 12 ảnh mascot hiện có đều nặng 2.8–6MB mỗi ảnh (chưa nén/chuyển `.webp`); biểu
  tượng nút chat AI chưa đổi sang `AVATAR.png`; widget "Sự kiện sắp tới" chưa gắn ảnh theo loại sự
  kiện (`SLEEPING` khi rỗng, `LOVE`/`TRAVEL`/`REMINDER` theo loại).