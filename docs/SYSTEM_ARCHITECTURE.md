# CoupleOS — System Architecture

> **Status:** Approved · **Version:** 1.0 · **Date:** 2026-12-18
> **Companion documents:** [PRD.md](./PRD.md) · [DATABASE_DESIGN.md](./DATABASE_DESIGN.md) · [API_SPECIFICATION.md](./API_SPECIFICATION.md) · [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) · [DEVELOPMENT_ROADMAP.md](./DEVELOPMENT_ROADMAP.md)

---

## 1. Architecture at a Glance

CoupleOS is a TypeScript monorepo delivering a React single-page application and a NestJS REST API over PostgreSQL, packaged with Docker Compose.

```mermaid
flowchart LR
    subgraph Client["Browser"]
        WEB["React SPA<br/>Vite · TanStack Query · shadcn/ui"]
    end
    subgraph Host["Docker host"]
        PROXY["Nginx (web container)<br/>static SPA + /api reverse proxy"]
        API["NestJS API<br/>REST /api/v1"]
        JOBS["In-process schedulers<br/>recurring · reminders · clean-up"]
        FS["Private uploads volume"]
        DB[("PostgreSQL 16<br/>NUMERIC money · UUID PKs")]
    end
    WEB -->|HTTPS| PROXY
    PROXY -->|/api/v1| API
    API --> DB
    API --> FS
    JOBS --> DB
    API -. in-process jobs .-> JOBS
```

### Architectural principles

1. **The server owns every financial calculation.** The browser formats decimal strings returned by the API; it never derives balances, totals, budget actuals or percentages for authoritative display.
2. **Ledger first, plans separate.** Actual money lives in `transactions` and `transfers`; budgets, goals, events and shopping are plans that reference actuals but never mutate them implicitly (the single intentional bridge is "Mark purchased", which atomically creates a real expense).
3. **One tenancy path.** Every query and write receives `spaceId` from the authenticated membership, never from a client-supplied field. Composite foreign keys guarantee same-space references at database level.
4. **Idempotent, atomic financial commands.** Multi-record operations run in a PostgreSQL transaction with explicit locks and are backed by unique constraints.
5. **Boring, proven infrastructure.** One database, one API service, one static web container, one private uploads volume. No queues, caches or microservices are needed for two users.
6. **Clean layering without ceremony.** Controllers handle HTTP, services own authorization and use cases, pure domain functions own formulas, Prisma owns persistence. No generic repository abstraction.

---

## 2. Technology Stack and Version Policy

Exact patch versions are pinned in `pnpm-lock.yaml` and Docker image digests at project setup; the table records the target major lines.

| Layer           | Technology                                              | Target                      | Responsibility                                        |
| --------------- | ------------------------------------------------------- | --------------------------- | ----------------------------------------------------- |
| Runtime         | Node.js LTS                                             | 22.x                        | API, build tooling                                    |
| Package manager | pnpm workspaces                                         | 9.x+                        | Monorepo, deterministic lockfile                      |
| Language        | TypeScript (strict)                                     | 5.x                         | End-to-end typing                                     |
| Frontend        | React                                                   | 19.x                        | SPA UI                                                |
| Build           | Vite                                                    | current stable (6+)         | Dev server, production build                          |
| Styling         | Tailwind CSS                                            | 4.x                         | Design tokens and utilities                           |
| UI kit          | shadcn/ui (Radix primitives)                            | current CLI                 | Accessible dialogs, menus, forms, sheets              |
| Icons           | lucide-react                                            | current stable              | Icon system                                           |
| Charts          | Recharts                                                | 3.x                         | Dashboard and report charts                           |
| Calendar        | FullCalendar (`@fullcalendar/react`)                    | 6.x                         | Day/week/month/year/list views                        |
| Forms           | React Hook Form + `@hookform/resolvers`                 | 7.x                         | Form state and Zod validation                         |
| Validation      | Zod (shared package)                                    | 4.x                         | Request/response contracts, env validation            |
| Server state    | TanStack Query                                          | 5.x                         | Caching, invalidation, mutations                      |
| Routing         | React Router                                            | 7.x (declarative/data mode) | Route tree, loaders optional                          |
| API             | NestJS                                                  | 11.x                        | Modules, DI, guards, REST                             |
| ORM             | Prisma                                                  | 6.x                         | Schema, migrations, interactive transactions          |
| Database        | PostgreSQL                                              | 16-alpine                   | Relational store, NUMERIC, partial indexes, `pg_trgm` |
| Auth            | `@nestjs/jwt`, `argon2`, `cookie-parser`                | current stable              | Access JWT, Argon2id hashing, refresh cookie          |
| Rate limiting   | `@nestjs/throttler`                                     | current stable              | Auth/invite protection                                |
| Config          | `@nestjs/config` + Zod env schema                       | current stable              | Validated environment                                 |
| Scheduling      | `@nestjs/schedule`                                      | current stable              | Recurring, reminders, clean-up                        |
| Exports         | `exceljs`, `pdfkit` + bundled Noto Sans fonts           | current stable              | XLSX / PDF report rendering                           |
| HTTP hardening  | `helmet`                                                | current stable              | Security headers                                      |
| Backend tests   | Vitest + Supertest (unit, integration/e2e API)          | current stable              | Financial rules, permissions, API behavior            |
| Frontend tests  | Vitest + Testing Library; Playwright for critical flows | current stable              | Component and end-to-end tests                        |
| Containers      | Docker, Docker Compose                                  | current stable              | Local and single-host deployment                      |

Libraries deliberately **not** introduced: Redux/Zustand (URL + TanStack Query + small React contexts are enough), Axios (typed `fetch` wrapper), class-validator/class-transformer (Zod shared contracts), Redis/BullMQ (not needed at this scale), S3 SDK (local private volume in v1), date libraries beyond native `Intl` and small date-only helpers, i18n framework (copy lives in one catalog module for v1).

### 2.1 Shared contracts package

`packages/contracts` exports Zod schemas and inferred TypeScript types used by both apps:

- Primitives: `moneySchema` (decimal string, 2 decimals, > 0 where required), `dateOnlySchema` (`YYYY-MM-DD`), `monthSchema` (`YYYY-MM`), `scopeSchema` (`SHARED | PERSONAL_A | PERSONAL_B`), `scopeFilterSchema` (`COMBINED` + scopes).
- Resource input/output schemas and shared constants (enums, limits, route paths).
- The API validates params/query/body with these schemas through a custom `ZodValidationPipe`; the web app validates forms with `zodResolver` and reuses the same inferred types.
- `Money` is always a **string** in transport; shared code never converts money to `number`.

---

## 3. Monorepo Layout

```text
coupleos/
├─ apps/
│  ├─ api/
│  │  ├─ prisma/
│  │  │  ├─ schema.prisma
│  │  │  ├─ migrations/
│  │  │  └─ seed.ts                  # dev/demo only; never run in production
│  │  ├─ src/
│  │  │  ├─ main.ts
│  │  │  ├─ app.module.ts
│  │  │  ├─ common/                  # guards, decorators, filters, pipes, request-id
│  │  │  ├─ config/                  # env schema + configuration
│  │  │  ├─ domain/                  # pure finance/date functions (no Nest/Prisma imports)
│  │  │  ├─ infrastructure/          # prisma service, storage, mail-less notifier, exporters
│  │  │  ├─ jobs/                    # recurring, reminders, notifications, cleanup
│  │  │  └─ modules/
│  │  │     ├─ auth/ users/ spaces/ categories/ accounts/
│  │  │     ├─ transactions/ transfers/ attachments/ budgets/
│  │  │     ├─ annual-goals/ savings/ events/ shopping/ recurring/
│  │  │     ├─ dashboard/ reports/ forecast/ notifications/ activity/
│  │  │     └─ health/
│  │  ├─ assets/fonts/               # NotoSans Regular/Bold (OFL)
│  │  ├─ test/                       # e2e, financial integration fixtures
│  │  ├─ Dockerfile
│  │  └─ package.json
│  └─ web/
│     ├─ src/
│     │  ├─ app/                     # router, providers, error boundary
│     │  ├─ components/ui/           # shadcn generated components
│     │  ├─ components/layout/       # AppShell, Sidebar, Topbar, ScopeSwitcher...
│     │  ├─ components/shared/       # MoneyText, DataTable, EmptyState, ConfirmDialog...
│     │  ├─ features/                # per-module api hooks, forms, pages, components
│     │  ├─ lib/                     # api client, query client, format, auth, permissions
│     │  └─ styles/
│     ├─ public/
│     ├─ Dockerfile
│     ├─ nginx.conf
│     └─ package.json
├─ packages/
│  └─ contracts/                     # shared Zod schemas, enums, constants, types
├─ docker-compose.yml
├─ pnpm-workspace.yaml
├─ .env.example
├─ .gitignore
└─ docs/                            # approved PRD, architecture, database, API, design and roadmap
```

---

## 4. Frontend Architecture

### 4.1 Rendering and routing

- React 19 SPA with Vite. Route-level code splitting with `React.lazy` / `React.Suspense`.
- `AuthProvider` holds the access token **in memory only** and bootstraps the session by calling `POST /api/v1/auth/refresh` on first load (cookie-based). States: `booting | authenticated | anonymous`.
- Route guards: `RequireAuth` → `RequireSpace` (onboarding if no membership) → `RequireOwner` for owner-only settings.
- Primary routes:

| Route                                | Screen                                           |
| ------------------------------------ | ------------------------------------------------ |
| `/login`, `/register`, `/join`       | Authentication / invite landing                  |
| `/onboarding`                        | Create or join a Couple Space                    |
| `/dashboard`                         | Dashboard                                        |
| `/financial`                         | Financial Overview                               |
| `/transactions`, `/transactions/:id` | Transactions list, details                       |
| `/accounts`, `/accounts/:id`         | Accounts & Wallets, account ledger               |
| `/budgets`                           | Budget Management                                |
| `/calendar`                          | Calendar                                         |
| `/events/:id`                        | Event Details                                    |
| `/goals`                             | Annual Goals                                     |
| `/savings`, `/savings/:id`           | Savings Management, goal detail                  |
| `/shopping`                          | Shopping Planner                                 |
| `/reports`                           | Reports & Analytics                              |
| `/forecast`                          | Financial Forecast                               |
| `/space`                             | Couple Space / Activity                          |
| `/settings`                          | Settings (profile, space, categories, recurring) |

- Period (`month`, `year`) and scope (`COMBINED|SHARED|PERSONAL_A|PERSONAL_B`) live in URL search params on analytical screens so views are linkable and survive reloads. A small `UiPreferencesContext` persists last-used scope and sidebar collapse in `localStorage` (non-sensitive only).

### 4.2 State management

| Kind of state | Mechanism                                                              |
| ------------- | ---------------------------------------------------------------------- |
| Server data   | TanStack Query; query keys namespaced by `[resource, spaceId, params]` |
| Auth session  | `AuthProvider` (access token in memory) + refresh cookie               |
| Space/members | `SpaceProvider` derived from `GET /spaces/current` query               |
| URL filters   | `useSearchParams`                                                      |
| Form state    | React Hook Form + Zod                                                  |
| Ephemeral UI  | Local component state; dialogs/sheets controlled locally               |

Mutations invalidate only affected query namespaces. A `useLedgerMutation` helper wraps transaction/transfer/refund/contribution/purchase actions and invalidates: `transactions`, `accounts`, `transfers`, `budgets`, `dashboard`, `reports`, `events` (when event-linked), `shopping`, `savings`, `annual-goals`, `notifications`, `activity`. After any financial mutation, `queryClient.invalidateQueries` for these roots runs once.

### 4.3 API client

- `lib/api/client.ts`: typed `fetch` wrapper; base `/api/v1`; sends `Authorization: Bearer <accessToken>` when present; `credentials: 'include'` for auth refresh; parses JSON and the standard error envelope.
- On `401 TOKEN_EXPIRED`: single-flight refresh via a shared promise, then retry the original request once. If refresh fails, clear auth state and redirect to `/login?returnTo=...`.
- Validation errors (`422 VALIDATION_ERROR`) return field issues that forms map to inputs via `setError`.
- Domain errors (`409`, `422`, `403`) display as toast + inline message depending on context.
- Downloads (attachments, exports) use authenticated `fetch` → `Blob` → object URL; errors parsed as JSON when possible.

### 4.4 Feature module convention

```text
features/transactions/
├─ api.ts            # query options + mutation hooks
├─ schemas.ts        # UI-only schemas / defaults (reusing contracts)
├─ components/       # TransactionTable, TransactionFormDialog, RefundDialog...
├─ pages/            # TransactionsPage, TransactionDetailPage
└─ utils.ts          # display-only helpers
```

Shared display components: `MoneyText` (formats decimal strings; `sign`, `tone`, `size`, optional exact tooltip), `ScopeBadge`, `StatusBadge`, `DateText`, `PageHeader`, `FilterBar`, `DataTable`, `Pagination`, `EmptyState`, `ErrorState`, `Skeleton`, `ConfirmDialog`, `FormField`, `MoneyInput`, `DatePicker`, `MonthYearPicker`, `AttachmentUploader`, `CategoryIcon`, `ProgressBar`, `AlertBanner`.

### 4.5 Money and dates in the browser

- Money arrives as strings (`"12500000.00"`). `MoneyText` formats with `Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' })`; it never performs arithmetic.
- `MoneyInput` keeps raw digit input, formats with thousands separators, rejects non-digits, allows up to 2 decimals where the API allows it, and submits a normalized decimal string (`digits + ".00"`). Actual-money forms are configured for whole VND; planning fields such as monthly allocation accept up to 2 decimals.
- Dates: `transactionDate`, `contributionDate`, `plannedPurchaseDate`, `deadline` are `YYYY-MM-DD` strings with no timezone conversion. Timestamps (events, createdAt) are ISO UTC strings rendered in the space/user timezone.
- Percentage values from reports (e.g., `"70.0"`) are strings or `null`; UI appends `%`, renders `—` for `null`.

### 4.6 Frontend error and resilience patterns

- Root `ErrorBoundary` with reload; route-level error elements for query failures.
- Query defaults: `staleTime` 30s for lists, 15s for dashboard/reports, `retry` 1 for queries, 0 for mutations. No optimistic updates for financial mutations; buttons enter pending state and close only after success, preventing accidental double submits. This complements server-side idempotency (shopping, recurring).
- Skeletons mirror final card/table geometry; empty states always include the primary next action; charts include a screen-reader summary and an accessible table toggle.

---

## 5. Backend Architecture

### 5.1 Module map

| Module          | Key responsibilities                                                                                                 |
| --------------- | -------------------------------------------------------------------------------------------------------------------- |
| `auth`          | Register, login, refresh rotation, logout, logout-all, password change, profile                                      |
| `users`         | User profile; current user context                                                                                   |
| `spaces`        | Create space + seed categories, invite generation/join, current space, update settings, member lookup, activity feed |
| `categories`    | List/create/update/archive; seed definitions                                                                         |
| `accounts`      | CRUD/archive; balances and ledger activity (`AccountBalanceService`)                                                 |
| `transactions`  | CRUD, filters/search/pagination, refunds, linked-record guards; atomic ledger + activity                             |
| `transfers`     | CRUD with savings-link guard; general transfers                                                                      |
| `attachments`   | Upload (multipart, validated), authorized download, soft delete                                                      |
| `budgets`       | Monthly budgets per scope, items upsert/replace, budget comparison computation                                       |
| `annual-goals`  | CRUD, count progress updates, progress/target computation                                                            |
| `savings`       | Savings goals, contributions/withdrawals, linked transfer creation/reversal                                          |
| `events`        | Events, participants, cost lines + linking transactions, schedule, checklist; calendar range query                   |
| `shopping`      | CRUD, mark purchased / revert purchase orchestration with transactions + event lines                                 |
| `recurring`     | Templates CRUD, pause/resume, occurrence listing, generation service used by job                                     |
| `dashboard`     | Aggregated read model for Dashboard; alerts; Safe-to-Spend                                                           |
| `reports`       | Monthly/annual report service; shared by export service                                                              |
| `forecast`      | Stateless simulation engine and inputs                                                                               |
| `notifications` | In-app notifications, unread count, mark read; creation helpers with dedupe keys                                     |
| `activity`      | Append-only activity writer and paginated reader                                                                     |
| `health`        | DB + storage readiness                                                                                               |

### 5.2 Layering rules

```text
HTTP request
  → Middleware (request id, helmet, cors, cookie parser, JSON limit)
  → Controller            # route, @CurrentUser/@CurrentMember, ZodValidationPipe
  → Service               # authorization, use-case orchestration, Prisma $transaction
  → Domain functions      # pure formulas: net expenses, utilization, schedules, forecast
  → Prisma / PostgreSQL   # data, constraints, locks, indexes
```

- Controllers are thin and never touch Prisma directly.
- Services never read request/response objects. They receive `(actor: AuthContext, input)` where `AuthContext = { userId, spaceId, memberId, slot, role }`, resolved by `JwtAuthGuard` + `SpaceMembershipGuard`.
- **Tenancy resolution:** `SpaceMembershipGuard` loads the caller's active membership and attaches `AuthContext`. Client payloads never contain `spaceId`, `ownerMemberId`, or `createdBy`; the server derives them. Scope input maps to `ownerMemberId` via the member lookup (`PERSONAL_A → member A id`, etc.).
- Domain functions in `src/domain/finance` and `src/domain/dates` are pure, have no Nest/Prisma imports, and are exhaustively unit-tested.
- Shared computation is centralized:
  - `LedgerQueryService` / `account-balances.ts` for balances and net expenses.
  - `BudgetCalculator` for budget actual/remaining/status/unbudgeted totals.
  - `GoalCalculator` for savings and annual goal progress, monthly allocations, annual target.
  - `ReportService` reused by Dashboard summary and exports.
  - `RecurringSchedule` for anchored dates.
- Prisma query helpers for scope filters: `scopeToOwnerId(scope, members)` and `resolveScopeFilter(filter, members)` so every module interprets `COMBINED/SHARED/PERSONAL_A/PERSONAL_B` identically.

### 5.3 Money handling on the server

- Prisma maps PostgreSQL `NUMERIC(18,2)` to `Prisma.Decimal` (decimal.js). All arithmetic uses `.plus`, `.minus`, `.times`, `.div`, `.toDecimalPlaces(2, ROUND_HALF_UP)`.
- A small `Money` utility wraps parsing, validation, string serialization (`toFixed(2)`), sum, and rounding. API serializers convert every Decimal to a fixed 2-decimal string; `Prisma.Decimal` objects never leak through JSON (`toJSON` would produce strings anyway, but explicit mappers are required).
- No TypeScript `number` is ever used for a monetary value; ESLint restricted syntax rules and code review enforce this. Counts, days and percentages use numbers/Decimal as appropriate.
- SQL aggregates (`SUM`) return Decimal via Prisma `$queryRaw` typed as string/Decimal and are converted with `Money.fromDb()`.
- Input validation: money regex `^(0|[1-9]\d{0,15})(\.\d{1,2})?$` (max 18 significant digits / 16 integer digits); required money > 0; non-negative optional amounts ≥ 0; currency must be `VND` in v1 (`UNSUPPORTED_CURRENCY` otherwise).
- Rounding rules follow PRD §5.3: money 2 decimals HALF_UP when a division creates fractions (planning allocations only; cash movements are user-entered exact amounts); percentages 1 decimal HALF_UP.

### 5.4 Transaction boundaries and concurrency

All commands below run inside `prisma.$transaction(async (tx) => …)` with `timeout` defaults; the activity entry, notification triggers and ledger changes commit or roll back together. Isolation is PostgreSQL `READ COMMITTED`; correctness under concurrency relies on row locks and unique indexes, not on serializable retries.

| Command                                        | Locks / guards                                                                                          | Writes in same transaction                                                                                                           |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Create transaction                             | Validate scope, account access, category kind                                                           | `transactions` + `activity_logs` (+ budget threshold notifications via `NotificationsService` using tx)                              |
| Create refund                                  | `SELECT … FOR UPDATE` on original expense row                                                           | re-check Σ active refunds; insert `REFUND` copying scope/category/account + activity                                                 |
| Update/delete expense with refunds or links    | Lock expense row; check active refunds, `event_expenses`, `shopping_items` links                        | update/soft-delete or throw specific 409                                                                                             |
| Create/edit/delete transfer                    | Lock transfer when linked to savings; check `savings_contributions`                                     | transfer + activity                                                                                                                  |
| Upsert budget                                  | Lock existing active budget row if any; partial unique index enforces one per scope/month               | budget + replace items + activity                                                                                                    |
| Savings contribution / withdrawal              | Lock `savings_goals` row (`FOR UPDATE`); for edit/delete lock goal and recompute chronological balances | transfer + contribution + activity                                                                                                   |
| Mark shopping purchased                        | Lock `shopping_items` row (`FOR UPDATE`)                                                                | check status; insert transaction; update item; optional event line; activity; notifications                                          |
| Revert purchase                                | Lock shopping item and linked transaction                                                               | check no active refunds; soft-delete tx; delete event line; reset item; activity                                                     |
| Create expense from event line / link existing | Lock event line (+ transaction when linking)                                                            | ensure tx unlinked; update line; insert tx/link; activity                                                                            |
| Recurring generation                           | `SELECT … FOR UPDATE SKIP LOCKED` on due rules                                                          | insert occurrence (`ON CONFLICT DO NOTHING` / unique), insert transaction, advance `next_occurrence_date`, activity (actor = system) |
| Join space                                     | Lock `couple_spaces` row                                                                                | verify code hash/expiry/member count; create member; clear invite; activity                                                          |
| Delete contribution                            | Lock goal row; validate chronological balances of remaining history                                     | soft-delete contribution + linked transfer + activity                                                                                |

Services catch known Prisma errors (`P2002` unique → mapped domain 409, `P2025` not found → 404) and translate them into the standard error envelope. Deadlock/serialization failures are rare and surface as a retryable 409 `CONCURRENT_MODIFICATION`; the UI refreshes data.

### 5.5 Error handling

- All domain failures throw `AppError({ code, status, message, details? })`; a global `AllExceptionsFilter` formats every response as:

```json
{
  "error": {
    "code": "REFUND_EXCEEDS_ORIGINAL",
    "message": "Refund exceeds the remaining refundable amount.",
    "details": { "remainingRefundable": "10000000.00" },
    "requestId": "req_..."
  }
}
```

- Unknown errors log stack + request ID server-side and return a generic 500 `INTERNAL_ERROR` with no stack or data.
- 404 is used for resources outside the caller's space to avoid confirming their existence; 403 is used for in-space resources that exist but the actor may not write.
- Validation errors return `422 VALIDATION_ERROR` with `details.issues: [{ path, message, code }]`.

### 5.6 Request validation and serialization

- `ZodValidationPipe` validates `body`, `query`, and `params` against contracts; unknown keys are stripped; coercions are explicit (numbers for page/pageSize, never money).
- Response DTOs are built by mappers (`toTransactionDto`, `toBudgetDto`, etc.) so internal fields (`deletedAt`, storage keys, password hashes, token hashes) never leak.
- Lists return `{ data, meta: { page, pageSize, total, totalPages } }`. Single resources return the resource object directly (no envelope) to keep the contract small.

---

## 6. Authentication and Authorization

### 6.1 Credentials and tokens

| Concern          | Design                                                                                                                                                                                                                                       |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Password hashing | Argon2id (`argon2` package) with OWASP-recommended parameters (memory ≥ 19 MiB, iterations ≥ 2, parallelism 1; tuned at setup). Hashes never leave the DB.                                                                                   |
| Password policy  | 10–128 characters, no forced composition; reject if equal to email; server-side Zod refinement.                                                                                                                                              |
| Access token     | JWT HS256, 15-minute TTL, payload `{ sub, sid, jti, iat, exp }`; held only in frontend memory; sent as `Authorization: Bearer`.                                                                                                              |
| Refresh token    | Opaque random 32-byte base64url value; stored as SHA-256 hash in `refresh_tokens` with `family_id`, expiry (30 days), `revoked_at`, `replaced_by_token_id`. Cookie: `HttpOnly; SameSite=Lax; Secure (prod); Path=/api/v1/auth; Max-Age=30d`. |
| Rotation         | Every `/auth/refresh` revokes the old token and issues a new one in the same family. Presenting an already-revoked token revokes the entire family and clears the cookie (reuse detection).                                                  |
| Logout           | Revokes the current family and clears cookie. Logout-all revokes every active family for the user. Password change revokes all other families.                                                                                               |
| CSRF             | Access token is not in a cookie; refresh cookie is `SameSite=Lax`, served over HTTPS in production, plus strict CORS/Origin allowlist. `/auth/refresh` and `/auth/logout` accept only allowed origins and JSON.                              |
| Rate limiting    | Login 10/min/IP + 5/min/email key; register 5/hour/IP; refresh 60/min/IP; join 10/min/IP + 5/hour/user; general API 300/min/user/IP. Return 429 `RATE_LIMITED`.                                                                              |

### 6.2 Guards and tenancy

1. `JwtAuthGuard` verifies signature, expiry, user existence and session family not revoked for sensitive routes; attaches `userId` and `sid`.
2. `SpaceMembershipGuard` (applied to all space routes) resolves the user's active membership, joins `couple_members` (slot, role) and attaches `AuthContext`. Public auth/health routes opt out with `@Public()`.
3. Services never trust IDs to infer tenancy: they load child resources with `where: { id, spaceId: actor.spaceId, deletedAt: null }`; mismatch → 404.
4. `ScopeService` converts scope inputs to `ownerMemberId` and enforces the **write predicate**:
   - scope `PERSONAL_A/B` ⇒ actor.slot must equal A/B;
   - any referenced personal account (`fromAccountId`, `toAccountId`, `accountId`) ⇒ account's owner member id must equal `actor.memberId`;
   - shared accounts and shared scope are writable by both members.
5. Deletes/updates of records with ledger effect load the current record and run the same predicate against the record's scope and account ownership (PRD §3.2). A shared transaction funded from A's personal account is therefore not editable by B.

### 6.3 Other security controls

- `helmet` security headers; JSON body limit 256 KB; no server-side templates; API responses `Cache-Control: no-store`.
- CORS: single configured `WEB_ORIGIN` (plus localhost dev origin), `credentials: true`, allowed headers `Authorization, Content-Type, X-Request-Id`.
- Refresh/access secrets minimum 32 bytes from environment; no defaults in production; config validation fails fast at boot if missing/weak.
- **Logging:** request logger logs method, route template (not raw query string with search terms), status, duration, request ID, user ID (hashed or internal UUID). It never logs bodies, cookies, tokens, passwords, monetary values, descriptions, emails or attachment names. Error logs contain code/message/stack only. ActivityLog is product data and is never written to server logs.
- **Attachments:** multipart uploads limited to 5 MB; allowed MIME types `image/jpeg`, `image/png`, `image/webp`, `application/pdf`; extension and magic bytes checked; stored outside the web root with random UUID keys (`{UPLOAD_DIR}/{spaceId}/{uuid}`), original filename sanitized for display only; downloaded only via `GET /attachments/:id` after membership check with `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`. Max 5 attachments per transaction/event. Orphans are cleaned by daily job.
- Invite codes: 10-character human-friendly random code (unambiguous alphabet), displayed once, stored only as SHA-256 hash, 7-day expiry, replaced on regeneration, cleared on successful join.
- No secrets or credentials in the repository; `.env` git-ignored, `.env.example` documents keys without values.
- Deep links and exported files are never publicly accessible.

---

## 7. Scheduled Jobs and Notifications

Scheduling runs in-process via `@nestjs/schedule` in v1 (one API container). Every job is safe to run concurrently or repeatedly because of row locks and unique dedupe keys, so a future multi-replica deployment or external cron needs no redesign.

| Job                          | Schedule                                                                                              | Behavior                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Recurring generation         | Hourly at :05                                                                                         | For each active rule with `nextOccurrenceDate ≤ local today` (space timezone) and within `endDate`: lock rule `SKIP LOCKED`; generate up to 60 due occurrences (from `nextOccurrenceDate` up to today) using anchored schedule math; for each, insert occurrence with unique `(rule_id, occurrence_date)` and a generated transaction + system activity; advance `nextOccurrenceDate`. Never regenerates if occurrence exists. |
| Event reminders              | Every 5 minutes                                                                                       | Active events with reminder offset and reminder time ≤ now where no notification with dedupe key `event_reminder:{eventId}:{startAtISO}:{offsetMin}` exists; create notifications for participants (default shared → both members; personal → owner).                                                                                                                                                                          |
| Shopping due & goal deadline | Hourly; fires when space local time is ≥ 09:00                                                        | Create deduped notifications for planned items due today (`shopping_due:{itemId}:{date}`) and active amount annual goals with deadline in 7 days and progress < 100% (`goal_deadline:{goalId}:{deadline}`).                                                                                                                                                                                                                    |
| Budget threshold alerts      | After each expense/refund mutation affecting current-month budget, plus hourly scan for current month | For each budget item crossing ≥80% or >100%, create notification per relevant member with dedupe `budget:{budgetId}:{categoryId}:{YYYY-MM}:{80                                                                                                                                                                                                                                                                                 | 100}`. Shared budget → both members; personal budget → owner. |
| Clean-up                     | Daily 03:30 UTC                                                                                       | Delete expired/revoked refresh tokens older than 30 days after expiry, notifications older than 60 days, and orphaned attachment files older than 24h.                                                                                                                                                                                                                                                                         |

Notifications are always addressed to a `userId` and scoped by `spaceId`; the list endpoint returns only `userId = actor.userId`. Dedupe keys are unique in the database so duplicate creation is impossible even if a job overlaps.

---

## 8. Detailed Component Designs

### 8.1 Accounts and ledger balances

- `AccountBalanceService` computes balances with a single grouped query per request:

```sql
SELECT a.id,
       a.opening_balance
       + COALESCE(tx.income, 0) + COALESCE(tx.refunds, 0) - COALESCE(tx.expenses, 0)
       + COALESCE(tr.incoming, 0) - COALESCE(tr.outgoing, 0) AS balance
FROM accounts a
LEFT JOIN (
  SELECT account_id, space_id,
         SUM(amount) FILTER (WHERE type = 'INCOME')  AS income,
         SUM(amount) FILTER (WHERE type = 'EXPENSE') AS expenses,
         SUM(amount) FILTER (WHERE type = 'REFUND')  AS refunds
  FROM transactions
  WHERE deleted_at IS NULL AND space_id = $spaceId
  GROUP BY account_id, space_id
) tx ON tx.account_id = a.id AND tx.space_id = a.space_id
LEFT JOIN (
  SELECT account_id, space_id,
         SUM(incoming) AS incoming, SUM(outgoing) AS outgoing
  FROM (
    SELECT to_account_id AS account_id, space_id, amount AS incoming, 0 AS outgoing
      FROM transfers WHERE deleted_at IS NULL AND space_id = $spaceId
    UNION ALL
    SELECT from_account_id, space_id, 0, amount
      FROM transfers WHERE deleted_at IS NULL AND space_id = $spaceId
  ) x GROUP BY account_id, space_id
) tr ON tr.account_id = a.id AND tr.space_id = a.space_id
WHERE a.space_id = $spaceId;
```

- Account detail activity is a `UNION ALL` of transactions and transfers ordered by `business_date DESC, created_at DESC`, with a deterministic tiebreaker (`kind`, `id`). Running balance is computed by window function over the full chronological history; paginated slices include the running balance at each row.
- Overdraft is a UI warning, computed only by the server — the browser never derives balances. Create/update endpoints return a top-level `warnings[]` array on success, and `POST /transactions?dryRun=true` lets the web form preview the result before the user confirms. A dry run runs all validations, writes nothing, and returns `{ valid, warnings, projectedAccountBalance }`; if the projected balance is negative the form shows an `ACCOUNT_NEGATIVE` warning with a "Save anyway" confirmation. If the user proceeds, the real save is allowed even though it leaves the balance negative. Savings contributions show the `warnings[]` returned by the save response; general transfers likewise surface warnings after save (no dry-run for those in v1).
- Archived accounts still appear in balance history and totals; selectors for new entries exclude archived accounts (`includeArchived=false` default).

### 8.2 Budget comparison

`BudgetService.computeComparison(spaceId, year, month, scopeFilter)`:

1. Load active budgets for the period within the requested scopes.
2. Fetch net expense by `(owner_member_id, category_id)` for the month (EXPENSE − REFUND, non-deleted, dates within first/last day of month) in one grouped query.
3. For each budget item, look up actual by `(budget.owner_member_id, item.category_id)`; compute remaining, utilization, status in `BudgetCalculator` pure functions.
4. Budget header totals = sum of its items; report totals = sum across budgets; unbudgeted = all net expense for the scopes/categories in the month that are not in any active budget item for their scope.
5. Notifications triggered from the computed items after a write when period is the current month.

This computation is shared by Budget Management, Dashboard and Monthly/Annual reports so numbers cannot diverge.

### 8.3 Annual and savings goal computations

- `SavingsService` locks the goal row for any contribution mutation. Balance = Σ CONTRIBUTE − Σ WITHDRAW (non-deleted, ordered by date, then created_at). Chronological validation walks contributions ordered by `(contribution_date, created_at, id)` and rejects any mutation that yields a negative intermediate balance.
- `AnnualGoalService` loads annual goals with linked savings goals and aggregated net contributions per savings goal restricted to `contribution_date BETWEEN annual_goal.start_date AND annual_goal.deadline`. Progress:
  - `AMOUNT`: `currentAmount = Σ(net contributions of linked goals in range)`, `progressPercent = currentAmount / targetAmount × 100`.
  - `COUNT`: `progressPercent = currentCount / targetCount × 100`.
- Annual savings target per year/scope = sum of `target_amount` where `metric = 'AMOUNT'`, `plan_year = year`, `status IN ('ACTIVE','ACHIEVED')`, scope filter.
- Actual annual savings = income − net expenses over the period, computed by the shared report query — never derived from goal contributions.
- Planned savings for month = sum of `COALESCE(monthly_allocation_amount, target_amount / months_in_period)` for `ACTIVE`, `AMOUNT` goals whose `[start_date, deadline]` covers the month. `months_in_period` is inclusive calendar months between start and deadline, computed by a pure date helper.

### 8.4 Reports and exports

- `ReportsService` exposes `monthly(actor, params)` and `annual(actor, params)` returning typed report objects (serialized money strings).
- Queries use date-range predicates on `transaction_date` (`>= firstDay AND < nextPeriodStart`) rather than SQL date-part functions, keeping the composite indexes usable.
- Scope filter resolves to `ownerMemberId IN (…)` or no owner predicate; monthly/annual queries run per requested filter. Combined budgets iterate budgets and their own scope's actuals (not a global category actual) to avoid double counting.
- **Exports** (`ReportExportService`): consumes the exact `ReportsService` result, never re-queries separately.
  - `xlsx`: ExcelJS workbook with a Summary sheet, Budget (monthly/annual) sheet, Categories sheet, Goals sheet (annual); header styling uses brand colors; money written as numeric cells with `#,##0` when safely representable (or exact string otherwise); frozen header row; column widths; generated in memory and streamed with `Content-Disposition`.
  - `pdf`: PDFKit with bundled Noto Sans Regular/Bold (Vietnamese support), title/period/scope/currency, KPI tiles, tables with page-break handling, footer page numbers and "Generated by CoupleOS on …". Streamed with `Content-Type: application/pdf`.
  - Filenames: `coupleos-monthly-YYYY-MM-{scope}.{ext}`, `coupleos-annual-YYYY-{scope}.{ext}`.
- Exports are not stored; each request regenerates them.

### 8.5 Recurring schedule engine

Pure `domain/dates/recurring.ts`:

- Input: `startDate` (anchor), `frequency` (`WEEKLY|MONTHLY|YEARLY`), `interval ≥ 1`, optional `endDate`, and a due boundary date (`localToday`).
- Construct the k-th occurrence directly from the anchor (not by repeatedly adding to a clamped date):
  - Weekly: `anchor + 7 × interval × k days`.
  - Monthly: `addMonths(anchor, interval × k)` keeping the anchor day-of-month, clamped to the target month's last day (Jan 31 → Feb 28 → Mar 31).
  - Yearly: `addYears(anchor, interval × k)` clamped for Feb 29.
- The generator emits dates from `rule.nextOccurrenceDate` while `date ≤ localToday` and `date ≤ endDate` (if present), max 60 per run. After the last generated date, `nextOccurrenceDate` = next scheduled date after today; if that exceeds `endDate`, the rule is deactivated. Pausing sets `isActive=false`; resuming advances `nextOccurrenceDate` to the first scheduled date ≥ local today (missed paused occurrences are skipped by design).
- Editing schedule fields is allowed and recomputes `nextOccurrenceDate` to the first scheduled date ≥ local today that is not already in `recurring_occurrences`; generated transactions are untouched. Editing amount/category/account/description affects only future generated occurrences.
- Idempotency: unique `(recurring_rule_id, occurrence_date)` on `recurring_occurrences` and unique `transaction_id`; the transaction insert and occurrence insert share one DB transaction; if the generated transaction is later soft-deleted the occurrence remains and is never regenerated.

### 8.6 Forecast engine

- Implemented as a pure function `simulateForecast(input, context)` in `domain/forecast`, with context data loaded by `ForecastService`:
  - `openingLiquidBalance` (default: current liquid balance for scope = sum balances of non-SAVINGS accounts owned within scope);
  - trailing monthly averages (income, net expenses) for the last three complete calendar months before the start month (or fewer/zero);
  - planned shopping and active event remaining costs by month;
  - annual goals / savings targets for years in the horizon;
  - actual YTD savings when the current year is assessed.
- Horizon starts at the first day of next calendar month and spans 1–24 whole months. Adjustments must fall inside the horizon. Every calculation uses Decimal; no persistence occurs.
- Response contains `assumptions` (baseline mode and values used), `months[]`, `annualAssessment[]`, `totals`, `unscheduledShoppingTotal`, `warnings[]`.
- The Dashboard's "projected year-end" uses the same service with default options so Forecast and Dashboard agree.

### 8.7 Attachments

- `POST /attachments` multipart with fields `file`, `ownerType` (`TRANSACTION|EVENT`), `ownerId`. Service verifies the target exists in the space, actor has write access to the target (for event attachments, event write access; for transactions, ledger write predicate), and the target has < 5 active attachments.
- File bytes validated by magic number and MIME allowlist; storage key is `{spaceId}/{uuid}` with no extension exposed; SHA-256 checksum stored.
- Soft-deleting a transaction/event soft-deletes its attachments (when allowed) and the daily cleanup job removes orphaned files. Replacing an attachment is upload-new + delete-old.

### 8.8 Activity log

- `ActivityService.record(tx, { spaceId, actorUserId | null, action, entityType, entityId, summary, metadata? })` is called inside every mutating transaction, including system-generated recurring transactions (`actorUserId = null`, action `recurring.generated`).
- Allowed `metadata`: display-safe snapshots such as description, category name, account name, formatted amount string for in-app display. Never tokens, passwords, storage keys, cookies or raw request bodies.
- Actions follow `resource.verb` naming (`transaction.created`, `transaction.refunded`, `shopping.purchased`, `savings.contributed`, `space.member_joined`, etc.).

---

## 9. Infrastructure and Deployment

### 9.1 Docker Compose topology

| Service | Image / build                                            | Ports                                          | Notes                                                                                                                                     |
| ------- | -------------------------------------------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `db`    | `postgres:16-alpine`                                     | internal 5432 (optional host bind 5432 in dev) | Volume `pgdata`; healthcheck `pg_isready`; UTF-8; timezone UTC                                                                            |
| `api`   | `apps/api/Dockerfile` (multi-stage Node 22 → runtime)    | internal 3000                                  | Depends on `db` healthy; entrypoint runs `prisma migrate deploy` then `node dist/main.js`; volume `uploads:/app/uploads`; runs schedulers |
| `web`   | `apps/web/Dockerfile` (Node build → `nginx:1.27-alpine`) | `${WEB_PORT:-8080}:80`                         | Serves built SPA with fallback to `index.html`; proxies `/api/` to `api:3000`; security headers; gzip/brotli static assets                |

- Compose profiles/commands: `docker compose up -d db` for local backend dev; full stack `docker compose up --build`; production uses the same images with real `.env`, `COOKIE_SECURE=true`, strong secrets and HTTPS termination in front (Caddy/Traefik/cloud LB not included).
- Uploads and database data are persisted volumes. Backups: nightly `pg_dump` to a mounted backup path plus volume snapshots; restore procedure documented in README at implementation time.
- No Redis, no object storage, no CDN required; Nginx serves static assets with long-lived caching for fingerprinted files and no-cache for `index.html`.

### 9.2 Environment variables (`.env.example`)

| Variable                 | Required | Example / default                                        | Notes                                                 |
| ------------------------ | :------: | -------------------------------------------------------- | ----------------------------------------------------- |
| `NODE_ENV`               |    ✅    | `production`                                             | `development` enables Prisma query logging (redacted) |
| `PORT`                   |    —     | `3000`                                                   | API port                                              |
| `DATABASE_URL`           |    ✅    | `postgresql://coupleos:…@db:5432/coupleos?schema=public` | Validated at boot                                     |
| `JWT_ACCESS_SECRET`      |    ✅    | 48-byte random                                           | ≥ 32 chars enforced                                   |
| `ACCESS_TOKEN_TTL`       |    —     | `15m`                                                    |                                                       |
| `REFRESH_TOKEN_TTL_DAYS` |    —     | `30`                                                     |                                                       |
| `REFRESH_COOKIE_NAME`    |    —     | `coupleos_rt`                                            | HttpOnly cookie                                       |
| `COOKIE_SECURE`          | ✅ prod  | `true`                                                   | `false` only for local HTTP dev                       |
| `WEB_ORIGIN`             |    ✅    | `https://coupleos.example`                               | CORS + origin check                                   |
| `UPLOAD_DIR`             |    —     | `/app/uploads`                                           | Private volume                                        |
| `MAX_UPLOAD_BYTES`       |    —     | `5242880`                                                | 5 MB                                                  |
| `WEB_PORT`               |    —     | `8080`                                                   | Host port for web container                           |
| `LOG_LEVEL`              |    —     | `info`                                                   | `debug` in dev                                        |
| `SEED_DEMO_DATA`         |    —     | `false`                                                  | Seeds demo space only in development                  |

- Config is parsed with a Zod schema in `config/env.ts`; the app fails fast with a clear message (no secrets printed) when invalid.
- `.env` is git-ignored. Docker build contexts use `.dockerignore` to exclude node_modules, dist, uploads and env files.

### 9.3 CI pipeline (implementation phase)

1. Install with frozen lockfile → lint, typecheck, unit tests (contracts, domain, API, web) → build API and web.
2. Start PostgreSQL service container → `prisma migrate deploy` → API integration/e2e tests → Playwright smoke flow (register → create space → account → transaction → dashboard).
3. Build Docker images on main/tags. CI never uses production secrets.

---

## 10. Testing Strategy

| Level                  | Tooling                                              | Scope                                                                                                                                                                                                                                                      |
| ---------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit — domain          | Vitest                                               | Money helpers, net expenses/refunds, budget status, savings chronological validation, annual goal progress/allocation, annual target/progress, recurring anchored dates, forecast engine, scope predicates. Table-driven tests with exact decimal strings. |
| Integration — services | Vitest + real PostgreSQL (test database, migrations) | Ledger mutations, refunds with row locks, mark purchased concurrency (two parallel requests → one expense), savings contribution/withdrawal/edit/delete, recurring job idempotency (run twice), event link/unlink, invite join limits, soft-delete guards. |
| API/e2e                | Supertest                                            | Auth cookie/token rotation and reuse detection, tenancy isolation (404 across spaces), role/ownership 403s, validation 422, pagination/filter behavior, report JSON, XLSX/PDF content headers, forecast writes nothing.                                    |
| Component              | Vitest + Testing Library                             | MoneyInput parsing, forms validation, scope switch, empty/error/loading states, permission-based action visibility, confirmation dialogs.                                                                                                                  |
| Browser E2E            | Playwright                                           | Onboarding with two users; record shared expense/refund; transfer/savings contribution; budget alert; event cost linking; mark purchased duplicate click; report export download; forecast scenario.                                                       |
| Manual UAT             | Checklist                                            | Two-person walkthrough using the worked examples in DEVELOPMENT_ROADMAP §4; visual QA at 375/768/1440; accessibility keyboard pass.                                                                                                                        |

Test fixtures assert **exact decimal strings**, never approximate floats. Financial test cases must reference the PRD formula IDs and worked examples so a changed formula fails a specific test.

---

## 11. Architecture Decision Records (Summary)

| ADR    | Decision                                                                     | Rationale / trade-off                                                                                                        |
| ------ | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| ADR-01 | Shared Zod contracts package for API + web                                   | One source of validation truth; avoids class-validator duplication. Slight coupling, acceptable in a monorepo.               |
| ADR-02 | Single ledger; balances and actuals derived, never stored                    | Eliminates stale totals and reconciliation bugs. Slightly heavier read queries; indexed and small data volume make it fast.  |
| ADR-03 | `Transaction` (income/expense/refund) and `Transfer` are separate tables     | Transfers have two accounts and different invariants; keeps "is this income/expense?" unambiguous.                           |
| ADR-04 | Ownership stored as nullable `ownerMemberId`; scope derived from member slot | No duplicated `scope` column to drift; future member expansion stays relational. API exposes `SHARED/PERSONAL_A/PERSONAL_B`. |
| ADR-05 | Refunds are linked contra-expense records, not negative expenses or income   | Preserves audit trail, caps over-refunding and keeps income truthful.                                                        |
| ADR-06 | Savings contributions always produce a linked transfer                       | Keeps account balances real; goal progress cannot diverge from cash movement without a trace.                                |
| ADR-07 | Member-slot tenancy with composite FKs `(id, space_id)`                      | Database blocks cross-space references even if service code errs. More verbose FKs/Prisma relations, worth it.               |
| ADR-08 | Server owns calculations; transport money as decimal strings                 | Prevents float errors and duplicate formula implementations in UI.                                                           |
| ADR-09 | Stateless forecast computed server-side                                      | What-if scenarios can never contaminate actuals; easy to test.                                                               |
| ADR-10 | Row locks + unique indexes instead of serializable isolation                 | Predictable concurrency with targeted locks; avoids retry storms.                                                            |
| ADR-11 | Local private uploads volume behind authenticated API                        | Zero external dependencies for v1; storage adapter interface allows S3 later.                                                |
| ADR-12 | In-process schedulers with DB-level idempotency                              | Right-sized for a two-person app; safe if scaled later.                                                                      |
| ADR-13 | Soft delete for financial records; activity log in same transaction          | Auditability and recovery-friendly behavior; all queries must filter `deletedAt IS NULL` via shared helpers.                 |

---

## 12. Risks, Trade-offs and Future Evolution

| Risk                                             | Mitigation                                                                                                                                                                                 |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Derived balance queries slow as data grows       | Composite indexes on `(space_id, account_id, transaction_date)` and `(space_id, owner_member_id, transaction_date)`; optional monthly summary cache only if measured need arises.          |
| Client-side and server-side rule drift           | All calculations server-side; shared contracts only validate shape; tests pin formulas.                                                                                                    |
| Soft-deleted records leaking via a missed filter | Shared Prisma extensions/helpers (`activeWhere(spaceId)`) and e2e tests per endpoint; code review checklist.                                                                               |
| Refund/edit races                                | Row lock on original expense + service re-check inside transaction.                                                                                                                        |
| Timezone bugs for reminders/recurring            | Business dates are DATE in space-local terms; recurring uses `Intl.DateTimeFormat` with space IANA timezone to compute `localToday`; timestamps stored UTC and rendered in space timezone. |
| Attachment abuse / unsafe files                  | 5 MB cap, allowlist + magic bytes, private storage, neutral `application/octet-stream`-safe download with `nosniff`, authenticated access.                                                 |
| Forecast mistaken for actuals                    | Clearly labeled estimates, assumption panel, no persistence, "Forecast does not change your data" notice.                                                                                  |
| Future multiple spaces / family members          | Tables already carry `space_id` and `owner_member_id`; `scope` enum is the only two-member assumption at API boundary (could be replaced by member IDs later).                             |

### Future evolution path

- **Family expansion:** replace slot-based scope with member-id scopes; API keeps `PERSONAL_A/B` labels via members.
- **Multi-currency:** add currency to accounts and transactions (already columns), FX rate table; reports group by currency or convert with explicit rates.
- **Object storage:** swap `LocalStorageAdapter` for S3-compatible implementation behind the same interface.
- **Async jobs/queues:** extraction of existing idempotent job handlers into a worker if API replicas grow.
- **Privacy mode:** add per-space or per-member visibility rules checked in a read-policy layer; schema is unchanged.

---

## 13. Architecture Approval Checklist

- [ ] Monorepo, stack majors and shared-contracts approach accepted.
- [ ] Derived-balance ledger, separate transfers, refund rules and savings-as-transfer design accepted.
- [ ] JWT access token + rotating refresh cookie security model accepted.
- [ ] Private local attachment storage and in-process schedulers accepted for v1.
- [ ] Forecast stateless design and baseline assumptions accepted.
- [ ] Any changes to PRD decisions D1–D16 are reflected here before coding starts.
