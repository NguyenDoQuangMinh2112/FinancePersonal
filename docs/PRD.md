# CoupleOS — Product Requirements Document (PRD)

> **Status:** Approved — Phase 1 (Product Analysis)
> **Version:** 1.0 · **Date:** 2026-12-18
> **Scope of this package:** Product analysis, architecture, data design, API contract, UI/UX specification and delivery plan. Implementation proceeds incrementally per the roadmap (Increment 0 complete).
> **Companion documents:** [SYSTEM_ARCHITECTURE.md](./SYSTEM_ARCHITECTURE.md) · [DATABASE_DESIGN.md](./DATABASE_DESIGN.md) · [API_SPECIFICATION.md](./API_SPECIFICATION.md) · [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) · [DEVELOPMENT_ROADMAP.md](./DEVELOPMENT_ROADMAP.md)

---

## 1. Executive Summary

CoupleOS is a private financial-and-life planning workspace for two people. It unifies three things that are usually scattered across spreadsheets, banking apps, calendars and notes:

1. **Where the money is and where it went** — accounts, income, expenses, refunds, transfers, budgets and savings.
2. **What we are planning** — events, trips, shopping, annual goals and savings goals.
3. **What it means for the future** — reports, annual targets and what-if forecasts.

The product follows one loop: **PLAN → TRACK → ANALYZE → OPTIMIZE**.

The most important design commitment is **financial truthfulness**. Planned costs never move balances. Transfers and savings contributions are never counted as expenses. Refunds reduce expenses instead of inflating income. Every number on screen must be explainable by a formula in this document and reproducible from the ledger.

---

## 2. Goals, Non-Goals and Success Measures

### 2.1 Product goals

| ID  | Goal                                                                                  | How we know it is met                                                                                                  |
| --- | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| G1  | Give both partners one trustworthy view of household cash flow                        | Dashboard income − expenses equals the ledger for every scope and month                                                |
| G2  | Keep personal and shared money cleanly separated without hiding the household picture | Each record has exactly one ownership scope; Personal A + Personal B + Shared reconciles to Combined                   |
| G3  | Connect planning to money without corrupting actuals                                  | Budgets, events and shopping estimates create zero ledger entries until an actual transaction is recorded              |
| G4  | Make savings progress visible and unambiguous                                         | Users can distinguish monthly cash-flow savings, savings-account balances and goal contributions                       |
| G5  | Answer forward-looking questions                                                      | Forecast projects month-by-month liquid balance, negative-cash-flow months and annual savings-target attainment        |
| G6  | Be pleasant to use every day                                                          | Core actions (add expense, check budget, mark purchase, view calendar) are reachable in ≤ 2 clicks from the main shell |

### 2.2 Non-goals for v1

- No bank aggregation, open banking, card issuing or automatic statement import.
- No multi-currency conversion. VND is the only active currency; the schema keeps a currency column for future expansion.
- No investment portfolio tracking, tax filing, debt amortization or invoicing.
- No more than two members per space, and one active space per user.
- No real-time collaboration (live cursors/presence). Data refresh happens through queries after mutations or window focus.
- No public sharing links, external guest accounts, push/email/SMS notifications or mobile native apps.
- No full offline mode.

### 2.3 Success measures for the first two users

- The household can close a month in under 15 minutes: review dashboard, reconcile accounts, review budgets and savings goals, export the monthly report.
- Every dashboard KPI reconciles to the monthly report for the same month and scope.
- No duplicate transaction can be produced by retrying a purchase, editing a recurring rule or re-running the scheduler.
- All financial rules in §7 are covered by automated tests, including worked examples in [DEVELOPMENT_ROADMAP.md](./DEVELOPMENT_ROADMAP.md).

---

## 3. Users, Roles and Permissions

### 3.1 Members and slots

- A **Couple Space** has exactly two member slots in v1: **A** and **B**.
- The creator of the space occupies **slot A** and has role `OWNER`. The second person joins via an invite code, occupies **slot B** and has role `MEMBER`.
- Roles are administrative, not financial. Both members are equal financial partners for shared records.
- Every owned record carries `ownerMemberId`: `NULL` means **SHARED**; a member in slot A means **PERSONAL_A**; a member in slot B means **PERSONAL_B**. The API exposes these three scopes as `SHARED | PERSONAL_A | PERSONAL_B`.

### 3.2 Permission model

**Default decision (D1): the Couple Space is a transparent trust domain.** Both members can read every record in the space (shared and each other's personal records), and combined reports include all scopes. Write access is ownership-based.

| Action                                                               |         OWNER          |         MEMBER         | Rule                                                                         |
| -------------------------------------------------------------------- | :--------------------: | :--------------------: | ---------------------------------------------------------------------------- |
| View space records, reports, calendar, activity                      |           ✅           |           ✅           | Any space member                                                             |
| Create/edit/delete own personal record                               |           ✅           |           ✅           | Scope must be own personal scope                                             |
| View partner's personal record                                       |           ✅           |           ✅           | Read-only transparency (D1)                                                  |
| Edit/delete partner's personal record                                |           ❌           |           ❌           | `403 FORBIDDEN_SCOPE`                                                        |
| Create/edit/delete shared record                                     |           ✅           |           ✅           | Both members                                                                 |
| Use a personal account as funding source or destination in any write |       Owner only       |       Owner only       | Shared accounts usable by both                                               |
| Edit/delete a ledger record funded from a partner's personal account |           ❌           |           ❌           | Even if the record's scope is SHARED, it moves the partner's account balance |
| Manage categories (custom categories, archive custom ones)           |           ✅           |           ✅           | Space-wide configuration                                                     |
| Archive account                                                      | Owner of account scope | Owner of account scope | Shared accounts either member                                                |
| Create/revoke invite, rename space, change timezone                  |           ✅           |           ❌           | `OWNER` only                                                                 |
| Edit own profile and password                                        |           ✅           |           ✅           | Self only                                                                    |
| View/export reports and activity                                     |           ✅           |           ✅           | Any space member                                                             |

**Authorization predicate for every write:** the actor is a member of the space; if the record scope is personal, the actor occupies that scope; and every referenced personal account belongs to the actor. Shared accounts are usable by both members. This single predicate is enforced in the service layer and tested for every resource.

### 3.3 Scope filter

All analytical screens support a scope switch:

- `COMBINED` — all scopes (default on Dashboard and Reports).
- `SHARED` — shared records/accounts only.
- `PERSONAL_A` — slot A only.
- `PERSONAL_B` — slot B only.

Scope semantics are based on **record ownership**, never on which account paid. A shared expense paid from A's personal wallet still belongs to `SHARED`. Account balances are filtered by **account ownership**.

---

## 4. Decisions on Ambiguities (Require Approval)

The brief leaves several product rules open. Each default below is applied consistently in all companion documents. Approval of this PRD approves these defaults.

| #   | Ambiguity                                      | Proposed default                                                                                                                                                                                                                                                                                       | Why                                                                                                                                                                                   |
| --- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Can partners see each other's "personal" data? | Yes, read-only; only the owner can modify. Combined/per-person reports require this.                                                                                                                                                                                                                   | The brief asks "how much did each person spend?" and "combined reports", and defines a shared Couple Space for two trusted people. A future privacy toggle is possible but out of v1. |
| D2  | Money precision                                | Store `NUMERIC(18,2)` in PostgreSQL. API transfers money as decimal **strings** with 2 decimals (`"5000000.00"`). Never use JS floating point. UI money inputs accept whole VND for actual amounts. Display uses `vi-VN` VND formatting.                                                               | Matches the decimal-precision rule and VND's practical use while keeping exact arithmetic.                                                                                            |
| D3  | Space lifecycle                                | One active space per user, exactly 2 members, slots fixed at join. No member removal or space deletion in v1.                                                                                                                                                                                          | Keeps historical ownership (`PERSONAL_A/B`) stable. Schema permits future multiple spaces.                                                                                            |
| D4  | Ownership vs funding source                    | Expense scope = who the expense belongs to. `accountId` = where money moved. A shared expense may be paid from a personal account; budget/report attribution follows scope.                                                                                                                            | Reflects real couples and keeps "how much did each person spend?" consistent with budgets.                                                                                            |
| D5  | Refunds                                        | A refund is a `REFUND` ledger record linked to an original `EXPENSE`: increases the account balance, reduces net expenses, never counts as income. Same space, scope, category and account as the original. Cumulative active refunds cannot exceed the original amount.                               | Prevents inflated income and makes net spending exact.                                                                                                                                |
| D6  | Savings contributions                          | A contribution always moves money from a funding account into the savings goal's linked `SAVINGS` account via a `Transfer`; a withdrawal is the reverse. Neither is income or expense. Goal progress = contributions − withdrawals.                                                                    | Separates cash-flow savings from savings contributions and keeps account balances real.                                                                                               |
| D7  | Negative account balances                      | Allowed with a warning, not blocked. The one hard cap: savings withdrawals cannot exceed the goal's current balance.                                                                                                                                                                                   | Users must be able to record reality (overdraft, missing opening balance) and fix data later.                                                                                         |
| D8  | Annual goals                                   | `AMOUNT` goals track money via linked savings goals (net contributions within the goal's dates). `COUNT` goals (e.g., "Travel 3 times") track a manually updated count. Annual target = sum of active/achieved `AMOUNT` goals for the year.                                                            | Supports both financial and personal goals without faking a monetary value for a count.                                                                                               |
| D9  | Annual savings progress                        | Actual savings = income − net expenses for the year (YTD for the current year, full year for past years). Savings target = sum of `AMOUNT` annual goals for that year. It is independent of savings-account balances.                                                                                  | Follows the brief's formula exactly and avoids confusing cash-flow savings with goal contributions.                                                                                   |
| D10 | Planned savings                                | A goal's monthly allocation = stored override or `targetAmount / number of months in the goal period` (rounded HALF_UP to 2 decimals). Monthly "Planned savings" = sum of monthly allocations of `ACTIVE` `AMOUNT` goals whose period covers that month.                                               | Gives reports a deterministic "planned savings" figure.                                                                                                                               |
| D11 | Safe-to-Spend                                  | A conservative Dashboard heuristic: `max(0, min(remaining budget, liquid balances − upcoming planned outflows this month)))` when a budget exists; without a budget, the cash side alone. It is labeled an estimate with a formula tooltip.                                                            | Answers "how much can we safely spend?" without assuming future income and without affecting the ledger.                                                                              |
| D12 | Forecast baseline                              | Forecast starts next calendar month, 1–24 months ahead. Baseline monthly income/expenses = average of the trailing 3 completed calendar months (or custom constants). Opening liquid balance defaults to current liquid balance (user-overridable; assumption: no unrecorded flows before next month). | Explainable, deterministic and stateless; no fake precision from seasonality models.                                                                                                  |
| D13 | Attachments                                    | Private local volume storage; max 5 MB per file; JPEG/PNG/WebP/PDF; served only through authenticated API. Max 5 attachments per transaction/event.                                                                                                                                                    | Meets "optional attachment" without external storage dependency.                                                                                                                      |
| D14 | Notifications                                  | In-app only. Generated for event reminders, budget thresholds (80% and 100%), and shopping due dates, with dedupe keys.                                                                                                                                                                                | No external messaging infrastructure in v1; nothing sensitive leaves the app.                                                                                                         |
| D15 | Locale & calendar                              | **Vietnamese UI copy in v1** (amended 2026-12-18 per D16 reference; label set follows `vi-VN`), `Asia/Ho_Chi_Minh` default timezone per user/space, VND formatted with `vi-VN`, Monday week start, dates stored as `DATE` for financial events and `TIMESTAMPTZ` for events/reminders.                                            | Both users are Vietnamese and the approved Dashboard reference uses Vietnamese labels; copy stays centralised so localization remains possible.                                      |
| D16 | Visual reference                               | **Reference Dashboard mockup supplied 2026-12-18.** It is the visual source of truth for layout, navy gradient sidebar, hero banner (rendered as a vector couple-at-sunrise illustration), pastel gradient KPI cards and accent chart palette where it differs from the written direction. Sidebar entries outside approved v1 scope (`Du lịch`, `Công nợ & Quỹ`, `Khoản khác`) render as disabled “Sắp ra mắt” entries only. | Pixel-level alignment with the reference the user supplied, without expanding v1 scope or the data model.                                                                                                                          |

---

## 5. Core Domain Concepts and Financial Truth

### 5.1 Ledger model

CoupleOS uses a **single, derived-balance ledger** per account. Balances are never stored as independent mutable numbers.

| Record                                               |   Affects account balance    | Income? |      Expense?       | Notes                                                             |
| ---------------------------------------------------- | :--------------------------: | :-----: | :-----------------: | ----------------------------------------------------------------- |
| `INCOME` transaction                                 |     + amount to account      |   Yes   |         No          | Salary, bonus, freelance, other income                            |
| `EXPENSE` transaction                                |    − amount from account     |   No    |     Yes (gross)     | Categorized expense                                               |
| `REFUND` transaction                                 |     + amount to account      | **No**  | **Reduces expense** | Linked to original expense; capped at original amount             |
| `Transfer`                                           | − from account, + to account |   No    |         No          | Includes general transfers, savings contributions and withdrawals |
| `SavingsContribution`                                | Through its linked transfer  |   No    |         No          | Tracks goal progress only; money moves via transfer               |
| Opening balance                                      | Starting balance of account  |   No    |         No          | Starting equity, not income                                       |
| Budget / BudgetItem                                  |              No              |   No    |         No          | Plan only                                                         |
| AnnualGoal / SavingsGoal                             |              No              |   No    |         No          | Plan only                                                         |
| Event estimated costs / EventExpense planned amounts |              No              |   No    |         No          | Plan only; actual linked transactions do affect balances          |
| ShoppingItem (PLANNED)                               |              No              |   No    |         No          | Plan only; purchase creates one expense transaction               |

### 5.2 Key terms

- **Net expenses** = gross expenses − refunds in the period.
- **Net cash flow** = income − net expenses.
- **Actual savings** = income − net expenses (same value as net cash flow, used in savings contexts).
- **Savings goal balance** = contributions − withdrawals.
- **Actual annual savings** = income − net expenses for the year.
- **Liquid balance** = sum of balances of accounts whose type is not `SAVINGS`.
- **Net worth** = sum of all account balances (including savings accounts).
- **Planned savings** = monthly allocations of active amount-based annual goals (D10).
- **Current progress** of an annual goal = linked net savings contributions within its date range, or manual count for `COUNT` goals.

### 5.3 Master formulas

All monetary arithmetic is exact to 2 decimals. Percentages are rounded `HALF_UP` to 1 decimal place. Division by zero yields `null` (displayed as "—"), never `NaN` or a fabricated 0%.

| Code | Formula                                                                                                                                                                       |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1   | `Account Balance = openingBalance + Σ INCOME + Σ REFUND − Σ EXPENSE + Σ incoming transfers − Σ outgoing transfers` (non-deleted records only)                                 |
| F2   | `Net Expenses = Σ EXPENSE − Σ REFUND`                                                                                                                                         |
| F3   | `Net Cash Flow = Σ INCOME − Net Expenses`                                                                                                                                     |
| F4   | `Actual Savings = Σ INCOME − Net Expenses`                                                                                                                                    |
| F5   | `Budget Item Remaining = plannedAmount − itemActual`; `itemActual = Net Expenses` for that budget's scope, category and month                                                 |
| F6   | `Utilization % = itemActual / plannedAmount × 100` (planned > 0)                                                                                                              |
| F7   | `Savings Goal Balance = Σ CONTRIBUTE − Σ WITHDRAW`; `Progress % = balance / targetAmount × 100`                                                                               |
| F8   | `Annual Goal Progress = currentAmount / targetAmount × 100` for `AMOUNT` goals; `currentCount / targetCount × 100` for `COUNT` goals                                          |
| F9   | `Monthly Allocation = monthlyAllocationAmount (if set) else round(targetAmount / monthsInGoalPeriod, 2)`                                                                      |
| F10  | `Required Monthly Allocation (as of today) = round(max(0, targetAmount − currentAmount) / monthsRemainingIncludingCurrent, 2)` while deadline ≥ today                         |
| F11  | `Annual Savings Target(year, scope) = Σ targetAmount` of `AMOUNT` annual goals in `planYear = year`, status `ACTIVE` or `ACHIEVED`, matching scope                            |
| F12  | `Annual Savings Progress % = actualSavings(Jan 1 → min(today, year end)) / Annual Savings Target × 100`; 0% if the year is in the future; `null` if target = 0                |
| F13  | `Budget Remaining = Σ planned − Σ itemActual`; `Budget Utilization % = Σ itemActual / Σ planned × 100`                                                                        |
| F14  | `Safe-to-Spend (current month) = max(0, min(remainingBudget, liquidBalances − plannedOutflowsRemainingThisMonth))`; if no budget exists, omit the `min` and use the cash term |
| F15  | `Forecast Closing Balance(m) = Opening Balance(m) + Total Income(m) − Total Expenses(m)`; `Opening Balance(m+1) = Closing Balance(m)`                                         |
| F16  | `Projected Annual Savings(year) = actual YTD savings + projected net cash flow for remaining months of that year` (current year) or sum of 12 projected months (future year)  |
| F17  | `Goal Attainment Forecast % = Projected Annual Savings / Annual Savings Target × 100`                                                                                         |

**Budget status thresholds:** `OK` when utilization < 80%; `WARNING` when 80% ≤ utilization ≤ 100% (exactly 100% is "limit reached", not over); `OVER` when actual > planned. Utilization is computed from actual/planned, not from rounded percentages.

**Budget actual scope:** budget actuals cover only categories present in the budget. Spending in unbudgeted categories is shown separately as `unbudgetedNetExpenses`; it is never silently folded into a budget.

**Event actual:** for each `EventExpense` line with a linked transaction, `lineActual = transaction.amount − Σ active refunds of that transaction`; lines without a transaction have actual 0. Event actual = Σ lineActual. A refund linked to an event transaction therefore reduces the event's actual cost automatically.

**Shopping net cost:** a purchased item records `actualPrice` and creates one linked expense. Refunds are recorded against that expense in the ledger and reduce net spending reports; the item remains purchased.

---

## 6. Feature Breakdown

### 6.1 Dashboard

**Purpose:** Answer "how are we doing this month?" at a glance.

- Period controls: month + year. Scope switch: Combined / Shared / Personal A / Personal B.
- KPI cards: Total income; Net expenses (with gross/refunds detail); Net cash flow / Actual savings; Savings goal balance; Remaining budget; Safe-to-Spend estimate (current month only); Annual savings progress for the selected year.
- Income vs. net expenses bar chart for all 12 months of the selected year (click a month to navigate).
- Annual savings progress card: actual savings YTD, annual target, percentage, projected year-end vs. target from Forecast baseline.
- Upcoming events list: next 5 non-deleted, non-cancelled, non-completed events whose end is in the future (scope-filtered), soonest first.
- Upcoming shopping plans: next 5 `PLANNED` items ordered by planned date (undated last).
- Spending by category: donut of positive net expense by category for selected month + ranked list; net-negative categories are listed separately as "Net refunds".
- Monthly budget overview: top 5 budgets by utilization with progress bars; link to Budget Management.
- Financial alerts: over-budget/near-limit categories, annual savings behind pace, goal deadlines within 7 days below 100%, events starting within 7 days, overdue shopping items. Each alert links to the relevant screen.
- Recent activity preview (last 5 entries).

**Acceptance highlights:** every KPI matches the monthly report for the same month/scope; empty month renders zero values and a "Add first transaction" CTA, never placeholders; current-month cards show Safe-to-Spend; past/future months hide it.

### 6.2 Financial Management (Transactions)

- Unified list of income, expenses and refunds (transfers are managed in Accounts & Wallets and appear only in account activity, not in income/expense lists).
- Filters: date range (default current month), type, scope, category, account, created by, amount min/max; full-text search on description; sort by date (default desc) or amount; pagination 20/50/100.
- Create transaction: type (Income / Expense), amount, category (filtered by type), transaction date, scope, account, description (required), notes, optional attachments. Refunds are created from an expense's detail page or "Add refund" action.
- Edit/delete with rules in §5 and §7; linked records show source chips (recurring, event, shopping, refund).
- Transaction detail: all fields, created by/at, updated at, attachments, linked refunds, link to originating event/shopping item/recurring rule, edit/delete/refund actions according to permissions.
- Refund flow: amount (default remaining refundable), date, description prefilled "Refund: <original description>"; shows remaining refundable amount after creation.
- Search/pagination performance target: p95 < 400 ms for 10,000 transactions in a space under normal load.

### 6.3 Accounts & Wallets

- Account list grouped by scope or type: Cash, Bank, E-Wallet, Shared Wallet, Savings. Shows current balance, scope badge, type icon, archived state.
- Create account: name, type, scope, opening balance, currency (VND only), optional color/icon, notes. Opening balance is not income.
- Account detail: current balance, balance composition (opening, income, refunds, expenses, transfers in/out), paginated activity timeline mixing transactions and transfers, with running balance per row (calculated chronologically for the filtered history; page-level running balance computed from all prior activity).
- Edit account metadata; archive/unarchive. Accounts with activity cannot be deleted; archive hides them from new-entry selectors by default while keeping them in history and balances.
- Transfers: create/edit/delete between two different accounts in the space, with date, amount, description, and an optional reporting scope (defaults to the source account's scope; may be `SHARED` or the actor's personal scope; every referenced personal account must be owned by the actor). Transfers never count as income or expense. Transfers linked to savings contributions cannot be edited/deleted directly.
- Overdraft warning: when creating an expense/transfer/withdrawal would make the source account negative, show a warning confirmation; do not block.
- Total net worth and liquid balance cards (scope-aware by account ownership).

### 6.4 Budget Management

- Budgets are defined per scope (`SHARED`, `PERSONAL_A`, `PERSONAL_B`), month and year, with at least one category line and a positive planned amount per line. A scope can have at most one active budget per month.
- List view by month: budget cards per scope with planned, actual, remaining, utilization bar, status badge; scoped totals.
- Create/edit budget: choose scope and month, add expense categories with planned amounts; support "Copy from previous month" and "Copy from another scope" as a starting point (new budget only).
- Detail view: per-category planned, actual, remaining, utilization, status; category actual includes refunds; unbudgeted categories listed separately.
- Delete budget (soft) with confirmation; budget data never changes transactions.
- Over-budget and ≥80% alerts appear in Dashboard and can produce notifications once per threshold per budget category per month.

### 6.5 Life Planner & Calendar

- FullCalendar views: year (12-month mini-grid via list/multi-month view), month, week, day, plus an agenda list. Default view month.
- Events colored by category; scope badge/pattern distinguishes personal vs shared; completed/cancelled events styled muted.
- Filters: scope, category, status, participant.
- Create/edit event via modal/drawer: title, description, category, start/end date-time, all-day, location, scope, participants (space members), status, reminder lead time, notes; after creation, manage budget lines, checklist, schedule and attachments on Event Details.
- Event categories: Holiday, Birthday, Anniversary, Travel, Date Night, Appointment, Deadline, Other.
- Click event → Event Details; click empty day → create event prefilled with that date. Drag-and-drop rescheduling is disabled in v1 to avoid accidental moves; reschedule via the edit form.
- Reminder options: none, at start, 15 min, 1 hour, 1 day, 1 week. In-app notification generated once.

### 6.6 Event Management (Event Details)

- Header: title, category, status, scope, date/time, location, participants, reminder, edit/delete/status actions.
- Overview: budget summary (estimated = Σ planned lines, actual = Σ net linked expenses, variance, utilization), days until start, linked shopping items count, checklist progress.
- **Cost breakdown (EventExpense lines):** title, optional expense category, planned amount, actual (from linked transaction or 0), variance. User can add/edit/delete unlinked lines; link an existing expense transaction or create a new expense prefilled with event's scope, line category and description. A transaction can be linked to at most one line. A line with a linked transaction cannot be deleted until unlinked; a transaction linked to an event line cannot be deleted until unlinked.
- Actual linked expenses update automatically and include refunds. Link constraints: transaction must be an active `EXPENSE` in the same space and same scope as the event; if creating a new expense, actor write rules apply.
- **Schedule/itinerary:** ordered items with title, start, optional end, location, notes.
- **Checklist:** ordered items with title, optional assignee (space member), optional due date, done toggle, progress count.
- **Shopping list:** items with `eventId = event.id`, showing planned estimate and purchased actual; "Add item" opens Shopping planner prefilled with event and matching scope.
- **Notes:** rich plain text (line breaks preserved).
- **Attachments:** same private uploader as transactions, max 5 files.
- Event delete: soft delete with confirmation; linked transactions remain in the ledger and are unlinked from the deleted event; shopping items remain and lose the event link (after confirmation messaging explains this). Event status `CANCELLED` or `POSTPONED` keeps the event visible and can be restored; `COMPLETED` moves focus to actual review.
- Marking purchase for an event-linked shopping item automatically creates an EventExpense line (`title = item.name`, `plannedAmount = item.estimatedPrice ?? 0`, linked transaction). Reverting that purchase removes the auto-created line.

### 6.7 Annual Goals

- Goals are scoped (`SHARED`, `PERSONAL_A`, `PERSONAL_B`) and belong to a plan year. `startDate` and `deadline` must fall inside the plan year; `startDate ≤ deadline`.
- `AMOUNT` goal: title, description, category (Savings, Travel, Purchase, Emergency Fund, Personal, Other), target amount, start date, deadline, optional monthly allocation override, linked savings goals (same scope), status (`ACTIVE`, `ACHIEVED`, `PAUSED`, `CANCELLED`), notes.
- `COUNT` goal: target count (e.g., 3 trips), current count updated via "+1 / edit count" with optional note; no monetary fields. Status can be set manually.
- Progress for `AMOUNT` goals = net contributions to linked savings goals with contribution dates inside `[startDate, deadline]`; progress may exceed 100% but bars cap visually at 100%.
- Cards/list show current/target, percentage, deadline, required monthly allocation, linked savings goals, status. Detail shows contribution timeline and monthly allocation explanation.
- Year selector; summary strip: number of goals, annual savings target, actual annual savings, progress percentage (same formulas as Dashboard/Reports).
- Deleting a goal soft-deletes it; linked savings goals are detached, not deleted. Marking `ACHIEVED` is manual (UI suggests it when progress ≥ 100%).

### 6.8 Savings Management

- Savings goals: name, type (Emergency Fund, Travel Fund, Purchase Fund, General), scope, target amount, start date, optional deadline, status, optional linked annual goal (same scope), linked savings account (required, type `SAVINGS`, same scope), notes.
- On creation: pick an existing eligible savings account or let CoupleOS create one automatically named "<Goal name> — Savings" with zero opening balance.
- Goal list cards: saved balance, target, progress bar/percentage, deadline, monthly needed to hit the target by the deadline (remaining ÷ inclusive calendar months from the current month through the deadline month, rounded up to a whole VND; `null` when there is no deadline or it has passed; `0` when the target is already reached), linked annual goal. Summary: total saved across savings goals, total target, number of active goals.
- Goal detail: balance, progress, contribution/withdrawal history with running balance, linked savings account balance, quick actions "Add contribution" / "Withdraw".
- Contribution: choose source account (same space), amount, date, optional note; atomically creates a `Transfer` (purpose `SAVINGS_CONTRIBUTION`) to the goal's savings account and a `SavingsContribution` record. Source may be any accessible account; source and destination must differ.
- Withdrawal: choose destination account (not the savings account itself), amount ≤ current goal balance, date, note; atomically creates a reverse transfer and record. Withdrawals never count as expenses.
- Edit/delete contribution: atomic with its transfer; edits must keep running goal balance non-negative at all times (no earlier withdrawal may become uncovered). Deleting a contribution that would make a later balance negative is rejected (`GOAL_BALANCE_CONFLICT`). Contributions are not allowed to target archived accounts.
- Editing goal metadata: name, type, target, dates, status, notes, linked annual goal (same scope). Linked savings account can only be changed while zero contributions exist. Deleting a savings goal that has contributions is blocked (`409 SAVINGS_GOAL_HAS_CONTRIBUTIONS`); the user must withdraw the balance and archive/close the goal, or cancel the goal (status `CANCELLED`), which stops new contributions but keeps history.
- Savings accounts keep their own account balance; goal balance and account balance may differ if the account is shared by multiple goals or has an opening balance.

### 6.9 Shopping Planner

- Planned purchases list with filters: status, scope, priority, event, savings goal, planned date range; sort by planned date/priority/price. Summary of planned estimated total, overdue items count, purchased this month actual total.
- Item fields: name, url, estimated price, actual price (after purchase), planned purchase date, priority (Low/Medium/High), scope, optional event (same scope), optional related savings goal (same scope), notes, status (`PLANNED`, `PURCHASED`, `CANCELLED`), created by.
- Planned purchases never affect balances or reports actuals.
- "Mark purchased" flow: requires actual price (> 0), funding account, expense category, purchase date (default today); creates exactly one `EXPENSE` transaction, sets status `PURCHASED`, `purchasedAt`, `actualPrice`, `transactionId`; if the item is linked to an event, creates the EventExpense line too — all in one database transaction with row lock on the item.
- Duplicate protection: repeat call returns `409 SHOPPING_ITEM_ALREADY_PURCHASED`; no second transaction.
- "Revert purchase": only when the linked transaction has no active refunds; soft-deletes the transaction, deletes the auto-created event line, and resets the item to `PLANNED`. With active refunds, returns `409 SHOPPING_ITEM_HAS_REFUNDS`; on an item that is not `PURCHASED`, returns `409 SHOPPING_ITEM_NOT_PURCHASED`.
- While `PURCHASED`: editing `actualPrice` atomically updates the linked transaction (subject to refund cap); changing name/notes/url/savings goal is allowed; changing scope/event/status directly is restricted (revert first). Cancel only applies to `PLANNED` items.
- Delete `PLANNED`/`CANCELLED` items; purchased items must be reverted first.

### 6.10 Reports & Analytics

- **Monthly report** for a month and scope: income, gross expenses, refunds, net expenses, net cash flow, actual savings, planned savings, savings variance, budget comparison table (per budget with planned/actual/remaining/utilization/status), unbudgeted net expenses, category breakdown with % of net expenses, and transactions count.
- **Annual report** for a year and scope: annual income, gross expenses, refunds, net expenses, net cash flow, actual savings, planned savings, annual savings target, annual savings progress %, variance vs. target; 12-month performance table (income, net expenses, net cash flow/actual savings, planned savings, budget planned/actual); savings goal completion list; category breakdown; best month and worst month by net cash flow (among months with any ledger activity; tie → earliest month); goals overview.
- Scope `COMBINED` sums all three disjoint scopes; budget actuals are computed per budget's own scope and then summed so category overlaps across scopes never double count.
- **Exports:** monthly and annual reports export to `.xlsx` (ExcelJS) and `.pdf` (PDFKit with bundled Noto Sans for Vietnamese diacritics). Exports are exact renderings of the same report service data; monetary values in XLSX use numeric cells with `#,##0` formatting (or exact string if > 15 digits, a practical impossibility under validation). Exports are presentation artifacts, not accounting sources.
- Empty states explain when there is no activity; exports still produce a valid report with zeros and an "No activity" note.

### 6.11 Financial Forecast

- Stateless what-if simulation; **no writes to actual tables**.
- Inputs: scope, horizon in months (1–24, starting next calendar month), baseline mode (`TRAILING_3_MONTHS` or `CUSTOM` monthly income/expenses), optional opening liquid balance override, include planned shopping/events toggles, safety buffer, and a list of adjustments (label, direction `INCOME|EXPENSE`, amount, start month, optional end month = monthly recurring; omit end month for one-time).
- Baseline trailing average: mean monthly income and mean monthly net expenses over the three complete calendar months immediately preceding the start month (i.e., before next month). If fewer than three months of history exist, average over available months; if no history, zero.
- Planned inclusions (when toggled on): unpurchased `PLANNED` shopping items with a planned date inside the forecast month (estimated price), and active events starting in the forecast month with unlinked cost-line planned amounts. Items without a date and overdue items are excluded and reported as `unscheduledShoppingTotal`.
- Each month outputs opening liquid balance, baseline income/expenses, planned shopping, planned events, adjustments, total income, total expenses, net cash flow, closing liquid balance, and a flag `negativeCashFlow`.
- Annual assessment per calendar year touched by the horizon: annual savings target (F11), projected annual savings (F16), attainment % (F17), shortfall/surplus, `complete` flag when full-year projection is available. For the current year, actual YTD savings + remaining projected months; for future years, all 12 months require coverage.
- UI: assumption panel, baseline preview, month-by-month table with negative months highlighted, balance trajectory line chart, annual target gauge, preset scenarios ("Buy an item", "Extra travel spending", "Income change", "Save more each month") that only fill adjustments.
- Forecast never changes reports, budgets, goals or balances.

### 6.12 Couple Space

- Overview page: space name, member cards (slot, name, role, joined date), invite code management for owner (generate/regenerate, expiry 7 days, one-time use, hash stored), quick stats (total members, records count, savings goals, active events), and activity history.
- Activity history: reverse-chronological feed grouped by day, filter by actor/entity type; each entry describes action, entity and timestamp; pagination 30 per page.
- Shared workspaces are simply the `SHARED` scope across all modules; links from Couple Space jump to shared calendar, budgets, savings goals, events and shopping list already filtered to `SHARED`.
- No member removal or ownership transfer in v1.
- Invite rules: only one active invite code; new code invalidates old one; joining fails if space already has 2 members, code expired/used, or user already belongs to a space.

### 6.13 Notifications & Activity

- In-app notification center (bell) with unread count; list, mark one/all read. Notifications older than 60 days are removed by the daily clean-up job (API retention rule).
- Event reminder job (every 5 minutes): finds active events whose reminder time has passed and creates one notification per participant. Defaults: shared events → both members; personal events → owner only. Dedupe key includes event id, start timestamp and offset.
- Budget alerts: computed live on Dashboard; persisted notifications created by a post-mutation check and daily job when a category crosses 80% or 100% in the current month. Dedupe key includes budget id, category id, year-month and threshold.
- Shopping due alert: one notification at 09:00 local time on `plannedPurchaseDate` for `PLANNED` items (and one overdue summary is shown on Dashboard without notification).
- Goal deadline alert: 7 days before an active amount goal's deadline if progress < 100%.
- All mutations write an `ActivityLog` entry in the same database transaction.

### 6.14 Settings

- Profile: display name, timezone, locale display, password change (requires current password), active sessions / sign out of all devices (revokes refresh token families). Email is fixed in v1; changing it requires a verification flow that is out of scope.
- Space settings (owner): name, default timezone. Currency is fixed to VND with an explanatory note.
- Categories: list income/expense categories; add custom, rename, change icon/color, archive custom categories. Archiving hides a category from new entries; historical transactions keep their category. System categories cannot be archived or deleted; a custom category that is still referenced can be archived but not deleted.
- Recurring transactions: manage templates, pause/resume, view generated occurrences.
- Data & privacy: explanation of local attachment storage, export links, sign out.

### 6.15 Authentication & Onboarding

- Register (email, password, display name), login, logout, refresh. Password reset / forgot-password is out of scope for v1 (no email delivery). Users can change their password while logged in. Include password strength guidance.
- Onboarding paths after registration: "Create a Couple Space" or "Join with invite code". A user without a space reaches an onboarding screen; all other app routes require an active membership.
- Invite link: `/join?code=...` shows register/login then auto-joins after authentication if code still valid.

---

## 7. Financial Business Rules (Testable)

| ID    | Rule                                                                                                                                                                                                                                                                                                                                                                    |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BR-01 | Income increases the funding account balance and counts in income.                                                                                                                                                                                                                                                                                                      |
| BR-02 | Expense decreases the funding account balance and counts in gross expenses.                                                                                                                                                                                                                                                                                             |
| BR-03 | Transfers subtract from the source account, add to the destination account, and never count as income, expense or budget actual.                                                                                                                                                                                                                                        |
| BR-04 | Planned budgets, annual goals, savings goals, event estimates and unpurchased shopping items never affect account balances, income, expenses or budget actuals.                                                                                                                                                                                                         |
| BR-05 | Actual expenses exist only as `EXPENSE` transactions. Every EventExpense actual, Shopping purchase actual, and Budget actual traces to ledger transactions.                                                                                                                                                                                                             |
| BR-06 | Every record has exactly one scope (`SHARED` or one member). Combined figures are the sum of disjoint scopes.                                                                                                                                                                                                                                                           |
| BR-07 | Shared expenses have an explicit funding account; the account may be shared or personal, subject to write permissions.                                                                                                                                                                                                                                                  |
| BR-08 | A savings contribution/withdrawal between owned space accounts is a transfer, never an expense or income.                                                                                                                                                                                                                                                               |
| BR-09 | A refund is a contra-expense linked to an EXPENSE; it is never income. Cumulative active refunds ≤ original expense amount.                                                                                                                                                                                                                                             |
| BR-10 | Recurring generation is idempotent: at most one transaction per (rule, occurrence date), even across retries/crashes/deletion of the generated transaction.                                                                                                                                                                                                             |
| BR-11 | All money math uses exact decimal arithmetic (PostgreSQL `NUMERIC` + Prisma Decimal); JS `number` arithmetic is forbidden for money.                                                                                                                                                                                                                                    |
| BR-12 | Refund copies the original expense's space, scope, category, account and currency. It cannot target income or another refund.                                                                                                                                                                                                                                           |
| BR-13 | An original expense with active refunds: amount cannot be reduced below refunded total; account/scope/category/type cannot change; deleting is blocked until refunds are deleted.                                                                                                                                                                                       |
| BR-14 | Default transaction date = today in user's timezone; period attribution uses `transactionDate` (a calendar date), never `createdAt`.                                                                                                                                                                                                                                    |
| BR-15 | Deleting records is soft deletion (`deletedAt`) for transactions, transfers, budgets, annual goals, savings goals, contributions, events, shopping items, recurring rules and attachments. Accounts and categories are archived instead; hard delete is allowed only when unreferenced. Deleted records never appear in lists, reports or balances. Activity is logged. |
| BR-16 | Every ledger mutation, purchase, refund, contribution reversal, recurring generation and invite join runs in a database transaction.                                                                                                                                                                                                                                    |
| BR-17 | Savings withdrawal ≤ goal current balance. Contributions/withdrawals keep the chronological running goal balance ≥ 0.                                                                                                                                                                                                                                                   |
| BR-18 | Marking a shopping item purchased creates exactly one expense; repeat calls cannot create another.                                                                                                                                                                                                                                                                      |
| BR-19 | If any personal account is referenced in a write, that account's owner must be the actor.                                                                                                                                                                                                                                                                               |
| BR-20 | Event linked transactions must be active `EXPENSE` records in the same space and scope as the event.                                                                                                                                                                                                                                                                    |
| BR-21 | Annual goal dates must lie within its plan year and start ≤ deadline. Annual target includes `ACTIVE` and `ACHIEVED` goals, excludes `PAUSED`/`CANCELLED`.                                                                                                                                                                                                              |
| BR-22 | System categories cannot be archived or deleted. A custom category that is referenced by any record (transactions, recurring templates, budgets, events, savings goals) can be archived but not deleted.                                                                                                                                                                |
| BR-23 | A budget has at least one item; each item has planned amount > 0; category is an `EXPENSE` category. One active budget per scope per month.                                                                                                                                                                                                                             |
| BR-24 | Refunds, transfers and savings movements never alter budget planned amounts.                                                                                                                                                                                                                                                                                            |

---

## 8. Key User Workflows

### W1 — First-run onboarding

1. User A registers → creates space "Our Home" (timezone Asia/Ho_Chi_Minh) → system seeds 4 income and 11 expense categories and makes A `OWNER` in slot A.
2. A opens Couple Space → generates invite code → shares it with B.
3. B registers/logs in → enters code (or opens `/join?code=`) → occupies slot B as `MEMBER`.
4. Both create accounts (opening balances) and optionally budgets. Dashboard now shows "no activity yet" with CTAs.

### W2 — Record a shared expense

1. Quick Add → Expense. Scope defaults to last used (or Shared from Dashboard).
2. Enter amount, category, account (shared or own personal), date, description; attach receipt if needed.
3. Save → ledger entry created atomically + activity log; dashboard/report/budget queries invalidate and refresh.
4. If the expense pushes a budget category to ≥80% or >100%, alerts update and a deduped notification is sent to both members.

### W3 — Record a refund

1. Open original expense → "Add refund".
2. Enter amount ≤ remaining refundable, date, description. Account/scope/category shown as fixed.
3. Save → `REFUND` created; original expense shows refunded total and remaining refundable; account balance increases; net expenses and event actual (if linked) decrease; budget actual updates.

### W4 — Transfer and savings contribution

1. Accounts → Transfer: from "Shared Bank" to "Shared Cash" 2,000,000. Income and expenses are unchanged; net worth unchanged.
2. Savings → goal "Emergency Fund" → Add contribution 10,000,000 from "Shared Bank".
3. System creates a transfer Shared Bank → Emergency Savings account and a contribution record. Goal progress +10,000,000; savings account balance +10,000,000; Shared Bank −10,000,000; no income/expense impact.
4. Withdraw 2,000,000 to Shared Bank → reverse transfer; goal balance decreases; still no expense.

### W5 — Monthly budget review

1. Budget Management → select month → create Shared budget with Food 5,000,000; Transportation 2,000,000; Entertainment 3,000,000.
2. Dashboard shows planned, actual (net of refunds), remaining, utilization and alerts.
3. Reports → Monthly → review budget comparison and unbudgeted spending → export PDF/XLSX if needed.

### W6 — Plan and run an event (Da Lat trip)

1. Calendar → New Event: Travel, Shared, start/end, location Da Lat, participants both, reminder 1 day, status Planned.
2. Event Details → add cost lines: Transportation 1,500,000; Accommodation 2,000,000; Food 1,000,000; Activities 500,000 → estimated 5,000,000.
3. Add schedule, checklist, shopping list items (event-linked), notes.
4. As costs occur, link an existing expense or create one from the line (scope Shared, expense category, funding account). Actual is computed from ledger; refunds reduce actual.
5. Purchased event shopping items auto-create lines and actuals. Finish event → status Completed; review variance.

### W7 — Annual goals and savings

1. Annual Goals → 2027 → Amount goal "Save 120,000,000" Shared, Jan 1–Dec 31, monthly allocation auto 10,000,000.
2. Create/link Shared savings goal "Emergency Fund" to the annual goal.
3. Contributions dated inside 2027 count toward annual goal progress. Reports show planned savings 10,000,000/month and target 120,000,000 for 2027.
4. Optional count goal "Travel 3 times" manually progresses 0→1→2→3.

### W8 — Shopping purchase

1. Shopping Planner → add "Laptop" estimated 20,000,000, planned 2027-01-05, priority High, scope Personal A, optional savings goal.
2. On purchase, enter actual 19,500,000, funding account, category Shopping, date → Mark Purchased.
3. Atomic result: one expense transaction + item marked purchased (+ event line if event-linked). Attempting the action again returns conflict and creates nothing.

### W9 — Forecast what-if

1. Forecast → defaults: next 12 months, Combined, trailing 3-month baseline, planned shopping/events included, opening liquid balance editable.
2. Add adjustment "Buy laptop" 20,000,000 expense in Jan; add "Extra travel" 3,000,000/month Mar–May.
3. Result: monthly closing balance, negative-cash-flow warnings, projected 2027 savings vs. annual target and shortfall. Nothing is saved to the ledger.

### W10 — Month close

1. Reconcile balances against real accounts using Accounts detail.
2. Review Dashboard alerts and unbudgeted categories.
3. Review Annual Goals and Savings balances.
4. Export Monthly report (PDF/XLSX).

---

## 9. Epics, User Stories and Acceptance Criteria

### 9.1 Story map

| Epic              | ID    | User story (as a member)                                                      | Priority |
| ----------------- | ----- | ----------------------------------------------------------------------------- | -------- |
| Auth & Space      | US-01 | Register, log in, refresh session, log out securely                           | Must     |
| Auth & Space      | US-02 | Create a Couple Space, invite my partner, join with a code                    | Must     |
| Accounts          | US-03 | Create accounts with opening balances and see live balances                   | Must     |
| Transactions      | US-04 | Add, edit, delete, filter and search income/expenses                          | Must     |
| Transactions      | US-05 | Record a refund against an expense without inflating income                   | Must     |
| Transactions      | US-06 | Attach receipts to transactions                                               | Should   |
| Transfers         | US-07 | Move money between accounts without affecting income/expense                  | Must     |
| Budgets           | US-08 | Plan monthly budgets per scope/category and track utilization                 | Must     |
| Dashboard         | US-09 | See monthly KPIs, charts, upcoming plans, alerts and safe-to-spend            | Must     |
| Calendar & Events | US-10 | Plan events in year/month/week/day views with reminders                       | Must     |
| Events            | US-11 | Break down event costs, link actual expenses, manage checklist/schedule/notes | Must     |
| Shopping          | US-12 | Plan purchases and mark them purchased with duplicate protection              | Must     |
| Annual Goals      | US-13 | Set annual amount/count goals and track progress                              | Must     |
| Savings           | US-14 | Track savings goals via transfers and contributions/withdrawals               | Must     |
| Recurring         | US-15 | Schedule recurring income/expenses without duplicates                         | Should   |
| Reports           | US-16 | View and export monthly/annual reports by scope                               | Must     |
| Forecast          | US-17 | Simulate purchases/spending changes and annual target attainment              | Should   |
| Couple Space      | US-18 | See members, invite status and activity history                               | Should   |
| Notifications     | US-19 | Receive in-app reminders and budget alerts                                    | Should   |
| Settings          | US-20 | Manage profile, password, categories, recurring rules                         | Should   |

### 9.2 Acceptance criteria for critical stories

**US-01 Authentication**

- Given valid credentials, when I log in, I receive a short-lived access token (15 min) and an HttpOnly refresh cookie (30 days); access token is never stored in localStorage.
- Given an expired access token, the client transparently refreshes once and retries; concurrent 401s share one refresh request. A failed refresh redirects to Login.
- Passwords are hashed with Argon2id; refresh tokens are stored only as SHA-256 hashes and rotate on use. Reuse of a revoked refresh token revokes the token family.

**US-02 Space membership**

- Only one active space membership per user; a third join attempt returns `SPACE_FULL`.
- Invite codes are single-use, expire after 7 days, are stored hashed, and are rate-limited on join attempts.
- Every API request resolving space data verifies membership server-side; a non-member receives 404/403 without any space data.

**US-03 Accounts**

- Opening balance is excluded from income. Current balance equals F1 at all times, including after transaction/transfer/refund edits and deletes.
- An account with any ledger activity cannot be deleted, only archived; archived accounts are hidden from new-entry selectors but remain in history and net worth.

**US-04 Transactions**

- Creating income/expense updates the selected account by ±amount, appears in the list/report for its `transactionDate` period, and logs activity — in one transaction.
- A personal-scope write by the non-owner returns 403. Using the partner's personal account as funding returns 403.
- Filters and search combine with AND; pagination metadata is correct; default list excludes soft-deleted records.
- Deleting an expense with active refunds or an active link to an event line/shopping purchase returns 409 with a specific error code and does not delete.

**US-05 Refunds**

- Refund amount must be > 0 and ≤ original amount − active refunds; a refund of a refund, of income, or in another account/scope/category is rejected.
- After a 2,000,000 refund on a 12,000,000 expense: account +2,000,000; period expenses −2,000,000 net; income unchanged; budget actual −2,000,000; event actual −2,000,000 if linked.
- Deleting the refund frees refundable capacity and reverses the balance effect.

**US-07 Transfers**

- From account must differ from to account and both must belong to the space; both must be usable by the actor.
- Before/after: source −amount, destination +amount, total net worth unchanged, income 0, expenses 0, budgets unchanged.
- A transfer linked to a savings contribution returns `TRANSFER_LINKED_TO_SAVINGS` on direct edit/delete.

**US-08 Budgets**

- Budget actual for Food 5,000,000 with gross expense 4,000,000 and refund 500,000 = 3,500,000; remaining 1,500,000; utilization 70.0%; status OK.
- 80% ≤ utilization ≤ 100% → WARNING; actual > planned → OVER. Exact 100% is not OVER.
- Spending in a category not in the budget is excluded from budget actual and reported as unbudgeted.
- Creating a second active budget for same scope/month returns `BUDGET_EXISTS` (409).

**US-09 Dashboard**

- For any month and scope, income, net expenses, net cash flow, actual savings, budget totals and annual progress equal the same values returned by Reports for that month/scope.
- All empty/loading/error states render without layout shift; charts render accessible text summaries/table alternatives.
- Safe-to-Spend appears only for the current month and equals F14 using current month remaining budget, current liquid balances and upcoming planned outflows from today through month end.

**US-10/US-11 Events**

- Calendar renders year, month, week, day and list views; scope/category filters apply; personal events are read-only to the partner.
- Event estimated = Σ planned lines; event actual = Σ (linked expense − active refunds). Unlinked lines contribute 0 actual.
- Linking an income, refund, deleted or cross-scope transaction is rejected. Creating an expense from a line uses the event's scope and links atomically.
- A line with a linked transaction cannot be deleted until unlinked; deleting an event keeps transactions and unlinks them, preserving ledger totals.
- Event-linked shopping purchase creates an expense and one event line atomically; revert removes both effects.

**US-12 Shopping**

- Planned item contributes 0 to actuals. Mark purchased requires actual price > 0, account, category.
- Two concurrent mark-purchased requests: exactly one succeeds; the other receives 409; exactly one expense exists.
- Purchase linked to an event adds an EventExpense line; revert removes it. Revert is blocked when refunds exist.

**US-13/US-14 Goals and Savings**

- Contribution of 5,000,000 from Shared Bank to goal's savings account: Shared Bank −5,000,000; savings account +5,000,000; goal balance 5,000,000; income 0; expense 0; budget unchanged.
- Withdrawal 2,000,000: goal balance 3,000,000; savings account −2,000,000; destination +2,000,000; no expense. Withdrawal > 3,000,000 → `INSUFFICIENT_GOAL_BALANCE` (422).
- Contribution deletion/edit that makes a later chronological balance negative → 409 `GOAL_BALANCE_CONFLICT`.
- Annual goal 120,000,000 with net linked contributions 60,000,000 → 50.0%; monthly allocation 10,000,000 for a full 12-month period. Contributions outside the annual goal's date range do not count.
- COUNT goal 0→1→2→3; cannot exceed target count.

**US-16 Reports & exports**

- Monthly and annual reports respect scope and period; combined = sum of three scopes.
- XLSX and PDF exports require authentication, use the same scoped data, include scope/period/currency labels, and are generated with proper content types. No sensitive data is logged.

**US-17 Forecast**

- Simulate example in [DEVELOPMENT_ROADMAP.md](./DEVELOPMENT_ROADMAP.md) §4.2 and return the documented monthly closing balances and annual attainment.
- Calling Forecast creates no rows in any ledger/report table.
- Adjustments with months outside the horizon return validation error; negative closing balances are allowed and flagged.

**US-18/US-19 Couple Space & Notifications**

- Activity log records every mutation with actor, action, entity and timestamp, paginated newest-first.
- Event reminder is generated once per event/start/offset; rescheduling creates eligibility for a new reminder; users only see notifications addressed to them.
- Budget threshold notification is generated at most once per budget/category/month/threshold.

---

## 10. Non-Functional Requirements

| Area               | Requirement                                                                                                                                                                                                                                                    |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Security           | Argon2id passwords; JWT access 15 min in memory; opaque rotating refresh token in HttpOnly/Secure/SameSite=Lax cookie; server-side membership and ownership checks on every query; rate limits on auth/invite endpoints; no secrets or financial data in logs. |
| Privacy            | Attachments stored privately and downloaded only via authenticated, authorized endpoints. No public endpoints expose financial data.                                                                                                                           |
| Performance        | Dashboard/report endpoints p95 < 800 ms at 20k transactions per space; list endpoints p95 < 400 ms; first contentful paint < 2 s on broadband; client bundle code-split by route.                                                                              |
| Reliability        | Financial writes are atomic. Database backups (daily logical dump + volume backup). Unique constraints as the final guard for duplicates (occurrences, purchase links, refunds via service + lock).                                                            |
| Accessibility      | WCAG 2.1 AA contrast (except decorative charts accompanied by text/table), full keyboard navigation, visible focus rings, labeled form fields, dialogs trap focus and restore it, color is never the only status indicator.                                    |
| Responsiveness     | Desktop ≥ 1280, tablet 768–1279, mobile 375–767. All primary actions usable at 375 px; tables adapt to stacked cards or horizontal scroll with sticky first column.                                                                                            |
| Browser support    | Latest two versions of Chrome, Edge, Firefox, Safari; iOS Safari 16+.                                                                                                                                                                                          |
| Data validation    | Zod schemas shared between frontend and backend; server validation authoritative; normalized error details per field.                                                                                                                                          |
| Observability      | Structured JSON logs with request ID, route, status, duration; sensitive fields redacted; `/health` checks DB and storage.                                                                                                                                     |
| Maintainability    | Strict TypeScript; lint/format/typecheck in CI; pure calculation module with unit tests; no duplicated business formulas across modules.                                                                                                                       |
| Localization-ready | All copy in frontend message catalogs; dates/numbers via `Intl`; VND + `vi-VN` formatting.                                                                                                                                                                     |
| No floating point  | TypeScript money helpers operate on decimal strings or Prisma Decimal/integer minor units; linter/review rule forbids float arithmetic on money.                                                                                                               |

---

## 11. Out of Scope and Future Backlog

- Private personal-data mode (visibility toggle) and per-record privacy.
- Multiple spaces per user, >2 members, leaving space / ownership transfer.
- Multi-currency accounts with FX rates.
- Bank statement import (CSV/OFX), bank sync, receipt OCR.
- Email/push notifications, password reset via email.
- Saved forecast scenarios, debt/loan tracker, investments.
- Native mobile apps, offline mode, real-time presence.
- Drag-and-drop event rescheduling, recurring transfers, split expenses between members with settlement balances.

---

## 12. Approval Gate

Before implementation begins, please confirm or amend:

1. **D1 Transparency:** partners can read each other's personal records; only the owner can change them.
2. **D4 Scope vs. account:** scope determines budget/report ownership; account determines where money moved.
3. **D5 Refunds:** contra-expense, same account/category/scope as original.
4. **D6 Savings:** every contribution/withdrawal is a transfer through a linked `SAVINGS` account.
5. **D8/D9/D10 Annual definitions:** amount/count goals, annual target, planned savings formulas.
6. **D11/D12 Safe-to-Spend and Forecast defaults.**
7. **D16 Visual reference:** Dashboard mockup supplied 2026-12-18. Vietnamese UI adopted for v1; the reference governs Dashboard visuals; sidebar extras (`Du lịch`, `Công nợ & Quỹ`, `Khoản khác`) show as disabled “Sắp ra mắt” entries. Dashboard UI is built first as a preview with isolated demo data, then wired to real APIs as increments land.

After approval, implementation proceeds in the increments defined in [DEVELOPMENT_ROADMAP.md](./DEVELOPMENT_ROADMAP.md).
