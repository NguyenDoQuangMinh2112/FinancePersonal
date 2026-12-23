# FinMate — Product Requirements Document (PRD)

> **Status:** Approved — Phase 1 (Product Analysis)
> **Version:** 1.1 · **Date:** 2026-12-18
> **Pivot note:** FinMate replaces the superseded two-person product concept with a private personal finance & life-planning web app for **one person**, and introduces the **FinMate Assistant** (natural-language text and Vietnamese voice capture → draft review → confirm) as its core differentiator. All single-person finance capabilities are preserved. Legacy multi-person constructs are removed entirely.
> **Package scope:** `@finmate/*` monorepo packages.
> **Scope of this package:** Product analysis, architecture, data design, API contract, UI/UX specification and delivery plan. Implementation proceeds incrementally per the roadmap (Increment 0 complete).
> **Companion documents:** [SYSTEM_ARCHITECTURE.md](./SYSTEM_ARCHITECTURE.md) · [DATABASE_DESIGN.md](./DATABASE_DESIGN.md) · [API_SPECIFICATION.md](./API_SPECIFICATION.md) · [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) · [DEVELOPMENT_ROADMAP.md](./DEVELOPMENT_ROADMAP.md)
> **Stack:** pnpm 10.34.10 workspaces · Node ≥ 22 · NestJS 11 · Prisma 6 · PostgreSQL 16 · React 19 · Vite 7 · Tailwind 4 · shadcn/ui · TanStack Query · React Router 7 · Recharts · React Hook Form · Zod 4 · Vitest · Playwright · ExcelJS · PDFKit.
> **Primary routes:** `/login`, `/register`, `/onboarding`, `/dashboard`, `/financial`, `/transactions`, `/transactions/:id`, `/accounts`, `/accounts/:id`, `/budgets`, `/assistant`, `/calendar`, `/events/:id`, `/goals`, `/savings`, `/savings/:id`, `/shopping`, `/reports`, `/forecast`, `/settings`.
> **Sidebar:** Dashboard; Tài chính (Giao dịch, Ngân sách, Tài khoản, Báo cáo); Trợ lý AI; Kế hoạch (Lịch & Sự kiện, Mua sắm; disabled future Du lịch; Mục tiêu: Mục tiêu năm, Tiết kiệm); Khác (disabled future Công nợ & Quỹ, Khoản khác); Cài đặt.
> **Current implementation status:** Increment 0 (Foundation) is complete. The Dashboard UI preview is built with isolated demo data and now renders the FinMate personal dashboard plus a Quick Capture preview (local rules parser + Web Speech API + draft review). Assistant backend endpoints are specified here for Increment 7.

---

## 1. Executive Summary

FinMate is a private personal finance and life-planning web app for one person, with a Vietnamese-first UI, VND as the only currency, and `Asia/Ho_Chi_Minh` as the default timezone. It unifies three things that are usually scattered across spreadsheets, banking apps, calendars and notes:

1. **Where the money is and where it went** — accounts, income, expenses, refunds, transfers, budgets and savings.
2. **What is being planned** — events, trips, shopping, annual goals and savings goals.
3. **What it means for the future** — reports, annual targets and what-if forecasts.

The product follows one loop: **PLAN → TRACK → ANALYZE → OPTIMIZE**.

The most important design commitment is **financial truthfulness**. Planned costs never move balances. Transfers and savings contributions are never counted as expenses. Refunds reduce expenses instead of inflating income. Every number on screen must be explainable by a formula in this document and reproducible from the ledger. The FinMate Assistant follows the same commitment: it never writes to the ledger directly. It turns natural-language text or voice into reviewable **draft transactions**; only the user's explicit confirmation turns a draft into real ledger entries, atomically.

---

## 2. Goals, Non-Goals and Success Measures

### 2.1 Product goals

| ID  | Goal                                                                                  | How we know it is met                                                                                                  |
| --- | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| G1  | Give one person a trustworthy personal view of cash flow                              | Dashboard income − expenses equals the ledger for every month and year                                                |
| G2  | Keep every user's financial data private and isolated                                 | Every owned record carries `user_id`; cross-user reads/writes return `404 NOT_FOUND`; no payload exposes `userId`      |
| G3  | Connect planning to money without corrupting actuals                                  | Budgets, events and shopping estimates create zero ledger entries until an actual transaction is recorded              |
| G4  | Make savings progress visible and unambiguous                                         | Users can distinguish monthly cash-flow savings, savings-account balances and goal contributions                       |
| G5  | Answer forward-looking questions                                                      | Forecast projects month-by-month liquid balance, negative-cash-flow months and annual savings-target attainment        |
| G6  | Be pleasant to use every day                                                          | Core actions (add expense, check budget, mark purchase, view calendar) are reachable in ≤ 2 clicks from the main shell |
| G7  | Make capturing expenses effortless and safe through the FinMate Assistant             | A user can capture an expense in under 15 seconds by typing or speaking in Vietnamese/English, review drafts, and confirm once to create exact ledger transactions with no duplicates |

### 2.2 Non-goals for v1

- No multi-user access or collaborative finance features. Registration always creates a private single-user account.
- No bank aggregation, open banking, card issuing or automatic statement import.
- No multi-currency conversion. VND is the only active currency; the schema keeps a currency column for future expansion.
- No investment portfolio tracking, tax filing, debt amortization or invoicing.
- No real-time collaboration (live cursors/presence). Data refresh happens through queries after mutations or window focus.
- No public sharing links, external guest accounts, SMS notifications, arbitrary messaging integrations or mobile native apps. Opt-in reminder delivery is limited to Web Push, Email and Zalo ZNS (D21); in-app notifications remain the source of truth.
- No assistant writes beyond draft creation: the assistant never edits or deletes existing transactions, accounts, budgets, events, shopping items or plans. It only creates new transactions or events after the user explicitly confirms a pending draft (D17, D20).
- No full offline mode.

### 2.3 Success measures for the single user

- The user can close a month in under 10–15 minutes: review dashboard, reconcile accounts, review budgets and savings goals, export the monthly report.
- Every dashboard KPI reconciles to the monthly report for the same period.
- No duplicate transaction can be produced by retrying a purchase, editing a recurring rule, re-running the scheduler or confirming an assistant capture twice.
- All financial rules in §7 are covered by automated tests, including worked examples in [DEVELOPMENT_ROADMAP.md](./DEVELOPMENT_ROADMAP.md).
- Assistant draft-confirm safety: zero ledger rows are created before explicit confirmation; a double confirm returns `409` and creates nothing; expiry, invalid items and provider failure produce the documented error codes.
- Assistant parse quality is measured on a fixed Vietnamese/English fixture corpus (at least 30 utterances): VND amount forms (`45k`, `30 nghìn`, `1.5tr`, `1,5 triệu`), relative dates (`hôm nay`, `hôm qua`, `sáng nay`, `tối qua`), multi-item splitting, income phrases, and small bare-number warnings.
- Every assistant capture, confirm and auth flow passes Playwright end-to-end tests; all unit/integration suites pass.

---

## 3. Users and Data Ownership

### 3.1 Single-user model

- FinMate is a private app for **one person per account**. A user registers with email + password and logs in.
- Every user has their own account and sees **only their own data**. There is no cross-account data, no role model, and no per-record permissions beyond authentication and ownership.
- Every authenticated user can do everything on their own records.

### 3.2 Authentication and sessions

- Passwords hashed with **Argon2id**.
- JWT access token valid for **15 minutes**, held in memory on the client (never in `localStorage`).
- Rotating refresh token stored in an **HttpOnly / Secure / SameSite=Lax** cookie named `finmate_rt` (configurable via `REFRESH_COOKIE_NAME`), valid for **30 days**. Refresh tokens are stored server-side only as SHA-256 hashes and rotate on every use; reuse of a revoked token revokes the token family.

### 3.3 Data ownership

- Every owned table has `user_id NOT NULL REFERENCES users(id)`.
- The server derives `userId` from the authenticated session. Request and response payloads never contain `userId`.
- Accessing another user's resource (by id or nested relation) returns **`404 NOT_FOUND`**, never `403`, so resource existence is not disclosed.
- A single ownership predicate is enforced in the service layer on every read and write: the authenticated user owns the record and every referenced account/category/event/goal.

### 3.4 Registration seed data

- On registration the system seeds **15 default categories** for that user only:
  - **INCOME (4):** Salary, Bonus, Freelance, Other Income.
  - **EXPENSE (11):** Food, Transportation, Shopping, Entertainment, Travel, Gifts, Family, Personal, Utilities, Healthcare, Other.

### 3.5 Account types

`CASH | BANK | E_WALLET | SAVINGS`. The legacy wallet type is dropped. Accounts are always owned by the user.

### 3.6 Removed concepts

FinMate has no multi-person concept, no role model, no access codes, and no per-person filter on any screen. Events and checklists have no participants or assignees. The activity actor is the user themselves; notifications are addressed to that user.

---

## 4. Decisions on Ambiguities (Require Approval)

The brief leaves several product rules open. Each default below is applied consistently in all companion documents. Approval of this PRD approves these defaults.

| #   | Ambiguity                                      | Proposed default                                                                                                                                                                                                                                                                                                   | Why                                                                                                                                                                     |
| --- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Data ownership model                           | Single-user ownership: every record is owned by exactly one user via `user_id NOT NULL`; ownership is derived from the session; payloads never include `userId`; cross-user access returns `404 NOT_FOUND`. There are no roles or permission matrices.                                                    | Matches a private personal app and removes the complexity of multi-person permissions while guaranteeing strict isolation.                                              |
| D2  | Money precision                                | Store `NUMERIC(18,2)` in PostgreSQL. API transfers money as decimal **strings** with 2 decimals (`"5000000.00"`). Never use JS floating point. UI money inputs accept whole VND for actual amounts. Display uses `vi-VN` VND formatting.                                                                            | Matches the decimal-precision rule and VND's practical use while keeping exact arithmetic.                                                                              |
| D3  | Account and user lifecycle                     | Registration immediately creates the single user, seeds the 15 default categories, and deletes nothing. There is no separate setup step before using the app. Profile, password, timezone and category management live in Settings. Account deletion is out of scope for v1.                                                  | Removes onboarding friction and all multi-person lifecycle concerns.                                                                                                    |
| D4  | Ownership vs funding source                    | Every record is owned by the user. `accountId` on a transaction indicates where money moved. Reports, budgets and dashboards aggregate the user's records by period and category.                                                                                                   | An individual's records are all equally theirs; the funding account is a factual attribute, not an ownership category.                                                  |
| D5  | Refunds                                        | A refund is a `REFUND` ledger record linked to an original `EXPENSE`: increases the account balance, reduces net expenses, never counts as income. It uses the same user, category and account as the original. Cumulative active refunds cannot exceed the original amount.                                       | Prevents inflated income and makes net spending exact.                                                                                                                  |
| D6  | Savings contributions                          | A contribution always moves money from a funding account into the savings goal's linked `SAVINGS` account via a `Transfer`; a withdrawal is the reverse. Neither is income or expense. Goal progress = contributions − withdrawals.                                                                               | Separates cash-flow savings from savings contributions and keeps account balances real.                                                                                 |
| D7  | Negative account balances                      | Allowed with a warning, not blocked. The one hard cap: savings withdrawals cannot exceed the goal's current balance.                                                                                                                                                                                               | Users must be able to record reality (overdraft, missing opening balance) and fix data later.                                                                           |
| D8  | Annual goals                                   | `AMOUNT` goals track money via linked savings goals (net contributions within the goal's dates). `COUNT` goals (e.g., "Travel 3 times") track a manually updated count. Annual target = sum of active/achieved `AMOUNT` goals for the year.                                                                       | Supports both financial and personal goals without faking a monetary value for a count.                                                                                 |
| D9  | Annual savings progress                        | Actual savings = income − net expenses for the year (YTD for the current year, full year for past years). Savings target = sum of `AMOUNT` annual goals for that year. It is independent of savings-account balances.                                                                                            | Follows the brief's formula exactly and avoids confusing cash-flow savings with goal contributions.                                                                     |
| D10 | Planned savings                                | A goal's monthly allocation = stored override or `targetAmount / number of months in the goal period` (rounded HALF_UP to 2 decimals). Monthly "Planned savings" = sum of monthly allocations of `ACTIVE` `AMOUNT` goals whose period covers that month (user's goals only).                                     | Gives reports a deterministic "planned savings" figure.                                                                                                                 |
| D11 | Safe-to-Spend                                  | A conservative Dashboard heuristic: `max(0, min(remaining budget, liquid balances − upcoming planned outflows this month)))` when a budget exists; without a budget, the cash side alone. It is labeled an estimate with a formula tooltip.                                                                          | Answers "how much can I safely spend?" without assuming future income and without affecting the ledger.                                                                 |
| D12 | Forecast baseline                              | Forecast starts next calendar month, 1–24 months ahead. Baseline monthly income/expenses = average of the trailing 3 completed calendar months (or custom constants). Opening liquid balance defaults to current liquid balance (user-overridable; assumption: no unrecorded flows before next month).                 | Explainable, deterministic and stateless; no fake precision from seasonality models.                                                                                    |
| D13 | Attachments                                    | Private local volume storage; max 5 MB per file; JPEG/PNG/WebP/PDF; served only through authenticated API; ownership verified on every download. Max 5 attachments per transaction/event.                                                                                                                         | Meets "optional attachment" without external storage dependency.                                                                                                        |
| D14 | Notifications                                  | In-app only. Generated for event reminders, budget thresholds (80% and 100%), shopping due dates and annual goal deadlines, with dedupe keys. Addressed to the owning user.                                                                                                                                        | No external messaging infrastructure in v1; nothing sensitive leaves the app.                                                                                           |
| D15 | Locale & calendar                              | **Vietnamese UI copy in v1** (amended 2026-12-18 per D16 reference; label set follows `vi-VN`), `Asia/Ho_Chi_Minh` default timezone, VND formatted with `vi-VN`, Monday week start, dates stored as `DATE` for financial events and `TIMESTAMPTZ` for events/reminders.                                              | The user is Vietnamese and the approved Dashboard reference uses Vietnamese labels; copy stays centralised so localization remains possible.                             |
| D16 | Visual reference                               | **FinMate personal Dashboard mockup supplied 2026-12-18** is the visual source of truth for layout: navy gradient sidebar, hero banner **"Xin chào \<tên\> 👋"** with a personal tagline and a single-person sunrise illustration, pastel gradient KPI cards, accent chart palette, and a **Quick Capture card above the KPI cards**. Sidebar entries outside approved v1 scope (`Du lịch`, `Công nợ & Quỹ`, `Khoản khác`) render as disabled "Sắp ra mắt" entries only. | Pixel-level alignment with the reference the user supplied, without expanding v1 scope or the data model. The Quick Capture card mirrors the Increment 7 assistant flow.   |
| D17 | Assistant draft-confirm workflow               | The FinMate Assistant only *proposes*: a capture produces a `PENDING` capture with draft items (type, amount, date, description, suggested category/account, confidence, warnings). The user edits or removes items and explicitly confirms; only then does the server create real ledger transactions — all-or-nothing in one database transaction — and mark the capture `CONFIRMED`. The assistant never writes to the ledger directly. | Keeps the user in control of financial truth; a mis-parsed utterance can never silently alter balances.                                                                |
| D18 | Provider-agnostic AI and voice fallback/privacy | Parsing goes through an `ExpenseParserProvider` interface. `AGENT_PROVIDER=rules|openai|gemini|ollama` defaults to deterministic `rules` (no API key required); `AGENT_FALLBACK_PROVIDER=rules|none` defaults to `rules`; timeout/error/invalid output falls back to rules, else `503 AGENT_UNAVAILABLE`. Voice uses the browser Web Speech API (`vi-VN`) and puts an editable transcript into the text box; no audio leaves the browser by default. Optional server transcription (`POST /assistant/transcriptions`, multipart audio) is gated by `TRANSCRIPTION_PROVIDER=none|openai|gemini|local` default `none`, returning `503 TRANSCRIPTION_DISABLED` when disabled. A provider receives only text + today + timezone + active accounts (id/name/type) + categories (id/name/kind); never balances, email, tokens or attachments. Raw utterances and amounts are never logged at info level. | Natural-language capture must work offline and at zero cost by default, degrade gracefully, and respect privacy.                                                             |
| D19 | Draft lifecycle, limits and history            | Statuses: `PENDING → CONFIRMED | DISCARDED | EXPIRED`. Drafts expire after 24h (`AGENT_DRAFT_TTL_HOURS`, configurable); a daily cleanup job expires stale PENDING captures and confirm lazily rejects expired captures. Max 20 draft items per capture, max 2000 characters of input. Confirm is idempotent and atomic under a row lock; repeat confirm returns `409 CAPTURE_NOT_PENDING`. Capture history (text snippet, status, items, linked created transactions) is kept per user and paginated newest first. | Bounds cost and abuse, guarantees deterministic cleanup, and gives the user an auditable trail from utterance to ledger entry.                                            |
| D20 | Vietnamese holidays & assistant event drafts   | Built-in Vietnamese holiday catalog for the requested year (fixed solar dates plus vetted lunar-calendar dates; **never** generated by an LLM) surfaces public holidays and common traditional observances in Calendar. The user opts in to add selected holidays as personal `HOLIDAY` events (idempotent; nothing is added silently) with an optional reminder lead time. The FinMate Assistant may also parse free-form Vietnamese/English event requests (e.g., "nhắc sinh nhật mẹ 12/3 trước 1 tuần", "thêm Tết Nguyên Đán 2027, nhắc trước 1 tuần") into a `PENDING` event draft; holidays named in a request resolve from the catalog, never invented by the provider. Only an explicit confirm creates the event; the assistant never edits or deletes existing events. Reminders still use the deterministic scheduler/job. | Removes manual holiday entry without letting AI guess lunar dates; keeps the user in control and keeps planning separate from the ledger. |
| D21 | Notification channels & preferences             | In-app notifications remain mandatory and always record every notification first. Optional per-user delivery channels: **Web Push** (VAPID browser/PWA subscription), **Email** (server-configured provider, account email) and **Zalo ZNS** (server-configured Zalo Official Account with a linked Zalo identity). Users choose channels, external notification types and quiet hours; all external channels default off and can be disabled server-side. Fan-out uses a delivery ledger with unique `(notificationId, channel)`, bounded retries and idempotency. External payloads contain only the notification type, generic copy and in-app link — never amounts, balances, account names, transaction descriptions, notes or assistant text. | Lets reminders reach the user outside the web app without weakening privacy, creating duplicates or blocking in-app notifications. |

---

## 5. Core Domain Concepts and Financial Truth

### 5.1 Ledger model

FinMate uses a **single, derived-balance ledger** per account. Balances are never stored as independent mutable numbers.

| Record                                               |   Affects account balance    | Income? |      Expense?       | Notes                                                                                                 |
| ---------------------------------------------------- | :--------------------------: | :-----: | :-----------------: | ----------------------------------------------------------------------------------------------------- |
| `INCOME` transaction                                 |     + amount to account      |   Yes   |         No          | Salary, bonus, freelance, other income                                                                |
| `EXPENSE` transaction                                |    − amount from account     |   No    |     Yes (gross)     | Categorized expense                                                                                   |
| `REFUND` transaction                                 |     + amount to account      | **No**  | **Reduces expense** | Linked to original expense; capped at original amount                                                |
| `Transfer`                                           | − from account, + to account |   No    |         No          | Includes general transfers, savings contributions and withdrawals                                     |
| `SavingsContribution`                                | Through its linked transfer  |   No    |         No          | Tracks goal progress only; money moves via transfer                                                   |
| Opening balance                                      | Starting balance of account  |   No    |         No          | Starting equity, not income                                                                           |
| Budget / BudgetItem                                  |              No              |   No    |         No          | Plan only                                                                                             |
| AnnualGoal / SavingsGoal                             |              No              |   No    |         No          | Plan only                                                                                             |
| Event estimated costs / EventExpense planned amounts |              No              |   No    |         No          | Plan only; actual linked transactions do affect balances                                              |
| ShoppingItem (PLANNED)                               |              No              |   No    |         No          | Plan only; purchase creates one expense transaction                                                   |
| AgentCapture / AgentDraftItem (PENDING)              |              No              |   No    |         No          | Proposal only; confirm atomically creates real `INCOME`/`EXPENSE` transactions and links them         |

**Draft-to-ledger rule:** draft items are never ledger rows. On confirm, each draft item maps to exactly one new `INCOME` (for `INCOME` drafts) or `EXPENSE` (for `EXPENSE` drafts) transaction with its `amount`, `transactionDate`, `description`, `categoryId` and `accountId`, owned by the user. The assistant creates no transfers, no refunds and no recurring rules. All items in a capture are created together or none are. Confidence scores and warnings are advisory review aids and are not stored on ledger transactions.

### 5.2 Key terms

- **Net expenses** = gross expenses − refunds in the period.
- **Net cash flow** = income − net expenses.
- **Actual savings** = income − net expenses (same value as net cash flow, used in savings contexts).
- **Savings goal balance** = contributions − withdrawals.
- **Actual annual savings** = income − net expenses for the year.
- **Liquid balance** = sum of balances of the user's accounts whose type is not `SAVINGS`.
- **Net worth** = sum of all account balances (including savings accounts).
- **Planned savings** = monthly allocations of active amount-based annual goals (D10).
- **Current progress** of an annual goal = linked net savings contributions within its date range, or manual count for `COUNT` goals.
- **Draft item** = a proposed, unreviewed `INCOME` or `EXPENSE` entry inside a `PENDING` assistant capture; it has no ledger effect until confirmed.
- **Capture** = one assistant input (text or voice transcript) plus its draft items and lifecycle status (`PENDING`, `CONFIRMED`, `DISCARDED`, `EXPIRED`).

### 5.3 Master formulas

All monetary arithmetic is exact to 2 decimals. Percentages are rounded `HALF_UP` to 1 decimal place. Division by zero yields `null` (displayed as "—"), never `NaN` or a fabricated 0%. All summations are over the authenticated user's non-deleted records only.

| Code | Formula                                                                                                                                                                       |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1   | `Account Balance = openingBalance + Σ INCOME + Σ REFUND − Σ EXPENSE + Σ incoming transfers − Σ outgoing transfers` (non-deleted records only)                                 |
| F2   | `Net Expenses = Σ EXPENSE − Σ REFUND`                                                                                                                                         |
| F3   | `Net Cash Flow = Σ INCOME − Net Expenses`                                                                                                                                     |
| F4   | `Actual Savings = Σ INCOME − Net Expenses`                                                                                                                                    |
| F5   | `Budget Item Remaining = plannedAmount − itemActual`; `itemActual = Net Expenses` for that budget's category and month (same user)                                            |
| F6   | `Utilization % = itemActual / plannedAmount × 100` (planned > 0)                                                                                                              |
| F7   | `Savings Goal Balance = Σ CONTRIBUTE − Σ WITHDRAW`; `Progress % = balance / targetAmount × 100`                                                                               |
| F8   | `Annual Goal Progress = currentAmount / targetAmount × 100` for `AMOUNT` goals; `currentCount / targetCount × 100` for `COUNT` goals                                          |
| F9   | `Monthly Allocation = monthlyAllocationAmount (if set) else round(targetAmount / monthsInGoalPeriod, 2)`                                                                      |
| F10  | `Required Monthly Allocation (as of today) = round(max(0, targetAmount − currentAmount) / monthsRemainingIncludingCurrent, 2)` while deadline ≥ today                         |
| F11  | `Annual Savings Target(year) = Σ targetAmount` of the user's `AMOUNT` annual goals in `planYear = year`, status `ACTIVE` or `ACHIEVED`                                         |
| F12  | `Annual Savings Progress % = actualSavings(Jan 1 → min(today, year end)) / Annual Savings Target × 100`; 0% if the year is in the future; `null` if target = 0                |
| F13  | `Budget Remaining = Σ planned − Σ itemActual`; `Budget Utilization % = Σ itemActual / Σ planned × 100`                                                                        |
| F14  | `Safe-to-Spend (current month) = max(0, min(remainingBudget, liquidBalances − plannedOutflowsRemainingThisMonth))`; if no budget exists, omit the `min` and use the cash term |
| F15  | `Forecast Closing Balance(m) = Opening Balance(m) + Total Income(m) − Total Expenses(m)`; `Opening Balance(m+1) = Closing Balance(m)`                                         |
| F16  | `Projected Annual Savings(year) = actual YTD savings + projected net cash flow for remaining months of that year` (current year) or sum of 12 projected months (future year)  |
| F17  | `Goal Attainment Forecast % = Projected Annual Savings / Annual Savings Target × 100`                                                                                         |

**Budget status thresholds:** `OK` when utilization < 80%; `WARNING` when 80% ≤ utilization ≤ 100% (exactly 100% is "limit reached", not over); `OVER` when actual > planned. Utilization is computed from actual/planned, not from rounded percentages.

**Budget actual coverage:** budget actuals cover only categories present in the budget. Spending in unbudgeted categories is shown separately as `unbudgetedNetExpenses`; it is never silently folded into a budget.

**Event actual:** for each `EventExpense` line with a linked transaction, `lineActual = transaction.amount − Σ active refunds of that transaction`; lines without a transaction have actual 0. Event actual = Σ lineActual. A refund linked to an event transaction therefore reduces the event's actual cost automatically.

**Shopping net cost:** a purchased item records `actualPrice` and creates one linked expense. Refunds are recorded against that expense in the ledger and reduce net spending reports; the item remains purchased.

---

## 6. Feature Breakdown

### 6.1 Dashboard

**Purpose:** Answer "how am I doing this month?" at a glance, and offer the fastest path to capture a new expense.

- Period controls: month + year only, over the user's own records.
- **Quick Capture card** (above the KPI cards): a compact assistant entry point with a text box (placeholder `Ví dụ: sáng nay ăn phở 45k, cà phê 30 nghìn, chiều grab 52k`), a mic button (Web Speech API when supported, hidden/disabled with an explanation otherwise), and a capture action. Submitting calls the Increment 7 assistant capture flow (or, in the current UI preview, the local rules parser) and opens the draft review sheet to edit/remove items and confirm. A "Mở Trợ lý AI" link goes to `/assistant`.
- KPI cards: Total income; Net expenses (with gross/refunds detail); Net cash flow / Actual savings; Savings goal balance; Remaining budget; Safe-to-Spend estimate (current month only); Annual savings progress for the selected year.
- Income vs. net expenses bar chart for all 12 months of the selected year (click a month to navigate).
- Annual savings progress card: actual savings YTD, annual target, percentage, projected year-end vs. target from Forecast baseline.
- Upcoming events list: next 5 active events whose end is in the future, soonest first.
- Upcoming shopping plans: next 5 `PLANNED` items ordered by planned date (undated last).
- Spending by category: donut of positive net expense by category for selected month + ranked list; net-negative categories are listed separately as "Net refunds".
- Monthly budget overview: top 5 budgets by utilization with progress bars; link to Budget Management.
- Financial alerts: over-budget/near-limit categories, annual savings behind pace, goal deadlines within 7 days below 100%, events starting within 7 days, overdue shopping items. Each alert links to the relevant screen.
- Recent activity preview (last 5 entries).
- **Hero banner:** "Xin chào \<tên\> 👋", a personal tagline, and a single-person sunrise illustration (D16).

**Acceptance highlights:** every KPI matches the monthly report for the same month; empty month renders zero values and an "Add first transaction" CTA, never placeholders; current-month cards show Safe-to-Spend; past/future months hide it.

### 6.2 Financial Management (Transactions)

- Unified list of income, expenses and refunds (transfers are managed in Accounts and appear only in account activity, not in income/expense lists).
- Filters: date range (default current month), type, category, account, amount min/max; full-text search on description; sort by date (default desc) or amount; pagination 20/50/100. No created-by filter.
- Create transaction: type (Income / Expense), amount, category (filtered by type), transaction date, account, description (required), notes, optional attachments. Refunds are created from an expense's detail page or "Add refund" action.
- Edit/delete with rules in §5 and §7; linked records show source chips (recurring, event, shopping, refund, assistant) — assistant-originated transactions carry a subtle "Từ Trợ lý" chip.
- Transaction detail: all fields, created at, updated at, attachments, linked refunds, link to originating event/shopping item/recurring rule, edit/delete/refund actions.
- Refund flow: amount (default remaining refundable), date, description prefilled "Refund: \<original description\>"; shows remaining refundable amount after creation.
- Search/pagination performance target: p95 < 400 ms for 10,000 transactions per user under normal load.

### 6.3 Accounts & Wallets

- Account list grouped by type: Cash (`CASH`), Bank (`BANK`), E-Wallet (`E_WALLET`), Savings (`SAVINGS`). Shows current balance, type icon, archived state.
- Create account: name, type, opening balance, currency (VND only), optional color/icon, notes. Opening balance is not income.
- Account detail: current balance, balance composition (opening, income, refunds, expenses, transfers in/out), paginated activity timeline mixing transactions and transfers, with running balance per row (calculated chronologically for the filtered history; page-level running balance computed from all prior activity).
- Edit account metadata; archive/unarchive. Accounts with activity cannot be deleted; archive hides them from new-entry selectors by default while keeping them in history and balances.
- Transfers: create/edit/delete between two different accounts owned by the user, with date, amount and description. Transfers never count as income or expense. Transfers linked to savings contributions cannot be edited/deleted directly.
- Overdraft warning: when creating an expense/transfer/withdrawal would make the source account negative, show a warning confirmation; do not block.
- Total net worth and liquid balance cards (across all the user's accounts).

### 6.4 Budget Management

- Budgets are defined per **user, month and year**, with at least one category line and a positive planned amount per line. A user can have at most one active budget per month.
- List view by month: budget card with planned, actual, remaining, utilization bar, status badge; month totals.
- Create/edit budget: choose month, add expense categories with planned amounts; support "Copy from previous month" as a starting point (new budget only).
- Detail view: per-category planned, actual, remaining, utilization, status; category actual includes refunds; unbudgeted categories listed separately.
- Delete budget (soft) with confirmation; budget data never changes transactions.
- Over-budget and ≥80% alerts appear in Dashboard and produce a notification once per threshold per budget category per month.

### 6.5 Life Planner & Calendar

- FullCalendar views: year (12-month mini-grid via list/multi-month view), month, week, day, plus an agenda list. Default view month.
- Events colored by category; completed/cancelled events styled muted.
- Filters: category, status.
- Create/edit event via modal/drawer: title, description, category, start/end date-time, all-day, location, status, reminder lead time, notes; after creation, manage cost lines, checklist, schedule and attachments on Event Details.
- Event categories: Holiday, Birthday, Anniversary, Travel, Appointment, Deadline, Personal, Other.
- **Built-in Vietnamese holiday suggestions (D20):** Calendar shows a dismissible "Ngày lễ Việt Nam" suggestion surface for the visible year, backed by a deterministic catalog:
  - Public holidays: Tết Dương lịch (1/1), Tết Nguyên Đán (multi-day, lunar), Giỗ Tổ Hùng Vương (10/3 lunar), Ngày Giải phóng miền Nam (30/4), Ngày Quốc tế Lao động (1/5), Quốc khánh (2/9).
  - Common traditional observances (suggested, not official days off): Rằm tháng Giêng (15/1 lunar), Tết Đoan Ngọ (5/5 lunar), Lễ Vu Lan (15/7 lunar), Tết Trung thu (15/8 lunar), Ông Công Ông Táo (23/12 lunar).
  - Lunar dates come from a versioned, vetted calendar table in code (or a deterministic lunar-calendar library) and are covered by tests; no provider or LLM is asked to compute them.
  - The user chooses individual holidays or "Thêm tất cả", optionally picks a reminder lead time (default 1 day), and confirms. Imported holidays become ordinary personal events with category `HOLIDAY`, `allDay = true`, and a `holidayKey` for idempotency. Existing active events with the same key are skipped, never duplicated. Imported events can be edited or deleted like any other event; deleting one allows re-importing it later.
  - Holidays are **never auto-created silently**. The catalog can be queried and imported via API even when the suggestion UI is dismissed.
- **Create by Assistant (D20):** Calendar and the New Event dialog offer a secondary "Tạo bằng trợ lý" action (and `/assistant` exposes the same event-drafting mode). A natural-language event request becomes a `PENDING` event draft that the user reviews, edits and explicitly confirms before an event is created. The assistant never edits/deletes existing events.
- Click event → Event Details; click empty day → create event prefilled with that date. Drag-and-drop rescheduling is disabled in v1 to avoid accidental moves; reschedule via the edit form.
- Reminder options: none, at start, 15 min, 1 hour, 1 day, 1 week. One notification record is generated for the user when due (always in-app; external channels follow D21 preferences and never duplicate it).

### 6.6 Event Management (Event Details)

- Header: title, category, status, date/time, location, reminder, edit/delete/status actions. There are no participants or assignees.
- Overview: budget summary (estimated = Σ planned lines, actual = Σ net linked expenses, variance, utilization), days until start, linked shopping items count, checklist progress.
- **Cost breakdown (EventExpense lines):** title, optional expense category, planned amount, actual (from linked transaction or 0), variance. User can add/edit/delete unlinked lines; link an existing expense transaction or create a new expense prefilled with the line category and description. A transaction can be linked to at most one line. A line with a linked transaction cannot be deleted until unlinked; a transaction linked to an event line cannot be deleted until unlinked.
- Actual linked expenses update automatically and include refunds. Link constraints: the transaction must be an active `EXPENSE` owned by the user; if creating a new expense, normal transaction validation and ownership apply.
- **Schedule/itinerary:** ordered items with title, start, optional end, location, notes.
- **Checklist:** ordered items with title, optional due date, done toggle, progress count. No assignee.
- **Shopping list:** items with `eventId = event.id`, showing planned estimate and purchased actual; "Add item" opens the Shopping planner prefilled with the event.
- **Notes:** plain text (line breaks preserved).
- **Attachments:** same private uploader as transactions, max 5 files.
- Event delete: soft delete with confirmation; linked transactions remain in the ledger and are unlinked from the deleted event; shopping items remain and lose the event link (confirmation messaging explains this). Event status `CANCELLED` or `POSTPONED` keeps the event visible and can be restored; `COMPLETED` moves focus to actual review.
- Marking purchase for an event-linked shopping item automatically creates an EventExpense line (`title = item.name`, `plannedAmount = item.estimatedPrice ?? 0`, linked transaction). Reverting that purchase removes the auto-created line.

### 6.7 Annual Goals

- Goals belong to the user and to a plan year. `startDate` and `deadline` must fall inside the plan year; `startDate ≤ deadline`.
- `AMOUNT` goal: title, description, category (Savings, Travel, Purchase, Emergency Fund, Personal, Other), target amount, start date, deadline, optional monthly allocation override, linked savings goals (owned by the user), status (`ACTIVE`, `ACHIEVED`, `PAUSED`, `CANCELLED`), notes.
- `COUNT` goal: target count (e.g., 3 trips), current count updated via "+1 / edit count" with optional note; no monetary fields. Status can be set manually.
- Progress for `AMOUNT` goals = net contributions to linked savings goals with contribution dates inside `[startDate, deadline]`; progress may exceed 100% but bars cap visually at 100%.
- Cards/list show current/target, percentage, deadline, required monthly allocation, linked savings goals, status. Detail shows contribution timeline and monthly allocation explanation.
- Year selector; summary strip: number of goals, annual savings target, actual annual savings, progress percentage (same formulas as Dashboard/Reports).
- Deleting a goal soft-deletes it; linked savings goals are detached, not deleted. Marking `ACHIEVED` is manual (UI suggests it when progress ≥ 100%).

### 6.8 Savings Management

- Savings goals: name, type (Emergency Fund, Travel Fund, Purchase Fund, General), target amount, start date, optional deadline, status, optional linked annual goal (owned by the user), linked savings account (required, type `SAVINGS`, owned by the user), notes.
- On creation: pick an existing eligible savings account or let FinMate create one automatically named "\<Goal name\> — Savings" with zero opening balance.
- Goal list cards: saved balance, target, progress bar/percentage, deadline, monthly needed to hit the target by the deadline (remaining ÷ inclusive calendar months from the current month through the deadline month, rounded up to a whole VND; `null` when there is no deadline or it has passed; `0` when the target is already reached), linked annual goal. Summary: total saved across savings goals, total target, number of active goals.
- Goal detail: balance, progress, contribution/withdrawal history with running balance, linked savings account balance, quick actions "Add contribution" / "Withdraw".
- Contribution: choose source account (owned by the user, different from the savings account), amount, date, optional note; atomically creates a `Transfer` (purpose `SAVINGS_CONTRIBUTION`) to the goal's savings account and a `SavingsContribution` record. Source may be any active account of the user; source and destination must differ.
- Withdrawal: choose destination account (not the savings account itself), amount ≤ current goal balance, date, note; atomically creates a reverse transfer and record. Withdrawals never count as expenses.
- Edit/delete contribution: atomic with its transfer; edits must keep chronological running goal balance ≥ 0 (no earlier withdrawal may become uncovered). Deleting a contribution that would make a later balance negative is rejected (`GOAL_BALANCE_CONFLICT`). Contributions are not allowed to target archived accounts.
- Editing goal metadata: name, type, target, dates, status, notes, linked annual goal (same user). Linked savings account can only be changed while zero contributions exist. Deleting a savings goal that has contributions is blocked (`409 SAVINGS_GOAL_HAS_CONTRIBUTIONS`); the user must withdraw the balance and archive/close the goal, or set status `CANCELLED`, which stops new contributions but keeps history.
- Savings accounts keep their own account balance; goal balance and account balance may differ if the account is linked to multiple goals or has an opening balance.

### 6.9 Shopping Planner

- Planned purchases list with filters: status, priority, event, savings goal, planned date range; sort by planned date/priority/price. Summary of planned estimated total, overdue items count, purchased this month actual total.
- Item fields: name, url, estimated price, actual price (after purchase), planned purchase date, priority (Low/Medium/High), optional event (owned by the user), optional related savings goal (owned by the user), notes, status (`PLANNED`, `PURCHASED`, `CANCELLED`).
- Planned purchases never affect balances or reports actuals.
- "Mark purchased" flow: requires actual price (> 0), funding account, expense category, purchase date (default today); creates exactly one `EXPENSE` transaction, sets status `PURCHASED`, `purchasedAt`, `actualPrice`, `transactionId`; if the item is linked to an event, creates the EventExpense line too — all in one database transaction with row lock on the item.
- Duplicate protection: repeat call returns `409 SHOPPING_ITEM_ALREADY_PURCHASED`; no second transaction.
- "Revert purchase": only when the linked transaction has no active refunds; soft-deletes the transaction, deletes the auto-created event line, and resets the item to `PLANNED`. With active refunds, returns `409 SHOPPING_ITEM_HAS_REFUNDS`; on an item that is not `PURCHASED`, returns `409 SHOPPING_ITEM_NOT_PURCHASED`.
- While `PURCHASED`: editing `actualPrice` atomically updates the linked transaction (subject to refund cap); changing name/notes/url/savings goal is allowed; changing event/status directly is restricted (revert first). Cancel only applies to `PLANNED` items.
- Delete `PLANNED`/`CANCELLED` items; purchased items must be reverted first.

### 6.10 Reports & Analytics

- **Monthly report** for a month (the user's ledger): income, gross expenses, refunds, net expenses, net cash flow, actual savings, planned savings, savings variance, budget comparison table (planned/actual/remaining/utilization/status), unbudgeted net expenses, category breakdown with % of net expenses, and transaction count.
- **Annual report** for a year (the user's ledger): annual income, gross expenses, refunds, net expenses, net cash flow, actual savings, planned savings, annual savings target, annual savings progress %, variance vs. target; 12-month performance table (income, net expenses, net cash flow/actual savings, planned savings, budget planned/actual); savings goal completion list; category breakdown; best month and worst month by net cash flow (among months with any ledger activity; tie → earliest month); goals overview.
- Budget actuals are computed from the budget's own category lines so category overlaps never double count.
- **Exports:** monthly and annual reports export to `.xlsx` (ExcelJS) and `.pdf` (PDFKit with bundled Noto Sans for Vietnamese diacritics). Exports are exact renderings of the same report service data; monetary values in XLSX use numeric cells with `#,##0` formatting (or exact string if > 15 digits, a practical impossibility under validation). Exports are presentation artifacts, not accounting sources.
- Empty states explain when there is no activity; exports still produce a valid report with zeros and a "No activity" note.

### 6.11 Financial Forecast

- Stateless what-if simulation; **no writes to actual tables**.
- Inputs: horizon in months (1–24, starting next calendar month), baseline mode (`TRAILING_3_MONTHS` or `CUSTOM` monthly income/expenses), optional opening liquid balance override, include planned shopping/events toggles, safety buffer, and a list of adjustments (label, direction `INCOME|EXPENSE`, amount, start month, optional end month = monthly recurring; omit end month for one-time).
- Baseline trailing average: mean monthly income and mean monthly net expenses over the three complete calendar months immediately preceding the start month (i.e., before next month). If fewer than three months of history exist, average over available months; if no history, zero.
- Planned inclusions (when toggled on): unpurchased `PLANNED` shopping items with a planned date inside the forecast month (estimated price), and active events starting in the forecast month with unlinked cost-line planned amounts. Items without a date and overdue items are excluded and reported as `unscheduledShoppingTotal`.
- Each month outputs opening liquid balance, baseline income/expenses, planned shopping, planned events, adjustments, total income, total expenses, net cash flow, closing liquid balance, and a flag `negativeCashFlow`.
- Annual assessment per calendar year touched by the horizon: annual savings target (F11), projected annual savings (F16), attainment % (F17), shortfall/surplus, `complete` flag when full-year projection is available. For the current year, actual YTD savings + remaining projected months; for future years, all 12 months require coverage.
- UI: assumption panel, baseline preview, month-by-month table with negative months highlighted, balance trajectory line chart, annual target gauge, preset scenarios ("Buy an item", "Extra travel spending", "Income change", "Save more each month") that only fill adjustments.
- Forecast never changes reports, budgets, goals or balances.

### 6.12 FinMate Assistant

**Purpose.** Let the user record daily expenses and income by typing or speaking naturally in Vietnamese or English instead of filling manual forms — while never risking silent corruption of the ledger. Example utterance: *"sáng nay ăn phở 45k, cà phê 30 nghìn, chiều grab 52k"* → three draft expense items of 45,000 ₫, 30,000 ₫ and 52,000 ₫ dated today, awaiting review and confirmation.

**Entry points**

- **Dashboard Quick Capture card** (above KPI cards, D16) for the fastest path.
- **`/assistant`** (sidebar "Trợ lý AI"): full composer, draft review panel and capture history; includes an event-drafting mode (D20).
- **Calendar / New Event dialog** (D20): secondary "Tạo bằng trợ lý" action opens the event-drafting composer and returns the confirmed event to the calendar.

**Input modes**

- **Expense/income capture (default):** free-form Vietnamese/English text or voice, max 2000 characters per capture.
- **Event drafting (D20):** free-form Vietnamese/English request such as *"nhắc sinh nhật mẹ 12/3 trước 1 tuần"* or *"thêm Tết Nguyên Đán 2027, nhắc trước 1 tuần"*. The request is parsed into a `PENDING` event draft; it never creates, edits or deletes an event without explicit confirmation.
- **Text (default):** free-form Vietnamese/English text, max 2000 characters per capture.
- **Voice (default path, browser-side):** Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`, `lang = "vi-VN"`). Speech is transcribed in the browser into an **editable text box**; the user can correct the transcript before submitting. No audio leaves the browser. When the API is unsupported, the mic button is hidden/disabled with an explanation: *"Trình duyệt của bạn không hỗ trợ nhập giọng nói. Bạn vẫn có thể nhập bằng bàn phím."*
- **Optional server transcription:** `POST /assistant/transcriptions` accepts multipart audio and is gated by `TRANSCRIPTION_PROVIDER=none|openai|gemini|local` (default `none`). When disabled the endpoint returns `503 TRANSCRIPTION_DISABLED` and the UI offers text input only. Audio is processed for transcription only and is not retained by default.

**Capture → draft → confirm flow**

1. User submits text or an editable transcript. Blank or empty input is rejected client-side and by server validation.
2. Server creates an `agent_captures` row (`user_id`, `inputType` `TEXT|VOICE`, `text`, status `PENDING`, `expiresAt = now + AGENT_DRAFT_TTL_HOURS`) and calls the configured parser provider.
3. The parser returns structured draft items; the server validates them with Zod (max 20 items; excess items are discarded with a warning), persists them in `agent_draft_items` with `position`, and responds with the capture (`id`, `status`, `expiresAt`), its draft items, and a Vietnamese `clarifyingMessage` when no items were recognized.
4. **Nothing is written to the ledger.**
5. User reviews each draft item on the review panel or `/assistant`: edit `type` (`INCOME|EXPENSE`), `amount`, `transactionDate`, `description`, `categoryId`, `accountId`; remove items; or discard the whole capture. Confidence, `needsReview` flags and warnings are shown as review aids.
6. On **Confirm** (`POST /assistant/captures/:id/confirm`), the server row-locks the capture in one database transaction, requires status `PENDING` and `expiresAt` in the future (else `409 CAPTURE_NOT_PENDING`), requires at least one draft item (else `422 CAPTURE_EMPTY`), validates every item — active category owned by the user with kind matching the draft type; active account owned by the user; amount > 0 with ≤ 2 decimals; valid `transactionDate`; non-empty description (else `422 CAPTURE_ITEMS_INVALID`, nothing written) — then creates all `INCOME`/`EXPENSE` transactions atomically, writes `created_transaction_id` on each draft item, sets status `CONFIRMED` and `confirmedAt`, logs one activity entry, and returns the created transactions. Any failure rolls back everything.
7. Repeat confirm returns `409 CAPTURE_NOT_PENDING` and creates nothing. Discard sets status `DISCARDED`. Confirm after expiry returns `409` and the capture is marked `EXPIRED`.

**Draft item fields**

| Field                     | Meaning                                                                                                 |
| ------------------------- | ------------------------------------------------------------------------------------------------------- |
| `type`                    | `INCOME` or `EXPENSE` (default `EXPENSE`; income phrases such as "nhận lương 15 triệu" produce `INCOME`) |
| `amount`                  | Positive VND decimal string with 2 decimals                                                             |
| `transactionDate`         | Calendar date (`YYYY-MM-DD`), resolved from relative phrases or default today in the user's timezone    |
| `description`             | Short label extracted from the phrase (e.g., "ăn phở", "cà phê", "grab")                               |
| `categoryId` / category   | Matched or suggested category of matching kind; may be null and flagged `needsReview`                  |
| `accountId` / account     | Matched or suggested active account owned by the user; may be null and flagged `needsReview`            |
| `confidence`              | 0–1 parser confidence                                                                                   |
| `needsReview`             | True when category/account missing, amount ambiguous, or confidence low                                 |
| `warnings`                | Localized review warnings (e.g., small bare-number assumption, unclear date)                            |
| `createdTransactionId`    | Populated only after a successful confirm                                                               |

**Parsing and provider architecture**

- Provider interface: `ExpenseParserProvider` — provider-agnostic parsing behind one contract.
- `AGENT_PROVIDER = rules | openai | gemini | ollama` (default `rules`); `AGENT_FALLBACK_PROVIDER = rules | none` (default `rules`); `AGENT_TIMEOUT_MS = 15000`; `AGENT_MAX_DRAFTS_PER_CAPTURE = 20`; `AGENT_DRAFT_TTL_HOURS = 24`.
- **Rules provider (default, deterministic, no API key):**
  - Splits a multi-item utterance on punctuation and conjunctions ("sáng nay ăn phở 45k, cà phê 30 nghìn, chiều grab 52k" → 3 items).
  - Parses VND amounts: "45k" → 45000; "30 nghìn" → 30000; "1.5tr" / "1,5 triệu" → 1500000. Small bare numbers (e.g., "200") are interpreted in thousands → 200000 with `needsReview = true` and a warning such as *"Số tiền nhỏ — đã hiểu là 200.000 ₫. Vui lòng kiểm tra."*
  - Resolves relative dates in the user's timezone: "hôm nay", "sáng nay" → today; "hôm qua", "tối qua" → yesterday; defaults to today when absent.
  - Detects income phrases ("nhận lương", "tiền lương", "bonus", "thu nhập") → `INCOME`; everything else defaults to `EXPENSE`.
  - Matches categories by Vietnamese/English keyword synonyms and suggests a category only of the matching kind; unmatched items get `needsReview = true`.
  - Suggests an account by keyword or the user's most recently used active account; otherwise null with `needsReview = true`.
  - If nothing is recognized, returns an empty draft list and a clarifying message (e.g., *"Mình chưa hiểu khoản chi nào. Bạn thử nhập: “cà phê 30 nghìn”."*).
- **Optional LLM providers (`openai`, `gemini`, `ollama`):** only active when explicitly configured with `OPENAI_API_KEY`, `GEMINI_API_KEY` or `OLLAMA_BASE_URL`. They receive only the utterance text, today's date, timezone, active accounts (`id`, `name`, `type`) and categories (`id`, `name`, `kind`). They never receive balances, email, tokens, attachments or any other record. Their structured output is validated with Zod.
- **Fallback and failure:** timeout (`AGENT_TIMEOUT_MS`), network error, provider error or invalid structured output falls back to the configured `AGENT_FALLBACK_PROVIDER` (`rules` by default). If the fallback is `none` or fails, the capture request returns `503 AGENT_UNAVAILABLE` and no capture is persisted. Invalid/empty input never calls a provider. No provider API keys are required by default.

**Persistence**

- `agent_captures`: `id`, `user_id` NOT NULL FK, `input_type` (`agent_input_type`: `TEXT | VOICE`), `text` (editable transcript or typed text), `status` (`agent_capture_status`: `PENDING | CONFIRMED | DISCARDED | EXPIRED`), `clarifying_message`, `provider_used`, `created_at`, `expires_at`, `confirmed_at`, `discarded_at`.
- `agent_draft_items`: `id`, `capture_id` NOT NULL FK, `user_id` NOT NULL FK, `position`, `type` (`agent_draft_type`: `INCOME | EXPENSE`), `amount`, `transaction_date`, `description`, `category_id` (nullable FK), `account_id` (nullable FK), `confidence`, `needs_review`, `warnings`, `created_transaction_id` (nullable FK, set on confirm).
- Both tables are user-owned; all access is filtered by the session `user_id`; cross-user access returns `404 NOT_FOUND`.
- `agent_event_drafts` (D20): `id`, `user_id` NOT NULL FK, `text` (original request), `status` (`agent_event_draft_status`: `PENDING | CONFIRMED | DISCARDED | EXPIRED`), `title`, `description`, `location`, `category` (`event_category`), `start_at`, `end_at`, `all_day`, `reminder_minutes_before`, `notes`, `holiday_key` (nullable, resolved from the built-in catalog), `warnings`, `needs_review`, `provider_used`, `created_at`, `expires_at`, `confirmed_at`, `discarded_at`, `created_event_id` (nullable FK set on confirm). User-owned; all access filtered by session `user_id`; cross-user access returns `404 NOT_FOUND`.

**Event drafting mode (D20)**

1. User submits a natural-language event request from Calendar, the New Event dialog or `/assistant`. The server creates a `PENDING` `agent_event_drafts` row with a 24h TTL (`AGENT_DRAFT_TTL_HOURS`) and parses it with the configured provider (`rules` default, same fallback rules as expense capture).
2. The draft proposes: `title` (required, 1–140 chars), `description`, `location`, `category` (default `PERSONAL`, or `HOLIDAY` when a catalog holiday is named), `startAt`, `endAt`, `allDay`, `reminderMinutesBefore` (one of the standard options: off, at start, 15 min, 1 hour, 1 day, 1 week; default 1 day for holidays), `notes`, and `warnings`/`needsReview`.
3. **Holidays resolve from the built-in Vietnamese holiday catalog only (D20).** If a request names a catalog holiday and year (e.g., "Tết Nguyên Đán 2027", "Trung thu 2027"), the provider returns the holiday identifier or name and year; the server resolves the exact date from the deterministic catalog and sets `holidayKey`. The provider never computes or invents a lunar date. If the catalog has no vetted date for the requested year, the draft is flagged `needsReview` with a Vietnamese warning and the date field remains empty for the user to fill. If the request names a holiday without a year, the next upcoming occurrence in the user's timezone is used and stated in the draft.
4. **Nothing is created yet.** The review panel shows the draft card with the banner *"Bản nháp — chưa lưu vào lịch. Kiểm tra và xác nhận để tạo sự kiện."* The user can edit any field, discard the draft, or confirm.
5. On **Confirm** (`POST /assistant/event-drafts/:id/confirm`), the server row-locks the draft in one database transaction, requires status `PENDING` and `now < expiresAt` (else `409 EVENT_DRAFT_NOT_PENDING`), validates all fields with the same rules as manual event creation (`422 EVENT_DRAFT_INVALID`; for example `endAt > startAt`, title non-empty, reminder offset in the allowed set), creates **one new** `events` row (including `holidayKey` when present) with status `PLANNED`, sets the draft `CONFIRMED` with `created_event_id`, writes one activity entry (`assistant.event_draft.confirmed`), and returns `{ draft, event }`. Any failure rolls back everything.
6. Repeat or concurrent confirm returns `409 EVENT_DRAFT_NOT_PENDING` and creates nothing; expired drafts cannot be confirmed and are marked `EXPIRED` (lazily and by the daily cleanup job). Discard sets `DISCARDED` and creates nothing; discarded and expired drafts remain read-only in history.
7. Event drafts never modify an existing event — not even the one with the same `holidayKey` or title. If an active event with the same `holidayKey` already exists when confirming, the server returns `409 HOLIDAY_ALREADY_ADDED` and creates nothing.

**History**

- Capture history list (newest first, paginated): input type (text/voice), timestamp, status (`PENDING`, `CONFIRMED`, `DISCARDED`, `EXPIRED`), item count, total draft amount, text snippet. Event drafts are listed in the same history with type `EVENT`, status, proposed title/date and — for `CONFIRMED` drafts — a link to the created event.
- Capture detail shows draft items, warnings, and — for `CONFIRMED` captures — links to the created transactions; event-draft detail shows the draft fields and, for `CONFIRMED` drafts, the created event link.
- History is strictly the user's own; accessing another user's capture or event draft by id returns `404 NOT_FOUND`.

**Limits and lifecycle**

- Max 2000 characters per capture or event-draft request; max 20 draft items per capture; one event per event draft; all drafts (capture and event) expire 24h after creation (`AGENT_DRAFT_TTL_HOURS`).
- A daily cleanup job marks stale `PENDING` captures and event drafts `EXPIRED`; confirm also checks expiry lazily.
- Only `PENDING` captures and event drafts can be confirmed, once. `CONFIRMED`, `DISCARDED` and `EXPIRED` are terminal.

**Privacy and trust**

- Drafts are visually separated from the ledger with the banner: *"Bản nháp — chưa ghi vào sổ. Kiểm tra và xác nhận để tạo giao dịch."* Primary action: **"Xác nhận & ghi vào sổ"**.
- The app never shows assistant output as if it were already recorded; KPI cards refresh only after confirm succeeds.
- Raw utterances and amounts are never logged at info level. Logs contain only capture id, input type, provider name, latency, item count, outcome and error codes. Request-body logging is redacted for `/assistant/*`.
- Settings shows which parsing provider is active and, when an external provider is configured, a note that utterance text plus active account/category names are sent to that provider.
- Voice audio never leaves the browser in the default path, and server transcription is disabled unless an operator enables it.

**UI states**

- Loading: "Đang phân tích…" with a skeleton review panel.
- Empty: no history yet — *"Chưa có bản nháp nào. Hãy thử: “sáng nay ăn phở 45k, cà phê 30 nghìn”."*; empty parse result shows the server's `clarifyingMessage` with the original text preserved for editing.
- Error mapping: `CAPTURE_EMPTY` (422) — nothing to record; `CAPTURE_ITEMS_INVALID` (422) — per-field highlights on offending drafts, nothing created; `CAPTURE_NOT_PENDING` (409) — capture already confirmed/discarded/expired; `AGENT_UNAVAILABLE` (503) — suggestion to retry or use manual Quick Add; `TRANSCRIPTION_DISABLED` (503) — fall back to typing; network error — retry without losing the draft.
- Voice: mic button shows listening state with an `aria-live` announcement ("Đang nghe…"); unsupported browser hides the mic with an explanation; transcript remains editable.

**What the Assistant never does**

- Never writes to, edits or deletes ledger transactions, transfers, refunds, accounts, budgets, goals, events, shopping items or recurring rules directly. On explicit confirmation it creates **new** transactions from a capture or a **new** event from an event draft; it never updates or deletes any existing record.
- Never creates a transaction or event without the user's explicit confirm; never confirms on behalf of the user.
- Never creates transfers, refunds, budget lines, goals or shopping items; it only drafts `INCOME`/`EXPENSE` transactions and new events of the user.
- Never computes or invents Vietnamese holiday or lunar-calendar dates: holiday dates come only from the deterministic built-in catalog (D20). It never imports a holiday automatically.
- Never deletes, reschedules or edits an existing event, including one previously imported from the holiday catalog.
- Never reads or references another user's data, and never exposes `userId` in payloads.
- Never uploads or stores voice audio by default; never logs raw utterances or amounts at info level.
- Never forces a category or account: uncertain fields stay empty, flagged `needsReview`, and must be completed before confirm succeeds.

### 6.13 Notifications & Activity

**Source of truth and generators**

- In-app notification center (bell) with unread count; list, mark one/all read. Notifications are addressed to the owning user and every notification is always persisted in-app first — external channels never replace or suppress the in-app row. Notifications older than 60 days are removed by the daily clean-up job (with their delivery ledger rows).
- Event reminder job (every 5 minutes): finds active events whose reminder time has passed and creates one notification for the user. Dedupe key `event_reminder:{eventId}:{startAtISO}:{offsetMin}` includes event id, start timestamp and offset. Reminders are generated by this deterministic scheduler job only — never by an AI provider.
- Budget alerts: computed live on Dashboard; persisted notifications created by a post-mutation check and a daily job when a category crosses 80% or 100% in the current month. Dedupe key includes budget id, category id, year-month and threshold.
- Shopping due alert: one notification at 09:00 local time on `plannedPurchaseDate` for `PLANNED` items (and one overdue summary is shown on Dashboard without notification).
- Goal deadline alert: 7 days before an active amount goal's deadline if progress < 100%.

**Optional external channels (D21)**

- Channels: **In-app** (always on, mandatory), **Web Push** (browser/PWA push via VAPID), **Email** (server-configured provider, sent to the account email) and **Zalo ZNS** (Zalo Official Account message to the user's linked Zalo identity). All external channels are **off by default** and each can be disabled server-side (`NOTIFY_WEB_PUSH_ENABLED`, `NOTIFY_EMAIL_ENABLED`, `NOTIFY_ZALO_ENABLED`); a disabled channel is shown as "Chưa khả dụng" and cannot be enabled by the user.
- Per-user notification preferences: enabled channels (`webPush`, `email`, `zalo`), per-channel notification types (`EVENT_REMINDER`, `BUDGET_THRESHOLD`, `SHOPPING_DUE`, `GOAL_DEADLINE`), and quiet hours (`quietHoursStart`, `quietHoursEnd` in the user's timezone). Defaults: no external channel enabled; no type selected; quiet hours off. If quiet hours are enabled, external deliveries outside the window are skipped and recorded as `SUPPRESSED_QUIET_HOURS`; in-app notifications are never suppressed.
- Delivery fan-out: when a notification is created in-app, the dispatcher consults the user's preferences and attempts each eligible external channel asynchronously, with a delivery ledger row per `(notificationId, channel)` unique constraint. Statuses: `PENDING → SENT | FAILED | SKIPPED | SUPPRESSED_QUIET_HOURS | SUPERSEDED`. Bounded retries (max 3 attempts with backoff) apply only to transient failures; a permanent provider error is recorded as `FAILED` and never blocks or deletes the in-app notification. Re-dispatching the same `(notificationId, channel)` cannot send twice.
- **Privacy-preserving payloads:** external messages contain only the notification type, a generic Vietnamese title/body template (e.g., "Bạn có một sự kiện sắp diễn ra trong FinMate.") and an in-app link (e.g., `/calendar` or `/notifications`). They **never** contain amounts, balances, account names, transaction descriptions, event titles/notes, assistant text, email addresses or any other financial detail. The user can open FinMate to see details after authentication.
- Web Push: frontend registers a service worker and subscribes with the VAPID public key after the user explicitly enables the channel; subscription endpoints are stored per user and pruned when the push service answers `404`/`410`. Unsubscribing disables the channel for that browser. Requires HTTPS (or localhost in development).
- Email: requires server email configuration (`EMAIL_PROVIDER`, `EMAIL_FROM`, SMTP or provider key). No verification email flow is required for enabling the channel; the address is the immutable account email.
- Zalo ZNS: the user links their Zalo identity through the configured Zalo Official Account flow; the link state is short-lived, single-use and user-owned. ZNS delivery requires an approved template and incurs provider fees. If linking is not completed or the provider is not configured, the channel stays unavailable. Unlink revokes the stored Zalo identity reference.
- Provider unavailability returns `503 NOTIFICATION_PROVIDER_UNAVAILABLE` for synchronous test/send endpoints; notification generation itself still succeeds in-app and the ledger records the failed attempt.

**Activity**

- All mutations — including assistant capture confirm/discard and event-draft confirm/discard, holiday import and notification preference changes — write an `ActivityLog` entry in the same database transaction. The activity actor is always the user.

### 6.14 Settings

- **Profile:** display name, timezone, locale display, password change (requires current password), active sessions / sign out of all devices (revokes refresh token families). Email is fixed in v1; changing it requires a verification flow that is out of scope.
- **Categories:** list income/expense categories; add custom, rename, change icon/color, archive custom categories. Archiving hides a category from new entries; historical transactions keep their category. System categories cannot be archived or deleted; a custom category that is still referenced can be archived but not deleted.
- **Recurring transactions:** manage templates, pause/resume, view generated occurrences.
- **Notifications ("Thông báo", D21):** a dedicated tab where the user toggles each available external channel (Web Push, Email, Zalo ZNS), enables the browser push subscription, links/unlinks Zalo, selects which notification types are delivered per channel, and sets quiet hours (start/end time, timezone shown). Each channel shows its availability state and a plain-language privacy note stating that external messages contain only generic content and a FinMate link, never amounts or financial details. The tab also shows recent external delivery statuses (sent, failed, skipped, suppressed) and lets the user resend a failed delivery. In-app notifications cannot be disabled.
- **Assistant & AI:** display active parsing provider (`AGENT_PROVIDER`), active fallback, transcription availability (`TRANSCRIPTION_PROVIDER`), draft TTL, and a plain-language privacy note (what text is sent to an external provider when configured; voice audio stays in the browser by default; no raw utterances logged). Notes that event drafting/holiday dates resolve from the built-in Vietnamese holiday catalog, never from an LLM, and that no event is saved without explicit confirmation.
- **Data & privacy:** explanation of private local attachment storage, export links, sign out. No group settings.

### 6.15 Authentication & Onboarding

- Register (email, password, display name), login, logout, refresh. Password reset / forgot-password is out of scope for v1 (no email delivery). Users can change their password while logged in. Include password strength guidance.
- On successful registration, the system creates the user, seeds the 15 default categories, and routes to `/onboarding`.
- Onboarding is a short personal setup: welcome, confirm display name/timezone (default `Asia/Ho_Chi_Minh`), optionally create a first account with opening balance, optionally create a first monthly budget — all skippable — then continues to `/dashboard`. There is no access-code or group setup step.
- All application routes except `/login`, `/register` require a valid session; an unauthenticated request redirects to `/login` with return path. A newly registered user who skips onboarding lands on `/dashboard` with empty-state CTAs.

---

## 7. Financial Business Rules (Testable)

| ID    | Rule                                                                                                                                                                                                                                                                                                                                                                                    |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BR-01 | Income increases the funding account balance and counts in income.                                                                                                                                                                                                                                                                                                                      |
| BR-02 | Expense decreases the funding account balance and counts in gross expenses.                                                                                                                                                                                                                                                                                                             |
| BR-03 | Transfers subtract from the source account, add to the destination account, and never count as income, expense or budget actual.                                                                                                                                                                                                                                                        |
| BR-04 | Planned budgets, annual goals, savings goals, event estimates and unpurchased shopping items never affect account balances, income, expenses or budget actuals.                                                                                                                                                                                                                         |
| BR-05 | Actual expenses exist only as `EXPENSE` transactions. Every EventExpense actual, Shopping purchase actual, and Budget actual traces to ledger transactions.                                                                                                                                                                                                                              |
| BR-06 | Every owned record belongs to exactly one user via `user_id NOT NULL`. The server derives the user from the session; payloads never include `userId`; there are no roles or per-record permissions.                                                                                                                                                                                                       |
| BR-07 | Every `EXPENSE` has an explicit active funding account owned by the user; every referenced category must be active and owned by the user (system categories are owned implicitly by every user via the seed).                                                                                                                                                                           |
| BR-08 | A savings contribution/withdrawal between the user's accounts is a transfer, never an expense or income.                                                                                                                                                                                                                                                                                |
| BR-09 | A refund is a contra-expense linked to an EXPENSE; it is never income. Cumulative active refunds ≤ original expense amount.                                                                                                                                                                                                                                                             |
| BR-10 | Recurring generation is idempotent: at most one transaction per (rule, occurrence date), even across retries/crashes/deletion of the generated transaction.                                                                                                                                                                                                                             |
| BR-11 | All money math uses exact decimal arithmetic (PostgreSQL `NUMERIC` + Prisma Decimal); JS `number` arithmetic is forbidden for money.                                                                                                                                                                                                                                                     |
| BR-12 | A refund copies the original expense's user, category, account and currency. It cannot target income or another refund.                                                                                                                                                                                                                                                                 |
| BR-13 | An original expense with active refunds: amount cannot be reduced below refunded total; account/category/type cannot change; deleting is blocked until refunds are deleted.                                                                                                                                                                                                              |
| BR-14 | Default transaction date = today in the user's timezone; period attribution uses `transactionDate` (a calendar date), never `createdAt`.                                                                                                                                                                                                                                                |
| BR-15 | Deleting records is soft deletion (`deletedAt`) for transactions, transfers, budgets, annual goals, savings goals, contributions, events, shopping items, recurring rules and attachments. Accounts and categories are archived instead; hard delete is allowed only when unreferenced. Deleted records never appear in lists, reports or balances. Activity is logged.                     |
| BR-16 | Every ledger mutation, purchase, refund, contribution reversal, recurring generation and assistant confirm runs in a database transaction.                                                                                                                                                                                                                                              |
| BR-17 | Savings withdrawal ≤ goal current balance. Contributions/withdrawals keep the chronological running goal balance ≥ 0.                                                                                                                                                                                                                                                                   |
| BR-18 | Marking a shopping item purchased creates exactly one expense; repeat calls cannot create another.                                                                                                                                                                                                                                                                                     |
| BR-19 | Any write referencing an account, category, event, shopping item, goal or attachment that is not owned by the authenticated user returns `404 NOT_FOUND`; any request for another user's resource returns `404 NOT_FOUND`.                                                                                                                                                              |
| BR-20 | Event linked transactions must be active `EXPENSE` records owned by the same user as the event.                                                                                                                                                                                                                                                                                         |
| BR-21 | Annual goal dates must lie within its plan year and start ≤ deadline. Annual target includes `ACTIVE` and `ACHIEVED` goals, excludes `PAUSED`/`CANCELLED`.                                                                                                                                                                                                                              |
| BR-22 | System categories cannot be archived or deleted. A custom category that is referenced by any record (transactions, recurring templates, budgets, events, savings goals) can be archived but not deleted.                                                                                                                                                                                |
| BR-23 | A budget has at least one item; each item has planned amount > 0; category is an `EXPENSE` category. One active budget per user per month.                                                                                                                                                                                                                                               |
| BR-24 | Refunds, transfers and savings movements never alter budget planned amounts.                                                                                                                                                                                                                                                                                                            |
| BR-25 | An assistant capture and its draft items create **no** ledger rows, balances or report effects. Ledger transactions exist only after the user explicitly confirms a `PENDING` capture.                                                                                                                                                                                                   |
| BR-26 | Confirm is atomic and `PENDING`-only under a row lock: either all draft items become transactions or none do. Repeat confirm returns `409 CAPTURE_NOT_PENDING` and never creates duplicates.                                                                                                                                                                                              |
| BR-27 | The assistant never edits, deletes or re-categorizes existing ledger transactions or any other existing records; it only proposes drafts and, on confirm, creates new `INCOME`/`EXPENSE` transactions. It never creates transfers or refunds.                                                                                                                                             |
| BR-28 | Provider output is validated with Zod. Provider timeout, error or invalid output falls back to the configured fallback provider (`rules` by default); if fallback is `none` or fails, the capture request returns `503 AGENT_UNAVAILABLE` and persists no capture. Empty/invalid input never calls a provider. Default rules provider requires no API keys.                                   |
| BR-29 | Confirm validates every draft item: category owned by the user and active with kind matching the draft type; account owned by the user and active; amount > 0 with ≤ 2 decimals; valid `transactionDate`; non-empty description; at least one item and at most 20. Any invalid item returns `422 CAPTURE_ITEMS_INVALID`; zero items returns `422 CAPTURE_EMPTY`; nothing is written. |
| BR-30 | Voice input is transcribed in the browser via the Web Speech API into an editable transcript; audio is not stored or uploaded by default. Optional server transcription returns `503 TRANSCRIPTION_DISABLED` when `TRANSCRIPTION_PROVIDER=none` (default).                                                                                                                                    |
| BR-31 | A `PENDING` capture expires after `AGENT_DRAFT_TTL_HOURS` (default 24h). Expired captures cannot be confirmed (`409 CAPTURE_NOT_PENDING`), are marked `EXPIRED` by lazy check and by a daily cleanup job, and are retained read-only in history.                                                                                                                                         |
| BR-32 | Captures and draft items are user-owned (`user_id NOT NULL`); cross-user access returns `404 NOT_FOUND`. Raw utterances, transcript text and amounts are never logged at info level; provider requests receive only utterance text, today, timezone, active accounts (id/name/type) and categories (id/name/kind).                                                                       |
| BR-33 | Vietnamese holiday dates (solar and lunar) come only from the versioned, vetted built-in catalog and are deterministic; no provider or LLM computes or invents a holiday/lunar date. A holiday not in the catalog for the requested year is never auto-dated; the draft is flagged for manual input.                                                                                      |
| BR-34 | Holiday import is user-initiated and idempotent: a `holidayKey` uniquely identifies a holiday occurrence (e.g., `vn-tet-nguyen-dan-2027`, `vn-quoc-khanh-2027`) per user across active events. Importing an already-added holiday returns `409 HOLIDAY_ALREADY_ADDED` (or is skipped in batch responses) and never creates duplicates; imported events have category `HOLIDAY` and `allDay = true`; deleting an imported event allows re-import. The assistant never imports holidays automatically. |
| BR-35 | Assistant event drafts are user-owned `PENDING` records that create **no** event rows until explicit confirm. Confirm is atomic and `PENDING`-only under a row lock, creates exactly one new `events` row, and repeat or concurrent confirm returns `409 EVENT_DRAFT_NOT_PENDING` without duplicates. Event drafts never update or delete existing events; confirming a draft whose `holidayKey` already matches an active event returns `409 HOLIDAY_ALREADY_ADDED` and creates nothing. Drafts expire after `AGENT_DRAFT_TTL_HOURS` (default 24h) like captures. |
| BR-36 | Event reminders are generated only by the deterministic scheduler job (event id + start timestamp + offset dedupe) and never by an AI provider. The job creates at most one in-app notification per active event/start/offset; rescheduling (new `start_at`) creates eligibility for a new reminder; cancelled/deleted events create no reminder. |
| BR-37 | Every notification is persisted in-app first and is never suppressed or replaced by external channel failures. External channels (Web Push, Email, Zalo ZNS) are opt-in, default off, and server-disableable; a disabled or unconfigured channel cannot be enabled by the user. |
| BR-38 | External delivery is idempotent per `(notificationId, channel)` via a unique constraint and delivery ledger; fan-out never sends twice for the same pair and bounded retries apply only to transient failures. In-app notifications are never suppressed by quiet hours; external deliveries during quiet hours are recorded as `SUPPRESSED_QUIET_HOURS`. |
| BR-39 | External notification payloads contain only the notification type, generic Vietnamese copy and an in-app link. They never contain amounts, balances, account names, transaction descriptions, event titles or notes, assistant text, emails or other financial details. Web Push endpoints, Zalo identity references and email addresses are user-scoped; cross-user access returns `404 NOT_FOUND`. |

---

## 8. Key User Workflows

### W1 — First-run onboarding

1. User registers with email, password and display name → system creates the user and seeds 4 income and 11 expense categories of their own.
2. User lands on `/onboarding`: confirms display name and timezone (`Asia/Ho_Chi_Minh` default), optionally creates a first account (e.g., "Tiền mặt" with opening balance 2,000,000 ₫) and optionally a first monthly budget — each step skippable.
3. Continue to `/dashboard`: hero "Xin chào \<tên\> 👋", empty-state KPIs, Quick Capture card, and "Thêm giao dịch đầu tiên" CTA.
4. No access-code or group setup is required or possible.

### W2 — Capture expenses by text or voice (FinMate Assistant)

1. User speaks (or types) into the Dashboard Quick Capture card: *"sáng nay ăn phở 45k, cà phê 30 nghìn, chiều grab 52k"*. With voice, the Web Speech API (`vi-VN`) transcribes into the editable box in the browser; the user corrects any misheard word.
2. User submits → server parses with the rules provider (default) → `PENDING` capture with 3 draft items: ăn phở 45,000 ₫ (EXPENSE, Food, today), cà phê 30,000 ₫ (EXPENSE, Food, today), grab 52,000 ₫ (EXPENSE, Transportation, today), with confidence/warnings and suggested account.
3. **No transactions exist yet.** The review panel says *"Bản nháp — chưa ghi vào sổ"*.
4. User adjusts one item's category/account, removes nothing, and clicks **"Xác nhận & ghi vào sổ"**.
5. Server atomically creates 3 `EXPENSE` transactions (balances decrease, gross expenses +127,000 ₫), links them to the draft items, marks the capture `CONFIRMED`, and logs one activity entry. Dashboard KPIs, budgets and reports refresh.
6. If the user clicks confirm again, the server returns `409 CAPTURE_NOT_PENDING` and creates nothing.
7. If the user types gibberish, the capture comes back with empty drafts and a clarifying message; it can be edited, discarded or left to expire after 24h.

### W3 — Record a manual expense

1. Transactions → "Add transaction" (or Quick Add) → Expense.
2. Enter amount, category, account, date, description; attach receipt if needed.
3. Save → ledger entry created atomically + activity log; dashboard/report/budget queries invalidate and refresh.
4. If the expense pushes a budget category to ≥80% or >100%, alerts update and a deduped notification is created for the user.

### W4 — Record a refund

1. Open the original expense → "Add refund".
2. Enter amount ≤ remaining refundable, date, description. Category/account shown as fixed.
3. Save → `REFUND` created; original expense shows refunded total and remaining refundable; account balance increases; net expenses and event actual (if linked) decrease; budget actual updates.

### W5 — Transfer and savings contribution

1. Accounts → Transfer: from "Ngân hàng" to "Tiền mặt" 2,000,000 ₫. Income and expenses are unchanged; net worth unchanged.
2. Savings → goal "Quỹ khẩn cấp" → Add contribution 10,000,000 ₫ from "Ngân hàng".
3. System creates a transfer Ngân hàng → savings account of the goal plus a contribution record. Goal progress +10,000,000 ₫; savings account balance +10,000,000 ₫; Ngân hàng −10,000,000 ₫; no income/expense impact.
4. Withdraw 2,000,000 ₫ to "Ngân hàng" → reverse transfer; goal balance decreases; still no expense.

### W6 — Monthly budget review

1. Budgets → select month → create the month's budget with Food 5,000,000 ₫; Transportation 2,000,000 ₫; Entertainment 3,000,000 ₫ (or copy from previous month).
2. Dashboard shows planned, actual (net of refunds), remaining, utilization and alerts.
3. Reports → Monthly → review budget comparison and unbudgeted spending → export PDF/XLSX if needed.

### W7 — Plan and run an event (Đà Lạt trip, personal)

1. Calendar → New Event: Travel, start/end, location Đà Lạt, reminder 1 day, status Planned. No participants to choose.
2. Event Details → add cost lines: Transportation 1,500,000 ₫; Accommodation 2,000,000 ₫; Food 1,000,000 ₫; Activities 500,000 ₫ → estimated 5,000,000 ₫.
3. Add schedule, checklist, shopping list items (event-linked), notes.
4. As costs occur, link an existing expense or create one from the line (expense category, funding account). Actual is computed from the ledger; refunds reduce actual.
5. Purchased event shopping items auto-create lines and actuals. Finish event → status Completed; review variance.

### W8 — Annual goals and savings

1. Annual Goals → 2027 → Amount goal "Tiết kiệm 120,000,000 ₫", Jan 1–Dec 31, monthly allocation auto 10,000,000 ₫.
2. Create/link savings goal "Quỹ khẩn cấp" to the annual goal.
3. Contributions dated inside 2027 count toward annual goal progress. Reports show planned savings 10,000,000 ₫/month and target 120,000,000 ₫ for 2027.
4. Optional count goal "Du lịch 3 lần" manually progresses 0→1→2→3.

### W9 — Shopping purchase

1. Shopping Planner → add "Laptop" estimated 20,000,000 ₫, planned 2027-01-05, priority High, optional savings goal.
2. On purchase, enter actual 19,500,000 ₫, funding account, category Shopping, date → Mark Purchased.
3. Atomic result: one expense transaction + item marked purchased (+ event line if event-linked). Attempting the action again returns conflict and creates nothing.

### W10 — Forecast what-if

1. Forecast → defaults: next 12 months, trailing 3-month baseline, planned shopping/events included, opening liquid balance editable.
2. Add adjustment "Buy laptop" 20,000,000 ₫ expense in Jan; add "Extra travel" 3,000,000 ₫/month Mar–May.
3. Result: monthly closing balance, negative-cash-flow warnings, projected 2027 savings vs. annual target and shortfall. Nothing is saved to the ledger.

### W11 — Month close

1. Reconcile balances against real accounts using Accounts detail.
2. Review Dashboard alerts and unbudgeted categories.
3. Review Annual Goals and Savings balances.
4. Export Monthly report (PDF/XLSX).

### W12 — Add Vietnamese holidays & draft an event with the Assistant (D20)

1. Calendar shows the "Ngày lễ Việt Nam" suggestion card for 2027: public holidays and traditional observances with their dates resolved from the built-in catalog.
2. User selects "Tết Nguyên Đán" and "Quốc khánh", keeps the default reminder 1 day before, and clicks **"Thêm ngày lễ đã chọn"** (or selects one holiday inline). Server creates two `HOLIDAY` all-day events with `holidayKey` values; re-running the import skips them (`HOLIDAY_ALREADY_ADDED` for single import) and creates no duplicates.
3. User clicks **"Tạo bằng trợ lý"** in Calendar and types *"nhắc sinh nhật mẹ 12/3 trước 1 tuần"*. Server returns a `PENDING` event draft (title "Sinh nhật mẹ", category Birthday, start 2027-03-12 all-day or at local start, reminder 1 week) with *"Bản nháp — chưa lưu vào lịch"*.
4. User adjusts the title and confirms → one new event is created, linked from the draft; repeating confirm returns `409 EVENT_DRAFT_NOT_PENDING` and creates nothing.
5. User types *"thêm Tết Trung thu 2027"* → the draft date is resolved from the catalog (not guessed), and no event exists until confirm. A request naming a holiday/year absent from the catalog shows a warning and an empty date field instead of an invented date.

### W13 — Configure external reminders (D21)

1. Settings → "Thông báo": external channels are off by default. User enables Web Push in the browser; the browser asks for notification permission and registers a subscription; the app shows "Đã bật trên trình duyệt này".
2. User enables the "Sự kiện sắp tới" and "Ngân sách" types for Web Push, leaves Email/Zalo off, and sets quiet hours 22:00–07:00.
3. When an event reminder fires, the in-app notification is created once; the dispatcher sends one Web Push containing only "Bạn có một sự kiện sắp diễn ra trong FinMate." and a link, never the event title or cost. A reminder during quiet hours stays in-app with delivery marked `SUPPRESSED_QUIET_HOURS`.
4. On another day the user links Zalo from the same tab and enables Zalo ZNS for event reminders; the provider delivers the approved template message. Unlinking Zalo disables delivery for that channel.

---

## 9. Epics, User Stories and Acceptance Criteria

### 9.1 Story map

| Epic                  | ID    | User story (as the account owner)                                                        | Priority |
| --------------------- | ----- | ---------------------------------------------------------------------------------------- | -------- |
| Auth & Profile        | US-01 | Register, log in, refresh session, log out securely, manage my profile and password      | Must     |
| Onboarding & Categories | US-02 | Complete personal onboarding and start with my own seeded and custom categories        | Must     |
| Accounts              | US-03 | Create accounts with opening balances and see live balances                              | Must     |
| Transactions          | US-04 | Add, edit, delete, filter and search income/expenses                                     | Must     |
| Transactions          | US-05 | Record a refund against an expense without inflating income                              | Must     |
| Transactions          | US-06 | Attach receipts to transactions                                                          | Should   |
| Transfers             | US-07 | Move money between accounts without affecting income/expense                             | Must     |
| Budgets               | US-08 | Plan a monthly budget per category and track utilization                                 | Must     |
| Dashboard             | US-09 | See monthly KPIs, charts, upcoming plans, alerts and safe-to-spend                        | Must     |
| Calendar & Events     | US-10 | Plan events in year/month/week/day views, add Vietnamese holidays (D20) and reminders     | Must     |
| Events                | US-11 | Break down event costs, link actual expenses, manage checklist/schedule/notes             | Must     |
| Shopping              | US-12 | Plan purchases and mark them purchased with duplicate protection                          | Must     |
| Annual Goals          | US-13 | Set annual amount/count goals and track progress                                         | Must     |
| Savings               | US-14 | Track savings goals via transfers and contributions/withdrawals                           | Must     |
| Recurring             | US-15 | Schedule recurring income/expenses without duplicates                                    | Should   |
| Reports               | US-16 | View and export monthly/annual reports                                                    | Must     |
| Forecast              | US-17 | Simulate purchases/spending changes and annual target attainment                          | Should   |
| FinMate Assistant     | US-18 | Capture income/expenses by text or voice and draft events (D20) as drafts and confirm them| Must     |
| Notifications & Activity | US-19 | Receive in-app reminders and budget alerts, optionally on Web Push/Email/Zalo ZNS (D21), and see my activity history | Should   |
| Settings              | US-20 | Manage profile, timezone, categories, recurring rules, notification channels and privacy preferences | Should   |

### 9.2 Acceptance criteria for critical stories

**US-01 Authentication & profile**

- Given valid credentials, when I log in, I receive a short-lived access token (15 min) and an HttpOnly refresh cookie `finmate_rt` (30 days); access token is never stored in localStorage.
- Given an expired access token, the client transparently refreshes once and retries; concurrent 401s reuse one refresh request. A failed refresh redirects to Login.
- Passwords are hashed with Argon2id; refresh tokens are stored only as SHA-256 hashes and rotate on use. Reuse of a revoked refresh token revokes the token family.
- Every response omits `userId`; every query is filtered by the session's `userId`; there are no role or permission checks beyond authentication.

**US-02 Onboarding & categories**

- Registration seeds exactly 15 default categories for that user only: 4 INCOME (Salary, Bonus, Freelance, Other Income) and 11 EXPENSE (Food, Transportation, Shopping, Entertainment, Travel, Gifts, Family, Personal, Utilities, Healthcare, Other).
- A second user sees only their own 15 categories and none of the first user's custom categories.
- Onboarding can be skipped at any step and ends at `/dashboard`; there is no group setup or access-code step anywhere in the auth/onboarding routes.

**US-03 Accounts**

- Opening balance is excluded from income. Current balance equals F1 at all times, including after transaction/transfer/refund edits and deletes.
- An account with any ledger activity cannot be deleted, only archived; archived accounts are hidden from new-entry selectors but remain in history and net worth.
- Account types are exactly `CASH`, `BANK`, `E_WALLET`, `SAVINGS`.
- Creating a transfer between two accounts of a different user is impossible by id: referencing another user's account returns `404 NOT_FOUND`.
- Cross-user read of an account, its detail or its activity returns `404 NOT_FOUND`.

**US-04 Transactions**

- Creating income/expense updates the selected account by ±amount, appears in the list/report for its `transactionDate` period, and logs activity — in one transaction.
- Referencing another user's account, category or transaction returns `404 NOT_FOUND` and writes nothing.
- Filters and search combine with AND; pagination metadata is correct; default list excludes soft-deleted records.
- Deleting an expense with active refunds or an active link to an event line/shopping purchase returns `409` with a specific error code and does not delete.

**US-05 Refunds**

- Refund amount must be > 0 and ≤ original amount − active refunds; a refund of a refund, of income, or in another account/category is rejected.
- After a 2,000,000 ₫ refund on a 12,000,000 ₫ expense: account +2,000,000 ₫; period expenses −2,000,000 ₫ net; income unchanged; budget actual −2,000,000 ₫; event actual −2,000,000 ₫ if linked.
- Deleting the refund frees refundable capacity and reverses the balance effect.

**US-07 Transfers**

- From account must differ from to account; both must be active or archived-consistent per archiving rules and owned by the user.
- Before/after: source −amount, destination +amount, total net worth unchanged, income 0, expenses 0, budgets unchanged.
- A transfer linked to a savings contribution returns `TRANSFER_LINKED_TO_SAVINGS` on direct edit/delete.

**US-08 Budgets**

- Budget actual for Food 5,000,000 ₫ with gross expense 4,000,000 ₫ and refund 500,000 ₫ = 3,500,000 ₫; remaining 1,500,000 ₫; utilization 70.0%; status OK.
- 80% ≤ utilization ≤ 100% → WARNING; actual > planned → OVER. Exact 100% is not OVER.
- Spending in a category not in the budget is excluded from budget actual and reported as unbudgeted.
- Creating a second active budget for the same user/month returns `BUDGET_EXISTS` (409).

**US-09 Dashboard**

- For any month, income, net expenses, net cash flow, actual savings, budget totals and annual progress equal the same values returned by Reports for that month.
- All empty/loading/error states render without layout shift; charts render accessible text summaries/table alternatives.
- Safe-to-Spend appears only for the current month and equals F14 using current month remaining budget, current liquid balances and upcoming planned outflows from today through month end.
- Hero shows "Xin chào \<tên\> 👋" with the single-person sunrise illustration; the Quick Capture card sits above the KPI cards.

**US-10/US-11 Events**

- Calendar renders year, month, week, day and list views; category/status filters apply.
- Event estimated = Σ planned lines; event actual = Σ (linked expense − active refunds). Unlinked lines contribute 0 actual.
- Linking an income, refund, deleted or another user's transaction is rejected (`404 NOT_FOUND` for foreign ids). Creating an expense from a line links atomically.
- A line with a linked transaction cannot be deleted until unlinked; deleting an event keeps transactions and unlinks them, preserving ledger totals.
- Event-linked shopping purchase creates an expense and one event line atomically; revert removes both effects.
- **Holiday catalog (D20):** `GET /calendar/holidays?year=2027` returns deterministic Vietnamese public holidays and traditional observances for 2027 with stable `holidayKey`, localized names, solar/lunar basis and resolved local dates; the same request is byte-for-byte deterministic and no provider/LLM is called. Lunar dates match the vetted catalog test vectors (e.g., Tết Nguyên Đán 2027, Giỗ Tổ Hùng Vương 2027, Trung thu 2027). Years outside the catalog range return `422 HOLIDAY_KEY_INVALID` or an empty/unavailable list per contract; no dates are invented.
- **Holiday import:** `POST /calendar/holidays/import` with selected keys (or all for a year) creates one `HOLIDAY` all-day event per key with `holidayKey`; importing the same key again returns `409 HOLIDAY_ALREADY_ADDED` (single) or skips it in a batch without duplicates; no event is auto-created without this explicit call. Deleting the imported event allows importing that key again. `holidayKey` is unique per user among non-deleted events.
- **Assistant event drafts (D20):** creating an event draft returns a `PENDING` draft and creates zero events; holidays named in the request resolve from the catalog, including year inference; unknown years never produce an invented date. Confirm creates exactly one new event and logs activity; repeat/concurrent confirm returns `409 EVENT_DRAFT_NOT_PENDING`; discard/expiry creates nothing; confirming a draft whose `holidayKey` is already an active event returns `409 HOLIDAY_ALREADY_ADDED`. Drafts never edit or delete existing events and cross-user access returns `404 NOT_FOUND`.

**US-12 Shopping**

- Planned item contributes 0 to actuals. Mark purchased requires actual price > 0, account, category.
- Two concurrent mark-purchased requests: exactly one succeeds; the other receives 409; exactly one expense exists.
- Purchase linked to an event adds an EventExpense line; revert removes it. Revert is blocked when refunds exist.

**US-13/US-14 Goals and Savings**

- Contribution of 5,000,000 ₫ from "Ngân hàng" to the goal's savings account: Ngân hàng −5,000,000 ₫; savings account +5,000,000 ₫; goal balance 5,000,000 ₫; income 0; expense 0; budget unchanged.
- Withdrawal 2,000,000 ₫: goal balance 3,000,000 ₫; savings account −2,000,000 ₫; destination +2,000,000 ₫; no expense. Withdrawal > 3,000,000 ₫ → `INSUFFICIENT_GOAL_BALANCE` (422).
- Contribution deletion/edit that makes a later chronological balance negative → 409 `GOAL_BALANCE_CONFLICT`.
- Annual goal 120,000,000 ₫ with net linked contributions 60,000,000 ₫ → 50.0%; monthly allocation 10,000,000 ₫ for a full 12-month period. Contributions outside the annual goal's date range do not count.
- COUNT goal 0→1→2→3; cannot exceed target count.
- Linking a savings goal or annual goal owned by another user returns `404 NOT_FOUND`.

**US-16 Reports & exports**

- Monthly and annual reports are period-based over the user's ledger only; budget actuals respect each budget's category lines.
- XLSX and PDF exports require authentication, use the same report service data, include period/currency/user labels, and are generated with proper content types. No sensitive data is logged.

**US-17 Forecast**

- Simulate the example in [DEVELOPMENT_ROADMAP.md](./DEVELOPMENT_ROADMAP.md) §4.2 and return the documented monthly closing balances and annual attainment.
- Calling Forecast creates no rows in any ledger/report table.
- Adjustments with months outside the horizon return validation error; negative closing balances are allowed and flagged.

**US-18 FinMate Assistant (text/voice capture)**

- Given the text *"sáng nay ăn phở 45k, cà phê 30 nghìn, chiều grab 52k"*, with the default `rules` provider, capture returns a `PENDING` capture with 3 draft `EXPENSE` items: amounts `"45000.00"`, `"30000.00"`, `"52000.00"`; `transactionDate` = today in the user's timezone; descriptions ăn phở / cà phê / grab; Food / Food / Transportation category matches; confidence and warnings present.
- Amount parsing: "45k" → 45000; "30 nghìn" → 30000; "1.5tr" and "1,5 triệu" → 1500000; a small bare number "200" → 200000 with `needsReview = true` and a warning.
- Date parsing: "hôm nay" / "sáng nay" → today; "hôm qua" / "tối qua" → yesterday; absent date → today.
- Income phrase *"nhận lương 15 triệu"* → one draft `INCOME` item of 15000000; income phrases never default to `EXPENSE`, and all other phrases default to `EXPENSE`.
- Blank/empty input is rejected. Input with no recognizable amount returns a `PENDING` capture with zero draft items and a non-empty `clarifyingMessage`; confirming it returns `422 CAPTURE_EMPTY` and writes nothing.
- **Before confirm:** no transaction row exists for the user; balances, budgets and reports are unchanged.
- **On confirm:** all draft items become real `EXPENSE`/`INCOME` transactions atomically in one database transaction; response includes the created transactions; capture status becomes `CONFIRMED`; each draft item stores its `createdTransactionId`; balances, budgets, dashboard and reports update accordingly.
- **Double confirm:** a second confirm (including concurrent requests) returns `409 CAPTURE_NOT_PENDING`; transaction count is unchanged and no duplicates exist; row lock guarantees exactly one winner.
- **Editing drafts:** the user can change a draft's category, account, amount, date, description or type before confirm; a draft whose category/anchor is empty or whose category kind mismatches the draft type is blocked client-side and, if forced, returns `422 CAPTURE_ITEMS_INVALID`.
- **Removing drafts:** removing one item leaves the remaining items; confirming creates only the remaining ones; removing all items makes confirm return `422 CAPTURE_EMPTY`.
- **Validation:** any invalid item (inactive/archived category, archived account, category of the wrong kind, amount ≤ 0, amount beyond 2 decimals, invalid date, empty description) makes the whole confirm return `422 CAPTURE_ITEMS_INVALID` and creates zero transactions.
- **Provider failure and fallback:** when a configured LLM provider times out (`AGENT_TIMEOUT_MS`) or returns an error/invalid structured output, the server falls back to the `rules` provider and returns valid drafts; when the fallback is `none` or also fails, the request returns `503 AGENT_UNAVAILABLE` and persists no capture. Invalid/empty input never calls any provider. With default configuration (`AGENT_PROVIDER=rules`) no external provider is called and no API key is needed.
- **Provider payload:** the data passed to any external provider contains only the utterance text, today's date, timezone, active accounts (id/name/type) and categories (id/name/kind); it never contains balances, email, tokens or attachments.
- **Isolation:** another user requesting my capture, its draft items, its confirm, its discard, or its history returns `404 NOT_FOUND`; access by list never includes foreign captures; payloads contain no `userId`.
- **Expiry and status:** a `PENDING` capture past `expiresAt` cannot be confirmed; confirm returns `409 CAPTURE_NOT_PENDING` and the capture status becomes `EXPIRED`; the daily cleanup job marks stale `PENDING` captures `EXPIRED`; expired captures remain readable in history.
- **Discard:** discard sets `DISCARDED`, creates no transactions, and the capture can no longer be confirmed (`409 CAPTURE_NOT_PENDING`).
- **Voice:** with the browser Web Speech API supported (`vi-VN`), speaking populates an editable transcript; the user may edit it before submitting; the submitted `inputType` is `VOICE`. When the API is unsupported, the mic is hidden/disabled with a clear Vietnamese explanation and typing remains fully functional. No audio is uploaded or stored in the default path.
- **Server transcription gating:** with `TRANSCRIPTION_PROVIDER=none` (default), `POST /assistant/transcriptions` returns `503 TRANSCRIPTION_DISABLED`.
- **Limits:** input over 2000 characters is rejected; a parse yielding more than `AGENT_MAX_DRAFTS_PER_CAPTURE` (20) items returns at most 20 drafts with a warning.
- **Logging:** capture/confirm requests emit no raw utterance, transcript or amount values at info level; logs include capture id, provider, latency, item count and outcome only.
- **History:** the capture history lists my captures newest-first with status and item count; a `CONFIRMED` capture links to its created transactions; event drafts appear in history with type `EVENT` and link to the created event when confirmed.
- **Event drafting (D20):** *"nhắc sinh nhật mẹ 12/3 trước 1 tuần"* returns a `PENDING` event draft with parsed title, category, date and reminder; no event exists before confirm. *"thêm Tết Nguyên Đán 2027, nhắc trước 1 tuần"* resolves the date from the catalog and sets `holidayKey`, never from the provider. Confirming creates exactly one event atomically; repeat/concurrent confirm returns `409 EVENT_DRAFT_NOT_PENDING`; invalid drafts (end ≤ start, empty title, bad reminder offset) return `422 EVENT_DRAFT_INVALID` and create nothing; expired drafts return `409 EVENT_DRAFT_NOT_PENDING`; a draft with a `holidayKey` matching an active event returns `409 HOLIDAY_ALREADY_ADDED`. The assistant never edits or deletes existing events.

**US-19/US-20 Notifications, Activity & Settings**

- Activity log records every mutation (including assistant capture/event-draft confirm/discard, holiday import and notification preference changes) with actor (the user), action, entity and timestamp, paginated newest-first; all queries filter by the session user.
- Event reminder is generated once per event/start/offset; rescheduling creates eligibility for a new reminder; notifications are only visible to their owning user. The reminder is generated by the deterministic scheduler job, never by an AI provider.
- Budget threshold notification is generated at most once per budget/category/month/threshold.
- **Channels and preferences (D21):** every notification is persisted in-app first; in-app cannot be disabled. Web Push, Email and Zalo ZNS are off by default; enabling requires both a server-enabled channel and explicit user opt-in. Preferences can be read/updated per channel, per notification type and quiet hours (in the user's timezone); disabling a channel stops future deliveries without deleting history. A server-disabled channel returns `422 NOTIFICATION_CHANNEL_UNAVAILABLE` when the user tries to enable/send it.
- **Delivery ledger and idempotency:** each external fan-out writes one `notification_deliveries` row per `(notificationId, channel)`; the unique constraint prevents a second send for the same pair. Transient failures retry up to 3 attempts with backoff; permanent provider failures are recorded `FAILED` without affecting the in-app notification. Quiet-hours skips are recorded `SUPPRESSED_QUIET_HOURS`; a provider outage returns `503 NOTIFICATION_PROVIDER_UNAVAILABLE` on synchronous test endpoints while the notification still exists in-app.
- **Payload privacy:** captured external payload (Web Push JSON, email body, Zalo ZNS template data) contains only notification type, generic Vietnamese template copy and an in-app link; tests assert it contains no amounts, balances, account names, transaction descriptions, event titles/notes, assistant text or email addresses.
- **Web Push / Zalo:** Web Push subscriptions are user-scoped, stored after explicit permission grant, pruned on `404`/`410`, and removable by unsubscribe. Zalo link state is single-use, short-lived and user-owned; linking stores only the provider identity reference; unlinking disables Zalo delivery. Cross-user access to subscriptions, preferences, deliveries or link state returns `404 NOT_FOUND`.
- Settings lets the user update display name/timezone, change password (with current password), manage custom categories, manage recurring rules, configure the "Thông báo" tab (channels, types, quiet hours, delivery status, link/unlink Zalo, browser push subscription), review assistant provider/transcription/privacy notes, and sign out of all devices.
- No settings or endpoints exist for multi-person or role-based features.

---

## 10. Non-Functional Requirements

| Area               | Requirement                                                                                                                                                                                                                                                    |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Security           | Argon2id passwords; JWT access 15 min in memory; opaque rotating refresh token in HttpOnly/Secure/SameSite=Lax cookie (`finmate_rt`); server-side ownership checks on every query with `404 NOT_FOUND` for foreign resources; rate limits on auth and assistant endpoints; no secrets or financial data in logs. |
| Privacy            | Attachments stored privately and downloaded only via authenticated, owner-verified endpoints. Assistant provider data minimisation: only utterance text, today, timezone, active account/category names; no balances, email, tokens or attachments. Raw utterances, transcripts and amounts never logged at info level. Voice audio stays in the browser by default; server transcription disabled unless configured. No public endpoints expose financial data. |
| AI safety          | Assistant only creates `PENDING` drafts (transaction captures and event drafts); ledger/event writes occur solely on explicit confirm, atomically and idempotently. Provider output validated with Zod; deterministic rules fallback; `503 AGENT_UNAVAILABLE` on total failure; draft TTL and limits enforced server-side. Vietnamese holiday/lunar dates come only from the deterministic built-in catalog; the assistant never computes holiday dates, imports holidays automatically, or edits/deletes existing events. |
| External notifications | In-app notifications are mandatory and persisted first; Web Push, Email and Zalo ZNS are opt-in, default off and server-disableable. Delivery is idempotent per `(notificationId, channel)` with bounded retries and a user-scoped delivery ledger. External payloads contain only notification type, generic Vietnamese copy and an in-app link — never amounts, balances, account names, transaction descriptions, event titles/notes or assistant text. Quiet hours suppress only external deliveries. Provider failures never block or delete in-app notifications. |
| Performance        | Dashboard/report endpoints p95 < 800 ms at 20k transactions per user; list endpoints p95 < 400 ms; assistant capture p95 < 2 s with rules provider and bounded by `AGENT_TIMEOUT_MS` (+10%) with external providers; first contentful paint < 2 s on broadband; client bundle code-split by route. |
| Reliability        | Financial writes are atomic. Database backups (daily logical dump + volume backup). Unique constraints as the final guard for duplicates (occurrences, purchase links, refunds via service + lock, capture/event-draft confirm via row lock + `PENDING`-only guard, holiday key per user, notification delivery per notification+channel). Daily jobs for capture/event-draft expiry and notification cleanup; deterministic 5-minute reminder job; async external notification dispatcher with bounded retries. |
| Accessibility      | WCAG 2.1 AA contrast (except decorative charts accompanied by text/table), full keyboard navigation, visible focus rings, labeled form fields, dialogs trap focus and restore it, color is never the only status indicator. Voice controls always have a keyboard/text alternative, mic state is announced via `aria-live`, draft review fields are fully operable by keyboard. |
| Responsiveness     | Desktop ≥ 1280, tablet 768–1279, mobile 375–767. All primary actions usable at 375 px; tables adapt to stacked cards or horizontal scroll with sticky first column. Quick Capture and the draft review panel work on mobile widths.                         |
| Browser support    | Latest two versions of Chrome, Edge, Firefox, Safari; iOS Safari 16+. Voice capture depends on Web Speech API availability; absence degrades gracefully to text input with an explanation.                                                                     |
| Data validation    | Zod schemas in common `@finmate/*` contracts packages used by frontend and backend; server validation authoritative; normalized error details per field; assistant output validated before persistence.                                                      |
| Observability      | Structured JSON logs with request ID, route, status, duration; sensitive fields redacted (including `/assistant/*` bodies); `/health` checks DB and storage. Assistant logs capture id, provider, latency, item count, outcome — never raw utterances or amounts. |
| Maintainability    | Strict TypeScript; lint/format/typecheck in CI; pure calculation module with unit tests; no duplicated business formulas across modules; parser providers behind one interface with common contract tests.                                                     |
| Localization-ready | All copy in frontend message catalogs; dates/numbers via `Intl`; VND + `vi-VN` formatting; assistant draft descriptions and warnings localized.                                                                                                                |
| No floating point  | TypeScript money helpers operate on decimal strings or Prisma Decimal/integer minor units; linter/review rule forbids float arithmetic on money.                                                                                                               |

---

## 11. Out of Scope and Future Backlog

- Multi-user or joint finance collaboration: collective accounts, multiple seats, roles, access codes, and joint goals/budgets.
- Assistant write actions beyond draft creation: editing or deleting existing transactions/events by conversation, creating transfers/refunds/budgets by conversation, importing holidays without user action, or auto-confirming drafts without review.
- Saved assistant conversations, conversational memory across sessions, and custom assistant personas.
- Additional parsing/transcription providers and self-hosted model management UI beyond `rules|openai|gemini|ollama` and `none|openai|gemini|local`.
- Multi-currency accounts with FX rates.
- Bank statement import (CSV/OFX), bank sync, receipt OCR.
- Notification channels beyond Web Push, Email and Zalo ZNS (e.g., SMS, Messenger, WhatsApp, generic webhooks) and password reset via email.
- Holiday catalogs outside Vietnam or editable holiday definitions; automatic holiday import without user confirmation.
- Saved forecast scenarios, debt/loan tracker, investments.
- Native mobile apps, offline mode, real-time presence.
- Drag-and-drop event rescheduling, recurring transfers, split expenses with settlement balances.

---

## 12. Approval Gate

Before implementation proceeds beyond the current state, please confirm or amend:

1. **D1 Single-user ownership:** one private account per user; every owned table has `user_id NOT NULL`; payloads never include `userId`; cross-user access returns `404 NOT_FOUND`; all multi-person constructs and role models are removed.
2. **D2 Money precision:** `NUMERIC(18,2)`, decimal strings across the API, no floating point.
3. **D3/D4 Lifecycle and funding:** registration → seeded categories → personal onboarding → Dashboard; `accountId` indicates where money moved.
4. **D5 Refunds:** contra-expense, same category/account as original, capped at original amount, never income.
5. **D6 Savings:** every contribution/withdrawal is a transfer through a linked `SAVINGS` account owned by the user.
6. **D8/D9/D10 Annual definitions:** amount/count goals, annual target, annual savings progress and planned savings formulas.
7. **D11/D12 Safe-to-Spend and Forecast defaults.**
8. **D16 Visual reference:** FinMate personal Dashboard mockup supplied 2026-12-18; Vietnamese UI adopted for v1; the hero uses "Xin chào \<tên\> 👋" and a single-person sunrise illustration; the Quick Capture card sits above KPI cards; sidebar extras (`Du lịch`, `Công nợ & Quỹ`, `Khoản khác`) show as disabled "Sắp ra mắt" entries. The Dashboard UI preview is built with isolated demo data (including a Quick Capture preview using the local rules parser, Web Speech API and draft review) and is wired to real APIs as increments land.
9. **D17/D18/D19 Assistant:** drafts only until explicit confirm; atomic idempotent confirm; provider-agnostic parsing with `rules` default and fallback; browser Web Speech API voice with editable transcript and no audio upload by default; optional server transcription disabled by default; 2000-char input cap, 20-draft cap, 24h draft TTL, 30-day capture history visibility; raw utterances never logged at info level.
10. **D20 Vietnamese holidays & assistant event drafts:** deterministic built-in Vietnamese holiday catalog (fixed solar + vetted lunar table, no LLM); user-confirmed, idempotent import as `HOLIDAY` events keyed by `holidayKey`; assistant creates `PENDING` event drafts that only become events on explicit confirm; no automatic creation and no edits/deletes of existing events.
11. **D21 Notification channels & preferences:** in-app notifications mandatory and first; optional Web Push (VAPID), Email and Zalo ZNS, all default off and server-disableable; per-user channel/type/quiet-hours preferences; idempotent delivery ledger with bounded retries; external payloads limited to type, generic copy and in-app link, never financial details. Rollout order: In-app → Web Push → Email → Zalo ZNS (ZNS requires an approved Zalo OA/template and provider fees). **Milo Email Digest** (option A, keeps BR-39): opt-in monthly/weekly "your report is ready" email to the account address with only the period, a deep link, a manage link and a signed one-click-confirm unsubscribe link — no figures; default off, needs the server Email channel; one in-app `REPORT_DIGEST` + one email per period (API §16.5).

After approval, implementation proceeds in the increments defined in [DEVELOPMENT_ROADMAP.md](./DEVELOPMENT_ROADMAP.md): 0 Foundation; 1 Auth & profile; 2 Personal onboarding, categories & App shell; 3 Accounts, transfers & ledger core; 4 Transactions, refunds & attachments; 5 Budgets; 6 Dashboard v1 & Financial Overview; 7 FinMate Assistant (agent capture); 8 Calendar & Events; 9 Annual goals & Savings; 10 Shopping Planner & event integration; 11 Recurring; 12 Reports & exports; 13 Forecast + Dashboard finalization; 14 Notifications, Activity & Settings completion; 15 Hardening/E2E/deployment; 16 Vietnamese holiday catalog, assistant event drafts & calendar suggestions (D20); 17 External notification channels & preferences (D21).
