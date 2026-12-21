# FinMate Backend — Implementation Guide

> **Status:** Increment 1–4 backend vertical slice implemented and verified on
> PostgreSQL 19 (2026-12-21). **Scope shipped:** authentication & profile,
> categories, accounts, the ledger (transactions + refunds), events (cost lines,
> schedule, checklist) and the shopping planner (including purchase → ledger
> sync and revert).
>
> **Read first:** [API_SPECIFICATION.md](./API_SPECIFICATION.md) (contracts),
> [DATABASE_DESIGN.md](./DATABASE_DESIGN.md) (tables/constraints) and
> [SYSTEM_ARCHITECTURE.md](./SYSTEM_ARCHITECTURE.md) (runtime topology). This
> document explains **what is actually built, how it is wired, and how to run
> and integrate it**.

---

## 1. Stack and layout

| Concern        | Choice                                                                 |
| -------------- | ---------------------------------------------------------------------- |
| Runtime        | Node.js 22+ (works on 20.20 locally), pnpm workspace                    |
| Framework      | NestJS 11 (Express adapter)                                             |
| Database       | PostgreSQL 19 + Prisma 6 (`apps/api/prisma/schema.prisma`)              |
| Validation     | Zod 4 schemas shared through `@finmate/contracts`                       |
| Passwords      | Argon2id via `@node-rs/argon2` (m=19456, t=2, p=1)                      |
| Access tokens  | HS256 JWT, hand-signed in `TokenService` (no external JWT library)      |
| Refresh tokens | Opaque 32-byte token, SHA-256 hashed at rest, rotated per refresh       |
| Tests          | Vitest (unit `src`, e2e `test` with Supertest)                          |

```
apps/api/
├── prisma/
│   ├── schema.prisma                 # Implemented subset of DATABASE_DESIGN
│   └── migrations/
│       ├── 20261218000000_enable_pg_trgm/
│       └── 20261220000000_auth_categories_ledger_events_shopping/
├── src/
│   ├── main.ts                       # helmet, cookies, CORS, prefix, listen
│   ├── app.module.ts                 # Config validation, global guard + filter
│   ├── config/env.ts                 # Zod env schema (fail-fast, no secret echo)
│   ├── common/                       # ApiError, filter, zod parsing, money, dates,
│   │                                 # activity log, account balance service
│   ├── infrastructure/prisma/        # PrismaService (connect/disconnect hooks)
│   ├── infrastructure/storage/       # Upload directory stub (attachments deferred)
│   └── modules/
│       ├── auth/                     # /auth/* and /users/me
│       ├── categories/               # /categories
│       ├── accounts/                 # /accounts (+ /activity)
│       ├── transactions/             # /transactions (+ /refunds, dryRun)
│       ├── events/                   # /events, /event-expenses, /event-schedule,
│       │                             # /event-checklist
│       ├── shopping/                 # /shopping-items (+ mark-purchased / revert)
│       └── health/                   # /health
└── test/api.e2e-spec.ts              # End-to-end vertical slice coverage
```

Shared request/response contracts live in `packages/contracts/src`
(`auth`, `categories`, `accounts`, `transactions`, `events`, `shopping`,
`common`); the web app imports the same package, so request schemas, DTO types
and error codes are single-sourced.

---

## 2. Quick start (local)

### 2.1 Prerequisites

- Node.js ≥ 20 (the repo declares `>=22`, pnpm warns on 20 but works).
- PostgreSQL 14+ reachable via `DATABASE_URL`.
- `corepack`/`pnpm 10` at the repo root.

### 2.2 Environment

Copy `.env.example` to `.env` in the repo root and fill the required values.
The API reads the **root** `.env` (via `envFilePath: ['.env', '../../.env']` when
started from `apps/api`, so both root and app-local files work).

Required (startup fails fast if missing/invalid):

| Variable           | Rule                                                                 |
| ------------------ | -------------------------------------------------------------------- |
| `DATABASE_URL`     | `postgresql://` or `postgres://` URL                                  |
| `JWT_ACCESS_SECRET` | ≥ 32 characters (random; e.g. `openssl rand -base64 48`)            |
| `WEB_ORIGIN`       | Valid `http(s)` URL; the browser origin allowed by CORS (no trailing path) |

Optional (defaults in `env.ts`):

| Variable                      | Default                 | Notes                                                     |
| ----------------------------- | ----------------------- | --------------------------------------------------------- |
| `NODE_ENV`                    | `development`           | `development \| test \| production`                       |
| `PORT`                        | `3000`                  | API listen port                                           |
| `LOG_LEVEL`                   | `info`                  | Nest logger level                                         |
| `ACCESS_TOKEN_TTL`            | `15m`                   | Duration `^\d+[smhd]$`                                    |
| `REFRESH_TOKEN_TTL_DAYS`      | `30`                    | 1–365                                                     |
| `REFRESH_COOKIE_NAME`         | `finmate_rt`            | Cookie name                                               |
| `COOKIE_SECURE`               | `false`                 | `true` in production (HTTPS)                              |
| `UPLOAD_DIR`                  | `./uploads`             | Reserved for attachments (no upload endpoints yet)        |
| `MAX_UPLOAD_BYTES`            | `5242880`               | Reserved for attachments                                  |
| `SEED_DEMO_DATA`              | `false`                 | Reserved; register already seeds categories deterministically |
| `AGENT_PROVIDER`              | `rules`                 | `rules \| openai \| gemini \| ollama` (assistant deferred) |
| `AGENT_FALLBACK_PROVIDER`     | `rules`                 | `rules \| none`                                           |
| `AGENT_TIMEOUT_MS`            | `15000`                 | Assistant call budget                                     |
| `AGENT_MAX_DRAFTS_PER_CAPTURE`| `20`                    | Assistant capture cap                                     |
| `AGENT_DRAFT_TTL_HOURS`       | `24`                    | Assistant draft TTL                                       |
| `TRANSCRIPTION_PROVIDER`      | `none`                  | `none \| openai \| gemini \| local`                       |

> **AI keys:** `GROQ_CLOUD_API_KEY` and `GEMINI_API_KEY` are optional and read by the
> Milo AI agent's `LlmGatewayService` (`apps/api/src/modules/ai/llm/`) — Groq, then Gemini, then the
> deterministic `rules` parser if neither key is set or both providers fail. The
> `AGENT_*`/`TRANSCRIPTION_PROVIDER` settings above are for the separate, still-deferred
> capture/draft assistant module (see §10), not Milo. Do not expose any of these as `VITE_*`
> variables or ship them to the browser.

### 2.3 Database

```powershell
# From repo root, with .env loaded into the environment (Prisma CLI reads process env)
pnpm db:generate          # prisma generate
pnpm db:migrate:deploy    # applies prisma/migrations/*
pnpm dev:api              # nest start --watch → http://localhost:3000/api/v1
```

If the database/role does not exist yet, create it once with a privileged role:

```sql
CREATE ROLE finmate LOGIN PASSWORD '<POSTGRES_PASSWORD>';
CREATE DATABASE finmate OWNER finmate;
```

The migrations must be run as an owner/superuser enough to create the
`pg_trgm` extension (first migration) and all tables (second migration).

### 2.4 Health check

`GET /api/v1/health` is public and returns the Nest health payload; it responds
`503` when the database check fails, `200` otherwise.

---

## 3. Runtime wiring

`main.ts`:

1. `helmet()` security headers.
2. `cookieParser()` so refresh/logout can read or set `finmate_rt`.
3. `enableCors({ origin: WEB_ORIGIN, credentials: true })` — the web client must
   send `credentials: 'include'` for the refresh cookie.
4. Global prefix `api/v1`.
5. `enableShutdownHooks()` (Prisma disconnects on shutdown).

`app.module.ts` installs two global providers:

- `APP_GUARD = AuthGuard` — every route requires `Authorization: Bearer <jwt>`
  unless marked `@Public()` (register, login, refresh, health).
- `APP_FILTER = ApiExceptionFilter` — converts every error into the documented
  envelope (see §5).

Request flow for a protected route:
`Authorization` header → `AuthGuard` verifies HS256 signature + `exp` →
attaches `{ userId, email, familyId }` to `request.user` → controller parses
body/query/params with `parseInput`/`parseUuid` → service enforces ownership
(`where: { id, userId }`) → non-owned or missing rows produce `404 NOT_FOUND`.

`AuthGuard` rejects malformed/missing tokens with `401 UNAUTHENTICATED`, expired
tokens with `401 TOKEN_EXPIRED`.

---

## 4. Authentication and sessions

Implemented in `modules/auth` (`auth.service.ts`, `token.service.ts`,
`rate-limit.service.ts`).

- **Access token:** JWT `{ sub, email, fam, iat, exp }`, HS256, TTL from
  `ACCESS_TOKEN_TTL`. Returned in the response body (`accessToken`,
  `expiresIn` seconds) and sent by clients in the `Authorization` header. It is
  never stored in a cookie.
- **Refresh token:** 32 random bytes base64url; only its SHA-256 hash is stored
  in `refresh_tokens`. Delivered as cookie:
  `finmate_rt=<token>; HttpOnly; SameSite=Lax; Path=/api/v1/auth; Max-Age=<ttl>`
  (+ `Secure` when `COOKIE_SECURE=true`). Because the cookie path is
  `/api/v1/auth`, it is only sent to auth endpoints.
- **Rotation & reuse detection:** `POST /auth/refresh` revokes the presented
  token and issues a replacement in the same `familyId` (`replacedByTokenId`
  links them). If a revoked token is presented again (or the conditional update
  loses the race), the **entire token family is revoked** and the cookie cleared
  with `401 REFRESH_TOKEN_INVALID`. Expired families behave the same.
- **Registration:** one transaction creates the user, the 15 default categories
  (4 INCOME: Salary, Bonus, Freelance, Other Income; 11 EXPENSE: Food,
  Transportation, Shopping, Entertainment, Travel, Gifts, Family, Personal,
  Utilities, Healthcare, Other — `isSystem=true`, fixed `sortOrder`) and the
  first refresh-token family. Duplicate email → `409 EMAIL_TAKEN`.
- **Passwords:** Argon2id hash; unknown emails on login run a dummy Argon2id
  verify to equalize timing. Wrong email and wrong password both return
  `401 INVALID_CREDENTIALS` with the same message.
- **Change password:** verifies current password (`401 INVALID_CREDENTIALS` if
  wrong), rejects identical new password (`422 VALIDATION_ERROR`), then revokes
  every refresh-token family **except the current session's family**.
- **Logout:** revokes the current `familyId` and clears the cookie (idempotent).
  **Logout-all:** revokes every active family for the user.
- **Rate limits** (in-memory `RateLimitService`, per process):
  - 5 registrations per IP per hour.
  - 10 failed logins per email per 15 minutes.
  - Exceeding returns `429 RATE_LIMITED` with `Retry-After: 60`.
- **Profile:** `GET /auth/me`, `PATCH /users/me` (`displayName`, `timezone`
  IANA, `locale` ∈ `vi|en`). Users are soft-deletable via `deleted_at`; auth
  queries filter it.

---

## 5. Error envelope and status codes

Every error leaves the API in this shape (from `ApiExceptionFilter`):

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed.",
    "details": {
      "issues": [{ "path": "email", "message": "Invalid email address", "code": "invalid_format" }]
    },
    "requestId": "req_<uuid> | <echoed x-request-id>"
  }
}
```

- Validation problems are **422 `VALIDATION_ERROR`**, never 400 — Zod issues are
  placed in `details.issues[]` with `path`, `message`, `code`.
- Domain conflicts/guards use **409** with a specific code; lookup/ownership
  failures use **404 `NOT_FOUND`** (including another user's resource id);
  auth failures use **401**; rate limits **429**; unexpected errors **500
  `INTERNAL_ERROR`** (stack logged server-side, never returned).
- Codes are defined in `API_ERROR_CODES` (`packages/contracts/src/common.ts`).
  Codes actively thrown by the current slice:

| Code                                                                                              | Typical status | Raised when |
| ------------------------------------------------------------------------------------------------- | -------------- | ----------- |
| `UNAUTHENTICATED`, `TOKEN_EXPIRED`, `INVALID_CREDENTIALS`, `REFRESH_TOKEN_INVALID`               | 401 | Auth failures |
| `NOT_FOUND`                                                                                       | 404 | Missing or cross-user resource |
| `EMAIL_TAKEN`, `CATEGORY_NAME_TAKEN`                                                              | 409 | Unique name conflicts |
| `VALIDATION_ERROR`, `CATEGORY_KIND_MISMATCH`, `REFUND_ORIGINAL_INVALID`, `REFUND_EXCEEDS_ORIGINAL`| 422 | Body/rule validation, refund rules |
| `ACCOUNT_HAS_ACTIVITY`, `ACCOUNT_IN_USE`                                       | 409 | Account delete guard (`ACCOUNT_ARCHIVED` is 422 when posting to an archived account) |
| `CATEGORY_IN_USE`, `CATEGORY_NAME_TAKEN`                                        | 409 | Category rename/delete guards |
| `CATEGORY_SYSTEM_PROTECTED`                                                     | 422 | System category archive/delete attempts |
| `EXPENSE_HAS_REFUNDS`, `TRANSACTION_LINKED`, `TRANSACTION_LINKED_TO_SHOPPING_ITEM`               | 409 | Delete/edit guards for refunded or linked transactions |
| `EVENT_EXPENSE_LINKED`, `TRANSACTION_ALREADY_LINKED`, `EVENT_TIME_INVALID`                        | 409 / 422 | Event cost-line link/edit guards (time ordering → 422) |
| `SHOPPING_ITEM_ALREADY_PURCHASED`, `SHOPPING_ITEM_NOT_PLANNED`, `SHOPPING_ITEM_NOT_PURCHASED`, `SHOPPING_ITEM_HAS_REFUNDS` | 409 | Shopping lifecycle guards |
| `RATE_LIMITED`                                                                                    | 429 | Auth rate limits |

Prisma `P2025` maps to `404 NOT_FOUND`; `P2002` maps to `409 CONFLICT`.

---

## 6. Implemented modules and endpoints

All routes are prefixed `/api/v1`. Every non-public route requires
`Authorization: Bearer <accessToken>` and is scoped to that token's `userId`.
Request bodies/queries are parsed against the shared Zod schemas; response DTOs
and money/date string formats follow `docs/API_SPECIFICATION.md` (money is a
decimal string in VND, dates are `YYYY-MM-DD`, timestamps are ISO-8601 with
offset/`Z`).

### 6.1 Auth & profile (`modules/auth`)

| Method | Path                     | Auth   | Notes |
| ------ | ------------------------ | ------ | ----- |
| POST   | `/auth/register`         | public | `201 { user, accessToken, expiresIn }` + refresh cookie; seeds 15 categories |
| POST   | `/auth/login`            | public | `200` same shape; new refresh family |
| POST   | `/auth/refresh`          | public (cookie) | `200 { accessToken, expiresIn }` + rotated cookie |
| POST   | `/auth/logout`           | bearer | `204`; revokes current family; clears cookie |
| POST   | `/auth/logout-all`       | bearer | `204`; revokes all families; clears cookie |
| GET    | `/auth/me`               | bearer | `200 { user }` — app bootstrap call |
| POST   | `/auth/change-password`  | bearer | `204`; revokes other families |
| PATCH  | `/users/me`              | bearer | `200 { user }`; partial profile update |

### 6.2 Categories (`modules/categories`)

| Method | Path             | Notes |
| ------ | ---------------- | ----- |
| GET    | `/categories`    | Query `kind?`, `includeArchived?`; returns `{ data: CategoryDto[] }` |
| POST   | `/categories`    | `201`; `{ kind, name, icon?, color? }`; duplicate name per kind → `409 CATEGORY_NAME_TAKEN` |
| PATCH  | `/categories/:id`| `200`; system categories can be renamed/recolored but not archived (`422 CATEGORY_SYSTEM_PROTECTED`); name collisions per kind → `409 CATEGORY_NAME_TAKEN` |
| DELETE | `/categories/:id`| `204`; system categories → `422 CATEGORY_SYSTEM_PROTECTED`; referenced by transactions/event lines → `409 CATEGORY_IN_USE` |

### 6.3 Accounts (`modules/accounts`)

| Method | Path                    | Notes |
| ------ | ----------------------- | ----- |
| GET    | `/accounts`             | Query `type?`, `includeArchived?`; returns `{ data, summary: { totalBalance, liquidBalance } }`; balance = opening + INCOME + REFUND − EXPENSE |
| POST   | `/accounts`             | `201`; `{ name, type, openingBalance, color?, icon?, notes? }` |
| GET    | `/accounts/:id`         | `200`; adds `composition` (`openingBalance, income, refunds, expenses, transfersIn, transfersOut, currentBalance`) and `activityCount` |
| PATCH  | `/accounts/:id`         | `200`; rename/color/icon/notes/openingBalance/isArchived (archive sets/clears `archivedAt`) |
| DELETE | `/accounts/:id`         | `204`; hard delete only when no transactions reference it, else `409 ACCOUNT_HAS_ACTIVITY` (archive instead) |
| GET    | `/accounts/:id/activity`| Query `from?`, `to?`, `page`, `pageSize`; paginated ledger rows with `runningBalance`, direction IN/OUT |

`AccountBalanceService` computes movements directly from the transactions table
(transfers module not yet present, so transfer columns stay 0).

### 6.4 Transactions & refunds (`modules/transactions`)

| Method | Path                        | Notes |
| ------ | --------------------------- | ----- |
| GET    | `/transactions`             | Filters: `from`, `to`, `type`, `categoryId`, `accountId`, `minAmount`, `maxAmount`, `search` (≥2 chars), `linkedEventId`; `sort` ∈ `date_desc` (default), `date_asc`, `amount_desc`, `amount_asc`; `page`, `pageSize` |
| POST   | `/transactions`             | `201 TransactionDetailDto`; `?dryRun=true` returns `200` preview with warnings and writes nothing. Enforces active account (`422 ACCOUNT_ARCHIVED`), active category of matching kind (`422 CATEGORY_KIND_MISMATCH`), and `transactionDate` no more than one year in the future (`422 VALIDATION_ERROR`) |
| GET    | `/transactions/:id`         | `200`; includes links (`originalTransactionId`, `recurringRuleId`, `eventId`, `shoppingItemId`), refunds, `remainingRefundable` |
| PATCH  | `/transactions/:id`         | `200`; strict body: `amount?`, `categoryId?`, `transactionDate?`, `description?`, `notes?`. `type`/`accountId` are immutable → `422`. Cannot edit amounts below already-refunded amount (`EXPENSE_HAS_REFUNDS`); category locked while refunds exist |
| DELETE | `/transactions/:id`         | `204` soft delete; blocked if refunds exist (`EXPENSE_HAS_REFUNDS`), linked to an event cost line (`TRANSACTION_LINKED`) or created by a shopping purchase (`TRANSACTION_LINKED_TO_SHOPPING_ITEM`) |
| POST   | `/transactions/:id/refunds` | `201 { refund, original }`; only EXPENSE originals (`422 REFUND_ORIGINAL_INVALID`), cumulative refunds ≤ original amount (`422 REFUND_EXCEEDS_ORIGINAL`) |

Refunds are stored as `type=REFUND` transactions with `originalTransactionId`
and the original's category. Updating a purchased shopping item's `actualPrice`
also syncs the linked expense amount (guarded by refund total).

### 6.5 Events (`modules/events`)

| Method | Path                              | Notes |
| ------ | --------------------------------- | ----- |
| GET    | `/events`                         | Filters `from?`, `to?` (ISO timestamps), `category?`, `status?`, `q?`; returns `{ data: EventSummaryDto[] }` with `estimatedCost`, `actualCost`, `checklist {done,total}`, `shoppingCount` |
| POST   | `/events`                         | `201 EventDetailDto`; supports nested `costLines[]` **or** `estimatedBudget` (not both → 422). `startAt < endAt` enforced (`EVENT_TIME_INVALID`) |
| GET    | `/events/:id`                     | `200 EventDetailDto` including `costLines`, `totals`, `scheduleItems`, `checklistItems`, `shoppingItems`, `attachments: []` |
| PATCH  | `/events/:id`                     | `200`; time ordering re-validated (`EVENT_TIME_INVALID`) |
| DELETE | `/events/:id`                     | `204` soft delete; detaches linked shopping items (`eventId = null`) so they stay in the planner; cost lines of soft-deleted events are no longer considered linked (`TRANSACTION_LINKED` checks the event is active) |
| POST   | `/events/:id/expenses`            | `201 EventCostLineDto`; optional `categoryId` must be an active EXPENSE category |
| PATCH  | `/event-expenses/:id`             | `200`; title/categoryId/plannedAmount/notes/sortOrder |
| DELETE | `/event-expenses/:id`             | `204`; blocked while linked to a transaction (`EVENT_EXPENSE_LINKED`) |
| POST   | `/event-expenses/:id/link-transaction` | `200`; `{ transactionId }` must be the caller's active EXPENSE and not already linked (`422` if wrong type, `409 TRANSACTION_ALREADY_LINKED`) |
| DELETE | `/event-expenses/:id/link`        | `200`; unlinks the transaction (transaction itself remains) |
| POST   | `/event-expenses/:id/create-transaction` | `201 { expenseLine, transaction }`; creates an EXPENSE and links it atomically |
| POST   | `/events/:id/schedule`            | `201 EventScheduleItemDto`; `startAt`, optional `endAt` (ordering validated) |
| PATCH  | `/event-schedule/:id`             | `200` |
| DELETE | `/event-schedule/:id`             | `204` |
| POST   | `/events/:id/checklist`           | `201 EventChecklistItemDto`; optional `dueDate` |
| PATCH  | `/event-checklist/:id`            | `200`; title/isDone/dueDate/sortOrder |
| DELETE | `/event-checklist/:id`            | `204` |

Cost-line actuals are **derived** from the linked transaction: `actualAmount` =
transaction amount (net of refunds where applicable) and `variance` =
planned − actual. A cost line with no linked transaction reports `actualAmount`
`"0.00"` and its `transaction: null`.

### 6.6 Shopping planner (`modules/shopping`)

| Method | Path                                | Notes |
| ------ | ----------------------------------- | ----- |
| GET    | `/shopping-items`                   | Filters `status`, `priority`, `eventId`, `savingsGoalId`, `from`, `to`, `search`, `sort` ∈ `planned_asc` (default), `priority_desc`, `price_desc`; paginated; `summary { plannedEstimatedTotal, overdueCount, purchasedActualThisMonth }` computed in the user's timezone |
| POST   | `/shopping-items`                   | `201`; `eventId` must be the caller's active event; non-null `savingsGoalId` is rejected until the savings module exists |
| GET    | `/shopping-items/:id`               | `200` |
| PATCH  | `/shopping-items/:id`               | `200`; can change price/url/date/priority/event/notes, or `status` only between `PLANNED`/`CANCELLED`. Editing `actualPrice` on a purchased item syncs the linked expense (blocked if below refunded total → `409 EXPENSE_HAS_REFUNDS`) |
| DELETE | `/shopping-items/:id`               | `204` soft delete; purchased items cannot be deleted (`409 SHOPPING_ITEM_ALREADY_PURCHASED` — revert first) |
| POST   | `/shopping-items/:id/mark-purchased`| `200 { item, transaction }`; body `{ actualPrice, accountId, categoryId, purchaseDate }` |
| POST   | `/shopping-items/:id/revert-purchase` | `200 { item }`; reverses a purchase |

**Mark purchased** is one transaction with a row lock (`SELECT … FOR UPDATE` on
the item): validates the item is `PLANNED` (`409 SHOPPING_ITEM_ALREADY_PURCHASED`
if already purchased, `409 SHOPPING_ITEM_NOT_PLANNED` if cancelled), validates
the active account and active EXPENSE category, creates exactly one `EXPENSE`
transaction (`description = item.name`, `transactionDate = purchaseDate`), sets
the item to `PURCHASED` with `actualPrice`, `purchasedAt`, `transactionId`, and
— if the item is event-linked — creates one matching `event_expenses` line
(`title = item.name`, `plannedAmount` = estimated price or actual, linked to
the new transaction). The item's event thus shows the purchase in actual cost.

**Revert purchase** requires `status = PURCHASED` (`409
SHOPPING_ITEM_NOT_PURCHASED`), rejects when the linked expense has active
refunds (`409 SHOPPING_ITEM_HAS_REFUNDS`), then in one transaction deletes the
auto-created event cost line (if any), soft-deletes the linked expense and
resets the item to `PLANNED` (`actualPrice`, `purchasedAt`, `transactionId`
cleared).

### 6.7 Health (`modules/health`)

`GET /health` (public) — returns `{ status, info, error, details }`; `200` when
`status === 'ok'`, otherwise `503`.

### 6.8 Activity log

`ActivityService` writes to `activity_logs` (`userId`, `action`, `entityType`,
`entityId`, `summary`, `metadata`) inside the same transaction as mutations for
create/update/delete on accounts, transactions/refunds, events/cost lines and
shopping items. The **`GET /activity` read endpoint is not implemented yet**
(contract exists in API_SPECIFICATION §17).

---

## 7. Cross-cutting conventions

- **Ownership:** services always query with `{ id, userId }`; foreign resource
  ids look identical to missing ids (`404 NOT_FOUND`). No endpoint accepts a
  user/owner override.
- **Money:** stored as `Decimal(18,2)` in VND; helpers in `common/money.ts`
  convert to cents (`bigint`) for arithmetic and back to two-decimal strings for
  DTOs. Request schemas accept integer VND inputs via the contracts' money
  schemas.
- **Dates:** date-only fields use `common/date.ts` (`dateOnlyToUtc`,
  `formatDateOnly`, `todayInTimeZone`, `currentMonthBoundsInTimeZone`) and are
  computed in the user's IANA timezone. Event timestamps are stored as
  `timestamptz` and serialized ISO-8601.
- **Validation:** controllers call `parseInput(schema, value)` and `parseUuid`
  from `common/zod.ts`. Zod failures become `422 VALIDATION_ERROR`; malformed
  UUID params are validation errors too.
- **Pagination:** `page` (default 1) and `pageSize` (default from contracts,
  capped at `MAX_PAGE_SIZE`) with `meta { page, pageSize, total, totalPages }`.

---

## 8. Data model and migration

`apps/api/prisma/schema.prisma` implements the subset of
[DATABASE_DESIGN.md](./DATABASE_DESIGN.md) needed by this slice:

- `users`, `refresh_tokens`
- `categories`, `accounts`, `transactions` (+ self-relation for refunds)
- `events`, `event_expenses`, `event_schedule_items`, `event_checklists`
- `shopping_items` (includes nullable `event_id`, `transaction_id`,
  `savings_goal_id` — the last has no FK/relation yet)
- `activity_logs`

Notable constraints enforced in the migration
`20261220000000_auth_categories_ledger_events_shopping`:

- snake_case tables/columns, enums mapped to lowercase names, composite
  `(id, user_id)` uniques on core entities used by composite ownership FKs.
- partial unique indexes: one category name per `(user_id, kind)` for active
  rows, unique `transactions.event_id`-style links via `event_expenses
  (transaction_id)` / `shopping_items (transaction_id)` nulls-allowed uniques.
- money columns `DECIMAL(18,2)`, `VND` fixed `CHAR(3)`, timestamps
  `timestamptz(6)`, date-only columns `DATE`.
- `pg_trgm` extension (from the bootstrap migration) backs future search
  indexes.

Migration workflow: create/edit `schema.prisma`, generate SQL with
`pnpm --filter @finmate/api exec prisma migrate dev --name <name>` against a
dev database, commit the migration folder, and apply with
`pnpm db:migrate:deploy`.

---

## 9. Testing

| Command                                        | What it runs |
| ---------------------------------------------- | ------------ |
| `pnpm --filter @finmate/api test`              | Unit tests under `apps/api/src` (env validation, health, etc.) |
| `pnpm --filter @finmate/api test:e2e`          | Supertest e2e suite `test/api.e2e-spec.ts` against a real database |
| `pnpm --filter @finmate/api typecheck`         | `tsc --noEmit` |
| `pnpm --filter @finmate/api lint`              | ESLint over `src` and `test` |
| `pnpm --filter @finmate/contracts test`        | Contract schema unit tests |
| `pnpm test:e2e` (root)                         | Builds contracts, generates Prisma client, runs API e2e |

E2E prerequisites: PostgreSQL reachable at `DATABASE_URL` with migrations
applied, plus `JWT_ACCESS_SECRET` and `WEB_ORIGIN` set in the environment (the
spec loads the root `.env` or takes process env). The e2e Nest app applies the
global prefix and filter; it does not install `cookieParser`, so refresh reads
the raw `Cookie` header. Tests create unique users per run and cover: register
seeding, login/refresh rotation + reuse revocation, profile update, categories
protection/ownership, accounts balances, transactions + refunds + dry-run, event
cost lines/schedule/checklist, shopping mark-purchased/revert incl. event cost
line sync, and cross-user isolation (404). Current result: **12 e2e tests pass**,
**33 unit tests pass**.

---

## 10. Deferred modules (not yet implemented)

These are specified in `docs/API_SPECIFICATION.md` / `docs/DATABASE_DESIGN.md`
but have **no routes or tables yet**:

- Transfers (`/transfers`; account balances currently leave transfer totals at 0)
- Attachments (`/attachments`; DTOs return `attachments: []` placeholders)
- Budgets and daily budget
- Annual goals and savings goals / contributions (shopping `savingsGoalId`
  column exists but non-null values are rejected with a validation error)
- Recurring transactions
- Dashboard, reports/exports, forecast
- FinMate Assistant (captures, drafts, confirm, event drafts, transcription) —
  env variables exist, provider clients and Groq/Gemini wiring are not built
- Notifications (in-app, Web Push, email, Zalo) and `GET /activity`

Adding any of these should follow the same pattern: extend
`packages/contracts`, add Prisma models + migration, build a Nest module with
controller/service using `parseInput`, ownership scoping, `ApiError` helpers and
`ActivityService`, then add e2e coverage and contracts tests.

---

## 11. Web integration notes

The web app (`apps/web`) still runs its preview/localStorage adapters until
integration is completed. The intended client contract:

- **Base URL:** `/api/v1` through the Vite dev proxy (`/api` → `http://localhost:3000`
  or `VITE_API_PROXY_TARGET`); same-origin in production behind a reverse proxy.
- **Credentials:** fetch with `credentials: 'include'` so the `finmate_rt`
  cookie (path `/api/v1/auth`) is stored and sent for refresh/logout.
- **Access token:** keep in memory (optionally session/local storage for reload
  convenience); send `Authorization: Bearer <token>` on every API request.
- **Bootstrap:** on app load call `POST /auth/refresh` then `GET /auth/me`; on
  `401 TOKEN_EXPIRED`/`UNAUTHENTICATED` retry once after refresh and redirect to
  `/login` on failure.
- **Error handling:** read `error.code` / `error.message` / `error.details.issues`
  for field-level errors (422) and domain messages (409).
- **Onboarding:** the API `UserDto` deliberately has no `onboarded` flag; the
  web app tracks completion client-side (confirm profile via `PATCH /users/me`,
  optional first account via `POST /accounts`) until a server flag is added.

Detailed integration plan and status are tracked in the web feature code and
`docs/DEVELOPMENT_ROADMAP.md`.
