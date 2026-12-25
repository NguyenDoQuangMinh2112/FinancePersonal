# FinMate

A personal finance and life planning web app for Vietnamese users. It keeps spending, budgets, savings goals and upcoming events in one place, so a trip or a holiday shows up in the plan before it shows up in the bank balance.

Users can fill in forms or type a sentence such as "ăn trưa 30k, uống nước 35k" to **Milo**, the built-in AI assistant. Milo drafts the entries; nothing is written until the user presses Save.

**Live app:** <https://finmate-1mr.pages.dev> (free-tier hosting, so the first request can be slow and the deployed version can be older than this branch)

![Dashboard with the remaining budget, income, spending, savings and upcoming events](./docs/images/dashboard.png)

<table>
  <tr>
    <td><img src="./docs/images/milo.png" alt="Milo splits one sentence into two expenses and waits for the user to save each one" /></td>
    <td><img src="./docs/images/calendar.png" alt="Calendar with holidays, planned events and their expected cost" /></td>
  </tr>
  <tr>
    <td>Milo splits one sentence into two entries and waits for approval</td>
    <td>Calendar with holidays and the expected cost of each event</td>
  </tr>
</table>

The interface is in Vietnamese. All figures in the screenshots are sample data.

## What it does

- **Money:** accounts, transactions, transfers, monthly budgets, a daily allowance and recurring transactions
- **Planning:** calendar with Vietnamese solar and lunar holidays, a shopping planner, savings goals and annual goals
- **Insight:** monthly and yearly reports with Excel and PDF export, a forecast and an activity log
- **Milo:** answers questions about the user's own data and drafts transactions, events and memories for approval
- **Notifications:** in-app, Web Push and email, plus an email digest

## Architecture

```mermaid
flowchart LR
  Web["Web app<br/>React 19 + Vite"] -->|"REST + SSE"| API["API<br/>NestJS 11"]
  Contracts["@finmate/contracts<br/>Zod schemas"] -.-> Web
  Contracts -.-> API
  API --> DB[("PostgreSQL 16<br/>+ pgvector")]
  API --> Gateway["LLM gateway"]
  Gateway --> Providers["Groq, Cloudflare, Mistral,<br/>Gemini, OpenRouter"]
  Gateway -->|"all unavailable"| Rules["Rules parser<br/>no LLM"]
```

Every API module follows controller → service → pure domain functions → Prisma. Request and response shapes live once in `packages/contracts`, and both apps import them.

| Layer    | Technology                                                                                       |
| -------- | ------------------------------------------------------------------------------------------------ |
| Web      | React 19, Vite 7, Tailwind CSS 4, shadcn/ui, TanStack Query, React Router, Recharts              |
| API      | Node.js 22, NestJS 11, Prisma 6, Zod 4                                                           |
| Database | PostgreSQL 16 with pgvector and pg_trgm                                                          |
| Tooling  | pnpm workspaces, strict TypeScript, Vitest, ESLint, Prettier, Docker Compose, GitHub Actions     |
| Hosting  | Cloudflare Pages, Render and Neon, all on free tiers ([runbook, Vietnamese](docs/DEPLOYMENT.md)) |

## How Milo handles a message

Milo is one agent that calls tools, not a group of agents. Each turn is limited to 8 available tools, 4 rounds of tool calls and 25 seconds, and stops when the user leaves the page.

```mermaid
flowchart TD
  M["User message"] --> P["Code reads dates and amounts"]
  P --> R["Router picks up to 8 tools:<br/>keywords first, a small LLM call only for vague messages"]
  R --> L["LLM chooses tools and arguments"]
  L --> T["Tools query data for the signed-in user"]
  T --> L
  L --> V{"Answer verifier"}
  V -->|"fails"| C["One correction round,<br/>then a deterministic answer"]
  V -->|"passes"| A["Answer"]
  T --> Q["Proposal card"]
  Q -->|"user presses Save"| S["Written to the database"]
```

## Engineering decisions

| Decision                             | Reason                                                                                                                                          | Code                                                                           |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| The AI proposes, the user approves   | A wrong guess must never change someone's records. Milo has no tool that writes directly, and a proposal expires after 15 minutes.              | [proposal.service.ts](apps/api/src/modules/ai/proposal.service.ts)             |
| Code does the arithmetic             | Totals and relative dates are computed in TypeScript or SQL. The LLM only explains them.                                                        | [agent-loop.ts](apps/api/src/modules/ai/agent-loop.ts)                         |
| Answers are checked before sending   | Each VND amount must come from a tool result or the user's message, and the answer may not claim that something was saved.                      | [answer-verifier.ts](apps/api/src/domain/assistant/answer-verifier.ts)         |
| LLM providers are replaceable        | Free tiers run out. The gateway skips a provider that is failing or out of quota, and a rules parser still handles common requests without one. | [llm-gateway.service.ts](apps/api/src/modules/ai/llm/llm-gateway.service.ts)   |
| The user id comes from the token     | Tools never accept a user id from the model. Another user's record returns the same `404` as a missing one.                                     | [phase-c-isolation.spec.ts](apps/api/src/modules/ai/phase-c-isolation.spec.ts) |
| Memory needs consent                 | Milo remembers only what the user typed into the memory form or approved.                                                                       | [vn-memory-request.ts](apps/api/src/domain/assistant/vn-memory-request.ts)     |
| Money is never a floating-point type | Stored as `Decimal(18,2)`, calculated as integers and sent as decimal strings such as `"5000000.00"`.                                           | [money.ts](apps/api/src/common/money.ts)                                       |
| Refresh tokens rotate                | Short-lived access tokens stay in memory. Reusing an old refresh token revokes its whole token family.                                          | [modules/auth](apps/api/src/modules/auth)                                      |

## Run it

You need Node.js 22 or newer, pnpm 10 and Docker with Compose v2.

### Everything in Docker

```bash
cp .env.example .env
docker compose up -d --build
```

Open <http://localhost:8080> and register an account. The API container applies the database migrations when it starts. Stop with `docker compose down`; adding `-v` also deletes the local data.

### Local development

```bash
pnpm install
cp .env.example .env          # in DATABASE_URL, change host "db" to "localhost"
pnpm db:up                    # PostgreSQL with pgvector, in Docker
pnpm --filter @finmate/contracts build
pnpm db:generate
pnpm db:migrate:deploy
pnpm dev:api                  # http://localhost:3000/api/v1
pnpm dev:web                  # http://localhost:5173, in a second terminal
```

If port 5432 is taken, set `POSTGRES_PORT` in `.env` and use the same port in `DATABASE_URL`.

### Configuration

[`.env.example`](.env.example) describes every variable. The API refuses to start without `DATABASE_URL`, `JWT_ACCESS_SECRET` (at least 32 characters) and `WEB_ORIGIN`. Replace the sample secret and set `COOKIE_SECURE=true` for anything public.

LLM keys are optional. Without one, Milo runs on the rules parser. Web Push and email are off until they are enabled on the server.

## Tests and CI

| Command          | What it covers                                                                    |
| ---------------- | --------------------------------------------------------------------------------- |
| `pnpm test`      | Unit and component tests for contracts, API and web; no database needed           |
| `pnpm test:e2e`  | API tests against a real PostgreSQL; needs `DATABASE_URL` with migrations applied |
| `pnpm typecheck` | TypeScript in every package                                                       |
| `pnpm lint`      | ESLint                                                                            |
| `pnpm build`     | Contracts, API and web, in that order                                             |

Automated tests never call a real LLM: they use mocks or the rules parser. [ai-eval-gate.spec.ts](apps/api/src/domain/assistant/ai-eval-gate.spec.ts) puts a hostile fake model behind Milo and fails the build if an amount, a wallet or an approval step goes wrong. A separate 35-case script, `pnpm --filter @finmate/api eval:llm`, compares real providers. It uses their quota, so it is run by hand.

[CI](.github/workflows/ci.yml) runs formatting, lint, types, unit tests and the build, then migrations and e2e tests on PostgreSQL. Pushes to `main` also build both Docker images.

## Repository layout

```text
apps/api             NestJS API
  prisma/            schema and migrations
  src/domain/        pure date, money, forecast and assistant logic
  src/modules/       one folder per feature
  test/              e2e tests
apps/web             React app
  src/features/      one folder per feature
  src/styles/        design tokens
packages/contracts   Zod schemas and types shared by both apps
docs                 product and engineering documents
```

## Known limits

- Milo sees at most the last 6 messages of a conversation (about 600 tokens), so it loses track of older ones.
- A sentence with several different requests is only partly handled. Several expenses in one sentence do work.
- Milo can explain savings goals but cannot propose a new one yet.
- Milo sends messages and related financial data to third-party LLM providers, and the app says so. Some free tiers may train on that data; the [runbook](docs/DEPLOYMENT.md) limits production to Groq and Cloudflare.
- The LLM evaluation set is small and does not measure quality on real user conversations.
- Zalo notifications are not functional.

## Documentation

- [Product requirements](docs/PRD.md)
- [System architecture](docs/SYSTEM_ARCHITECTURE.md), [database design](docs/DATABASE_DESIGN.md) and [API specification](docs/API_SPECIFICATION.md)
- [AI architecture audit](docs/ai-architecture-audit/EXECUTIVE_SUMMARY.md): how Milo works today, its gaps and the roadmap (Vietnamese)
- [Design guide](DESIGN.md)
- [Deployment runbook](docs/DEPLOYMENT.md) (Vietnamese)

Some of these were written before the code. When they disagree, trust the code and the Prisma schema.
