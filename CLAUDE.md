# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

FinMate (repo historically called CoupleOS in the README) — a private financial-and-life planning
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
`transfers`, `budgets`, `events`, `shopping`, `annual-goals`, `savings-goals`,
`recurring-transactions`, `activity`, `reporting`, `health`. **`docs/BACKEND.md` lists several of
these (budgets, annual/savings goals, recurring transactions, reporting/dashboard/forecast) as
"deferred" — that doc is stale; trust `apps/api/src/modules/*` and `apps/api/prisma/schema.prisma`
over the prose docs for what is actually implemented.**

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
- The UI language is Vietnamese.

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
`pnpm db:migrate:deploy`.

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

## Environment variables

See `.env.example`. Required at API boot (fails fast if missing/invalid): `DATABASE_URL`,
`JWT_ACCESS_SECRET` (≥32 chars), `WEB_ORIGIN`. `COOKIE_SECURE=true` is required in production
(HTTPS). `GROQ_CLOUD_API_KEY`/`GEMINI_API_KEY` are optional and consumed by the Milo AI agent's
`LlmGatewayService` (`apps/api/src/modules/ai/llm/`) — absent, it falls straight to the
deterministic `rules` parser. `GROQ_MODEL` (default `openai/gpt-oss-120b`) and `GROQ_FAST_MODEL`
(default `openai/gpt-oss-20b`, tried as a second Groq attempt before Gemini/rules) pin the Groq
model names, since Groq's free/developer tier lineup changes over time. `MILO_LLM_PROVIDER`
(`auto|groq|gemini|rules`, default `auto`) forces a single step of that cascade instead of the
normal Groq → Gemini → Groq (fast) → rules fallback; `MILO_LLM_TIMEOUT_MS` (default `12000`) bounds
each provider call. `AGENT_PROVIDER`/`AGENT_TIMEOUT_MS` and the
transcription settings in `.env` are for the not-yet-built capture/draft assistant module, not
Milo — never expose any of these as `VITE_*` or ship them to the browser.
