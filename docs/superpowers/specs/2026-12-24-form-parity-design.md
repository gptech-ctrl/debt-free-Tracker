# Add/Edit parity across the whole app: design

Date: 24 Dec 2026. Branch: `claude/glass-undo` (built after Glass bar + Undo, the floating +, and
offline sync, in that order). Covers v2.1 addendum §3 (FR-FORM-01…05) and the owner's decisions of
23 Dec (`decisions.md` §4). The owner approves this design before any building.

## Intent

The owner's words: "earlier I asked to make the edit page similar to the add page but the edit page
lacks many of the options in the add screen", e.g. a Business bill's Edit has no **Paid by** and no
**Paid in full / Part paid / Not paid yet**. Whatever you could choose when you created something,
you can see and change when you edit it, in the same place, with the same words.

## Decided by the owner (binding)

1. One form per entity. Add and Edit differ only in the title ("New …" / "Edit …"), prefilled
   values, the primary label, and a two-tap **Delete** under it in Edit.
2. Bottom of every form: Add has one lime primary ("Create …" or "Save …"). Edit has one lime
   **Save changes** and under it a plain `--late` text **Delete** that arms to **Tap again to
   delete** (never a popup). **No Cancel button**; the sheet's × closes it.
3. Delete moves INTO the Edit form for debts, investments, goals and split expenses, and leaves
   their detail screens.
4. Every payment kind gets an Edit form (the Add form, prefilled) with the two-tap Delete: debt
   payments, investment payments, shop tab payments, business bill payments. The one-tap × deletes
   go away. Balances recalculate on the server.
5. Spend Add keeps two-tap saving (tap a category = save). Same fields, same order as Edit.
6. Shop tab Edit shows the first purchase (amount, date, "Count it under") prefilled and editable.
7. Split groups: only the owner renames the group or removes members; anyone adds members and
   expenses. Non-owners see those controls disabled with "Only the owner can change this."
8. Business project, non-owner partners: can open Edit project and see the owner-only fields
   disabled with the same note. Closed projects stay read-only for everyone.
9. Credit card form (Add = Edit): Name, Bank, Limit, Statement day*, Due day*, Rate, Notes, then a
   **"Bill details (optional)"** section with Current bill and Minimum due.
10. Business bill Edit shows the status chips, Paid by and Mode as Add does, prefilled. A status
    that doesn't fit the recorded payments shows an inline error next to the chips, e.g. "Already
    paid ₹500. Remove that payment first, or pick Part paid." Nothing changes until it fits. An
    amount edited below what is paid shows the existing inline error.
11. Removing a partner or split member who has entries: the Remove control stays visible; tapping
    it shows an inline error next to that row.
12. Business project delete: type the project name to confirm. Everything else stays two-tap.
13. Use existing `@dft/ui` components and tokens only. No new colours. Delivery is a zip, no push.

## Goals

- Every Add/Edit pair in the table below renders one component with the same fields and order.
- A shared footer in `@dft/ui`, so every form ends the same way.
- Payment edits that keep debt balances right, on the server, so offline edits stay correct.

## Non-goals

- Changing a debt's **type** or an investment's **kind** after creation. Both are picked on a
  separate type grid before the form opens (Add) and show as the type line above the form in both
  modes; the fields themselves depend on the type. Changing it would rewrite payment history.
- Invoices and quotes (a document builder, not a record form), the Close project sheet, the
  profit-share income action, profile, password, settings and calculators.
- New Undo flows. Deletes keep today's toasts (with Undo where there is one today).

## Anti-goals (a failure even if it works)

- An Edit form that hides a choice the Add form offered for that record.
- A payment edit that leaves a debt's balance or months paid wrong, or a bill paid above its amount.
- A non-owner believing a change saved when the server refused it (today a split rename by a
  non-owner silently does nothing: RLS updates 0 rows).
- Spend Add becoming slower than "type amount, tap category".

## Shared footer (`packages/ui/src/components/Form.tsx`)

```tsx
<FormActions primary={t(edit ? 'save_changes' : 'bz_create')} busy={busy}
  onDelete={edit ? remove : undefined} deleteLabel={t('del')} confirmLabel={t('del_sure')}
  note={edit ? t('evn_delete_note') : undefined} />
```

- `FormActions` renders a column: the lime `Button variant="primary"` (full width, `type="submit"`
  unless `onPrimary` is given), then, only when `onDelete` is set, an optional small muted `note`
  and a `DeleteLink`. `primary` is optional: a read-only form (non-owner project) has no buttons.
- `DeleteLink` is a text button: no fill, no border, colour `var(--late)`, weight 600, min height
  44px, centred. First tap arms it (label → `confirmLabel`, `aria-live="polite"`), a second tap
  within 3.5 s runs `onConfirm`, otherwise it disarms. Same timing as `ConfirmButton`, which stays
  for non-form places (Your data erase, delete account, gallery).
- CSS: `.actions` (grid, gap 8px, margin-top 16px) in `Form.module.css`; `.deleteLink` in
  `Button.module.css`. Existing tokens only.

## i18n

New keys (en, ml, `added-keys.json`):

| Key | English |
|---|---|
| `save_changes` | Save changes |
| `edit_payment` | Edit payment |
| `edit_settle` | Edit settlement |
| `bz_edit_payout` | Edit payout |
| `cb_details` | Bill details (optional) |
| `member_used` | {name} is in an expense or settlement, so they can't be removed. |
| `bl_err_none_paid` | Already paid {x}. Remove that payment first, or pick Part paid. |
| `bl_err_part_full` | Already paid {x}, the whole bill. Pick Paid in full, or remove a payment first. |
| `bl_full_rest` | {x} more will be saved as paid today. |
| `bl_part_many` | Paid in {n} payments. Tap a payment below to change it. |
| `tab_first_keep` | To remove the first purchase, delete it from the tab's history. |
| `inv_pay_for` | For the payment due {d} |
| `fund_edit` | Edit fund (only if Q1 is yes) |

Reused: `del` (Delete), `del_sure` (Tap again to delete), `bz_owner_only`, `bz_err_used`,
`bl_below_paid_x`, `bl_err_part`, `cb_err_min`, `history`, `evn_delete_note`, `tab_delete_note`,
`bz_err_same`, `bz_err_amount`, `bz_delete_h`, `bz_delete_p`, `bz_name`, `bz_delete`.
`sp_save_changes` and `evn_save` are replaced by `save_changes` and removed. Per-entity delete
labels (`sp_delete_spend`, `evn_delete`, `bz_delete_exp`, …) are no longer used by forms.

## Parity table

"Footer" below always means the shared footer: Add primary as listed, Edit **Save changes** +
Delete link, no Cancel. ✱ = required.

| Entity (file) | Add fields, in order | Edit today | Change |
|---|---|---|---|
| Spend (`spend/SpendForm.tsx`) | Amount, Paid from, Date, Note, Event; category chips by jar (tap saves) | Same fields; Save changes + red-fill Delete side by side | Footer under the chips. Add keeps two-tap (no primary). Row × with Undo on the Spend list stays. |
| Event (`spend/EventSheet.tsx`) | Name✱, Budget, Start✱, End, Kind chips, Notes; "Create event" | Same; Cancel + "Save changes"; Delete below | Remove Cancel. Footer; `evn_delete_note` as the note. |
| Spend fund (`spend/SpendPage.tsx` AddFund) | Name✱, Monthly✱, Jar chips; "Add fund" | No Edit; one-tap × on the row | **Q1.** Tap a fund row → `FundSheet` (same fields); Delete in it; × goes. |
| Shop tab (`spend/TabSheets.tsx` TabSheet) | Shop✱, Purpose, Clear by, First purchase (₹), Bought on, Count it under chips + note; "Open tab" | Shop, Purpose, Clear by only; Cancel + Save | Show the first-purchase fields, prefilled (see rules). Footer. Delete tab moves here from the tab page. |
| Tab purchase | It is a spend (Spend form, from "+ Purchase") | History row not tappable | Tap a purchase row on the tab page → Edit spend. |
| Tab payment (`PayTabSheet`) | Amount✱ (+ Full / Half buttons), Date, Paid by (mode), Note; "Save payment" | None; one-tap × on the history row | Tap a payment row → same sheet, "Edit payment", prefilled; Delete link; × goes. |
| Debt: loan, gold, chitty, pay later, lent, borrowed (`debts/DebtSheets.tsx`) | Type grid, then `DEBT_FIELDS[type]` + chitty "Prize taken"; "Save" + Cancel | Same fields; Delete only on the detail sheet | Footer (Add "Save"); Delete moves into Edit; detail sheet keeps Record payment, Edit, Close/Reopen. |
| Credit card | Name✱, Bank, Limit✱, Rate, Statement day✱, Due day✱, Notes (no bill) | Name, Bank, Limit, Current bill✱, Min due, Rate, Due day✱, Statement day (optional), Notes | One list: Name✱, Bank, Limit✱, Statement day✱, Due day✱, Rate, Notes, then **Bill details (optional)**: Current bill, Minimum due. |
| Card bill (`CardBillSheet`) | The monthly statement action (Total bill, Min due) | n/a | Unchanged: an action, not a record. Its fields match the card's Bill details. |
| Debt payment (`PaymentSheet`) | Card chips (Full bill, Minimum), Amount, Date; "Save" + Cancel | None; history rows are text | Tap a history row → same sheet, "Edit payment", prefilled; Delete link; server recalculates. |
| Investment / insurance (`savings/SavingsSheets.tsx`) | Kind grid, then Name✱, Provider, Amount/Premium✱, Frequency, Start✱, Years, Months, Return, Cover/Maturity or Current value, For retirement, Notes, preview | Same; Delete on the detail sheet | Footer; Delete moves into Edit; detail keeps Mark next paid, Edit, Stop/Resume. |
| Investment payment | One-tap "Mark next paid" (amount = instalment, paid today) | None (Undo toast only) | Detail sheet gains a "Payment history" list; tap a row → `InvPaymentSheet`: "For the payment due {d}", Amount, Paid on; Delete link (= unmark). |
| Goal | Name✱, Category, Monthly✱, Target✱, Start✱, Saved so far, Need by, Bank interest, preview | Same; Delete on the detail sheet | Footer; Delete moves into Edit; detail keeps Edit, Mark achieved/Reopen. |
| Split group (`split/SplitSheets.tsx`) | Name✱, You + member rows (name, invite, ×), + Add member | Same; × hidden for used members; anyone can rename (server refuses silently) | Footer, owner-only Delete. Non-owner: name disabled + note, × on saved members disabled + note. Used member: × stays, tap → inline `member_used`. |
| Split expense | Title✱, Amount✱, Paid by, Date, Category, Split how chips, member rows | Same; Delete on the view sheet | Footer; Delete moves into Edit; view sheet keeps Edit. |
| Settlement | Who paid, To whom, Amount✱, Date | Same; title "Settle up" in both | Title "Edit settlement" in Edit. Footer. |
| Business project (`business/sheets.tsx` ProjectForm) | Name✱, Description, Start, End, Split rule chips, Rest chips (fixed), partner cards (name, invite, share %, fixed fee, Remove), + Add partner; "Create project" | Owner only; used partners lose Remove and get a muted line | Non-owners can open it: every field disabled, one `bz_owner_only` note, no buttons. Used partner: Remove stays, tap → inline `bz_err_used`. |
| Business bill (ExpenseForm) | Title✱, Amount✱, Date, Supplier, Category chips, Personal switch, Paid? chips (Paid in full / Part paid / Not paid yet), Amount paid (part), Paid by, Mode, Pay by (none), Attach receipt | No Paid? chips; Paid by + Mode only when paid in one go; Pay by when unpaid; list of payments | Same as Add, prefilled; Pay by shows for Part paid and Not paid yet in both. Rules below. |
| Bill payment (PayBillForm) | Bill, payments list, Left, Amount✱ (+ Pay all), Who paid chips, Date, Mode; "Save payment" | None; one-tap × per payment | Tap a payment (here or in bill Edit) → same sheet, "Edit payment", prefilled; Delete link; × goes. |
| Product | Name✱, Spec, Price✱, Cost; "Save" | Same; Delete button in a row with Cancel | Footer. |
| Order | Customer✱, Phone, Email, Address, Items, Discount, Delivery charge, Order date, Deliver on, Status chips, Notes, Total | Same | Footer. |
| Order payment (PaymentForm) | Order line, Amount✱, Date, Received by, Mode; title "Record payment" | Same, same title | Title `edit_payment` in Edit. Footer. |
| Payout | From, To, Amount✱, Date, Mode; title "Record payout" | Same, same title | Title `bz_edit_payout`; amount error moves into the Amount field. Footer. |

## Rules

**Owner-only (split group, business project).** The control gets `disabled`; the note
`bz_owner_only` shows once, under the field (split name) or at the top of the form (project).
Rows the non-owner just added in this sheet stay editable and removable. The server already
enforces both (`split_groups_update`, `split_members_delete`, `bpt_*` policies), so no migration.

**Removing someone with entries.** `memberUsed` / `partnerUsed` decide it. The button stays; a tap
sets an inline `FieldNote` (role alert) under that row and does not remove the row.

**Credit card form.** `DEBT_FIELDS.card` becomes the one list in decision 9; `NEW_CARD` and the
`mode` argument of `debtFields`/`debtFormToRow` are removed. Current bill is optional (blank = 0);
Minimum due > Current bill → `cb_err_min` on Minimum due. After Add, the "Add this month's bill
now" toast action shows only when Current bill was left blank. An old card without a statement
day must get one on its next save (✱ applies).

**Shop tab first purchase.** The first purchase is the tab's purchase (spend with this `tab_id`)
with the earliest `created_at` (ties: smallest id). It is what "Open tab" created, or, for a tab
opened empty, the first purchase added later. Edit prefills Amount, Bought on, and Count it under
(`fund:<id>` category → that fund chip; otherwise the spend's jar chip). Saving updates the tab,
then that spend's `amount`, `spent_on`, and — only if a chip was changed — `jar`/`category`; its
note and event stay. No first purchase: filling Amount adds one (as Add). Amount emptied while one
exists → inline `tab_first_keep` (Q2).

**Business bill Edit.** `n` = payments recorded, `paid` = their sum, `A` = the bill amount.
- *Not paid yet*: fits only when `n = 0`; else `bl_err_none_paid` with `paid`, next to the chips.
- *Part paid*: `n ≤ 1` → Amount paid (prefilled), Paid by, Mode (prefilled from the payment);
  saving creates or updates that one payment; needs `0 < P < A` (`bl_err_part`). `n ≥ 2` → Amount
  paid shows `paid`, read-only, hint `bl_part_many`; Paid by/Mode disabled; needs `paid < A`, else
  `bl_err_part_full`.
- *Paid in full*: `n = 0` → one payment of `A`; `n = 1` → that payment becomes `A` (as today's
  "paid in one go"); `n ≥ 2` → a new payment of `A − paid`, today, by the chosen Paid by/Mode,
  with hint `bl_full_rest` (Q3). Personal bills are always Paid in full, as in Add.
- Amount below `paid` (when the payment does not move with it) → `bl_below_paid_x` on Amount.
- Pay by is kept for Part paid and Not paid yet, cleared for Paid in full.
- One server call: `bpt_save_expense` updates the payment whose `id` it is sent (see Data) and
  orders the two writes so `check_bill_paid` passes. The client's two-step shrink/grow logic goes.

**Payment edits.** Rows become buttons (`role="button"`, Enter/Space) that open the Add sheet with
the payment. Amount limits in Edit count this payment as unpaid (bill: `left + this`; tab: `due +
this`). Closed tabs and closed projects: rows are not tappable (as the × was hidden). Every edit
saves instantly and syncs through the offline queue (`2026-12-24-offline-sync` plan, built first):
- Debt payment → new op `debtPayment.update` (`updateDebtPayment` → `update_debt_payment`);
  delete → the offline plan's `debtPayment.delete` (`delete_debt_payment`, idempotent).
- Investment payment → new op `investmentPayment.update` (amount, paid_on); delete → the offline
  plan's `investmentPayment.unmark`. No stored totals, so a plain update.
- Tab payment → new op `tabPayment.update` (amount, paid_on, mode, note); delete →
  `tabPayment.delete`. Totals are computed, so a plain update.
- Bill payment → the offline plan's `biz.billPayment.update|delete` (CAS on `updated_at`, clashes
  go to "Couldn't sync"). `check_bill_paid` guards amounts.

**Deletes.** Into Edit forms: debt, investment, goal, split expense (decision 3), shop tab (its only
Edit is the tab sheet; same rule), spend fund (Q1), and every payment. Business project delete stays
on the Settings tab: tapping "Delete project" reveals `bz_delete_h`, `bz_delete_p`, a Project name
field, and a `danger` "Delete project" button enabled only when the typed name equals the project
name (trimmed, case-insensitive). It stays there because closed projects have no Edit form and
must still be deletable.

## Data (one migration, `20261225000100_form_parity.sql`, after the offline-sync migrations)

The offline-sync plan already adds `record_debt_payment`, `delete_debt_payment` and the new
`bpt_save_expense(…, p_new, p_base)`. This migration adds:

- `update_debt_payment(p_id uuid, p_amount numeric, p_paid_on date) returns jsonb`
  (`{id, debt_updated_at, balance, closed}`, as `record_debt_payment`); `security invoker`,
  `search_path = public`, `authenticated` only. It locks the debt (`for update`) and sets it as
  if the old payment were replaced by the new one, agreeing with `delete_debt_payment` (which is
  the same rule with a new amount of 0):
  - loan, gold: interest kept as `least(old.interest_part, new)`; balance += old principal
    (`coalesce(principal_part, amount)`) − new principal;
  - chitty: months(x) = `greatest(1, round(x / instalment))` (0 for a delete); months_paid
    = clamp(months_paid − months(old) + months(new), 0, total_months); balance = (total −
    months_paid) × instalment;
  - card, pay later, lent, borrowed: balance += old.amount − new;
  - balance rounded to 2 places, never below 0; ≤ 0.5 → 0 and closed (closed_at kept or now);
    a debt the payments had closed at 0 that comes back above 0.5 reopens (closed false,
    closed_at null). A debt closed by hand with money left stays closed.
  - Errors: amount ≤ 0 or > 1e9, or date after `today_ist()` → 22023; unknown id → 22023 hint
    `payment_gone`; another user's payment → 42501. The same values twice change nothing.
  - The same maths lives in `@dft/core` as `applyPaymentEdit` for the instant on-screen value and
    the fake server.
- `create or replace bpt_save_expense` (the offline signature): when `p_payment.id` names a payment
  of this bill, update it instead of inserting (amount down → before the bill, up → after); an id
  of another bill → 22023. Otherwise insert with that id, as the offline plan does.
- No change to `investment_payments`, `tab_payments` (computed totals, existing update policies).

## Testing

- SQL `99g_form_parity.test.sql`: every rule above with numbers, other users refused, anon refused.
- `@dft/core` unit tests for `applyPaymentEdit` with the same numbers as SQL.
- `@dft/ui` tests for `FormActions` and `DeleteLink`.
- Playwright per area, named in the plan; the fake server mirrors each RPC.

## Owner questions (answered 2026-12-21: all recommended answers approved by the owner)

- **Q1.** Spend funds (your own categories on the Spend page) have Add but no Edit, only a one-tap
  ×. Give them an Edit form with the two-tap Delete? Recommended: **yes**.
- **Q2.** Shop tab Edit: emptying the first purchase's amount. Recommended: **refuse with
  "To remove the first purchase, delete it from the tab's history."** (no silent spend delete).
- **Q3.** A part-paid bill with several payments set to "Paid in full" in Edit. Recommended:
  **save the rest as one new payment today, by the chosen Paid by and Mode.**
