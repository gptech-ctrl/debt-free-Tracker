# Add/Edit Parity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`)
> syntax for tracking.

**Goal:** Every Add/Edit pair in the app renders one form with the same fields, order and words;
every form ends with one lime primary and, in Edit, a two-tap Delete link; every payment can be
edited, with debt balances recalculated on the server.

**Architecture:**
- A shared footer (`FormActions`, `DeleteLink`) in `@dft/ui` replaces every form's ButtonRow.
- One migration adds `update_debt_payment` (the offline-sync plan already made
  `delete_debt_payment`) and teaches `bpt_save_expense` to update an existing payment. The same
  debt maths lives in `@dft/core` (`applyPaymentEdit`) for the fake server and previews.
- Each area then changes its own sheets: Edit = the Add form, prefilled. Small api functions
  (`updateDebtPayment`, `updateInvestmentPayment`, `updateTabPayment`) back three new
  offline-queue op kinds, so payment edits save instantly and sync later like everything else.

**Tech Stack:** React 18 + CSS modules (`@dft/ui`), TanStack Query, `@dft/api`, `@dft/core`,
Supabase Postgres (plpgsql, SQL tests), Vitest, Playwright against `apps/user/e2e/fake-supabase.ts`.

**Spec:** `docs/superpowers/specs/2026-12-24-form-parity-design.md` (the parity table and Rules
section are the source of truth for every field list below).

## Global Constraints

- Existing `@dft/ui` components and tokens only (`packages/ui/src/tokens.css`). No new colours.
  Delete link colour is `var(--late)`.
- Footer: Add = one lime primary (existing "Create …"/"Save …" label). Edit = `save_changes` +
  `DeleteLink` (`del` → `del_sure`, 3.5 s). **No Cancel** in any Add/Edit form. Spend Add keeps
  two-tap saving and has no primary.
- Every string in `packages/i18n/src/en.json`, `ml.json` and `added-keys.json`; the parity and usage
  tests pass. New keys and English text exactly as the spec's i18n table.
- Every API call has a handler in `apps/user/e2e/fake-supabase.ts` (it is also the demo).
- Every new app delete has a line in `supabase/tests/99_app_deletes.test.sql`.
- Built after the offline-sync plan (`2026-12-24-offline-sync.md`). Reuse its RPCs, `sendOp`,
  `casUpdate`/`casDelete`, `enqueue` and api signatures; never re-create its functions.
- Migration: `supabase/migrations/20261225000100_form_parity.sql` (after the offline-sync
  `20261224000200`); SQL test `99g_form_parity.test.sql`. Then `pnpm db:types`.
- Every write from a form goes through the offline queue (`enqueue` with an op kind) exactly as
  the offline-sync plan does for its neighbours; the new payment-edit api functions are op
  kinds. Saving stays instant. Do not call `client.from(...)` from components.
- Single spec: `pnpm --filter user exec playwright test --trace off e2e/<file>`. Database:
  `pnpm db:test`. Unit: `pnpm --filter @dft/<pkg> test`.
- Lint 0 warnings; `pnpm format`. No model names in code or commits.
- Commit trailer, in this order:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
  `Claude-Session: https://claude.ai/code/session_01AjyTrKYTDHVvSJhks4as95`
- No push. Delivery is a zip (HANDOFF §15); `db push` of the migration before the site push.
- Owner questions Q1–Q3 (spec end): build the recommended answer unless the owner said otherwise.
  Q1 = "no" drops Task 3 step 5; Q2/Q3 change only the named rule and its test.

## Review Focus

1. **A card or loan paid more than it owed, then that payment edited or deleted.** The balance was
   clamped at 0, so a reversal adds back the whole old principal, not the earlier balance. Ruling:
   accepted, and the same as the offline plan's `delete_debt_payment` (the debt reopens with that
   balance); pinned in Task 2's core and SQL tests so SQL, core and the fake never drift.
2. **Delete tapped twice, or a second device deleted the payment first.** `delete_debt_payment`
   is idempotent (offline plan), so nothing errors. An *edit* of a payment another device
   deleted gets hint `payment_gone`; the offline queue shows it in "Couldn't sync" with Discard.
   Saving the same edit twice changes nothing the second time. (Task 2 SQL test, Task 4 e2e.)
3. **A tab whose first purchase was moved off the tab via Edit spend.** The next-earliest purchase
   becomes the first purchase; with none left, the fields are empty and filling them adds one.
   (Task 6 e2e.)
4. **Two partners and one bill:** one edits the bill to Paid in full while the other adds a part
   payment. Each phone's own check (`billEditPlan`, the `left` limit) passes, then the server's
   `check_bill_paid` refuses the later write with hint `overpaid` / `below_paid`. Saving was
   instant, so the refused op shows in the offline plan's "Couldn't sync" list with the bill's
   name, and the bill row shows the server's values again. (Task 2 SQL test, Task 9 e2e.)
5. **An old credit card with no statement day, opened in Edit.** Statement day is now required, so
   Save shows the field error and focuses it; nothing else is lost. (Task 4 e2e.)

---

### Task 1: Shared form footer and generic keys

**Files:**
- Modify: `packages/ui/src/components/Form.tsx`, `Form.module.css`, `Button.module.css`
- Modify: `packages/i18n/src/en.json`, `ml.json`, `added-keys.json`
- Test: `packages/ui/test/components.test.tsx`

**Interfaces:**
- Produces (exported from `@dft/ui`):
  - `DeleteLink(props: { children: ReactNode; confirmLabel: ReactNode; onConfirm: () => void; disabled?: boolean; timeout?: number }): JSX.Element`
  - `FormActions(props: { primary?: ReactNode; onPrimary?: () => void; busy?: boolean; disabled?: boolean; onDelete?: () => void; deleteLabel?: ReactNode; confirmLabel?: ReactNode; deleteDisabled?: boolean; note?: ReactNode }): JSX.Element`
    — primary is `type="submit"` unless `onPrimary`; no primary when `primary` is undefined.
  - Keys: `save_changes`, `edit_payment`, `edit_settle`, `bz_edit_payout`, `cb_details`,
    `member_used`, `bl_err_none_paid`, `bl_err_part_full`, `bl_full_rest`, `bl_part_many`,
    `tab_first_keep`, `inv_pay_for`, `fund_edit`.

- [ ] **Step 1: Write the failing unit tests** in `components.test.tsx`:
  - `describe('DeleteLink')` › `'arms on the first tap, deletes on the second, disarms after 3.5 s'`:
    first click → text `Tap again to delete`, `onConfirm` not called; second click → called once;
    after `vi.advanceTimersByTime(3500)` from an armed state the text is `Delete` again. It is a
    `button` with `type="button"` and no `danger` fill class (`.armed` absent).
  - `describe('FormActions')` › `'Add: one submit button, no Delete'`: one button, `type="submit"`,
    name = primary. › `'Edit: Save changes then Delete, and no Cancel'`: buttons in DOM order
    `['Save changes', 'Delete']`; `queryByRole('button', {name: 'Cancel'})` is null; `note` text is
    before Delete. › `'read-only: no buttons'`: `primary` undefined, no `onDelete` → 0 buttons.
    › `'busy disables the primary'`.
- [ ] **Step 2: Run** `pnpm --filter @dft/ui test`. Expected: FAIL (`DeleteLink` not exported).
- [ ] **Step 3: Implement** both in `Form.tsx` (reuse `ConfirmButton`'s timer pattern), CSS
  `.actions` (`display: grid; gap: 8px; margin-top: 16px`; primary `width: 100%`) in
  `Form.module.css` and `.deleteLink` (no background/border, `color: var(--late)`, weight 600,
  `min-height: 44px`, centred) in `Button.module.css`. Add the keys (spec table; Malayalam written
  for each; placeholders identical).
- [ ] **Step 4: Run** `pnpm --filter @dft/ui test` and `pnpm --filter @dft/i18n test`. Expected: PASS.
- [ ] **Step 5: Commit**: `Forms: shared footer with a two-tap Delete link`.

### Task 2: Payment-edit RPC, core maths, api functions, sync kinds, fake handlers

Builds on the offline-sync plan (`docs/superpowers/plans/2026-12-24-offline-sync.md`), which is
built first and already provides `record_debt_payment`, `delete_debt_payment` (idempotent),
`deletePayment(client, id)`, `casUpdate`/`casDelete`, `sendOp`, the op kinds
`debtPayment.record|delete`, `tabPayment.add|delete`, `investmentPayment.mark|unmark`,
`biz.billPayment.add|update|delete`, and `bpt_save_expense(…, p_new, p_base)`.

**Files:**
- Create: `supabase/migrations/20261225000100_form_parity.sql`, `supabase/tests/99g_form_parity.test.sql`
- Modify: `packages/api/src/database.types.ts` (regen), `packages/core/src/debts.ts` (+ test),
  `packages/api/src/debts.ts`, `savings.ts`, `tabs.ts`, `business.ts`, `sync.ts`, `index.ts`,
  `apps/user/e2e/fake-supabase.ts`

**Interfaces:**
- Produces:
  - SQL `update_debt_payment(p_id uuid, p_amount numeric, p_paid_on date) returns jsonb`
    → `{id, debt_updated_at, balance, closed}` (same shape as `record_debt_payment`).
  - `bpt_save_expense` (offline signature kept): when `p_payment.id` names a payment of this
    bill, that payment is updated (shrink → before the bill, grow → after); otherwise it is
    inserted with that id, as the offline plan does.
  - `applyPaymentEdit(d: Debt, old: { amount: number; interest: number | null; principal: number | null }, next: number): { balance: number; monthsPaid: number | null; closed: boolean; interest: number | null; principal: number | null }`
    in `@dft/core` (`next = 0` = delete; used by the fake and for the instant on-screen preview).
  - `updateDebtPayment(client, id: string, d: { amount: number; date: string }): Promise<void>`
  - `updateInvestmentPayment(client, id: string, d: { amount: number; paidOn: string }): Promise<void>`
  - `updateTabPayment(client, id: string, d: Omit<TabPaymentDraft, 'tabId'>): Promise<void>`
  - Op kinds `debtPayment.update`, `investmentPayment.update`, `tabPayment.update` in `OpKind`,
    `OpPayloads` and `sendOp` (personal: last write wins, no base). Bill payment edits use the
    existing `biz.billPayment.update|delete` (CAS on the row's `updated_at`).
  - `BizExpenseDraft.pay` is `{ id: string; amount; paidBy; mode; date } | null` (a new payment
    gets a client id, an edited one keeps its id).
  - `TabRecord.purchases: Spend[]` (via `spendFromRow`) and `TabRecord.firstPurchase: Spend | null`
    (earliest `created_at`, ties by smaller id); `fetchTabs` selects `*` for the tab purchases.

- [ ] **Step 1: Write the failing core tests** (`packages/core` debts test) for `applyPaymentEdit`.
  It must agree with `delete_debt_payment` (`principal_part` null → `amount`):
  - loan balance 90,000 after a 10,000 payment with interest 750 / principal 9,250; edit to 12,000
    → interest 750, principal 11,250, balance 88,000; `next = 0` → balance 99,250.
  - chitty instalment 5,000, total 20, months_paid 5 after a 10,000 payment (2 months); edit to
    5,000 → months_paid 4, balance 80,000; `next = 0` → months_paid 3, balance 85,000.
  - card balance 0 and closed after paying 12,000 on a 10,000 bill; `next = 0` → balance 12,000,
    `closed` false (Review Focus 1).
  - paylater balance 600, edit a 400 payment to 1,000 → balance 0, closed true.
  - a debt closed by hand at balance 5,000: an edit keeps `closed` true.
- [ ] **Step 2: Write the failing SQL tests** `99g_form_parity.test.sql` (layout and
  `tests.throws_code` from `99c`), Asha owning the debts, Ben another user, same numbers:
  1. `update_debt_payment` on the loan, chitty, card and paylater cases → `debts.balance`,
     `months_paid`, `closed`, `closed_at` and the payment's `amount`, `paid_on`, `interest_part`,
     `principal_part` as in Step 1; the returned jsonb carries the new balance.
  2. The same call twice → the same result (idempotent). Then `delete_debt_payment` → balance as
     Step 1's delete numbers (the two functions agree).
  3. Amount 0, −1, 1e9+1, or `paid_on` tomorrow → 22023. An unknown id → 22023 hint
     `payment_gone`. Ben on Asha's payment → 42501, nothing changed. `anon` → 42501.
  4. `bpt_save_expense` with `p_payment.id` of the bill's only payment: bill ₹1,000 paid ₹1,000,
     new amount ₹800 → bill 800, payment 800 (shrink order); then ₹1,200 → both 1,200 (grow
     order). A payment id of another bill → 22023, nothing changed. A new id → inserted once,
     a repeat → still one payment (offline rule kept).
- [ ] **Step 3: Run** `pnpm --filter @dft/core test` and `pnpm db:test`. Expected: FAIL.
- [ ] **Step 4: Implement** `applyPaymentEdit` (spec "Data" maths, money to 2 places, interest to
  a whole rupee as `applyPayment`), then the migration: `update_debt_payment` `language plpgsql
  security invoker set search_path = public`, debt locked `for update`, revoke from public/anon,
  grant to authenticated; `create or replace bpt_save_expense` with the offline signature, body
  and grants plus the payment-update branch.
- [ ] **Step 5: Run** `pnpm db:test` (PASS, 99g included), then `pnpm db:types`.
- [ ] **Step 6: api, sync kinds, unit tests.** Add the functions and kinds above. Unit tests:
  `updateDebtPayment` calls rpc `update_debt_payment` with `p_id`, `p_amount`, `p_paid_on`;
  `sendOp('debtPayment.update' | 'investmentPayment.update' | 'tabPayment.update')` call them;
  `fetchTabs` picks the earliest-created purchase as `firstPurchase`; `saveBizExpense` sends
  `p_payment.id`. Run `pnpm --filter @dft/api test`. Expected: PASS.
- [ ] **Step 7: Fake server.** Rpc `update_debt_payment` uses `applyPaymentEdit` on the stored
  rows (403 / 42501 for another user's payment, `payment_gone` for an unknown id);
  `bptSaveExpense` updates a payment whose id exists on that bill. Generic PATCH covers
  `tab_payments` and `investment_payments`. Run
  `pnpm --filter user exec playwright test --trace off e2e/debts.spec.ts`. Expected: PASS.
- [ ] **Step 8: Commit**: `Payments: edit with balances recalculated on the server`.

### Task 3: Spends, events, spend funds

**Files:**
- Modify: `apps/user/src/spend/SpendForm.tsx`, `EventSheet.tsx`, `SpendPage.tsx` (funds),
  `packages/i18n/src/en.json`/`ml.json` (remove `sp_save_changes`, `evn_save`)
- Create: `apps/user/src/spend/FundSheet.tsx` (Q1)
- Test: `apps/user/e2e/spend-edit.spec.ts`, `events.spec.ts`, `habits.spec.ts` (funds)

**Interfaces:**
- Consumes: `FormActions`, `DeleteLink`, `save_changes` (Task 1).
- Produces: `FundSheet({ fund?: Fund; onClose }: …)` and `FundFields` (Name, Monthly, Jar chips)
  shared by the inline Add fund form and the sheet.

- [ ] **Step 1: Write the failing e2e tests:**
  - `spend-edit.spec.ts` › `'Edit spend ends with Save changes and a Delete link under it, no Cancel'`:
    buttons after the chips are `Save changes` then `Delete` (DOM order); `Delete` → text `Tap again
    to delete`, the spend is still in the fake; second tap → gone, toast `Spend deleted` with Undo.
  - `spend-edit.spec.ts` › `'Add an expense and Edit spend show the same fields in the same order'`:
    the labels of the sheet's fields are equal for both (`Amount, Paid from, Date, Note, Event`),
    and Add has no `Save changes` button; a category tap in Add saves (row count +1).
  - `events.spec.ts` › `'event sheet has no Cancel; Edit shows Save changes and the delete note above Delete'`.
    Update `'Delete event (two taps) …'` to tap the link.
  - (Q1) `habits.spec.ts` › `'tap a fund: Edit fund opens filled in, saves, and Delete takes two taps'`:
    Name `Petrol`, Monthly `500`, Jar `Needs` prefilled; change Monthly to 800 → saved budget
    funds has 800; no `×` button on fund rows.
- [ ] **Step 2: Run** `…playwright test --trace off e2e/spend-edit.spec.ts e2e/events.spec.ts e2e/habits.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - `SpendForm`: Edit footer = `FormActions primary={t('save_changes')} onPrimary={save}
    onDelete={…}` (it saves offline as the offline plan made it); Add renders no footer (two-tap stays). The list row ×
    with Undo on the Spend page stays.
  - `EventSheet`: drop Cancel; `FormActions` with `t(event ? 'save_changes' : 'evn_create')` and
    `note={t('evn_delete_note')}`.
  - (Q1) Fund rows become buttons opening `FundSheet`; its Delete removes the fund via
    `b.saveBudget`; the × goes. Inline Add uses `FundFields` with its `sp_fund_add` button.
  - Replace `sp_save_changes` / `evn_save` uses with `save_changes`; delete those two keys.
- [ ] **Step 4: Run** the two specs plus `e2e/habits.spec.ts`. Expected: PASS.
- [ ] **Step 5: Commit**: `Forms: spend, event and fund footers; fund Edit`.

### Task 4: Debts, credit cards, debt payments

**Files:**
- Modify: `packages/api/src/debts.ts` (+ test), `apps/user/src/debts/DebtSheets.tsx`,
  `apps/user/src/debts/sheets.tsx`
- Test: `apps/user/e2e/debts.spec.ts`, `cards.spec.ts`, `states-denied.spec.ts`

**Interfaces:**
- Consumes: op kinds `debtPayment.update` (Task 2) and `debtPayment.delete` (offline plan);
  `FormActions` (Task 1).
- Produces: `debtFields(type: DebtType)` and `debtFormToRow(f: DebtForm)` without the `mode`
  argument; `CARD_BILL_FIELDS: ReadonlySet<DebtField>` = `{'balance','minDue'}`;
  `DebtFormError` adds `'err_min'`; sheet kind `{ kind: 'payEdit'; id: string; payment: string }`.

- [ ] **Step 1: Write the failing unit tests** (api debts test): `DEBT_FIELDS.card` order is
  `name, lender, limit, statementDay*, dueDay*, rate, notes, balance, minDue` with only `name`,
  `limit`, `statementDay`, `dueDay` required; a card with blank Current bill → `balance 0`;
  `minDue 600` with `balance 500` → `{ ok: false, error: 'err_min', field: 'minDue' }`.
- [ ] **Step 2: Write the failing e2e tests:**
  - `cards.spec.ts` › replace `'a new card asks only for its details…'` with
    `'Add card shows Bill details (optional) with Current bill and Minimum due, after Notes'`:
    heading `Bill details (optional)` after the Notes field; save with blanks → `balance 0`, toast
    has "Add this month's bill now"; save with Current bill 5,000 → `balance 5000`, no such action.
  - `cards.spec.ts` › replace `'editing a card still shows its current bill…'` with
    `'Edit card shows the same form with Bill details prefilled from the current bill'`: Statement
    day, Current bill and Minimum due prefilled; field labels list equals the Add list.
  - `cards.spec.ts` › `'an old card without a statement day must get one on Save'` (Review Focus 5).
  - `debts.spec.ts` › `'Delete is in Edit debt, not on the detail sheet'`: detail has `Record
    payment`, `Edit`, `Close`, and no `Delete`; Edit → `Save changes`, `Delete` → two taps →
    `No debts yet`. Update the existing loan test's last lines the same way, and
    `states-denied.spec.ts:59`.
  - `debts.spec.ts` › `'tap a payment in history: Edit payment, change the amount, balance follows'`:
    loan with a ₹10,000 payment (interest 750); tap the row → title `Edit payment`, Amount `10000`
    and its date prefilled → `12000` → the fake debt's balance is 2,000 lower and the row shows
    ₹12,000; `Delete` twice → row gone and the balance is the payment's principal higher; a
    deleting the same payment twice (fake: second call is a no-op) shows no error (Review Focus 2).
- [ ] **Step 3: Run** `…playwright test --trace off e2e/debts.spec.ts e2e/cards.spec.ts`. Expected: FAIL.
- [ ] **Step 4: Implement.**
  - api: one card list; remove `NEW_CARD` and `mode`; `err_min` check.
  - `DebtFormSheet`: render non-bill fields, then (card) a section titled `t('cb_details')` with
    `CARD_BILL_FIELDS`; map `err_min` to `t('cb_err_min')`; footer `t(debt ? 'save_changes' :
    'save')` with Delete (`actions.remove(debt)`, keeps its Undo toast) in Edit; "Add bill now"
    toast action only when Current bill was blank.
  - `DetailSheet`: drop `ConfirmButton`; history rows become buttons → `open({ kind: 'payEdit',
    id: d.id, payment: p.id })`.
  - `PaymentSheet({ debt, payment? })`: prefill amount/date from `payment`; title `edit_payment`;
    save → `actions.editPayment` (enqueue `debtPayment.update`, preview with `applyPaymentEdit`);
    Delete → enqueue `debtPayment.delete`; both refresh
    `debtsKey`.
- [ ] **Step 5: Run** debts, cards and states-denied specs. Expected: PASS.
- [ ] **Step 6: Commit**: `Forms: one card form with Bill details; debt Delete in Edit; edit debt payments`.

### Task 5: Investments, goals, investment payments

**Files:**
- Modify: `apps/user/src/savings/SavingsSheets.tsx`, `apps/user/src/savings/data.ts`,
  `apps/user/src/debts/sheets.tsx` (sheet kind)
- Test: `apps/user/e2e/savings.spec.ts`

**Interfaces:**
- Consumes: op kinds `investmentPayment.update` (Task 2) and `investmentPayment.unmark` (offline
  plan); `FormActions`.
- Produces: sheet kind `{ kind: 'invPayEdit'; id: string; payment: string }`;
  `InvPaymentSheet({ x: InvestmentRecord; payment: InvestmentPaymentRow; onClose })`.

- [ ] **Step 1: Write the failing e2e tests** in `savings.spec.ts`:
  - `'investment detail has Mark next paid, Edit, Stop and no Delete; Delete is in Edit'`.
  - `'goal detail has Edit and Mark achieved and no Delete; Delete is in Edit'`.
  - `'tap a payment in an investment’s history: Edit payment shows For the payment due …, Amount and Paid on'`:
    mark the RD paid, open its detail → `Payment history` lists it; tap → amount `5000` and
    today's date prefilled; change to 4,500 → fake `investment_payments.amount` 4500; Delete twice
    → row gone and the Payments count drops by one.
  - `'investment and goal forms have no Cancel; Edit shows Save changes'`.
- [ ] **Step 2: Run** `…playwright test --trace off e2e/savings.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Footers in `InvFormSheet` / `GoalFormSheet` (Add label `save`); Delete
  via `removeInvestment` / `removeGoal` (their Undo toasts stay); detail sheets lose
  `ConfirmButton`; `InvDetailSheet` gets a `history` list of `x.paymentRows` (newest first, 12),
  rows as buttons; `InvPaymentSheet` fields `inv_pay_for` line, Amount✱ (`amount ?? x.amount`),
  Paid on (max today).
- [ ] **Step 4: Run** `savings.spec.ts`. Expected: PASS.
- [ ] **Step 5: Commit**: `Forms: investment and goal Delete in Edit; edit investment payments`.

### Task 6: Shop tabs and tab payments

**Files:**
- Modify: `apps/user/src/spend/TabSheets.tsx`, `TabPage.tsx`, `tabsData.ts`
- Test: `apps/user/e2e/tabs.spec.ts`

**Interfaces:**
- Consumes: `TabRecord.firstPurchase`, `TabRecord.purchases`, op kinds `tabPayment.update`
  (Task 2), `tabPayment.delete`, `tab.save`, `spend.update`, `spend.add` (offline plan),
  `insertSpend` (Task 2); `SpendSheet edit` (existing).
- Produces: `useTabActions().edit(id, d: TabDraft, first: FirstPurchaseEdit | null)` where
  `FirstPurchaseEdit = { amount: number; spentOn: string; under: string | null }` (`under` null =
  chip not changed); `useTabActions().editPayment(id, d)`; `PayTabSheet({ tab, payment? })`.

- [ ] **Step 1: Write the failing e2e tests** in `tabs.spec.ts`:
  - `'Edit tab shows the first purchase prefilled and saves changes to it'`: open a tab with ₹2,000
    under Wants on 1 Dec; Edit → First purchase `2000`, Bought on `…-12-01`, `Wants` pressed;
    change to 2,500 and Needs → that spend has amount 2500, jar `needs`, same id and note; Bought
    total 2,500.
  - `'a first purchase saved under food stays under food unless a chip is tapped'`.
  - `'Edit tab with no first purchase adds one when the amount is filled'`.
  - `'emptying the first purchase amount shows the inline note and saves nothing'` (Q2;
    `tab_first_keep`, role alert next to the field).
  - `'a first purchase moved off the tab: the next one is shown'` (Review Focus 3).
  - `'Delete tab is in Edit tab (two taps); the page has no Delete tab'`. Update the existing
    open/pay/close/delete test (line ~128).
  - `'tap a payment row: Edit payment, prefilled; Delete link replaces the ×'`: no `×` on rows;
    change ₹500 to ₹700 → Paid 700 and Due follows; Delete twice → payment gone.
  - `'tap a purchase row: Edit spend opens for it'`. Closed tab: rows are not buttons.
- [ ] **Step 2: Run** `…playwright test --trace off e2e/tabs.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - `TabSheet`: always render the first-purchase fields and Count it under; prefill from
    `tab.firstPurchase` (`fund:<id>` → that chip, else its jar); footer `t(tab ? 'save_changes' :
    'tab_open_go')`, Delete (`acts.remove`) in Edit, `tab_delete_note` as `note`.
  - `acts.edit`: enqueue `tab.save`, then `spend.update` of the first purchase (keep `note`,
    `eventId`, `tabId`, `paidWith`; `jar`/`category` only when `under` is set), or `spend.add`
    with a new id when there is none.
  - `TabPage`: remove `ConfirmButton` and the ×; history rows become buttons (payment →
    `PayTabSheet` with `payment`; purchase → `SpendSheet edit={…}` from `tab.purchases`), not
    tappable when the tab is closed.
  - `PayTabSheet`: prefill from `payment`; Full/Half use `due + payment.amount`; title
    `edit_payment`; footer with Delete (`tabPayment.delete`).
- [ ] **Step 4: Run** `tabs.spec.ts` and `spend-edit.spec.ts`. Expected: PASS.
- [ ] **Step 5: Commit**: `Forms: tab Edit shows its first purchase; edit tab payments`.

### Task 7: Split groups, expenses, settlements

**Files:**
- Modify: `apps/user/src/split/SplitSheets.tsx`, `supabase/migrations/20261225000100_form_parity.sql`
- Test: `apps/user/e2e/split.spec.ts`, `supabase/tests/99g_form_parity.test.sql`

**Interfaces:**
- Consumes: `FormActions`, `memberUsed`, `GroupRecord.isOwner`, `bz_owner_only`, `member_used`.

- [ ] **Step 1: Write the failing e2e tests** in `split.spec.ts`:
  - `'a member of someone else’s group sees the name and Remove disabled with Only the owner can change this.'`:
    as Ben in Asha's group: name input `disabled`, the note visible, saved members' × disabled;
    Ben adds "Ravi" and removes his own unsaved row; Save → fake gains Ravi, name unchanged; no
    Delete link.
  - `'removing a member who has expenses shows an inline error on that row'`: as owner, × on Meera
    (in an expense) stays; tap → role alert `Meera is in an expense or settlement, so they can't
    be removed.` under that row; Save → Meera still in the fake.
  - `'expense view has Edit and no Delete; Delete is in Edit expense (two taps) with Undo'`.
  - `'Edit settlement title and footer'`: title `Edit settlement`, `Save changes`, `Delete`.
  - `'group, expense and settle forms have no Cancel'`.
- [ ] **Step 2: Run** `…playwright test --trace off e2e/split.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** `GroupForm`: `disabled={!!g && !g.isOwner}` on the name with
  `hint={t('bz_owner_only')}`; saved-member × disabled for non-owners (one `bz_owner_only` note
  under Members); × always shown for non-owner rows, and a used member's tap sets a per-row error
  (`member_used`, `FieldNote`). Footer: `t(g ? 'save_changes' : 'save')`, Delete only for the
  owner (`del_sure` replaces `del_group_sure`). `ExpenseForm`: footer with Delete + Undo
  (enqueue `split.expense.delete`; Undo cancels the queued op or enqueues `split.expense.save`
  with the old row, as the offline plan does for spends); `ExpenseView` drops `ConfirmButton`.
  Server side, in `20261225000100_form_parity.sql`: `create or replace split_save_group` (offline
  signature kept) so a non-owner who changes the name or removes a saved member is refused with
  hint `owner_only` instead of updating 0 rows; SQL test in `99g_form_parity.test.sql`
  (`Ben renaming Asha's group → owner_only; Ben adding a member → ok`). `SettleForm`: title
  `t(s ? 'edit_settle' : 'settle_up')`, footer.
- [ ] **Step 4: Run** `split.spec.ts`. Expected: PASS.
- [ ] **Step 5: Commit**: `Forms: split owner-only fields, inline member errors, Delete in Edit`.

### Task 8: Business project, partners, owner-only, delete by name

**Files:**
- Modify: `apps/user/src/business/sheets.tsx` (ProjectForm), `BusinessPage.tsx` (Settings tab)
- Test: `apps/user/e2e/business.spec.ts`, `your-data.spec.ts` (line ~131 check)

**Interfaces:**
- Consumes: `FormActions`, `partnerUsed`, `bz_owner_only`, `bz_err_used`, `bz_delete_h`,
  `bz_delete_p`, `bz_name`, `bz_delete`.

- [ ] **Step 1: Write the failing e2e tests** in `business.spec.ts`:
  - `'a partner who is not the owner can open Edit project and sees every field disabled with the note'`:
    Settings → `Edit project` visible; every input/select/chip in the sheet `disabled`; text
    `Only the owner can change this.` once; no `Save changes`, no `Delete`.
  - `'removing a partner with entries shows an inline error next to them'`: owner taps `Remove` on
    a partner who paid a bill → role alert with `bz_err_used` text in that card; Save keeps them.
  - `'Delete project needs the project name typed'`: Settings → `Delete project` → `Delete this
    project?`, the field, a disabled `Delete project` button; type `christmas plum cake ` (other
    case, trailing space) → enabled; tap once → navigates to `/business`, project gone.
  - `'a closed project shows no Edit project for anyone'` (stays as today).
  - `'project form has no Cancel; Edit says Save changes'`.
- [ ] **Step 2: Run** `…playwright test --trace off e2e/business.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** `ProjectForm`: `ro = !!p && !p.isOwner`; every control gets
  `disabled={ro}` (ChipGroup options too), one note at the top; footer `primary={ro ? undefined :
  t(p ? 'save_changes' : 'bz_create')}`. Remove buttons show for every non-owner row; for a used
  partner a tap sets the inline error instead of removing; the always-on muted `bz_err_used` line
  goes. Settings: `Edit project` for every partner when not closed; the delete `ConfirmButton`
  becomes the typed-name block from the spec.
- [ ] **Step 4: Run** `business.spec.ts` and `your-data.spec.ts`. Expected: PASS.
- [ ] **Step 5: Commit**: `Forms: project Edit for every partner, inline partner errors, delete by name`.

### Task 9: Business bills, bill payments, receipts

**Files:**
- Create: `apps/user/src/business/billEdit.ts`, `apps/user/src/business/billEdit.test.ts`
- Modify: `apps/user/src/business/sheets.tsx` (ExpenseForm, PayBillForm, sheet kind)
- Test: `apps/user/e2e/business-bills.spec.ts`, `business-more.spec.ts` (receipt)

**Interfaces:**
- Consumes: `saveBizExpense` with `pay.id` (Task 2, op `biz.expense.save`), op kinds
  `biz.billPayment.update|delete` with the row's `updated_at` as base (offline plan).
- Produces: biz sheet `{ k: 'billPay'; p: string; id: string; pay?: string }`; pure helper in
  `business/billEdit.ts`: `billEditPlan(e: { amount: number; paid:
  number; pays: { id: string; amount: number }[] }, pick: 'full' | 'part' | 'none', A: number, P:
  number): { error?: { field: 'paid' | 'part' | 'amount'; key: Key; x?: number; n?: number }; pay:
  { id?: string; amount: number } | null }`.

- [ ] **Step 1: Write the failing unit test** `billEdit.test.ts` for `billEditPlan` (spec
  rules): none with ₹500 paid → `bl_err_none_paid` x 500; none with 0 paid →
  pay null; part n=1 P=300 → `{id, amount: 300}`; part n≥2 with paid = A → `bl_err_part_full`;
  full n=1 → `{id, amount: A}`; full n=2 paid 600 of 1,000 → `{amount: 400}` (no id); A below paid
  with n≥2 → `bl_below_paid_x`.
- [ ] **Step 2: Write the failing e2e tests** in `business-bills.spec.ts`:
  - `'Edit bill shows Paid in full / Part paid / Not paid yet prefilled, with Paid by and Mode'`:
    a bill paid ₹1,000 by Ravi via UPI → `Paid in full` pressed, Paid by `Ravi`, Mode `UPI`; a
    part-paid one → `Part paid` and Amount paid `400`; an unpaid one → `Not paid yet` and Pay by.
  - `'picking Not paid yet on a paid bill shows the inline error and changes nothing'`: text
    `Already paid ₹500. Remove that payment first, or pick Part paid.` next to the chips; Save →
    fake unchanged; pick Part paid → the error goes.
  - `'Part paid → Paid in full on a bill with two payments saves the rest as a new payment today'`
    (Q3): hint `₹400 more will be saved as paid today.`; after Save the fake has 3 payments and
    the row shows `Paid`.
  - `'Edit a paid-in-one-go bill to a lower amount moves its payment with it'` (one rpc call).
  - `'bill amount below what is paid shows the inline error'` (existing message, two payments).
  - `'tap a bill payment: Edit payment prefilled; Delete link replaces the ×'`: from the Pay sheet
    and from the bill's Edit list; amount limit counts this payment as unpaid.
  - `'a payment the server refuses as overpaid lands in Couldn't sync and the bill shows the server values'`
    (Review Focus 4; the fake's `touch` adds Ben's payment first).
  - `'receipt: attach on Add, view and replace on Edit'` (existing flow, footer updated).
- [ ] **Step 3: Run** `pnpm --filter user test billEdit` and
  `…playwright test --trace off e2e/business-bills.spec.ts`. Expected: FAIL.
- [ ] **Step 4: Implement.** One `ExpenseForm` body for both modes: status chips prefilled from
  `e.status` (`paid`→full, `part`→part, else none); Amount paid prefilled for n=1; n≥2 read-only
  with `bl_part_many` and disabled Paid by/Mode for Part paid; `bl_full_rest` for full n≥2; Pay by
  for part and none; personal forces full. Submit runs `billEditPlan`, shows `error` next to its
  field (chips error under the ChipGroup, role alert), else one `saveBizExpense` with `pay`. The
  bill's payments list rows open `billPay` with `pay`. `PayBillForm({ p, id, pay? })`: prefill,
  `edit_payment` title, `left + this` limit, footer with Delete; × removed. Footers: `bz_save_exp`
  / `save_changes`, Delete (`deleteBizExpense`).
- [ ] **Step 5: Run** the unit test, `business-bills.spec.ts` and `business-more.spec.ts`. Expected: PASS.
- [ ] **Step 6: Commit**: `Forms: bill Edit matches Add (status, Paid by, Mode); edit bill payments`.

### Task 10: Products, orders, order payments, payouts

**Files:**
- Modify: `apps/user/src/business/sheets.tsx` (ProductForm, OrderForm, PaymentForm, PayoutForm)
- Test: `apps/user/e2e/business.spec.ts`

**Interfaces:**
- Consumes: `FormActions`, `edit_payment`, `bz_edit_payout`.

- [ ] **Step 1: Write the failing e2e tests** in `business.spec.ts`:
  - `'product, order, payment and payout: Add has one primary; Edit has Save changes and Delete, no Cancel'`
    (open each Add and Edit sheet in the plum cake fixture; for Edit, Delete arms then deletes).
  - `'Edit payment and Edit payout titles'`: `Edit payment` / `Edit payout` in Edit, `Record
    payment` / `Record payout` in Add.
  - `'payout with the same partner twice shows the error in the form'` (role alert, inside the
    sheet, next to the To field).
- [ ] **Step 2: Run** `…playwright test --trace off e2e/business.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** footers (Add labels `save`, `bz_save_order`, `bz_save_pay`,
  `bz_save_payout`; Edit `save_changes`; Delete via the existing delete functions), titles, and
  payout errors as `Field error` on To (`bz_err_same`) and Amount (`bz_err_amount`).
- [ ] **Step 4: Run** `business.spec.ts`. Expected: PASS.
- [ ] **Step 5: Commit**: `Forms: product, order, payment and payout footers and titles`.

### Task 11: Sweep, docs, full checks

**Files:**
- Create: `apps/user/e2e/forms.spec.ts`
- Modify: `docs/UI_UX_SPEC.md` (forms section), `docs/HANDOFF.md` (status, §10 "Add/Edit parity",
  migration list), `docs/SRS.md`, `docs/REQUIREMENTS.md` (FR-FORM-01…05 done), gallery if it shows
  form footers (`apps/user/src/gallery/Gallery.tsx`: add `FormActions`)

- [ ] **Step 1: Write the sweep** `forms.spec.ts` › `'no Add or Edit sheet has a Cancel button'`:
  with sample data, open every sheet in the parity table (Add and Edit) and assert
  `getByRole('dialog').getByRole('button', { name: 'Cancel' })` has count 0, and in Edit the last
  two buttons are `Save changes`, `Delete` (spend Edit included; spend Add has no primary).
  › `'every form fits at 320 px in Malayalam'` using `expectFits` on the footer.
- [ ] **Step 2: Run** `…playwright test --trace off e2e/forms.spec.ts`. Expected: PASS (fix any
  form the sweep finds).
- [ ] **Step 3: Update the docs** listed above.
- [ ] **Step 4: Run every check.** Each must pass:
  `pnpm db:test`; `pnpm db:types` then `git diff --exit-code packages/api/src/database.types.ts`;
  `pnpm test`; `pnpm --filter user e2e`; `pnpm --filter admin e2e`; `pnpm --filter user e2e:pages`;
  `pnpm --filter user e2e:crawl`; `pnpm demo:build`; `pnpm lint`; `pnpm format` then
  `git diff --exit-code`; `pnpm audit`.
- [ ] **Step 5: Commit** `Add/Edit parity: docs`. Hand back for the whole-branch review and the zip
  (HANDOFF §15; STEPS.txt says `db push` for the form-parity migration before the site push).
