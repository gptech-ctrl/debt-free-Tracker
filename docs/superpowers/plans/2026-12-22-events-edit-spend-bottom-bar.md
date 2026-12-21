# Events, Edit spend and Split in the bottom bar: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`)
> syntax for tracking.

**Goal:** Add Events (a label that groups spends into a report), an Edit spend screen, and
Split in the bottom bar.

**Architecture:**
- A new table `spend_events` and a nullable `expenses.event_id` (on delete set null). Every
  existing total ignores the column, so nothing is counted twice.
- Pure maths (totals, breakdowns, budget level) live in `@dft/core`, queries in `@dft/api`,
  and screens in `apps/user/src/spend/`. Each copies the Shop tabs pattern.
- The fake server (`apps/user/e2e/fake-supabase.ts`) gets the same rules, because it is also
  the demo.

**Tech stack:** Postgres/Supabase (migration + SQL tests), TypeScript, React 18, TanStack
Query, Playwright, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-21-events-design.md` (approved 21 Dec). The approved
screens are the mock on the throwaway branch `mock/events-screens`
(`apps/user/src/spend/EventsMock.tsx`). Copy layout and wording from it; never merge it.

## Global constraints

- Use only existing `@dft/ui` components and existing classes in `spend.module.css`. No new
  colours or styles.
- Every string goes in `packages/i18n/src/en.json`, `ml.json` and `added-keys.json`. The
  Malayalam for Event is **ഇവന്റ്**. PDF and CSV are English only.
- Every API call has a handler in `apps/user/e2e/fake-supabase.ts`.
- Every app delete has a line in `supabase/tests/99_app_deletes.test.sql`.
- Migration file: `supabase/migrations/20261222000100_events.sql`. Then run `pnpm db:types`.
- Limits:
  - name 1–60 characters (trimmed);
  - notes ≤ 300;
  - budget 0 to 1,000,000,000 or null;
  - end date ≥ start date;
  - at most 50 open events per user (hint `event_limit`);
  - a closed event takes no new links (hint `event_closed`).
- Kinds: `medical`, `wedding`, `travel`, `home_repair`, `education`, `festival`, `other`
  (default `other`).
- Budget bar: `good` < 85%, `caution` ≥ 85%, `high` > 100%.
- Lint 0 warnings; `pnpm format`. No model names in code or commits.
- Commit trailer, in this order:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
  `Claude-Session: https://claude.ai/code/session_01AjyTrKYTDHVvSJhks4as95`
- No push. Delivery is a zip (HANDOFF §15).

## Review Focus

1. **A spend in a closed event is edited** (amount or note). It must save and keep its event.
   Only a *new or changed* link to a closed event is refused. (Task 1 SQL test, Task 4 fake,
   Task 8 e2e.)
2. **A spend saved offline with an event that is closed or deleted before it syncs.** It must
   be saved without the event, never marked failed. (Task 1 SQL test, Task 4 fake.)
3. **An event with no budget, or a budget of 0.** There must be no division by zero and no
   Meter; KPIs show Spent and Spends. (Task 2 unit test, Task 7 e2e.)
4. **Editing a spend on a shop tab or a card.** The tab or card link must survive a save that
   doesn't change Paid from. (Task 3 unit test on `toRow`, Task 8 e2e.)
5. **Opening `/spend/events/<id>` for a deleted or someone else's event.** It must show the
   not-found state, not crash or show an empty report. (Task 7 e2e.)

---

### Task 1: Database: `spend_events`, links, guards, Your data

**Files:**
- Create: `supabase/migrations/20261222000100_events.sql`
- Create: `supabase/tests/99c_events.test.sql`
- Modify: `supabase/tests/99_app_deletes.test.sql`
- Regenerate: `packages/api/src/database.types.ts`

**Interfaces:**
- Produces:
  - table `spend_events(id, user_id, name, kind, start_date, end_date, budget, notes, closed_at, created_at, updated_at)`;
  - `expenses.event_id uuid null`;
  - `owns_event(uuid) returns boolean`;
  - hints `event_limit` and `event_closed`;
  - `export_my_data()` has key `spend_events`;
  - `restore_rows` accepts `'spend_events'`;
  - `restore_my_data(p)` restores `spend_events`.

- [ ] **Step 1: Write the failing SQL tests** in `99c_events.test.sql`. Copy the 99b layout
  (`tests.create_user`, `tests.login_as`, `tests.ok`, `tests.logout`). Assertions, with Asha
  as owner and Ben as another user:
  - Asha inserts `('Goa trip','travel')`. `start_date = today_ist()`, `kind = 'travel'`,
    `closed_at is null`.
  - The check constraints refuse each of: a name of `''` or of 61 characters, kind `'party'`,
    `end_date < start_date`, budget `-1`, notes of 301 characters.
  - Ben cannot select, update or delete Asha's event. An admin (`is_admin`) can select it.
  - Ben cannot insert an expense with `event_id` = Asha's event (RLS, `42501`).
  - The 51st open event is refused with hint `event_limit`. A closed one doesn't count, and
    reopening one at 50 open is refused.
  - On a closed event:
    - `update expenses set event_id = <closed>` is refused with hint `event_closed`;
    - `update expenses set amount = 99` on a spend already in the closed event succeeds and
      keeps `event_id`;
    - `update expenses set event_id = null` succeeds.
  - Insert of a new expense with `event_id` = a closed event succeeds with `event_id is null`.
    The same goes for an id that no longer exists (the offline case).
  - `update spend_events set user_id = <ben>` leaves user_id as Asha.
  - Deleting the event keeps its expenses with `event_id is null`.
  - `export_my_data() -> 'spend_events'` has Asha's events.
  - `restore_my_data` with `spend_events` and `expenses` (one closed event with a spend):
    - both come back;
    - the spend keeps `event_id`;
    - the event is closed again with its own `closed_at`.
  - A backup without `spend_events` leaves existing events alone.
  - `erase_my_data()` leaves no `spend_events` for Asha.
  - In `99_app_deletes`: delete an event that has spends (spends stay, unlinked). Update the
    plan count.

- [ ] **Step 2: Run them to verify they fail.**
  Run: `pnpm db:test`. Expected: 99c fails (`relation "spend_events" does not exist`).

- [ ] **Step 3: Write the migration.**
  - Table, index, RLS, `owns_event` and `guard_spend_event` (limit, user_id lock) copy
    `credit_tabs`, `owns_tab` and `guard_credit_tab` in `20261220000100_v2_tabs_bills.sql`.
  - Dates are checked between `2000-01-01` and `2100-01-01`.
  - `set_updated_at` trigger.
  - `expenses.event_id`, plus a partial index where it is not null.
  - Drop and recreate `expenses_insert` and `expenses_update`, adding
    `and (event_id is null or public.owns_event(event_id))`.
  - `guard_expense_event` runs before insert or update of `event_id`, and only when the
    event_id is not null:
    - on INSERT, if no open event of `new.user_id` has that id, set `new.event_id := null`;
    - on UPDATE where the event_id changed, if the event is closed, raise `22023` with hint
      `event_closed`.
  - `create or replace`:
    - `export_my_data`: the latest body from `20261220000100_v2_tabs_bills.sql`, plus
      `'spend_events'` ordered by `start_date`;
    - `erase_my_data`: the body from `20261221000100_your_data.sql`, plus
      `delete from spend_events where user_id = uid;` after the expenses delete;
    - `restore_rows`: allow `'spend_events'`;
    - `restore_my_data`:
      - if `p ? 'spend_events'`, delete the user's events (before inserting debts);
      - keep the existing links in `v_links` (`event_id`) for spends that stay, and relink
        them with `owns_event`;
      - insert `spend_events` before expenses;
      - store closed events' `closed_at`, open them around the expenses insert, then close
        them again, as `v_closed` does for tabs.
  - Keep grants and revokes as on the originals.

- [ ] **Step 4: Run the tests to verify they pass.**
  Run: `pnpm db:test`. Expected: all files pass.

- [ ] **Step 5: Regenerate the types.**
  Run: `pnpm db:types`. Expected: `spend_events` and `expenses.event_id` appear in
  `database.types.ts`, and a second run gives no diff.

- [ ] **Step 6: Commit.** Message: `Events: table, links, guards and Your data`.

### Task 2: Core maths, `packages/core/src/events.ts`

**Files:**
- Create: `packages/core/src/events.ts`, `packages/core/test/events.test.ts`
- Modify: `packages/core/src/index.ts` (export), and `packages/core/src/spending.ts`, where
  `Spend` gains `eventId?: string | null`

**Interfaces:**
- Produces:
  - `EVENT_KINDS: readonly ['medical','wedding','travel','home_repair','education','festival','other']`
  - `type EventKind`
  - `interface SpendEvent { id; name; kind: EventKind; startDate: ISODate; endDate: ISODate|null; budget: number|null; notes: string|null; closed: boolean }`
  - `interface EventSummary { spent: number; count: number; left: number|null; level: 'good'|'caution'|'high'|null; ratio: number|null; byCategory: {jar: Jar; category: string; amount: number}[]; byPaidFrom: {key: string; amount: number}[]; first: ISODate|null; last: ISODate|null }`
    - `byPaidFrom` keys: `''` = savings/bank, `card:<id>`, `tab:<id>`.
  - `eventSummary(e: SpendEvent, spends: readonly Spend[]): EventSummary`
  - `budgetLevel(ratio: number): 'good'|'caution'|'high'`

- [ ] **Step 1: Write the failing tests:**
  - The Goa set from the mock (9 spends) gives `spent 32450` and `count 9`.
  - `byCategory`, largest first:
    `[{petrol 16650},{fun 9600},{eat_out 4350},{shopping 1850}]`.
  - `byPaidFrom` gives `card:hdfc 27150` and `'' 5300`.
  - With budget 40000: `left 7550`, `level 'good'`, `ratio ≈ 0.81`.
  - `budgetLevel`: `0.849 → good`, `0.85 → caution`, `1 → caution`, `1.001 → high`.
  - A budget of null or 0 gives `left null`, `level null`, `ratio null`, and nothing throws.
  - Amounts are rounded to paise (0.1+0.2 → 0.3).
  - `first` and `last` are the earliest and latest `spentOn`; both are null for no spends.
- [ ] **Step 2: Run them to verify they fail.**
  Run: `pnpm --filter @dft/core test -- events`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** Only spends whose `eventId === e.id` are counted, so callers may
  pass all spends.
- [ ] **Step 4: Run them to verify they pass.**
  Run: `pnpm --filter @dft/core test`. Expected: PASS.
- [ ] **Step 5: Commit.** Message: `Events: summary maths`.

### Task 3: API: `packages/api/src/events.ts`, spends and backup

**Files:**
- Create: `packages/api/src/events.ts`, `packages/api/test/events.test.ts`
- Modify:
  - `packages/api/src/index.ts`;
  - `spending.ts`: `SpendInput.eventId`, `toRow` sends `event_id`, and the duplicate-key
    return includes `eventId`;
  - `mappers.ts`: `spendFromRow` maps `event_id ?? null`;
  - `account.ts`: add `'spend_events'` to `RESTORE_SECTIONS`, after `credit_tabs` and before
    `expenses`;
  - `packages/api/test/account.test.ts`.

**Interfaces:**
- Consumes: Task 1 types; `SpendEvent` and `EventKind` from Task 2.
- Produces:
  - `interface EventRecord extends SpendEvent { spent: number; count: number }`
  - `interface EventDraft { name: string; kind: EventKind; startDate: string; endDate: string|null; budget: number|null; notes: string }`
  - `fetchEvents(client, userId): Promise<EventRecord[]>`: open first, then newest
    `start_date` first. It reads `spend_events` and `expenses(event_id,amount)` where
    `event_id` is not null.
  - `fetchEventSpends(client, eventId): Promise<Spend[]>`: all dates, newest first.
  - `saveEvent(client, d: EventDraft, id?: string): Promise<string>`: trims, and sends empty
    notes as null.
  - `setEventClosed(client, id, closed: boolean): Promise<void>`
  - `deleteEvent(client, id): Promise<void>`
  - `eventErrorKey(e: unknown): 'ev_err_limit'|'ev_err_closed'|null`, mapping the hints.

- [ ] **Step 1: Write the failing tests** with a stub client:
  - `saveEvent` trims name and notes, and sends `notes: null` for `'  '` and `budget: null`
    for null.
  - `fetchEvents` sums `spent` and `count` per event, and sorts closed events last.
  - `eventErrorKey` maps `{hint:'event_limit'}` and `{hint:'event_closed'}`.
  - `toRow({...,tabId:'t', eventId:'e'})` gives `tab_id 't'`, `paid_with null` and
    `event_id 'e'`; `toRow` without `eventId` gives `event_id null`. Export `toRow` for the
    test if it isn't already.
  - `parseBackup` of a v2 file with `spend_events` keeps it, and one without has no
    `spend_events` key.
- [ ] **Step 2: Run them to verify they fail.**
  Run: `pnpm --filter @dft/api test`. Expected: FAIL.
- [ ] **Step 3: Implement** to the interfaces above, copying `tabs.ts`.
- [ ] **Step 4: Run them to verify they pass**, then run `pnpm typecheck`. Expected: PASS, no
  type errors.
- [ ] **Step 5: Commit.** Message: `Events: API and spend link`.

### Task 4: Fake server and demo

**Files:**
- Modify: `apps/user/e2e/fake-supabase.ts`

**Interfaces:**
- Consumes: the Task 3 calls, and the rules from Task 1.

- [ ] **Step 1: Add the table:**
  - `spend_events` goes in `OWNED` and the personal-tables list used by export, erase and
    restore.
  - Insert defaults: `kind 'other'`, `start_date today`, `end_date/budget/notes/closed_at null`.
  - `expenses` inserts default `event_id ??= null`.
- [ ] **Step 2: Add the rules:**
  - The 51st open insert, or a reopen at 50, returns 400 with hint `event_limit`.
  - On expense insert, an `event_id` that is closed, missing or someone else's is set to
    null.
  - On expense PATCH, a changed `event_id` to a closed event returns 400 with hint
    `event_closed`.
  - Deleting events sets the linked expenses' `event_id` to null.
  - Restore inserts `spend_events` before expenses, and links them back like `tab_id` (the
    `links` block).
- [ ] **Step 3: Verify.**
  Run: `pnpm --filter user e2e -- tabs.spec.ts your-data.spec.ts more-items.spec.ts`.
  Expected: all pass (no regressions).
- [ ] **Step 4: Commit.** Message: `Events: fake server`.

### Task 5: Bottom bar and More

**Files:**
- Modify:
  - `apps/user/src/app/Shell.tsx`;
  - `apps/user/src/more/MorePage.tsx`;
  - `packages/i18n/src/{en,ml,added-keys}.json`;
  - any help guide text naming Split under More (search for `split` in the `tr_*` and help
    keys).
- Test: `apps/user/e2e/nav.spec.ts`

- [ ] **Step 1: Write the failing e2e tests:**
  - With Business and Split on, the bottom bar reads `Home, Spend, Debts, Business, Split, More`.
  - On `/split` the Split tab has `aria-current="page"`.
  - The More page has no Split item and has an Events item that opens `/spend` and scrolls
    `#events` into view.
  - With Business off, the bar reads `Home, Spend, Debts, Split, More`.
- [ ] **Step 2: Run them to verify they fail.**
  Run: `pnpm --filter user e2e -- nav.spec.ts`. Expected: FAIL on the order.
- [ ] **Step 3: Implement:**
  - Move the split entry after business in `tabs`, and update the comment above `active`.
  - Remove the Split `DrawerItem`.
  - Add `DrawerItem icon="spend" label={t('ev_h')} sub={t('mo_ev_s')}` going to `/spend#events`.
  - `tr_5` becomes "More: savings, calendar, monthly report, tools and your settings." with
    the Malayalam to match.
  - New keys: `ev_h` = "Events", and `mo_ev_s` = "Trips, weddings, hospital stays".
- [ ] **Step 4: Run them to verify they pass**, plus `tour.spec.ts`, `help.spec.ts` and
  `more.spec.ts`. Expected: PASS.
- [ ] **Step 5: Commit.** Message: `Bottom bar: Split after Business; Events in More`.

### Task 6: Events data hooks, Events section and the event sheet

**Files:**
- Create:
  - `apps/user/src/spend/eventsData.ts`: hooks;
  - `apps/user/src/spend/Events.tsx`: `EventsSection` and `EventCard`;
  - `apps/user/src/spend/EventSheet.tsx`.
- Modify:
  - `apps/user/src/spend/SpendPage.tsx`: `<EventsSection />` after `<TabsSection />`;
  - `apps/user/src/spend/data.ts`: `refresh` also invalidates `['events', uid]`;
  - i18n files.
- Test: `apps/user/e2e/events.spec.ts` (new)

**Interfaces:**
- Consumes: Task 3.
- Produces:
  - `useEvents(): { query; events: EventRecord[] }` with key `['events', uid]`;
  - `useOpenEvents(): EventRecord[]`;
  - `useEventSpends(id: string)` with key `['events', uid, 'spends', id]`;
  - `useEventActions(): { save(d: EventDraft, id?): Promise<string|false>; setClosed(id, closed): Promise<boolean>; remove(id): Promise<boolean> }`.
    Errors toast `eventErrorKey(e) ?? errorKey(e)`.
  - `EventSheet({ event?: EventRecord; onClose; onSaved?: (id: string) => void })`
  - `EventCard({ e: EventRecord })`

- [ ] **Step 1: Write the failing e2e tests:**
  - **Empty state:** with no events, the Spend page shows "No events yet. Group spends for a
    hospital visit, trip or wedding."
  - **Create:**
    - "+ New event": name "Goa trip", type Travel, budget 40000, then Create event.
    - The card shows "Goa trip", "₹0" and "Budget ₹40,000".
  - **Validation:**
    - a blank name shows the name-required error;
    - an end date before the start shows the end-date error;
    - a budget of -5 shows the budget error;
    - nothing is saved in any of these cases.
  - **Budget bar:** with spends of 34,000 linked (seeded in `sb`), the meter has the
    `caution` level and the card reads "₹6,000 left". At 48,200 against 45,000 it reads
    "₹3,200 over".
  - **Closed events:** a closed event sits under "1 closed event" with a Closed tag.
  - **Limit:** with 50 open events seeded, creating one shows the `ev_err_limit` message.
  - **Offline:** the sheet's submit is disabled with the existing offline note (no
    `data-offline-ok`).
- [ ] **Step 2: Run them to verify they fail.**
  Run: `pnpm --filter user e2e -- events.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement**, copying `Tabs.tsx`, `TabSheets.tsx` and the mock's markup.
  - The meter uses `level={budgetLevel(ratio)}` and `value={Math.min(1, ratio)}`, and shows
    only when the budget is > 0.
  - Kind chips use `ChipGroup`.
  - New keys:
    `ev_lead, ev_none, ev_new, ev_edit, ev_name, ev_budget, ev_start, ev_end, ev_kind, ev_k_<kind>×7, ev_notes, ev_create, ev_save, ev_closed_n, ev_closed, ev_line_range, ev_line_from, ev_n_spends, ev_left, ev_over, ev_budget_x, ev_err_name, ev_err_end, ev_err_budget, ev_err_limit, ev_err_closed, ev_saved_ok, ev_deleted_ok, ev_delete, ev_delete_note`,
    in English and Malayalam.
- [ ] **Step 4: Run them to verify they pass**, plus `a11y.spec.ts` and
  `fit-sweep.spec.ts`. Expected: PASS.
- [ ] **Step 5: Commit.** Message: `Events: list and event sheet`.

### Task 7: Event page and exports

**Files:**
- Create:
  - `apps/user/src/spend/EventPage.tsx`;
  - `apps/user/src/spend/eventExport.ts`: `eventCsv(...)`, `eventFileName(...)`,
    `eventPages(...)`;
  - `apps/user/src/spend/eventExport.test.ts`.
- Modify: `apps/user/src/Routes.tsx` (`/spend/events/:id`), and i18n.
- Test: `apps/user/e2e/events.spec.ts`

**Interfaces:**
- Consumes:
  - `eventSummary` (Task 2), `useEvents`, `useEventSpends`, `useEventActions` and
    `EventSheet` (Task 6);
  - `toCsv` from `@dft/core`;
  - `pagesToPdf`, `shareFile` and `saveFile` from `business/share.ts`;
  - `Measure` and `DrawOp` as used by `business/reportLayout.ts`.
- Produces:
  - `eventCsv(e: SpendEvent, spends: Spend[], names: { cat(c: string): string; paid(key: string): string }): string`
    - Columns: Date, Note, Category, Jar, Paid from, Amount.
    - Newest first, then a Total row.
  - `eventFileName(e: SpendEvent, ext: 'csv'|'pdf', today: ISODate): string` →
    `event-goa-trip-2026-12-22.csv`
  - `eventPages(doc, measure): DrawOp[][]`
  - `EventPage` opens the Edit spend sheet through `SpendSheet` with
    `edit={spend}` (Task 8; until then a row tap does nothing).

- [ ] **Step 1: Write the failing unit tests** in `eventExport.test.ts`:
  - The CSV of the Goa set has 9 data rows plus a header and Total `32450`.
  - A note `=HYPERLINK(...)` comes out as `'=HYPERLINK(...)` (the `toCsv` guard).
  - `eventFileName({name:'Amma Hospital!'}, 'pdf', '2026-12-22')` gives
    `event-amma-hospital-2026-12-22.pdf`.
  - `eventPages` makes 2 pages for 80 spends.
- [ ] **Step 2: Write the failing e2e tests:**
  - **Page contents:**
    - the header is "Goa trip" with "Travel · 12 – 16 Dec 2026 · 9 spends";
    - the KPIs are Spent ₹32,450, Budget ₹40,000 and Left ₹7,550;
    - By category is led by Petrol & travel ₹16,650;
    - Paid from shows the HDFC card at ₹27,150;
    - the Spends list has 9 rows.
  - **No budget:** an event with no budget shows only the Spent and Spends KPIs, with no
    meter.
  - **Add spend:**
    - "+ Add spend" opens Add an expense with Event = Goa trip;
    - saving ₹500 as Eating out raises Spent to ₹32,950;
    - the Spend page's month total also rises by ₹500.
  - **Close and reopen:**
    - Close event shows the Closed tag and Reopen, and hides "+ Add spend";
    - the event is gone from Add an expense's Event list;
    - Reopen brings it back.
  - **Delete:**
    - Edit, Delete event, then tap again returns to `/spend` with the "deleted" toast;
    - the spends are still in the month's entries.
  - **Not found:** `/spend/events/<unknown id>` shows the not-found state, the same as tabs.
  - **Exports:** CSV and PDF each produce a download (`saveFile` path) named
    `event-goa-trip-*.csv` or `.pdf`.
- [ ] **Step 3: Run them to verify they fail.**
  Run: `pnpm --filter user test -- eventExport`, then
  `pnpm --filter user e2e -- events.spec.ts`. Expected: FAIL.
- [ ] **Step 4: Implement.**
  - Copy `TabPage.tsx` and the mock.
  - Bars use `JAR_COLORS[jar]` for categories and `JAR_COLORS.savings` for Paid from.
  - Paid from names come from `cardLabel` for cards and the tab's shop for tabs; any other
    key reads "Savings / bank".
  - The header date line uses the event's dates. With no end date it reads "From <start>",
    or `first – last` of the spends when there are spends.
  - New keys:
    `ev_spent, ev_left_k, ev_over_k, ev_spends_k, ev_by_cat, ev_paid_from, ev_spends, ev_add_spend, ev_close, ev_close_note, ev_reopen, ev_back, ev_not_found`.
- [ ] **Step 5: Run them to verify they pass.** Expected: PASS.
- [ ] **Step 6: Commit.** Message: `Events: event page, PDF and CSV`.

### Task 8: Event on Add an expense, and Edit spend

**Files:**
- Modify:
  - `apps/user/src/spend/SpendForm.tsx`: Event field and `edit` mode;
  - `apps/user/src/spend/SpendSheet.tsx`: `eventId` and `edit` props;
  - `apps/user/src/spend/data.ts`: `update`;
  - `apps/user/src/spend/SpendPage.tsx`: tap a row to edit;
  - `apps/user/src/spend/EventPage.tsx`: row tap;
  - `apps/user/src/lib/outbox.ts`: nothing to change beyond `SpendInput`. Verify `eventId`
    survives the localStorage round trip;
  - i18n.
- Test: `apps/user/e2e/events.spec.ts`, `apps/user/e2e/spend-edit.spec.ts` (new), and
  `apps/user/src/lib/outbox.test.ts`.

**Interfaces:**
- Consumes: `useOpenEvents` and `EventSheet` (Task 6).
- Produces:
  - `SpendForm({ funds, onLogged?, tabId?, eventId?, edit?: Spend })`
  - `SpendSheet({ onClose, tabId?, eventId?, edit?: Spend })`. Its title is `sp_edit` when
    editing.
  - `useSpendActions().update(id: string, input: SpendInput): Promise<boolean>`. Offline it
    returns false and toasts the offline message.

- [ ] **Step 1: Write the failing tests.** For outbox: `outbox.add(uid, {…, eventId:'e1'})`
  then `useOutbox` gives a queued item with `eventId 'e1'`. Then the e2e:
  - **Add with an event:**
    - Add an expense shows "Event (optional)" with None, the open events and "+ New event…";
    - picking Goa trip and tapping Eating out saves the spend linked to it;
    - the toast reads "Saved ₹850 to Eating out · Goa trip";
    - the next spend in the same open sheet is still Goa trip;
    - after closing and reopening the sheet, it is None.
  - **New event from the field:** "+ New event…" opens the event sheet; after Create event,
    the new event is picked in the field.
  - **Offline:** offline, a spend with an event queues; back online, it sends and shows on
    the event page.
  - **Edit a spend:**
    - tapping a spend in the Spend page's entries opens "Edit spend", filled in, with its
      category chip `aria-pressed="true"`;
    - tapping Groceries moves the pressed state and saves nothing (no request);
    - Save changes then updates the row and the totals.
  - **Moving between events:** Edit spend can set the Event to Goa trip, after which the spend
    shows on the event page, and clearing it removes it.
  - **Spend on a closed event:** editing a spend that is in a closed event keeps it in the
    event after Save (Review Focus 1). Its Event field shows the closed event as the current
    choice.
  - **Spend on a shop tab:** editing the amount of a tab purchase keeps it on the tab, and the
    tab's "Bought" rises (Review Focus 4).
  - **Delete:** Delete spend, then tap again removes the spend and offers Undo.
  - **Queued spend:** a spend still queued has no edit (tapping does nothing), and its × still
    removes it.
  - **Offline edit:** offline, Save changes is disabled with the offline note.
- [ ] **Step 2: Run them to verify they fail.**
  Run: `pnpm --filter user test`, then
  `pnpm --filter user e2e -- events.spec.ts spend-edit.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - **Event field:**
    - it is a `Field` with a `select` after Note;
    - its options are None, the open events, the current closed event when editing, and
      `+ New event…`;
    - choosing `+ New event…` opens `EventSheet` with `onSaved` setting the field.
  - **Event pick state:** the pick is plain `useState`, not a draft. It starts from
    `edit?.eventId ?? eventId ?? ''` and is kept after a save.
  - **Edit mode:**
    - it initialises amount, paid from, date, note and category from `edit`;
    - chips set the category instead of saving, with `pressed` on the current one;
    - the form shows ButtonRow "Save changes" (primary) and
      `ConfirmButton` "Delete spend" (`acts.remove`, which already has Undo).
  - **Offline:** edit mode has no `data-offline-ok`.
  - **Spend page rows:** a row becomes a button-like row (`role="button"`, `tabIndex=0`,
    Enter/Space). Queued rows aren't tappable, and the × keeps `stopPropagation`.
  - **Toast:** the saved toast uses `sp_saved_ev` when there is an event.
  - **New keys:**
    `sp_event, sp_event_none, sp_event_new, sp_edit, sp_edit_tap, sp_save_changes, sp_delete_spend, sp_saved_ev, sp_updated_ok`.
- [ ] **Step 4: Run them to verify they pass**, plus `habits.spec.ts`, `tabs.spec.ts`,
  `cards.spec.ts`, `states-offline.spec.ts` and `states-forms.spec.ts`. Expected: PASS.
- [ ] **Step 5: Commit.** Message: `Spend: event on Add, and Edit spend`.

### Task 9: Docs, full checks, review, package

**Files:**
- Modify:
  - `docs/REQUIREMENTS.md`: merge v2.1 §1 as FR-EV-01…07 and BR-EV-01…03, noting
    "(addendum ids FR-CAUSE-…)", plus the bottom bar order;
  - `docs/BFRD.md` and `docs/SRS.md`: the matching sections;
  - `docs/UI_UX_SPEC.md`: the bottom bar and the event screens;
  - `docs/SCREEN_STATES.md`: the event page and Edit spend states;
  - `docs/HANDOFF.md`: top status, §6, and a §10 entry "22 Dec: Events, Edit spend, Split in
    the bar".

- [ ] **Step 1: Update the docs** listed above.
- [ ] **Step 2: Run every check.** Each must pass:
  - `pnpm db:test`
  - `pnpm db:types`, then `git diff --exit-code packages/api/src/database.types.ts`
  - `pnpm test` (all packages)
  - `pnpm --filter user e2e`
  - `pnpm --filter admin e2e`
  - `pnpm --filter user e2e:pages`
  - `pnpm --filter user e2e:crawl`
  - `pnpm demo:build`
  - `pnpm lint`
  - `pnpm format`, then `git diff --exit-code`
  - `pnpm audit`
- [ ] **Step 3: Request a whole-branch review** (superpowers:requesting-code-review). Fix the
  findings, then re-run the affected checks.
- [ ] **Step 4: Package.**
  - Build `debt-free-public.zip` in the HANDOFF §15 format: `files/` from `git archive HEAD`,
    the owner's `update-public.sh` copied unchanged, and `STEPS.txt`. STEPS.txt includes
    `supabase db push` for `20261222000100_events.sql`.
  - Unzip it into a fresh clone and verify that the tree equals HEAD.
- [ ] **Step 5: Commit the docs.** Message: `Events: docs`. Then delete the local
  `mock/events-screens` branch.
