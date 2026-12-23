# Stage 3: GST, Capital and Order Costs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Record what GST, partner capital and order costs need, and report them.

**Architecture:** One migration, the existing offline queue for the new entries, and two more report types in stage 2's table shape.

**Tech Stack:** Supabase SQL/RLS, React 18, TypeScript, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-23-fixes-and-reports-design.md` (stage 3)

**Needs:** Stages 1 and 2.

## Global Constraints
As stage 2, plus: GST fields appear only when the project's GST switch is on; capital and drawings never change Settle Up; new tables get the same member-only RLS, activity log, export, restore and erasure handling as `bpt_payouts`.

## Review Focus
- An old app version or queued offline change saving an expense without the new fields: they stay as they were.
- GST larger than the amount, or negative: refused.
- An order deleted or cancelled with tagged expenses: the expense remains, counted in project P&L only.
- Erasing an account: that partner's capital entries follow the payouts rule.
- A non-member or another project's order/partner id in any new column: refused.

---

### Task 1: Database
**Files:** Create `supabase/migrations/20261228000100_bpt_statements.sql`, `supabase/tests/99k_bpt_statements.test.sql`; modify `database.types.ts`.

**Interfaces:**
- `bpt_projects.gst_on boolean not null default false`
- `bpt_expenses.order_id uuid references bpt_orders on delete set null`, `gst numeric(12,2) check (gst between 0 and amount)`; category check adds `commission`, `platform`
- `bpt_capital(id, project_id, partner_id, kind check in ('capital','drawing'), amount > 0, entry_date, mode, note ≤120, created_by, created_at, updated_at)`
- `bpt_save_expense` reads `order_id`, `gst` from `p_expense` only when present.

- [ ] SQL tests for each Review Focus line and for export → restore; fail; migration (order and partner must belong to the same project); `pnpm db:types && pnpm db:test` pass; commit.

### Task 2: Entering it
**Files:** Modify `packages/api/src/business.ts`, `sync.ts`, `apps/user/src/business/sheets.tsx`, settings and Settle screens, `sync/overlays/business.ts`, `e2e/fake-supabase.ts`, i18n.

**Interfaces:** `BizExpenseDraft.orderId?: string | null; gst?: number | null`; ops `capital.save`, `capital.delete`; `BizCategory` adds `commission | platform`.

- [ ] e2e: "For order" (optional) on the expense sheet; GST amount only with the switch on; the switch in project Settings; "Add capital / drawing" and its list with edit and Undo delete; all work offline and sync in order.
- [ ] Fail, implement, run `business*.spec.ts` and `offline-business.spec.ts`, commit.

### Task 3: Reporting it
**Files:** Modify `packages/core/src/statements.ts`, `statementData.ts`, `packages/api/src/business.ts` (invoice data for the project, fetched only on the GST report and order P&L).

**Interfaces:** `gstSummary(p, span): { output: number; input: number; payable: number; rows }`; `partnerLedger(p, span, basis): { name; capital; paidExpenses; drawings; profitShare }[]`; `DIRECT_CATS` unchanged.

- [ ] Tests: output ₹180 from an 18% invoice on ₹1,000, input ₹18, payable ₹162; a ₹118 expense with ₹18 GST counts ₹100 in P&L and ₹118 in cash flow; a ₹50 tagged expense raises that order's direct cost by 50; drawings leave `bizSummary` balances unchanged.
- [ ] Fail, implement, add the two report types (GST hidden when the switch is off), Taxes column on Order P&L, Tax/GST in the ledger; all exports include them; commit.

### Task 4: Checks and zip
- [ ] All tests; HANDOFF release order **1. `db push` 2. push the site**; zip `debt-free-gst-28dec`, verified on a fresh public clone.
