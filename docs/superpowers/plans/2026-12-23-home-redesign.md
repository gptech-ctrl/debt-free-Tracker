# Debt-Free Tracker: Home redesign

Part 1 is the design. Part 2 is the build plan.

---

## Part 1: Design

Date: 23 Dec 2026. Layout approved by the owner ("yes, the layout works"), with their rearrangements.
Boards: https://claude.ai/artifact/BpgRi2wm7Lhjy5c5TTkyKv (top row, "D").

### Why
Today "Due now" is one list of about 14 rows, nothing totals what is overdue, and the debt-free
date sits about four screens down.

### Home, top to bottom
| # | Block | What it holds |
|---|---|---|
| 1 | Header | As now (app header). |
| 2 | Safe to spend | Navy card: today's amount, lime "+ Expense", a bar of money left, "₹X left", "N days to salary, D". Keeps "₹X set aside for unpaid bills" when there are any. |
| 3 | Money | Icon grid, 4 per row: Cards, Loans, Bills, Savings, Events, Report, Calendar, EMI. |
| 4 | Notice strip | One slim notice, "+N more" opens the rest. |
| 5 | Overdue | Count and total, three oldest rows with Mark paid, "See all", "Includes N investments, ₹X". |
| 6 | Coming up | The next three dues within 15 days, "See all". |
| 7 | This month | Month total and daily bars. Tapping it opens Spending. |
| 8 | Debt-free | "You can be debt-free by", month, amount left, bar, % paid off, "See plan". Opens Debts. |

Notice priority: announcement, card bill to enter, evening question, salary day, Money Date,
shop tabs due, sample data.

### States
- **No income set:** block 2 says "Add your salary to see this" with "Set income" (to /savings/budget).
- **Nothing overdue:** block 5 is a small card: "Nothing overdue", "Next: NAME on DATE" (no second line if nothing is coming).
- **No debts:** blocks 2 to 4, then 5 and 6 only if bills or investments have dues, then today's "No debts yet" card, block 7 if there are spends, then Money tools.
- **Dark mode:** existing tokens.

### Where things move (nothing is removed)
- The full Due now list (including paid this month) and the shop tabs card move to a new page, **/due**.
- The period dropdown, averages and category bars of Monthly expenditure move to **Spending**.
- The strategy line of the debt-free card stays on Debts only.

### Grid destinations
Cards /debts/cards (cards feature), Loans /debts, Bills /bills, Savings /savings,
Events /spend#events, Report /report, Calendar /calendar (calendar feature), EMI /emi (emi feature).
A switched-off feature hides its icon.

### Glass bar (phones, 760px and under)
| | Today | New |
|---|---|---|
| Light fill | white 55% (45% see-through) | white 35% (**65% see-through**, set by the owner) |
| Dark fill | navy 34% (66% see-through) | unchanged |
| Light top shine | 32% | 8% |
| Blur | 8px | 14px |

**Known trade-off, accepted by the owner:** phone labels are navy. Over a dark card their contrast
is about 3.2:1, below the 4.5:1 usually required for small text. Over light backgrounds they stay
clear. The app's readability test is changed to match (see the plan).
Desktop top tabs do not change.

### Not changing
Data, calculations other than the grouping above, database, tabs and their order, the + menu.

### Choices made for the owner (change any)
- The new page is called "Due now" and is reached from "See all".
- Money tools stays at the bottom of the new-user screen only, as today.
- "You can be debt-free by" keeps its current wording (the board says "Debt-free by").
- Malayalam strings for the new labels need a native reader's check.

---

## Part 2: Build plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild Home as a hub with overdue and coming-up summaries, and make the phone bar more see-through.

**Architecture:** One pure function in core groups dues; Home becomes small components under `apps/user/src/home/`. The current Due now section moves unchanged to a new `/due` page.

**Tech Stack:** React 18, TypeScript, CSS modules, Vitest, Playwright. No new dependency, request or migration.

**Spec:** Part 1 of this file.

### Global Constraints
- Only tokens from `packages/ui/src/tokens.css` plus white/navy alpha. Light and dark.
- Buttons say "Mark paid", never "Pay": the app records payments.
- Every new string is in `en.json` and `ml.json`, and listed in `added-keys.json`.
- Fits at 320px in Malayalam. Works offline from already loaded data.
- Keep `data-testid="safe-card"`, `data-tour="debtfree"`, `data-testid="card-bills"`, `data-testid="home-tools"`.
- Root: the folder holding `pnpm-workspace.yaml`. Before Task 1, run `pnpm install && pnpm test && pnpm typecheck && pnpm lint` and `pnpm --filter user e2e`; record what already fails.
- Commit steps apply if the project is under git.

### Review Focus
1. A debt, bill and investment all overdue the same number of days: order is stable (by name), total counts each once.
2. A due dated today: it is in Coming up, not Overdue.
3. 320px, Malayalam, a 7-digit overdue total: amount and "See all" do not overlap.
4. Offline "Mark paid" from the Overdue card: the row leaves at once and returns on Undo.
5. The lime "+ Expense" button scrolling under the dark bar: labels stay readable by eye (no test covers this; check by screenshot).

---

### Task 1: Group the dues
**Files:** Create `packages/core/src/dueboard.ts`, `packages/core/test/dueboard.test.ts`; modify `packages/core/src/index.ts`.

**Interfaces produced:**
```ts
export interface DueItem { kind: 'debt' | 'bill' | 'invest'; id: string; key: string; name: string; date: Date; amount: number; daysLate: number }
export interface DueBoard { overdue: DueItem[]; overdueTotal: number; invest: { count: number; total: number }; coming: DueItem[] }
export function dueBoard(input: {
  debts: readonly Debt[];
  bills: readonly { id: string; name: string; amount: number; due: ISODate }[];
  investments: readonly Investment[];
  today: Date;
  days?: number; // default 15
}): DueBoard
```
`key` is the investment due key, or `id` for debts and bills. Debts come from `owedDebts` + `dueInfo` (paid ones excluded); investments from `investmentDueRows` (paid excluded). `overdue` sorts by `daysLate` descending then name; `coming` holds `today <= date <= today+days`, by date then name. `invest` counts overdue investments only.

- [ ] **Step 1:** Write tests, today = 23 Dec 2026:
  - `totals overdue across kinds`: a bill due 2026-12-10 of 5000, a lump debt due 2026-12-12 of balance 990, a monthly investment with an unpaid due this month before today of 2000 → names in that date order, `overdueTotal === 7990`, `invest` equals `{ count: 1, total: 2000 }`.
  - `today is coming, not overdue`: a bill due 2026-12-23 → in `coming`, `overdue` empty.
  - `window is 15 days`: bills due 2027-01-07 and 2027-01-08 → only the first is in `coming`.
  - `same lateness sorts by name`.
  - `empty input` → empty arrays and zeros.
- [ ] **Step 2:** `pnpm --filter @dft/core test dueboard` → FAIL (module missing).
- [ ] **Step 3:** Implement and export.
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** Commit `feat(core): group dues into overdue and coming up`.

### Task 2: Glass bar
**Files:** Modify `packages/ui/src/components/TabNav.module.css` (the `max-width: 760px` block), `apps/user/e2e/nav.spec.ts`.

- [ ] **Step 1:** In `on phones the bar floats as a glass pill…` add: under `emulateMedia({ colorScheme: 'light' })` the bar's background is `rgba(255, 255, 255, 0.35)`; under `'dark'` it is `rgba(18, 27, 69, 0.34)`; `backdrop-filter` contains `blur(14px)`. In `on phones in light mode the labels stay readable over a dark card`, lower the floor from 4.5 to 3 and comment that the owner chose 65% see-through over 4.5:1.
- [ ] **Step 2:** `pnpm --filter user e2e e2e/nav.spec.ts` → FAIL on 0.55 and blur(8px).
- [ ] **Step 3:** Light fill 0.35, light shine 0.08, blur 14px (both prefixes). Dark values and the `@supports` fallback stay.
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** Commit `style(ui): more see-through phone bar`.

### Task 3: The /due page
**Files:** Create `apps/user/src/home/DuePage.tsx`; modify `apps/user/src/Routes.tsx`, `apps/user/src/app/Shell.tsx`, `apps/user/e2e/recurring.spec.ts`, `apps/user/e2e/home.spec.ts`.

**Interfaces produced:** `export function DuePage()`; route `/due`; the Home tab is current on it.

- [ ] **Step 1:** Change the Due now tests (`recurring.spec.ts` "Home: Due now has my late bills…", `home.spec.ts` "an unpaid bill counts at once…") to `page.goto('/due')` before using the `Due now` region; assertions on Home's safe card and graph go back to `/` first. Add: on `/due` the Menu link "Home" has `aria-current="page"`.
- [ ] **Step 2:** Run both specs → FAIL (route redirects to `/`).
- [ ] **Step 3:** Move Home's "Due now" section (CardBills, OpenTabsCard, bills, debt rows, investment rows, "all clear") into `DuePage`, with `PageTitle` `t('hm_due')` labelling the region. Behaviour unchanged. Home keeps its copy until Task 6.
- [ ] **Step 4:** Run both specs → PASS.
- [ ] **Step 5:** Commit `feat(user): due now page`.

### Task 4: Safe card and Money grid
**Files:** Create `apps/user/src/home/SafeHero.tsx`, `MoneyGrid.tsx`, `apps/user/e2e/home-hub.spec.ts`; modify `home.module.css`, `en.json`, `ml.json`, `added-keys.json`.

**Interfaces produced:** `SafeHero()`, `MoneyGrid()`, both no props. `SafeHero` uses `useSafeToSpend()`; Spending keeps `SafeCard`.

- `SafeHero`: bar value = `left / (budget.needs + budget.wants)`, clamped 0..1, 0 when the divisor is 0. Link to `/spend`, text `+ {hm_expense}`, `aria-label` `t('sp_add')`. When `useSpendBudget()` is loaded and `income <= 0`: heading `sp_safe_h`, `hm_need_income`, button `hm_set_income` to `/savings/budget`.
- `MoneyGrid`: `<section aria-labelledby>` with the eight links and feature flags from the spec, existing `Icon` names (`card`, `loan`, `receipt`, `savings`, `goal`, `prepay`, `calendar`, `emi`), 4 columns, 44px minimum targets.

| key | en | ml |
|---|---|---|
| hm_expense | Expense | ചെലവ് |
| hm_left | {x} left | {x} ബാക്കി |
| hm_to_salary | {n} days to salary, {d} | ശമ്പളത്തിന് {n} ദിവസം, {d} |
| hm_need_income | Add your salary to see this | ഇത് കാണാൻ ശമ്പളം ചേർക്കൂ |
| hm_set_income | Set income | വരുമാനം ചേർക്കൂ |
| hm_money | Money | പണം |
| hm_g_cards | Cards | കാർഡുകൾ |
| hm_g_loans | Loans | വായ്പകൾ |
| hm_g_bills | Bills | ബില്ലുകൾ |
| hm_g_savings | Savings | സമ്പാദ്യം |
| hm_g_events | Events | പരിപാടികൾ |
| hm_g_report | Report | റിപ്പോർട്ട് |
| hm_g_cal | Calendar | കലണ്ടർ |
| hm_g_emi | EMI | EMI |

- [ ] **Step 1:** Tests in `home-hub.spec.ts` (sign-in helper as in `home.spec.ts`): with income 60000, `safe-card` contains "days to salary" and its link "Add an expense" goes to `/spend`; without income it shows "Set income" leading to `/savings/budget`; the region "Money" has 8 links and "Events" goes to `/spend#events`.
- [ ] **Step 2:** `pnpm --filter user e2e e2e/home-hub.spec.ts` → FAIL.
- [ ] **Step 3:** Build both components and mount them at the top of `Home` in place of `SafeCard`, in both branches. Update `habits.spec.ts`/`tabs.spec.ts` only if the link name or card text they read changed.
- [ ] **Step 4:** `pnpm --filter user e2e e2e/home-hub.spec.ts e2e/habits.spec.ts e2e/tabs.spec.ts` and `pnpm --filter @dft/i18n test` → PASS.
- [ ] **Step 5:** Commit `feat(user): safe-to-spend card and money grid`.

### Task 5: Notice strip
**Files:** Create `apps/user/src/home/NoticeStrip.tsx`; modify `habits/Banners.tsx`, `home/CardBills.tsx`, `home.module.css`, i18n files, `home-hub.spec.ts`, and the specs that read Home banners (`home.spec.ts`, `habits.spec.ts`, `cards.spec.ts`, `tabs.spec.ts`).

**Interfaces produced:** `NoticeStrip({ sample }: { sample: boolean })`. Builds `{ id: string; node: ReactNode }[]` in the spec's priority order, shows the first, and a button `hm_more_n` ("+{n} more" / "+{n} കൂടി") with `aria-expanded` shows all. Renders nothing when empty.

Turn the show/hide conditions of `HabitBanners`, `EveningBanner` and `CardBills` into hooks in the same files so the strip can count them; keep their text and actions. Shop tabs is one line, `hm_tabs_due` ("Shop tabs: {x} due" / "കടയിലെ പറ്റ്: {x} കൊടുക്കാൻ"), linking to `/spend#tabs`.

- [ ] **Step 1:** Test: with an announcement and sample data only the announcement shows; "+1 more" reveals "This is sample data" and "Clear samples" works.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement and mount under `MoneyGrid`; remove the separate banners from `Home`.
- [ ] **Step 4:** Update the listed specs to open "+N more" where needed; run them → PASS.
- [ ] **Step 5:** Commit `feat(user): one notice strip on Home`.

### Task 6: Overdue, Coming up, compact month and debt-free
**Files:** Create `apps/user/src/home/OverdueCard.tsx`, `ComingUp.tsx`, `MonthGlance.tsx`, `DebtFreeCard.tsx`; modify `Home.tsx`, `MonthlySpend.tsx`, `spend/SpendPage.tsx`, `home.module.css`, i18n files, `home.spec.ts`, `help-copy.test.ts`, `recurring.spec.ts`.

**Interfaces consumed:** `dueBoard` (Task 1), `/due` (Task 3).
**Interfaces produced:** `OverdueCard({ board }: { board: DueBoard })`, `ComingUp({ board })`, `MonthGlance()`, `DebtFreeCard()`.

- `OverdueCard`: `hm_od_n` ("{n} overdue" / "{n} കാലാവധി കഴിഞ്ഞു"), total, first 3 of `board.overdue`, link `see_all` ("See all" / "എല്ലാം കാണുക") to `/due`, `hm_incl_inv` ("Includes {n} investments, {x}" / "{n} നിക്ഷേപങ്ങൾ ഉൾപ്പെടെ, {x}") when `invest.count`. Mark paid: debt `actions.markPaid`, bill opens `PayBillSheet`, investment `payInv(x, key)`. Empty: `hm_od_none` ("Nothing overdue" / "കാലാവധി കഴിഞ്ഞതൊന്നുമില്ല") and `hm_next` ("Next: {name} on {d}" / "അടുത്തത്: {name}, {d}").
- `ComingUp`: `hm_coming` ("Coming up" / "വരാനിരിക്കുന്നവ"), first 3 of `board.coming`, "See all"; hidden when empty.
- `MonthGlance`: heading `hm_spent_h`, the month total and this month's daily `VBars`, the whole card a link to `/spend`; same hide rule as `MonthlySpend`. `MonthlySpend` moves to `SpendPage`, below the jars.
- `DebtFreeCard`: `free_by`, month, `hm_owed_left` ("{x} left" / "{x} ബാക്കി"), `Meter`, `hm_pct`, `hm_see_plan` ("See plan" / "പ്ലാൻ കാണുക"); links to `/debts`; `free_never` as now.
- Investments are left out of `dueBoard` when `features.invest` is off.

- [ ] **Step 1:** Rewrite the order test in `home.spec.ts` to the spec's order (safe card, Money, Overdue, Coming up, monthly heading, debt-free). Add: with sample data the Overdue card shows 3 "Mark paid" buttons and "See all" opens `/due`; with nothing late it shows "Nothing overdue". Move the four `monthly graph:` period/layout tests to run on `/spend`. In `help-copy.test.ts` expect `[d.sp_add, d.hm_money, d.hm_due]` in order, still 4 lines.
- [ ] **Step 2:** Run `home.spec.ts` and the i18n tests → FAIL.
- [ ] **Step 3:** Build the four cards; `Home.tsx` becomes composition only, in the spec's order, including the no-debts order. Set `hg_home_s` to these four lines (and Malayalam equivalents):
  "Safe to spend today is at the top; tap Add an expense to log spending in two taps.\nMoney opens your cards, loans, bills, savings, events, reports, calendar and EMI calculator.\nDue now is summed up as Overdue and Coming up; tap See all for every payment.\nThe month chart and the debt-free card are below; tap them for Spending and your plan."
- [ ] **Step 4:** `pnpm test && pnpm typecheck && pnpm lint && pnpm --filter user e2e` → no failures beyond the baseline.
- [ ] **Step 5:** Screenshot Home at 390px and 320px, light, dark and Malayalam, and compare with the boards.
- [ ] **Step 6:** Commit `feat(user): new Home`.
