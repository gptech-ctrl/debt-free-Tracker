# Your data: backup, restore, erase — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Download/Copy backup, Restore from file and Erase all data do exactly what they
say, following the owner's rules for shared Split groups and Business projects.

**Architecture:** One migration adds `locked_at` to groups and projects, lock guards, and two
database functions: `erase_my_data()` (security definer: it must lock shared groups and unlink
the caller, which RLS refuses a client) and `restore_my_data(jsonb)` (security **invoker**: RLS
and the client guards then check every row is the caller's, so a doctored file can't reach
another user's card, tab or debt). Each runs in one transaction. The app calls them through
`packages/api/src/account.ts`; the fake Supabase (also the demo) mirrors them.

**Tech Stack:** Postgres 15+ (Supabase), plpgsql; TypeScript, React 18, TanStack Query;
vitest; Playwright.

**Spec:** `docs/superpowers/specs/2026-12-21-your-data-backup-restore-erase-design.md`

## Global Constraints

- Migration name `20261221000100_your_data.sql`; earlier migrations are never edited.
- New RPCs go in `API_FUNCTIONS` (`scripts/gen-db-types.mjs`); then `pnpm db:types`.
- Every new string in `packages/i18n` `en.json`, `ml.json` and `added-keys.json`.
- UI uses only existing components and CSS (`Panel`, `ButtonRow`, `ConfirmButton`, `PageTitle`,
  the Business `styles.banner`, existing CSS variables). No new colours or components.
- Every API call has a handler in `apps/user/e2e/fake-supabase.ts` (also the shipped demo).
- Every new app delete gets a line in `supabase/tests/99_app_deletes.test.sql`.
- Lint 0 warnings; `pnpm format` before each commit; no model names in code or commits.
- Error hints: `group_locked`, `project_locked`, `backup_conflict` (errcode `42501` for the two
  locks, `23505` for the conflict).

## Review Focus

1. A partner opens a locked project after the owner erased: they see everything, and nothing
   (Reopen, Delete, +, edit sheets) lets them change it — even by calling the API directly.
2. An owner of a shared group erases, then a remaining member deletes their account: the
   group must not be handed back to anyone (reassign skips locked groups).
3. A v1 backup (old file) restored into an account with card spends: the "Paid from" link on
   those spends survives.
4. A backup file holding a row id that belongs to someone else: the whole restore is refused,
   nothing changes, and the message says why.
5. Erase in a member-only group that is still active: the others can add expenses afterwards
   and the eraser's name stays on past expenses.

---

### Task 1: Migration and SQL tests

**Files:**
- Create: `supabase/migrations/20261221000100_your_data.sql`
- Create: `supabase/tests/99b_your_data.test.sql`
- Modify: `supabase/tests/99_app_deletes.test.sql`, `scripts/gen-db-types.mjs`,
  `packages/api/src/database.types.ts` (generated)

**Interfaces:**
- Produces: columns `split_groups.locked_at`, `bpt_projects.locked_at` (timestamptz null);
  `erase_my_data() returns void`; `restore_my_data(p jsonb) returns void`.
- `p` shape: `{ settings?, debts?, debt_payments?, investments?, investment_payments?, goals?,
  expenses?, credit_tabs?, tab_payments?, incomes? }` — each a JSON array of rows as
  `export_my_data` writes them (`settings` an object). A missing key = leave that table alone.
  Pairs go together: `debts`+`debt_payments`, `investments`+`investment_payments`,
  `credit_tabs`+`tab_payments`.

- [ ] **Step 1: Write the failing SQL tests** in `99b_your_data.test.sql`, users Asha (eraser),
  Ben, Chitra. Assertions (one `tests.ok`/`tests.throws` each):
  - erase removes Asha's debts, payments, investments, goals, expenses, credit_tabs,
    tab_payments, incomes, app_notifications; Ben's rows of each kind untouched;
    `user_settings` row exists with `budget->>'preset' = 'jars'`;
  - owned unshared group and project (placeholder member only) are gone;
  - owned shared group: `locked_at` set, Asha's member row `user_id is null`, still role
    `owner`, Ben still `member`; placeholder row's `invite_email` null;
  - as Ben: insert split_expense, update group name, delete group, insert member each throw
    `group_locked`; Ben can still select the group and its expenses;
  - owned shared project: `status = 'closed'`, `locked_at` set, Asha unlinked; as Ben (partner)
    update status to 'active' throws, insert bpt_expense throws `project_closed`;
  - member-only group (Ben owns): Asha unlinked, `display_name` kept, group not locked, Ben can
    add an expense whose payer is Asha's old member row;
  - member-only project likewise; Ben (owner) still writes;
  - `created_by` null on Asha's split/bpt rows that remain; `bpt_activity.actor` never Asha;
  - as Asha after erase: `select` of the locked group/project returns 0 rows;
  - Ben's account deleted (as postgres: `delete from auth.users`) → locked group's members
    keep their roles (no reassign); unlocked group Ben owned hands to Chitra (existing rule);
  - a locked group whose last linked member erases is deleted;
  - re-linking: a profile with the cleared invite email signs up → not linked to the locked group;
  - anon: `erase_my_data()` and `restore_my_data('{}')` throw;
  - restore: export as Asha, erase, restore → same counts in each personal table and ids kept;
  - restore v1 shape (no `expenses` key) keeps existing spends and their `paid_with`;
  - restore with a `debt_payments.debt_id` of Ben's debt throws, nothing changed;
  - restore with `expenses.paid_with` of Ben's card throws; with `tab_id` of Ben's tab throws;
  - restore with an id equal to Ben's debt id throws `backup_conflict`, nothing changed;
  - restore with `debts.split_group_id` of a group Asha isn't in → restored with null;
    `incomes.bpt_project_id` likewise;
  - restore never changes split/bpt rows (counts before = after).
- [ ] **Step 2: Run** `pnpm -s db:test` — Expected: `99b_your_data` FAIL (function does not exist).
- [ ] **Step 3: Write the migration.**
  - Columns; trigger `split_lock_guard()` (client roles only; resolves the group from
    `group_id`, or via `split_expenses` for shares, or `id` for `split_groups`; raises
    `42501` hint `group_locked` when that group's `locked_at` is set; clients can't set or clear
    `locked_at`) on the five split tables, before insert/update/delete.
  - Trigger `bpt_lock_guard()` on `bpt_projects` (clients: any update or delete of a locked
    project raises `project_locked`; insert forces `locked_at` null).
  - `create or replace` `reassign_group_owner` / `reassign_bpt_owner`: return `new` unchanged
    when the group/project is locked.
  - `erase_my_data()` per the spec steps 1–7, with one uniform rule per group/project the caller
    is linked to: no other linked member/partner → delete; else caller is owner → lock (+ for
    projects `status='closed'`), clear placeholder invites, unlink; else unlink. Lock before
    unlinking. Null the caller's `created_by`/`actor`/`updated_by` last. Settings reset uses the
    `handle_new_user` values from `20261218000100_business_tracker.sql`.
  - `restore_my_data(p)`, `security invoker`: refuse anon; delete then insert, children after
    parents, using `jsonb_populate_recordset(null::<table>, p-><table>)` with `user_id`
    overridden to `auth.uid()` and `created_at/updated_at` kept from the file when present.
    Before deleting debts, remember `(expense id, paid_with)` for spends kept (v1 files) and put
    back the links whose card exists afterwards. Null `split_group_id` / `bpt_project_id` the
    caller can't see. Catch `unique_violation` → re-raise `23505` hint `backup_conflict`.
  - Grants: `revoke all … from public, anon`; `grant execute … to authenticated`.
- [ ] **Step 4: Add** both functions to `API_FUNCTIONS`; add to `99_app_deletes` "erase all data"
  on rows with things attached (card with spends, tab with payments, owned group with
  expenses, project with bills). Run `pnpm -s db:test && pnpm -s db:types` — Expected: all files pass.
- [ ] **Step 5: Commit** `Your data: erase and restore functions, view-only lock`.

### Task 2: API layer

**Files:**
- Modify: `packages/api/src/account.ts`, `packages/api/src/split.ts`,
  `packages/api/src/business.ts`, `packages/api/src/index.ts` (exports if needed)
- Test: `packages/api/test/account.test.ts` (new)

**Interfaces:**
- Consumes: Task 1 RPCs.
- Produces:
  - `interface BackupV2 { app: 'debt-free-tracker'; version: 2; exported_at: string; data: Record<string, unknown> }`
  - `exportData(client, now?): Promise<BackupV2>` (rpc `export_my_data`)
  - `parseBackup(text): RestorePayload | null` — accepts v1 and v2; returns the
    `restore_my_data` payload (v1 → `{settings, debts, debt_payments, investments,
    investment_payments, goals}`; v2 → the personal keys of `data` that are arrays/objects).
  - `eraseMyData(client, userId): Promise<void>` — removes receipts of projects where no other
    partner has an account, then rpc `erase_my_data`.
  - `importData(client, payload): Promise<void>` — rpc `restore_my_data`.
  - `GroupRecord.locked: boolean`, `ProjectRecord.locked: boolean`.
  - `errorHint(e: unknown): string | undefined` if not already present.

- [ ] **Step 1: Failing tests:** `parseBackup` returns payload for a v1 file (keys exactly the
  six), for a v2 file (includes `expenses`, excludes `split_groups`, `business`,
  `notifications`, `profile`), null for `{"nope":1}`, wrong app, version 3, v1 missing `goals`;
  `exportData` calls rpc `export_my_data` and wraps `version: 2`; `eraseMyData` removes only the
  receipt paths of projects with no other linked partner, then calls `erase_my_data`.
- [ ] **Step 2: Run** `pnpm --filter @dft/api test` — Expected: FAIL.
- [ ] **Step 3: Implement** the signatures above; drop `BACKUP_TABLES` and the old v1 export.
- [ ] **Step 4: Run** the api tests and `pnpm -s typecheck` — Expected: PASS (DataPage errors
  are fixed in Task 4; if typecheck spans apps, update the DataPage call sites here).
- [ ] **Step 5: Commit** `Your data: backup v2, restore and erase through the database`.

### Task 3: Fake Supabase (tests and demo)

**Files:** Modify `apps/user/e2e/fake-supabase.ts`

**Interfaces:** handlers `rpc/export_my_data`, `rpc/erase_my_data`, `rpc/restore_my_data`
with the Task 1 rules; split writes refused with `group_locked` and project update/delete
refused with `project_locked` when locked; `bpt_mark_seen` still works on a locked project.

- [ ] **Step 1:** Extend e2e in Task 5 first (they fail on missing handlers).
- [ ] **Step 2:** Implement the handlers in small private methods (`eraseFor(u)`,
  `restoreFor(u, p)`, `splitLocked(table, rows)`).
- [ ] **Step 3:** Run the Task 5 specs — Expected: PASS.

### Task 4: Screens and text

**Files:** `apps/user/src/more/DataPage.tsx`, `apps/user/src/split/SplitPage.tsx` (+ sheets
where controls live), `apps/user/src/business/BusinessPage.tsx`, `apps/user/src/lib/errors.ts`
(or the toast call sites), `packages/i18n/src/{en,ml,added-keys}.json`.

- [ ] Your data: one muted line under the erase row (`erase_note`), new `ok_restored`, conflict
  message `err_backup_conflict`; restore and erase use the Task 2 signatures.
- [ ] Split group with `locked`: note `split_locked` at the top in the existing note style; hide
  add expense, settle up, edit group, invite, delete and row edit actions.
- [ ] Business project with `locked`: banner text `bz_locked_banner` in `styles.banner`; hide
  Reopen, Delete and every add/edit entry point (closed already hides most; check each).
- [ ] Error toasts for `group_locked` / `project_locked` map to the view-only messages.
- [ ] Commit `Your data: view-only screens and messages`.

### Task 5: End-to-end tests, checks and package

**Files:** `apps/user/e2e/more-items.spec.ts`, new `apps/user/e2e/your-data.spec.ts`.

- [ ] Update `your data: sample, backup, erase, restore`: backup `version` 2 and
  `data.debts` 10 and `data.expenses` non-empty; after erase `sb.rows('expenses')` for the user
  is 0; after restore debts 10 and expenses back; new `ok_restored` text visible.
- [ ] `your-data.spec.ts`: Ben's shared group/project locked by Asha's erase (seed via `sb`)
  shows the view-only note and no add/edit/settle/reopen/delete buttons; a member-only erase
  leaves the group working for the owner.
- [ ] Run HANDOFF §7 in full; record results in HANDOFF §7 and update the gap list (§12) and
  REQUIREMENTS §8.1 to "fixed".
- [ ] Build the update zips (HANDOFF §15) for the owner; check by running the public script on a
  fresh clone.
