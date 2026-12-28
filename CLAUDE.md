# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

FinMate (called CoupleOS in some older docs) — a private financial-and-life planning
workspace: transactions, budgets, accounts, savings/annual goals, calendar events, a shopping
planner, recurring transactions, reports/forecast, and an AI expense-capture assistant (planned).

pnpm workspace with three packages:

- `apps/api` — NestJS 11 REST API (Node 22, Prisma 6, PostgreSQL, Zod 4)
- `apps/web` — React 19 SPA (Vite 7, Tailwind CSS 4, shadcn/ui, TanStack Query, React Router, Recharts)
- `packages/contracts` (`@finmate/contracts`) — shared Zod schemas, constants and inferred types used
  by both apps (money/date primitives, DTOs, `API_ERROR_CODES`, `API_PREFIX`)

## Commands

Run from the repo root unless noted. `pnpm --filter @finmate/api <script>` / `@finmate/web` /
`@finmate/contracts` target one package.

```bash
pnpm install                 # install workspace deps
pnpm db:generate             # prisma generate (required before typecheck/build/test)
pnpm db:up                   # start only the Postgres container
pnpm db:migrate:deploy       # apply committed Prisma migrations
pnpm dev:api                 # nest start --watch  → http://localhost:3000/api/v1
pnpm dev:web                 # vite dev server     → http://localhost:5173 (proxies /api → :3000)

pnpm build                   # build contracts, api, web in topological order
pnpm typecheck                # build contracts, generate prisma client, tsc --noEmit everywhere
pnpm test                     # unit tests for contracts + api + web (no DB needed)
pnpm test:e2e                 # API e2e tests (needs a migrated DATABASE_URL)
pnpm lint                     # eslint .
pnpm format / format:check    # prettier --write / --check
```

Single-package / single-test runs:

```bash
pnpm --filter @finmate/api test -- path/to/file.spec.ts     # vitest run (unit, under apps/api/src)
pnpm --filter @finmate/api test:e2e                          # vitest run (e2e, apps/api/test, Supertest)
pnpm --filter @finmate/web test -- path/to/file.test.tsx     # vitest (jsdom)
pnpm --filter @finmate/contracts test
```

API e2e tests require PostgreSQL reachable at `DATABASE_URL` with migrations applied, plus
`JWT_ACCESS_SECRET` (≥32 chars) and `WEB_ORIGIN` in the environment — the root `.env` is read via
`envFilePath: ['.env', '../../.env']`.

`pnpm --filter @finmate/api eval:llm [provider…]` compares the configured LLM providers on fixed
Vietnamese questions with made-up figures. It calls the real providers and spends their quota: run it
only when the user asks, never in CI.

Full stack via Docker: `pnpm stack:up` / `pnpm stack:down` (web on `http://localhost:8080`, API
internal-only on 3000, Postgres on `${POSTGRES_PORT:-5432}`).

CI (`.github/workflows/ci.yml`) runs, in order: install → format:check → lint → typecheck → test →
build, then a second job applies Prisma migrations against a real Postgres service and runs
`test:e2e`.

## Architecture

### API (`apps/api/src`)

Every module follows **controller → service → domain (pure functions) → Prisma**, under
`modules/<feature>/`. `app.module.ts` registers two global providers for every route:

- `AuthGuard` (`APP_GUARD`) — requires `Authorization: Bearer <jwt>` unless the handler is
  decorated `@Public()`. Verifies HS256 + `exp`, attaches `{ userId, email, familyId }` to
  `request.user`.
- `ApiExceptionFilter` (`APP_FILTER`) — converts every thrown error (including `ApiError` and
  Prisma `P2025`/`P2002`) into one JSON envelope: `{ error: { code, message, details, requestId } }`.

Conventions enforced across every module (see `docs/BACKEND.md` for full detail):

- **Ownership**: every query filters `{ id, userId }`. A resource owned by another user is
  indistinguishable from a missing one — both return `404 NOT_FOUND`. No endpoint accepts an
  owner override.
- **Validation**: controllers call `parseInput(schema, body)` / `parseUuid(param)` from
  `common/zod.ts`. Zod failures always become `422 VALIDATION_ERROR` with `details.issues[]`
  (never a raw `400`). `ApiError` helpers (`notFound`, `conflict`, `unprocessable`,
  `validationError`) in `common/api-error.ts` build the rest of the documented error codes
  (`API_ERROR_CODES` in `packages/contracts/src/common.ts`).
- **Money**: stored as `Decimal(18,2)` VND; `common/money.ts` converts to integer cents for
  arithmetic and back to two-decimal strings for DTOs. Money crosses every API/contract boundary
  as a decimal string (`"5000000.00"`), never a JS float. Only `VND` is accepted (`parseInput`
  rejects any other `currency` field by default).
- **Dates**: date-only fields (`YYYY-MM-DD`) are computed in the user's IANA timezone via
  `common/date.ts` (`dateOnlyToUtc`, `formatDateOnly`, `todayInTimeZone`,
  `currentMonthBoundsInTimeZone`); event timestamps are `timestamptz`, serialized ISO-8601.
  Pure calendar/recurrence math (no Nest/Prisma imports) lives under `domain/dates` and
  `domain/forecast` — put new date/number crunching there, not in services, so it stays unit
  testable in isolation.
- **Pagination**: `page` (default 1) + `pageSize` (capped at `MAX_PAGE_SIZE`), response
  `meta { page, pageSize, total, totalPages }`.
- **Activity log**: mutating services write to `activity_logs` via `ActivityService` inside the
  same DB transaction as the mutation.

Auth/session model (`modules/auth`): short-lived HS256 access JWT returned in the response body
(never cookied) + an opaque refresh token, SHA-256 hashed at rest, delivered as an HttpOnly cookie
scoped to `/api/v1/auth` and rotated on every `POST /auth/refresh` (reuse of a revoked token
revokes its entire token family). Registration seeds 15 default categories in the same transaction
as user creation.

Modules currently wired in `app.module.ts`: `auth`, `categories`, `accounts`, `transactions`,
`transfers`, `budgets`, `daily-budget`, `events`, `event-drafts`, `shopping`, `annual-goals`,
`savings-goals`, `recurring-transactions`, `notifications` (D14 in-app + D21 Web Push/Email/Zalo
fan-out, 5-min scheduler), `email-digest` (Milo Email Digest, generic copy + deep link only —
BR-39), `attachments`, `activity`, `reporting`, `ai` (Milo chat/tools/proposals), `health`.
`calendar-sync` is imported by `auth`, not `app.module.ts` (events already imports auth): at boot
and every 24 h it adds each user's Vietnamese holidays (D20 catalog + planner extras) and
"Sinh nhật của bạn" (from `users.birth_date`) for the next 365 days, keyed by `events.holiday_key`.
A user-deleted event keeps its key, so it is never re-added. Registration and birth-date changes
also trigger it; under `NODE_ENV=test` only the explicit calls run.
Milo's final LLM answer goes through `domain/assistant/answer-verifier.ts` before it is sent: every
VND amount must appear in that turn's tool results or the user's own message, the answer must not
claim Milo saved or changed anything (only proposals do), and it must not leak tool names or JSON.
A failing answer gets one correction round, then the tool's deterministic text or the `rules`
fallback replaces it. Percentages are checked too (as returned, or rounded to one decimal), and the
exact sum or difference of two tool amounts is allowed. A new tool whose figures users should see must
return them in its `content`/`fallbackText`/`uiPayload` (percentages under a `…Percent` key), or
correct answers get replaced. The correction round is skipped when Groq reports too few tokens left.
In chat an amount must also belong to the wallet, category or fund its clause names
(`ENTITY_AMOUNT_MISMATCH`): names are read from `NAME_KEYS` fields of the tool's JSON `content`.
Routing: `vn-intent-router.ts` keywords, then the previous turn's `domains`; only a message still on
`general` costs one small call (`intent-classifier.ts`, no tools, 3 s, Cloudflare first), whose failure
keeps the default tools. `spans.routerSource`/`routerMs` say which step decided.
`domain/assistant/ai-eval-gate.spec.ts` guards all of this in `pnpm test` with a hostile fake model.
Each turn stores `llmCalls`, `promptTokens`, `completionTokens`, `estimatedNeurons`, `fallbackChain`,
`skippedProviders`, `fallbackReason`, `verification`, `spans` (timings, parallel and deduped tool
calls, `abortedBy`) and `requestId` in `ai_messages.metadata` and logs one PII-free `milo_turn` line.
Money moves (`tools/propose-money-moves.ts`: transfer, savings contribution/withdrawal, refund) are L2
proposals. A message `detectUnsupportedWriteIntent` reads as one of them is offered only the matching
tool, never `propose_transaction(s)`; wallets must match by name (no default), and without an LLM the
rules fallback still points to the page. Deleting and editing records stay unsupported.
Turn runtime (`ai-orchestrator.service.ts` + `agent-loop.ts`): the user's message is saved before the
LLM runs. The prompt gets up to 6 earlier messages (~600 tokens, `domain/assistant/conversation-history.ts`),
defanged and never evidence for the verifier; a follow-up inherits the previous turn's `domains`. One
`AbortSignal` runs from the controller to `fetch`: it fires when the client leaves (the response's
`close`, not the request's; the answer and its proposals are dropped) or after `AI_TURN_TIMEOUT_MS`
(the last tool's text or `rules` answers). Aborts never count against a provider. Two or more L0 calls
run in parallel; any L1/L2 call keeps the batch sequential, and L2 ends the turn. A repeated call gets a
short note instead of a second run. All P0 findings of `docs/ai-architecture-audit` are fixed.
Every gateway request carries a `feature` (logged). The five AI endpoints share one per-user rate limit
(`aiRateLimitRules`). What is sent to the LLM is disclosed in `features/milo-chat/AiPrivacyNotice.tsx`
(`/assistant` banner, Settings → Bảo mật): update it when a prompt starts sending new data, and never
put database ids in a prompt.
`LlmGatewayService` tries providers in `LLM_FALLBACK_ORDER`; `ProviderCircuitBreaker` (in memory) skips
one that is cooling down (429, daily quota, rejected key, repeated 5xx/timeout). Tool schemas go out
through `compactToolSchema`: limits the server re-checks are not sent to the model. Optional calls
(titles, routing) skip a provider that reported fewer than 3,000 tokens left within the last minute.
A proposal repeated with the same request id and payload returns the PENDING one instead of a new row.
`ConversationTitleService` names a conversation after its first saved turn, unawaited: Requesty first,
then the cascade. Requesty retains requests for 30 days, so it gets only the user's messages with
amounts hidden, and it stays out of the default chat cascade. Until a title exists (or in `rules`
mode) the API returns the user's first message as the title and leaves `ai_conversations.title` null.
Milo's memory (`ai_memories`, `/ai/memories`, "Ghi nhớ" on `/assistant`) is written only by the user's
own form or an approved `create_memory` proposal, never inferred from chat. At most 8 memories enter the
prompt, inside `<user_memory>`; above 8 they are ranked by Cloudflare embeddings + pgvector (cosine
distance ≤ 0.55, related `RULE`s kept), or by keywords when embeddings are unavailable. `embedding` is a
`vector` column: raw SQL only. A memory past `expires_at` counts as gone and the notification clean-up
deletes it. Card numbers, citizen ids, passwords, PINs and OTPs are refused (`MEMORY_SENSITIVE_DATA`).
A `RULE` such as "ăn uống trừ MoMo" sets the default wallet of a drafted expense; it is parsed from the
text on read (`default-account-rule.ts`), so there is no column for it. A wallet the user names that
does not exist becomes `accountMatchWarning` on the proposal card.
**`docs/BACKEND.md` lists several of these as "deferred" — that doc is stale; trust
`apps/api/src/modules/*` and `apps/api/prisma/schema.prisma` over the prose docs for what is
actually implemented. `report_next_phase.md` §10 tracks the next-phase rollout status.**

### Web (`apps/web/src`)

- `app/` — router/providers; `features/<name>/` — per-feature pages, hooks, schemas
  (mirrors the API's module names: `auth`, `budget`, `calendar`, `shopping`, `goals`, `dashboard`,
  `assistant`, `milo`).
- `lib/api-client.ts` — thin fetch wrapper. Access token kept in memory only; requests always send
  `credentials: 'include'` so the refresh cookie travels; a `401` triggers one
  `POST /auth/refresh` retry before giving up and calling `onAuthFailure` listeners.
  `getApiErrorMessage()` maps `API_ERROR_CODES` to user-facing **Vietnamese** copy — add new codes
  there, don't surface raw server messages.
- `lib/runtime-mode.ts` — `USE_PREVIEW_STORES` is `true` only under Vitest (`import.meta.env.MODE
=== 'test'`); in that mode features fall back to deterministic localStorage-backed preview/demo
  stores (e.g. `features/auth/demo-auth.ts`) instead of the real API, so component tests don't need
  a running backend. Dev/build/preview always talk to the NestJS API.
- Design tokens are centralized in `styles/index.css` (Tailwind v4 `@theme`) per
  `docs/DESIGN_SYSTEM.md` — no ad hoc colors/radii/shadows/font sizes in components.
- Appearance (light/dark/system + accent preset) belongs to the account (`user.appearance`, saved with
  `PATCH /users/me`). `lib/appearance.ts` paints it through `data-theme`/`data-accent` on `<html>`;
  its localStorage copy only lets the inline script in `index.html` avoid a flash. Money, state and
  chart colors never follow the accent (palette rules: `DESIGN.md`).
- The UI is bilingual (Vietnamese default, English). Every UI string goes through `tr()` from
  `lib/i18n` with the Vietnamese text as key; add its English to `lib/i18n/en.ts`
  (`i18n.test.ts` fails otherwise). The choice is per browser and applies on reload, so label tables
  may call `tr()` at module level. Milo, emails, notifications and server data stay Vietnamese.

### Shared contracts (`packages/contracts/src`)

One file per domain (`auth.ts`, `accounts.ts`, `transactions.ts`, `budgets.ts`, `events.ts`,
`shopping.ts`, `goals.ts`, `recurring.ts`, `transfers.ts`, `reporting.ts`, `activity.ts`,
`assistant.ts`), plus `common.ts` (error envelope, `API_ERROR_CODES`, pagination), `money.ts`,
`dates.ts`, `constants.ts`. Both apps import this package for request/response schemas and DTO
types — when an endpoint's shape changes, change it here first, then the API handler, then the web
caller; `pnpm --filter @finmate/contracts build` must succeed before API/web typecheck (the
`typecheck`/`build`/`test` root scripts already sequence this).

### Database

`apps/api/prisma/schema.prisma` + `apps/api/prisma/migrations/`. snake_case tables/columns; money
columns `DECIMAL(18,2)`; `pg_trgm` extension enabled for search indexes. Workflow: edit
`schema.prisma`, run `pnpm --filter @finmate/api exec prisma migrate dev --name <name>` against a
local dev database, commit the generated migration folder, apply elsewhere with
`pnpm db:migrate:deploy`. Migrations also carry hand-written SQL that Prisma 6 can't express in the
schema — composite `(id, user_id)` ownership FKs and partial indexes (e.g.
`events_user_holiday_key_active_uq`) — so `prisma migrate diff` always lists them as drift and a
generated migration will try to drop them: review every generated migration and delete those
DROP statements. The database needs the `vector` extension (pgvector): `docker/db` builds it for
`pnpm db:up`, CI uses `pgvector/pgvector:pg16`, Neon has it.

## Documentation map

`docs/` holds the approved product/engineering specs — read the relevant one before changing
behavior it governs, but verify against actual code for anything about _current implementation
status_ (see the stale-docs note above):

| Document                      | Contents                                                                                                        |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `docs/PRD.md`                 | Product requirements, numbered decisions (D1–D16), formulas, business rules                                     |
| `docs/SYSTEM_ARCHITECTURE.md` | Module design, security, jobs, infrastructure, ADRs                                                             |
| `docs/DATABASE_DESIGN.md`     | Full target schema, ERD, constraints, indexes, retention                                                        |
| `docs/API_SPECIFICATION.md`   | REST contract under `/api/v1`, error codes, examples                                                            |
| `docs/DESIGN_SYSTEM.md`       | Tokens, components, shell layout, screen specs                                                                  |
| `docs/DEVELOPMENT_ROADMAP.md` | Increment plan, testing matrix, worked examples                                                                 |
| `docs/BACKEND.md`             | Narrative "what's actually built" guide — cross-check against the code before trusting its scope/deferred lists |
| `docs/DEPLOYMENT.md`          | Free-tier production runbook (Cloudflare Pages + Render + Neon), in Vietnamese                                  |

## Environment variables

See `.env.example`. Required at API boot (fails fast if missing/invalid): `DATABASE_URL`,
`JWT_ACCESS_SECRET` (≥32 chars), `WEB_ORIGIN`. `COOKIE_SECURE=true` is required in production
(HTTPS). `GROQ_CLOUD_API_KEY`/`CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID`/`MISTRAL_API_KEY`/
`GEMINI_API_KEY`/`OPENROUTER_API_KEY`/`REQUESTY_API_KEY` (+ `REQUESTY_MODEL`) are optional and consumed by
the Milo AI agent's `LlmGatewayService` (`apps/api/src/modules/ai/llm/`) — absent, it falls
straight to the deterministic `rules` parser. `GROQ_MODEL` (default `openai/gpt-oss-120b`),
`GEMINI_MODEL` (default `gemini-3.5-flash-lite`; `gemini-2.5-flash` is closed to new keys) and
`OPENROUTER_MODEL` (default `openai/gpt-oss-120b:free`) pin model names, since free-tier lineups
change over time; so do `CLOUDFLARE_CHAT_MODEL`, `CLOUDFLARE_EMBEDDING_MODEL`, `MISTRAL_MODEL` and
`CLOUDFLARE_REASONING_MODEL` (eval only). Cloudflare is called directly, never through an AI Gateway
with logging or caching; `MISTRAL_API_KEY` is for chat only, never Mistral OCR. `LLM_FALLBACK_ORDER`
(default `groq,cloudflare,mistral,gemini,openrouter,rules`) orders the cascade; production should use
`groq,cloudflare,rules`, because the other free tiers may train on what they receive.
`MILO_LLM_PROVIDER` (`auto`, a provider name or `rules`, default `auto`) forces a single step instead
of that cascade (e2e tests force
`rules`: deleting the API keys from `process.env` is not enough, `ConfigModule` reloads them from
`.env`); `MILO_LLM_TIMEOUT_MS` (default `12000`) bounds each provider call and `AI_TURN_TIMEOUT_MS`
(default `25000`, max `30000`) a whole chat turn. Notification channels
are off unless enabled server-side: `NOTIFY_WEB_PUSH_ENABLED` + `VAPID_*`, `NOTIFY_EMAIL_ENABLED` +
`EMAIL_PROVIDER` (`resend` works; `smtp` reports the provider as unavailable) + `EMAIL_FROM` +
`RESEND_API_KEY`, `NOTIFY_ZALO_ENABLED` + `ZALO_*` (not functional yet: the link step calls the OA
token endpoint, which returns no Zalo user id, and ZNS sending is unimplemented — both fail as
provider-unavailable); when a channel is off the UI shows "Chưa khả dụng".
`SCHEDULER_INTERVAL_MINUTES` (optional, must divide 60) sets the notification + Email Digest
scheduler tick (default 5 / 15 min) and the event-reminder look-back; production on Neon Free uses 20
so the database can scale to zero (`docs/DEPLOYMENT.md`). `AGENT_PROVIDER`/
`AGENT_TIMEOUT_MS` and the transcription settings in `.env` are for the not-yet-built capture/draft
assistant module, not Milo — never expose any of these as `VITE_*` or ship them to the browser.
