# v2.0 — Shop tabs, bills to pay, reminders, business reports — design

Date: 20 Dec 2026. Status: **waiting for the owner's approval** (mockups 1–17 in `v2-mockups/`).
Source documents: the uploaded *v2.0 Upgrade* PRD and delivery plan (20 Dec 2026), changed by the
owner's answers in chat (below).

## 1. Intent

Two gaps people hit every month:

- **Personal:** "I took things on credit from a shop and will clear it later." The reference case:
  repainting a home, ₹30K of paint first, more items as the work goes on, the shop keeps a tab
  open, it is cleared (in one go or in parts) when the job is done.
- **Business:** bills from suppliers are often paid later or in parts, and partners need a clean
  statement of *only the projects they are in*.

Plus two nudges that keep the data complete: an evening "did you spend today?" and a
month-end "here's what is still to clear".

Success: the owner can run the painting tab end to end (open, add purchases, pay in parts, close),
the plum-cake partners can add an unpaid ₹8,400 bill, pay it in two parts by different partners and
see the right settle-up, and send Riya a statement that shows only Riya's projects.

### Owner's decisions (chat, 20 Dec)
- Personal "unpaid" = **shop credit tab** (one shop, one job, many purchases, part payments, close).
  Not "a friend paid for me".
- Business needs **part payments both ways**: paid to suppliers (new) and received from
  customers (exists; make it clearer).
- Partner filter = projects the picked partner is **in** (shared projects included).
- Designs first, then build.

### Goals
1. Shop tabs on Spending: open, purchases, part/full payments, close; Home card; net worth.
2. Business bills: Not paid / Part paid / Paid, payments recorded per partner, due date, supplier.
3. Settle up counts only money actually paid; profit counts the full bill.
4. Bills to pay card + paid/to-pay bar on Business home and project Overview.
5. Order part payments easier to see (status tag + progress bar). Invoices already show
   "Advance received / Balance due" (`packages/core/src/invoice.ts`) — no change.
6. Evening reminder (7 or 8 PM), month-end reminder, business bill due reminder — as phone
   notifications **and** in a new bell inbox; Home banner in the evening.
7. Business reports: period (this/last month, quarter, calendar year, FY Apr–Mar, custom),
   partner filter (one or more), totals, per-project rows, PDF statement and CSV.

### Non-goals
- A "Not paid" switch on ordinary spends (tabs replace it).
- Supplier directory, recurring bills, stock counts, GST summary (listed in §9 as next ideas).
- Email notifications. Logo on the report PDF.

### Anti-goals
- A purchase must never count twice in spending (once when bought; paying the tab is not spending).
- Partner balances must still add up to zero; an unpaid bill must not raise anyone's balance.
- A partner statement must never include a project the partner is not in, and never shows costs
  per product or anyone's personal app data.
- Old projects' totals and settle-ups must not change after the migration.

## 2. Approaches considered

**Shop tab.** (a) **A tab inside Spending (chosen)** — purchases are normal spends linked to a tab,
so jars, funds and the monthly breakdown stay right; the tab tracks what is owed. (b) A tab as a
debt type — simpler, but purchases would vanish from spending. (c) A "Not paid" flag per spend —
cannot show part payments against a running balance.

**Business part payments to suppliers.** (a) **A payments table per bill (chosen)** — each payment
says which partner paid, so settle-up is exact; existing bills become one payment each.
(b) An `amount_paid` number on the bill — cannot say who paid which part.

**Profit with unpaid bills.** (a) **Profit counts the full bill (chosen)** — the business owes it.
Cash balances use payments only. (b) Profit on paid bills only — looks better than reality.

**Report period.** (a) **Count money dated inside the period (chosen)** — payments received and
bills by their dates; a project shows if it has any money in the period. (b) Whole-project totals for
any project that overlaps — double counts across years.

**Bell.** (a) **Server writes inbox rows when it works out reminders (chosen)** — same rules as
push, works without push permission. (b) Client-only — nothing to see if the app wasn't opened.

**Charts.** The app's own SVG bar (`SplitBar`) — no chart library.

## 3. Personal: shop tabs

### 3.1 Data
- `credit_tabs`: `id, user_id, shop (1–60), purpose (≤80, null), clear_by date null,
  opened_on date, closed_at timestamptz null, created_at, updated_at`. Owner-only RLS; admins read.
  Limit 30 open tabs per user.
- `expenses.tab_id uuid null references credit_tabs on delete set null`;
  check `tab_id is null or paid_with is null` (a purchase is on a card **or** a tab).
  Insert/update policy: the tab must be the user's and open.
- `tab_payments`: `id, user_id, tab_id (cascade), amount (>0), paid_on, mode (upi/cash/bank/card),
  note ≤120, created_at, updated_at`. Owner-only.
- Deleting a tab deletes its payments; its purchases stay as ordinary spends (tab_id → null).
  The sheet says so before deleting.
- "Your data" export includes both tables; account erase covers them (cascade from profiles).

### 3.2 Rules (`packages/core/src/tabs.ts`)
- `bought = Σ purchases`, `paid = Σ payments`, `due = bought − paid` (may go negative = shop owes
  you; shown as "Shop owes you ₹X").
- Status: open / closed. Close allowed at due = 0; with due ≠ 0 the app confirms first.
- Purchases count in the jar or fund picked, on the day bought. Payments are not spends.
- Net worth: open tab dues count as liabilities ("Shop tabs").

### 3.3 Screens (mockups 1–6)
Spending page gets a **Shop tabs** section (after Funds) with open tabs and "Closed tabs (n) ›".
Tab page `/spend/tabs/:id` with bought/paid/due, history (purchases and payments, newest first),
"Pay the shop" sheet (Full/Half chips, date, mode, "you'll still owe"), "+ Purchase" (opens Add
spend with the tab picked), Edit, Close, Delete. Add spend gets "Paid how?": Cash/UPI · Card ·
On a shop tab. Home shows an "Open shop tabs" card when any tab has money due.

## 4. Business: bills and part payments

### 4.1 Data
- `bpt_expenses` add `supplier (≤80, null)`, `due_date date null`; `paid_by` and `mode` become
  nullable and are no longer written by the new app (kept so an old open tab of the app doesn't
  break during deploy).
- `bpt_expense_payments`: `id, project_id, expense_id (cascade), amount (>0), paid_on,
  paid_by → bpt_partners (restrict), mode, created_by, created_at, updated_at`.
  Membership RLS like the other bpt tables; closed-project lock applies.
- Trigger: Σ payments of a bill ≤ bill amount (also when the bill's amount is edited down).
- Personal expenses (`is_personal`) must be paid in full (one payment, the payer = the partner).
- **Backfill:** one payment per existing bill = full amount, `paid_on = spent_on`, `paid_by`,
  `mode`. Totals and settle-ups are unchanged (tested).
- `clear_bpt_project()` (migration 0500) also deletes `bpt_expense_payments` first.
- Activity log: "Riya paid ₹600 for Oven gas".

### 4.2 Rules (`packages/core/src/business.ts`)
- Bill status: `paid ≥ amount` → Paid, `paid > 0` → Part paid, else Not paid.
- `expenses` = Σ bill amounts (unchanged). New in `BizSummary`:
  `billsPaid`, `toPay`, `toPayCount`, `cashProfit`.
- Partner line `paid` = Σ that partner's payments on business bills (was: bills where
  `paid_by` = partner). Personal likewise.
- **Two profits.** Overview, cards and reports show `profit = received − all bills` (what the
  business really made). **Settle up** shares `cashProfit = received − bills paid so far`, so:
  Σ balances = billsPaid + (received − billsPaid) − received = **0** (unit-tested), and an unpaid
  bill raises nobody's balance. When Anu later pays ₹8,400, Anu's `paid` rises and every share of
  `cashProfit` falls by its part — Anu is paid back exactly the others' part. Settle up shows
  "₹9,400 of bills still to pay isn't in anyone's balance yet; whoever pays it gets the credit."
  With no unpaid bills both profits are equal, so old projects show the same numbers as today.

### 4.3 Screens (mockups 9–14)
Expenses tab: chips All / To pay / Paid; tags "Not paid · Pay", "₹1,000 left · Pay", "Paid".
Add/edit expense: "Paid?" Paid in full / Part paid / Not paid yet; Not paid shows Pay by; the paid
choices show who paid, amount, mode, date. Pay sheet lists earlier payments and "Left to pay".
Business home: "Bills to pay ₹X across n bills" KPI + paid/to-pay bar + "Reports" button; each
project card shows "₹X of bills still to pay". Overview: same KPI and bar. Orders: "Part paid" tag +
received/pending bar.

## 5. Reminders and the bell

### 5.1 Settings (in `user_settings.reminders`, defaults in brackets)
`evening` (true), `evening_time` ("20:00", "19:00" or "20:00"), `month_end` (true),
`biz_bills` (true), `no_spend_on` (date or null — set by "Nothing today").

### 5.2 New reminder kinds (`packages/core/src/reminders.ts`)
- `evening` — at `evening_time` in the user's time zone, only if no spend dated today and
  `no_spend_on ≠ today`. Opens `/spend?add=today`.
- `month_end` — on (last day − 2) and the last day, at the reminder `time`. Body: open tab dues,
  unpaid business bills where the user is a partner, debt/card dues this month not yet paid.
  Not sent when all are zero. Opens `/notifications` list item → `/spend#tabs` or the business list.
- `biz_bill` — a business bill with a due date, `days_before` days before and on the day, to
  linked partners. Opens `/business/:id/expenses?show=topay`.

### 5.3 Delivery
- `send-reminders` now loops users with push **or** any in-app reminder on; it writes an
  `app_notifications` row for every reminder it decides (once per `notifications_log` key) and
  pushes only if push is on. It runs every 30 minutes already; evening times are on the hour.
- `app_notifications`: `id bigserial, user_id, kind, vars jsonb (≤2 KB), url (must start with "/"),
  read_at, created_at`. Owner can read, mark read, delete; only the server inserts. Text is built
  on the device from `kind` + `vars`, so it follows the app language. Rows older than 60 days are
  removed by `send-reminders`.
- Business activity by **other** partners (bill paid, payment received, expense added) adds an
  inbox row for each linked partner (trigger on `bpt_activity`, whitelist of actions).
- Header bell with unread count (polls with the existing query refresh; no realtime). `/notifications`
  page: list, tap opens and marks read, "Mark all read".
- Home evening banner (client side, after `evening_time`, same skip rules) with
  "+ Add today's spend" and "Nothing today".

## 6. Business reports (mockups 15–17)

- Route `/business/reports` (before `:id`).
- Period options: This month, Last month, This quarter, Calendar year, Financial year (Apr–Mar),
  Custom dates. Default: Financial year.
- Partner picker: All partners, or one or more people. People are matched across projects by
  linked account, else phone (digits), else email (lower case), else name (trimmed, lower case).
  A project shows if any picked person is in it. "(n other projects hidden)" is shown on screen only.
- In the period: income = payments received dated in it; expenses = bills dated in it (full
  amounts); to pay = unpaid part of those bills; profit = income − expenses; partner share =
  `profitShares(profit)` with the project's rule, summed for the picked people.
- Project row: name, first–last money date, Active/Settled, partners, income, expense, profit,
  to pay. Empty: "No projects for Sam in Last month" + "Show all partners".
- PDF: English only (like invoices), drawn on canvas → `pdfFromJpegs`, A4, more pages as needed;
  title "Partner statement: Riya" or "Business report: all partners", period line, KPIs, table,
  footnote (how profit is worked out, made-on date, "other projects are not included").
  Shared with the existing share sheet / WhatsApp / save.
- CSV: one row per project + total row; cells that start with `= + - @` are prefixed with `'`
  (spreadsheet formula safety). File name `business-report-FY2026-27-riya.csv`.
- Money: the user's currency with Indian digit grouping (as the rest of the app). The PRD's
  "always ₹" is not applied because the app supports other currencies.

## 7. Cross-cutting
- Every new string in English and Malayalam; the PDF is English only.
- Help: new guides "Shop tabs", "Bills to pay", "Business reports"; FAQ "Why don't balances
  include an unpaid bill?".
- Layout fit sweep (320/360/1280 px, en + ml) gets the new screens and sheets.
- `99_app_deletes.test.sql` covers every new delete (tab with purchases and payments, tab payment,
  bill payment, bill with payments, project with bill payments, notification).
- FakeSupabase gets the new tables; samples include one tab and one part-paid bill.

## 8. What's left to the builder
Copy wording within the mockups' meaning; exact Malayalam text; component structure; query
keys; whether reports load projects lazily (data is small; target < 500 ms on a phone).

## 9. Next ideas (not in this release)
Recurring bills/expenses · customer dues ageing with WhatsApp nudge · supplier list ·
stock counts · jar 80% alert · logging streak · "Add spend" home-screen shortcut · GST summary ·
spending trends · weekly email · tax-year helper · shared household budget.
