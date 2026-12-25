# FinMate Design Direction

> Adapted from the approved `docs/DESIGN_SYSTEM.md` (v1.1, palette, typography, Vietnamese copy) on 2026-12-25 at the owner's request to apply the anti-slop rules across the whole interface. Where this file and the older visual notes disagree, this file wins: the gradient/glass/sparkle/pastel-card treatments listed in the old notes are removed as AI-slop defaults. Product behavior, Vietnamese copy and screen flows are unchanged.

**Design Read:** Reading this as a personal finance ledger for a single Vietnamese household budgeter, in a calm editorial-ledger style, dial ENERGY 1 / RHYTHM 2 / MOTION 2.

**Dial: ENERGY 1 / RHYTHM 2 / MOTION 2**

- **ENERGY 1 (calm):** money is stressful enough; the surface stays quiet, high-contrast and factual instead of shouting with gradients, glows or badges. Reason: daily bookkeeping tool, not a marketing page.
- **RHYTHM 2 (consistent with a few breaks):** the app shell and ledger tables repeat the same rhythm; the dashboard, auth screen and assistant break it with one lead summary or a split page. Reason: navigation must be predictable, while the dashboard's one decision (what is left this month) deserves a stronger lead.
- **MOTION 2 (short transitions):** raised from 1 on 2026-12-25 at the owner's request. Things that appear move once, for 150-400ms, to show where they came from; Milo makes one gesture per mood. No decorative loops, scroll reveals, staggered cards or counting numbers. Reason: motion explains a change, and a money figure is never shown with a value it does not have.

## Palette

Navy ink, neutral surfaces, one accent the user picks, and fixed colors for money and states. Every value lives in `apps/web/src/styles/index.css`; components only name tokens.

| Role    | Token            | Light          | Dark            | Why                                                                                                             |
| ------- | ---------------- | -------------- | --------------- | --------------------------------------------------------------------------------------------------------------- |
| Ink     | `--navy-950`     | `#172541`      | `#eef2f8`       | Headings and figures. The scale flips so one class works in both modes.                                         |
| Sidebar | `--sidebar-bg`   | `#172541`      | `#0c111a`       | FinMate navy in both modes and for every accent, so the shell stays recognizable.                               |
| Canvas  | `--bg`           | `#f4f6f9`      | `#10151f`       | Near-neutral with a trace of the navy. The earlier warm paper (`#f5f3ee`) clashed with five of the six accents. |
| Card    | `--card`         | `#ffffff`      | `#18202e`       | Writing surface; separated by 1px rules, not shadows.                                                           |
| Accent  | `--primary`      | `--accent-ink` | `--accent-glow` | Primary action, links, selection, focus, information notes.                                                     |
| Income  | `--income`       | `#0b7350`      | `#7fe0bd`       | Money coming in, refunds included.                                                                              |
| Expense | `--expense`      | `#a4451b`      | `#ffb08c`       | Money going out. Terracotta, so ordinary spending never looks like an error.                                    |
| Success | `--success-text` | `#0b7350`      | `#7fe0bd`       | Saved, on track, goal reached.                                                                                  |
| Warning | `--warning-text` | `#8a5a00`      | `#ffd37a`       | Near a limit, needs review.                                                                                     |
| Danger  | `--danger-text`  | `#b4233f`      | `#ffb3c0`       | Errors, over budget, destructive actions.                                                                       |

**Accent presets** (`[data-accent]`, ids in `ACCENT_COLORS`): blue (default), indigo, teal, plum, pink, graphite. A preset sets two values, `--accent-ink` for light and `--accent-glow` for dark; hover, tint and text steps are mixed from them. There is no red, orange or green preset: those belong to danger, expense and income. To add one, add the id to the contract, its CSS block and its label in `AppearanceTab.tsx`, and check 4.5:1 on every surface in both modes.

**Charts** never follow the accent when the color means something: income green, expense terracotta, savings blue, plus a categorical set (terracotta, blue, plum, green, slate) checked for color-blind separation in both modes. A chart with one generic series uses the accent. Charts always carry a legend or direct label.

## Typography

- **Headings, brand wordmark, KPI figures:** `Plus Jakarta Sans` (600/700). Reason: its open geometric numerals keep VND amounts legible and give the product a warmer voice than a default grotesque.
- **Body and dense UI:** `Inter` (400/500/600) at 12.5-15px. Reason: proven Vietnamese diacritic coverage and compact legibility in tables and forms; bundled locally, no third-party font request.
- **Numerals:** `font-variant-numeric: tabular-nums` on every amount, percent, date and table number. Reason: columns must align for scanning.
- **Labels:** sentence case (`Tài chính`, `Giao dịch`), 11-12px medium. No wide-tracked uppercase eyebrows except short table column headers and only at `0.02em` tracking. Reason: uppercase micro-labels were decoration, not hierarchy.

## Layout and shape

- **Shell:** 264px solid navy sidebar; 76px icon rail when collapsed (real toggle button, persisted); mobile opens a 280px drawer from a labeled trigger with Escape to close and focus returned. Reason: navigation is the most-used surface and must work at every width.
- **Content:** max width 1440px, page padding 16/24/32px by breakpoint. Reason: financial tables need room on desktop but must reflow on a phone.
- **Radius hierarchy:** controls 8px, inner blocks 10px, cards 12px, dialogs 16px, true circles only for avatars, dots and progress tracks. Reason: varied radii tell input, card and overlay apart; pill-everything erased that hierarchy.
- **Elevation:** cards sit flat with a 1px hairline rule (the `shadow-card` token resolves to a hairline inset outline). Only overlays (menus, dialogs, toasts, popovers) use `shadow-popover`. Reason: only things that truly float over content should cast a shadow.
- **Surfaces:** flat fills. No gradients, glows, background grids or glass blur. Reason: each was pure decoration with no hierarchy job.
- **Identity motif:** the aged-paper ledger rule: a 1px ink hairline under section headers and an accent tab on the active destination. Repeated across shell and pages so the app belongs to FinMate. The official brand mark and Milo mascot are the only illustrations; no generic sunrise/landscape backdrops. Reason: the motif comes from bookkeeping itself.

## Components

- **Button:** primary is the solid accent with `--primary-foreground` text; secondary is a neutral surface with 1px border; ghost is text/row hover; destructive uses danger tint text with solid danger only in final confirm. 40px desktop / 44px touch. No gradient "brand" variant; `brand` stays as an alias of primary for existing call sites. Reason: one obvious action color.
- **Inputs / selects:** visible label above, 40-44px control, 1px border, accent focus outline, inline helper and error with icon + text. Reason: form clarity and AA contrast.
- **Cards:** only where a distinct module needs grouping. Summary figures on the dashboard share one panel with hairline dividers instead of four floating KPI cards. Reason: fewer boxes, clearer scan.
- **Badges:** only for real state (status, count, budget state, "Sắp ra mắt"), soft semantic tint with text, no decorative dots or glow. Reason: a badge must mark a fact.
- **Icons:** Lucide at 1.75-2px stroke, chosen for relevance (Wallet, Receipt, CalendarDays, MessageCircle for Milo, Mic for voice). No Sparkles/Star/Magic/robot glyphs. Reason: existing icon family already ships with the app; the glyphs must name the content.
- **Charts:** title states the question; legend + table alternative; palette from semantic chart tokens; no gradients or shadows on bars/lines. Reason: charts answer a money question, not decorate space.
- **Emails:** `apps/api/src/common/email-layout.ts` repeats the light tokens by hand (email clients need inline styles): white card, 1px border, 12px radius, ink rule under the heading, 8px button in the default blue accent. No pills, side stripes or shadows. When a token changes in `index.css`, change it there too. Reason: an email should look like the app it opens.
- **Motion:** keyframes live in `styles/index.css`; components only add the class. `prefers-reduced-motion` switches all of it off.
  - Hover, focus and press 120-150ms, disclosure rotation 150ms. Purpose: the control answered.
  - `enter-page` (fade 200ms), `enter-panel` (dialogs rise, 200ms), `enter-popover` (menus drop from their button, 150ms), `enter-message` (toasts and the newest chat message, 200ms). Purpose: show what is new and where it belongs. `enter-page` never moves `<main>`, because dialogs and toasts are fixed inside it.
  - Progress bars and rings fill once in 400ms and slide to a new value in 200ms. Purpose: draw the eye to how much is used.
  - Milo makes one gesture when he appears, chosen by `data-milo-mood`: hop (happy, celebration, saving, travel, encouragement), sway (welcome, love), tilt (thinking), nudge (warning, reminder), breathe (sleeping), droop (sad). Lists and older chat messages pass `still`. Purpose: the mood reads at a glance.
  - Loops run only during active work: spinners, Milo running, the typing dots and the microphone ring.

## Copy and accessibility

- Vietnamese UI, VND `vi-VN`, `Asia/Ho_Chi_Minh`; exact approved copy from `docs/DESIGN_SYSTEM.md` §6.4 retained except where it contained an em dash (replaced with colon, comma or hyphen) or a decorative emoji (removed).
- No em dashes, no emoji in UI copy, no invented statistics, testimonials or claims. Auth side panel lists only shipped capabilities and the real 15 default categories.
- WCAG 2.1 AA: body text ≥ 4.5:1, large text ≥ 3:1, component borders/focus ≥ 3:1. Pointer cursor on every enabled interactive element, not-allowed on disabled; visible 3px focus outline; native elements; labels, alt text and landmarks. `html lang="vi"`, skip link, one `h1`, Escape closes overlays and returns focus.
- Images have width/height or intrinsic class sizing; the landing/auth brand logo sets `fetchpriority="high"` (it is the only above-the-fold image). No third-party scripts in the document head.

## Decisions (R-31)

- **Why this color?** Navy ink on near-neutral surfaces reads as a personal ledger and leaves room for the accent the user picks; money and state colors stay fixed so they keep their meaning.
- **Why this layout?** Persistent sidebar for navigation, one lead summary panel on the dashboard, flat single-column forms in dialogs.
- **Why this typography?** Plus Jakarta Sans figures + Inter dense UI for Vietnamese legibility with tabular numerals.
- **Why this spacing?** 4px scale with structural whitespace and hairline rules instead of boxed sub-panels.
- **Why cards?** Only grouped modules use a flat bordered card; summary metrics share one panel.
- **Why this icon or illustration?** Official FinMate mark and Milo mascot only; Lucide glyphs chosen for the actual label, replacing Sparkles with MessageCircle/Mic.
