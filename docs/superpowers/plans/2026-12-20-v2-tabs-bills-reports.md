# v2.0 — Shop tabs, bills to pay, reminders, business reports — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Shop credit tabs (personal), part-paid supplier bills (business), evening/month-end/bill reminders with a bell inbox, and partner-filtered business reports with PDF/CSV.

**Architecture:** Pure rules in `packages/core` (tabs, business payments, report, csv, reminders), one migration `20261220000100_v2_tabs_bills.sql` with SQL tests, data access in `packages/api`, screens in `apps/user`, delivery in `supabase/functions/send-reminders`. No new libraries.

**Tech Stack:** pnpm/turbo, React 18 + Vite, TanStack Query, Supabase (Postgres RLS, Edge Functions on Deno), vitest, Playwright with FakeSupabase.

**Spec:** `docs/superpowers/specs/2026-12-20-v2-tabs-bills-reports-design.md` (mockups `docs/superpowers/specs/v2-mockups/`).

## Global Constraints
- Branch `v2-tabs-bills`; never commit on main. Commit trailer as in HANDOFF.md.
- Every UI string in `en` and `ml`; PDFs English only.
- Money in paise inside core maths (`paise()`/`rupees()`), shown with `formatMoney(…, currency)`.
- RLS on every new table; `revoke all … from anon`; inserts to `app_notifications` by service role / triggers only.
- Migration must leave every existing project's `bizSummary` numbers unchanged.
- `99_app_deletes.test.sql` must run every new delete with data attached.
- Full check sequence from HANDOFF.md before merge (lint, typecheck, unit, user e2e incl. fit sweep, admin e2e, pages, crawl, db:test, db:types no diff, demo, audit, deno check, format:check).

## Review Focus
1. Editing a business bill's amount below what's already paid — must be refused with a clear message (DB trigger + form check).
2. A tab purchase moved to "Card" or another tab, or deleted — tab totals update; a closed tab can't take new purchases.
3. Evening reminder across time zones and at 23:59/00:00 IST — "today" is the user's local date (`today_ist()`/tz), never UTC.
4. Partner matching when the same person is a placeholder (name only) in one project and linked in another — falls back to name; two different people with the same name and no phone/email merge (documented, accepted).
5. CSV cells starting with `=`, `+`, `-`, `@` (e.g. a project named "=HYPERLINK(…)") — prefixed with `'`.

---

### Task 1: Core — shop tabs

**Files:** Create `packages/core/src/tabs.ts`, `packages/core/src/tabs.test.ts`; modify `packages/core/src/networth.ts` (+test), `packages/core/src/index.ts`.

**Interfaces — Produces:**
```ts
export interface Tab { id: string; shop: string; purpose: string | null; clearBy: ISODate | null; openedOn: ISODate; closed: boolean }
export interface TabEntry { kind: 'purchase' | 'payment'; id: string; date: ISODate; amount: number; note: string | null }
export interface TabSummary { bought: number; paid: number; due: number; history: TabEntry[] } // history newest first
export function tabSummary(purchases: readonly {id;spentOn;amount;note}[], payments: readonly {id;paidOn;amount;note}[]): TabSummary
export function openTabsDue(tabs: readonly (Tab & { due: number })[]): { count: number; total: number }
export const MAX_OPEN_TABS = 30;
```
`netWorth(...)` gains optional `tabsDue: number` counted as a liability line `tabs`.

- [ ] Tests: `tabSummary` with the painting case (30,000 + 5,200 + 3,200 bought, 15,000 paid → due 23,400, history order 14 Dec, 10 Dec, 6 Dec, 28 Nov); paise rounding (0.1+0.2); over-payment → due −500; `openTabsDue` ignores closed and zero-due tabs; net worth subtracts tabsDue.
- [ ] Run `pnpm --filter @dft/core test -- tabs networth` → FAIL; implement; → PASS. Commit.

### Task 2: Core — business bill payments and two profits

**Files:** Modify `packages/core/src/business.ts`, `business.test.ts`.

**Interfaces — Produces:** `BizExpense` becomes `{ id; amount; personal; category; payments: { amount: number; paidBy: string }[] }` (drop `paidBy`).
```ts
export type BillStatus = 'paid' | 'part' | 'unpaid';
export function billPaid(e: BizExpense): number;
export function billStatus(e: BizExpense): BillStatus;
// BizSummary adds: billsPaid, toPay, toPayCount, cashProfit
```
Partner `paid`/`personal` = Σ their payments; shares are of `cashProfit`; `profit` stays `received − expenses`.

- [ ] Tests: existing tests updated to one full payment per bill and still pass with identical numbers; plum-cake case (bills 23,500, paid 14,100 incl. Riya ₹600 part, received 30,500) → `toPay 9,400`, `toPayCount 2`, `profit 7,000`, `cashProfit 16,400`, Σ balances = 0; paying the 8,400 bill by Anu raises Anu's balance by 4,200 (50/50); `billStatus` for 0 / part / full; personal bill counts in `personal` not `paid`.
- [ ] FAIL → implement → PASS. Commit.

### Task 3: Core — report periods, business report, CSV

**Files:** Create `packages/core/src/bizreport.ts`, `bizreport.test.ts`, `packages/core/src/csv.ts`, `csv.test.ts`.

**Interfaces — Produces:**
```ts
export type PeriodKind = 'this_month' | 'last_month' | 'quarter' | 'year' | 'fy' | 'custom';
export interface Period { kind: PeriodKind; from: ISODate; to: ISODate; label: string } // label e.g. 'FY 2026–27', 'Dec 2026'
export function periodFor(kind: PeriodKind, today: Date, custom?: { from: ISODate; to: ISODate }): Period;
export function personKey(p: { userId: string | null; phone: string | null; email: string | null; name: string }): string; // 'u:'|'p:'|'e:'|'n:' prefix
export interface ReportProjectInput { id; name; closed: boolean; rule: BizRule; partners: (BizPartner & { key: string; name: string })[];
  expenses: (BizExpense & { date: ISODate })[]; payments: { amount: number; date: ISODate }[] }
export interface ReportRow { id; name; from: ISODate; to: ISODate | null; status: 'active' | 'settled'; partners: string[]; income; expense; profit; toPay; share: number }
export interface BizReport { rows: ReportRow[]; hidden: number; totals: { projects; income; expense; profit; toPay; share } }
export function bizReport(projects: readonly ReportProjectInput[], period: Period, keys: readonly string[] | 'all'): BizReport;
export function toCsv(rows: readonly (readonly (string | number))[]): string; // RFC 4180, CRLF, formula-safe
```
- [ ] Tests: `periodFor('fy', 20 Dec 2026)` → 2026-04-01…2027-03-31 'FY 2026–27'; `fy` on 15 Feb 2027 same; `quarter` Oct–Dec; `last_month` on 1 Jan → Dec of previous year; the Riya statement case from mockup 15 (2 rows, hidden 1, income 48,700, expense 35,500, profit 13,200, toPay 9,400, share 5,360); money outside the period excluded; empty result; `personKey` precedence and normalisation ('+91 98450 12340' → 'p:919845012340'); `toCsv` quoting of comma/quote/newline and `'=SUM(1)`.
- [ ] FAIL → implement → PASS. Commit.

### Task 4: Core — new reminder kinds

**Files:** Modify `packages/core/src/reminders.ts`, `reminders.test.ts`; i18n keys `rem_evening`, `rem_month_end`, `rem_biz_bill` (en+ml) in `packages/i18n`.

**Interfaces — Produces:** `ReminderKind` adds `'evening' | 'month_end' | 'biz_bill'`; `refType` adds `'bill'`; `ReminderInput` adds
```ts
evening?: { userId: string; loggedToday: boolean; noSpendOn: ISODate | null };
monthEnd?: { userId: string; tabsDue: number; tabsCount: number; billsDue: number; billsCount: number; duesUnpaid: number; duesCount: number };
bizBills?: { id: string; name: string; project: string; projectId: string; due: ISODate; left: number }[];
```
`remindersDue(input, today, phase?: 'main' | 'evening')` — `'evening'` returns only the evening item; `'main'` (default) everything else.
- [ ] Tests: evening skipped when logged or `noSpendOn` = today; month_end only on last−2 and last day (28/30 Feb… 29 Feb 2028 leap), none when all zero; biz_bill at days_before and 0, not after paid; `reminderText` en+ml for the three kinds.
- [ ] FAIL → implement → PASS. Commit.

### Task 5: Database migration + SQL tests + types

**Files:** Create `supabase/migrations/20261220000100_v2_tabs_bills.sql`, `supabase/tests/85_tabs.test.sql`, `supabase/tests/95b_bill_payments.test.sql`, `supabase/tests/86_notifications.test.sql`; modify `supabase/tests/99_app_deletes.test.sql`, `packages/api/src/database.types.ts` (generated), the "Your data" export function.

Contents (spec §3.1, §4.1, §5): `credit_tabs`, `tab_payments`, `expenses.tab_id` + check + policy, open-tab limit trigger; `bpt_expenses.supplier/due_date`, `paid_by`/`mode` nullable; `bpt_expense_payments` + membership RLS + closed lock + Σ≤amount trigger (both tables) + personal-paid-in-full check + activity rows; backfill; replace `clear_bpt_project()`; `app_notifications` (+ RLS: select/update(read_at)/delete own; grants to service_role) and `bpt_activity` → inbox trigger (whitelist `bill_paid`, `payment_received`, `expense_added`; other linked partners only); reminders defaults merged into `user_settings.reminders`.
- [ ] Tests first (`pnpm -s db:test` → FAIL): owner-only tabs; purchase on another user's or a closed tab refused; tab + paid_with both set refused; 31st open tab refused; bill payments by non-member refused; Σ payments > amount refused (insert and amount edit); backfill keeps `sum(paid)` per partner equal to old `paid_by` sums; closed project lock; notifications: user can't insert, can mark read, can't read others'; partner activity creates a row for the other partner only; 99: delete tab with purchases+payments (purchases remain, tab_id null), delete bill with payments, delete project with bill payments, delete notification, erase account.
- [ ] Write migration → `pnpm -s db:test` PASS → `pnpm -s db:types` → commit.

### Task 6: API, FakeSupabase, samples

**Files:** Create `packages/api/src/tabs.ts`, `packages/api/src/notifications.ts`; modify `packages/api/src/business.ts` (`projectFromRows` maps payments; `saveExpense` writes bill + payments; `payBill`, `deleteBillPayment`), `spending.ts` (tab_id), `sample.ts`, `index.ts`, `apps/user/e2e/fake-supabase.ts`; tests beside each.

**Interfaces — Produces:** `fetchTabs`, `saveTab`, `closeTab`, `deleteTab`, `addTabPayment`, `deleteTabPayment`; `fetchNotifications(limit 50)`, `unreadCount`, `markRead(ids | 'all')`, `deleteNotification`; `payBill(client, { projectId, expenseId, amount, paidOn, paidBy, mode })`.
- [ ] Unit tests with the mock client for mapping and argument shapes → FAIL → implement → PASS. FakeSupabase: new tables, Σ≤amount check, tab_id/paid_with check. Commit.

### Task 7: Screens — shop tabs (mockups 1–6)

**Files:** Create `apps/user/src/spend/Tabs.tsx`, `TabPage.tsx`, `TabSheets.tsx`; modify `SpendPage.tsx`, `SpendForm.tsx` ("Paid how?" segment), `home/Home.tsx` (card), `Routes.tsx`/`SpendPage` route `tabs/:id`, i18n; e2e `apps/user/e2e/tabs.spec.ts`.
- [ ] e2e first: open tab with first purchase → add purchase from Add spend "On a shop tab" → pay 15,000 then full → close; Home card shows/hides; delete tab keeps spends. FAIL → build → PASS (phone + desktop). Add screens/sheets to `fit-sweep.spec.ts`. Commit.

### Task 8: Screens — business bills (mockups 9–14)

**Files:** Modify `apps/user/src/business/BusinessPage.tsx`, `sheets.tsx` (status segment, pay sheet), `business.module.css`, `packages/ui` (`SplitBar` tooltip/aria labels if missing), i18n, Help copy; e2e `apps/user/e2e/business-bills.spec.ts`.
- [ ] e2e first: add unpaid 8,400 bill with due date → To pay chip shows 1 → part-pay 600 by Riya → pay rest by Anu → status Paid; Settle up note text and balances; amount edit below paid shows error; Business home KPI and bar; order part-paid tag. FAIL → build → PASS. Fit sweep additions. Commit.

### Task 9: Reminders delivery, bell, evening banner, settings (mockups 1, 7, 8)

**Files:** Modify `supabase/functions/send-reminders/index.ts` (+ its test), `_shared` copy via `scripts/copy-core-to-functions.mjs`; create `apps/user/src/notifications/NotificationsPage.tsx`, `Bell.tsx`; modify `packages/ui/src/components/AppHeader.tsx` (bell slot), `app/Shell.tsx`, `home/Home.tsx` (banner), `more/RemindersPage.tsx`, `Routes.tsx`, i18n; e2e `notifications.spec.ts`.
- [ ] Function tests first: users without push but with evening on get an inbox row and no push; evening at 20:00 local only; month_end bodies; dedupe via notifications_log; old rows purged. Deno check passes.
- [ ] e2e: bell count from seeded rows, open list, tap navigates + marks read, Mark all read; evening banner after the set time (clock mocked), "Nothing today" hides it and saves `no_spend_on`; settings save 7 PM. FAIL → build → PASS. Commit.

### Task 10: Business reports (mockups 15–17)

**Files:** Create `apps/user/src/business/Reports.tsx`, `reportCanvas.ts`; modify `BusinessPage.tsx` (route `reports` before `:id`), `share.ts` (PDF + CSV file share/download), i18n; e2e `business-reports.spec.ts`.
- [ ] e2e: FY default, partner Riya → 2 rows + "1 other project hidden"; Sam + Last month → empty state → Show all partners; CSV download content (header + rows + total); PDF share produces a `%PDF-` file with 1 page (2 pages with 40 projects). FAIL → build → PASS. Fit sweep additions. Commit.

### Task 11: Help, docs, full checks, review, merge, packages

**Files:** `apps/user/src/help/guides.ts` (+ search test), `docs/HANDOFF.md` (migration 12, features, last full run), `docs/SCREEN_STATES.md` (new screens' states).
- [ ] Help guides "Shop tabs", "Bills to pay", "Business reports", FAQ on balances; search test finds them.
- [ ] Full check sequence (Global Constraints) — every item exit 0, record the table in HANDOFF.
- [ ] Whole-branch review (fresh reviewer), fix Critical/Important with tests, merge to main, build packages, send deploy steps (update script → `supabase db push` → commit/push).
