# CoupleOS — Design System & Screen Specification

> **Status:** Approved — Phase 3 (UI/UX Design) · **Version:** 1.0 · **Date:** 2026-12-18
> **Visual direction:** Premium, calm SaaS dashboard built on the approved CoupleOS palette and screen specs.
> **Note (D16, updated 2026-12-18):** The CoupleOS Dashboard reference mockup was supplied after approval and now governs the Dashboard visual direction — navy gradient sidebar, hero banner, pastel gradient KPI cards and the accent chart palette below. UI copy is Vietnamese. Sidebar entries outside approved v1 scope (`Du lịch`, `Công nợ & Quỹ`, `Khoản khác`) appear as disabled “Sắp ra mắt” entries. Where the reference is silent, the written system (tokens, components, states, accessibility) still applies.
> **Companion documents:** [PRD.md](./PRD.md) · [API_SPECIFICATION.md](./API_SPECIFICATION.md) · [SYSTEM_ARCHITECTURE.md](./SYSTEM_ARCHITECTURE.md)

---

## 1. Design Principles

1. **Calm financial clarity.** Generous whitespace, one clear focal point per screen, and figures that are easy to scan. Color carries meaning, never decoration alone.
2. **Premium through restraint.** Deep navy sidebar, crisp white cards on a soft lavender-grey canvas, gentle shadows, one accent gradient (blue → purple → mint) used only in the brand mark, key highlights and goal progress.
3. **Hierarchy before density.** Every page answers one question first (KPI row or page header), then reveals detail. Never show more than 4 primary metrics in one band.
4. **Plans look like plans; money looks like money.** Estimated, planned and forecast values carry distinct labels/icons from actual ledger amounts. Forecast surfaces always show an "estimate" notice.
5. **Consistent everywhere.** Same spacing rhythm, radii, card anatomy, badges and table behavior on every screen. No page-specific visual dialects.
6. **Accessible by default.** Keyboard paths, visible focus, sufficient contrast, non-color cues for scope/status, reduced-motion support.
7. **No fake data or decorative numbers.** Empty and zero states are honest; no lorem ipsum, no fake sparklines.

---

## 2. Color System

### 2.1 Brand and surface tokens

| Token          | Hex       | Usage                                                       |
| -------------- | --------- | ----------------------------------------------------------- |
| `--navy-950`   | `#172541` | Primary text, sidebar base, brand anchor                    |
| `--navy-900`   | `#1D2F52` | Sidebar subtle gradient end, dark surfaces                  |
| `--navy-800`   | `#243A63` | Sidebar hover/elevated items, headings on light             |
| `--blue-500`   | `#4F7DF3` | Primary action, links, active nav, chart series 1, info     |
| `--blue-600`   | `#3E6BE0` | Primary button hover                                        |
| `--blue-100`   | `#DCE6FF` | Primary tint, active nav text on navy                       |
| `--purple-400` | `#A78BFA` | Accent, Personal A scope, chart series 3                    |
| `--mint-400`   | `#35B997` | Accent, Personal B scope, positive highlights               |
| `--success`    | `#16A779` | Success text/icons, positive delta, completed               |
| `--warning`    | `#F59E0B` | Near-limit budgets, warnings                                |
| `--danger`     | `#F16B78` | Errors, destructive actions, over-budget, negative balances |
| `--info`       | `#4F7DF3` | Informational badges and notices                            |
| `--bg`         | `#F5F6FC` | App canvas                                                  |
| `--card`       | `#FFFFFF` | Cards, dialogs, popovers                                    |

### 2.2 Neutral and semantic extension tokens

| Token              | Hex                                                 | Usage                                 |
| ------------------ | --------------------------------------------------- | ------------------------------------- |
| `--text-primary`   | `#172541`                                           | Headings, amounts, primary copy       |
| `--text-secondary` | `#5F6B8A`                                           | Descriptions, secondary labels        |
| `--text-tertiary`  | `#8A94AE`                                           | Placeholders, helper text, chart axes |
| `--text-disabled`  | `#A8B0C5`                                           | Disabled text/icons                   |
| `--border`         | `#E6E9F4`                                           | Card dividers, table lines            |
| `--border-strong`  | `#D5DAEB`                                           | Input borders, emphasized dividers    |
| `--surface-subtle` | `#F8F9FE`                                           | Table headers, inset panels           |
| `--surface-hover`  | `#F1F4FC`                                           | Row hover, ghost hover                |
| `--focus-ring`     | `rgba(79,125,243,0.35)`                             | 3px focus ring                        |
| `--success-bg`     | `#E8F8F2`                                           | Success badge background              |
| `--success-text`   | `#0E7A5A`                                           | Success badge text (AA on tint)       |
| `--warning-bg`     | `#FFF5E6`                                           | Warning badge background              |
| `--warning-text`   | `#B45309`                                           | Warning badge text                    |
| `--danger-bg`      | `#FEF0F2`                                           | Danger badge / over-budget row tint   |
| `--danger-text`    | `#C2394B`                                           | Danger badge text                     |
| `--info-bg`        | `#EDF2FF`                                           | Info badge background                 |
| `--info-text`      | `#3559C7`                                           | Info badge text                       |
| `--sidebar-bg`     | `linear-gradient(180deg, #172541 0%, #1D2F52 100%)` | Sidebar only                          |
| `--sidebar-text`   | `rgba(255,255,255,0.74)`                            | Default sidebar labels                |
| `--sidebar-muted`  | `rgba(255,255,255,0.46)`                            | Sidebar section labels/icons          |
| `--sidebar-hover`  | `rgba(255,255,255,0.07)`                            | Sidebar hover                         |
| `--sidebar-active` | `rgba(79,125,243,0.24)`                             | Active nav item background            |
| `--sidebar-border` | `rgba(255,255,255,0.08)`                            | Sidebar dividers                      |

### 2.3 Scope tokens

| Scope      | Dot / accent              | Badge style                           | Notes                                        |
| ---------- | ------------------------- | ------------------------------------- | -------------------------------------------- |
| Combined   | `#172541` + gradient ring | Navy tint `#EAEDF5`, text `#172541`   | Label can show "Combined"                    |
| Shared     | `#4F7DF3`                 | Blue tint `#EAF0FF`, text `#3559C7`   | Icon `users`                                 |
| Personal A | `#A78BFA`                 | Purple tint `#F3EEFF`, text `#6D4FD1` | Label uses member's first name, e.g. "Alex"  |
| Personal B | `#35B997`                 | Mint tint `#E6F7F1`, text `#0E7A5A`   | Label uses member's first name, e.g. "Jamie" |

### 2.4 Chart palette

Ordered series/category colors (always paired with labels or legends; never color-only meaning):

`#4F7DF3` · `#35B997` · `#A78BFA` · `#F59E0B` · `#F16B78` · `#172541` · `#6FA8FF` · `#2DD4BF` · `#F9A8D4` · `#94A3B8` · `#FBBF24`

- **D16 reference accent tokens (added 2026-12-18):** income `#4F7DF3`; expenses `#F6A54B`; savings `#16A779`; negative net cash flow `#F16B78`; category donut — Ăn uống `#F59E0B`, Đi chơi `#4F7DF3`, Mua sắm `#A78BFA`, Di chuyển `#35B997`, Khác `#C3C8D8`; teal text links `#0E9384`. KPI cards use pastel gradients (income blue, expenses coral-pink, savings mint, budget lavender). Dashboard hero uses a soft sky wash with the couple-at-sunrise illustration on the right.
- Grid lines `#E9ECF5`; axis labels `#8A94AE` at 12px; tooltips white card with border and soft shadow.
- Donut: top 6 categories by net amount + "Other" (remaining sum) in `#94A3B8`; center shows total positive net spend.
- Semantic gauge rules: budget utilization <80% blue `#4F7DF3`; 80–100% warning `#F59E0B`; >100% danger `#F16B78`. Goal progress: blue → mint subtle gradient or solid `#35B997` when achieved; paused `#94A3B8`.

**Rules:** no heavy background gradients; no more than one accent gradient in a view (brand mark, goal bar or hero wash). Text never sits on a gradient without contrast checking.

---

## 3. Typography

- **Headings / numerals:** `Plus Jakarta Sans` (600/700), bundled locally as woff2.
- **Body / UI:** `Inter` (400/500/600), bundled locally.
- **Fallback:** `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`.
- Tabular numerals (`font-variant-numeric: tabular-nums`) are mandatory for all money, percentages and table numerics.

| Style        | Font              | Size / line-height                 | Weight   | Usage                                      |
| ------------ | ----------------- | ---------------------------------- | -------- | ------------------------------------------ |
| Display      | Plus Jakarta Sans | 36 / 42, tracking −0.02em          | 700      | Auth/onboarding brand statement only       |
| H1           | Plus Jakarta Sans | 28 / 36, tracking −0.02em          | 700      | Page title                                 |
| H2           | Plus Jakarta Sans | 22 / 28, tracking −0.01em          | 700      | Section title                              |
| H3           | Plus Jakarta Sans | 18 / 24                            | 600      | Card group / modal title                   |
| Card title   | Inter             | 15 / 22                            | 600      | Card headers                               |
| Body         | Inter             | 14 / 20                            | 400      | Default UI text                            |
| Body medium  | Inter             | 14 / 20                            | 500      | Labels, active values, table primary       |
| Small        | Inter             | 12 / 16                            | 400      | Helper text, captions, timestamps          |
| Overline     | Inter             | 11 / 14, tracking 0.06em uppercase | 600      | Section eyebrows, KPI labels               |
| KPI value    | Plus Jakarta Sans | 28 / 34, tabular                   | 700      | Primary metrics (22/28 for compact/mobile) |
| Money inline | inherits          | inherits, tabular                  | inherits | All amounts                                |

- Never use display sizes inside cards. No more than three heading levels visible in one viewport.
- Truncate long titles at 2 lines in cards; table descriptions at 1 line with full text in tooltip/detail.

---

## 4. Spacing, Shape, Elevation, Motion

| System             | Tokens                                                                          |
| ------------------ | ------------------------------------------------------------------------------- |
| Spacing (4px base) | `1=4`, `2=8`, `3=12`, `4=16`, `5=20`, `6=24`, `8=32`, `10=40`, `12=48`          |
| Page padding       | Desktop 32px, tablet 24px, mobile 16px                                          |
| Card padding       | Desktop 24px, tablet 20px, mobile 16px                                          |
| Grid               | 12 columns desktop, 8 tablet, 4 mobile; gap 24px desktop/tablet, 16px mobile    |
| Radius             | Control 10px, inner block 12px, card 16px, modal 20px, pill 999px, checkbox 6px |
| Border             | 1px solid `--border`; inputs 1px `--border-strong`                              |
| Shadow card        | `0 1px 2px rgba(23,37,65,0.04), 0 8px 24px rgba(23,37,65,0.05)`                 |
| Shadow hover       | `0 2px 4px rgba(23,37,65,0.05), 0 12px 32px rgba(23,37,65,0.08)`                |
| Shadow popover     | `0 8px 16px rgba(23,37,65,0.08), 0 20px 48px rgba(23,37,65,0.14)`               |
| Motion fast        | 150ms ease-out (hover, focus, small fades)                                      |
| Motion base        | 200ms ease-out (dialogs, sheets, progress bars)                                 |
| Content width      | Max 1440px, centered; forms/detail side panels max 380px                        |

- **No** bouncy springs, infinite decorative animations, parallax or heavy blur. `prefers-reduced-motion: reduce` removes non-essential transitions.
- Card hover elevation applies only to clickable cards (account, goal, event, shopping). Static panels never animate on hover.

---

## 5. Layout Shell

```text
┌──────────────────────┬──────────────────────────────────────────────────────────┐
│ Sidebar 264px        │ Topbar 72px (sticky, white/85% blur, bottom border)       │
│ navy gradient        ├──────────────────────────────────────────────────────────┤
│ ┌──────────────────┐ │ Page header: H1 + subtitle        [Scope] [Period] [+ CTA]│
│ │ ◉ CoupleOS       │ │                                                          │
│ └──────────────────┘ │ ┌────────────┐ ┌────────────┐ ┌────────────┐ ┌─────────┐ │
│ OVERVIEW             │ │ KPI card   │ │ KPI card   │ │ KPI card   │ │ KPI     │ │
│  Dashboard           │ └────────────┘ └────────────┘ └────────────┘ └─────────┘ │
│  Financial Overview  │ ┌──────────────────────────────┐ ┌─────────────────────┐ │
│ MONEY                │ │ Primary chart / table (8col) │ │ Side insight (4col) │ │
│  Transactions        │ └──────────────────────────────┘ └─────────────────────┘ │
│  Accounts & Wallets  │ ┌──────────────────────────────────────────────────────┐ │
│  Budgets             │ │ Full-width section                                   │ │
│ PLAN                 │ └──────────────────────────────────────────────────────┘ │
│  Calendar            │                                                          │
│  Annual Goals        │                                                          │
│  Savings             │                                                          │
│  Shopping Planner    │                                                          │
│ INSIGHTS             │                                                          │
│  Reports             │                                                          │
│  Forecast            │                                                          │
│ TOGETHER             │                                                          │
│  Couple Space        │                                                          │
│ ──────────────────── │                                                          │
│  Settings   [Avatar] │                                                          │
└──────────────────────┴──────────────────────────────────────────────────────────┘
```

### 5.1 Sidebar

- Width 264px at ≥1280px; 76px icon rail at 768–1279px (labels in tooltips, logo mark only); below 768px a left Sheet drawer (280px) opened from the topbar menu button.
- Brand at top: linked-rings mark (blue→purple→mint gradient) + "CoupleOS" wordmark white; subtitle "Our Home" in muted text with a small scope dot.
- Group labels: 11px uppercase, `--sidebar-muted`, letter spacing 0.08em. Items 40px tall, radius 10px, 12px horizontal padding, 18px Lucide icon, 14px label. Hover `--sidebar-hover`; active `--sidebar-active` + white text + 2px inner left accent in blue→mint gradient.
- Bottom: divider, Settings item, user mini-card (initials avatar, display name, role/space caption) opening user menu.
- Badges on nav items only for actionable counts (e.g., unread notifications not on nav; overdue shopping count can show a subtle pill).

### 5.2 Topbar

- Left: mobile menu button (hidden ≥768px), breadcrumb/page context (e.g., "Plan / Calendar" on non-dashboard screens; hidden on mobile except menu).
- Right: **Quick add** split button (primary blue "+ Add" with menu: Expense, Income, Transfer, Savings contribution, Event, Shopping item, Budget), notification bell (unread count badge, opens popover panel with "View all" and mark-read), avatar menu (Profile, Settings, Sign out).
- Sticky top with backdrop blur; z-index below dialogs.

### 5.3 Page header pattern

- Left: H1 title + one-line subtitle (context or period summary). Optional back button for detail screens.
- Right: page-level controls in this order: **ScopeSwitcher**, **PeriodPicker**, primary action button. On screens without period context, only scope/action as relevant.
- Wraps to two rows below 1024px; on mobile controls become a horizontal scroll row of compact chips or a Filters sheet.

### 5.4 Global controls

- **ScopeSwitcher:** segmented control with 4 segments: Combined, Shared, Alex (dot purple), Jamie (dot mint); icons/avatars on first two; active segment white with subtle shadow inside `#EEF1FA` track. On <640px renders as a compact dropdown button with current-scope dot and label.
- **PeriodPicker:** prev/next month chevrons around a button showing "December 2026" (opens popover with month grid + year stepper); year-only variant for annual views. Arrow keys navigate; "Today" shortcut. Future months allowed.
- **Quick add:** opens the relevant create dialog prefilled with the current scope (Shared when Combined is selected) and today's date. Disabled/hidden actions explain required setup (e.g., "Add an account first").

---

## 6. Component Library

Built from shadcn/ui primitives with CoupleOS tokens. Only the variants below are used.

| Component                    | Anatomy / variants                                                                                                                                                                                                           | Notes                                                                                                                                                           |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Button**                   | Primary (blue fill, white), Secondary (white, border), Ghost, Destructive (soft danger fill, danger text; solid danger only in final confirm), Link. Sizes: sm 32px, md 40px, lg 44px; icon-only 40px.                       | Min touch target 44px on mobile; loading spinner replaces leading icon and disables; focus ring 3px.                                                            |
| **Card / StatCard**          | White, radius 16px, shadow-card, padding per breakpoint. StatCard: overline label + optional icon tile (40px, tinted bg), KPI value, subline/detail, optional delta chip, optional mini progress.                            | Clickable cards get hover shadow + chevron affordance; not every card is clickable.                                                                             |
| **Badge**                    | Soft semantic (success/warning/danger/info/neutral), ScopeBadge, CategoryChip, PriorityBadge, StatusBadge. Pill radius. Optional 6px leading dot/icon.                                                                       | Never use raw saturated fill for large areas.                                                                                                                   |
| **Inputs**                   | Label above (14px medium), optional required marker, control 40px (44 mobile), helper text below, error text danger + icon; leading icon optional; suffix (₫, %) optional.                                                   | `MoneyInput`: right-aligned tabular digits, thousands separators as you type, "₫" suffix, accepts whole VND for actual amounts, 2 decimals for planning fields. |
| **Select / Combobox**        | Trigger like input with chevron; popover list, searchable when >7 items (categories, accounts, goals, events).                                                                                                               | Category options show icon+color dot; scope shown in section labels.                                                                                            |
| **DatePicker / MonthPicker** | Input with calendar icon; popover calendar (Monday first, keyboard arrows, Today). MonthPicker = month grid + year stepper.                                                                                                  | Dates displayed `dd MMM yyyy` (e.g., "18 Dec 2026") in tables, `MMM yyyy` for periods.                                                                          |
| **Tabs**                     | Pill tabs for segmented content (Event details sections, Reports Monthly/Annual); underline tabs for Settings.                                                                                                               | Active tab white card or blue underline; arrow-key navigation.                                                                                                  |
| **DataTable**                | Header 12px uppercase overline on `--surface-subtle`, rows 56px, hover, sortable headers with arrow, right-aligned numeric columns, sticky header for long tables, row actions in trailing menu. Footer: count + pagination. | On mobile, record tables (Transactions, Shopping, Contributions) become stacked cards; wide report tables scroll horizontally with sticky first column.         |
| **Dialog / Sheet**           | Desktop modal max-width 560px (forms) / 720px (search picker), radius 20px, shadow-popover, header (title + close), scrollable body, sticky footer with Cancel + primary. Mobile: bottom sheet/full-height drawer.           | Esc closes if not submitting; focus trapped; return focus to trigger.                                                                                           |
| **ConfirmDialog**            | Danger icon tile, title, consequence text (e.g., "Deleting this expense also removes its 2 refunds and updates account balances."), Cancel + confirm button labeled with verb ("Delete expense").                            | Required for delete, revert purchase, archive account, revoke invite, sign out all devices, cancel goal.                                                        |
| **ProgressBar**              | Track `#EDF0F8` 8px (12px for goals), rounded full, colored fill, over-100% shows full bar in danger + ">100%" text badge.                                                                                                   | Always paired with numeric label; not color-only.                                                                                                               |
| **MoneyText**                | Formats API decimal string with `Intl.NumberFormat('vi-VN')`; props: `tone` (default/success/danger/muted), `sign` (none/always/auto), `size`, `exact` tooltip.                                                              | Negative values use `−` (minus sign) consistently; never wrap mid-number (`whitespace-nowrap`).                                                                 |
| **ScopeBadge**               | Dot + label (Shared, Alex, Jamie, Combined), optional icon.                                                                                                                                                                  | Used in tables/cards; filters use ScopeSwitcher.                                                                                                                |
| **EmptyState / ErrorState**  | Centered within card/section: 48px tinted icon circle, H3 title, 1–2 line description, primary CTA (+ secondary link). ErrorState includes "Try again".                                                                      | Empty states explain the concept (e.g., "Savings contributions move money into a savings account — they are not expenses.").                                    |
| **Skeleton**                 | Soft pulse on `#EEF1F8` matching final geometry; no spinner-only full-page loads.                                                                                                                                            | Reduced-motion → static.                                                                                                                                        |
| **Toast**                    | Sonner; success top-right desktop / bottom-center mobile, auto 3s; error persistent with close; action link when useful ("View transaction").                                                                                | Validation errors stay inline, not toast-only.                                                                                                                  |
| **AlertBanner**              | Info (blue tint), Warning (amber tint), Danger (red tint), Success (green tint); icon + title + body + optional action.                                                                                                      | Forecast "estimate" notice uses info style.                                                                                                                     |
| **Popover / DropdownMenu**   | White card, radius 12px, shadow-popover, 8px padding, items 36px with icon; destructive item danger text.                                                                                                                    | Used for row actions, notifications, Quick add, user menu.                                                                                                      |
| **CategoryIcon**             | 32px rounded-lg tile with category color at 12–14% opacity and Lucide icon in full color.                                                                                                                                    | Fallback icon `circle-dot`; colors from category record.                                                                                                        |
| **AttachmentUploader**       | Drag-and-drop zone + browse button, accepted types/size hint, file rows with icon, name, size, progress, remove/download.                                                                                                    | Max 5 files; errors inline.                                                                                                                                     |

### 6.1 Feedback, loading, empty, error, success rules

- **Loading:** skeletons for initial loads; subtle inline spinner + disabled buttons for mutations; charts show skeleton block of same height. Never blank the whole screen during a refetch.
- **Empty:** distinguish "nothing exists yet" (educational CTA) from "no results for filters" (clear filters). Tables/cards keep header visible.
- **Error:** section-level ErrorState with retry for query failures; mutation errors show inline in dialogs or banner/toast with specific API message and code; 401 handled globally; 403 shows read-only explanation, not a generic crash.
- **Success:** toast with specific verb + object ("Expense recorded", "Transfer completed", "Saved to Emergency Fund") and optional action link; dialog closes and lists refresh. No confetti.
- **Confirmation:** destructive and far-reaching actions require ConfirmDialog: deletes, revert purchase, archive account, regenerate/revoke invite, sign out all devices, deleting a budget, cancelling a goal.
- **Double-submit:** all mutation buttons enter pending state; financial creates do not use optimistic UI. Server-side guards remain authoritative.

### 6.2 Forms

- Layout: one column in dialogs; two columns only for short paired fields (amount + date, start + end) at ≥640px. Max dialog body height 70vh with scroll; footer sticky.
- Labels always visible (no placeholder-only labels). Helper text explains non-obvious rules (e.g., scope vs account; contribution is a transfer).
- Validation on blur + submit via shared Zod schemas; server `422` issues mapped to fields; first invalid field receives focus and error summary announced.
- Scope selects show only `Shared` + the actor's own personal scope for new records; partner scope absent (not disabled).
- Account pickers group by scope (Shared, Mine); archived accounts excluded; if only one active account exists, it is preselected.

### 6.3 Charts and visual data rules

- Every chart has a title, legend when >1 series, and a table/screen-reader alternative (toggle "View as table" on dashboard/report charts).
- Don't rely on red/green alone: negative values also show `−` sign, icon `trending-down`/`alert-triangle`, and text label.
- Tooltips show exact formatted amounts (via MoneyText) and period/category; hover/focus shows same data.
- Charts animate only on initial mount ≤400ms and respect reduced motion.

---

## 7. Accessibility Standards

- WCAG 2.1 AA: body text contrast ≥ 4.5:1 (all text tokens chosen accordingly), large text ≥ 3:1; semantic badges use dark text on light tint.
- Landmarks: `nav` for sidebar, `header` topbar, `main` content; skip-to-content link first in tab order.
- Keyboard: all controls reachable; focus ring 3px blue visible on dark and light backgrounds; dialogs trap focus and close on Esc; menus use arrow keys; calendar grid arrow navigation from FullCalendar.
- Icons decorative `aria-hidden` unless carrying meaning (icon-only buttons get `aria-label`).
- Scope is never conveyed by color alone: dot + text label + icon.
- Live regions announce toast messages and form error summaries. Tables use proper `<th scope="col">` and captions.
- Minimum pointer target 40px desktop / 44px touch; inputs `font-size ≥ 16px` on mobile to prevent iOS zoom (visually 14–15px desktop).
- `prefers-reduced-motion` respected. Charts have accessible table alternative.

---

## 8. Screen Flows and Navigation Map

```text
Login/Register → Onboarding (Create space | Join with code) → Dashboard
Dashboard ─→ Transactions → Transaction Details → Event Details / Shopping / Recurring source
          ─→ Accounts → Account Detail → Transfer dialog
          ─→ Budgets → Budget edit
          ─→ Calendar → Event Details
          ─→ Annual Goals / Savings → Contribution dialog
          ─→ Shopping → Mark purchased → Transaction Details
          ─→ Reports → Export XLSX/PDF
          ─→ Forecast (no writes)
          ─→ Couple Space → Invite / Activity
          ─→ Settings (Profile, Security, Space, Categories, Recurring, About)
```

- **Mobile navigation:** hamburger topbar → Sheet with same sections; bottom safe area respected; primary page action stays visible either in page header or as a sticky bottom button on detail/create screens.
- **Deep links:** every filter state (period, scope, tabs, page query where practical) lives in the URL so views can be refreshed/shared between partners.

---

## 9. Screen Specifications

All screens use the AppShell (§5) unless marked as an auth/onboarding screen. Every screen supports loading skeletons, section error with retry, and a permission-aware read-only mode. "Empty" below describes the no-data state; "No results" describes filtered emptiness and includes a Clear filters action.

### 9.1 Dashboard — `/dashboard`

- **Purpose:** Monthly household pulse and entry point to everything urgent.
- **Layout & data:**
  - Page header: "Good morning, Alex" / month title + subtitle "Your household at a glance"; ScopeSwitcher + PeriodPicker + primary "Add transaction".
  - KPI band (4 `StatCard`s): **Total income** (blue icon tile), **Net expenses** (subline "Gross X · Refunds −Y"), **Net cash flow** with caption "= Actual savings" (positive mint / negative danger tone), **Safe-to-Spend** for the current month (subline "Budget left X · Liquid Y" and info tooltip with F14); for other months this fourth card becomes **Remaining budget**.
  - Row 2: **Income vs Expenses** card (8 cols) — grouped bar chart Jan–Dec of selected year, legend, year subtitle, click bar month navigates to that month, "View report" link; **Annual savings progress** card (4 cols) — year, progress bar, actual YTD savings / target, percent, projected year-end and attainment from API (`null` → "Projection available soon"), subline "Savings goal balance: X".
  - Row 3: **Spending by category** (5 cols) — donut + top 5 legend rows + "Other"; net-refund categories listed as negative chips; link to Reports; **Monthly budget overview** (7 cols) — per-budget rows with scope badge, actual/planned, small progress bar, status badge, total remaining; link to Budgets.
  - Row 4: **Upcoming events** (4 cols, date tile + title + countdown + category dot), **Upcoming shopping** (4 cols, checkbox-style icon, name, estimated price, planned date, priority dot), **Financial alerts** (4 cols, list with severity icon/tint and link; max 4 + "View all" expands).
  - Row 5: **Recent activity** (12 cols) compact 5-row list (actor avatar, summary, relative time, link).
- **Interactions:** every card links to its module with current scope/period preserved; alert rows deep-link; empty card bodies show one-line helper + CTA.
- **Responsive:** KPI 4-up ≥1280, 2×2 at 640–1279, 2×2 compact on mobile (value 22px); chart cards stack (chart 220px mobile); bottom cards stack 1-col. Recent activity becomes compact rows.
- **States:** **Empty household** (no accounts/transactions yet): keep KPI grid with zeros and show a dismissible onboarding checklist card above ("1. Add an account · 2. Record first transaction · 3. Set a budget") instead of an all-empty page. **Loading:** skeleton cards/chart blocks. **Error:** full-page ErrorState only when the single dashboard request fails; partial cards never fail independently.

### 9.2 Financial Overview — `/financial`

- **Purpose:** A focused monthly lens on cash flow, category movement and account composition — between Dashboard highlights and formal Reports.
- **Layout & data:**
  - Header: "Financial Overview", subtitle month + scope; ScopeSwitcher + PeriodPicker.
  - KPI strip (4): Income, Net expenses, Net cash flow / Actual savings, Budget utilization (or "No budget" link) — all from Monthly Report API.
  - Row 2: **Net cash flow trend** (8 cols) — 12-month bar chart from Annual Report API, positive bars blue, negative coral, selected month highlighted, click month switches period; **Account snapshot** (4 cols) — Net worth, Liquid balance, list of non-archived accounts (icon, name, scope dot, balance) with "Manage accounts" link.
  - Row 3: **Spending by category** (7 cols) — table: category icon/name, gross, refunds, net, share bar + percent; net-refund rows shown with mint badge. **Month-over-month comparison** (5 cols) — side-by-side category amounts for previous vs selected month loaded from two report calls (no derived deltas computed in browser; values shown as columns). If previous month has no data, show "No activity in previous month".
  - Footer link "Open full report" → `/reports?tab=monthly&…`.
- **Interactions:** period change refetches; account rows navigate to `/accounts/:id`; chart bar click changes month.
- **Responsive:** KPIs 2×2 on tablet/mobile; chart full width; account snapshot below chart; tables stack into cards showing category, net, share (gross/refunds secondary).
- **States:** empty month shows zero KPIs with "No activity in this month" banner and "Add transaction" CTA; loading skeletons; error retry per section (reports/accounts queries); previous-month fetch failure shows a small inline retry inside its card.

### 9.3 Transactions — `/transactions`

- **Purpose:** Search, filter, and manage all income, expenses and refunds.
- **Layout & data:**
  - Header: "Transactions", subtitle count; primary "Add transaction"; secondary "Add refund" is available from detail only (not here).
  - Filter bar in a white card: search input (description, debounced 300ms), date preset select (This month default, Last month, Last 3 months, This year, Custom → two date inputs), Type, Scope, Category (searchable), Account, Created by, Amount range (min/max inputs in a popover). Active filters appear as removable chips + "Clear all". On <1024px filters collapse into a "Filters (n)" button opening a right Sheet.
  - Desktop table columns: Date · Description (primary line + category chip/attachment/link icons below) · Category · Scope · Account · Amount (right; income `+` success, expense `−` navy, refund `+` info with "Refund" badge) · Row menu (View, Edit, Delete). Rows clickable; 56px height; sortable Date/Amount headers.
  - Mobile: stacked cards — top row date + amount; description; category/scope/account chips; overflow menu.
  - Footer: "Showing 1–20 of 143" + page size select + pagination.
- **Interactions:** "Add transaction" opens dialog (type segmented control Income/Expense, MoneyInput, category combobox filtered by kind, date defaults today, Scope select, account select, description, notes; overdraft `dryRun` warning banner with "Save anyway"); edit opens same dialog prefilled (type/scope/account disabled with helper "Recreate to change funding account or scope"); delete opens ConfirmDialog and surfaces 409 reasons with link ("Remove event link in Da Lat Trip first").
- **Permission:** partner's personal transaction row shows View only; edit/delete hidden. Shared transaction funded from partner's personal account is also read-only with a small lock note in the row menu tooltip.
- **Responsive:** filter Sheet on mobile; table → cards; dialog becomes full-screen sheet.
- **States:** empty (no transactions ever) → EmptyState with "Add first transaction" and "Set opening balances in Accounts"; no results → "No transactions match these filters" + Clear filters; loading skeleton rows; error retry; refund/linked delete conflicts shown inline.

### 9.4 Transaction Details — `/transactions/:id`

- **Purpose:** Single source of truth for one ledger entry, its refunds, attachments and links.
- **Layout & data:**
  - Breadcrumb "Transactions / Details"; actions top-right: Edit, Delete (danger ghost), and "Add refund" (primary) for expenses with remaining refundable > 0.
  - Hero card: CategoryIcon tile (56px), description H1, signed amount (H1/H2, tabular), badges (type, scope, category), key-value grid: Date, Account (link), Created by, Created at, Updated at; notes paragraph. If refund: link card to original expense; if original: refund summary block with Refunded / Remaining refundable and progress line.
  - Refunds section (expense with refunds): list rows date, description, amount (+info tone), menu (View, Delete); explanation "Refunds reduce expenses and never count as income."
  - Attachments card: grid/list of files with type icon, name, size, download; uploader (if writable; max 5, 5 MB hint).
  - Linked records card(s): Event (title, category, link), Shopping item (name, status, link), Recurring rule (description, schedule, link), Original transaction for refunds. Each explains automatic effects ("Refunds of this expense also reduce the event's actual cost").
  - Read-only banner when actor cannot write (partner personal scope or partner-funded shared record).
- **Interactions:** Edit opens transaction form (amount/category/date/description/notes; category disabled if refunds exist; helper shows the already-refunded amount from the loaded record). Add refund dialog: amount input with a "Use remaining X" shortcut, date default today, description prefilled; no live client-side recalculation — the loaded record shows the remaining refundable amount before submission and the refreshed record shows it after success. Delete confirmation adapts to blockers. After delete navigate back to list with toast.
- **Responsive:** single column; action bar sticky bottom on mobile (Add refund primary, overflow for Edit/Delete); key-value grid 2 cols mobile.
- **States:** skeleton hero + cards; 404 "Transaction not found" with back link (for deleted/missing); error retry; mutation errors inline in dialogs; attachment upload progress/error inline.

### 9.5 Accounts & Wallets — `/accounts` and `/accounts/:id`

- **Purpose:** Manage money sources and view live balances and unified activity.
- **Layout & data (list):**
  - Header: "Accounts & Wallets"; primary "Add account"; secondary "Transfer".
  - Summary strip: Net worth, Liquid balance, Savings balance (3 `StatCard`s, scope-aware by account ownership); ScopeSwitcher filters cards by account scope (Combined default).
  - Group tabs: All · Shared · Alex · Jamie; type filter chips (All, Cash, Bank, E-Wallet, Shared Wallet, Savings). Cards in 3-col grid: type icon tile, name, scope badge, balance (large tabular), type label + archived badge; hover reveals actions: Transfer, More (Edit, Archive/Unarchive, Delete if unused). Archived section collapsible at bottom.
  - Add/Edit Account dialog: name, type select, scope select (Shared or own personal), opening balance (MoneyInput, helper "Opening balances are starting equity, not income"), color swatches (6 brand/extension colors), icon picker (curated Lucide set), notes. Type/scope disabled when editing.
  - Transfer dialog: from account → arrow → to account (accessible comboboxes grouped by scope), amount, date, description, optional scope select (defaults to the source account's scope; helper explains transfers never count as income or expense). Direct submit — no review step in v1 and no client-computed balance warnings; if the API returns `warnings[]` (for example `ACCOUNT_NEGATIVE`), they are shown after save as a warning banner/toast.
- **Layout & data (detail `/accounts/:id`):**
  - Back link, hero card with icon, name, scope badge, type, large balance, composition grid (Opening, Income, Refunds, Expenses, Transfers in, Transfers out), Edit/Archive/Transfer actions.
  - Unified activity table/cards with columns Date, Description (+ category chip for transactions / transfer icon), Type, Amount signed (in/out), Running balance; date range filter; pagination 25; transaction rows link to Transaction Details; transfer rows open Transfer dialog for edit if writable (savings-linked transfers show lock + link to Savings).
- **Responsive:** summary 3-col → 1-col/2-col; account cards 3→2→1; detail composition 3-col → 2-col mobile; activity table → cards with running balance right-aligned.
- **States:** empty → EmptyState "Add your first account" with note about opening balances and "Shared" default; loading card skeletons; error retry; no activity in detail → "No movements yet" with Add transaction/Transfer; archive/delete confirms; 409 delete blocked explains "Archive this account instead" with action.

### 9.6 Budget Management — `/budgets`

- **Purpose:** Plan monthly spending per scope/category and track actuals against plan.
- **Layout & data:**
  - Header: "Budgets"; PeriodPicker (month), ScopeSwitcher, primary "Create budget".
  - Summary strip: Planned, Actual (net of refunds), Remaining, Utilization with a wide progress bar and status badge; note line "Unbudgeted spending this month: X" linking to Reports (or "All spending is budgeted" when zero).
  - Budget cards grouped by scope (when Combined) or single scope: header with ScopeBadge, total actual / planned, progress bar, status badge, menu (Edit, Delete); items list rows: CategoryIcon + name (+ "Over by X" danger text or "X left" secondary), right actual/planned amounts, thin progress bar below; warning/over rows show icon + label. Empty CTA card per scope when Combined has no budgets ("Create a Shared budget", "Create Alex's budget" etc. as permitted).
  - Create/Edit dialog (max-width 720): scope select (own/shared), month/year (create only; prefilled from page; edit disabled), notes, quick actions "Copy from previous month" / "Copy from another scope" (populate category rows from API-loaded budget; no money calculation), category line rows (combobox of unused expense categories, MoneyInput planned, remove icon), "+ Add category", footer showing the number of category lines (the planned total is never calculated in the browser; authoritative totals come from the API after save). Inline validation for ≥1 item, unique categories, and >0 amounts.
- **Interactions:** create → toast + card appears; edit saves replacing items atomically; delete ConfirmDialog explaining actual transactions are untouched; clicking over/near items no special action.
- **Responsive:** summary 2×2 or horizontal scroll; cards single column; item rows keep name and amounts on one row with bar below; dialog becomes full-screen Sheet; category rows stack vertically.
- **States:** no budgets → educational EmptyState ("Budgets are plans. They never move money.") + CTA; filtered scope no budget → "No budget for Alex in December" + Create; loading skeleton cards; error retry; 409 duplicate budget offers "Open existing budget".

### 9.7 Calendar — `/calendar`

- **Purpose:** Visually plan and browse events across year/month/week/day.
- **Layout & data:**
  - Header: "Calendar", subtitle "Shared and personal plans in one place"; ScopeSwitcher + "New event".
  - Calendar card (FullCalendar): custom toolbar — prev/today/next, title "December 2026", view segmented control Year · Month · Week · Day · List (List shown mobile/default compact), filter button with active count. Filter popover: Category multi-select chips, Status, Participant, Scope (mirrors ScopeSwitcher).
  - Event pills: tinted category color background, colored left bar, white/dark readable text, time + title, small scope dot, muted style + strike for CANCELLED, check icon for COMPLETED. Month cells show up to 3 events + "+N more" (click → day view). Holidays/birthdays are user-created events with category color. Today cell has blue ring; weekends subtle tint.
  - Desktop ≥1280: right side column (320px) "Upcoming" agenda card listing next 5 active events with date tiles, title, countdown, category dot; hidden on smaller screens (List view serves that role).
  - Legend row under toolbar: horizontally scrollable category chips with dot + name.
- **Interactions:** date click → New Event dialog prefilled date (all-day); event click → `/events/:id`; New Event dialog fields: title, category, scope, all-day switch, start/end date-time, location, reminder select, optional estimated budget, participant chips (defaults both for shared); footer "Create & add details" → navigates to Event Details after creation; "Save" closes. Drag/drop disabled in v1. Filters and visible range sync to URL.
- **Responsive:** toolbar wraps (view switch becomes select on mobile); month grid cells compact with dots + count instead of full pills; week/day columns horizontally scrollable with sticky time axis; year view becomes 1-column scroll of month grids on mobile (3-col on tablet, 4-col desktop); Upcoming column hidden.
- **States:** loading skeleton calendar block + toolbar; error retry; no events in period → grid still visible with helper strip "No events in December — click a day to plan one"; no filter results → "No events match filters" banner with Clear filters; API validation inline; 403 handled by form only offering own/shared scopes.

### 9.8 Event Details — `/events/:id`

- **Purpose:** Plan and track one event end-to-end — costs, itinerary, checklist, shopping, notes, files.
- **Layout & data:**
  - Breadcrumb "Calendar / Event"; hero header card with left accent bar in category color: title + status badge + ScopeBadge, meta row (calendar icon date/time, map-pin location, bell reminder, users participant avatars), countdown chip ("in 12 days", "Today", "Completed"); actions: status dropdown (Planned, Confirmed, In Progress, Completed, Postponed, Cancelled), Edit, Delete (menu).
  - Cost summary strip (4 mini stats inside hero or separate card): Estimated budget (Σ planned), Actual spent (Σ net linked), Variance (positive mint "under", negative danger "over"), Utilization bar + percent.
  - Main grid: left 8 cols with tabs (pill tabs, URL-synced): **Costs**, **Schedule**, **Checklist**, **Shopping**, **Notes & Files**; right 4 cols sticky sidebar summary: budget mini-card, participants card, shopping summary (planned estimate vs purchased actual), checklist progress ring/bar, quick links.
    - **Costs tab:** table/cards of cost lines: title + optional category chip, planned, actual, variance, linked transaction (description/date/amount/refunded badge + link to Transaction Details), row menu (Edit, Link existing, Create expense/Replace link, Unlink, Delete). Header buttons: "Add cost line", "Link existing expense". Below table totals row. Empty lines state with two CTAs.
    - **Schedule tab:** vertical timeline list ordered by start; time, title, location, notes; add/edit/delete inline dialogs; empty CTA.
    - **Checklist tab:** progress header "2 of 5 done"; checkbox rows with title, assignee avatar, due date (overdue date in danger); add item input row (title + optional assignee/due via popover); edit/delete menu.
    - **Shopping tab:** event-linked items list with status, estimated/actual, planned date, priority; "Add item" opens shopping dialog prefilled event + scope; purchased items show link to transaction; note "Purchased items are added to Costs automatically."
    - **Notes & Files tab:** notes text (line breaks preserved, Edit notes button), attachments grid + uploader.
  - Dialogs: Add/Edit cost line (title, optional category, planned amount, notes); Link existing expense (searchable dialog listing eligible in-scope expenses with date, description, amount, category; excludes already linked; explanation "Only expenses in this event's scope can be linked"); Create expense (amount prefilled from line, account selector, category default line category or required select, date, description default line title, notes; overdraft warning if returned); Add/Edit schedule item; shopping item dialog; edit event dialog (same as create + status).
- **Permission:** a personal event is read-only for the partner; a shared event is editable by both members for planning content. Linking or unlinking an existing transaction requires no account access because the ledger does not change. Creating an expense from a cost line follows the actor's normal ledger write rules (shared accounts or their own personal accounts). Editing or deleting a linked transaction follows transaction rules and happens on Transaction Details.
- **Responsive:** hero stacks (title, meta wrap, actions menu); summary strip 2×2; sidebar moves below main tabs (or above as collapsible summary); cost table → cards with planned/actual/variance grid; tabs horizontally scrollable; dialogs full-screen sheets; sticky bottom primary "Add cost line" contextual to active tab on mobile.
- **States:** skeleton hero/tabs; 404 event not found/deleted; error retry; per-tab empty with specific CTA; 409 link conflicts displayed inline with action ("Open linked event line"); delete event ConfirmDialog lists consequences (shopping items lose event link; linked transactions remain in ledger).

### 9.9 Annual Goals — `/goals`

- **Purpose:** Set and track annual financial and personal goals against the year's savings plan.
- **Layout & data:**
  - Header: "Annual Goals"; year selector, ScopeSwitcher, primary "New goal".
  - Summary strip from API summary: Annual savings target, Actual annual savings (YTD/full year), Annual savings progress % with progress bar, Goals count; helper text "Actual savings = income − net expenses. Goal progress tracks linked savings contributions separately."
  - Goal cards grid 2-col (≥1280) / 1-col: header with category icon tile, title, ScopeBadge, StatusBadge, menu (Edit, Mark achieved/paused/cancel, Delete). Body: for AMOUNT — current / target amounts, progress bar capped visually at 100% with actual percent label (e.g., "104%"), deadline + days left/overdue, stats row "Monthly allocation X" and "Required now Y" (required null → "Deadline passed"), linked savings goals chips with mini progress; for COUNT — step indicator `currentCount / targetCount`, progress bar, quick "+1" button (disabled at target) and deadline. Paused/cancelled cards muted with status badge.
  - Create/Edit dialog (max-width 640): metric segmented Amount ↔ Count (disabled in edit, helper "Metric cannot change after creation"); scope; category; title; description; for Amount: target amount, monthly allocation override optional (placeholder shows auto value "Auto: target ÷ months" — no computed number), linked savings goals multiselect (eligible same-scope unlinked goals with optional "Create savings goal" link); for Count: target count; start date + deadline date pickers constrained to planYear; status select.
  - Count progress dialog/quick action: "+1" calls count-progress endpoint with note optional (small popover: new count, note, Confirm); also "Update count" in menu with numeric input 0..target.
- **Interactions:** create/edit/delete with confirmations; count +1 shows toast "Count updated to 2 of 3"; linking a goal already linked to another annual goal shows 409 inline; achieved suggestion banner when progress ≥100% with "Mark as achieved" button (manual).
- **Responsive:** summary 2×2; cards single column; card stats wrap to two lines; dialog full-screen sheet; goals chips scroll horizontally.
- **States:** empty year → EmptyState "Plan your 2027" with two CTAs "Create savings goal" and "Create count goal"; loading skeletons; error retry; filtered empty; delete confirm notes linked savings goals are detached, not deleted.

### 9.10 Savings Management — `/savings` and `/savings/:id`

- **Purpose:** Track savings goals funded through real transfers into dedicated savings accounts.
- **Layout & data (list):**
  - Header: "Savings"; ScopeSwitcher, status filter (Active default, All, Achieved, Paused, Cancelled), primary "New savings goal".
  - Summary strip: Total saved (Σ goal balances), Total target, Active goals count.
  - Goal cards 3-col desktop / 2 tablet / 1 mobile: header icon tile by type + name + ScopeBadge + StatusBadge; saved / target amounts; progress bar + percent; meta rows: linked account (icon + name), deadline / monthly needed (if no deadline "No deadline"), linked annual goal chip or "Not linked to annual goal"; footer actions: "Contribute" (primary soft), "Withdraw", overflow menu (View details, Edit, Cancel goal, Delete when no contributions).
  - Create/Edit dialog: scope, name, type select (Emergency Fund, Travel Fund, Purchase Fund, General), target amount, start date, optional deadline, linked annual goal select (same scope, AMOUNT goals), account choice radio: "Create new savings account" (name auto-filled, editable) vs "Use existing savings account" (same-scope SAVINGS accounts only); notes. Edit: account section only enabled when zero contributions exist.
  - Contribution/Withdrawal dialog: direction segmented control (Add contribution / Withdraw); amount; date; account select (source for contribution from accessible active accounts except linked; destination for withdrawal); note; info banner "This moves money by transfer. It never counts as income or expense."; API warnings (e.g., overdraft) shown after success as a warning toast/banner.
- **Layout & data (detail `/savings/:id`):**
  - Back link; hero card: type icon, name, badges, large current balance, progress bar with percent, saved / target / remaining, deadline + monthly needed, linked account card (name, balance, link to account), linked annual goal card (progress, link), actions Contribute / Withdraw / Edit / menu.
  - Contributions card: filter direction/date; table/cards columns Date, Type (Contribution mint / Withdrawal amber with icon), From → To accounts, Note, Amount signed, Running balance, menu (Edit, Delete). Empty state explains first contribution.
- **Responsive:** cards 3→2→1; summary 3→1/row or horizontal; detail hero stacks; table → cards; dialogs full-screen sheets.
- **States:** empty list → EmptyState "Create a savings goal" explaining separate savings account auto-creation; no history → "No contributions yet" CTA; loading skeletons; error retry; withdrawal > balance error inline from API; contribution edit/delete that breaks history (`GOAL_BALANCE_CONFLICT`) shown as danger banner with explanation; delete goal blocked explains cancel option.

### 9.11 Shopping Planner — `/shopping`

- **Purpose:** Plan purchases separately from actual spending; convert plans to real expenses exactly once.
- **Layout & data:**
  - Header: "Shopping Planner"; ScopeSwitcher, primary "Add item".
  - Summary strip: Planned estimated total (all PLANNED in scope/filter), Overdue items count, Purchased this month actual.
  - Filter bar: search, Status (All, Planned, Purchased, Cancelled), Priority, Event, Savings goal, planned date range; active filter chips.
  - Content grouped in sections: **Overdue** (if any, danger-tinted header + items), **Planned**, **Purchased** (collapsible, sorted purchased date desc), **Cancelled** (collapsed by default). Desktop row/card layout: leading icon tile (cart/bag), name + optional external link icon + notes snippet; chips: ScopeBadge, PriorityBadge, event chip, savings goal chip; planned date (overdue shown danger + alert icon); right side: estimated price (label "Est."), actual price when purchased; actions: "Mark purchased" primary/sm on planned; overflow menu (Edit, Cancel/Reopen, Delete); purchased rows show "View expense" and menu (Edit note/price, Revert purchase).
  - Add/Edit dialog: scope, name, URL (optional), estimated price, planned purchase date, priority segmented Low/Medium/High, event select (active events same scope; disabled after purchase), savings goal select (same scope), notes. While purchased, only name/URL/estimated/notes/savings goal and actual price are editable (helper: "Changing actual price updates the linked expense").
  - **Mark purchased dialog:** item summary (name, estimate, event chip); actual price (required >0); funding account; expense category (default "Shopping" if exists, else required); purchase date (default today); info banner if event-linked: "This will also be added to the event's actual costs."; primary "Mark as purchased". On success: success state inside dialog with checkmark, amount, link "View transaction" + "Done"; list refreshes.
- **Interactions:** cancel/reopen only PLANNED↔CANCELLED via PATCH; delete non-purchased with ConfirmDialog; revert purchase ConfirmDialog explains "This deletes the linked expense (X) and removes its event cost line. It does not affect other records." 409 with refunds explains deleting refunds first with link to transaction; already purchased 409 triggers list refresh and info toast.
- **Responsive:** summary 2×2 mobile; filters in Sheet; rows become cards with name top, amounts below, action buttons full-width or overflow; dialogs full-screen sheets.
- **States:** empty → EmptyState "Plan your next purchase" (no effect on balances until purchased); no results → Clear filters; loading skeleton list; error retry; saving states disabled.

### 9.12 Reports & Analytics — `/reports`

- **Purpose:** Formal, exportable monthly and annual financial reports by scope.
- **Layout & data:**
  - Header: "Reports"; Tabs **Monthly** | **Annual** (URL-synced); PeriodPicker (month+year for monthly, year for annual); ScopeSwitcher; export split button "Export" (Excel .xlsx, PDF) showing per-format loading spinner; export uses authenticated fetch and triggers download.
  - **Monthly tab:** summary KPI strip (5 cards): Income, Net expenses (gross/refunds subline), Net cash flow / Actual savings, Planned vs Actual savings (actual, planned, variance), Transaction count (with period and scope subtitle). **Budget comparison** card: table per budget/category or summary rows (scope badge, category, planned, actual, remaining, utilization bar + status); totals row; unbudgeted net expenses banner if >0; empty mini-state "No budgets this month". **Category breakdown** card: donut + table (category, gross, refunds, net, share bar/percent; negative rows mint "Net refund"); toggle view-as-table is the table itself on mobile. **Monthly detail notes:** period + scope subtitle and generation timestamp.
  - **Annual tab:** summary strip: Income, Net expenses, Actual savings, Planned savings, Annual savings target with progress bar & %, Target variance (surplus/shortfall badge; "—" when there is no target). **Monthly performance** card: 12-row table (Month, Income, Net expenses, Net cash flow, Planned savings, Budget planned, Budget actual) with best month (trophy/star icon mint) and worst month (alert icon danger) badges, row click switches to monthly report for that month; bar chart of monthly net cash flow above/beside (View as table toggle). **Goal completion** cards: Annual goals list (title, scope, metric, progress, status) and Savings goals list (name, balance/target, progress, status). **Category breakdown** (same as monthly annualized).
- **Interactions:** filters update URL and refetch; bar click on monthly chart jumps to that month; export errors toast; switching tabs preserves scope/year.
- **Responsive:** KPI strip 2×2; tables horizontally scroll inside cards with sticky first column; charts 240px; export split button collapses to icon menu "Export Excel / Export PDF"; goal lists single column; period/scope controls wrap.
- **States:** skeleton KPI + table rows; error state with retry; empty report still renders full zeros with AlertBanner "No activity in this period" and valid export buttons; export pending disables only that format; export failure shows error toast.

### 9.13 Financial Forecast — `/forecast`

- **Purpose:** Explore "what if" scenarios without touching actual data.
- **Layout & data:**
  - Header: "Financial Forecast", subtitle horizon (e.g., "January–December 2027"); ScopeSwitcher; Info AlertBanner (blue): "Estimates only — forecasts never change your transactions, budgets or goals."
  - Two-column layout (desktop 4/8): **Assumptions panel** (sticky white card): horizon select (6, 12, 24 months; default 12); Baseline segmented control "Trailing 3 months" | "Custom"; in Trailing mode, read-only tiles Monthly income / Monthly expenses and caption "Average of Sep–Nov 2026" display the `assumptions` returned by the latest run (placeholder "—" before the first result). Switching to Custom reveals monthly income and expenses inputs, prefilled from the latest returned baseline for reference. Opening liquid balance MoneyInput with link "Use current balance" (empty = derived current); Safety buffer MoneyInput optional; toggles "Include planned shopping" and "Include planned events"; Planned notes "Unscheduled shopping (not projected): X" from the last result; **Adjustments** builder: rows with label, direction select (Expense/Income), amount, start month picker, end month picker with "One-time" switch, remove; "+ Add adjustment" (max 20); preset chips "Buy an item", "Extra travel", "Income change", "Save more each month" append a blank/example adjustment row for user editing and never submit; footer buttons: "Reset" (ghost) + "Run forecast" (primary, pending state).
  - **Results area** (right): automatically runs once on mount with defaults (current scope, 12-month horizon, trailing 3-month baseline, derived opening balance, both inclusions on, zero buffer) and re-runs when scope, horizon, baseline mode, or an inclusion toggle changes. Top KPI cards (4): Net cash flow (horizon total, positive mint/negative danger), Ending liquid balance, Lowest balance + month, Negative cash-flow months count (names as subline). Annual assessment card(s): for each year in `annualAssessment`: year title, badge Complete/Partial, projected annual savings vs annual target, attainment progress bar, variance (surplus/shortfall), "Annual target" or "No annual target set" when target 0. **Liquid balance trajectory** chart: area/line over months, zero line, safety buffer dashed line, negative points danger; accessible View as table toggle. Warnings list (AlertBanner per warning or grouped collapsible; max show 3 + expand). **Monthly projection** table: Month, Opening, Income, Expenses (with breakdown tooltip/subrow: baseline, shopping, events, adjustments), Net cash flow, Closing, flag icon for negative/buffer; negative rows tinted `--danger-bg`; sticky header; horizontal scroll on mobile.
- **Interactions:** "Run forecast" submits the current assumptions and atomically replaces the results. Edits to the Custom baseline fields, opening balance override, safety buffer, or adjustment rows do not auto-run on keystroke; they mark existing results with an "Out of date — Run again" chip and dim them until the user runs again. Changes to scope, horizon, baseline mode, or inclusion toggles auto-run immediately, preserving other inputs; adjustments whose start or end month falls outside the new horizon are removed with an inline hint. "Reset" clears adjustments and overrides, restores the trailing default, and re-runs. A preset only appends an adjustment row. Validation errors appear inline under fields and in a summary banner, and the previous results stay dimmed until inputs are valid.
- **Responsive:** on <1024px the assumptions panel becomes a collapsible section above the results, expanded initially; KPIs 2×2; annual assessment stacks; table scrolls horizontally; sticky Run button inside the panel footer; chart 240px.
- **States:** initial running → skeleton KPIs/chart/table; never-run error → inline ErrorState in results with retry; validation error keeps previous results visible but dimmed with "Fix inputs to update"; empty history still works with zero baseline and shows helper "No completed months yet — baseline is zero"; loading button spinner.

### 9.14 Couple Space — `/space`

- **Purpose:** Manage membership, invite partner, access shared workspaces, and review activity history.
- **Layout & data:**
  - Header: Space name H1, subtitle "Two people, one shared plan"; owner actions: "Edit space", "Invite partner" (opens invite card/dialog).
  - **Members** section: two cards side by side (slot A first, slot B second). Filled card: initials avatar (navy/blue for A, purple/mint for B), display name + "You" badge when self, email, role badge (Owner / Member), slot label "Slot A", joined date. Empty slot B card: dashed border, user-plus icon, "Your partner hasn't joined yet", owner CTA "Create invite" / non-owner sees neutral text. Non-owner card read-only.
  - **Invite panel** (owner): if no active invite → explanation + "Generate invite code"; after generating → shows large monospace code grouped `K7M4-P9QX-2D` with Copy button, expiry countdown/date, "Regenerate" (confirm invalidates old) and "Revoke" (confirm). The code is only displayed in this session after generation; refresh shows active/expiry state with "Generate new code" to replace. Non-owner sees status "Invite active until …" only.
  - **Shared shortcuts** card grid (4): Shared Calendar, Shared Budgets, Shared Savings, Shared Shopping — each shows an icon tile, count from space stats, arrow, link to module with `scope=SHARED`.
  - **Activity history** section: filter selects (Actor: Everyone/You/Partner/System; Type: All/Transactions/Transfers/Budgets/Goals/Events/Shopping/Space), grouped by day headers ("Today", "Yesterday", "17 Dec 2026"); rows with actor avatar (or system icon), summary, relative time, optional link; "Load more" cursor button; result count caption.
- **Interactions:** Edit space dialog (owner) name/timezone; copy code shows toast "Invite code copied"; regenerate/revoke confirms; shortcut navigation.
- **Responsive:** member cards 2-col → 1-col; invite panel full width; shortcuts 4-col → 2-col → 1-col; activity filters stack.
- **States:** waiting for partner (slot B empty + invite CTA) is a designed state, not an error; loading skeletons; error retry; activity empty → "No activity yet — actions will appear here"; invite expired shows badge "Expired" + regenerate; 409 join conflicts are handled on the invitee's `/join` screen.

### 9.15 Settings — `/settings`

- **Purpose:** Personal profile/security, space settings, categories, recurring rules and data notes.
- **Layout & data:**
  - Header "Settings" with subtitle; two-column layout desktop: left inner navigation (240px, sticky list with icons: Profile, Security, Space, Categories, Recurring transactions, About & data), right content max-width 760px; mobile: horizontally scrollable tab bar above content. URL-synced tab (`?tab=`).
  - **Profile:** card with display name, email (read-only with helper "Email changes are not available yet"), timezone select (IANA with common suggestions), locale (read-only "Tiếng Việt · VND formatted for Vietnam"); Save button enables when dirty; success toast.
  - **Security:** Change password card (current, new, confirm; strength hints; inline errors); Sessions card with "Sign out of all devices" destructive confirm (keeps current session) + explanatory caption.
  - **Space:** owner-editable name + timezone with Save; non-owner read-only with caption "Only the space owner can change these"; currency fixed VND read-only card explaining single-currency v1; invite management link to `/space`.
  - **Categories:** two tabs or stacked sections (Expense / Income); rows with CategoryIcon, name, "System" lock badge or custom menu (Edit, Archive/Unarchive, Delete if unused); archived custom section collapsible; "Add category" button opens dialog (kind preselected, name, icon picker, color swatches); system rows menu only allows Edit styling/name (archive/delete disabled with tooltip).
  - **Recurring transactions:** list/table cards of templates: description + type badge, amount, category, account, schedule summary ("Monthly on day 31 · next 31 Jan 2027"), scope badge, active/paused status, menu (Edit, Pause/Resume, View occurrences, Delete). "New recurring rule" button opens dialog: type (Income/Expense), amount, category, account, description, notes, frequency (Weekly, Monthly, Yearly), interval (every N), start date (≥ today), optional end date; scope. Edit dialog disables schedule fields when occurrences exist with helper. Occurrences dialog/drawer lists generated dates + transaction links. Delete/pause confirmations where appropriate (pause no confirm; delete confirms future stops, history remains).
  - **About & data:** app version, short privacy/security summary, "Exports are available in Reports", "Attachments are stored privately (max 5 MB; JPEG, PNG, WebP, PDF)", links to Couple Space and Reports.
- **Responsive:** inner nav becomes top scrolling tabs; cards full width; recurring list rows → cards; dialogs full-screen sheets.
- **States:** loading form skeletons; saving button pending; field errors inline; success toasts; empty recurring list → CTA card; categories error retry; archive/delete blocked toasts explain references; 403 for owner-only space controls surfaces as read-only, never as broken inputs.

### 9.16 Supporting screens — Authentication and Onboarding

- **Login `/login` & Register `/register`:** split layout ≥1024px — left brand panel (deep navy gradient, large linked-rings mark, display statement "Plan together. Spend clearly.", three subtle feature bullets with mint/blue icons, abstract soft radial accents at ≤8% opacity); right centered white form card (max-width 420) on `--bg`: logo on mobile, H1 "Welcome back" / "Create your account", email, password (show/hide), display name (register), primary button, link to switch auth screen; inline field errors, server error AlertBanner, rate-limit message with retry hint. Right panel hidden on mobile with compact brand header. **States:** submitting spinner; success redirects to `/dashboard` (or `returnTo`).
- **Join landing `/join?code=…`:** compact centered card over a soft brand wash; the code is prefilled from the URL and editable. If unauthenticated, the card prompts Login/Register while preserving the code; the user returns to `/join?code=…` after authenticating. If authenticated, it shows the code field and a "Join Our Home" primary button → `POST /spaces/join` (no inviter or space preview before joining). Invalid, expired, already-member, or full-space errors appear inline, with "Ask your partner for a new code" for code failures.
- **Onboarding `/onboarding`:** centered max-width 900; greeting "Welcome, Alex"; two large choice cards: **Create a Couple Space** (name, timezone → creates space, lands on `/space` with invite prompt) and **Join with invite code** (code input, helper where to find it → joins, lands on Dashboard). If user already has membership, redirect to Dashboard. Invite code entry can be prefilled from URL.

---

## 10. Responsive Behavior Summary

| Breakpoint           | Shell                                    | Grid                                | Tables / Forms                                                                                                   | Key adaptations                                                                                                                                                |
| -------------------- | ---------------------------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ≥1440 (wide desktop) | Sidebar 264px, content max 1440 centered | 12 cols, 24px gap                   | Full tables, dialogs                                                                                             | Dashboard rows per spec; side panels sticky where noted                                                                                                        |
| 1280–1439            | Sidebar 264px                            | 12 cols                             | Full tables                                                                                                      | Same layouts, cards fluid                                                                                                                                      |
| 1024–1279            | Sidebar 76px rail                        | 12 cols                             | Tables scroll horizontally if needed                                                                             | Forecast stacks assumptions above results; Calendar side agenda hidden; dialogs still centered                                                                 |
| 768–1023 (tablet)    | Rail optional → 76px                     | 8 cols                              | Record tables → cards; report tables scroll                                                                      | KPI 2×2; trust cards 2-col; filter bars collapse to Sheets where crowded                                                                                       |
| 375–767 (mobile)     | Topbar + hamburger Sheet nav; no rail    | 4 cols, 16px gap, 16px page padding | Cards for records; dialogs = full-screen/bottom sheets; report tables horizontal scroll with sticky first column | ScopeSwitcher → dropdown; filters in Sheet; page actions wrap; touch targets ≥44px; charts 200–240px tall; sticky bottom primary action on detail/create flows |

- Tables never force page-level horizontal scrolling; only the table container scrolls.
- Text never smaller than 12px; money never wraps; long names truncate with accessible full label.

---

## 11. Design QA Checklist (per screen)

- [ ] Uses only tokens from §2–§4; no arbitrary colors, radii, shadows or font sizes.
- [ ] One H1; hierarchy clear; max four KPI cards in the top band.
- [ ] Scope and period controls present where relevant and reflected in URL.
- [ ] Loading skeleton, empty (no data), no-results (filters), error-with-retry and read-only states designed and implemented.
- [ ] Destructive actions use ConfirmDialog with consequence text and verb-labeled button.
- [ ] Writes show pending state, success toast and refresh affected queries; 409/422 errors mapped to fields or specific messages.
- [ ] Scope/status conveyed by text + icon/dot, not color alone; contrast AA.
- [ ] Keyboard-only path works; focus visible; dialog focus trap and Esc; charts have table alternative.
- [ ] 375px, 768px, 1280px, 1440px layouts verified; no page-level horizontal scroll.
- [ ] Forecast/planned values carry "Estimate"/"Plan" labels and never look like actual ledger amounts.
- [ ] No client-side money arithmetic; all amounts rendered from API decimal strings via MoneyText.

---

## 12. Design Approval Gate

Please confirm before implementation:

1. Palette tokens and typography pairing (Plus Jakarta Sans + Inter).
2. Shell layout: 264px navy sidebar → 76px rail → mobile Sheet; topbar quick-add + notifications.
3. Dashboard composition (§9.1) and Safe-to-Spend presentation.
4. Event Details tab structure (Costs, Schedule, Checklist, Shopping, Notes & Files).
5. Forecast assumptions panel + results composition.
6. Provide the CoupleOS Dashboard visual reference if closer pixel alignment is required (D16).
