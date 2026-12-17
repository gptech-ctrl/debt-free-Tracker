# Card bills, paid-from, quick expense, monthly report Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Spends record what paid for them; credit cards carry bank and statement day and prompt for each month's bill; "Add expense" is one tap from every screen; a monthly report with CSV/print.

**Architecture:** One migration adds `debts.statement_day`, `debts.last_bill_on`, `expenses.paid_with`. Pure maths in `@dft/core` (`cardBillDue`, `cardSpendTotal`, `monthlyReport`, `statement` reminder kind); mappers/forms in `@dft/api`; screens in `apps/user`.

**Tech Stack:** Postgres/Supabase migrations + SQL tests, TypeScript, React 18, TanStack Query, vitest, Playwright with FakeSupabase.

**Spec:** `docs/superpowers/specs/2026-12-17-cards-spending-report-design.md`

## Global Constraints

- Card spends **never** change a card's balance; only "Enter bill" does.
- `paid_with` null means "Savings / bank". A card deleted later leaves its spends as savings/bank (`on delete set null`).
- Every new string exists in `en.json` and `ml.json` and is appended to `added-keys.json`.
- Every read filters by `user_id` (admins can read everyone's rows).
- Full check sequence passes, ending with `pnpm -s format:check`.

## Review Focus

- Statement day 31 in a 30-day month (or February): due on the month's last day, prompt from the next day → `cardBillDue` test with day 31 in Feb.
- Bill already entered for this cycle (`last_bill_on` = this statement date): no prompt → `cardBillDue` test.
- A card added after its latest statement date: no prompt for a statement before it existed → `cardBillDue` uses `createdAt`.
- Paid-from remembered card later closed/deleted: dropdown falls back to Savings / bank → e2e.
- Someone sets `paid_with` to another user's debt id via the API: rejected by the database → SQL test.

---

### Task 1: Database

**Files:** Create `supabase/migrations/20261217000100_cards_paid_with.sql`; test `supabase/tests/90_cards.test.sql`; regenerate `packages/api/src/database.types.ts` (`pnpm db:types`).

- [ ] Write SQL tests: `statement_day` 0 and 32 rejected, 1 and 31 accepted; an expense with `paid_with` = own card accepted; = another user's debt rejected; = own non-card debt rejected; deleting the card sets `paid_with` null.
- [ ] Run `pnpm -s db:test`: new tests fail.
- [ ] Migration: `debts.statement_day smallint check (statement_day between 1 and 31)`, `debts.last_bill_on date`; `expenses.paid_with uuid references debts(id) on delete set null`; `public.owns_card(uuid) returns boolean` (security definer, stable: the debt exists, `type = 'card'`, `user_id = auth.uid()`); recreate `expenses_insert`/`expenses_update` with-check adding `and (paid_with is null or public.owns_card(paid_with))`; revoke execute on `owns_card` from anon.
- [ ] `pnpm -s db:test` passes; `pnpm -s db:types`; commit.

### Task 2: Core maths

**Files:** Modify `packages/core/src/debts.ts` (Debt gains `statementDay?: number | null; lastBillOn?: ISODate | null; createdAt?: ISODate | null`), `spending.ts` (Spend gains `paidWith?: string | null`), `reminders.ts`; create `packages/core/src/report.ts`; tests in `packages/core/test/`.

**Produces:**
- `cardBillDue(card: Debt, today: Date): { statementOn: ISODate; from: ISODate } | null`: the latest statement date ≤ yesterday (statement day clamped to the month's last day); null when the card is closed, has no statement day, `lastBillOn >= statementOn`, or `createdAt > statementOn`. `from` is the previous statement date + 1 day.
- `cardSpendTotal(spends: readonly Spend[], cardId: string, from: ISODate, to: ISODate): number`.
- `monthlyReport(input: { month: ISOMonth; income: number; spends: readonly Spend[]; debts: readonly Debt[]; investmentPaid: number; cards: readonly { id: string; name: string }[] }): MonthlyReport` with `{ income, spent, byJar: Record<Jar, number>, byCategory: {category, amount}[] (desc), saved /* savings-jar spends + investmentPaid */, debtPaid /* sum of debt payments in month */, leftOver /* income − spent − saved − debtPaid */, bySource: {id: string|null, name, amount}[] (null = savings/bank), owedNow }`. `spent` counts needs + wants only.
- Reminder kind `'statement'` (refType `'debt'`, `logKind 'statement'`, `dueDate = statementOn`, url `/debts/cards`) emitted when `cardBillDue` is non-null and today is statementOn + 1 day; text key `rem_statement` (`{name}`).

- [ ] Tests: `cardBillDue` (normal day, day 31 in Feb, already entered, card newer than statement, no statement day → null, today = statement day → previous cycle); `cardSpendTotal` boundaries inclusive; `monthlyReport` sums with a hand-worked example (income 30000; needs 5000, wants 2000, savings-jar 3000, investments 1000, EMI payment 4000 → spent 7000, saved 4000, debtPaid 4000, leftOver 15000); `remindersDue` emits `statement` only on the day after.
- [ ] Implement; `pnpm --filter @dft/core test` passes; commit.

### Task 3: API

**Files:** `packages/api/src/mappers.ts`, `debts.ts`, `spending.ts`; tests in `packages/api/test/`.

**Produces:** `spendFromRow` maps `paid_with → paidWith`; `debtFromRow` maps `statement_day`, `last_bill_on`, `created_at` (date part); `DEBT_FIELDS.card` = name*, lender, limit*, balance*, minDue, rate, dueDay*, statementDay, notes; `debtFormToRow` validates statementDay like dueDay (`err_day`) → `statement_day`; `debtToForm` fills it; `SpendInput` gains `paidWith?: string | null` → `paid_with`; `saveCardBill(client, cardId, { balance, minDue, statementOn }): Promise<void>` updates `balance, min_due, last_bill_on`.

- [ ] Tests for each mapping and the statement-day validation; implement; `pnpm --filter @dft/api test`; commit.

### Task 4: Paid-from, quick expense

**Files:** Create `apps/user/src/spend/SpendForm.tsx` (form extracted from `SpendPage.tsx`) and `spend/paidFrom.ts` (`usePaidFrom(cards)` → `[value, setValue]`, localStorage key `dft.paidFrom`, falls back to `''` = savings when the stored card isn't an open card); modify `SpendPage.tsx`, `spend/data.ts`, `debts/sheets.tsx` (kind `'spendAdd'`), `debts/DebtSheets.tsx` (Add menu: "Add expense" first, opens `spendAdd`), Shell renders the sheet; history rows show the card name when `paidWith` set. Keys: `sp_paid_from`, `sp_paid_savings`, `am_spend`, `am_spend_d`.

- [ ] e2e (`e2e/cards.spec.ts`): + → Add expense → amount, Paid from = card → tap a category → toast and the row shows the card; reopen form: card still selected; card balance unchanged; delete the card → dropdown shows Savings / bank.
- [ ] Implement; e2e passes; commit.

### Task 5: Card fields and bill prompt

**Files:** `debts/DebtSheets.tsx` (labels `f_lender_card` "Bank that issued the card", `f_statementDay` "Statement date (day of month)", hint `f_statementDay_h`; detail rows), new sheet kind `'cardBill'` (`{ id }`): total bill (prefilled `cardSpendTotal` + current balance? no: prefilled with logged card spends since `from`, editable), minimum due, Save → `saveCardBill`; Home banner component `home/CardBills.tsx` listing each card with `cardBillDue`; `CardsView` shows "Enter bill" on cards that are due; `send-reminders` passes card fields so `statement` reminders go out. Keys: `cb_h`, `cb_banner`, `cb_btn`, `cb_total`, `cb_logged`, `cb_saved`, `rem_statement`.

- [ ] e2e: card with statement day = yesterday's day and two logged card spends → Home shows the banner → sheet prefilled with their sum → save → balance updated, banner gone; card with no statement day → no banner.
- [ ] Implement; e2e and core reminder tests pass; deno check send-reminders; commit.

### Task 6: Monthly report

**Files:** create `apps/user/src/report/ReportPage.tsx`, `report.module.css`; route `/report` (lazy) in `Routes.tsx`; link in `home/QuickTools.tsx` and the drawer; CSV via `reportCsv(r: MonthlyReport, t): string` in `report/csv.ts`; Print button calls `window.print()` with print CSS hiding header/tabs. Month picker: the last 12 months. Empty month: message + "Log an expense" button. Keys `rp_*`.

- [ ] e2e: seeded month → figures match; Download CSV produces a file whose first line is the header; empty month shows the empty state.
- [ ] Implement; add `/report` to the crawl and nav specs; commit.

### Task 7: Finish

- [ ] Full check sequence (format, lint, typecheck, test, build, user/admin/pages e2e, crawl, db:test, db:types diff, deno check, audit, format:check last).
- [ ] README + supabase/README note (new migration needs `supabase db push`; send-reminders redeploy).
- [ ] Rebuild packages, simulate, send.
