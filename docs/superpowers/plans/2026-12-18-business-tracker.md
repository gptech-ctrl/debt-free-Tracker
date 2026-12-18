# Business tracker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the Business tracker (projects with invited partners, expenses, orders, payments, profit and settle-up, invoice/receipt PDF builder with share) at `/business`, drawer item above EMI calculator.

**Architecture:** Pure maths, invoice layout and the PDF writer live in `packages/core/src/business*.ts`. One migration adds `bpt_*` tables (RLS by project membership, invites linked by email like Split), `incomes`, a private `bpt-receipts` bucket and two RPCs. `packages/api/src/business.ts` reads/writes and maps rows to core types; the user app gets `apps/user/src/business/`. FakeSupabase mirrors the triggers the UI relies on.

**Tech Stack:** React 18, TanStack Query, Supabase (Postgres RLS, Storage, Realtime), Vitest, Playwright. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-18-business-tracker-design.md` (mockups in `docs/superpowers/specs/business-tracker-mockups/`).

## Global Constraints

- Calculations only in `packages/core` (no React/Supabase/@dft imports there). Money in the UI via `apps/user/src/lib/money.ts`.
- Every string: key in `en.json` + `ml.json` + `added-keys.json` (use `addkeys.py`). Keys prefixed `bz_`.
- Migration `supabase/migrations/20261218000100_business_tracker.sql`; SQL test `supabase/tests/95_business.test.sql`; `pnpm db:types`; new RPCs `bpt_mark_seen`, `bpt_save_invoice` in `API_FUNCTIONS`.
- Every API call has a FakeSupabase handler. Lint 0 warnings; `pnpm format` before commits.
- No costs/margins in invoice snapshots or PDFs. Invoices English-only. Business details per project (`bpt_business`).
- Invites link by email only. Closed projects reject writes on all child tables (hint `project_closed`).
- Feature flag key `business`; route `/business/*`; drawer item above EMI calculator.

## Review Focus

1. Percent shares not totalling 100 (old data, removed partner) → balances must still sum to 0 (core test).
2. Payment on a cancelled order / overpayment → counted as received, pending never negative (core test).
3. A partner (not owner) trying to change shares, invite, close, or delete invoices → refused (SQL test).
4. Invoice with 40 items → layout flows to 3 pages with the table header repeated, totals on last page (core test).
5. Writes after close (payment, payout, invoice) → refused with `project_closed` (SQL test) and the UI shows "This project is closed" (e2e).

---

### Task 1: Core maths `business.ts`

**Files:** Create `packages/core/src/business.ts`, `packages/core/src/business.test.ts`; Modify `packages/core/src/index.ts`.

**Interfaces — Produces:**
```ts
export type BizSplitMode = 'equal' | 'percent' | 'fixed';
export type OrderStatus = 'to_make' | 'ready' | 'delivered' | 'cancelled';
export interface BizPartner { id: string; sharePct: number; fixedFee: number }
export interface BizRule { mode: BizSplitMode; restMode: 'equal' | 'percent' }
export interface BizExpense { id: string; amount: number; paidBy: string; personal: boolean; category: string }
export interface BizLine { productId: string | null; name: string; qty: number; unitPrice: number; unitCost: number | null }
export interface BizOrder { id: string; status: OrderStatus; lines: BizLine[]; discount: number; delivery: number }
export interface BizPayment { id: string; orderId: string; amount: number; receivedBy: string; paidOn: string }
export interface BizPayout { id: string; from: string; to: string; amount: number }
export interface BizProject { rule: BizRule; partners: BizPartner[]; expenses: BizExpense[]; orders: BizOrder[]; payments: BizPayment[]; payouts: BizPayout[] }
export function orderTotal(o: BizOrder): number
export function orderPaid(o: BizOrder, payments: readonly BizPayment[]): number
export function profitShares(profit: number, partners: readonly BizPartner[], rule: BizRule): Record<string, number>
export interface PartnerLine { paid: number; personal: number; share: number; collected: number; sent: number; received: number; balance: number }
export interface BizSummary { billed: number; received: number; pending: number; expenses: number; profit: number; projected: number; partners: Record<string, PartnerLine>; transfers: Transfer[]; byCategory: { category: string; amount: number }[] }
export function bizSummary(p: BizProject): BizSummary
export function productStats(p: BizProject): Record<string, { sold: number; margin: number | null }>
```
All money computed in paise (integers) and returned in rupees; `profitShares` uses largest remainder so Σ = profit; percent divides by Σpct (or equal if Σpct = 0); fixed = fee then `profit − Σfees` by restMode.

- [ ] Step 1: Write tests: plum cake (billed 35,000; received 30,500; pending 4,500; expenses 23,500; profit 7,000; projected 11,500; Anu +10,900, Riya −10,900; transfers `[{from: riya, to: anu, amount: 10900}]`); after payout 10,900 all balances 0; 60/40; three partners 33.33/33.33/33.34 sum exact; percent summing to 90 still sums to 0; fixed fee 2,000 to Riya + rest equal (Anu 2,500 / Riya 4,500); loss (profit −3,000 shared −1,500 each); personal expense excluded from expenses and paid; cancelled order not billed but its payment received; overpaid order pending 0; productStats margins 42.2%/60%, sold 28/28.
- [ ] Step 2: `pnpm -s vitest run packages/core/src/business.test.ts` → FAIL (module missing).
- [ ] Step 3: Implement; export from index.
- [ ] Step 4: Run → PASS. Commit "Business tracker: core maths".

### Task 2: Invoice totals, layout and PDF writer

**Files:** Create `packages/core/src/invoice.ts`, `invoice.test.ts`, `pdf.ts`, `pdf.test.ts`; Modify index.

**Interfaces — Produces:**
```ts
export type InvoiceKind = 'invoice' | 'receipt';
export type Stamp = 'none' | 'unpaid' | 'partial' | 'paid';
export interface InvoiceItem { name: string; qty: number; price: number }
export interface InvoiceData {
  kind: InvoiceKind; title: string; showNumber: boolean; number: string | null; date: string; due: string | null;
  business: { name: string; address: string; phone: string; email: string; logo: string | null;
    bank: { on: boolean; name: string; account: string; ifsc: string; branch: string };
    upi: { on: boolean; id: string; qr: string | null }; signature: { on: boolean; image: string | null; text: string } };
  billTo: { name: string; address: string; phone: string; email: string };
  items: InvoiceItem[]; discount: number; delivery: number; taxPct: number;
  show: { tax: boolean; discount: boolean; delivery: boolean; advance: boolean; notes: boolean };
  payments: { date: string; amount: number }[]; stamp: Stamp; notes: string; currency: string;
}
export function invoiceTotals(d: InvoiceData): { subtotal: number; discount: number; delivery: number; tax: number; total: number; advance: number; due: number; stamp: Stamp }
export type DrawOp = { t: 'text'; x: number; y: number; s: string; size: number; weight: 400 | 600; font: 'serif' | 'sans'; color: string; align?: 'left' | 'right' | 'center' } | { t: 'rect'; x: number; y: number; w: number; h: number; fill?: string; stroke?: string; r?: number } | { t: 'line'; x1: number; y1: number; x2: number; y2: number; color: string; width: number } | { t: 'image'; x: number; y: number; w: number; h: number; src: string } | { t: 'stamp'; x: number; y: number; s: string; color: string };
export function layoutInvoice(d: InvoiceData, measure: (s: string, size: number, weight: number, font: 'serif' | 'sans') => number, money: (n: number) => string): DrawOp[][]
export function pdfFromJpegs(pages: readonly { jpeg: Uint8Array; width: number; height: number }[]): Uint8Array
```
Layout in A4 points 595×842, margin 44; wraps long text to width; items rows 22pt; repeats header row on new pages; totals/bank/QR/signature/notes after last item, new page if < needed height. Hidden blocks emit no ops. `advance` = Σ payments; `due = max(0,total − advance)`; stamp `none` stays none, otherwise derived when `'auto'` is not used — the stored stamp is used as given.

- [ ] Step 1: Tests: totals (8,000 subtotal, advance 3,500 → due 4,500, partial; tax 5% on (subtotal − discount)); layout with 2 items = 1 page containing texts "INVOICE", "INV-2026-002", "₹4,500" and no "520"/cost; showNumber false → no number text; bank off → no "IFSC"; 40 items → 3 pages, each starts with "ITEM" header; long address wraps to ≥ 2 lines; pdf: starts `%PDF-1.4`, ends `%%EOF`, `/Count 2` for 2 pages, xref offsets point at `N 0 obj`.
- [ ] Step 2: run → FAIL. Step 3: implement. Step 4: run → PASS. Commit.

### Task 3: Database

**Files:** Create migration + `supabase/tests/95_business.test.sql`; Modify `scripts/gen-db-types.mjs`, `packages/api/src/database.types.ts` (generated).

Tables, triggers, RLS, RPCs, bucket, realtime, flag exactly per spec §4. Re-create `handle_new_user` from `20261216000100_salary_jars.sql` adding the bpt invite link step; re-create `export_my_data` from `20261216000200_spending_habits.sql` adding `business` and `incomes`.

- [ ] Step 1: SQL tests: creator becomes owner partner; invite existing email links, unknown stays placeholder and links on sign-up; client can't set user_id/role; partner sees project, outsider sees nothing (projects, partners, expenses, orders, lines, payments, payouts, invoices, business, activity, receipts objects); partner can add expense/order/payment; partner can't update shares, insert partner, update project, delete invoice; owner can; paid_by from another project refused; closed project refuses expense/payment/payout/invoice insert with `project_closed`, reopen works; activity row written on expense insert with actor; `bpt_mark_seen` sets own last_seen_at only; `bpt_save_invoice` auto numbers INV-2026-001, 002, RCPT-2026-001, typed duplicate → `number_taken`, replace keeps number and marks old; invoice update by client refused; incomes owned (other user can't see); export_my_data contains business and incomes; `features` config has `business`.
- [ ] Step 2: `pnpm -s db:test` → FAIL. Step 3: write migration. Step 4: PASS; `pnpm db:types`; commit.

### Task 4: API + FakeSupabase + sample

**Files:** Create `packages/api/src/business.ts`, `business.test.ts`; Modify `packages/api/src/index.ts`, `settings.ts` (FEATURE_KEYS + `business`), `apps/user/e2e/fake-supabase.ts`, `apps/admin` feature label key, `packages/core/src/report.ts` (+`otherIncome`), `packages/core/src/calendar.ts` (+`delivery` events).

**Produces:** `fetchProjects(client, uid): Promise<ProjectRecord[]>` (ProjectRecord = rows + `core: BizProject`, `summary: BizSummary`, `me`, `isOwner`, `unseen`, `business`), `saveProject`, `deleteProject`, `copyProject`, `setStatus`, `saveProduct/deleteProduct`, `saveExpense/deleteExpense`, `uploadReceipt/receiptUrl`, `saveOrder/deleteOrder`, `savePayment/deletePayment`, `savePayout/deletePayout`, `saveBusiness`, `saveInvoice` (RPC), `deleteInvoice`, `markSeen` (RPC), `customerSuggestions(projects)`, `fetchIncomes/saveProfitIncome/removeProfitIncome`, sample loader for the plum cake project; `calendarEvents(..., deliveries?)`, `monthlyReport({..., otherIncome})`.

- [ ] Steps: failing unit tests (mapper → plum cake summary; customerSuggestions latest wins; report otherIncome adds to income and leftOver; calendar delivery events skip delivered/cancelled) → implement → pass. Fake: owner partner on project insert, invite link for existing fake users, closed lock, activity rows, `rpc/bpt_mark_seen`, `rpc/bpt_save_invoice`, `storage/v1/object/bpt-receipts` upload + `object/sign`. Commit.

### Task 5: Screens — home, project, tabs, sheets, drawer

**Files:** Create `apps/user/src/business/{BusinessPage.tsx,data.ts,ProjectSheet.tsx,ExpenseSheet.tsx,OrderSheet.tsx,PaymentSheet.tsx,PayoutSheet.tsx,ProductSheet.tsx,Overview.tsx,Expenses.tsx,Orders.tsx,Settle.tsx,Settings.tsx,business.module.css}`; Modify `Routes.tsx`, `Shell.tsx` (drawer item above EMI with unseen dot), i18n.

Layout per mockups 1–7, 3b. Realtime refresh like `split/data.ts`. Offline blocks forms with the existing message. Closed project: forms hidden, banner "This project is closed".

- [ ] e2e first (`apps/user/e2e/business.spec.ts`): drawer order (Business tracker directly before EMI calculator); create plum cake project 50/50 with Riya invite; add 4 expenses, 2 products, 3 orders, payments → Overview shows ₹7,000 profit and Settle up "Riya pays you ₹10,900"; record payout → settled; share total 90 blocks Create; flag off hides drawer item and route. Then implement until green.

### Task 6: Invoice builder, share, receipts, reminders

**Files:** Create `apps/user/src/business/{InvoiceBuilder.tsx,invoiceCanvas.ts,share.ts,images.ts}`.

`invoiceCanvas.drawPages(ops, scale)` → canvases; preview scales page 1..n; `share.ts`: `buildPdf(data)`, `shareFile`, `saveFile`, `whatsappUrl(phone, text)`; `images.ts`: resize to data URL with max px and ≤ 150 KB.

- [ ] e2e: open invoice from order B → fields filled; toggle number off → preview has no number; Save → INV-2026-001 listed; Save PDF triggers a download whose bytes start `%PDF`; receipt for the advance payment; Remind link is `https://wa.me/91…` with the due amount; partner B (second fake user) signs in and sees the project with the invoice. Implement until green.

### Task 7: Calendar, report, help, activity, copy/close, profit income, samples

- [ ] e2e: delivery date shows in Calendar; Add to my income → report shows Other income ₹3,500; close → forms gone and banner; reopen; copy → new project with partners/products and no money; Help guide "Business tracker" reachable from `?` on `/business`. Implement; add help guide id `business` + 3 FAQ; `docs/SCREEN_STATES.md` rows.

### Task 8: Full checks, review, merge, packages

- [ ] Run the full check sequence (HANDOFF §7) — all green; fresh reviewer on the whole branch; fix Critical/Important with failing tests first; merge to main; HANDOFF update; regenerate packages and send.
