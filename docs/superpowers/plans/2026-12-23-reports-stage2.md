# Stage 2: Business Reports Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Project P&L, Order P&L, Cash flow, A/R, A/P, category report, with PDF, XLSX, CSV and sharing.

**Architecture:** Pure functions in `@dft/core` turn a loaded project into figures and then into one common table shape; the screen, the PDF and the CSV all draw that shape. No new queries, database change or library.

**Tech Stack:** React 18, TypeScript, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-23-fixes-and-reports-design.md` (stage 2; its Definitions bind)

## Global Constraints
- Existing `@dft/ui` components, existing page styles; dropdowns as on the Home graph. No new dependency.
- Money is summed in paise. Personal expenses and cancelled orders never count.
- Report files are in English (as `br_files_en` says); screen strings go in `en.json`, `ml.json`, `added-keys.json`.
- Commit trailer from your session rules; no model names; don't push. Each task ends with `pnpm typecheck && pnpm lint` clean.

## Review Focus
- A project with no orders, no expenses or zero revenue: margins show "—", never NaN.
- Part-paid expense in Cash basis: only the payments made in the period.
- Overpaid order: A/R never negative.
- A name starting `=` or holding `&`, `<`, Malayalam: intact and inert in CSV and XLSX.
- 500 orders: the screen draws 20; exports hold all.

---

### Task 1: Figures

**Files:** Create `packages/core/src/statements.ts`, `packages/core/test/statements.test.ts`; modify `index.ts`; create `apps/user/src/business/statementData.ts` (+ test).

**Interfaces:**
```ts
export type Basis = 'cash' | 'accrual';
export interface StatementProject {
  name: string; rule: BizRule; partners: (BizPartner & { name: string })[];
  orders: { id: string; ref: string; date: ISODate; delivery: ISODate | null; customer: string;
    cancelled: boolean; gross: number; discount: number; total: number; due: number;
    lines: { name: string; qty: number; price: number; cost: number | null }[] }[];
  receipts: { orderId: string | null; date: ISODate; amount: number; mode: string | null }[];
  expenses: { id: string; title: string; supplier: string; date: ISODate; dueDate: ISODate | null;
    amount: number; category: string; personal: boolean;
    pays: { date: ISODate; amount: number; mode: string | null }[] }[];
}
export function projectPnl(p: StatementProject, span: Span, basis: Basis): {
  gross: number; discounts: number; net: number; direct: CategoryAmount[]; directTotal: number;
  grossProfit: number; grossMargin: number | null; overheads: CategoryAmount[]; overheadTotal: number;
  netProfit: number; netMargin: number | null; split: { name: string; amount: number }[] };
export function orderPnl(p, span, basis): OrderPnlRow[];   // newest first: ref, date, client, revenue, direct, profit, margin, missingCost, items, receipts
export function cashFlow(p, span): { entries: CashEntry[]; inByMode; outByMode; in: number; out: number; net: number };
export function receivables(p, today: ISODate): { buckets: Record<'current'|'d30'|'d60'|'older', number>; rows: ArRow[] };
export function payables(p, span): { owed: ApRow[]; vendors: VendorLedger[] };
export function categorySpend(p, span, basis): CategoryAmount[];
export const DIRECT_CATS = ['materials', 'packing', 'printing', 'delivery'];
```
`Span = { from: ISODate; to: ISODate }`, `CategoryAmount = { category: string; amount: number }`; the named row types hold exactly the columns the spec lists. `statementProject(p: ProjectRecord): StatementProject` in `statementData.ts`; `ref` is the latest un-replaced invoice number, else `#<first 6 of id>`.

- [ ] **Step 1: Failing tests** on one fixture: order 2 × ₹500 (cost 200), delivery 50, discount 100, ₹400 received; expenses materials 300 (100 paid), marketing 90 paid, personal 999; 50/50 split.
  - accrual: gross 1050, net 950, direct 300, grossProfit 650, overheads 90, netProfit 560, split 280/280.
  - cash: net 400, direct 100, netProfit 210.
  - orderPnl accrual: revenue 950, direct 400, profit 550, margin 0.5789.
  - cashFlow in 400, out 190, net 210. receivables due 550, in `d30` when delivery was 10 days ago, `current` when in the future. payables owed 200.
  - empty project: zeros, margins null. Overpaid order: no negative row.
- [ ] **Step 2:** `pnpm --filter @dft/core test` fails. **Step 3:** implement. **Step 4:** passes. **Step 5:** commit `Statements: the figures`.

### Task 2: Screen

**Files:** Create `apps/user/src/business/Statements.tsx`, `statements.module.css`, `apps/user/e2e/business-statements.spec.ts`; modify `Reports.tsx`, `BusinessPage.tsx`, `statementData.ts`.

**Interfaces:**
- Produces: `type ReportType = 'summary'|'pnl'|'orders'|'cash'|'ar'|'ap'|'category'`; `statementDoc(type, project, span, basis, today): StatementDoc` with `StatementDoc = { title; project; period; kpis: [string, string][]; tables: { title: string; head: string[]; rows: (string|number)[][]; total?: (string|number)[] }[] }`.

- [ ] **Step 1: e2e** — Business → Reports shows the combined report by default; choosing "Project P&L" and a project shows Net profit matching the fixture; Cash changes it; "Order P&L" shows 20 rows then "Show more" adds the rest; tapping an order shows its items and receipts; a project's Reports tab opens with that project chosen; A/R and A/P show no Cash/Accrual toggle; at 390px nothing scrolls sideways.
- [ ] **Step 2:** fails. **Step 3:** the report-type, project, date-range selects and basis ChipGroup at the top of Reports; `summary` keeps today's controls. Route `reports` inside the project with the same component, project fixed, and a `Reports` subnav tab. Tables scroll inside their panel.
- [ ] **Step 4:** run new spec, `business-reports.spec.ts`, `fit-sweep.spec.ts`. **Step 5:** commit `Business: statements on screen`.

### Task 3: PDF, Excel, CSV, share

**Files:** Create `packages/core/src/xlsx.ts` (+ test), `apps/user/src/business/statementLayout.ts`, `statementFiles.ts`; modify `Statements.tsx`, `business-statements.spec.ts`.

**Interfaces:**
- `xlsx(sheets: { name: string; rows: (string|number)[][] }[]): Uint8Array` (stored zip with CRC-32, inline strings, numbers as numbers, no formulas).
- `statementPages(doc: StatementDoc, measure: Measure, made: string): DrawOp[][]`; PDF through the existing `pagesToPdf`.
- `ledgerRows(project, span, basis)` with columns exactly: `Date, Voucher/Invoice #, Category, Party Name, Mode, Credit/Debit, Amount, Tax/GST, Notes`.

- [ ] **Step 1: Failing tests** — unzip the xlsx in the test (parse local headers) and assert three sheet names `Summary P&L`, `Order Breakdown`, `Raw Transaction Ledger`, correct CRCs, `&` and `<` escaped, `=1+1` stored as text. Layout: a 60-row table spans pages, each with the header row and footer `Computer-generated statement — no signature required`.
- [ ] **Step 2:** fail. **Step 3:** implement. Header carries the app name, project and period, then the KPI strip. Buttons: share/save PDF (made ahead, as `Reports.tsx` does, so the tap opens the share sheet), Excel, CSV (with the BOM).
- [ ] **Step 4:** e2e downloads all three and checks names and that ledger totals equal the screen. Open the xlsx once with LibreOffice or `openpyxl` to confirm it loads. **Step 5:** commit `Statements: PDF, Excel and CSV`.

### Task 4: Checks and zip
- [ ] Full unit, user and admin e2e; screenshots light/dark 390px and 1280px; a sample PDF and XLSX for the owner.
- [ ] HANDOFF: site push only (no database step). Zip `debt-free-reports-27dec`, verified on a fresh public clone as in HANDOFF §15.
