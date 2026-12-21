# Events, Edit spend and Split in the bottom bar: design

Date: 21 Dec 2026. Branch: `claude/events` (from `main` at `4a960aa`).
Covers v2.1 addendum §1 (CAUSE, renamed **Event** by the owner), the Edit spend screen
(FR-CAUSE-02's "edit any existing spend"), and a bottom bar change the owner asked for.
Screens approved by the owner on 21 Dec (dark and light, real app).

## Intent

People spend money on one occasion over days or weeks: a Goa trip, a wedding, Amma's hospital
stay. The owner's words: "I want to make sure I capture everything without missing, and … be
able to track easily for that particular trip as report or summary."

So an **Event** is a label on spends. It groups them into one report while every spend keeps
counting once, as today, in the month, the salary jars, Safe to spend today, card bills, shop
tabs and the monthly report.

To fix a spend logged against the wrong thing, and to add one to an event later, spends must
be editable. Today they can only be deleted.

The owner also wants Split one tap away, in the bottom bar.

## Decided by the owner

1. The name is **Event**, not Cause. Malayalam: **ഇവന്റ്**.
2. Build the Edit spend screen as part of this work.
3. Bottom bar order: **Home · Spend · Debts · Business · Split · More**.
   - Business shows only when the Business feature is on, and Split only when the Split
     feature is on, as today.
   - Split comes off the More page.
4. The approved screens (below) are the design. They use existing components and classes only.
5. Delivery: no push. The owner gets a zip in the usual update-package format and uploads it.
6. After this work: BIZ-FAB, then FORM parity, each with its own design and approval.

## Goals

- Create, edit, close, reopen and delete events.
- Link a spend to an event when adding it, and add, change or clear the link when editing it.
- An event page with the event's totals, breakdowns, every spend, and PDF/CSV export.
- Edit any spend the server already has.
- No double counting: nothing that reads spends today changes because of events.
- Events go into backup, restore and erase like every other personal table.

## Non-goals

- Events are personal. They are never shared with Split or Business.
- No budgets per category inside an event.
- No splitting one spend across two events.
- Editing a spend still waiting offline on the phone (it can be deleted, as today).
- Add/Edit parity for other forms (that is the FORM item, done later).
- An admin screen for events. Admins can read them through RLS, matching the spec, but the
  admin app shows nothing new.

## Anti-goals (a failure even if it works)

- An event spend counting twice anywhere, or vanishing from the month.
- Deleting an event deleting spends.
- The everyday Add spend getting slower: it stays "type amount, tap category".
- New-looking UI. Everything copies Shop tabs and Add an expense.

## Approaches considered

1. **A label column on spends plus an events table (chosen).** `expenses.event_id` points to
   a new table, with `on delete set null`.
   - Every existing total ignores the column, so no double counting by construction.
   - It mirrors how shop tabs already link spends (`expenses.tab_id`, `guard_expense_tab`).
2. **Free-text tags on spends.** No table, so no budget, dates, close or report header. It
   fails FR-CAUSE-01.
3. **A many-to-many link table (a spend in several events).** More power than anyone asked
   for, and it makes "spent on this event" ambiguous. Rejected.

## Data (one migration, `20261222000100_events.sql`)

**Table `public.spend_events`.** The UI says "Event". The table is named `spend_events`
because "events" is too generic beside `login_events`.

| Column | Type and rule |
|---|---|
| `id` | uuid pk default `gen_random_uuid()` |
| `user_id` | uuid not null default `auth.uid()`, references `profiles` on delete cascade; can't change on update (as `credit_tabs`) |
| `name` | text not null, trimmed length 1–60 |
| `kind` | text not null default `'other'`, check in (`medical`, `wedding`, `travel`, `home_repair`, `education`, `festival`, `other`) |
| `start_date` | date not null default `today_ist()`, between 2000-01-01 and 2100-01-01 |
| `end_date` | date null, check `end_date >= start_date` and ≤ 2100-01-01 |
| `budget` | numeric(14,2) null, check `budget >= 0 and budget <= 1000000000` |
| `notes` | text null, length ≤ 300 |
| `closed_at` | timestamptz null (closed when set; the same pattern as `credit_tabs`) |
| `created_at`, `updated_at` | as every table, with the `set_updated_at` trigger |

Rules:

- **RLS** copies `credit_tabs`: select for the owner or `is_admin()`; insert, update and
  delete for the owner only. Revoke truncate, references and trigger.
- **Most active events:** at most **50** per user. A trigger `guard_spend_event` raises hint
  `event_limit`, the same way as `guard_credit_tab` (30 tabs, hint `tab_limit`). Reopening a
  closed event also counts against the 50.
- **`expenses.event_id`:** uuid null, references `spend_events(id)` on delete set null.
  Partial index on `(event_id) where event_id is not null`.
- **`owns_event(uuid)`**: security definer, like `owns_tab`. The `expenses` insert and
  update policies add `(event_id is null or public.owns_event(event_id))`, so nobody can link a
  spend to someone else's event.
- **Guard trigger `guard_expense_event`**, before insert or update of `event_id` on
  `expenses`, a copy of `guard_expense_tab`. When the event_id is new or changed, not null,
  and the event is closed, it raises hint `event_closed`.

  Editing other fields of a spend already in a closed event is allowed, and so is clearing
  its event.

  **Except a new spend (insert):** a link to a closed or deleted event is quietly cleared, not
  refused, and the spend is saved. This is for a spend logged offline whose event was closed or
  deleted on another device before it synced. Refusing it would mark the queued spend failed
  and drop it from the month, which is an anti-goal. Postgres applies the policy check after
  before-triggers, so the cleared row passes `owns_event`. Edits are online only and still get
  `event_closed`. Shop tabs are not changed by this work.

**Your data:**

- `export_my_data` adds `spend_events`.
- `erase_my_data` deletes them. Spends are deleted already, so order doesn't matter.
- `restore_my_data` inserts `spend_events` **before** `expenses`, and inserts closed events
  with `closed_at` set after the spends, as it does for closed tabs.
- `parseBackup` accepts backups without events (v1, and v2 from before this change).

**Tests:**

- A new SQL test file, `99c_events.test.sql`:
  - RLS for the owner, another user and an admin;
  - each limit;
  - the closed and foreign guards;
  - delete sets spends' event to null;
  - backup, restore and erase.
- `99_app_deletes` gets a line for deleting an event.
- `pnpm db:types` is regenerated.

## API (`packages/api/src/events.ts`, new)

- `EventRecord`: `{ id, name, kind, startDate, endDate, budget, notes, closed, spent, count }`.
  `spent` and `count` are computed client-side from the linked spends' amounts.
- `fetchEvents(client, userId)`: the events, plus the `event_id, amount` of the user's linked
  spends (one query each).
- `fetchEventSpends(client, eventId)`: all linked spends, **whatever their date**. Today's
  `fetchSpends` only reads from a start date.
- `saveEvent`, `setEventClosed`, `deleteEvent`. Their errors map through the existing
  `hint → message` pattern.
- `SpendInput` gains `eventId?: string | null`. `insertSpend` and `updateSpend` send it, and
  the outbox keeps it on queued spends (BR-CAUSE-03).
- Every call has a handler in `apps/user/e2e/fake-supabase.ts`, which is also the demo.

## Screens (as approved)

**1. Bottom bar (`app/Shell.tsx`)**
- Order: Home, Spend, Debts, Business, Split, More.
- `/split` now lights Split, not More.
- The Split item comes off `MorePage`.
- The tour line `tr_5` ("More: savings, split, …") is reworded without "split", in English and
  Malayalam.
- Help text naming Split under More is updated the same way.

**2. Spend page: Events section**
- Placed under Shop tabs, with id `#events`, built the same way as `TabsSection`.
- Heading "Events", then the line "Group spends for a trip, wedding or hospital stay. Each
  spend still counts in your month."
- One card per active event:
  - name and total spent;
  - date line ("12 – 16 Dec · 9 spends"; "From 2 Dec" when there is no end date);
  - when a budget is set, a `Meter`: `good` under 85%, `caution` from 85%, `high` over 100%,
    with "₹x left" or "₹x over" (over in red).
- Closed events are folded in `details` ("1 closed event"), with a Closed tag.
- "+ New event" button at the bottom.
- Empty state: "No events yet. Group spends for a hospital visit, trip or wedding."
- More page: a new **Events** item in the Money group goes to `/spend#events` (FR-CAUSE-04).

**3. New event and Edit event sheet**
- Fields: Name\*, Budget (optional), Starts\* (default today), Ends (optional), Type chips
  (Travel, Medical, Wedding, Festival, Home repair, Education, Other; default Other),
  Notes (optional).
- Primary button: "Create event" or "Save changes".
- Edit adds "Deleting an event keeps its spends as ordinary spends." and a two-tap
  "Delete event".
- Validation messages: name required or too long, end date before start, budget not a number
  or negative, limit of 50 reached (`event_limit`), closed event (`event_closed`).

**4. Event page, `/spend/events/:id` (like `TabPage`)**
- Header: back, name, Edit button.
- Line: "Travel · 12 – 16 Dec 2026 · 9 spends".
- KPIs: Spent, Budget, Left (or "Over" in red). Without a budget, only Spent and Spends.
- Budget `Meter`.
- ButtonRow: **+ Add spend** (primary; opens Add an expense with this event picked; hidden
  when closed), **PDF**, **CSV**.
- Sections:
  - "By category": the `cats` bars in the jar colour.
  - "Paid from": Savings / bank, each card, each shop tab.
  - "Spends": newest first, with date, category and paid from. Tap opens Edit spend.
- Close event with its note; a closed event shows a Closed tag and Reopen.
- Unknown or deleted id: the same not-found state as a tab.

**5. Add an expense (`SpendForm`)**
- New field **Event (optional)**: None, the active events, then "+ New event…". That last
  choice opens the event sheet, and the new event comes back picked.
- When opened from an event page, that event is picked.
- After a save the pick stays for the next spend in the same sheet, so a run of trip spends
  needs no re-picking.
- Toast after saving adds the event: "Saved ₹850 to Petrol & travel · Goa trip".

**6. Edit spend (same form, `edit` mode)**
- Opened by tapping a spend in the Spend page's entries list (for whichever month is chosen
  in "Where the money went", so the last six months are reachable), or on the event page
  (any date).
- Title "Edit spend". Amount, Paid from, Date, Note and Event are filled in, and the current
  category chip is pressed. Tapping a chip changes the category, it doesn't save.
- **Save changes**, then a two-tap **Delete spend**.
- Paid from offers the same choices as Add. A spend on a closed tab, or a closed event,
  shows that choice too (it can stay or be cleared, but nothing can be moved onto a closed
  one, which the server guards anyway).
- Needs a connection: offline, the form shows the existing offline note and Save is
  disabled.
- A spend still queued on the phone opens nothing; its row keeps the × delete, as today.

**7. Exports (English only, like Business reports)**
- CSV: the existing RFC 4180 helper with formula-injection guard and UTF-8 BOM.
  - Columns: Date, Note, Category, Jar, Paid from, Amount.
  - File `event-<slug>-<yyyy-mm-dd>.csv`.
- PDF: the Business report canvas route (`pagesToPdf`) with the header, totals, the two
  breakdowns and the list.
- Both use `shareFile`, falling back to `saveFile`, as Business reports do.

All strings go in `en.json`, `ml.json` and `added-keys.json`.

## Where each v2.1 requirement lands

The addendum is `Debt-Free_Tracker_v2.1_Requirements_Update.md` §1, which the owner supplied
on 21 Dec. It is not in the repo; it gets merged into `REQUIREMENTS.md` with this work.

| Addendum | Here |
|---|---|
| FR-CAUSE-01 (fields, types, status) | Data; screen 3 |
| FR-CAUSE-02 (event on Add and Edit spend) | Screens 5 and 6 |
| FR-CAUSE-03, BR-CAUSE-01, BR-CAUSE-02 (counted once; total = sum of linked) | Approach 1; nothing that reads spends changes; event total in API |
| FR-CAUSE-04 (list from Spending and More, bar amber ≥85%, red over) | Screen 2 and its More item |
| FR-CAUSE-05 (report: total, dates, budget, by category, by paid from, list) | Screen 4 |
| FR-CAUSE-06 (+ Add spend, Edit, Close/Reopen, PDF, CSV) | Screens 4 and 7 |
| FR-CAUSE-07 (closed hidden from Add; two-tap delete keeps spends) | Data guard; screens 3 and 5 |
| BR-CAUSE-03 (offline keeps the event) | API (`SpendInput.eventId` in the outbox); insert rule above |
| §1.4 (table, FK on delete set null, limits, owner and admin read) | Data |
| §1.5 (both languages, light Add spend, backup and erase, delete test, screen states) | Data; screens; tests. Add spend uses one "Event (optional)" field in the form grid, as approved, in place of the addendum's pill under a "Paid with" control that this app doesn't have. |

## Calls I made (for the owner to check)

- **Offline spend whose event closed before syncing:** it is saved without the event, not lost.
- **Edit spend reach:** the Spend page's chosen month and the event page. Older spends get
  edited through their event.

- **Table name `spend_events`.** It only shows in the database; the app says "Event".
- **Event pick stays for the next spend in the same sheet.** It is not remembered after the
  sheet closes, so everyday spends don't get tagged by mistake.
- **Event dates are information only.** A spend dated outside them can still be linked:
  people pay deposits before a trip and bills after a hospital stay.
- **Event dates in the header.** If spends fall outside the event's own dates, the header
  still shows the event's dates. The first and last spend dates show only when there is no
  end date.
- **Paid from on the event page.** It groups by card and tab names as they are now. A
  deleted card's spends show under Savings / bank, because the link is already null.
- **No sample event in the demo.** The demo's sample data has no spends, so the Events
  section shows its empty state there.

## Left to the builder

The exact component split and file names inside `apps/user/src/spend/`, the query keys, and
how the event sheet stacks over the Add an expense sheet (existing `Sheet` behaviour first).

## Checks before delivery

Everything in HANDOFF §4:

- db:test;
- unit tests for core, api, user, ui and i18n;
- the full user e2e, plus new e2e for events, edit spend and the bottom bar;
- e2e:pages and e2e:crawl;
- db:types with no diff;
- demo:build;
- format and lint with 0 warnings;
- audit.

Then a review, docs updated (REQUIREMENTS, BFRD, SRS, HANDOFF, UI_UX_SPEC), and the zip.
