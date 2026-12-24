# Debt-Free Tracker: whole-app redesign implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every screen of the user app the approved navy-hero design, in light and dark, without losing any function, and add "Share the app" and an Appearance setting.

**Architecture:** Presentation changes only. New tokens and a few shared components in `packages/ui` carry the look; each screen is then moved onto them, keeping its data hooks, sheets, validation and sync calls. The one new calculation (grouping dues for Home) is a pure function in `packages/core`. No database, API or migration change.

**Tech Stack:** React 18, TypeScript, CSS modules, Vitest, Playwright, axe. No new dependency.

**Spec:** Part 1 of this file (look and layout). Behaviour, copy and validation: `docs/UI_UX_SPEC.md` part A, unchanged. Visual reference and function lists, beside this file in `2026-12-23-app-redesign-assets/`:
`prototype.html` (open in a browser; Light/Dark button top right), `inventory-money.md`, `inventory-other.md`.

**How to use the reference:** the prototype shows layout and hierarchy. It uses sample data and simplified behaviour. Where it and the app's behaviour differ, the app wins. Where it and Part 1 differ, Part 1 wins.

## Global Constraints

- No function, field, validation rule, sheet, feature flag, toast or Undo is removed or changes behaviour. Moving a control is allowed only where Part 1 says so.
- "Mark paid" / "Received" / "Record payment", never "Pay" for debts: the app records payments, it does not make them. ("Pay the shop", "Pay bill" keep today's labels.)
- Colours come from `packages/ui/src/tokens.css` (plus white/navy alpha). Both themes. One lime main action per screen or sheet. Red only for late or danger.
- Every tap target is at least 44×44px. Visible `:focus-visible` ring. Text contrast 4.5:1 (3:1 for 18px bold and larger), except the glass bar, see §1.6.
- Every new string is in `en.json` and `ml.json` and listed in `added-keys.json`. Malayalam drafts need a native reader's check before release.
- Every screen fits at 320px in Malayalam (`e2e/fits.ts`). Names wrap to two lines; button labels do not wrap.
- `prefers-reduced-motion` turns off count-up, slide and fade.
- Keep every `data-testid` and `data-tour` value, every accessible name (`Add`, `Help for this screen`, `Notifications`, …) and every route and hash (`/spend#events`, `#tabs`).
- Existing e2e assertions are not deleted or weakened. A selector may change only where a control moved; note each in `2026-12-23-app-redesign-assets/changed-tests.md` with one line of why. The single agreed weakening is the glass-bar contrast test (Task 1).
- Root is the folder holding `pnpm-workspace.yaml`. The project is not under git today; do the commit steps only if it is by then.

## Review Focus

1. **Seven-digit amounts in a hero or row on a 320px phone in Malayalam:** the amount stays on one line, the name wraps, nothing overlaps. (Task 3, 20)
2. **Theme "Match phone" while the phone switches theme with the app open, and a stored theme on reload:** the app follows at once, and never shows light text on a light card. (Task 14)
3. **Offline:** hero actions, "Mark paid" from Home or Debts, and Share still respond; online-only actions stay disabled with "This needs the internet." (Task 6, 13)
4. **A feature flag off** (Business, Split, Calendar, EMI, Prepay, Invest, Goals, Cards, Payoff, Breakdown, Currency): no empty tile, pill, hero gap or dead link. (Task 6, 8, 13)
5. **Closed or view-only records** (closed project, closed debt, group you left): the new layout shows no action button the old one hid. (Task 9, 11, 12)

---

# Part 1: UI/UX design specification

## 1.1 Principles
1. The number that matters is at the top, large, in a navy hero.
2. One lime action per screen. Secondary actions are grey pills.
3. Lists are rounded white rows with 8px gaps, not tables or boxed panels.
4. Nothing hidden behind sideways scrolling: pills and tabs wrap.
5. Big, few, thumb-reachable: main actions in the lower half or on the row itself.

## 1.2 Colour tokens

New tokens (add to `tokens.css`, each `light-dark(light, dark)`):

| Token | Light | Dark | Use |
|---|---|---|---|
| `--hero` | #0a1233 | #1a2558 | hero and navy cards |
| `--hero-btn` | #1a2558 | #2a3772 | buttons and inner panels on the hero |
| `--hero-ink` | #ffffff | #ffffff | text on the hero |
| `--hero-muted` | #c7cdea | #c7cdea | secondary text on the hero |
| `--sel` | #0a1233 | #4a5bbd | selected pill, segment, day, switch track |
| `--sel-ink` | #ffffff | #ffffff | text on `--sel` |

Kept as they are: `--bg`, `--surf`, `--surf2`, `--ink`, `--muted`, `--line`, `--field-line`, `--acc` #c6f24e, `--acc-ink` #0a1233, `--fill`, `--late`, `--late-soft`, `--warn`, `--ok`, category, card-face, debt, group, bucket and goal colours.

Rules: text on lime is always `--acc-ink`. `--blue` stays for links and focus rings. Selected states move from `--blue` to `--sel`. The prototype's dark shades are within a few steps of the existing tokens; use the tokens.

## 1.3 Type, spacing, shape
Urbanist, with Noto Sans Malayalam fallback (unchanged).

| Role | Size / weight |
|---|---|
| Screen title (hero `h1`) | 22 / 800 (child pages 17 / 800) |
| Hero big number | 34 / 800, tabular (Home safe-to-spend 40) |
| Hero lead and sub line | 13 / 600 (`--hero-muted`); accent sub line 13 / 700 lime |
| Section heading | 15 / 800 |
| Row title / sub | 14 / 800 and 12 / 600 muted |
| Row amount | 14 / 800, tabular, right aligned |
| Pill, chip | 13 / 800 |
| Primary button | 16 / 800 |
| Field label / input | 12 / 700 muted and 16 / 700 (16px stops iOS zoom) |

Phone gutter 16px. Gap between rows 8px, between blocks 12px. Radius: hero `0 0 30px 30px`; rows and cards 18; large cards 22; sheet top 28; icon tile 14; pills and buttons 999. Row padding 10×14, min height 56. Primary button 52px high, secondary 48, row action 44.

## 1.4 Components

| Component | Look and rules |
|---|---|
| **Hero** | Navy block at the top of every signed-in screen. Row 1: back link (child pages) or title; actions at right. Then lead, big number, sub line, optional children (bar, donut, segmented). |
| **Hero actions** (phone) | Three 44px round `--hero-btn` buttons: help, bell (with unread dot and count in its name), add (global add menu). Present on every signed-in screen, so nothing the old header did is lost. |
| **Pills** (sub-tabs, filters) | 44px high, 14px sides, white; selected `--sel`. Wrap onto lines. |
| **Segmented** (2 choices) | `--surf2` track, radius 999; selected half is a white (`--surf`) capsule. |
| **Row** | White card: optional 40px `--surf2` icon tile, title + sub (late part in `--late`), amount, optional action pill. Whole row opens detail; the action does not. |
| **Stat tiles** | 2 or 3 white tiles: label 11, value 18/800, note 11. |
| **Tile grid** | 4 per row: 40px icon tile over a 12/800 label; labels may take two lines. |
| **Meter** | 8px, radius 999, `--surf2` track, `--fill`. On the hero: lime on white 25%. |
| **Lime FAB** | 56px circle, 16px from right, above the bar. Only for the screen's main add. |
| **Sheet** | Bottom sheet, radius 28 top, max 94% height, navy 50% backdrop. Title 18/800 + "Cancel" pill. Body scrolls; the primary button and two-tap delete stay at the bottom. Focus trap, Esc, focus return (unchanged). |
| **Fields** | 44px+ boxes, radius 12, `--field-line` border. Choices up to 8 are pills; longer lists stay `<select>`. Errors under the field in `--late`, announced. |
| **Switch** | 46×28, on = `--sel`, white knob; the whole row toggles. |
| **Buttons** | Primary lime; default `--surf2`; danger `--late-soft` with `--late` text. Two-tap confirm unchanged. |
| **Note / banner** | Slim rounded card; info `--surf2`, warning `--warn` text, announcement as today. |
| **Empty state** | 15/800 heading, one line of help, one lime button, optional grey button. |
| **Toast** | Navy pill in light, light pill in dark, above the bar, with Undo (5s, unchanged). |
| **Loading / error** | Skeletons take the new shapes (hero block + rows). Progress, slow, failed, offline and crash texts unchanged. |
| **Sync tag** | "Waiting to sync" / "Couldn't sync" stays on the row's sub line. |

## 1.5 Header and navigation
- **Phone (≤760px):** `AppHeader` is not shown; each screen's Hero replaces it. Child pages put back + actions on row 1 and the `h1` on row 2 (room for Malayalam at 320px). Signed-out pages use a Hero with the app name and the language button.
- **Desktop (≥761px):** `AppHeader` and top `TabNav` stay. The Hero is a rounded (30px all corners) card in the content column, without help/bell/add. Content column: max 760px for single-column pages; today's two-column pages (Calendar, Savings views) keep two columns, max `--content`.
- Tabs and their order, active-tab rules, feature flags, back behaviour and the tour anchors are unchanged. Offline, sync-problem and memory-only banners sit directly under the hero.

## 1.6 Glass bar (phone)
Light fill white **35%** (65% see-through, set by the owner; today 55%), top shine 8% (today 32%), blur 14px (today 8px), saturate 190% and brightness 1.04 unchanged. Dark values and the no-`backdrop-filter` fallback unchanged. Accepted trade-off: navy labels over a dark card are about 3.2:1. Content has bottom padding so the last row and toast clear the bar and FAB.
(Some newer mockup boards draw the bar more solid; follow this section.)

## 1.7 Motion
Page fade-up 12px, list stagger, hero count-up (existing `Page`, `.ui-stagger`, `useCountUp`); sheet slides up 250ms; pills change colour only. All off with reduced motion.

## 1.8 Screens

**Home `/`** top to bottom:
1. Hero row: avatar (to More) + "Good morning, {name}", actions.
2. Navy card: "Safe to spend today", amount, lime "+ Expense", money-left meter, "₹X left" / "N days to salary, D", "₹X set aside for unpaid bills" when any.
3. "Money" card, tile grid: Cards, Loans, Bills, Savings, Events, Report, Calendar, EMI (flagged ones hidden).
4. One notice strip, "+N more" opens the rest. Priority: announcement, card bill to enter, evening question, salary day, Money Date, shop tabs due, sample data.
5. Overdue card: count and total, three oldest with "Mark paid"/"Received", "See all" (to `/due`), "Includes N investments, ₹X". None: "Nothing overdue · Next: NAME on DATE".
6. Coming up: next three dues within 15 days, "See all".
7. This month: total and daily bars; opens Spending.
8. Debt-free card: month, amount left, meter, % paid, "See plan".
States: no income → card 2 reads "Add your salary to see this" + "Set income". No debts → blocks 1–4, then 5–6 if bills or investments are due, the "No debts yet" card (add first, load sample), 7 if there are spends, money tools.

**Due now `/due`** (new): today's Due now list unchanged (card bills, shop tabs, bills, debts including paid this month, investments), as rows. Hero: back to Home.

**Spending `/spend`**
- Hero: title, month picker pill, donut (Needs/Wants/Saved, spent of income in the middle), legend, inner panel "Safe to spend today".
- Pills: "Funds N", "Shop tabs ₹X", "Events N" open in-page views `#funds`, `#tabs`, `#events` (with "‹ Back").
- Home view: spends grouped by day ("Today", "Yesterday", date), "All spends"; "This month's jars" with "Jars & salary". The period picker, averages and category bars moved from Home sit below the jars.
- FAB "Add expense" opens the existing form in a sheet: amount first, paid-from and category pills, note, date, receipt, event/tab, fund warnings.
- Funds, tabs, events views and the tab page `/spend/tabs/:id` and event page `/spend/events/:id`: hero with that thing's headline number (tab due; event left/spent), rows below, same sheets and export/share.

**Debts `/debts`**
- Hero: "Debts", "Debt-free by" + month, "₹X left to pay", "See plan". Before there are debts: title + the empty state.
- Pills: My debts, Payoff plan, Breakdown, Cards (flags unchanged).
- My debts: Segmented "Overdue ₹X" / "All debts".
  - Overdue: one large card (name, amount, days late, lime "Mark paid", "Not now, show next", "Details"), "Up next" rows, "+N more overdue". Nothing overdue: "Nothing overdue" card with the next due.
  - All debts: the four figures as stat tiles (owed, still due this month, to collect, saved and invested + net worth), payoff chart, type pills + reset, "Sort by", debt rows with card-usage meter and due line (tap expands: Mark paid, Details), closed debts, monthly summary table with Copy, "Your progress" with share image and "include amounts".
- Payoff plan: strategy option cards, extra-per-month slider + box, debt-free result card, chart with legend, comparison table, payoff order.
- Breakdown: by type and by lender as labelled meters; interest-per-month table (red at ≥24%).
- Cards: usage summary with 30% marker, card faces that flip to Pay bill / Edit / Details, "Enter the bill" state, debit "spent this month", "Add a Card".
- Sheets: type chooser, the seven forms, detail with history, payment edit/delete, card bill: §1.4 sheet.

**Rent & bills `/bills`**: hero "Due in the next 30 days" total + "N overdue · ₹X"; groups Overdue, Coming up, Later; row with "Mark paid"; FAB "Add rent or bill"; "Add" and "Pay: {name}" sheets as today (type, frequency pills; paid by for project bills; link).

**Savings `/savings/*`**: hero "‹ More", headline of the current view. Pills: Investments, Goals, Retirement, Compare, Budget (flags).
- Investments: "Estimated value now" + gain; tiles Invested / Each month / Life cover; "Due in the next 30 days" rows with "Mark paid"; grouped rows with value and invested; FAB; all kind, payment and edit sheets.
- Goals: "Saved so far"; tiles; budget-line warning; timeline; goal cards with meter and late warning; FAB "Add goal".
- Retirement: big "need" figure, "Your numbers" fields, shortfall, SIP figures, how-it-works disclosure.
- Compare: discount rate, option cards with cash-flow boxes, winner marked.
- Budget: income field, rule-set option cards, jar rows, "Your split", checks against EMIs.

**Split `/split/*`**: hero "Overall you get back / you owe" + two sides, "+ New group". Segmented People / Groups. People: rows "X owes you"/"You owe X" with "Received"/"Paid" (settle sheet). Groups: totals, group cards, group view with expenses, balances, members, invite, copy summary, leave/delete. FAB "Add shared expense" (amount, who paid, split method).

**Business `/business/*`**: project list (New project; owner/partner, closed). Project hero: "‹ All projects", project switcher, "Profit so far", who owes whom, in/out split bar. Pills (wrap): Overview, Orders, Expenses, Products, Settle up, Reports, Settings. Every block, sheet, invoice builder, statement and report export stays, restyled as rows, tiles and sheets. Wide report tables scroll inside their own box. Invoice, statement, event and share images and PDFs are **not** redesigned.

**More `/more`**: hero "More" + profile card (avatar, name, email, role) → Profile. "Money" tile grid (Add a card, Rent & bills, Savings, Events, Calendar, Report, Money Date, Business). Lime **Share the app** card. "Tools and learning", "Settings" (Reminders, Language, Currency, **Appearance**, Your data, Sync with status, Change password, Install) and "Help" (Help, Admin console) as row lists. "Sign out" with unsynced warning; "Delete my account".
**Share sheet:** message preview, "Only this message is shared. Your money details stay private.", lime "Share on WhatsApp", "Copy link", "More options" (only where the phone has a share menu).

**Profile, Password**: hero with name / password strength; fields; lime Save. **Your data**: actions as pill buttons, two-tap red "Erase all data". **Sync**: one row per problem with its buttons under it.

**Monthly report `/report`**: hero month + "Left over"; month `<select>`; CSV and Print; rows and category meters. Print: hero prints as plain black text; bar, buttons, FAB hidden.
**Money Date**: hero "N of 6 done"; numbered tick circles with "Open"; earlier months. **Calendar**: hero month; previous/next; rounded month grid with today (lime), selected (`--sel`), overdue (`--late-soft`), dots and legend; day rows. Desktop 7:4 columns. **Notifications**: unread count; "Mark all read"; rows with unread dot; "Reminder settings". **Reminders**: switches, day pills, time box, iOS and blocked notices, test, `.ics`.

**Calculators `/emi`, `/prepay`**: hero result; fields; stat tiles; year table. **Free tools `/tools/*`**: pills for the four tools, result in the hero. **Learn**: pills, numbered rows with "Try it", quiz with option buttons and result. **Help**: pills, step rows, guide accordions, FAQ search. **Legal**: plain readable column.

**Sign in, Create account, Verify, Forgot, Set password**: navy hero with app name, heading and lead; language button; fields on `--bg`; lime submit; secondary links as grey pills; install strip; Turnstile area. **Install sheet, tour, boot loader, 404 redirect**: restyled, texts and steps unchanged.

## 1.9 Dark theme and Appearance (new)
Every screen is designed in both. Setting on More → Settings → Appearance: **Match phone** (default), Light, Dark. Kept per device (`localStorage` `dft.theme`), works signed out and offline, no database change. It replaces the "no in-app switch" note in `tokens.css`. *If the owner does not want the setting, drop Task 14: the app keeps following the phone.*

## 1.10 Accessibility and language
One `h1` per screen (the hero's); section headings `h2`; pills and segments expose `aria-pressed`; icon buttons have names; status text is announced (`role="status"`/`alert`); colour is never the only signal (late says "late", paid says "Paid"); charts keep their text alternatives. English and Malayalam on every screen; currency formatting unchanged.

## 1.11 Out of scope
Admin app layout (it only inherits the shared tokens and components, Task 19), PDFs and share images, data, calculations, permissions, notifications content.

---

# Part 2: Build plan

Order: foundations (1–3), Home (4–6), screens (7–18), checks (19–20). Tasks 7–18 are independent of each other once 1–3 are done.

**Shared test helper** (created in Task 0, used by every later spec):
`apps/user/e2e/redesign-helpers.ts`
```ts
export async function signedIn(page: Page, opts?: { sample?: boolean; lang?: 'en' | 'ml'; role?: 'user' | 'admin' }): Promise<FakeSupabase>;
export async function expectHero(page: Page, title: string | RegExp): Promise<void>; // one h1 with that name inside [data-testid="hero"]
export async function expectFits(page: Page): Promise<void>; // layoutProblems(page.locator('#main')) is []
export async function expectNoAxe(page: Page, scheme: 'light' | 'dark'): Promise<void>; // serious/critical = []
```

**Standard screen steps** (tasks 7–18 use them):
- **T1** Write `apps/user/e2e/redesign-<area>.spec.ts` with the assertions listed in the task, plus `expectHero`, `expectFits` at 320px `ml`, and `expectNoAxe` in both schemes.
- **T2** Run `pnpm --filter user e2e e2e/redesign-<area>.spec.ts` → FAIL (no hero).
- **T3** Move the screen's markup and CSS module onto the §1.4 components. Do not edit its hooks, `data.ts`, overlays or validation.
- **T4** Run the new spec, then the area's existing specs → PASS.
- **T5** Tick the area's IDs in the inventory file: open each function once in the running app (`pnpm demo:build`), both themes.
- **T6** Commit `redesign(<area>): …`.

---

### Task 0: Baseline and references
**Files:** Create `apps/user/e2e/redesign-helpers.ts`, `…-assets/baseline.md`, `…-assets/changed-tests.md`.
- [ ] **Step 1:** `pnpm install && pnpm test && pnpm typecheck && pnpm lint && pnpm --filter user e2e`. Write passes and existing failures to `baseline.md`.
- [ ] **Step 2:** Capture screenshots of every route, phone and desktop, light and dark, into `…-assets/before/`.
- [ ] **Step 3:** Write the helper (signature above), taking sign-in from `e2e/a11y.spec.ts`. Run `pnpm typecheck` → passes.
- [ ] **Step 4:** Commit `test: redesign helpers and baseline`.

### Task 1: Tokens and glass bar
**Files:** Modify `packages/ui/src/tokens.css`, `components/TabNav.module.css`, `apps/user/e2e/nav.spec.ts`, `design-system.spec.ts`.
**Produces:** the six tokens of §1.2; `:root[data-theme='light']{color-scheme:light}` and `:root[data-theme='dark']{color-scheme:dark}`.
- [ ] **Step 1:** In `design-system.spec.ts` add: computed `--hero` resolves to `rgb(10, 18, 51)` light and `rgb(26, 37, 88)` dark; setting `data-theme="dark"` under a light system gives a body background of `rgb(10, 18, 51)`. In `nav.spec.ts`: light bar `rgba(255, 255, 255, 0.35)`, dark `rgba(18, 27, 69, 0.34)`, `backdrop-filter` contains `blur(14px)`; lower the light-mode label floor from 4.5 to 3 with a comment that the owner chose it.
- [ ] **Step 2:** `pnpm --filter user e2e e2e/nav.spec.ts e2e/design-system.spec.ts` → FAIL.
- [ ] **Step 3:** Add the tokens and theme rules; change the bar's light fill, shine and blur (both prefixes).
- [ ] **Step 4:** Same command → PASS. Commit `redesign(ui): tokens and glass bar`.

### Task 2: Shared components
**Files:** Modify in `packages/ui/src/components/`: `Button`, `Chips`, `Layout`, `Sheet`, `Form`, `Meter`, `Stats`, `Toast`, `Skeleton`, `DataTable` (`.module.css`, and `.tsx` only where named below); `packages/ui/test/components.test.tsx`; `apps/user/src/gallery/Gallery.tsx`.
**Produces:**
```ts
ChipGroup<T>(props & { variant?: 'pills' | 'segmented' }) // default 'pills'
Row(props & { action?: ReactNode })                       // action clicks don't fire onClick
export function TileGrid(props: { label: string; items: readonly { key: string; icon: IconName; label: string; onClick: () => void }[] }): JSX.Element;
```
- [ ] **Step 1:** Tests: segmented `ChipGroup` renders `role="group"` with `aria-pressed` on exactly the selected option; clicking a `Row` action calls the action once and `onClick` never; `TileGrid` renders one button per item with the label as its name.
- [ ] **Step 2:** `pnpm --filter @dft/ui test` → FAIL.
- [ ] **Step 3:** Implement, and restyle each listed component to §1.3–1.4. Add every variant to the Gallery.
- [ ] **Step 4:** `pnpm --filter @dft/ui test && pnpm --filter user e2e e2e/design-system.spec.ts e2e/forms.spec.ts e2e/layout.spec.ts` → PASS. Check the Gallery by eye in both themes. Commit `redesign(ui): shared components`.

### Task 3: Hero and app frame
**Files:** Create `packages/ui/src/components/Hero.tsx`, `Hero.module.css`, `apps/user/src/app/HeroActions.tsx`, `apps/user/e2e/redesign-frame.spec.ts`; modify `packages/ui/src/index.ts`, `apps/user/src/app/Shell.tsx`, `AppHeader.module.css`, `tour/TourProvider.tsx` (anchor lookup only).
**Produces:**
```ts
export function Hero(props: { title: string; back?: { href: string; label: string }; lead?: ReactNode; big?: ReactNode; sub?: ReactNode; actions?: ReactNode; start?: ReactNode /* replaces the title on Home */; children?: ReactNode; linkComponent?: ComponentType<TabLinkProps> }): JSX.Element; // data-testid="hero", renders the h1
export function HeroActions(): JSX.Element; // help, bell, add; renders nothing ≥761px
```
- [ ] **Step 1:** Tests on `/data`: phone has no `banner` app header, has one `h1` "Your data" in the hero, and buttons `Add`, `Help for this screen`, link `Notifications`; `Add` opens the add menu; help goes to the matching guide. Desktop has the app header and top tabs and no hero actions. At 320px `ml` the hero with a back link fits. `data-tour="add"` and `"help"` are visible elements at both sizes.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Build `Hero` and `HeroActions`; hide `AppHeader` under 761px; move banners below the hero (a `banners` context the Hero renders after itself). Until a screen has its hero, the Shell shows a fallback Hero with the route's title so actions never disappear.
- [ ] **Step 4:** Run the new spec plus `nav.spec.ts tour.spec.ts help.spec.ts notifications.spec.ts` → PASS. Commit `redesign(app): hero header`.

### Task 4: Group the dues (core)
**Files:** Create `packages/core/src/dueboard.ts`, `packages/core/test/dueboard.test.ts`; modify `packages/core/src/index.ts`.
**Produces:**
```ts
export interface DueItem { kind: 'debt' | 'bill' | 'invest'; id: string; key: string; name: string; date: Date; amount: number; daysLate: number }
export interface DueBoard { overdue: DueItem[]; overdueTotal: number; invest: { count: number; total: number }; coming: DueItem[] }
export function dueBoard(input: { debts: readonly Debt[]; bills: readonly { id: string; name: string; amount: number; due: ISODate }[]; investments: readonly Investment[]; today: Date; days?: number /* 15 */ }): DueBoard;
```
`key` is the investment due key, else `id`. Debts from `owedDebts` + `dueInfo`, investments from `investmentDueRows`, paid excluded. `overdue` sorts by `daysLate` descending then name; `coming` holds `today ≤ date ≤ today+days` by date then name; `invest` counts overdue investments.
- [ ] **Step 1:** Tests, today = 23 Dec 2026: a bill due 10 Dec of 5000, a debt due 12 Dec of 990 and an investment overdue of 2000 give that order, `overdueTotal === 7990`, `invest` `{count:1,total:2000}`; a bill due 23 Dec is in `coming` only; bills due 7 and 8 Jan 2027: only the first is coming; equal lateness sorts by name; empty input gives empty arrays and zeros.
- [ ] **Step 2:** `pnpm --filter @dft/core test dueboard` → FAIL. **Step 3:** Implement. **Step 4:** → PASS. Commit `feat(core): dueBoard`.

### Task 5: `/due` page
**Files:** Create `apps/user/src/home/DuePage.tsx`; modify `Routes.tsx`, `app/Shell.tsx` (Home tab current on `/due`), `e2e/recurring.spec.ts`, `e2e/home.spec.ts`.
**Produces:** `export function DuePage()`, route `/due`.
- [ ] **Step 1:** Point the two "Due now" tests at `/due`; add: Home tab has `aria-current="page"` there.
- [ ] **Step 2:** Run → FAIL (redirects to `/`).
- [ ] **Step 3:** Move Home's Due now section unchanged into `DuePage` with `Hero title={t('hm_due')}`.
- [ ] **Step 4:** → PASS. Commit `redesign(home): due now page`.

### Task 6: Home
**Files:** Create in `apps/user/src/home/`: `SafeHero.tsx`, `MoneyGrid.tsx`, `NoticeStrip.tsx`, `OverdueCard.tsx`, `ComingUp.tsx`, `MonthCard.tsx`, `DebtFreeCard.tsx`, `apps/user/e2e/redesign-home.spec.ts`; modify `Home.tsx`, `home.module.css`, `QuickTools.tsx`, `habits/Banners.tsx`, i18n files.
**Consumes:** `dueBoard`, `Hero`, `HeroActions`, `TileGrid`, `Row.action`.
**Produces:** `MoneyGrid()`, `NoticeStrip({ items }: { items: { id: string; node: ReactNode }[] })`, `OverdueCard({ board }: { board: DueBoard })`, `ComingUp({ board })`.
- [ ] **Step 1:** Assert: block order of §1.8 by headings; `safe-card` and `data-tour="debtfree"` present; overdue card shows 3 rows and the total; "Mark paid" removes the row and Undo returns it, also offline; "See all" → `/due`; with `emi` and `calendar` off those tiles are absent; no income shows "Set income"; new user shows "Add first debt" and "Load sample data"; only one notice visible with "+1 more" when two apply.
- [ ] **Step 2:** → FAIL. **Step 3:** Build the components; `MonthCard` reuses `MonthlySpend`'s data, the dropdown and category bars move to Task 7. **Step 4:** Run with `home.spec.ts habits.spec.ts tour.spec.ts empty.spec.ts recurring.spec.ts` → PASS. Commit `redesign(home): hub`.

### Task 7: Spending
**Files:** `spend/SpendPage.tsx`, `SpendForm.tsx`, `SpendSheet.tsx`, `Tabs.tsx`, `TabPage.tsx`, `TabSheets.tsx`, `Events.tsx`, `EventPage.tsx`, `EventSheet.tsx`, `FundSheet.tsx`, `spend.module.css`; create `spend/SpendDonut.tsx`.
**Produces:** `SpendDonut({ parts: { label: string; value: number; color: string }[]; total: number; income: number | null })`.
Assertions (T1): donut has a text alternative naming each part; pills change the URL to `#funds`, `#tabs`, `#events`, and Back returns; `?show=tabs` and `#events` still open those views; FAB opens the expense form with the amount focused; spends are grouped under "Today"; period dropdown and category bars are on this page. Existing: `spend-fab`, `spend-edit`, `tabs`, `events`, `events-fake`. Steps T1–T6.

### Task 8: Debts
**Files:** `debts/DebtsPage.tsx`, `MyDebts.tsx`, `PlanOverview.tsx`, `PlanView.tsx`, `BreakdownView.tsx`, `CardsView.tsx`, `DebtSheets.tsx`, `CardBillSheet.tsx`, `text.tsx`, `habits/Progress.tsx`, `debts.module.css`; create `debts/OverdueFocus.tsx`.
**Produces:** `OverdueFocus({ items, onMarkPaid, onDetails }: { items: MonthRow[]; onMarkPaid: (d: DebtRecord) => void; onDetails: (id: string) => void })`; index of the shown item is local state.
Assertions: Overdue segment is default when something is overdue, All otherwise; "Not now, show next" cycles and wraps without recording anything; "Mark paid" calls the same action (toast with Undo); every DB/PL/BR/CD item of `inventory-money.md` reachable; with `payoff`, `breakdown`, `cards` off the pills are gone. `data-tour="debts"` stays on the list. Existing: `debts`, `cards`, `forms`, `offline-sync`. Steps T1–T6.

### Task 9: Rent & bills
**Files:** `bills/BillList.tsx`, `BillSheet.tsx`; create `bills/bills.module.css`.
Assertions: hero total equals the sum of listed bills due within 30 days, overdue included; groups in order; "Mark paid" opens the pay sheet; project bill shows "Paid by"; closed project row has no "Mark paid"; empty state text of UI_UX_SPEC. Existing: `recurring`, `business-bills`. Steps T1–T6.

### Task 10: Savings
**Files:** `savings/SavingsPage.tsx`, the five `*View.tsx`, `SavingsSheets.tsx`, `savings.module.css`.
Assertions: each view's hero number equals the figure it showed before; pills wrap with the active one visible at 320px; flags `invest`/`goals` hide their pills; all sheets open. Existing: `savings`, `forms`, `layout`, `tools`. Steps T1–T6.

### Task 11: Split
**Files:** `split/SplitPage.tsx`, `SplitSheets.tsx`, `split.module.css`.
Assertions: hero overall matches the sum of People rows; Segmented switches People/Groups; "Received"/"Paid" open settle; a group you left shows no actions; FAB adds an expense. Existing: `split`, `offline-shared`. Steps T1–T6.

### Task 12: Business
**Files:** `business/BusinessPage.tsx`, `sheets.tsx`, `InvoiceBuilder.tsx`, `Reports.tsx`, `Statements.tsx`, `DrawerItem.tsx`, `business.module.css`, `statements.module.css`.
Split `BusinessPage.tsx` (1290 lines) as you go into one file per tab under `business/views/`, moving code without changing it.
Assertions: seven pills, all visible at 390px without sideways scroll; `bz-*`, `report-*`, `kpi-*`, `bill-left` test ids still present; a partner sees no owner-only actions; a closed project is read-only; report tables scroll inside their box while the page does not. Existing: all `business-*`, `offline-business`, `others`. Steps T1–T6, one commit per tab.

### Task 13: More and Share the app
**Files:** `more/MorePage.tsx`, `MorePage.module.css`, `DrawerSheets.tsx`; create `more/ShareSheet.tsx`, `lib/share.ts`, `lib/share.test.ts`, `e2e/redesign-more.spec.ts`; i18n files.
**Produces:**
```ts
export function appShareUrl(origin: string, base: string, override?: string): string; // override || new URL(base, origin).href
export function whatsappUrl(text: string): string;                                   // 'https://wa.me/?text=' + encodeURIComponent(text)
export function ShareSheet(props: { open: boolean; onClose: () => void }): JSX.Element;
```
`override` is `import.meta.env.VITE_SHARE_URL` (add to `.env.example`). Copy uses `copyOrShow`; "More options" renders only when `navigator.share` exists.

| key | English |
|---|---|
| `rd_share_h` | Share the app |
| `rd_share_s` | Invite friends and family to try it |
| `rd_share_msg` | I track my debts and spends with Debt-Free Tracker. Try it: {url} |
| `rd_share_private` | Only this message is shared. Your money details stay private. |
| `rd_share_wa` | Share on WhatsApp |
| `rd_share_copy` | Copy link |
| `rd_share_copied` | Link copied |
| `rd_share_more` | More options |

- [ ] **Step 1:** Unit: `appShareUrl('https://x.in','/app/')` is `https://x.in/app/`; override wins; `whatsappUrl('a b&c')` ends `a%20b%26c`. E2e: every row of today's More page present; Share card opens the sheet; the message holds the app's address and no name, email or amount; "Copy link" puts the address on the clipboard and says "Link copied"; works offline.
- [ ] **Step 2:** → FAIL. **Step 3:** Implement. **Step 4:** Run with `more.spec.ts more-items.spec.ts nav.spec.ts` → PASS. Commit `feat(user): share the app; redesign More`.

### Task 14: Appearance
**Files:** Create `apps/user/src/lib/theme.ts`, `theme.test.ts`, `more/ThemeSwitch.tsx`, `e2e/redesign-theme.spec.ts`; modify `main.tsx`, `more/MorePage.tsx`, `index.html`, `tokens.css` header comment, i18n.
**Produces:** `export type Theme = 'system' | 'light' | 'dark'; export function readTheme(): Theme; export function applyTheme(t: Theme): void;` — stores `dft.theme`, sets or removes `data-theme` on `<html>`, updates `meta[name=theme-color]` (`#0a1233`, or `#1a2558` when dark).
Keys: `rd_theme` "Appearance", `rd_theme_system` "Match phone", `rd_theme_light` "Light", `rd_theme_dark` "Dark".
- [ ] **Step 1:** Unit: unknown or unreadable storage gives `'system'`; `applyTheme('system')` removes the attribute. E2e: choose Dark under a light system → dark body, survives reload and sign-out; "Match phone" follows `emulateMedia` changes without reload.
- [ ] **Step 2:** → FAIL. **Step 3:** Implement; call `applyTheme(readTheme())` first thing in `main.tsx` (no inline script, the site's CSP forbids it); in `index.html` keep the media query for the few moments before. **Step 4:** → PASS. Commit `feat(user): appearance setting`.

### Task 15: Profile, Password, Your data, Sync
**Files:** `more/ProfilePage.tsx`, `PasswordPage.tsx`, `DataPage.tsx`, `sync/SyncPage.tsx`, `SyncTag.tsx`, `auth/PasswordField.tsx`, `more.module.css`.
Assertions: email disabled offline with its reason; two-tap erase; sync rows keep their reason and buttons; empty "Everything is synced." Existing: `your-data`, `states-*`, `sync-problems`, `offline-sync`. Steps T1–T6.

### Task 16: Report, Money Date, Calendar, Notifications, Reminders
**Files:** `report/ReportPage.tsx`, `report.module.css`, `habits/MoneyDatePage.tsx`, `calendar/CalendarPage.tsx`, `calendar.module.css`, `notifications/*`, `more/RemindersPage.tsx`.
Assertions: `rp-*` test ids; under `emulateMedia({media:'print'})` the bar, hero actions and buttons are hidden and hero text is dark; calendar days have accessible names with the date and due count; unread dot plus text; switches are `role="switch"`. Existing: `report`, `habits`, `notifications`, `reminders`, `home` (calendar). Steps T1–T6.

### Task 17: Calculators, Tools, Learn, Help, Legal
**Files:** `more/Calculators.tsx`, `tools/ToolsPage.tsx`, `SalaryJars.tsx`, `learn/LearnPage.tsx`, `help/HelpPage.tsx`, `legal/LegalPage.tsx` and their CSS.
Assertions: signed out, each page has a hero with "Sign in" and the language button and no tab bar; signed in, tabs stay; link parameters still prefill tools; quiz timer and share still work; FAQ search unchanged. Existing: `tools`, `help`, `habits`. Also update `help/guides.ts` and `hg_*` texts where they describe the old layout (Home's four blocks, where "+" is), and `help-copy.test.ts` to the new order. Steps T1–T6.

### Task 18: Auth, install, tour, app states
**Files:** `auth/*.tsx`, `auth.module.css`, `app/Install.tsx`, `install.module.css`, `tour/*`, `lib/Loader.tsx`, `loader.module.css`, `app/SwUpdates.tsx`, `index.html` (boot skeleton in the hero shape).
Assertions: every field, error text and link of UI_UX_SPEC auth screens; tour still has six stops with its card fully on screen at 390×844 and 320×568; loader slow/failed/offline texts unchanged. Existing: `auth`, `tour`, `pwa`, `states-*`, `speed`. Steps T1–T6.

### Task 19: Admin app check
**Files:** `apps/admin/src/admin.module.css` only if broken.
- [ ] **Step 1:** `pnpm --filter admin e2e` (and `pnpm --filter admin build`) → PASS.
- [ ] **Step 2:** Screenshot sign-in, dashboard, features, users, user detail in both themes; fix only unreadable or overlapping parts. Commit `redesign(admin): follow shared tokens`.

### Task 20: Whole-app verification
**Files:** Modify `e2e/a11y.spec.ts`, `fit-sweep.spec.ts`; `docs/UI_UX_SPEC.md` part B; create `…-assets/checked.md`.
- [ ] **Step 1:** Extend `a11y.spec.ts` to run every route in light and dark; add `/due`, `/bills`, `/more`, `/profile`, `/help`, `/learn`. Extend the fit sweep to `/due /bills /more /savings /profile /report /calendar /help` at 320 and 390, both languages.
- [ ] **Step 2:** `pnpm test && pnpm typecheck && pnpm lint && pnpm format:check && pnpm --filter user e2e && pnpm --filter user build && pnpm demo:build` → all pass, or only the failures already in `baseline.md`.
- [ ] **Step 3:** Walk both inventory files row by row in the demo build; record ID → pass/fail in `checked.md`. Every ID passes.
- [ ] **Step 4:** Screenshots of every route, both themes, phone and desktop, next to `before/`; review with the owner.
- [ ] **Step 5:** On a real phone (Android Chrome and an installed iPhone app): safe areas, keyboard over sheets, glass bar, share menu, theme colour.
- [ ] **Step 6:** Rewrite `UI_UX_SPEC.md` part B from Part 1 of this plan. Commit `docs: redesign spec`.

---

## Decisions this plan makes that the mockups did not (change any before building)
1. Help, bell and add appear on every phone screen's hero, because the old header offered them everywhere.
2. Child pages put their title on a second line.
3. Desktop keeps the current header and tabs; only the hero and content are restyled. Desktop was never mocked up.
4. Dark theme uses the app's existing dark tokens plus the six new ones, and keeps lime progress bars.
5. Appearance is saved per device, not to the account.
6. The share link is the app's own address unless `VITE_SHARE_URL` is set.
7. Business tabs wrap to two lines.
