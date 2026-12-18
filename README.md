# CoupleOS

A private financial-and-life planning workspace for two people sharing one Couple Space: transactions, budgets, accounts, savings, annual goals, calendar events, shopping planning, recurring transactions, reports, forecast and a shared dashboard.

> **Status:** Increment 0 (Foundation & tooling) complete. **Dashboard UI preview** (Vietnamese UI, D16 reference) is built with isolated demo data ahead of Increment 1 (Authentication & profile), which is next.
> Approved product and engineering docs live in [`docs/`](./docs).

## Documentation

| Document                                             | Contents                                                         |
| ---------------------------------------------------- | ---------------------------------------------------------------- |
| [PRD](./docs/PRD.md)                                 | Product requirements, decisions D1–D16, formulas, business rules |
| [System Architecture](./docs/SYSTEM_ARCHITECTURE.md) | Module design, security, jobs, infrastructure, ADRs              |
| [Database Design](./docs/DATABASE_DESIGN.md)         | Schema, ERD, constraints, indexes, retention                     |
| [API Specification](./docs/API_SPECIFICATION.md)     | REST contract under `/api/v1`, error codes, examples             |
| [Design System](./docs/DESIGN_SYSTEM.md)             | Tokens, components, shell layout, 15 screen specs                |
| [Development Roadmap](./docs/DEVELOPMENT_ROADMAP.md) | 15 increments (0–14), testing matrix, worked examples, DoD       |

## Stack

- **Monorepo:** pnpm workspaces, TypeScript strict
- **API (`apps/api`):** Node.js 22, NestJS 11, Prisma 6, PostgreSQL 16, Zod 4
- **Web (`apps/web`):** React 19, Vite 7, Tailwind CSS 4, shadcn/ui (Radix), TanStack Query, React Router, Recharts, React Hook Form, Lucide
- **Shared contracts (`packages/contracts`):** Zod primitives, constants and inferred types used by both apps
- **Infrastructure:** Docker Compose (`db`, `api`, `web` with Nginx), GitHub Actions CI

## Prerequisites

- Node.js 22.x
- pnpm 10.x (`npm install -g pnpm@10.34.10` if not installed)
- Docker with Compose v2 (for the full stack or the database)

## Quick start (Docker Compose)

```bash
cp .env.example .env      # adjust secrets for anything beyond local development
docker compose up -d --build
```

- Web app (SPA + `/api` proxy): <http://localhost:8080>
- Health check through the proxy: <http://localhost:8080/api/v1/health> → `{"status":"ok","db":"up","storage":"writable","version":"0.1.0"}`
- API is internal-only on port `3000`; PostgreSQL is exposed on `${POSTGRES_PORT:-5432}` for tooling.
- On start the API container runs `prisma migrate deploy`, then `node apps/api/dist/main.js`.
- Data persists in the `pgdata` and `uploads` volumes. Stop with `docker compose down` (add `-v` to wipe local data).

> If the API logs a database authentication error, verify `DATABASE_URL` in `.env` points at host `db` for Compose. If port 5432 is already used by a local PostgreSQL service, set `POSTGRES_PORT=55432` in `.env` for the host mapping (the API still reaches `db:5432` inside the network).

## Local development (without building containers)

```bash
pnpm install
pnpm db:generate
cp .env.example .env       # set DATABASE_URL to use host localhost instead of db
pnpm db:up                 # starts only PostgreSQL in Docker
pnpm dev:api               # NestJS watch mode on http://localhost:3000
pnpm dev:web               # Vite dev server on http://localhost:5173 (proxies /api to :3000)
```

Run migrations: `pnpm db:migrate:deploy`.

### Dashboard UI preview

`pnpm dev:web` serves the Dashboard preview at <http://localhost:5173/dashboard> (the root path redirects there). It renders the D16 reference layout — navy sidebar, hero banner, pastel KPI cards, finance chart (12/6/3-month range plus a table alternative), upcoming events, annual goal, category donut, shopping plan and spending alert — from typed demo data isolated in `apps/web/src/features/dashboard/demo-data.ts`. No API or database is needed to view it; each card is wired to real endpoints as its module lands.

## Root scripts

| Script                         | Purpose                                                                 |
| ------------------------------ | ----------------------------------------------------------------------- |
| `pnpm build`                   | Build contracts, API and web (topological order)                        |
| `pnpm typecheck`               | Build contracts, generate Prisma client, typecheck all packages         |
| `pnpm test`                    | Unit tests for contracts, API and web (no database required)            |
| `pnpm test:e2e`                | API e2e tests (requires `DATABASE_URL` pointing to a migrated database) |
| `pnpm lint`                    | ESLint across the monorepo                                              |
| `pnpm format` / `format:check` | Prettier write / check                                                  |
| `pnpm db:generate`             | `prisma generate`                                                       |
| `pnpm db:migrate:deploy`       | Apply committed migrations                                              |
| `pnpm dev:api` / `dev:web`     | Local dev servers                                                       |
| `pnpm stack:up` / `stack:down` | Docker Compose full stack                                               |
| `pnpm db:up` / `db:down`       | Start / stop only the database container                                |

## Repository layout

```text
coupleos/
├─ apps/
│  ├─ api/
│  │  ├─ prisma/                # schema.prisma, migrations/, seed.ts (dev only, later)
│  │  ├─ src/
│  │  │  ├─ config/             # Zod env validation
│  │  │  ├─ infrastructure/     # prisma, storage adapters
│  │  │  ├─ modules/            # feature modules (health now; auth, spaces, ... next)
│  │  │  ├─ common/             # guards, filters, pipes, decorators (later)
│  │  │  ├─ domain/             # pure finance/date functions (later, no Nest/Prisma imports)
│  │  │  ├─ jobs/               # schedulers (later)
│  │  │  ├─ app.module.ts
│  │  │  └─ main.ts
│  │  ├─ test/                  # e2e specs
│  │  ├─ Dockerfile
│  │  └─ package.json
│  └─ web/
│     ├─ src/
│     │  ├─ app/                # root component; router and providers (next)
│     │  ├─ components/ui/      # shadcn/ui components
│     │  ├─ components/layout/  # AppShell, Sidebar, Topbar (later)
│     │  ├─ components/shared/  # MoneyText, DataTable, EmptyState (later)
│     │  ├─ features/           # per-module api hooks, forms, pages, components (later)
│     │  ├─ lib/                # utils, query client, api client, format (later)
│     │  ├─ styles/index.css    # Tailwind v4 + CoupleOS design tokens
│     │  └─ test/               # Vitest setup
│     ├─ nginx.conf
│     ├─ Dockerfile
│     └─ components.json        # shadcn/ui config
├─ packages/
│  └─ contracts/                # shared Zod primitives, constants, types (src + test)
├─ docs/                        # approved planning documents
├─ .github/workflows/ci.yml
├─ docker-compose.yml
├─ .env.example
├─ pnpm-workspace.yaml
└─ tsconfig.base.json
```

### Conventions

- **Money** crosses every boundary as a decimal string (`"5000000.00"`); shared schemas validate shape only and never use JS floating-point arithmetic. Server-side Decimal arithmetic arrives with the ledger modules.
- **Dates** are `YYYY-MM-DD` (`dateOnlySchema`), **months** are `YYYY-MM` (`monthSchema`), **scopes** are `SHARED | PERSONAL_A | PERSONAL_B` (`scopeSchema`), read filters add `COMBINED` (`scopeFilterSchema`).
- **Feature code** lives in `apps/api/src/modules/<feature>` (controller → service → domain/pure functions → Prisma) and `apps/web/src/features/<feature>`.
- **Design tokens** are defined once in `apps/web/src/styles/index.css` from `docs/DESIGN_SYSTEM.md`; no arbitrary colors, radii, shadows or font sizes.
- **Tests:** Vitest everywhere; API tests use `unplugin-swc` for Nest decorator metadata. Domain formulas are unit-tested with exact decimal strings; financial mutations get integration tests against PostgreSQL.

## Environment variables

See [`.env.example`](./.env.example). Required by the API at boot: `DATABASE_URL`, `JWT_ACCESS_SECRET` (≥ 32 chars), `WEB_ORIGIN`; `COOKIE_SECURE=true` in production (HTTPS). Defaults exist for `PORT=3000`, `ACCESS_TOKEN_TTL=15m`, `REFRESH_TOKEN_TTL_DAYS=30`, `REFRESH_COOKIE_NAME=coupleos_rt`, `UPLOAD_DIR=./uploads`, `MAX_UPLOAD_BYTES=5242880`, `LOG_LEVEL=info`, `SEED_DEMO_DATA=false`. Compose also reads `POSTGRES_*`, `WEB_PORT`, `NODE_ENV`.

## Health endpoint

`GET /api/v1/health` (public) returns:

```json
{ "status": "ok", "db": "up", "storage": "writable", "version": "0.1.0" }
```

It returns `503` with `"status": "degraded"` when the database probe or storage write probe fails, and never exposes secrets, stack traces or financial data.

## CI

`.github/workflows/ci.yml` runs on pushes to `main` and pull requests:

1. **Quality:** `pnpm install --frozen-lockfile` → format check → lint → typecheck → unit tests → build.
2. **Integration:** PostgreSQL 16 service → `prisma migrate deploy` → API e2e tests (`pnpm test:e2e`).
3. **Docker:** on pushes, validates Compose config and builds both images.
