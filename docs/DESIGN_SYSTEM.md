# FinMate — Design System & Screen Specification

> **Status:** Approved — Phase 3 (UI/UX Design) · **Version:** 1.1 (2026-12-18 pivot to FinMate) · **Date:** 2026-12-18
> **Visual direction:** Premium, calm SaaS dashboard for personal finance with an AI assistant, built on the approved FinMate palette and screen specs.
> **Product defaults:** Single user, personal data only. Vietnamese UI v1, currency VND (`vi-VN`), timezone `Asia/Ho_Chi_Minh`.
> **Note (D16, updated 2026-12-18):** The FinMate dashboard reference mockup governs the Dashboard visual direction — deep navy gradient sidebar, personal hero banner with the single-person sunrise illustration (`PersonalSunriseIllustration`), the Quick Capture card above the KPI band, pastel gradient KPI cards and the accent chart palette below. UI copy is Vietnamese. Sidebar entries outside approved v1 (`Du lịch`, `Công nợ & Quỹ`, `Khoản khác`) appear as disabled “Sắp ra mắt” entries. Where the reference is silent, the written system (tokens, components, states, accessibility) still applies.
> **Companion documents:** [PRD.md](./PRD.md) · [API_SPECIFICATION.md](./API_SPECIFICATION.md) · [SYSTEM_ARCHITECTURE.md](./SYSTEM_ARCHITECTURE.md)

---

## 1. Design Principles

1. **Calm financial clarity.** Generous whitespace, one clear focal point per screen, and figures that are easy to scan. Color carries meaning, never decoration alone.
2. **Premium through restraint.** Deep navy sidebar, crisp white cards on a soft lavender-grey canvas, gentle shadows, and one accent gradient (blue → purple → mint) used only in the brand mark, assistant sparkle highlight, key highlights and goal progress.
3. **Hierarchy before density.** Every page answers one question first (KPI row or page header), then reveals detail. Never show more than 4 primary metrics in one band.
4. **Plans look like plans; money looks like money.** Estimated, planned and forecast values carry distinct labels/icons from actual ledger amounts. Forecast surfaces always show an “estimate” notice.
5. **Consistent everywhere.** Same spacing rhythm, radii, card anatomy, badges and table behavior on every screen. No page-specific visual dialects.
6. **Trustworthy assistant.** FinMate proposes, the user confirms. Quick Capture and Trợ lý AI only prepare editable drafts; nothing reaches the ledger without the explicit “Xác nhận lưu N giao dịch” action. Voice input is always optional, with a complete keyboard/text path and a clear privacy note.
7. **Accessible by default.** Keyboard paths, visible focus, sufficient contrast, non-color cues for status and confidence, live feedback for voice/transcripts, and reduced-motion support.
8. **No fake data or decorative numbers.** Empty and zero states are honest; no lorem ipsum, no fake sparklines.

---

## 2. Color System

### 2.1 Brand and surface tokens

| Token          | Hex       | Usage                                                            |
| -------------- | --------- | ---------------------------------------------------------------- |
| `--navy-950`   | `#172541` | Primary text, sidebar base, brand anchor                         |
| `--navy-900`   | `#1D2F52` | Sidebar subtle gradient end, dark surfaces                       |
| `--navy-800`   | `#243A63` | Sidebar hover/elevated items, headings on light                  |
| `--blue-500`   | `#4F7DF3` | Primary action, links, active nav, chart series 1, info          |
| `--blue-600`   | `#3E6BE0` | Primary button hover                                             |
| `--blue-100`   | `#DCE6FF` | Primary tint, active nav text on navy                            |
| `--purple-400` | `#A78BFA` | Accent, assistant highlights, chart series 3                     |
| `--mint-400`   | `#35B997` | Accent, positive highlights, chart series 2                      |
| `--success`    | `#16A779` | Success text/icons, positive delta, completed                    |
| `--warning`    | `#F59E0B` | Near-limit budgets, warnings, needs-review drafts                |
| `--danger`     | `#F16B78` | Errors, destructive actions, over-budget, negative balances      |
| `--info`       | `#4F7DF3` | Informational badges and notices                                 |
| `--bg`         | `#F5F6FC` | App canvas                                                       |
| `--card`       | `#FFFFFF` | Cards, dialogs, popovers                                         |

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

### 2.3 Assistant & status tokens

No new palette: assistant and capture states reuse the semantic tokens in §2.1–2.2. Every state is shown with icon + Vietnamese text label, never tint alone.

| State / meaning            | Visual treatment                                                                 | Text + icon                                     | Where used                                                     |
| -------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------- | -------------------------------------------------------------- |
| Draft pending confirmation | `--info-bg` background, `--info-text` text                                        | `file-pen-line` + “Chờ xác nhận”                | History chip, draft review header count                        |
| Saving / analyzing         | `--surface-subtle` background, `--text-secondary` text, inline spinner          | `loader-circle` + “Đang phân tích…” / “Đang lưu…” | Composer button, draft panel skeleton                          |
| High confidence            | `--success-bg`, `--success-text`                                                 | `check` + “Chắc chắn”                           | `ConfidenceBadge` on fully recognized drafts                   |
| Needs review               | `--warning-bg`, `--warning-text`, 1px `--warning` border at 35% on card left edge | `alert-triangle` + “Cần kiểm tra”               | `ConfidenceBadge`; default when a field is uncertain or missing |
| Unrecognized / invalid     | `--danger-bg`, `--danger-text`                                                   | `circle-alert` + “Chưa rõ” / inline field error | Draft item that cannot be saved until fixed or removed         |
| Draft saved                | `--success-bg`, `--success-text`                                                 | `check` + “Đã lưu”                              | History chip, success toast                                     |
| Draft discarded            | `--surface-subtle`, `--text-secondary`                                           | `x` + “Đã hủy”                                  | History chip (read-only, muted)                                |
| Draft expired              | `--surface-subtle`, `--text-tertiary`                                            | `clock` + “Hết hạn”                             | History chip (read-only, cannot reopen)                        |
| Recording                  | `--blue-500` 2px ring + soft pulse around mic control; transcript in `--text-primary` | `mic` + “Đang nghe…”                       | `VoiceCaptureButton`, transcript live region                   |

The assistant accent (sparkles icon tile, brand mark) uses the existing blue → purple → mint gradient. No state relies on color only.

### 2.4 Chart palette

Ordered series/category colors (always paired with labels or legends; never color-only meaning):

`#4F7DF3` · `#35B997` · `#A78BFA` · `#F59E0B` · `#F16B78` · `#172541` · `#6FA8FF` · `#2DD4BF` · `#F9A8D4` · `#94A3B8` · `#FBBF24`

- **D16 reference accent tokens (updated 2026-12-18):** income `#4F7DF3`; expenses `#F6A54B`; savings `#16A779`; negative net cash flow `#F16B78`; category donut — Ăn uống `#F59E0B`, Đi chơi `#4F7DF3`, Mua sắm `#A78BFA`, Di chuyển `#35B997`, Khác `#C3C8D8`; teal text links `#0E9384`. KPI cards use pastel gradients (income blue, expenses coral-pink, savings mint, budget lavender). The Dashboard hero uses a soft sky wash with the single-person sunrise illustration (`PersonalSunriseIllustration`) on the right; the Quick Capture card sits above the KPI band.
- Grid lines `#E9ECF5`; axis labels `#8A94AE` at 12px; tooltips white card with border and soft shadow.
- Donut: top 6 categories by net amount + “Khác” (remaining sum) in `#94A3B8`; center shows total positive net spend.
- Semantic gauge rules: budget utilization <80% blue `#4F7DF3`; 80–100% warning `#F59E0B`; >100% danger `#F16B78`. Goal progress: blue → mint subtle gradient or solid `#35B997` when achieved; paused `#94A3B8`.

**Rules:** no heavy background gradients; no more than one accent gradient in a view (brand mark, goal bar, assistant sparkle tile or hero wash). Text never sits on a gradient without contrast checking.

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
- Transcript snippets in history truncate at 2 lines. Vietnamese diacritics must render without clipping (line-height ≥ 1.4 for body).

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

- **No** bouncy springs, infinite decorative animations, parallax or heavy blur. `prefers-reduced-motion: reduce` removes non-essential transitions and replaces the recording pulse with a static ring + text.
- Card hover elevation applies only to clickable cards (account, goal, event, shopping). Static panels never animate on hover.

---

## 5. Layout Shell

```text
┌──────────────────────┬──────────────────────────────────────────────────────────┐
│ Sidebar 264px        │ Topbar 72px (sticky, white/85% blur, bottom border)       │
│ navy gradient        ├──────────────────────────────────────────────────────────┤
│ ┌──────────────────┐ │ Page header: H1 + subtitle          [Period] [+ CTA]     │
│ │ ◉ FinMate        │ │                                                          │
│ │   Tài chính cá nhân│ Hero banner: Xin chào <tên> 👋 + date pill + illustration │
│ └──────────────────┘ │ ┌──────────────────────────────────────────────────────┐ │
│  Dashboard           │ │ Quick Capture card: “Ghi chi tiêu nhanh”               │ │
│  ✦ Trợ lý AI         │ └──────────────────────────────────────────────────────┘ │
│ TÀI CHÍNH            │ ┌────────────┐ ┌────────────┐ ┌────────────┐ ┌─────────┐ │
│  Giao dịch           │ │ KPI card   │ │ KPI card   │ │ KPI card   │ │ KPI     │ │
│  Ngân sách           │ └────────────┘ └────────────┘ └────────────┘ └─────────┘ │
│  Tài khoản           │ ┌──────────────────────────────┐ ┌─────────────────────┐ │
│  Báo cáo             │ │ Primary chart / table (8col) │ │ Side insight (4col) │ │
│ KẾ HOẠCH             │ └──────────────────────────────┘ └─────────────────────┘ │
│  Lịch & Sự kiện      │ ┌──────────────────────────────────────────────────────┐ │
│  Mua sắm             │ │ Full-width section                                   │ │
│  Du lịch · Sắp ra mắt│ └──────────────────────────────────────────────────────┘ │
│   MỤC TIÊU (subgroup)│                                                          │
│   Mục tiêu năm       │                                                          │
│   Tiết kiệm          │                                                          │
│ KHÁC                 │                                                          │
│  Công nợ & Quỹ (off) │                                                          │
│  Khoản khác (off)    │                                                          │
│ ──────────────────── │                                                          │
│  Cài đặt             │                                                          │
│  [Avatar] Tên ...    │                                                          │
└──────────────────────┴──────────────────────────────────────────────────────────┘
```

### 5.1 Sidebar

- Width 264px at ≥1280px; 76px icon rail at 768–1279px (labels in tooltips, brand mark only, `aria-label` per item); below 768px a left Sheet drawer (280px) opened from the topbar menu button.
- Brand at top: **FinMate** mark — a compact rounded coin/wallet shape with a small leaf notch (personal-finance symbol; no intertwined rings or heart motifs), filled with the blue → purple → mint gradient — plus the wordmark “FinMate” in white (Plus Jakarta Sans 600, 18px) and the subtitle “Tài chính cá nhân” in `--sidebar-muted` (12px). In the 76px rail only the mark shows.
- Navigation order and exact labels (routes): **Dashboard** (`/dashboard`); **Trợ lý AI** (`/assistant`) as a top-level destination immediately below Dashboard with the `Sparkles` icon and a subtle accent (mint→blue gradient left tick at rest) so it reads as the product’s key differentiator; group **TÀI CHÍNH** — Giao dịch (`/transactions`), Ngân sách (`/budgets`), Tài khoản (`/accounts`), Báo cáo (`/reports`); group **KẾ HOẠCH** — Lịch & Sự kiện (`/calendar`), Mua sắm (`/shopping`), Du lịch (disabled, pill “Sắp ra mắt”), nested subgroup label **MỤC TIÊU** — Mục tiêu năm (`/goals`), Tiết kiệm (`/savings`); group **KHÁC** — Công nợ & Quỹ (disabled, pill “Sắp ra mắt”), Khoản khác (disabled, pill “Sắp ra mắt”); bottom item **Cài đặt** (`/settings`).
- Group labels: 11px uppercase, `--sidebar-muted`, letter spacing 0.08em, 20px top margin. Subgroup label “MỤC TIÊU” uses the same style at 10px with 12px left indent. Items 40px tall, radius 10px, 12px horizontal padding, 18px Lucide icon, 14px label. Hover `--sidebar-hover`; active `--sidebar-active` + white text + 2px inner left accent in blue→mint gradient. Disabled items use `--text-disabled`-equivalent sidebar muted text, `aria-disabled="true"`, no navigation, and a “Sắp ra mắt” pill; tooltip explains availability.
- Footer art card above the bottom divider: compact rounded panel over a soft navy/sky wash showing the two-line copy “Tài chính vững vàng, / sống chủ động” in `--sidebar-text` (no heart or paired motifs). Then divider, **Cài đặt** item, and a single user mini-card (circular initial avatar, display name, caption “Tài khoản cá nhân”) opening the account menu.
- Badges on nav items only for actionable counts: Trợ lý AI can show a small count pill for pending drafts (“Chờ xác nhận”); Mua sắm can show overdue count as a subtle pill.

### 5.2 Topbar

- Left: mobile menu button (hidden ≥768px) and page context breadcrumb (e.g., “Tài chính / Giao dịch”, “Kế hoạch / Lịch & Sự kiện”; hidden on Dashboard and on mobile except the menu button).
- Right: **Global search** trigger (desktop ≥1024px: compact field/button “Tìm kiếm…” with `Search` icon and `Ctrl K` hint; opens the search dialog; icon-only on smaller screens), **Assistant quick action** (`Sparkles` icon button, `aria-label="Mở Trợ lý AI"`; goes to `/assistant` with the composer focused, or on Dashboard scrolls to and focuses the Quick Capture card), **Quick add** split button (primary blue “+ Thêm nhanh” with menu: Chi tiêu, Thu nhập, Chuyển khoản, Nạp tiết kiệm, Sự kiện, Mục mua sắm, Ngân sách), notification bell (unchanged: unread count badge, opens popover with “Xem tất cả” and per-item mark-read), and the single account avatar.
- **Account avatar & menu:** single circular avatar showing the user’s initial on a blue→purple tint. Menu header shows display name (plus email in small muted text) and caption “Tài khoản cá nhân · Bản xem trước”; divider; actions **Hồ sơ cá nhân** (→ `/settings?tab=profile`), **Cài đặt** (→ `/settings`), **Đăng xuất** (ConfirmDialog, signs out the session). No avatar switcher, no other profiles.
- Sticky top with backdrop blur; z-index below dialogs.

### 5.3 Page header pattern

- Left: H1 title + one-line subtitle (context or period summary). Optional back button for detail screens.
- Right: page-level controls in this order: **PeriodPicker** (when the screen is period-based), secondary action if needed, primary action button. Cards/sections never carry page-level controls.
- Wraps to two rows below 1024px; on mobile controls become a horizontal scroll row of compact chips or a Filters sheet.

### 5.4 Global controls

- **Global search:** dialog/overlay (max-width 720px) with search input, debounced 200ms, grouped results (Giao dịch, Tài khoản, Danh mục, Ngân sách, Mục tiêu năm, Tiết kiệm, Sự kiện, Mua sắm); recent/suggested shortcuts when the query is empty; arrow keys + Enter navigate, Esc closes. Opened by click or `Ctrl/⌘ K` (ignored while focus is inside a text field); mobile uses a full-screen search sheet. Pending draft/transcript text is never included in search results.
- **PeriodPicker:** prev/next chevrons around a button showing the Vietnamese period, e.g., “Tháng 12, 2026” (opens popover with month grid + year stepper); year-only variant shows “Năm 2026” for annual views. Arrow keys navigate; “Hôm nay” shortcut (or “Năm nay”); future months allowed. All dates computed in `Asia/Ho_Chi_Minh`.
- **Quick add:** opens the relevant create dialog prefilled with today’s date. Disabled/hidden actions explain required setup (e.g., “Thêm tài khoản trước”).
- **Assistant quick action:** Sparkles button described in §5.2; always available from every AppShell screen.
- **Notifications:** bell unchanged — popover listing alerts (ngân sách gần giới hạn / vượt giới hạn, sự kiện sắp tới, mục mua sắm quá hạn, mục tiêu đạt được) with unread styling, mark-read, and “Xem tất cả” link to relevant module.
- **Account menu:** single-user avatar menu as in §5.2.

---

## 6. Component Library

Built from shadcn/ui primitives with FinMate tokens. Only the variants below are used.

| Component                    | Anatomy / variants                                                                                                                                                                                                           | Notes                                                                                                                                                           |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Button**                   | Primary (blue fill, white), Secondary (white, border), Ghost, Destructive (soft danger fill, danger text; solid danger only in final confirm), Link. Sizes: sm 32px, md 40px, lg 44px; icon-only 40px.                       | Min touch target 44px on mobile; loading spinner replaces leading icon and disables; focus ring 3px. Vietnamese labels with verb (“Lưu”, “Xác nhận lưu N giao dịch”). |
| **Card / StatCard**          | White, radius 16px, shadow-card, padding per breakpoint. StatCard: overline label + optional icon tile (40px, tinted bg), KPI value, subline/detail, optional delta chip, optional mini progress. Dashboard KPI variant uses pastel gradient backgrounds (income blue, expenses coral-pink, savings mint, budget lavender). | Clickable cards get hover shadow + chevron affordance; not every card is clickable. Never more than 4 KPIs in one band.                                          |
| **Badge**                    | Soft semantic (success/warning/danger/info/neutral), CategoryChip, PriorityBadge, StatusBadge, ConfidenceBadge (§6.4), CountBadge. Pill radius. Optional 6px leading dot/icon.                                             | Never use raw saturated fill for large areas. Status/confidence always includes text, never color alone.                                                        |
| **Inputs**                   | Label above (14px medium), optional required marker, control 40px (44 mobile), helper text below, error text danger + icon; leading icon optional; suffix (₫, %) optional.                                                   | `MoneyInput`: right-aligned tabular digits, thousands separators as you type, “₫” suffix, accepts whole VND for actual amounts, 2 decimals for planning fields. Validation on blur + submit. |
| **Select / Combobox**        | Trigger like input with chevron; popover list, searchable when >7 items (categories, accounts, goals, events).                                                                                                               | Category options show icon + color dot; account options grouped by type (Tiền mặt, Ngân hàng, Ví điện tử, Tiết kiệm); archived accounts excluded.               |
| **DatePicker / MonthPicker** | Input with calendar icon; popover calendar (Monday first, keyboard arrows, “Hôm nay”). MonthPicker = month grid + year stepper.                                                                                              | Dates displayed `dd MMM yyyy` (e.g., “18 Dec 2026”) in tables and `MMM yyyy` for periods; Vietnamese long date in hero pill.                                     |
| **Tabs**                     | Pill tabs for segmented content (Event details sections, Reports “Tháng / Năm”); underline tabs for Settings inner navigation.                                                                                               | Active tab white card or blue underline; arrow-key navigation; URL-synced where it filters content.                                                              |
| **DataTable**                | Header 12px uppercase overline on `--surface-subtle`, rows 56px, hover, sortable headers with arrow, right-aligned numeric columns, sticky header for long tables, row actions in trailing menu. Footer: count + pagination. | On mobile, record tables (Giao dịch, Mua sắm, Nạp tiết kiệm) become stacked cards; wide report tables scroll horizontally with sticky first column.              |
| **Dialog / Sheet**           | Desktop modal max-width 560px (forms) / 720px (search picker, budget editor), radius 20px, shadow-popover, header (title + close), scrollable body, sticky footer with “Hủy” + primary. Mobile: bottom sheet/full-height drawer. | Esc closes if not submitting; focus trapped; focus returns to trigger.                                                                                         |
| **ConfirmDialog**            | Danger icon tile, title, consequence text (e.g., “Xóa giao dịch này cũng xóa 2 khoản hoàn tiền liên quan và cập nhật số dư tài khoản.”), “Hủy” + confirm button labeled with verb (“Xóa giao dịch”).                        | Required for delete, revert purchase, archive account, sign out all devices, cancel goal, discard draft batch (“Hủy bản nháp”), delete capture history.         |
| **ProgressBar**              | Track `#EDF0F8` 8px (12px for goals), rounded full, colored fill, over-100% shows full bar in danger + “>100%” text badge.                                                                                                   | Always paired with numeric label; not color-only.                                                                                                               |
| **MoneyText**                | Formats API decimal string with `Intl.NumberFormat('vi-VN')` and VND suffix; props: `tone` (default/success/danger/muted), `sign` (none/always/auto), `size`, `exact` tooltip.                                              | Negative values use `−` consistently; never wrap mid-number (`whitespace-nowrap`).                                                                              |
| **EmptyState / ErrorState**  | Centered within card/section: 48px tinted icon circle, H3 title, 1–2 line description, primary CTA (+ secondary link). ErrorState includes “Thử lại”.                                                                       | Empty states explain the concept (e.g., “Nạp tiết kiệm là chuyển tiền vào tài khoản tiết kiệm — đó không phải chi tiêu.”).                                       |
| **Skeleton**                 | Soft pulse on `#EEF1F8` matching final geometry; no spinner-only full-page loads.                                                                                                                                            | Reduced-motion → static.                                                                                                                                        |
| **Toast**                    | Sonner; success top-right desktop, bottom-center mobile, auto 3s; error persistent with close; optional action link (“Xem giao dịch”).                                                                                       | Validation errors stay inline, not toast-only. Examples: “Đã lưu N giao dịch”, “Đã lưu vào Quỹ khẩn cấp”.                                                        |
| **AlertBanner**              | Info (blue tint), Warning (amber tint), Danger (red tint), Success (green tint); icon + title + body + optional action.                                                                                                      | Forecast notice, unsupported voice fallback, draft save errors use this pattern.                                                                                 |
| **Popover / DropdownMenu**   | White card, radius 12px, shadow-popover, 8px padding, items 36px with icon; destructive item danger text.                                                                                                                    | Used for row actions, notifications, Quick add, assistant quick action, account menu.                                                                            |
| **CategoryIcon**             | 32px rounded-lg tile with category color at 12–14% opacity and Lucide icon in full color.                                                                                                                                    | Fallback icon `circle-dot`; colors from category record.                                                                                                        |
| **AttachmentUploader**       | Drag-and-drop zone + browse button, accepted types/size hint, file rows with icon, name, size, progress, remove/download.                                                                                                    | Max 5 files, 5 MB each; errors inline (JPEG, PNG, WebP, PDF).                                                                                                    |
| **QuickCaptureCard**         | Title “Ghi chi tiêu nhanh”, prompt “Hôm nay bạn đã chi gì?”, auto-grow textarea, VoiceCaptureButton, example chips, primary “Phân tích”, inline loading/error/empty-recognition slots, and inline DraftReviewList expansion. | Shared by Dashboard (§9.1) and assistant flow; full behavior and copy deck in §6.4 and §9.14.                                                                   |
| **VoiceCaptureButton**       | Mic toggle button: idle `mic` + “Nhập bằng giọng nói”; recording `square`/stop + “Dừng ghi âm” with pulsing blue ring; disabled state when unsupported; optional inline error text.                                          | `aria-pressed` reflects recording; supports click, Enter and Space; stopping on second activation is mandatory; text alternative always present.                 |
| **DraftReviewList / DraftItemCard** | List wrapper with heading “Bản nháp của bạn (N)”, needs-review hint banner, card per draft (type chip Thu/Chi, amount, date, description, category, account, ConfidenceBadge, remove button, inline errors, warning left border when needs review), footer “Hủy” + “Xác nhận lưu N giao dịch”. | No ledger write before confirm; fields editable inline; max 20 items; confirm disabled until all items valid; validation in §9.14.                              |
| **ConfidenceBadge**          | Pill badge: icon + label — `check` “Chắc chắn” (success), `alert-triangle` “Cần kiểm tra” (warning), `circle-alert` “Chưa rõ” (danger/neutral). Optional tooltip with reason (“Không chắc số tiền”).                        | Never color-only; present on each draft item whose confidence is not high; transitions with the draft item state.                                              |
| **CaptureHistoryItem**       | Row/card in “Lịch sử gần đây”: source icon (text/mic), transcript snippet (2 lines max), summary (“2 giao dịch · 127.000 ₫”), relative time, status chip (Chờ xác nhận / Đã lưu / Đã hủy / Hết hạn), trailing menu or link.   | Pending opens draft editor; saved links “Xem giao dịch”; discarded/expired read-only muted; delete-from-history uses ConfirmDialog.                              |
| **AssistantPrivacyNote**     | Info panel (info tint card) with `ShieldCheck` icon tile, title “Quyền riêng tư & dữ liệu”, privacy copy, provider-agnostic note, trust note.                                                                                  | Used on `/assistant` rail and in Settings → Dữ liệu & quyền riêng tư; exact copy in §9.14.                                                                      |

### 6.1 Feedback, loading, empty, error, success rules

- **Loading:** skeletons for initial loads; subtle inline spinner + disabled buttons for mutations; charts show skeleton block of same height. Never blank the whole screen during a refetch.
- **Empty:** distinguish “nothing exists yet” (educational CTA) from “no results for filters” (clear filters). Tables/cards keep header visible.
- **Error:** section-level ErrorState with retry for query failures; mutation errors show inline in dialogs or banner/toast with specific API message and code; 401 handled globally; validation and conflict messages are specific, never generic crashes.
- **Success:** toast with specific verb + object (“Đã lưu N giao dịch”, “Chuyển khoản hoàn tất”, “Đã lưu vào Quỹ khẩn cấp”) and optional action link (“Xem giao dịch”); dialog closes and affected queries refresh. No confetti.
- **Confirmation:** destructive and far-reaching actions require ConfirmDialog: deletes, revert purchase, archive account, sign out all devices, deleting a budget, cancelling a goal, discarding assistant drafts (“Hủy bản nháp”), deleting capture history. The assistant’s save action is itself the explicit confirmation step; no additional dialog is required after “Xác nhận lưu N giao dịch”.
- **Double-submit:** all mutation buttons enter pending state; financial creates do not use optimistic UI. Server-side guards remain authoritative.
- **Assistant writes:** parsed drafts are local state until confirmed. On confirm, the batch is submitted once, the list refreshes, drafts clear, and history updates to “Đã lưu”. If saving fails, drafts remain intact with an inline error and retry.

### 6.2 Forms

- Layout: one column in dialogs; two columns only for short paired fields (amount + date, start + end) at ≥640px. Max dialog body height 70vh with scroll; footer sticky.
- Labels always visible (no placeholder-only labels). Helper text explains non-obvious rules (e.g., “Nạp tiết kiệm là chuyển khoản, không phải chi tiêu.”).
- Validation on blur + submit via common Zod schemas; server `422` issues mapped to fields; first invalid field receives focus and an error summary is announced. All validation messages are in Vietnamese.
- Category selects are filtered by kind (Thu nhập / Chi tiêu) and show icon + color dot. Account pickers group by type (Tiền mặt, Ngân hàng, Ví điện tử, Tiết kiệm); archived accounts excluded; if only one active account exists, it is preselected.
- On edit, transaction type and funding account are disabled with helper “Tạo lại để đổi tài khoản hoặc loại giao dịch”; category is disabled when refunds exist.
- Assistant draft cards validate inline per field (amount required >0, date required, category required, account required); needs-review fields start with warning emphasis and clear their warning once the user edits the field to a valid value.

### 6.3 Charts and visual data rules

- Every chart has a title, legend when >1 series, and a table/screen-reader alternative (toggle “Xem dạng bảng” on dashboard/report charts).
- Don’t rely on red/green alone: negative values also show `−` sign, icon `trending-down`/`alert-triangle`, and text label.
- Tooltips show exact formatted amounts (via MoneyText) and period/category; hover/focus shows the same data.
- Charts animate only on initial mount ≤400ms and respect reduced motion.

### 6.4 Assistant & quick-capture components

- **One shared flow, two entry points.** `QuickCaptureCard` on Dashboard (§9.1) and the composer + draft panel on `/assistant` (§9.14) use the same components (`QuickCaptureCard`, `VoiceCaptureButton`, `DraftReviewList`, `DraftItemCard`, `ConfidenceBadge`, `CaptureHistoryItem`, `AssistantPrivacyNote`) and the same state machine.
- **Preview parser (local demo, no backend).** In preview the parser runs locally in the browser with no server call: it recognizes Vietnamese money expressions (“45k” → 45.000 ₫, “30 nghìn” → 30.000 ₫, “1,2 triệu” → 1.200.000 ₫), income cues (“nhận lương”, “được thưởng”, “bán …”) mapped to type Thu and everything else defaulting to Chi, relative dates (“sáng nay”, “hôm qua”, “chiều nay”) mapped to calendar dates in `Asia/Ho_Chi_Minh`, simple category guesses from sample categories (Ăn uống, Đi chơi, Mua sắm, Di chuyển, …) and the default active account. Any missing or ambiguous field sets `needs_review` and shows “Cần kiểm tra”; unresolvable items are still offered for editing with “Chưa rõ” and are never dropped silently. The parser is swappable behind the same UI without changing copy or layout.
- **Draft model (client state until confirmed):** `type` (“Thu” / “Chi”), `amount` (integer VND), `date` (ISO date), `description` (editable text), `categoryId`, `accountId`, `confidence` + `needs_review` flags, per-field uncertainty hints. Drafts are never ledger entries before confirmation.
- **History:** recent captures with exact status labels `Chờ xác nhận`, `Đã lưu`, `Đã hủy`, `Hết hạn`. In preview history lives in browser storage only; production loads it from the server. Save/discard/expire transitions update both the main panel and the history card.
- **Trust rule:** there is no UI path through which AI output writes directly to the ledger; the only write is the user pressing “Xác nhận lưu N giao dịch”. The assistant quick action and quick capture never auto-save.
- **Voice input:** browser-native speech recognition where supported (Web Speech API), with interim results written into the textarea and announced via `aria-live="polite"`; permission errors and unsupported browsers are handled inline with a text-only fallback.
- **Copy deck (exact Vietnamese strings):**

| Slot | String |
| ---- | ------ |
| Quick Capture title | `Ghi chi tiêu nhanh` |
| Quick Capture prompt | `Hôm nay bạn đã chi gì?` |
| Textarea placeholder | `Ví dụ: sáng nay ăn phở 45k, cà phê 30 nghìn, chiều grab 52k` |
| Mic button (idle / recording) | `Nhập bằng giọng nói` / `Dừng ghi âm` |
| Voice unsupported helper | `Trình duyệt chưa hỗ trợ nhập giọng nói — bạn có thể gõ nội dung` |
| Primary analyze button | `Phân tích` |
| Analyzing state | `Đang phân tích…` |
| Draft heading | `Bản nháp của bạn (N)` |
| Draft footer buttons | `Hủy` / `Xác nhận lưu N giao dịch` |
| Saving state | `Đang lưu…` |
| Save success toast | `Đã lưu N giao dịch` (action link `Xem giao dịch`) |
| Empty recognition hint | `Không nhận diện được giao dịch nào. Hãy thử mô tả rõ hơn, ví dụ “ăn phở 45k”.` |
| Analyze error | `Không thể phân tích nội dung. Vui lòng thử lại.` + button `Thử lại` |
| Confidence labels | `Chắc chắn` / `Cần kiểm tra` / `Chưa rõ` |
| History status chips | `Chờ xác nhận` / `Đã lưu` / `Đã hủy` / `Hết hạn` |
| Discard dialog title / body / confirm | `Hủy bản nháp?` / `N bản nháp sẽ không được lưu vào sổ giao dịch và được đánh dấu Đã hủy trong lịch sử.` / `Hủy bản nháp` (cancel: `Tiếp tục chỉnh sửa`) |
| Privacy copy | `Giọng nói được xử lý ngay trên trình duyệt; văn bản được gửi tới máy chủ để phân tích. FinMate không tự ý ghi vào sổ giao dịch khi chưa có xác nhận của bạn.` |

---

## 7. Accessibility Standards

- WCAG 2.1 AA: body text contrast ≥ 4.5:1 (all text tokens chosen accordingly), large text ≥ 3:1; semantic badges use dark text on light tint.
- Landmarks: `nav` for sidebar, `header` topbar, `main` content; skip-to-content link first in tab order.
- Keyboard: all controls reachable; focus ring 3px blue visible on dark and light backgrounds; dialogs trap focus and close on Esc; menus use arrow keys; calendar grid arrow navigation from FullCalendar; example chips, draft cards, selects, and toggles all keyboard operable.
- Icons decorative `aria-hidden` unless carrying meaning (icon-only buttons get `aria-label` in Vietnamese).
- Status and confidence are never conveyed by color alone: icon + text label + tint (e.g., `alert-triangle` + “Cần kiểm tra”).
- Live regions announce toast messages, form error summaries, transcript updates, and capture status changes. Tables use proper `<th scope="col">` and captions.
- Minimum pointer target 40px desktop / 44px touch; inputs `font-size ≥ 16px` on mobile to prevent iOS zoom (visually 14–15px desktop). Textarea auto-grows without layout jump.
- `prefers-reduced-motion` respected. Charts have accessible table alternative.
- **Voice & assistant accessibility:**
  - **Text alternative always available.** Every voice action has an equivalent typed-text path; the microphone is an enhancement, never required. Unsupported browsers show “Trình duyệt chưa hỗ trợ nhập giọng nói — bạn có thể gõ nội dung” and keep the textarea fully usable.
  - **Recording state is exposed.** `VoiceCaptureButton` uses `aria-pressed="true"` while recording and switches its accessible name between “Nhập bằng giọng nói” and “Dừng ghi âm”; activating it again stops recording. The pulsing ring is replaced by a static blue ring under reduced motion, with visible text “Đang nghe…”.
  - **Transcript & status feedback.** Interim and final transcripts appear in the textarea and are mirrored to an `aria-live="polite"` region; phase changes (“Đang phân tích…”, “Đã nhận diện N giao dịch”, “Đã lưu N giao dịch”) are announced without interrupting.
  - **Microphone permission errors.** Permission denied, missing device, or insecure context errors are announced via `role="alert"` and shown inline with recovery guidance (“Hãy kiểm tra quyền micro của trình duyệt hoặc gõ nội dung.”); text already entered or transcribed is never lost, and a text-only path remains.
  - **Focus management.** When analysis completes, focus moves to the draft review heading (“Bản nháp của bạn (N)”); if validation fails, focus moves to the first invalid field; after save, focus moves to the success status or back to the composer; dialogs return focus to the triggering control.
  - **Keyboard-only = voice.** A keyboard-only user can type, review, edit every draft field, remove items, discard, and confirm the full flow without using a microphone.

---

## 8. Screen Flows and Navigation Map

```text
Login / Register → Onboarding (confirm profile + optional first account) → Dashboard
Dashboard ─→ Quick Capture card / Trợ lý AI → draft review → “Xác nhận lưu N giao dịch” → Giao dịch
          ─→ Giao dịch → Chi tiết giao dịch → Sự kiện / Mua sắm / Giao dịch định kỳ
          ─→ Tài khoản → Chi tiết tài khoản → Chuyển khoản
          ─→ Ngân sách → Sửa ngân sách tháng
          ─→ Lịch & Sự kiện → Chi tiết sự kiện (Costs / Schedule / Checklist / Shopping / Notes & Files)
          ─→ Mục tiêu năm / Tiết kiệm → Nạp tiền / Rút tiền
          ─→ Mua sắm → Đánh dấu đã mua → Chi tiết giao dịch
          ─→ Báo cáo → Xuất XLSX / PDF
          ─→ Dự báo tài chính (không ghi dữ liệu)
          ─→ Trợ lý FinMate → composer / drafts / “Lịch sử gần đây”
          ─→ Cài đặt (Hồ sơ cá nhân, Danh mục, Giao dịch định kỳ, Dữ liệu & quyền riêng tư)
```

- **Desktop routes:** `/login`, `/register`, `/onboarding`, `/dashboard`, `/financial`, `/transactions`, `/transactions/:id`, `/accounts`, `/accounts/:id`, `/budgets`, `/assistant`, `/calendar`, `/events/:id`, `/goals`, `/savings`, `/savings/:id`, `/shopping`, `/reports`, `/forecast`, `/settings`.
- **Mobile navigation:** hamburger topbar → Sheet with the same sidebar groups, items and disabled entries (including Trợ lý AI); bottom safe area respected; primary page action stays visible in the page header or as a sticky bottom button on detail/create screens and during assistant draft review. The assistant quick action in the topbar is always one tap away.
- **Deep links:** every filter/state that changes what is shown (period, tabs, filters, page query, `?tab=` in Settings) lives in the URL so views can be refreshed and bookmarked. Pending draft content is not encoded in URLs.

---

## 9. Screen Specifications

All screens use the AppShell (§5) unless marked as an auth/onboarding screen. Every screen supports loading skeletons, section error with retry, and read-only/disabled states where relevant (archived accounts, expired captures, discarded drafts). “Empty” below describes the no-data state; “No results” describes filtered emptiness and includes a “Xóa bộ lọc” action. All page titles, labels and messages are Vietnamese; amounts are VND formatted via `MoneyText` (`vi-VN`); dates are computed in `Asia/Ho_Chi_Minh`.

### 9.1 Dashboard — `/dashboard`

- **Purpose:** Monthly personal finance pulse, the home of Quick Capture, and entry point to urgent items and the assistant.
- **Layout & data:**
  - **Hero banner** (above the page content, inside the standard page padding): soft sky wash card with rounded 20px corners. Left: greeting `Xin chào <tên> 👋` (H1, Plus Jakarta Sans 700, edit none) and tagline `“Quản lý chi tiêu thông minh, sống chủ động mỗi ngày!”` (body medium, `--text-secondary`), plus a long Vietnamese date pill, e.g., `Thứ Sáu, 18 tháng 12, 2026` generated with `Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' })`. Right side of hero: `PersonalSunriseIllustration` — a single-person sunrise mountain scene, calm and calm-colored (no paired figures), decorative `aria-hidden="true"`, hidden or reduced to a soft wash below 768px. Page actions (PeriodPicker, primary “Thêm giao dịch”) sit in the page header row above the hero.
  - **Quick Capture card** at the very top of the content, above the KPI cards (or visually integrated into the bottom of the hero area). Card title “Ghi chi tiêu nhanh” and prompt “Hôm nay bạn đã chi gì?”; auto-grow textarea with placeholder “Ví dụ: sáng nay ăn phở 45k, cà phê 30 nghìn, chiều grab 52k”; toolbar with microphone button “Nhập bằng giọng nói” (recording state shows pulsing blue ring, stops on second activation, transcript streamed into the textarea and mirrored to an `aria-live="polite"` region; when the browser is unsupported show helper text “Trình duyệt chưa hỗ trợ nhập giọng nói — bạn có thể gõ nội dung” and keep text input available); example chips (e.g., “Sáng nay ăn phở 45k”, “Cà phê 30 nghìn”, “Chiều grab 52k”, “Nhận lương 15 triệu”); primary button “Phân tích” (disabled while empty). Loading state shows spinner + “Đang phân tích…”. Error state shows inline AlertBanner “Không thể phân tích nội dung. Vui lòng thử lại.” with “Thử lại”. If nothing is recognized, show an inline hint “Không nhận diện được giao dịch nào. Hãy thử mô tả rõ hơn, ví dụ “ăn phở 45k”.” and keep the text editable. Link “Mở Trợ lý AI” → `/assistant` for full history.
  - **Draft review panel** (appears inline inside/below the Quick Capture card after parsing): list of draft cards, each showing type chip Thu/Chi, amount (MoneyInput, editable), date (DatePicker), editable description, category select, account select, confidence/needs-review badge (“Chắc chắn” / “Cần kiểm tra” / “Chưa rõ”) with warning icon, and a remove button (Trash2, aria-label “Xóa mục này”). Footer actions: “Hủy” (opens discard confirmation when drafts exist) and primary “Xác nhận lưu N giao dịch” (disabled if any item is invalid or no active account exists; helper explains why). On success: toast “Đã lưu N giao dịch” with action “Xem giao dịch”, drafts clear, KPI/cards refresh. Preview uses the local demo parser (no backend); the trust rule in §6.4 applies.
  - **KPI band (4 `StatCard`s, pastel gradients):** **Thu nhập** (blue pastel, icon tile `arrow-down-left`), **Chi tiêu ròng** (coral-pink pastel; subline “Tổng X · Hoàn tiền −Y”), **Dòng tiền ròng** (mint pastel when positive / danger tint when negative; caption “= Tiết kiệm thực tế”), **Chi tiêu an toàn** (lavender pastel) for the current month with subline “Ngân sách còn lại X · Tiền khả dụng Y” and info tooltip (formula per F14); for other months the fourth card becomes **Ngân sách còn lại**.
  - **Row 2:** **Thu nhập vs Chi tiêu** card (8 cols) — grouped bar chart Jan–Dec (Tháng 1–12) of the selected year, legend, year subtitle, click a bar to open that month, “Xem báo cáo” link; **Tiến độ tiết kiệm năm** card (4 cols) — year, progress bar, actual YTD savings / target, percent, projected year-end and attainment from API (`null` → “Dự báo sẽ có sớm”), subline “Số dư mục tiêu tiết kiệm: X”.
  - **Row 3:** **Chi tiêu theo danh mục** (5 cols) — donut + top 5 legend rows + “Khác”; net-refund categories listed as negative chips; link to Báo cáo; **Tổng quan ngân sách tháng** (7 cols) — the single monthly budget summary (actual/planned total, small progress bar, status badge) followed by up to 4 category lines (CategoryIcon, name, actual/planned, mini bar, status), total remaining; link to Ngân sách. Empty mini-state “Chưa có ngân sách tháng này” with “Tạo ngân sách”.
  - **Row 4:** **Sự kiện sắp tới** (4 cols, date tile + title + countdown + category dot), **Mua sắm sắp tới** (4 cols, checkbox-style icon, name, estimated price, planned date, priority dot), **Cảnh báo tài chính** (4 cols, list with severity icon/tint and link; max 4 + “Xem tất cả” expands).
  - **Row 5:** **Hoạt động gần đây** (12 cols) compact 5-row list (record-type icon, summary, relative time, link to the record).
- **Interactions:** every card links to its module with the current period preserved; alert rows deep-link to the relevant record/filter; empty card bodies show one-line helper + CTA; Quick Capture confirm refreshes Dashboard queries and updates the sidebar pending-draft count if shown.
- **Responsive:** KPI 4-up ≥1280, 2×2 at 640–1279, 2×2 compact on mobile (value 22px); Quick Capture stacks (textarea full width, example chips horizontally scrollable, mic and “Phân tích” full-width 44px buttons); draft cards single column with sticky bottom footer “Hủy / Xác nhận lưu N giao dịch” on mobile; chart cards stack (chart 220px mobile); bottom cards stack 1-col; recent activity becomes compact rows; hero stacks with date pill wrapping and illustration hidden <768px.
- **States:** **Empty** (no accounts/transactions yet): keep the KPI grid with zeros and show a dismissible setup checklist card above the KPI band (“1. Thêm tài khoản · 2. Ghi giao dịch đầu tiên · 3. Tạo ngân sách”); Quick Capture remains visible with helper prompting to add an account first, and draft review disables confirm with a link to `/accounts` if no active account exists. **Loading:** skeleton cards/chart blocks and a Quick Capture skeleton. **Error:** full-page ErrorState only when the single dashboard request fails; partial cards never fail independently; Quick Capture errors stay inline in the card.

### 9.2 Financial Overview — `/financial`

- **Purpose:** A focused monthly lens on cash flow, category movement and account composition — between Dashboard highlights and formal Reports.
- **Layout & data:**
  - Header: “Tổng quan tài chính”, subtitle month; PeriodPicker.
  - KPI strip (4): Thu nhập, Chi tiêu ròng, Dòng tiền ròng / Tiết kiệm thực tế, Tỷ lệ sử dụng ngân sách (or “Chưa có ngân sách” link) — all from Monthly Report API.
  - Row 2: **Xu hướng dòng tiền ròng** (8 cols) — 12-month bar chart from Annual Report API, positive bars blue, negative coral, selected month highlighted, click month switches period; **Tổng quan tài khoản** (4 cols) — Tổng tài sản ròng, Tiền khả dụng, list of non-archived accounts (type icon, name, type label, balance) with “Quản lý tài khoản” link.
  - Row 3: **Chi tiêu theo danh mục** (7 cols) — table: category icon/name, gross, refunds, net, share bar + percent; net-refund rows shown with mint badge. **So sánh tháng trước** (5 cols) — side-by-side category amounts for previous vs selected month loaded from two report calls (no derived deltas computed in the browser; values shown as columns). If previous month has no data, show “Chưa có hoạt động trong tháng trước”.
  - Footer link “Mở báo cáo đầy đủ” → `/reports?tab=monthly&…`.
- **Interactions:** period change refetches; account rows navigate to `/accounts/:id`; chart bar click changes month.
- **Responsive:** KPIs 2×2 on tablet/mobile; chart full width; account snapshot below chart; tables stack into cards showing category, net, share (gross/refunds secondary).
- **States:** empty month shows zero KPIs with “Chưa có hoạt động trong tháng này” banner and “Thêm giao dịch” CTA; loading skeletons; error retry per section (reports/accounts queries); previous-month fetch failure shows a small inline retry inside its card.

### 9.3 Giao dịch — `/transactions`

- **Purpose:** Search, filter, and manage all personal income, expenses and refunds.
- **Layout & data:**
  - Header: “Giao dịch”, subtitle count; primary “Thêm giao dịch”.
  - Filter bar in a white card: search input (description, debounced 300ms), date preset select (Tháng này default, Tháng trước, 3 tháng gần nhất, Năm nay, Tùy chỉnh → two date inputs), Type (Tất cả, Thu nhập, Chi tiêu, Hoàn tiền), Category (searchable), Account (grouped by type), Amount range (min/max inputs in a popover). Active filters appear as removable chips + “Xóa tất cả”. On <1024px filters collapse into a “Bộ lọc (n)” button opening a right Sheet.
  - Desktop table columns: Ngày · Mô tả (primary line + category chip/attachment/link icons below) · Danh mục · Tài khoản · Số tiền (right-aligned; income `+` success, expense `−` navy, refund `+` info with “Hoàn tiền” badge) · Row menu (Xem, Sửa, Xóa). Rows clickable; 56px height; sortable Ngày and Số tiền headers.
  - Mobile: stacked cards — top row date + amount; description; category/account chips; overflow menu.
  - Footer: “Hiển thị 1–20 trên 143” + page size select + pagination.
- **Interactions:** “Thêm giao dịch” opens dialog (type segmented control Thu nhập / Chi tiêu, MoneyInput, category combobox filtered by kind, date defaults today, account select grouped by type, description, notes; overdraft `dryRun` warning banner with “Vẫn lưu”); edit opens same dialog prefilled (type and account disabled with helper “Tạo lại để đổi tài khoản hoặc loại giao dịch”); delete opens ConfirmDialog and surfaces 409 reasons with link (e.g., “Xóa liên kết sự kiện trong Đà Lạt trước”).
- **Responsive:** filter Sheet on mobile; table → cards; dialog becomes full-screen sheet.
- **States:** empty (no transactions ever) → EmptyState with “Thêm giao dịch đầu tiên” and “Thiết lập số dư đầu kỳ trong Tài khoản”; no results → “Không có giao dịch phù hợp với bộ lọc” + “Xóa bộ lọc”; loading skeleton rows; error retry; refund/linked delete conflicts shown inline.

### 9.4 Chi tiết giao dịch — `/transactions/:id`

- **Purpose:** Single source of truth for one ledger entry, its refunds, attachments and links.
- **Layout & data:**
  - Breadcrumb “Giao dịch / Chi tiết”; actions top-right: “Sửa”, “Xóa” (danger ghost), and “Thêm hoàn tiền” (primary) for expenses with remaining refundable > 0.
  - Hero card: CategoryIcon tile (56px), description H1, signed amount (H1/H2, tabular), badges (type, category), key-value grid: Ngày, Tài khoản (link), Tạo lúc, Cập nhật lúc; notes paragraph. If refund: link card to original expense; if original: refund summary block with “Đã hoàn” / “Còn có thể hoàn” and progress line.
  - Refunds section (expense with refunds): list rows date, description, amount (+info tone), menu (Xem, Xóa); explanation “Khoản hoàn tiền làm giảm chi tiêu và không được tính là thu nhập.”
  - Attachments card: grid/list of files with type icon, name, size, download; uploader (max 5, 5 MB hint).
  - Linked records card(s): Event (title, category, link), Shopping item (name, status, link), Recurring rule (description, schedule, link), Original transaction for refunds. Each explains automatic effects (“Hoàn tiền của chi tiêu này cũng làm giảm chi phí thực tế của sự kiện”).
- **Interactions:** “Sửa” opens transaction form (amount/category/date/description/notes; category disabled if refunds exist; helper shows the already-refunded amount from the loaded record). “Thêm hoàn tiền” dialog: amount input with a “Dùng số còn lại X” shortcut, date default today, description prefilled; no live client-side recalculation — the loaded record shows the remaining refundable amount before submission and the refreshed record shows it after success. Delete confirmation adapts to blockers. After delete navigate back to list with toast.
- **Responsive:** single column; action bar sticky bottom on mobile (“Thêm hoàn tiền” primary, overflow for Sửa/Xóa); key-value grid 2 cols mobile.
- **States:** skeleton hero + cards; 404 “Không tìm thấy giao dịch” with back link (deleted/missing); error retry; mutation errors inline in dialogs; attachment upload progress/error inline.

### 9.5 Tài khoản — `/accounts` and `/accounts/:id`

- **Purpose:** Manage personal money sources and view live balances and unified activity.
- **Layout & data (list):**
  - Header: “Tài khoản”; primary “Thêm tài khoản”; secondary “Chuyển khoản”.
  - Summary strip: Tổng tài sản ròng, Tiền khả dụng, Số dư tiết kiệm (3 `StatCard`s).
  - Type filter chips: Tất cả, Tiền mặt, Ngân hàng, Ví điện tử, Tiết kiệm. Cards in 3-col grid: type icon tile, name, balance (large tabular), type label + archived badge; hover reveals actions: Chuyển khoản, More (Sửa, Lưu trữ/Bỏ lưu trữ, Xóa nếu chưa dùng). Archived section collapsible at bottom.
  - Add/Edit Account dialog: name, type select (Tiền mặt, Ngân hàng, Ví điện tử, Tiết kiệm), opening balance (MoneyInput, helper “Số dư ban đầu là vốn chủ sở hữu ban đầu, không phải thu nhập”), color swatches (6 brand/extension colors), icon picker (curated Lucide set), notes. Type disabled when editing.
  - Transfer dialog: from account → arrow → to account (accessible comboboxes grouped by account type), amount, date, description; info helper “Chuyển khoản chỉ di chuyển tiền giữa các tài khoản, không tính là thu nhập hay chi tiêu.” Direct submit — no review step in v1 and no client-computed balance warnings; if the API returns `warnings[]` (for example `ACCOUNT_NEGATIVE`), they are shown after save as a warning banner/toast.
- **Layout & data (detail `/accounts/:id`):**
  - Back link; hero card with icon, name, type, large balance, composition grid (Số dư đầu kỳ, Thu nhập, Hoàn tiền, Chi tiêu, Chuyển vào, Chuyển ra), Sửa / Lưu trữ / Chuyển khoản actions.
  - Unified activity table/cards with columns Ngày, Mô tả (+ category chip for transactions / transfer icon), Loại, Số tiền signed (vào/ra), Số dư sau giao dịch; date range filter; pagination 25; transaction rows link to Transaction Details; transfer rows open Transfer dialog for edit (savings-linked transfers show lock + link to Tiết kiệm).
- **Responsive:** summary 3-col → 1-col/2-col; account cards 3→2→1; detail composition 3-col → 2-col mobile; activity table → cards with running balance right-aligned.
- **States:** empty → EmptyState “Thêm tài khoản đầu tiên” with note about opening balances; loading card skeletons; error retry; no activity in detail → “Chưa có giao dịch” with Thêm giao dịch / Chuyển khoản; archive/delete confirms; 409 delete blocked explains “Hãy lưu trữ tài khoản này” with action.

### 9.6 Ngân sách — `/budgets`

- **Purpose:** Plan monthly personal spending per category and track actuals against plan. One budget per month.
- **Layout & data:**
  - Header: “Ngân sách”; PeriodPicker (month), primary “Tạo ngân sách”.
  - Summary strip: Đã lên kế hoạch, Thực tế (net of refunds), Còn lại, Tỷ lệ sử dụng with a wide progress bar and status badge (“Ổn”, “Gần giới hạn”, “Vượt”); note line “Chi tiêu chưa có trong ngân sách tháng này: X” linking to Báo cáo (or “Tất cả chi tiêu đã được lập ngân sách” when zero).
  - **Monthly budget card** (single card for the selected month): header with month label, total actual / planned, progress bar, status badge, menu (Sửa, Xóa); items list rows: CategoryIcon + name (+ “Vượt X” danger text or “Còn X” secondary), right actual/planned amounts, thin progress bar below; warning/over rows show icon + label. When no budget exists for the month → empty CTA card “Tạo ngân sách tháng này”.
  - Create/Edit dialog (max-width 720): month/year (create only; prefilled from page; edit disabled), notes, quick action “Sao chép từ tháng trước” (populates category rows from API-loaded budget; no money calculation), category line rows (combobox of unused expense categories, MoneyInput planned, remove icon), “+ Thêm danh mục”, footer showing the number of category lines (the planned total is never calculated in the browser; authoritative totals come from the API after save). Inline validation for ≥1 item, unique categories, and >0 amounts.
- **Interactions:** create → toast + card appears; edit saves replacing items atomically; delete ConfirmDialog explaining actual transactions are untouched; clicking over/near items has no special action.
- **Responsive:** summary 2×2 or horizontal scroll; card and items single column; item rows keep name and amounts on one row with bar below; dialog becomes full-screen Sheet; category rows stack vertically.
- **States:** no budget → educational EmptyState (“Ngân sách là kế hoạch. Nó không làm thay đổi số dư.”) + “Tạo ngân sách” CTA; loading skeleton cards; error retry; 409 duplicate budget offers “Mở ngân sách hiện có”.

### 9.7 Lịch & Sự kiện — `/calendar`

- **Purpose:** Visually plan and browse personal events across year/month/week/day.
- **Layout & data:**
  - Header: “Lịch & Sự kiện”, subtitle “Kế hoạch cá nhân của bạn trong một nơi”; primary “Sự kiện mới”.
  - Calendar card (FullCalendar): custom toolbar — prev/today/next, title “Tháng 12, 2026”, view segmented control Năm · Tháng · Tuần · Ngày · Danh sách (Danh sách shown on mobile/default compact), filter button with active count. Filter popover: Category multi-select chips, Status.
  - Event pills: tinted category color background, colored left bar, white/dark readable text, time + title, muted style + strike for Đã hủy, check icon for Hoàn thành. Month cells show up to 3 events + “+N nữa” (click → day view). Holidays/birthdays are user-created events with category color. Today cell has blue ring; weekends subtle tint.
  - Desktop ≥1280: right side column (320px) “Sắp tới” agenda card listing next 5 active events with date tiles, title, countdown, category dot; hidden on smaller screens (Danh sách view serves that role).
  - Legend row under toolbar: horizontally scrollable category chips with dot + name.
- **Interactions:** date click → New Event dialog prefilled date (all-day); event click → `/events/:id`; New Event dialog fields: title, category, all-day switch, start/end date-time, location, reminder select, optional estimated budget; footer “Tạo & thêm chi tiết” → navigates to Event Details after creation; “Lưu” closes. Drag/drop disabled in v1. Filters and visible range sync to URL.
- **Responsive:** toolbar wraps (view switch becomes select on mobile); month grid cells compact with dots + count instead of full pills; week/day columns horizontally scrollable with sticky time axis; year view becomes 1-column scroll of month grids on mobile (3-col on tablet, 4-col desktop); “Sắp tới” column hidden.
- **States:** loading skeleton calendar block + toolbar; error retry; no events in period → grid still visible with helper strip “Chưa có sự kiện trong tháng 12 — chạm vào một ngày để lên kế hoạch”; no filter results → “Không có sự kiện phù hợp” banner with “Xóa bộ lọc”; API validation inline.

### 9.8 Chi tiết sự kiện — `/events/:id`

- **Purpose:** Plan and track one personal event end-to-end — costs, itinerary, checklist, shopping, notes, files.
- **Layout & data:**
  - Breadcrumb “Lịch & Sự kiện / Sự kiện”; hero header card with left accent bar in category color: title + status badge, meta row (calendar icon date/time, map-pin location, bell reminder), countdown chip (“còn 12 ngày”, “Hôm nay”, “Đã xong”); actions: status dropdown (Đã lên kế hoạch, Đã xác nhận, Đang diễn ra, Hoàn thành, Tạm hoãn, Đã hủy), Sửa, Xóa (menu).
  - Cost summary strip (4 mini stats inside hero or separate card): Ngân sách dự kiến (Σ planned), Thực tế đã chi (Σ net linked), Chênh lệch (positive mint “tiết kiệm”, negative danger “vượt”), utilization bar + percent.
  - Main grid: left 8 cols with tabs (pill tabs, URL-synced): **Chi phí**, **Lịch trình**, **Việc cần làm**, **Mua sắm**, **Ghi chú & Tệp**; right 4 cols sticky sidebar summary: budget mini-card, shopping summary (planned estimate vs purchased actual), checklist progress bar, quick links.
    - **Chi phí tab:** table/cards of cost lines: title + optional category chip, planned, actual, variance, linked transaction (description/date/amount/refunded badge + link to Transaction Details), row menu (Sửa, Liên kết khoản chi có sẵn, Tạo chi tiêu, Thay liên kết, Bỏ liên kết, Xóa). Header buttons: “Thêm dòng chi phí”, “Liên kết khoản chi có sẵn”. Below table totals row. Empty lines state with two CTAs.
    - **Lịch trình tab:** vertical timeline list ordered by start; time, title, location, notes; add/edit/delete inline dialogs; empty CTA.
    - **Việc cần làm tab:** progress header “2 / 5 đã xong”; checkbox rows with title, due date (overdue date in danger); add item input row (title + optional due date via popover); edit/delete menu.
    - **Mua sắm tab:** event-linked items list with status, estimated/actual, planned date, priority; “Thêm mục” opens shopping dialog prefilled with the event; purchased items show link to transaction; note “Mục đã mua được tự động thêm vào Chi phí.”
    - **Ghi chú & Tệp tab:** notes text (line breaks preserved, “Sửa ghi chú” button), attachments grid + uploader.
  - Dialogs: Add/Edit cost line (title, optional category, planned amount, notes); Link existing expense (searchable dialog listing eligible expense transactions with date, description, amount, category; excludes already-linked ones; explanation “Chỉ có thể liên kết giao dịch chi tiêu từ tài khoản đang hoạt động.”); Create expense (amount prefilled from line, account selector, category default line category or required select, date, description default line title, notes; overdraft warning if returned); Add/Edit schedule item; shopping item dialog; edit event dialog (same as create + status).
- **Interactions:** linking or unlinking an existing transaction never changes the ledger. Creating an expense from a cost line opens the standard transaction dialog with the current active accounts and follows the same validation. Editing or deleting a linked transaction happens on Transaction Details.
- **Responsive:** hero stacks (title, meta wrap, actions menu); summary strip 2×2; sidebar moves below main tabs (or above as collapsible summary); cost table → cards with planned/actual/variance grid; tabs horizontally scrollable; dialogs full-screen sheets; sticky bottom primary “Thêm dòng chi phí” contextual to the active tab on mobile.
- **States:** skeleton hero/tabs; 404 “Không tìm thấy sự kiện” (deleted/missing); error retry; per-tab empty with specific CTA; 409 link conflicts displayed inline with action (“Mở dòng chi phí đã liên kết”); delete event ConfirmDialog lists consequences (shopping items lose event link; linked transactions remain in the ledger).

### 9.9 Mục tiêu năm — `/goals`

- **Purpose:** Set and track annual personal financial and count goals against the year’s savings plan.
- **Layout & data:**
  - Header: “Mục tiêu năm”; year selector, primary “Mục tiêu mới”.
  - Summary strip from API summary: Mục tiêu tiết kiệm năm, Tiết kiệm thực tế năm (YTD/full year), Tiến độ tiết kiệm năm % with progress bar, Số mục tiêu; helper text “Tiết kiệm thực tế = thu nhập − chi tiêu ròng. Tiến độ mục tiêu theo dõi các khoản nạp tiết kiệm liên kết riêng.”
  - Goal cards grid 2-col (≥1280) / 1-col: header with category icon tile, title, StatusBadge, menu (Sửa, Đánh dấu đạt/tạm dừng/hủy, Xóa). Body: for AMOUNT — current / target amounts, progress bar capped visually at 100% with actual percent label (e.g., “104%”), deadline + days left/overdue, stats row “Phân bổ hằng tháng X” and “Cần mỗi tháng Y” (required null → “Đã qua hạn”), linked savings goals chips with mini progress; for COUNT — step indicator `currentCount / targetCount`, progress bar, quick “+1” button (disabled at target) and deadline. Paused/cancelled cards muted with status badge.
  - Create/Edit dialog (max-width 640): metric segmented Amount ↔ Count (disabled in edit, helper “Không thể đổi loại mục tiêu sau khi tạo”); category; title; description; for Amount: target amount, monthly allocation override optional (placeholder shows auto value “Tự động: mục tiêu ÷ số tháng” — no computed number), linked savings goals multiselect (eligible unlinked savings goals with optional “Tạo mục tiêu tiết kiệm” link); for Count: target count; start date + deadline date pickers constrained to planYear; status select.
  - Count progress dialog/quick action: “+1” calls count-progress endpoint with optional note (small popover: new count, note, “Xác nhận”); also “Cập nhật số đếm” in menu with numeric input 0..target.
- **Interactions:** create/edit/delete with confirmations; count +1 shows toast “Đã cập nhật 2 / 3”; linking a savings goal already linked to another annual goal shows 409 inline; achieved suggestion banner when progress ≥100% with “Đánh dấu đạt” button (manual).
- **Responsive:** summary 2×2; cards single column; card stats wrap to two lines; dialog full-screen sheet; goal chips scroll horizontally.
- **States:** empty year → EmptyState “Lên kế hoạch cho 2027” with two CTAs “Tạo mục tiêu tiết kiệm” and “Tạo mục tiêu đếm”; loading skeletons; error retry; delete confirm notes linked savings goals are detached, not deleted.

### 9.10 Tiết kiệm — `/savings` and `/savings/:id`

- **Purpose:** Track personal savings goals funded through real transfers into dedicated savings accounts.
- **Layout & data (list):**
  - Header: “Tiết kiệm”; status filter (Đang hoạt động default, Tất cả, Đã đạt, Tạm dừng, Đã hủy), primary “Mục tiêu tiết kiệm mới”.
  - Summary strip: Tổng đã tiết kiệm (Σ goal balances), Tổng mục tiêu, Số mục tiêu đang hoạt động.
  - Goal cards 3-col desktop / 2 tablet / 1 mobile: header icon tile by type + name + StatusBadge; saved / target amounts; progress bar + percent; meta rows: linked account (icon + name), deadline / monthly needed (if no deadline “Không có hạn”), linked annual goal chip or “Chưa liên kết mục tiêu năm”; footer actions: “Nạp tiền” (primary soft), “Rút tiền”, overflow menu (Xem chi tiết, Sửa, Hủy mục tiêu, Xóa khi chưa có khoản nạp).
  - Create/Edit dialog: name, type select (Quỹ khẩn cấp, Quỹ du lịch, Quỹ mua sắm, Tổng quát), target amount, start date, optional deadline, linked annual goal select (AMOUNT goals), account choice radio: “Tạo tài khoản tiết kiệm mới” (name auto-filled, editable) vs “Dùng tài khoản tiết kiệm hiện có” (SAVINGS accounts only); notes. Edit: account section only enabled when zero contributions exist.
  - Contribution/Withdrawal dialog: direction segmented control (“Nạp tiền” / “Rút tiền”); amount; date; account select (source for contribution from active accounts except the linked one; destination for withdrawal); note; info banner “Thao tác này chuyển tiền bằng lệnh chuyển khoản. Nó không được tính là thu nhập hay chi tiêu.”; API warnings (e.g., overdraft) shown after success as a warning toast/banner.
- **Layout & data (detail `/savings/:id`):**
  - Back link; hero card: type icon, name, badges, large current balance, progress bar with percent, saved / target / remaining, deadline + monthly needed, linked account card (name, balance, link), linked annual goal card (progress, link), actions Nạp tiền / Rút tiền / Sửa / menu.
  - Contributions card: filter direction/date; table/cards columns Ngày, Loại (Nạp tiền mint / Rút tiền amber with icon), Từ → Đến tài khoản, Ghi chú, Số tiền signed, Số dư sau giao dịch, menu (Sửa, Xóa). Empty state explains first contribution.
- **Responsive:** cards 3→2→1; summary 3→1/row or horizontal; detail hero stacks; table → cards; dialogs full-screen sheets.
- **States:** empty list → EmptyState “Tạo mục tiêu tiết kiệm” explaining the separate savings account is created automatically; no history → “Chưa có khoản nạp nào” CTA; loading skeletons; error retry; withdrawal > balance error inline from API; contribution edit/delete that breaks history (`GOAL_BALANCE_CONFLICT`) shown as danger banner with explanation; delete goal blocked explains cancel option.

### 9.11 Mua sắm — `/shopping`

- **Purpose:** Plan personal purchases separately from actual spending; convert plans to real expenses exactly once.
- **Layout & data:**
  - Header: “Mua sắm”; primary “Thêm mục”.
  - Summary strip: Tổng ước tính dự kiến (all PLANNED items in the current filter), Số mục quá hạn, Đã mua trong tháng (actual).
  - Filter bar: search, Status (Tất cả, Dự định, Đã mua, Đã hủy), Priority, Event, Savings goal, planned date range; active filter chips + “Xóa tất cả”.
  - Content grouped in sections: **Quá hạn** (if any, danger-tinted header + items), **Dự định**, **Đã mua** (collapsible, sorted purchased date desc), **Đã hủy** (collapsed by default). Desktop row/card layout: leading icon tile (cart/bag), name + optional external link icon + notes snippet; chips: PriorityBadge, event chip, savings goal chip; planned date (overdue shown danger + alert icon); right side: estimated price (label “Ước tính”), actual price when purchased; actions: “Đánh dấu đã mua” primary/sm on planned items; overflow menu (Sửa, Hủy/Mở lại, Xóa); purchased rows show “Xem chi tiêu” and menu (Sửa ghi chú/giá, Hoàn tác mua).
  - Add/Edit dialog: name, URL (optional), estimated price, planned purchase date, priority segmented Thấp / Trung bình / Cao, event select (active events), savings goal select, notes. While purchased, only name/URL/estimated/notes/savings goal and actual price are editable (helper: “Thay đổi giá thực tế sẽ cập nhật giao dịch đã liên kết”).
  - **Mark purchased dialog:** item summary (name, estimate, event chip); actual price (required >0); funding account; expense category (default “Mua sắm” if it exists, otherwise required); purchase date (default today); info banner if event-linked: “Mục này cũng sẽ được thêm vào chi phí thực tế của sự kiện.”; primary “Đánh dấu đã mua”. On success: success state inside dialog with checkmark, amount, link “Xem giao dịch” + “Xong”; list refreshes.
- **Interactions:** cancel/reopen only PLANNED↔CANCELLED via PATCH; delete non-purchased with ConfirmDialog; revert purchase ConfirmDialog explains “Thao tác này xóa giao dịch đã liên kết (X) và dòng chi phí tương ứng trong sự kiện. Các dữ liệu khác không bị ảnh hưởng.” 409 with refunds explains deleting refunds first with link to transaction; already purchased 409 triggers list refresh and info toast.
- **Responsive:** summary 2×2 mobile; filters in Sheet; rows become cards with name top, amounts below, action buttons full-width or overflow; dialogs full-screen sheets.
- **States:** empty → EmptyState “Lên kế hoạch cho món đồ tiếp theo” (no effect on balances until purchased); no results → “Xóa bộ lọc”; loading skeleton list; error retry; saving states disabled.

### 9.12 Báo cáo — `/reports`

- **Purpose:** Formal, exportable personal monthly and annual financial reports.
- **Layout & data:**
  - Header: “Báo cáo”; Tabs **Tháng** | **Năm** (URL-synced); PeriodPicker (month+year for monthly, year for annual); export split button “Xuất” (Excel .xlsx, PDF) showing per-format loading spinner; export uses authenticated fetch and triggers download.
  - **Tháng tab:** summary KPI strip (5 cards): Thu nhập, Chi tiêu ròng (gross/refunds subline), Dòng tiền ròng / Tiết kiệm thực tế, Tiết kiệm kế hoạch vs thực tế (actual, planned, variance), Số giao dịch (with period subtitle). **So sánh ngân sách** card: table per category (category, planned, actual, remaining, utilization bar + status); totals row; unbudgeted net expenses banner if >0; empty mini-state “Chưa có ngân sách tháng này”. **Phân bổ danh mục** card: donut + table (category, gross, refunds, net, share bar/percent; negative rows mint “Hoàn tiền ròng”); the table is the view-as-table alternative (on mobile the table replaces the donut). **Monthly detail notes:** period subtitle and generation timestamp.
  - **Năm tab:** summary strip: Thu nhập, Chi tiêu ròng, Tiết kiệm thực tế, Tiết kiệm kế hoạch, Mục tiêu tiết kiệm năm with progress bar & %, Chênh lệch mục tiêu (surplus/shortfall badge; “—” when there is no target). **Hiệu suất theo tháng** card: 12-row table (Tháng, Thu nhập, Chi tiêu ròng, Dòng tiền ròng, Tiết kiệm kế hoạch, Ngân sách kế hoạch, Ngân sách thực tế) with best month (trophy/star icon mint) and worst month (alert icon danger) badges, row click switches to the monthly report for that month; bar chart of monthly net cash flow above/beside (“Xem dạng bảng” toggle). **Hoàn thành mục tiêu** cards: Annual goals list (title, metric, progress, status) and Savings goals list (name, balance/target, progress, status). **Phân bổ danh mục** (same as monthly, annualized).
- **Interactions:** filters update URL and refetch; bar click on the monthly chart jumps to that month; export errors toast; switching tabs preserves the selected year.
- **Responsive:** KPI strip 2×2; tables horizontally scroll inside cards with sticky first column; charts 240px; export split button collapses to icon menu “Xuất Excel / Xuất PDF”; goal lists single column; period controls wrap.
- **States:** skeleton KPI + table rows; error state with retry; empty report still renders full zeros with AlertBanner “Chưa có hoạt động trong kỳ này” and valid export buttons; export pending disables only that format; export failure shows error toast.

### 9.13 Dự báo tài chính — `/forecast`

- **Purpose:** Explore “what if” scenarios without touching actual data.
- **Layout & data:**
  - Header: “Dự báo tài chính”, subtitle horizon (e.g., “Tháng 1–12, 2027”); Info AlertBanner (blue): “Chỉ là ước tính — dự báo không bao giờ thay đổi giao dịch, ngân sách hay mục tiêu của bạn.”
  - Two-column layout (desktop 4/8): **Assumptions panel** (sticky white card): horizon select (6, 12, 24 months; default 12); Baseline segmented control “3 tháng gần nhất” | “Tùy chỉnh”; in Trailing mode, read-only tiles Thu nhập hằng tháng / Chi tiêu hằng tháng and caption “Trung bình tháng 9–11, 2026” display the `assumptions` returned by the latest run (placeholder “—” before the first result). Switching to Custom reveals monthly income and expenses inputs, prefilled from the latest returned baseline for reference. Opening liquid balance MoneyInput with link “Dùng số dư hiện tại” (empty = derived current); Safety buffer MoneyInput optional; toggles “Bao gồm mua sắm dự kiến” and “Bao gồm sự kiện dự kiến”; planned notes “Mua sắm chưa có ngày (không được dự báo): X” from the last result; **Adjustments** builder: rows with label, direction select (Chi tiêu / Thu nhập), amount, start month picker, end month picker with “Một lần” switch, remove; “+ Thêm điều chỉnh” (max 20); preset chips “Mua một món đồ”, “Chuyến du lịch thêm”, “Thay đổi thu nhập”, “Tiết kiệm thêm mỗi tháng” append a blank/example adjustment row for user editing and never submit; footer buttons: “Đặt lại” (ghost) + “Chạy dự báo” (primary, pending state).
  - **Results area** (right): automatically runs once on mount with defaults (12-month horizon, trailing 3-month baseline, derived opening balance, both inclusions on, zero buffer) and re-runs when horizon, baseline mode, or an inclusion toggle changes. Top KPI cards (4): Dòng tiền ròng (horizon total, positive mint/negative danger), Số dư khả dụng cuối kỳ, Số dư thấp nhất + tháng, Số tháng dòng tiền âm (names as subline). Annual assessment card(s): for each year in `annualAssessment`: year title, badge Hoàn chỉnh/Một phần, projected annual savings vs annual target, attainment progress bar, variance (surplus/shortfall), “Mục tiêu năm” or “Chưa có mục tiêu năm” when target 0. **Biểu đồ số dư khả dụng**: area/line over months, zero line, safety buffer dashed line, negative points danger; accessible “Xem dạng bảng” toggle. Warnings list (AlertBanner per warning or grouped collapsible; max show 3 + expand). **Bảng dự báo theo tháng:** Tháng, Số dư đầu kỳ, Thu nhập, Chi tiêu (with breakdown tooltip/subrow: baseline, shopping, events, adjustments), Dòng tiền ròng, Số dư cuối kỳ, flag icon for negative/buffer; negative rows tinted `--danger-bg`; sticky header; horizontal scroll on mobile.
- **Interactions:** “Chạy dự báo” submits the current assumptions and atomically replaces the results. Edits to the Custom baseline fields, opening balance override, safety buffer, or adjustment rows do not auto-run on keystroke; they mark existing results with an “Đã cũ — Chạy lại” chip and dim them until the user runs again. Changes to horizon, baseline mode, or inclusion toggles auto-run immediately, preserving other inputs; adjustments whose start or end month falls outside the new horizon are removed with an inline hint. “Đặt lại” clears adjustments and overrides, restores the trailing default, and re-runs. A preset only appends an adjustment row. Validation errors appear inline under fields and in a summary banner, and the previous results stay dimmed until inputs are valid.
- **Responsive:** on <1024px the assumptions panel becomes a collapsible section above the results, expanded initially; KPIs 2×2; annual assessment stacks; table scrolls horizontally; sticky “Chạy dự báo” button inside the panel footer; chart 240px.
- **States:** initial running → skeleton KPIs/chart/table; never-run error → inline ErrorState in results with retry; validation error keeps previous results visible but dimmed with “Sửa dữ liệu để cập nhật”; empty history still works with zero baseline and shows helper “Chưa có tháng nào hoàn chỉnh — mức cơ sở là 0”; loading button spinner.

### 9.14 Trợ lý FinMate — `/assistant`

- **Purpose:** The primary assistant surface: turn free-form Vietnamese text or speech into reviewable transaction drafts, let the user edit and explicitly confirm or discard them, show recent capture history and explain privacy. The assistant never writes to the ledger on its own; the only write is the user pressing “Xác nhận lưu N giao dịch”. Preview uses the local demo parser (no backend), per §6.4.
- **Layout & data:**
  - **Page header:** H1 “Trợ lý FinMate”, subtitle “Nhập hoặc nói khoản chi, FinMate soạn bản nháp để bạn xác nhận.”; no primary header button (the composer is the primary action); mobile-only “Lịch sử” button opening the history Sheet.
  - **Desktop ≥1280 (2 columns, 8/4):**
    - **Left/main column (8 cols):**
      - **Capture composer card** (same `QuickCaptureCard` component as Dashboard): title “Ghi chi tiêu nhanh”, prompt “Hôm nay bạn đã chi gì?”; auto-grow textarea (max 6 lines then internal scroll, character counter appears above 800 chars, hard limit 2.000 chars) with placeholder “Ví dụ: sáng nay ăn phở 45k, cà phê 30 nghìn, chiều grab 52k”; toolbar row: `VoiceCaptureButton` (“Nhập bằng giọng nói” / recording “Dừng ghi âm”), inline voice status/error text, clear-text icon button (`x`, aria-label “Xóa nội dung”), primary button “Phân tích” (disabled while trimmed text is empty; loading spinner + “Đang phân tích…” while analyzing); example phrase chips below the field — “Sáng nay ăn phở 45k”, “Cà phê 30 nghìn”, “Chiều grab 52k”, “Nhận lương 15 triệu” — clicking a chip appends its text and focuses the end of the textarea; helper caption “Bạn luôn có thể gõ thay vì nói.”; when the browser lacks speech support the helper is replaced by “Trình duyệt chưa hỗ trợ nhập giọng nói — bạn có thể gõ nội dung” and the mic button is disabled.
      - **Draft review / main panel** directly below the composer: `DraftReviewList` area. Idle/empty state: “Chưa có bản nháp nào — hãy mô tả một khoản chi ở khung phía trên.” Analyzing state: heading skeleton + 2 `DraftItemCard` skeletons + status line “Đang phân tích…”. Review state: heading “Bản nháp của bạn (N)”, warning hint banner when any item needs review (“M mục cần kiểm tra trước khi lưu”), stacked `DraftItemCard` items, and sticky footer actions “Hủy” (secondary) + “Xác nhận lưu N giao dịch” (primary; N = draft item count; disabled with helper when any item is invalid or when there is no active account). Saving state: all draft controls disabled, confirm button shows spinner + “Đang lưu…”. A pending history item opened from the rail populates this panel with the same editor.
    - **Right rail (4 cols, sticky, 360px):**
      - **History card** — title “Lịch sử gần đây” with `CaptureHistoryItem` rows newest first (max 8, then “Xem thêm” cursor button). Each item shows source icon (text/mic), transcript snippet (2 lines max), summary (e.g., “2 giao dịch · 127.000 ₫”), relative time, and status chip `Chờ xác nhận` / `Đã lưu` / `Đã hủy` / `Hết hạn`. Pending items expose “Mở bản nháp” (loads into the main panel; if unsaved edits are open, confirm before replacing); saved items expose “Xem giao dịch”; discarded/expired items are muted and read-only. Item menu offers “Hủy bản nháp” (pending) and “Xóa khỏi lịch sử” (non-pending, ConfirmDialog). Loading skeleton rows; empty state “Chưa có lần ghi nào — hãy thử nói hoặc gõ một khoản chi ở khung bên cạnh.”; history fetch error shows an inline ErrorState with “Thử lại” scoped to the card only (composer stays usable).
      - **Privacy & tips card** (`AssistantPrivacyNote`): `ShieldCheck` icon tile, title “Quyền riêng tư & dữ liệu”, exact privacy copy “Giọng nói được xử lý ngay trên trình duyệt; văn bản được gửi tới máy chủ để phân tích. FinMate không tự ý ghi vào sổ giao dịch khi chưa có xác nhận của bạn.”, provider-agnostic line (“Phân tích văn bản dùng nhà cung cấp AI được cấu hình phía máy chủ; FinMate không gắn với một nhà cung cấp cụ thể và không hiển thị thương hiệu nhà cung cấp trong giao diện.”), and three short tips: dùng “45k” hoặc “30 nghìn” cho số tiền; nói “nhận lương” hoặc “được thưởng” cho khoản thu; kiểm tra các mục “Cần kiểm tra” trước khi lưu.
  - **Tablet/mobile <1280 (single column):** order = composer → draft review panel → privacy note card → history card (on mobile ≤767 the history is reachable through the header “Lịch sử” button opening a bottom Sheet and is also linked from the privacy card). While in review state on ≤767 a sticky bottom action bar shows “Hủy” and “Xác nhận lưu N giao dịch” (respects safe-area inset; the bar sits above the keyboard and does not cover focused fields).
- **Composer & state machine:** `idle → recording → editing transcript → analyzing → review drafts → saving → saved/discarded`.
  - **idle:** empty composer, example chips, “Phân tích” disabled until text is non-empty; helper caption visible. Typing moves to editing transcript.
  - **recording:** started by activating `VoiceCaptureButton` (click, Enter, Space). Uses browser speech recognition where supported and streams interim transcript into the textarea and an `aria-live="polite"` region. Button shows pulsing blue ring (static ring + “Đang nghe…” text under reduced motion), label “Dừng ghi âm”, `aria-pressed="true"`; activating it again stops recording immediately and keeps the transcript; browser auto-stop on silence returns to editing transcript. Permission denied / no microphone / insecure context → inline error “Không thể truy cập micro. Hãy kiểm tra quyền micro của trình duyệt hoặc gõ nội dung.” announced with `role="alert"`; existing text is preserved and the state returns to idle/editing transcript. Unsupported browser → mic button disabled with tooltip and helper “Trình duyệt chưa hỗ trợ nhập giọng nói — bạn có thể gõ nội dung”; text path fully usable.
  - **editing transcript:** transcript is plain editable text in the textarea; the user can edit, clear, append more by recording again (new speech appends after a space), then press “Phân tích”.
  - **analyzing:** composer inputs become read-only/disabled, “Phân tích” shows spinner + “Đang phân tích…”, draft panel shows skeleton cards; status announced via `aria-live`. Preview runs the local demo parser with no network request; production may call the parsing endpoint behind the same UI.
    - Empty recognition → inline hint “Không nhận diện được giao dịch nào. Hãy thử mô tả rõ hơn, ví dụ “ăn phở 45k”.” shown in the composer area (announced politely), returning to editing transcript with the original text preserved.
    - Error → inline AlertBanner in the composer area “Không thể phân tích nội dung. Vui lòng thử lại.” with “Thử lại” button that retries the same text; text preserved; no modal.
  - **review drafts:** drafts render as `DraftReviewList`; focus moves to the heading “Bản nháp của bạn (N)”; fields are editable inline (see below). Removing the last item returns to idle with hint “Chưa có bản nháp nào — hãy mô tả một khoản chi ở khung phía trên.” and keeps the original text available for re-analysis. “Hủy” opens the discard ConfirmDialog when drafts exist.
  - **saving:** triggered only by “Xác nhận lưu N giao dịch”. All draft controls disabled; button spinner “Đang lưu…”. No optimistic insertion. Success → toast “Đã lưu N giao dịch” with action “Xem giao dịch”, drafts cleared, composer resets to idle (text cleared), history item becomes “Đã lưu”, and Dashboard/Transactions/Accounts queries refresh. Failure → inline AlertBanner “Không thể lưu giao dịch. Bản nháp của bạn vẫn được giữ nguyên.” + retry; drafts stay editable.
  - **saved / discarded:** terminal states announced via `aria-live`; history updates immediately. Discard dialog: title “Hủy bản nháp?”, body “N bản nháp sẽ không được lưu vào sổ giao dịch và được đánh dấu Đã hủy trong lịch sử.”, cancel “Tiếp tục chỉnh sửa”, confirm danger “Hủy bản nháp”; after discard show toast “Đã hủy bản nháp”, composer resets to idle, history item becomes “Đã hủy”.

- **Draft editor fields & validation (`DraftItemCard`):**
  - Header row: type chip Thu/Chi (toggle; switching to Thu/Chi filters category options by kind and clears an incompatible category), `ConfidenceBadge` (“Chắc chắn” / “Cần kiểm tra” / “Chưa rõ”, icon + text), remove icon button (Trash2, aria-label “Xóa mục này”).
  - Fields: **amount** — MoneyInput with “₫” suffix, right-aligned tabular digits, thousands separators as typed, required, integer VND > 0; **date** — DatePicker default today, required; **description** — editable text input, prefilled from transcript, optional, max 200 chars; **category** — searchable Select filtered by type (Thu nhập/Chi tiêu), required, shows CategoryIcon dot + name; **account** — Select grouped by account type (Tiền mặt, Ngân hàng, Ví điện tử, Tiết kiệm), active accounts only, required, single active account preselected. If no active account exists, the card shows an inline warning with a link “Thêm tài khoản” → `/accounts` and the confirm button is disabled with an explanation.
  - Confidence & needs-review: any item whose confidence is medium/low or that is missing a required field renders with a warning left border, `ConfidenceBadge` “Cần kiểm tra” (or “Chưa rõ” when unsupported/unresolvable), and a short helper naming what to verify (e.g., “Không chắc số tiền — kiểm tra lại”). Fully recognized valid items show the subtle success “Chắc chắn”. Editing a flagged field to a valid value clears its uncertainty warning and updates the badge to “Chắc chắn” (or keeps a warning if another field is still uncertain).
  - Validation timing: on blur and on confirm. Hard errors appear inline under the field with icon + message (e.g., “Nhập số tiền lớn hơn 0”, “Chọn danh mục”, “Chọn tài khoản”); an error summary is announced and focus moves to the first invalid field. The confirm button “Xác nhận lưu N giao dịch” stays disabled until every draft item is valid and at least 1 item exists; helper under the footer explains what is blocking (“Sửa các mục được đánh dấu để tiếp tục”).
  - Batch limits: up to 20 draft items per capture; additional recognized phrases are folded into the last item or surfaced with hint “Tối đa 20 giao dịch mỗi lần — hãy tách thành nhiều lần ghi.”
- **History item details:** status chips exact — `Chờ xác nhận` (info), `Đã lưu` (success), `Đã hủy` (neutral), `Hết hạn` (neutral muted). Pending items can be reopened or discarded; saved items show “Xem giao dịch” (linked transaction(s)); discarded/expired items cannot be edited. Drafts expire after the retention window (default 7 days, server-configured) and become `Hết hạn`, no longer reopenable. History is personal and appears only here (and as a count pill in the sidebar).
- **Responsive behavior:** desktop ≥1280 two-column 8/4 with sticky rail; 1024–1279 single column (history and privacy card below the main panel in that order, full width); 768–1023 sidebar rail 76px and single-column content; ≤767 mobile — composer textarea full width with 16px font size, toolbar stacks (mic button full-width 44px, “Phân tích” full-width), example chips horizontally scrollable, draft cards single column with sticky bottom action bar (“Hủy” + “Xác nhận lưu N giao dịch”) hidden while a field is focused? (no — it remains, offset above the keyboard) and with safe-area padding; history in a bottom Sheet; discard confirm becomes a bottom sheet; privacy note card stays visible below drafts.
- **Accessibility:** keyboard-only completion is equal to the voice path (typing, chips, mic toggle, analyze, inline field editing, remove, discard, confirm); focus moves to the draft review heading after analysis, to the first invalid field on validation failure, to the success status/composer after save, and back to the triggering control when dialogs close; `aria-live="polite"` mirrors interim/final transcripts and phase changes (“Đang phân tích…”, “Đã nhận diện N giao dịch”, “Đã lưu N giao dịch”); `aria-live="assertive"`/`role="alert"` for mic permission and save/analyze errors; `aria-pressed` reflects recording on `VoiceCaptureButton`; reduced motion replaces the recording pulse with a static ring + “Đang nghe…” text; all icon-only buttons have Vietnamese `aria-label`; draft cards use labeled fieldset/legend or `aria-labelledby` (“Bản nháp 1”) and error messages are linked via `aria-describedby`.
- **Privacy copy & trust:** the exact privacy copy in the `AssistantPrivacyNote` reads “Giọng nói được xử lý ngay trên trình duyệt; văn bản được gửi tới máy chủ để phân tích. FinMate không tự ý ghi vào sổ giao dịch khi chưa có xác nhận của bạn.” Provider-agnostic note: parsing may use a server-configured AI provider; no provider brand appears in UI copy and swapping providers must not change the screen. Never-AI-direct-write trust rule: no UI or API path lets the assistant write to the ledger without the user’s explicit confirm action; voice input is processed in the browser, text is sent for parsing, and nothing is persisted as a transaction until confirmation. In the preview build the parser and history are local (demo) and no text leaves the browser.
- **States summary:** idle/empty draft panel; recording (with pulse, stop on click, live transcript); analyzing (skeleton + “Đang phân tích…”); empty recognition (inline hint); error with “Thử lại”; unsupported browser helper “Trình duyệt chưa hỗ trợ nhập giọng nói — bạn có thể gõ nội dung”; mic permission error; review with validation; saving; saved toast “Đã lưu N giao dịch”; discarded; history loading/empty/error/expired; 401 handled globally.

### 9.15 Cài đặt — `/settings`

- **Purpose:** Personal profile/security, categories, recurring rules, and data & privacy notes for the single user.
- **Layout & data:**
  - Header “Cài đặt” with subtitle “Tài khoản cá nhân · Bản xem trước”; two-column layout desktop: left inner navigation (240px, sticky list with icons: **Hồ sơ cá nhân**, **Danh mục**, **Giao dịch định kỳ**, **Dữ liệu & quyền riêng tư**), right content max-width 760px; mobile: horizontally scrollable tab bar above content. URL-synced tab (`?tab=profile|categories|recurring|data`, aliases `?tab=security` → profile section).
  - **Hồ sơ cá nhân:** Profile card with display name, email (read-only with helper “Tính năng đổi email chưa khả dụng”), timezone select (IANA with common suggestions, default `Asia/Ho_Chi_Minh`), locale (read-only “Tiếng Việt · VND (vi-VN)”), Save button enables when dirty; success toast. Password card: current password, new password, confirm, strength hints, inline errors. Sessions card: active sessions list (device, last active, current session badge) with “Đăng xuất khỏi tất cả thiết bị” destructive confirm (keeps current session) + explanatory caption.
  - **Danh mục:** two tabs or stacked sections (Chi tiêu / Thu nhập); rows with CategoryIcon, name, “Hệ thống” lock badge or custom menu (Sửa, Lưu trữ/Bỏ lưu trữ, Xóa nếu chưa dùng); archived custom section collapsible; “Thêm danh mục” button opens dialog (kind preselected, name, icon picker, color swatches); system rows menu only allows editing name/styling (archive/delete disabled with tooltip).
  - **Giao dịch định kỳ:** list/table cards of templates: description + type badge, amount, category, account, schedule summary (“Hằng tháng vào ngày 31 · kế tiếp 31/01/2027”), active/paused status, menu (Sửa, Tạm dừng/Tiếp tục, Xem các lần đã tạo, Xóa). “Quy tắc định kỳ mới” button opens dialog: type (Thu nhập / Chi tiêu), amount, category, account, description, notes, frequency (Hàng tuần, Hàng tháng, Hàng năm), interval (mỗi N), start date (≥ today), optional end date. Edit dialog disables schedule fields when occurrences exist with helper. Occurrences dialog/drawer lists generated dates + transaction links. Delete confirms future stops while history remains; pause needs no confirm.
  - **Dữ liệu & quyền riêng tư:** app version; short privacy/security summary; export pointer (“Bạn có thể xuất dữ liệu trong Báo cáo”); attachments note (“Tệp đính kèm được lưu riêng tư (tối đa 5 MB mỗi tệp; JPEG, PNG, WebP, PDF)”); **Assistant privacy note** (reuse `AssistantPrivacyNote`): exact privacy copy, provider-agnostic statement that the AI provider is configured server-side with no provider branding in the UI, and the never-direct-write trust line; data controls: “Xóa lịch sử trợ lý” (ConfirmDialog, clears capture history only, never touches ledger transactions) and a note that pending drafts are never ledger entries. Remove space settings entirely.
- **Responsive:** inner nav becomes top scrolling tabs; cards full width; recurring list rows → cards; dialogs full-screen sheets.
- **States:** loading form skeletons; saving button pending; field errors inline; success toasts; empty recurring list → CTA card; categories error retry; archive/delete blocked toasts explain references; destructive confirmations as listed.

### 9.16 Supporting screens — Authentication and Onboarding

- **Login `/login` & Register `/register`:** personal auth, no invite or join entry. Split layout ≥1024px — left brand panel (deep navy gradient, FinMate personal mark (rounded coin/wallet + leaf notch, blue→purple→mint gradient), large display statement “Quản lý chi tiêu thông minh, sống chủ động mỗi ngày.”, three subtle feature bullets with mint/blue icons: “Ghi chi tiêu bằng giọng nói và trợ lý AI”, “Ngân sách, mục tiêu và dự báo rõ ràng”, “Dữ liệu tài chính cá nhân của riêng bạn”, abstract soft radial accents at ≤8% opacity); right centered white form card (max-width 420) on `--bg`: logo on mobile, H1 “Chào mừng trở lại” (login) / “Tạo tài khoản” (register), email, password (show/hide), display name (register only), primary button “Đăng nhập” / “Tạo tài khoản”, link to switch auth screen; inline field errors, server error AlertBanner, rate-limit message with retry hint. Right panel hidden on mobile with compact brand header. **States:** submitting spinner; success redirects to `/dashboard` (login, or `returnTo`) or `/onboarding` (new registration); disable double submit.
- **Onboarding `/onboarding`:** personal onboarding, centered max-width 760 on `--bg` over a soft brand wash. Greeting “Chào mừng đến với FinMate 👋” with tagline “Quản lý chi tiêu thông minh, sống chủ động mỗi ngày!”; profile confirmation card: display name (editable, prefilled), timezone select prefilled from the browser (`Asia/Ho_Chi_Minh` default), locale read-only “Tiếng Việt · VND (vi-VN)”; **optional first account** card: account name, type select (Tiền mặt, Ngân hàng, Ví điện tử, Tiết kiệm), opening balance MoneyInput with helper “Số dư ban đầu là vốn chủ sở hữu ban đầu, không phải thu nhập”, and a “Bỏ qua bước này” ghost action; a three-step “Bạn sẽ làm gì tiếp theo” hint strip (“Ghi giao dịch đầu tiên · Đặt ngân sách tháng · Thử Trợ lý AI”); primary CTA “Bắt đầu” → `/dashboard` (saves profile and account if provided; skip still proceeds). No space creation/join cards and no invite code entry. If the user is already onboarded, redirect to `/dashboard`. **States:** submitting spinner, inline validation, server error banner, skipped account leaves Dashboard in its empty state.
- **Routes without a screen:** none.

---

## 10. Responsive Behavior Summary

| Breakpoint           | Shell                                    | Grid                                | Tables / Forms                                                                                                   | Key adaptations                                                                                                                                                |
| -------------------- | ---------------------------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ≥1440 (wide desktop) | Sidebar 264px, content max 1440 centered | 12 cols, 24px gap                   | Full tables, dialogs                                                                                             | Dashboard rows per spec; assistant 8/4 with sticky right rail; side panels sticky where noted                                                                  |
| 1280–1439            | Sidebar 264px                            | 12 cols                             | Full tables                                                                                                      | Same layouts, cards fluid; assistant 8/4 with 360px rail                                                                                                       |
| 1024–1279            | Sidebar 76px rail                        | 12 cols                             | Tables scroll horizontally if needed                                                                             | Forecast stacks assumptions above results; assistant becomes single column (history/privacy below); Calendar side agenda hidden; dialogs still centered         |
| 768–1023 (tablet)    | Rail 76px                                | 8 cols                              | Record tables → cards; report tables scroll                                                                      | KPI 2×2; Quick Capture toolbar wraps; auth brand panel hidden; filter bars collapse to Sheets where crowded; draft cards single column                         |
| 375–767 (mobile)     | Topbar + hamburger Sheet nav; no rail    | 4 cols, 16px gap, 16px page padding | Cards for records; dialogs = full-screen/bottom sheets; report tables horizontal scroll with sticky first column  | Filters in Sheet; page actions wrap; touch targets ≥44px; charts 200–240px tall; sticky bottom primary action on detail/create flows and assistant draft review; Quick Capture/assistant composer full width, full-width mic & “Phân tích”, chips horizontal scroll; assistant history in Sheet; hero illustration hidden |

- Tables never force page-level horizontal scrolling; only the table container scrolls.
- Text never smaller than 12px; money never wraps; long names truncate with accessible full label.
- Assistant & Quick Capture: text input (and 16px mobile font-size) is always visible wherever voice is offered; voice controls wrap rather than shrink below 44px; draft action bar remains reachable above the mobile keyboard and safe area.

---

## 11. Design QA Checklist (per screen)

- [ ] Uses only tokens from §2–§4; no arbitrary colors, radii, shadows or font sizes. No new assistant palette — states reuse semantic tokens (§2.3).
- [ ] One H1; hierarchy clear; max four KPI cards in the top band. Vietnamese labels match the exact strings in this document (brand, sidebar groups, account menu, Quick Capture, assistant statuses, onboarding CTA).
- [ ] Period/filter states are reflected in the URL where relevant; sidebar shows the exact groups/items with Trợ lý AI top-level and disabled “Sắp ra mắt” entries muted.
- [ ] Loading skeleton, empty (no data), no-results (filters), error-with-retry and read-only/disabled (archived account, expired capture, discarded draft) states designed and implemented.
- [ ] Destructive actions use ConfirmDialog with consequence text and verb-labeled button (including “Hủy bản nháp” and “Xóa khỏi lịch sử”).
- [ ] Writes show pending state, success toast and refresh affected queries; 409/422 errors mapped to fields or specific messages.
- [ ] Assistant trust rule holds: no transaction is written before “Xác nhận lưu N giao dịch”; success toast reads “Đã lưu N giao dịch”; drafts stay intact on save/analyze errors; preview parser is local demo (no backend).
- [ ] Voice flow has a full keyboard/text alternative: `VoiceCaptureButton` with `aria-pressed` and “Nhập bằng giọng nói” / “Dừng ghi âm”, stops on second activation, transcript in `aria-live="polite"`, reduced-motion static ring, mic permission error announced and recoverable, unsupported-browser helper “Trình duyệt chưa hỗ trợ nhập giọng nói — bạn có thể gõ nội dung”.
- [ ] Confidence/status conveyed by icon + text, not color alone; contrast AA; `ConfidenceBadge` shows “Chắc chắn” / “Cần kiểm tra” / “Chưa rõ”; history chips show “Chờ xác nhận” / “Đã lưu” / “Đã hủy” / “Hết hạn”.
- [ ] Keyboard-only path works; focus visible; dialog focus trap and Esc; focus moves to draft heading after analysis and to first invalid field on error; charts have table alternative.
- [ ] 375px, 768px, 1280px, 1440px layouts verified; no page-level horizontal scroll.
- [ ] Forecast/planned values carry “ước tính” / “kế hoạch” labels and never look like actual ledger amounts.
- [ ] No client-side money arithmetic; all amounts rendered from API decimal strings via MoneyText (`Intl.NumberFormat('vi-VN')`, VND); stored/confirmed draft amounts are whole VND.
- [ ] Privacy copy appears verbatim in `AssistantPrivacyNote` (“Giọng nói được xử lý ngay trên trình duyệt; văn bản được gửi tới máy chủ để phân tích. FinMate không tự ý ghi vào sổ giao dịch khi chưa có xác nhận của bạn.”).

---

## 12. Design Approval Gate

Please confirm before implementation:

1. Palette tokens and typography pairing (Plus Jakarta Sans + Inter) with the personal brand mark (coin/wallet + leaf notch, blue→purple→mint gradient) and sidebar footer art (“Tài chính vững vàng, / sống chủ động”).
2. Shell layout: 264px navy sidebar → 76px rail → mobile Sheet with exact groups (Dashboard, Trợ lý AI, Tài chính, Kế hoạch + Mục tiêu, Khác, Cài đặt); topbar global search + assistant quick action + quick add + notifications + single avatar menu.
3. Dashboard composition (§9.1): personal hero (`Xin chào <tên> 👋`, tagline, `PersonalSunriseIllustration`), Quick Capture card and draft review above the KPI band, pastel KPI cards and Safe-to-Spend presentation.
4. Assistant screen (`/assistant`, §9.14): two-column layout, full state machine (idle → recording → editing transcript → analyzing → review drafts → saving → saved/discarded), draft field validation, history statuses and privacy/provider-agnostic copy.
5. Event Details tab structure (Chi phí, Lịch trình, Việc cần làm, Mua sắm, Ghi chú & Tệp) and single monthly budget (§9.6).
6. Forecast assumptions panel + results composition (§9.13) and onboarding/personal auth screens (§9.16).
7. Provide the FinMate dashboard visual reference if closer pixel alignment is required (D16).
