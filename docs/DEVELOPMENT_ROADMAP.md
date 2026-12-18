# CoupleOS — Development Roadmap

> **Status:** Approved · **Version:** 1.0 · **Date:** 2026-12-18
> **Current stage:** Phases 1–3 approved (2026-12-18). **Increment 0 (Foundation & tooling) complete.** D16 reference supplied 2026-12-18: Vietnamese UI confirmed; **Dashboard UI preview** (isolated demo data) is built ahead of Increment 1 so the design can be reviewed early. Increment 1 (Authentication & profile) is next.
> **Companion documents:** [PRD.md](./PRD.md) · [SYSTEM_ARCHITECTURE.md](./SYSTEM_ARCHITECTURE.md) · [DATABASE_DESIGN.md](./DATABASE_DESIGN.md) · [API_SPECIFICATION.md](./API_SPECIFICATION.md) · [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md)

---

## 1. Delivery Strategy

- **Vertical increments:** every increment ships database changes, API, UI, tests and seed updates for a usable slice. No "all backend first" phase.
- **Strict gate per increment:** code review checklist, lint/typecheck, unit + integration tests, relevant Playwright smoke, manual UX check at 375/768/1280/1440. An increment is not done until its exit criteria pass.
- **Dependency-adjusted order:** accounts precede transactions because a transaction needs a funding account; the Dashboard shell lands early and its cards activate as modules are completed, then is finalized after Forecast.
- **Tests written with the slice:** domain formulas are test-first; financial mutations get integration tests against real PostgreSQL; critical browser flows get Playwright specs.
- **No scope creep:** items in PRD §11 stay out of v1 unless the approval gate changes them.
- **Estimates** are indicative focused engineering effort (backend + frontend + tests + docs) for one engineer familiar with the stack; two engineers can parallelize frontend/backend and some modules. They exclude waiting for approvals, reference-image pixel polish and infrastructure access delays.

### Current gate status

| Phase                  | Deliverable                                                                                                                                    | Status                                                       |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| 1 Product Analysis     | [PRD.md](./PRD.md)                                                                                                                             | ✅ Approved (v1.0, 2026-12-18)                              |
| 2 Architecture         | [SYSTEM_ARCHITECTURE.md](./SYSTEM_ARCHITECTURE.md), [DATABASE_DESIGN.md](./DATABASE_DESIGN.md), [API_SPECIFICATION.md](./API_SPECIFICATION.md) | ✅ Approved (v1.0, 2026-12-18)                              |
| 3 UI/UX Design         | [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) (tokens, components, 15 screen specs + auth/onboarding)                                                 | ✅ Approved (v1.0; D16 reference supplied 2026-12-18)       |
| 4 Implementation       | Monorepo scaffold (Increment 0)                                                                                                                | 🟡 In progress — Increment 0 complete; Increment 1 next     |
| 5 Testing & Deployment | —                                                                                                                                              | ⏸ Not started                                                |

---

## 2. Increment Plan

| Inc | Name                                              | Primary deliverables                                                                                                                                                                                                                                                                                                                                                                         | Key acceptance / tests                                                                                                                                                                                                                                                                                                                    | Est. (days)    |
| --- | ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| 0   | Foundation & tooling                              | Monorepo (pnpm workspaces), `apps/api` NestJS skeleton, `apps/web` React + Vite + Tailwind + shadcn/ui setup, `packages/contracts` primitives (money/date/scope schemas), env validation, Docker Compose (`db`, `api`, `web`), health endpoint, CI (lint/typecheck/test/build), `.env.example`, folder conventions                                                                           | Compose brings up stack; `/health` checks DB + storage; contracts unit tests for money/date schemas; CI green on empty features                                                                                                                                                                                                           | 2–3            |
| 1   | Authentication & profile                          | Prisma `users`, `refresh_tokens`; Argon2id register/login; JWT access + rotating refresh cookie with reuse detection; logout/logout-all; change password; `/auth/me`; web AuthProvider, API client with single-flight refresh, Login/Register pages, protected routes, user menu, Profile & Security settings                                                                                | Integration tests: hash never returned; refresh rotation/reuse revokes family; rate limits; e2e register→refresh→logout; Playwright login smoke                                                                                                                                                                                           | 4–5            |
| 2   | Couple Space & onboarding                         | Baseline Prisma migration for space/member/category tables; create space (seed 15 categories, owner slot A); invite generate/revoke (hashed, 7-day, single-use); join (slot B, lock, max 2, one space per user); `/spaces/current`; `/activity` reader; Onboarding, Join, Couple Space shell page, AppShell (sidebar/topbar/mobile drawer), Categories settings                              | Tests: third join `SPACE_FULL`; invalid/expired/reused code; concurrent joins; activity feed; onboarding UI responsive; two-user Playwright join flow                                                                                                                                                                                     | 4–5            |
| 3   | Accounts, transfers & ledger core                 | Accounts CRUD/archive/balance composition; unified account activity (union + running balance); transfers CRUD with linked-savings guard placeholder; `AccountBalanceService`; web Accounts list/detail, account form, transfer dialog; scope filter primitives                                                                                                                               | Unit: balance formula F1, scope predicates. Integration: opening balance excluded from income; transfer leaves net worth/income/expense unchanged; same-account rejected; archive rules; overdraft warning response path                                                                                                                  | 4–5            |
| 4   | Transactions, refunds & attachments               | Transactions CRUD/list/filter/search/pagination; create with `dryRun` overdraft warnings; refund endpoint with lock/cap; update/delete guards; attachments storage + auth download + uploader; web Transactions list & detail, create/edit/refund dialogs, attachment gallery; global Quick Add (Expense/Income)                                                                             | Integration: ledger balances after create/edit/delete; refund cap and same account/scope/category; deleting original blocked; 403 ownership/partner account; search/filter/pagination; e2e Playwright expense + partial refund + attachment                                                                                               | 6–8            |
| 5   | Budgets                                           | Budgets + items create/replace/delete; partial unique indexes; `BudgetCalculator`; budget comparison service; notifications hooks (stored + deduped); web Budget Management summary/cards/create-edit dialog/copy source; Dashboard budget card ready for later                                                                                                                              | Unit table tests: 70% OK, 80% WARNING, 100% WARNING, >100% OVER, remaining negative, unbudgeted exclusion. Integration: duplicate budget 409, atomic item replace, refund updates actual, actuals follow budget scope                                                                                                                     | 4–5            |
| 6   | Dashboard v1 & Financial Overview                 | `ReportsService` core period queries (income/gross/refunds/net/net cash flow/actual savings/category breakdown); `GET /dashboard` v1 with KPI, income vs expense chart, category donut, budget overview, alerts (budget/account/shopping/events as modules allow); `GET /reports/monthly` backend foundation; web Dashboard + Financial Overview with placeholders for modules not yet built | Unit: F2–F4, F12, category shares, zero-filled months, budget totals. Integration: dashboard values equal report values for same month/scope; combined = sum of scopes; empty states. UI: responsive Dashboard per design spec                                                                                                            | 5–6            |
| 7   | Calendar & Event management                       | Events schema + CRUD (+ participants), range query; event cost lines CRUD + link/unlink existing expense + create expense from line; schedule items; checklist; attachments to events; web Calendar (FullCalendar year/month/week/day/list + filters + upcoming agenda) and Event Details (hero, tabbed Costs/Schedule/Checklist/Notes & Files; Shopping tab placeholder until Inc 9)        | Integration: estimated = Σ planned; actual = Σ linked expense − refunds; refund lowers event actual; cross-scope/income/refund link rejected; line delete blocked when linked; event delete preserves transactions; permission tests. Playwright: create Da Lat trip, add lines, link/create expense, check actual; calendar views render | 7–9            |
| 8   | Annual goals & Savings                            | Annual goals CRUD, savings goal linking, count progress, progress/planned savings/annual target calculations; savings goals CRUD (auto-create linked savings account), contributions/withdrawals with linked transfers, chronological validation, edit/delete; web Annual Goals + Savings list/detail + contribution dialogs; Dashboard annual savings card wired                            | Unit: F7–F11, month-inclusive allocations, rounding, period filtering. Integration: contribution moves balances by transfer only, income/expense/budget unchanged; withdrawal cap; chronological conflict 409; goal deletion guards; linking conflicts. Playwright contribution + annual goal progress                                    | 6–7            |
| 9   | Shopping Planner & event integration              | Shopping items CRUD, list filters/summary, mark purchased (row lock, duplicate protection, event auto-line), revert purchase (refund guard), PATCH sync with linked transaction; web Shopping Planner + mark-purchased success dialog + revert; Event Details Shopping tab integration; Quick Add Shopping item                                                                              | Integration: double mark purchased (parallel) → one expense, other 409; event-linked purchase creates line atomically; revert blocked with refunds; transaction delete blocked; scope consistency. Playwright purchase + verify event actual and transaction                                                                              | 4–5            |
| 10  | Recurring transactions                            | Recurring templates CRUD, pause/resume, occurrences; anchored schedule domain; hourly job with `FOR UPDATE SKIP LOCKED` + occurrence unique; Settings Recurring tab UI + occurrence viewer                                                                                                                                                                                                   | Unit: monthly day-31 clamping Jan 31 → Feb 28 → Mar 31; leap year yearly; weekly/yearly intervals; horizon cap. Integration: job run twice generates once; deletion keeps occurrence; resume skips paused period; schedule edit lock.                                                                                                     | 4–5            |
| 11  | Reports & exports                                 | Finalize `GET /reports/monthly` and `GET /reports/annual` with budgets, goals, best/worst months, unbudgeted spending; exports XLSX (ExcelJS) + PDF (PDFKit + Noto Sans); web Reports Monthly/Annual tabs, summaries, tables, charts, export buttons                                                                                                                                         | Snapshot/contract tests for report JSON; XLSX parsed back and compared for values; PDF content-type/header/non-empty and Vietnamese text smoke; export requires auth/space; empty period returns zeros; Playwright export download                                                                                                        | 5–6            |
| 12  | Financial Forecast + Dashboard finalization       | `ForecastService` + pure `simulateForecast` (baseline trailing/custom, planned inclusions, adjustments, annual assessment, warnings, no writes); `POST /forecast/simulate`; web Forecast page (assumptions, adjustments, presets, results chart/table/annual assessment); Dashboard `safeToSpend`, annual projection & all event/shopping/activity cards finalized                           | Worked example §4.7 exact strings; tests: custom baseline, unscheduled shopping exclusion, negative months, partial-year `complete:false`, writes nothing; page responsive & stale-result flow; Dashboard vs Forecast projection equality                                                                                                 | 4–5            |
| 13  | Notifications, Couple Space & Settings completion | Jobs: event reminders (dedupe), shopping due, goal deadline, budget threshold scans, cleanup; notifications endpoints + bell panel; Couple Space full page (members, invite, shortcuts, activity UI with filters/load more); Settings Profile/Space/Categories/Recurring/About complete; layout polish                                                                                       | Integration: event reminder once per start/offset, reschedule re-eligible; budget threshold dedupe; notifications user-scoped; activity keyset pagination; invite UI copy once; 403 owner-only UI. Playwright notification read + Couple Space activity                                                                                   | 5–6            |
| 14  | Hardening, E2E, deployment & handoff              | Full Playwright suite, accessibility pass, responsive QA, seed demo data (`SEED_DEMO_DATA` dev only), README/SETUP/backup-restore runbook, production Dockerfiles/nginx config, CI images, performance sanity (20k tx fixture), security checklist, UAT with worked examples                                                                                                                 | All tests green; CI builds images; compose cold start + migrations + demo seed works; UAT script signed off by both users; no high/critical accessibility or security findings; backup restore verified                                                                                                                                   | 6–8            |
|     | **Total**                                         |                                                                                                                                                                                                                                                                                                                                                                                              |                                                                                                                                                                                                                                                                                                                                           | **70–88 days** |

**Indicative schedule:** ~14–18 weeks with one engineer; ~8–10 weeks with two engineers working in parallel after Increment 5 (backend/API vs frontend, or split modules with contract-first API).

### 2.1 Dependencies and critical path

```text
0 → 1 → 2 → 3 → 4 → 5 → 6 ────────────────→ 12 → 13 → 14
                    └→ 7 ──┐
                    └→ 8 ──┼→ 9 → 11 → 12
                    └→ 10 ─┘
```

- 7 and 8 can run in parallel after 6 (8 needs accounts + transfers only); 9 depends on 8 (savings-goal link) and 7 (event link); 10 is independent after 6.
- 11 depends on 5/8/7/9 for full report content; exports can be built against the report contract once 6/8 land.
- 13 finalizes pages that were stubbed earlier; no new financial rules should be introduced there.

### 2.2 Increment exit criteria (common)

For every increment:

1. API endpoints implemented exactly as in [API_SPECIFICATION.md](./API_SPECIFICATION.md) (update the spec first if a contract change is needed, then code).
2. Prisma migration committed; `prisma migrate deploy` works on a clean database; no drift.
3. Domain unit tests for new formulas/date logic; integration tests for new financial mutations, permissions and conflicts; affected Playwright smoke updated.
4. Web screens match [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md): loading/empty/error/success/read-only states, responsive at 375/768/1280/1440, keyboard accessible.
5. `activity_logs` written in the same transaction for every mutation; no sensitive fields in logs.
6. Seed updated (dev only) for new entities; README/API notes updated where behavior was clarified.
7. Lint, typecheck, unit + integration tests and production build pass in CI; manual UX check recorded in the increment note.

---

## 3. Testing Strategy and Coverage Matrix

### 3.1 Test layers

| Layer               | Tooling                                                                     | What must be covered                                                                                                                                                                                                                         |
| ------------------- | --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Domain unit tests   | Vitest                                                                      | Money helpers, date helpers (inclusive months, month-end clamping, timezone local date), net expense/refund math, budget status, savings chronological validation, annual goal progress/allocation/target, scope predicates, forecast engine |
| Service integration | Vitest + PostgreSQL 16 test DB, migrations applied                          | Every multi-record DB transaction, row-lock concurrency, unique constraints, soft-delete guards, activity logging, permission predicate, notification dedupe                                                                                 |
| API e2e             | Supertest against booted Nest app                                           | Auth token/cookie behavior, tenancy isolation (404 across spaces), 403 roles/scopes/accounts, 422 validation mapping, pagination/filter/search, response DTO exact decimal strings, export headers, forecast no-write assertion              |
| Frontend component  | Vitest + Testing Library                                                    | MoneyInput/output formatting, form validation mapping, scope switcher, empty/error/loading states, permission hiding, ConfirmDialog, forecast stale-results state                                                                            |
| Browser E2E         | Playwright                                                                  | Two-user lifecycle and the critical flows listed in §3.3; run at desktop + one mobile viewport for core flows                                                                                                                                |
| Non-functional      | Lighthouse/axe (or Playwright axe), manual keyboard pass, API timing script | WCAG 2.1 AA checks on primary screens, keyboard-only completion of core flows, dashboard/report p95 targets on seeded 20k transactions                                                                                                       |

### 3.2 Formula and rule coverage

| Rule / formula      | Required unit and integration cases                                                                                                                                                                                                    |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1 / BR-01–03, 08   | Balance after income, expense, refund, transfer, contribution, withdrawal; edits and deletes; transfers leave net worth/income/expense unchanged                                                                                       |
| F2–F4 / BR-09, 12   | Net expenses with refunds in same and later month; refund never in income; gross/refunds/net fields                                                                                                                                    |
| Refund rules        | Cap partial + full; concurrent refunds cannot exceed original; invalid original type; same account/scope/category copied; deletion restores capacity; original edit/delete restrictions                                                |
| F5–F6, F13 / BR-23  | Budget statuses at 79.9%, 80.0%, 100.0%, 100.1%; planned untouched by refunds except actual; unbudgeted categories; combined budget actuals computed per budget scope                                                                  |
| F7 / BR-17          | Contribution/withdrawal balances; chronological negative intermediate balance; withdrawal cap; transfer link guards; contribution edit/delete atomicity                                                                                |
| F8–F11 / D8–D10     | Annual amount goal net contributions only inside date range; count bounds; monthly allocation override vs auto; planned savings only ACTIVE goals; annual target ACTIVE + ACHIEVED minus PAUSED/CANCELLED; exact 1-decimal percentages |
| F12 / F16–F17       | Annual savings YTD vs past vs future; best/worst month tie → earliest; forecast annual assessment complete/partial                                                                                                                     |
| F14                 | Safe-to-Spend with/without budget, negative remaining budget → 0, only current month, planned outflows remaining this month (excludes overdue/past dates and linked event lines)                                                       |
| F15 / Forecast      | Exact §4.7 example; custom baseline; planned shopping/events toggles; unscheduled shopping excluded; safety buffer warnings without changing balances; adjustments month bounds                                                        |
| BR-06, scope        | Combined = Personal A + Personal B + Shared for income, expenses, budgets, savings goals, annual goals; scope filter per list endpoint                                                                                                 |
| BR-10               | Recurring generation run twice; crash-retry (simulate rollback then rerun); delete generated transaction then rerun; month-end clamping; pause/resume skip                                                                             |
| BR-14               | Transaction on last day of month counts in that month; createdAt in another month does not move it; timezone zone-boundary around midnight for "today" defaults and recurring local date                                               |
| BR-16, 18           | Parallel mark-purchased calls; event-linked purchase atomic rollback when event line creation fails; revert purchase with/without refunds                                                                                              |
| Permissions / BR-19 | Two spaces A/B: every resource cross-space returns 404; partner personal read allowed; partner personal write 403; actor personal account from partner 403; shared record funded from partner personal account 403 for non-owner       |
| BR-21, 22, 24       | Annual goal date bounds; system category protection; category archive/delete; budget creation duplicate 409                                                                                                                            |

### 3.3 Critical Playwright scenarios

1. **Two-user onboarding:** Alex registers → creates space → generates invite; Jamie registers via `/join?code=…` → joins slot B; both see members; third user with used code fails; invite code single-use.
2. **Expense → refund → delete guards:** Alex adds a shared expense from Shared Bank with a receipt. Jamie can view and edit it (shared record, shared account); separately verify that Jamie has read-only access to Alex's personal records. Add a partial refund and verify dashboard net expenses and the account balance; deleting the original shows the refund guard; delete the refund, then delete the original.
3. **Transfer vs savings contribution:** general transfer changes no income/expense; contribute to savings goal changes goal progress and both account balances; withdraw; attempt over-withdraw shows inline error.
4. **Budget thresholds:** create budget, add expense crossing 80%, verify warning badge/toast; another crossing 100%, verify over state and alert on Dashboard.
5. **Event lifecycle:** create trip on Calendar, add four cost lines, link existing expense and create new expense from line, add refund, verify totals/variance; add schedule item, check checklist item, upload attachment.
6. **Shopping duplicate click:** add item linked to event, open Mark purchased, double-click/parallel submit → exactly one transaction, success dialog; verify event cost line exists; revert purchase removes expense and line.
7. **Recurring scheduler:** create monthly rule starting today, trigger job twice in test environment, verify single transaction; pause/resume behavior (integration-level if scheduler not exposed in UI).
8. **Annual goal + report export:** create 2027 annual goal and savings goal, contribute, verify progress; Reports Monthly/Annual switch scope, verify combined totals; download XLSX and PDF and assert files open/have expected names.
9. **Forecast:** configure §4.7 assumptions, run, verify KPI values/negative month row/annual attainment; reload page and confirm no data changed in reports.
10. **Notifications & activity:** event reminder appears for both members (shared) once; mark read; Couple Space activity shows actions in order with filters.

### 3.4 Manual UAT script (two people, dev/demo environment)

- [ ] Both users register, create space, invite/join; inspect Couple Space and invite code single display.
- [ ] Create accounts with opening balances; verify net worth equals sum; opening balances absent from income.
- [ ] Complete worked examples §4.1–§4.5 in the UI and compare every figure with this document.
- [ ] Run §4.7 forecast and compare outputs.
- [ ] Switch every scope on Dashboard, Financial Overview, Reports and verify reconciliation with §4.1 / §4.8.
- [ ] Verify read-only/write permissions with partner-personal and partner-funded shared records.
- [ ] Export monthly and annual reports; open on desktop/phone.
- [ ] Keyboard-only pass on Login, Dashboard, Transactions, Event Details, Forecast; VoiceOver/NVDA spot check on forms and dialogs.
- [ ] Check 375px, 768px, 1280px, 1440px for each of the 15 screens.
- [ ] Stop/restart Docker stack; data persists; run backup/restore drill on a copy.

---

## 4. Worked Financial Examples (Golden Test Fixtures)

These examples are **normative**: automated tests and manual UAT compare against these exact values. Money values are in VND with 2-decimal representation.

### 4.1 Ledger, refund, transfer and savings contribution

**Opening balances (start of Dec 2026):** Shared Bank `50,000,000.00`; Shared Cash `5,000,000.00`; Shared Savings `50,000,000.00`; Alex Bank `10,000,000.00`. **Total = 115,000,000.00**.

| #   | Record                                                 | Scope      | Account flow                            |   Income   | Gross expense |  Refund   |
| --- | ------------------------------------------------------ | ---------- | --------------------------------------- | :--------: | :-----------: | :-------: |
| 1   | Income — Salary `30,000,000.00` (Alex)                 | PERSONAL_A | Alex Bank +30,000,000                   | 30,000,000 |       0       |     0     |
| 2   | Expense — Food `12,000,000.00`                         | SHARED     | Shared Bank −12,000,000                 |     0      |  12,000,000   |     0     |
| 3   | Refund against #2 `2,000,000.00`                       | SHARED     | Shared Bank +2,000,000                  |     0      |       0       | 2,000,000 |
| 4   | General transfer `5,000,000.00`                        | SHARED     | Shared Bank → Shared Savings            |     0      |       0       |     0     |
| 5   | Savings contribution `10,000,000.00` to Emergency Fund | SHARED     | Shared Bank → Shared Savings (transfer) |     0      |       0       |     0     |

**Expected results (December 2026):**

| Metric                         |    PERSONAL_A | PERSONAL_B |         SHARED |      COMBINED |
| ------------------------------ | ------------: | ---------: | -------------: | ------------: |
| Income                         | 30,000,000.00 |       0.00 |           0.00 | 30,000,000.00 |
| Gross expenses                 |          0.00 |       0.00 |  12,000,000.00 | 12,000,000.00 |
| Refunds                        |          0.00 |       0.00 |   2,000,000.00 |  2,000,000.00 |
| Net expenses                   |          0.00 |       0.00 |  10,000,000.00 | 10,000,000.00 |
| Net cash flow = Actual savings | 30,000,000.00 |       0.00 | −10,000,000.00 | 20,000,000.00 |

- Ending balances: Alex Bank `40,000,000.00`; Shared Bank `25,000,000.00`; Shared Cash `5,000,000.00`; Shared Savings `65,000,000.00`; **Total = 135,000,000.00** = `115,000,000.00 + 20,000,000.00` net cash flow. Transfers (#4 `5,000,000` + #5 `10,000,000`) moved `15,000,000.00` with **zero** effect on income/expense.
- Emergency Fund goal balance = `10,000,000.00` (not `20,000,000.00`). Savings-account balances total `65,000,000.00`; monthly Actual savings is `20,000,000.00`. The three numbers are reported separately.
- Refund controls: original #2 has `refundedAmount = 2,000,000.00`, `remainingRefundable = 10,000,000.00`. A further refund `10,000,000.01` → `422 REFUND_EXCEEDS_ORIGINAL`. Editing #2 amount to `1,999,999.99` → `409 EXPENSE_HAS_REFUNDS` (below refunded total). Deleting #2 while #3 exists → `409 EXPENSE_HAS_REFUNDS`. After deleting refund #3, original #2 can be edited/deleted normally (if no other links).

### 4.2 Budget comparison

Shared December 2026 budget:

| Category       |           Planned |            Gross |        Refunds |     Actual (net) |        Remaining | Utilization | Status      |
| -------------- | ----------------: | ---------------: | -------------: | ---------------: | ---------------: | ----------: | ----------- |
| Food           |      5,000,000.00 |     4,000,000.00 |     500,000.00 |     3,500,000.00 |     1,500,000.00 |       70.0% | OK          |
| Transportation |      2,000,000.00 |     1,600,000.00 |           0.00 |     1,600,000.00 |       400,000.00 |       80.0% | WARNING     |
| Entertainment  |      3,000,000.00 |     3,300,000.00 |           0.00 |     3,300,000.00 |      −300,000.00 |      110.0% | OVER        |
| **Total**      | **10,000,000.00** | **8,900,000.00** | **500,000.00** | **8,400,000.00** | **1,600,000.00** |   **84.0%** | **WARNING** |

- Boundary cases: actual `1,600,000.00 / 2,000,000.00 = 80.0%` → WARNING; actual `2,000,000.00 / 2,000,000.00 = 100.0%` → WARNING (not OVER); actual `2,000,000.01` → OVER.
- Unbudgeted Gifts net expense `1,000,000.00` → `unbudgetedNetExpenses = 1,000,000.00`; it does not change the budget totals above.
- A budget actual is attributed by **scope**: a shared Food expense paid from Alex's personal bank counts toward the Shared Food budget (if scope = SHARED), not an Alex personal Food budget.

### 4.3 Savings goal contributions, withdrawals and chronological guard

Goal **Travel Fund**: target `20,000,000.00`, linked savings account opening `0.00`, Shared.

| Step | Action                                             | Goal balance | Progress | Linked savings acct | Effect on income/expense |
| ---- | -------------------------------------------------- | -----------: | -------: | ------------------: | ------------------------ |
| 0    | Create goal + linked savings account               |         0.00 |     0.0% |                0.00 | None                     |
| 1    | Feb 1 — contribute `5,000,000.00` from Shared Bank | 5,000,000.00 |    25.0% |        5,000,000.00 | None (transfer)          |
| 2    | Mar 1 — contribute `3,000,000.00` from Shared Bank | 8,000,000.00 |    40.0% |        8,000,000.00 | None (transfer)          |
| 3    | Apr 1 — withdraw `4,000,000.00` to Shared Bank     | 4,000,000.00 |    20.0% |        4,000,000.00 | None (transfer)          |

- Chronological balances after step 3: Feb `5,000,000.00` → Mar `8,000,000.00` → Apr `4,000,000.00`.
- Attempt to delete/edit the Feb `5,000,000.00` contribution: remaining sequence would be Mar `+3,000,000.00` → Apr `−4,000,000.00` = `−1,000,000.00` → `409 GOAL_BALANCE_CONFLICT`; nothing changes.
- Before step 3, a withdrawal of `8,000,000.01` → `422 INSUFFICIENT_GOAL_BALANCE`; `8,000,000.00` is allowed (balance reaches 0).
- Editing goal target to `10,000,000.00` after step 3 → balance `4,000,000.00`, progress `40.0%`; remaining `6,000,000.00`.

### 4.4 Annual goals, target and planned savings

- Goal A: "Save 120,000,000 in 2027", Shared, `AMOUNT`, planYear 2027, start `2027-01-01`, deadline `2027-12-31`, target `120,000,000.00`, linked Shared savings goal with net contributions dated in 2027 = `60,000,000.00`.
  - Progress = `60,000,000 / 120,000,000 = 50.0%`.
  - `effectiveMonthlyAllocation = 120,000,000 / 12 = 10,000,000.00`.
  - A contribution dated `2026-12-20` (before start date) does **not** count toward Goal A.
  - On `2027-07-01`: remaining `60,000,000.00`, months remaining inclusive Jul–Dec = 6 → `requiredMonthlyAmount = 10,000,000.00`.
- Rounding: goal target `100,000,000.00` over 12 months → auto allocation `8,333,333.33` (HALF_UP to 2 decimals); a user override of `8,500,000.00` is used instead. If monthly allocation is set as `0`, validation fails; omit it for auto.
- Goal B: "Travel 3 times", `COUNT`, target 3: current 1 → `33.3%`, current 2 → `66.7%`, current 3 → `100.0%`; current 4 → `422 GOAL_INVALID_COUNT`.
- Annual target 2027 (Combined) = Goal A `120,000,000.00` + Goal C "Emergency buffer" `60,000,000.00` = `180,000,000.00` (only `ACTIVE`/`ACHIEVED` amount goals count; paused/cancelled excluded).
- Actual 2027 savings = `150,000,000.00` → Annual progress `150 / 180 = 83.3%`; `targetVariance = 150,000,000 − 180,000,000 = −30,000,000.00`.
- Planned savings for 2027 = Goal A `10,000,000.00` + Goal C `5,000,000.00` per month = `15,000,000.00/month`; annual planned `180,000,000.00`; `savingsVariance = 150,000,000 − 180,000,000 = −30,000,000.00` (assuming both goals ACTIVE all year). A PAUSED goal is excluded from planned savings; an ACHIEVED goal is excluded from future monthly planned savings (ACTIVE only) but its target remains in the annual target.

### 4.5 Event costs, refunds and linked shopping

**Da Lat Trip** (Shared), cost lines:

| Line           |          Planned |   Linked expense | Active refunds |      Line actual | Variance (planned − actual) |
| -------------- | ---------------: | ---------------: | -------------: | ---------------: | --------------------------: |
| Transportation |     1,500,000.00 |     1,700,000.00 |     200,000.00 |     1,500,000.00 |                        0.00 |
| Accommodation  |     2,000,000.00 |     2,000,000.00 |           0.00 |     2,000,000.00 |                        0.00 |
| Food           |     1,000,000.00 |       800,000.00 |           0.00 |       800,000.00 |                  200,000.00 |
| Activities     |       500,000.00 |       400,000.00 |           0.00 |       400,000.00 |                  100,000.00 |
| **Totals**     | **5,000,000.00** | **4,900,000.00** | **200,000.00** | **4,700,000.00** |              **300,000.00** |

- `estimatedCost = 5,000,000.00`; `actualCost = 4,700,000.00`; `variance = 300,000.00`; `utilizationPercent = 4,700,000 / 5,000,000 = 94.0%`.
- A line with no linked transaction has actual `0.00`. Linking an income, a refund, a deleted transaction, or an expense from another scope → `422 EVENT_LINK_INVALID` (or `409 TRANSACTION_ALREADY_LINKED` if already linked elsewhere).
- **Shopping link:** event-linked item "Sunscreen" estimated `200,000.00`, actual `180,000.00`, Shared. Mark purchased → creates expense `180,000.00` + auto cost line planned `200,000.00`, actual `180,000.00`. Event totals become estimated `5,200,000.00`, actual `4,880,000.00`, variance `320,000.00`, utilization `93.8%` (`4,880,000 / 5,200,000 = 93.846…`). Reverting purchase removes the expense and the auto line, restoring the previous totals.

### 4.6 Shopping duplicate protection

- Item "Laptop": estimated `20,000,000.00`, scope `PERSONAL_A`, planned `2027-01-05`.
- Mark purchased with actual price `19,500,000.00`, account Alex Bank, category Shopping, date `2027-01-05` → one `EXPENSE` transaction `19,500,000.00`, item `PURCHASED`, `transactionId` set, `purchasedAt` set.
- Two concurrent requests for the same item: exactly one returns `200` with a transaction; the other waits on the row lock, sees `PURCHASED`, and returns `409 SHOPPING_ITEM_ALREADY_PURCHASED`. Transaction count for the item = 1.
- Editing the purchased item's actual price to `19,000,000.00` updates the linked expense to `19,000,000.00` atomically. If `500,000.00` was already refunded, setting actual price to `400,000.00` → `409 EXPENSE_HAS_REFUNDS` (nothing changes).
- Revert purchase with no refunds → item returns to `PLANNED` with cleared actual price/transaction/purchasedAt; expense soft-deleted. With active refunds → `409 SHOPPING_ITEM_HAS_REFUNDS`.

### 4.7 Forecast — exact golden example

**Context:** today is 2026-12-18 (space timezone). Next month = 2027-01. Trailing complete months: Sep, Oct, Nov 2026 with income `30,000,000.00` each (avg `30,000,000.00`) and net expenses `18,000,000.00`, `20,000,000.00`, `19,000,000.00` (avg `19,000,000.00` = `57,000,000 / 3`). Current combined liquid balance = `50,000,000.00` (no override). Planned shopping: Feb 2027 item `3,000,000.00`. Planned events: Mar 2027 event with unlinked cost lines totaling `5,000,000.00`. Adjustment: one-time expense "Buy laptop" `20,000,000.00` in Jan 2027. 2027 annual savings target = `120,000,000.00`.

| Month                           |       Opening | Baseline income |  Baseline exp | Planned shopping | Planned events | Adjustment exp |     Total exp | Net cash flow |             Closing |
| ------------------------------- | ------------: | --------------: | ------------: | ---------------: | -------------: | -------------: | ------------: | ------------: | ------------------: |
| Jan 2027                        | 50,000,000.00 |   30,000,000.00 | 19,000,000.00 |             0.00 |           0.00 |  20,000,000.00 | 39,000,000.00 | −9,000,000.00 |       41,000,000.00 |
| Feb 2027                        | 41,000,000.00 |   30,000,000.00 | 19,000,000.00 |     3,000,000.00 |           0.00 |           0.00 | 22,000,000.00 |  8,000,000.00 |       49,000,000.00 |
| Mar 2027                        | 49,000,000.00 |   30,000,000.00 | 19,000,000.00 |             0.00 |   5,000,000.00 |           0.00 | 24,000,000.00 |  6,000,000.00 |       55,000,000.00 |
| Apr–Dec 2027 (each of 9 months) |       rolling |   30,000,000.00 | 19,000,000.00 |             0.00 |           0.00 |           0.00 | 19,000,000.00 | 11,000,000.00 | Dec: 154,000,000.00 |

- Totals: income `360,000,000.00`; expenses `256,000,000.00` (`228,000,000` baseline + `20,000,000` adjustment + `3,000,000` shopping + `5,000,000` event); net cash flow / ending balance delta `104,000,000.00`; ending liquid balance `154,000,000.00`; minimum balance `41,000,000.00` (Jan); negative cash-flow months = `["2027-01"]`.
- Annual assessment 2027: target `120,000,000.00`; projected savings `104,000,000.00`; attainment `86.7%` (`104/120 = 86.666…`); variance `−16,000,000.00`; `complete = true`.
- **Extra scenario:** add monthly expense "Extra travel" `3,000,000.00` Mar–May 2027 → Mar total expenses `27,000,000.00` (net +3M), Apr `22,000,000.00` (+8M), May `22,000,000.00` (+8M); total expenses `265,000,000.00`; projected savings `95,000,000.00`; ending balance `145,000,000.00`; attainment `79.2%`; variance `−25,000,000.00`; negative months still only Jan 2027 (Mar is +3M). No actual records change.

### 4.8 Scope, ownership and permission assertions

Using the records from §4.1 and a second income for Jamie `20,000,000.00` (PERSONAL_B, Jamie Bank) plus Shared income `5,000,000.00` (Shared Bank):

- Combined income = `30,000,000 + 20,000,000 + 5,000,000 = 55,000,000.00` (sum of disjoint scopes).
- Jamie reading Alex's personal transaction → `200`; Jamie PATCH/DELETE it → `403 FORBIDDEN_SCOPE`.
- Jamie creating a `PERSONAL_A` transaction → `403 FORBIDDEN_SCOPE`; creating `PERSONAL_B` from Shared Bank → allowed (shared account usable by both); creating any transaction from Alex Bank → `403 FORBIDDEN_ACCOUNT`.
- Shared expense funded from Alex Bank: Jamie can read, cannot PATCH/DELETE (`403 FORBIDDEN_ACCOUNT`); Alex can.
- Cross-space: any ID from Space 2 requested while authenticated in Space 1 → `404 NOT_FOUND` for every resource.
- System category archive/delete → `422 CATEGORY_SYSTEM_PROTECTED`; custom category used by a transaction → delete `409 CATEGORY_IN_USE`, archive allowed.

### 4.9 Recurring schedule assertions

- Monthly rule starting `2027-01-31`, interval 1, no end date: occurrences `2027-01-31`, `2027-02-28`, `2027-03-31`, `2027-04-30`, `2027-05-31`, `2027-06-30`, `2027-07-31`, `2027-08-31`, `2027-09-30`, `2027-10-31`, `2027-11-30`, `2027-12-31`. (2027 is not a leap year.)
- Running generation job twice for `2027-01-31` produces exactly 1 `income` transaction and 1 occurrence row.
- Pause on 2027-02-10, resume on 2027-03-02: `nextOccurrenceDate` = `2027-03-31`; February 28 occurrence is skipped, never generated.
- Deleting the generated 2027-01-31 transaction leaves its occurrence row; the next job run does not recreate it.
- Yearly rule starting `2028-02-29` (leap year), interval 1: `2028-02-29`, `2029-02-28`, `2030-02-28`, `2031-02-28`, `2032-02-29`.

---

## 5. Definition of Done (per feature and release)

A feature is done when: API contract implemented and documented; migrations applied; server-side validation and permissions enforced; all relevant formula/rule tests pass; UI matches design spec with loading/empty/no-results/error/success/read-only states; responsive at 375/768/1280/1440; keyboard + accessible names + contrast verified; mutations write activity logs; no sensitive data in logs; seed/dev data updated (if applicable); docs updated; CI green.

A release (v1.0) is done when: all 15 increments (0–14) are complete; all automated suites are green; UAT script signed off by both users; Docker Compose one-command deploy documented; backup/restore verified; `SEED_DEMO_DATA` is disabled in production; no open high/critical security/accessibility defects; all D1–D16 decisions reflected in code and docs.

---

## 6. Risks and Mitigations

| Risk                                                                               | Likelihood / Impact | Mitigation                                                                                                                                                      |
| ---------------------------------------------------------------------------------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Financial formula ambiguity or drift between modules                               | Medium / High       | PRD §5.3 + golden fixtures §4; single server calculation services; tests reference formula IDs; contract changes update API spec first                          |
| Refund/delete/link edge cases create inconsistent balances                         | Medium / High       | Row locks in transaction matrix; DB constraints; explicit 409 codes; integration tests for every guard; block delete instead of silent cascades                 |
| Concurrency (double purchase, concurrent refunds/contributions, recurring retries) | Medium / High       | `FOR UPDATE` row locks, unique indexes, occurrence table, integration concurrency tests                                                                         |
| Cross-space or partner personal data leak / unauthorized write                     | Low–Medium / High   | Membership guard + composite FKs; 404 for cross-space; explicit 403 ownership tests for every resource; server logs omit bodies/amounts                         |
| Dashboard/report queries slow at scale                                             | Low–Medium / Medium | Composite & partial indexes, date-range predicates, grouped aggregates; 20k-transaction fixture performance check in Increment 14; add caching only if measured |
| Forecast mistaken for actuals                                                      | Medium / Medium     | Separate stateless endpoint, estimate banners, distinct labels, no writes, UAT check                                                                            |
| Attachment abuse or unsafe files                                                   | Low / Medium        | Size/MIME/magic checks, private volume, authenticated download, random keys, `nosniff`, orphan cleanup                                                          |
| Scope creep expands v1                                                             | Medium / High       | PRD §11 out-of-scope list; approval gate for new requests; backlog capture instead of inline implementation                                                     |
| Visual reference mismatch                                                          | Medium / Medium     | D16 reference supplied 2026-12-18 and governs Dashboard visuals; written system still governs screens it is silent on; Dashboard preview reviewed before Increment 1 |
| Estimate/calendar optimism                                                         | Medium / Medium     | Vertical increments, exit criteria, parallelizable increments 7/8/10, no dates promised before approval                                                         |

---

## 7. Approval Gate and Next Step

Phases 1–3 (six documents, decisions D1–D16) were **approved on 2026-12-18**.

- [x] PRD decisions **D1–D16** (D1 transparency, D4 scope vs account, D5 refunds, D6 savings transfers, D8–D10 annual/planned savings, D11–D12 Safe-to-Spend/Forecast).
- [x] Architecture (monorepo, derived ledger, auth cookie model, local private uploads, in-process schedulers).
- [x] Database design (nullable `owner_member_id` ownership, composite same-space FKs, soft-delete matrix, `transfers.owner_member_id`, partial unique indexes).
- [x] API specification (endpoint list, error codes, immutable fields after creation, shopping sync, reports/forecast shapes).
- [x] Design system + screen specs (D16 reference mockup supplied 2026-12-18; Vietnamese UI adopted; Dashboard visuals follow the reference).
- [x] Roadmap order and estimates.

### Increment 0 completion note (2026-12-18)

- pnpm monorepo: `apps/api` (NestJS 11 + Prisma 6 skeleton, Zod env validation, `/api/v1/health` checking PostgreSQL and upload storage), `apps/web` (React 19 + Vite 7 + Tailwind CSS 4 + shadcn/ui setup with CoupleOS design tokens and bundled fonts), `packages/contracts` (money/date/scope primitives with unit tests).
- Docker Compose stack (`db`, `api`, `web` with Nginx SPA fallback and `/api` proxy) verified: migrations apply on start, `/api/v1/health` returns `200` with `db: "up"` and `storage: "writable"`.
- CI workflow: format/lint/typecheck/unit/build, PostgreSQL migration + API e2e job, and container image builds. `.env.example`, README and folder conventions are in place.
- Next: **Increment 1 — Authentication & profile**, pending go-ahead.

### Dashboard UI preview note (2026-12-18, after Increment 0)

- D16 reference mockup received; decisions confirmed: Vietnamese UI copy, out-of-scope sidebar entries shown as disabled “Sắp ra mắt”, Dashboard UI built first with demo data behind an isolated data layer.
- Preview route `/dashboard`: hero banner, 4 pastel KPI cards, annual finance chart (12/6/3-month range), upcoming events, annual goal progress, category donut, shopping plan and spending alert, responsive shell with navy sidebar.
- Demo data lives only in `apps/web/src/features/dashboard/demo-data.ts` and is replaced card by card with real API data from Increment 6 onward (fully wired by Increment 12).
- Next: **Increment 1 — Authentication & profile**, pending go-ahead.

### Post-v1 backlog (captured, not scheduled)

Private personal-data mode; CSV/bank import; email/push notifications & password reset; multi-space/member management; multi-currency with FX; recurring transfers; split shared expenses with settlement balances; saved forecast scenarios; debt/loan tracking; investments; receipt OCR; S3 storage adapter; drag-and-drop event rescheduling; real-time collaboration.
