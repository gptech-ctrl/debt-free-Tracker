# Cards, Home, Spending and + Menu Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Credit and debit cards in one card-shaped list, a required description for Others, a new
Home order with a monthly graph, Spending pills, and icons in the + menu.

**Architecture:** `debts.card_kind` marks a debit card. `useDebts()` drops debit cards in one place,
so its other readers stay as they are; the few screens that need every card use `useAllDebts()`.
Others reuses existing notes columns and adds `note` to three tables. The graph is computed from
spends Home already loads.

**Tech Stack:** React 18, TanStack Query, CSS modules, Supabase Postgres (RLS), Vitest, Playwright
with `apps/user/e2e/fake-supabase.ts`.

**Spec:** `docs/superpowers/specs/2026-12-26-cards-home-sprint-design.md`

## Global Constraints

- **Only the screens in the spec change.** New props on shared components are optional, and without
  them the component renders exactly the same markup and styles.
- No new dependency, font or network request on Home. No `CACHE_VERSION` bump (new columns are nullable).
- Colours: `--card-credit: #3a2a7d`, `--card-debit: #0f5550` in `packages/ui/src/tokens.css`. No others.
- Do not edit migrations up to `20261225000100`. New one: `20261226000100_cards_others.sql`; rent: `20261226000200_rents.sql`.
- SQL functions stay SECURITY INVOKER, revoked from public and anon, granted to authenticated.
- Every string in `en.json`, `ml.json` and `added-keys.json`; remove keys that become unused.
- Fits at 320px in Malayalam. Light and dark. Touch targets ≥ 44px.
- Saves go through the existing offline queue.
- **Least code that works (owner's instruction).** Reuse before writing: existing components, helpers
  and CSS classes first. No helper, prop, file or option used only once unless a test needs it. No
  handling for cases that cannot happen. No refactors or tidying nearby. If a diff could be half the
  size, make it half the size. Every changed line traces to the spec. Reviewers treat avoidable code
  as Important. This never means dropping a spec rule, a test or an accessibility need.
- Test first. `pnpm typecheck`, `pnpm lint` (0 warnings), `pnpm format:check`.
- No model names in code or commit subjects. No push: delivery is a zip.
- Commit trailer, in this order:
  `Co-Authored-By: Claude Sonnet 5.6 <noreply@anthropic.com>`
  `Claude-Session: https://claude.ai/code/session_01AjyTrKYTDHVvSJhks4as95`

## Review Focus

1. **A debit card leaking into a debt figure** (debt list, plan, breakdown, dues, calendar,
   reminders page, CSV, admin user page): it must appear in none of them. (Task 2)
2. **Switching to Debit on a phone that is behind:** the bill arrived from another phone. The server
   refuses it and the change lands in "Couldn't sync"; the bill is not lost. (Tasks 1 and 2)
3. **Queued offline bill or Split edits made by the old version** carry no `note` key: landing must
   not clear a description saved elsewhere. (Task 1)
4. **Others tapped, then another category tapped:** the second category saves in one tap and the
   prompt goes. Spaces only is blank. (Task 3)
5. **Long names on the card face** (120 characters, Malayalam, 320px): cut with an ellipsis; the
   pill never moves or shrinks. (Task 2)

---

### Task 1: Data: card kind, notes, monthly totals

**Files:**
- Create: `supabase/migrations/20261226000100_cards_others.sql`, `supabase/tests/99h_cards_others.test.sql`
- Modify: `packages/core/src/debts.ts`, `packages/core/src/spending.ts`, `packages/api/src/{mappers,debts,savings,split,business}.ts`, `packages/api/src/database.types.ts` (generated)
- Modify: `apps/user/src/sync/overlays/{debts,goals,split,business}.ts`, `apps/user/e2e/fake-supabase.ts`
- Test: `packages/core/test/`, `packages/api/test/`, `apps/user/src/sync/overlays/*.test.ts`

**Interfaces (produces):**
- `Debt.cardKind?: 'credit' | 'debit' | null`; `isDebitCard(d: Pick<Debt, 'type' | 'cardKind'>): boolean` (core)
- `DebtForm.cardKind?: 'credit' | 'debit'`; `debtFields(type: DebtType, cardKind?: 'credit' | 'debit')`
- `DebtFormError` gains `'err_other'`
- `monthlySpend(spends: readonly Spend[], today: Date, salaryDay: number | null, n = 6): { month: Date; start: Date; end: Date; total: number }[]`, oldest first
- `GoalForm.note: string`; `note: string | null` on the Split and Business expense drafts and rows

- [ ] **Step 1: Write `99h_cards_others.test.sql`** asserting:
  - a card row with `card_kind` null, `'credit'` and `'debit'` is accepted; `'other'` is refused; a loan with `'debit'` is refused;
  - `card_kind = 'debit'` with `balance = 1` is refused (23514), on insert and on update;
  - an expense with `paid_with` = own debit card is accepted; another user's debit card is refused;
  - `bpt_save_expense` and `split_save_expense` store `note`; an edit without a `note` key keeps the old one; `"note": ""` clears it; a member of another group is refused; anon cannot execute either;
  - `restore_my_data` and `undo_delete` bring back `card_kind` and goal `note`; a backup without them restores.
- [ ] **Step 2:** `pnpm db:test`. Expected: 99h fails on the missing column.
- [ ] **Step 3: Write the migration.**
  - `debts.card_kind text` with checks `debts_card_kind` (`card_kind is null or (type = 'card' and card_kind in ('credit','debit'))`) and `debts_debit_no_balance` (`card_kind is distinct from 'debit' or balance = 0`). No backfill.
  - `note text check (note is null or char_length(note) <= 120)` on `goals`, `split_expenses`, `bpt_expenses`.
  - Recreate `split_save_expense` (from `20261224000200`) and `bpt_save_expense` (from `20261225000100`) with only the note added: insert `nullif(trim(p_expense ->> 'note'), '')`; update `case when p_expense ? 'note' then nullif(trim(p_expense ->> 'note'), '') else note end`. Same signatures and grants.
- [ ] **Step 4:** `pnpm db:test` passes; `pnpm db:types`; commit the generated types.
- [ ] **Step 5: Write failing unit tests:**
  - `debtFormToRow({ type:'card', cardKind:'debit', name:'Salary', lender:'SBI', limit:'5', balance:'9' })` → `card_kind:'debit'`, `balance:0`, and null `credit_limit`, `min_due`, `statement_day`, `due_day`;
  - a credit card row has `card_kind:'credit'`; every other type has null; `debtToForm` of a card with null kind gives `'credit'`, so an unchanged edit has no changed fields;
  - loan or Pay Later with `sub:'other'` and notes `'  '` → `{ ok:false, error:'err_other', field:'notes' }`; with notes it saves;
  - a goal with category `other` and a blank note → `err_other` on `note`; any other category saves `note: null`;
  - `monthlySpend`: six entries, oldest first; a spend on the salary day counts in the new month; the savings jar is left out; salary day null gives calendar months; salary day 25 on 22 Dec labels the current one December;
  - goal and debt overlays show an offline add with the new columns null when absent.
- [ ] **Step 6:** Implement until `pnpm test` passes. `monthlySpend` uses `cycleBack` and `inCycle`; `month` is the first of the month holding the cycle's middle day.
- [ ] **Step 7:** Mirror the columns, both checks and the `note` rule in `fake-supabase.ts`.
- [ ] **Step 8:** Commit "Data for debit cards, Others descriptions and monthly spending".

### Task 2: Cards: one list, Credit or Debit

**Files:**
- Modify: `apps/user/src/debts/{data.ts,CardsView.tsx,DebtSheets.tsx,debts.module.css}` (the card face lives in `CardsView.tsx`; no new file), `apps/user/src/spend/{paidFrom.ts,SpendForm.tsx,EventPage.tsx}`, `apps/user/src/report/ReportPage.tsx`, `apps/admin/src/pages/UserDetail.tsx`, `supabase/functions/send-reminders/index.ts`, `packages/ui/src/tokens.css`, i18n
- Test: `apps/user/e2e/cards.spec.ts`

**Interfaces:**
- Consumes: Task 1's `isDebitCard`, `DebtForm.cardKind`, `debtFields`.
- Produces: `useAllDebts()` (what `useDebts` returns today, same query key) and `useDebts()` (without debit cards).

- [ ] **Step 1: Write failing e2e tests** in `cards.spec.ts`:
  - Add a Card: pills Credit (pressed) and Debit; Debit hides limit, statement day, due day, rate and Bill details; saving stores `card_kind:'debit'`; the toast has no "View plan";
  - Cards page: one list, both cards, each with its pill; the debit one shows "Spent this month ₹3,200" from its spends in this salary month and no Pay bill;
  - Edit a ₹12,400 credit card → Debit → Save: "Pay off this card's ₹12,400 bill first, then switch it to Debit.", nothing sent, focus on the pills;
  - a ₹0 card switches to Debit and back to Credit (limit, statement day and due day required); its spend keeps `paid_with`;
  - the server holding a bill this phone hasn't seen: the switch lands in "Couldn't sync" and the bill stays;
  - Paid from reads "SBI · Salary account · Debit" and "HDFC Bank · Regalia · Credit"; a debit spend leaves every balance alone, works offline, and shows under the card's name in the report;
  - with only a debit card: Debts, Plan, Breakdown, Calendar, Reminders and Home are the same as with no debts; the usage tiles are hidden;
  - a 120-character name at 320px in Malayalam fits (`expectFits`) and the pill is whole.
- [ ] **Step 2:** Run them. Expected: they fail.
- [ ] **Step 3:** Split `useDebts` / `useAllDebts`. Move to `useAllDebts`: `CardsView`, `DebtSheets` (record lookup), `useOpenCards`, `SpendForm` (`allCards`), `EventPage`, and the report's `cards` names only. Everything else keeps `useDebts`. Admin `UserDetail` and `send-reminders` drop debit rows where they load them.
- [ ] **Step 4:** Form: a `ChipGroup` "Card type" first when `type === 'card'`. Titles `cc_add` / `edit_card`. The ₹0 rule checks the saved card's live balance, not the form.
- [ ] **Step 5:** The face is one `<button>` on `color-scheme: dark`, so token-based parts read on the dark face in both themes. The buttons stay in a row under it. Minimum due, limit and interest go to `DetailSheet` for credit cards.
- [ ] **Step 6:** Strings (en / ml):

  | Key | English | Malayalam |
  |---|---|---|
  | `t_card` | Card | കാർഡ് |
  | `d_cards`, `f_cards`, `hg_cards_t` | Cards | കാർഡുകൾ |
  | `cc_add` | Add a Card | കാർഡ് ചേർക്കുക |
  | `card_use` | Card usage | കാർഡ് ഉപയോഗം |
  | `no_cards` | No cards added. | കാർഡുകൾ ചേർത്തിട്ടില്ല. |
  | `edit_card` | Edit card | കാർഡ് തിരുത്തുക |
  | `card_type` | Card type | കാർഡ് തരം |
  | `card_credit` | Credit | ക്രെഡിറ്റ് |
  | `card_debit` | Debit | ഡെബിറ്റ് |
  | `card_debit_note` | Spends paid with this card come from your savings. No bill or balance. | ഈ കാർഡിൽ കൊടുക്കുന്നത് നിങ്ങളുടെ സേവിംഗ്സിൽ നിന്നാണ്. ബില്ലോ ബാക്കിയോ ഇല്ല. |
  | `card_debit_bill` | Pay off this card's {x} bill first, then switch it to Debit. | ആദ്യം ഈ കാർഡിന്റെ {x} ബിൽ അടയ്ക്കുക, എന്നിട്ട് ഡെബിറ്റ് ആക്കുക. |
  | `card_spent` | Spent this month | ഈ മാസം ചെലവാക്കിയത് |
  | `card_from_sav` | Pays from savings · No bill | സേവിംഗ്സിൽ നിന്ന് · ബിൽ ഇല്ല |
  | `ok_debit_added` | Debit card added. Pick it in Paid from when you spend. | ഡെബിറ്റ് കാർഡ് ചേർത്തു. ചെലവ് ചേർക്കുമ്പോൾ അത് തിരഞ്ഞെടുക്കാം. |

  Update `cc_lead`, `hg_cards_p` and `hg_cards_s` to cover both kinds. Leave `s5_t`, `hf_24_q` and `hf_24_a`: they are about real credit cards. Update old labels in the existing specs.
- [ ] **Step 7:** Run `cards`, `debts`, `report`, `events`, `forms`, `help`, `empty`, `offline-sync` specs. Expected: pass.
- [ ] **Step 8:** Commit "Cards: one list with credit and debit cards".

### Task 3: Others needs a description

**Files:**
- Create: `apps/user/src/lib/OtherNote.tsx`
- Modify: `apps/user/src/spend/{SpendForm,EventSheet}.tsx`, `apps/user/src/debts/DebtSheets.tsx`, `apps/user/src/savings/{SavingsSheets,GoalsView}.tsx`, `apps/user/src/split/{SplitSheets,SplitPage}.tsx`, `apps/user/src/split/data.ts`, `apps/user/src/business/{sheets,BusinessPage}.tsx`, `apps/user/src/business/data.ts`, i18n
- Test: `apps/user/e2e/others.spec.ts` (new); update `events.spec.ts`

**Interfaces:**
- Consumes: Task 1's `err_other` and `note` fields.
- Produces: `<OtherNote value={string} onChange={(v: string) => void} error={string | undefined} maxLength={number} />`, a `Field` labelled "Describe it *" on an input named `note`.

- [ ] **Step 1: Write failing e2e tests** in `others.spec.ts`:
  - Spending: ₹450 → Others: nothing saved, "Describe it *" focused; Save expense blank or with spaces shows `oth_err`; "Gift for Amma" saves `category:'other', note:'Gift for Amma'`; the entry shows it;
  - Others then Groceries: one groceries spend, prompt gone; Others with a note already typed saves in one tap; Enter in the amount field opens the prompt;
  - editing an old Others spend without a note asks for one; Others with no amount shows the amount error first;
  - for loan, Pay Later, goal, event, Split expense and Business expense: Others + blank is refused with focus on the field; with text it saves and shows beside the category; changing away from Others hides the field and saves;
  - a new event has no kind pressed; Create shows `evn_err_kind`;
  - the prompt saves offline and fits at 320px in Malayalam.
- [ ] **Step 2:** Run them. Expected: they fail.
- [ ] **Step 3:** Implement. Spend, debt and event bind `OtherNote` to their existing note state; the plain Notes field is replaced by it while Others is picked, so there is never a second notes box.
- [ ] **Step 4:** Strings (en / ml): the six labels `spc_other`, `sub_other`, `c_other`, `sc_other`, `bz_c_other`, `evn_k_other` read "Others" / മറ്റുള്ളവ (unchanged in ml).

  | Key | English | Malayalam |
  |---|---|---|
  | `oth_desc` | Describe it | എന്തിനെന്ന് എഴുതുക |
  | `oth_ph` | e.g. Gift for Amma | ഉദാ: അമ്മയ്ക്ക് സമ്മാനം |
  | `oth_err` | Add a short description for Others. | 'മറ്റുള്ളവ' എന്തിനാണെന്ന് ചുരുക്കി എഴുതുക. |
  | `sp_save_exp` | Save expense | ചെലവ് സേവ് ചെയ്യുക |
  | `evn_err_kind` | Pick what kind of event this is. | ഏതു തരം പരിപാടിയാണെന്ന് തിരഞ്ഞെടുക്കുക. |

- [ ] **Step 5:** Run `others`, `events`, `spend-edit`, `debts`, `savings`, `split`, `business`, `forms`, `offline-shared` specs. Expected: pass.
- [ ] **Step 6:** Commit "Others asks for a description everywhere".

### Task 4: Home order, monthly graph, Spending pills

**Files:**
- Create: `apps/user/src/home/MonthlySpend.tsx`
- Modify: `apps/user/src/home/{Home.tsx,home.module.css}`, `apps/user/src/spend/{SpendPage.tsx,spend.module.css}`, `packages/ui/src/components/Charts.{tsx,module.css}`, i18n
- Test: `apps/user/e2e/home.spec.ts`, `apps/user/e2e/spend-fab.spec.ts`, `packages/ui/test/components.test.tsx`

**Interfaces:**
- Consumes: Task 1's `monthlySpend`.
- Produces: `VBars` bars take an optional `display?: string`, drawn above the bar.

- [ ] **Step 1: Write failing tests:**
  - ui: `VBars` without `display` renders the same markup as before; with it, the text is there;
  - Home order top to bottom: `safe-card`, Monthly expenditure, Due now, `[data-tour="debtfree"]` last; Due now holds what it held before;
  - six bars with month names; this month's total is right; the chart's label reads every month and amount; a waiting offline spend counts at once; no spends → no graph;
  - Home makes the same number of `expenses` requests as before;
  - with no debts: Safe to spend, then the graph, then the empty state;
  - tour stop 1 still points at the debt-free card (it scrolls to it);
  - Spending: three pills between Safe to spend and Add an expense, no digits in them; Shop tabs and Events bring their sections into view, twice in a row too; Add expense + opens the sheet; they fit at 320px in Malayalam.
- [ ] **Step 2:** Run them. Expected: they fail.
- [ ] **Step 3:** Implement. Home moves the existing hero block; its markup and styles stay. Bars: current month `var(--fill)`, others `var(--field-line)`, amounts with the existing compact money format. Pills are the existing `Button` (Add expense + is `variant="primary"`).
- [ ] **Step 4:** Strings: `hm_spent_h` Monthly expenditure / മാസച്ചെലവ്; `hm_spent_sub` Last 6 months / കഴിഞ്ഞ 6 മാസം; `sp_add_pill` Add expense + / ചെലവ് ചേർക്കുക +. Update `hg_home_s` to the new order.
- [ ] **Step 5:** Run `home`, `spend-fab`, `tabs`, `events`, `tour`, `speed`, `a11y` specs. Expected: pass.
- [ ] **Step 6:** Commit "Home order and monthly graph; Spending quick pills".

### Task 5: + menu icons and More row

**Files:**
- Modify: `packages/ui/src/components/Chips.{tsx,module.css}`, `packages/ui/src/icons.tsx`, `apps/user/src/debts/DebtSheets.tsx` (`AddMenu`), `apps/user/src/more/MorePage.tsx`, i18n
- Test: `packages/ui/test/components.test.tsx`, `apps/user/e2e/more-items.spec.ts`, `apps/user/e2e/debts.spec.ts`

**Interfaces:**
- Produces: `OptionCard` takes an optional `icon?: ReactNode`; `TileKind` gains `'spend'`.

- [ ] **Step 1: Write failing tests:** `OptionCard` without `icon` renders the same markup as before; the + menu shows five options, each with an icon tile and its description, at 390px and 1280px, in light and dark; More › Add a Card opens the card form with Credit pressed; the row is gone when the Cards feature is off; 320px Malayalam fits.
- [ ] **Step 2:** Run them. Expected: they fail.
- [ ] **Step 3:** Implement. Icons: `TypeIcon` `spend`, `loan`, `invest`, `goal`, `split`; More row `DrawerItem icon="card"` in the Money group.
- [ ] **Step 4:** Strings (en / ml):

  | Key | English | Malayalam |
  |---|---|---|
  | `am_spend_d` | Daily spending, bills & purchases | ദിവസച്ചെലവ്, ബില്ലുകൾ, വാങ്ങലുകൾ |
  | `am_debt_d` | Loans, credit cards & repayments | ലോണുകൾ, ക്രെഡിറ്റ് കാർഡുകൾ, തിരിച്ചടവ് |
  | `am_inv_d` | Portfolios & coverage policies | നിക്ഷേപങ്ങളും ഇൻഷുറൻസ് പോളിസികളും |
  | `am_goal_d` | Targets for future dreams & funds | ഭാവി സ്വപ്നങ്ങൾക്കും നിധികൾക്കുമുള്ള ലക്ഷ്യങ്ങൾ |
  | `am_exp_d` | Split costs with friends or family | സുഹൃത്തുക്കളോ കുടുംബമോ ആയി ചെലവ് പങ്കിടുക |

- [ ] **Step 5:** Run `more-items`, `more`, `debts`, `nav`, `forms`, `design-system` specs. Expected: pass.
- [ ] **Step 6:** Commit "Icons in the + menu; Add a Card in More".

### Task 6: Rent and bills: data

**Files:**
- Create: `supabase/migrations/20261226000200_recurring_bills.sql`, `supabase/tests/99i_recurring_bills.test.sql`, `packages/core/src/recurring.ts`, `packages/api/src/recurring.ts`, `apps/user/src/sync/overlays/recurring.ts`
- Modify: the data export and restore, sync op registry, `apps/user/e2e/fake-supabase.ts`, generated types

**Interfaces (produces):**
- Table `recurring_bills(id, user_id, project_id null, kind in (rent,electricity,water,gas,internet,phone,other), name, details, amount, every_months in (1,2,3,12), start_date, paid_count, created_at, updated_at)`
- `billDue(startDate: ISODate, everyMonths: 1|2|3|12, paidCount: number): ISODate`
- RPC `bill_pay(p_id uuid, p_paid_count int, p_entry uuid, p_amount numeric, p_paid_by uuid default null)`: refuses with PT409 when `paid_count` moved; inserts the spend (personal) or the fully paid expense (project) with id `p_entry`, then adds one and keeps `p_amount` as the next amount. Spend category `rent` for rent, else `bills`. `bill_unpay(p_id, p_paid_count, p_entry)` reverses it.
- Queue ops `bill.add`, `bill.edit`, `bill.delete`, `bill.pay`, `bill.unpay` (check the names are free)

- [ ] Tests first. Core: 31 Jan monthly gives 28 Feb then 31 Mar; quarterly; 29 Feb yearly. SQL: check constraints; a stranger sees and changes nothing; a partner sees and pays a project rent; personal rent is owner only; closed or locked project refuses writes; paying twice with the same count refuses; unpay removes the entry; backup round trip; anon cannot execute. Overlays: offline add, edit, pay and delete show at once.
- [ ] Implement, following the RLS and RPC pattern of `bpt_expenses`. `pnpm db:test`, `pnpm test`. Commit "Rent and bills data".

### Task 7: Rent and bills: screens

**Files:**
- Create: `apps/user/src/bills/{BillList.tsx,BillSheet.tsx,data.ts}`, `apps/user/e2e/recurring.spec.ts`
- Modify: routes, `MorePage.tsx`, `AddMenu`, `BusinessPage.tsx` (Expenses tab), `Home.tsx` (Due now), i18n

**Interfaces:** consumes Task 6; produces `<BillList projectId={string | null} />`, used by the "Rent & bills" page and the project tab.

- [ ] Tests first: add personal rent and an electricity bill (types, errors, Others needs details, amount editable when paying); list shows next due and overdue; Mark as paid records the spend, moves the date, Undo restores both; project rent with Paid by; closed project has no buttons; Home Due now shows due and overdue rent only; offline; 320px Malayalam.
- [ ] Implement with `Sheet`, `FormActions`, `Field`, `ChipGroup`, the existing due row and empty state. Commit "Rent and bills screens".

### Task 8: Rent and bills: reminders

**Files:**
- Modify: `packages/core` reminders, `supabase/functions/send-reminders/{index,handler}.ts`, the bell's text builder, i18n
- Test: core reminder tests, the handler tests

- [ ] Tests first: fires 2 days before, on the day and every later day, not 1 day before and not after it is paid; once per day even though the sender runs every 30 minutes; every linked partner gets a project rent; closed project and disabled account get none.
- [ ] Implement as one more reminder kind in the existing path; the sent-log date is today for overdue rent. Commit "Rent and bills reminders".

### Task 9: Nothing else changed; docs

**Files:**
- Modify: `docs/HANDOFF.md`, `docs/REQUIREMENTS.md`, `docs/UI_UX_SPEC.md`, `apps/user/e2e/fit-sweep.spec.ts`

- [ ] **Step 1: Before/after pictures.** With a script outside the repo, a fixed clock, sample data and animations off, capture `8e84f04` and HEAD at 390px and 1280px, light and dark: `/debts`, `/debts/plan`, `/debts/breakdown`, `/savings` and its tabs, `/split`, a group, `/business`, a project, `/calendar`, `/report`, `/profile`, `/reminders`, `/learn`, sign-in, and the admin pages. Expected: identical pixels, except the renamed labels "Cards", "Card" and "Others". Anything else is a bug: fix it.
- [ ] **Step 2:** Compare the five changed screens with the mockups, light and dark, English and Malayalam.
- [ ] **Step 3:** Compare the built JavaScript size with `8e84f04`. Expected: no new dependency and under 10 KB gzipped more.
- [ ] **Step 4:** Full run: `pnpm typecheck && pnpm lint && pnpm format:check && pnpm test && pnpm db:test`, `pnpm db:types` with no diff, full user and admin e2e. Expected: no failures.
- [ ] **Step 5:** Docs: the migration and its place after `20261225000100`, the new rules, the Malayalam lines for a native speaker. Commit "Docs: cards, Others, Home and Spending".
