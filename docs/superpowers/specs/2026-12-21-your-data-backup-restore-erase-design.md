# Your data: complete backup, safe restore, real erase — design

Date: 21 Dec 2026. Branch: `claude/data-erase-restore`. Fixes GAP-01, GAP-02, GAP-03, GAP-04
and GAP-04a (`REQUIREMENTS.md` §8.1, `BFRD.md` Appendix C.1).

## Intent

More › Your data has three promises: **Download / Copy backup**, **Restore from file** and
**Erase all data**. Today none of them does what it says:

- the backup holds only debts, investments, goals, their payments and settings
  (`packages/api/src/account.ts` `exportData`);
- restore erases first, then reloads. That deletes the Split groups the user created (not in
  the backup), clears "Paid from" on every spend (deleting a debt sets `expenses.paid_with` to
  null), and a failure half way leaves the user with nothing;
- the restore toast (`ok_restored`) says spending comes back; it doesn't;
- Erase all data leaves spends, shop tabs, incomes, notifications and Business projects;
- `export_my_data` (a full export in SQL) is unused.

The why is trust and privacy: the buttons must do exactly what their names say.

## The owner's rules (decided 21 Dec)

1. **Erase all means erase everything related to the user.**
2. A Split group or Business project **the user owns**:
   - not shared (no other person has joined it) → deleted completely, receipts included;
   - shared (at least one other joined person) → kept for the others, **view-only**: they can
     open it and see everything, nobody can edit or add. It disappears from the erasing user's
     account.
3. A group or project where the user is **only a member/partner**: the user simply leaves.
   Their name stays on the entries they were part of so totals still add up. The others keep
   working normally ("Asha simply leaves").
4. No production data is touched by this work; the owner releases it (`db push`).

## Goals

- Backup contains everything the user can export (`export_my_data`).
- Restore puts back the user's personal data in one all-or-nothing step and never touches
  shared Split/Business data.
- Erase follows the rules above in one all-or-nothing step.
- Old (version 1) backup files still restore.
- Messages say exactly what happened.

## Non-goals

- No change to **Delete my account**. (It still hands an owned shared group/project to the
  earliest joined member. Noted for the owner; not in scope.)
- Restore does not rebuild Split groups or Business projects (they are shared with other
  people; rewriting them from one person's file could overwrite others' work). They stay in the
  file as the user's own record.
- No new screens. No change to sample data, Clear samples, or the account (profile, sign-in,
  avatar, language, currency, push devices).

## Anti-goals (a failure even if it "works")

- Any other user's data deleted or changed except as rule 2/3 says.
- A partial erase or partial restore after a network or server error.
- A restore that silently loses data that was in the account (spends, card links, Split).
- A view-only group or project that can be edited or reopened by anyone through the app.

## Approaches considered

1. **Two new database functions, `erase_my_data()` and `restore_my_data(jsonb)`, plus the
   existing `export_my_data()` for the backup.** All-or-nothing (one transaction each), able to
   lock shared groups and unlink the user from others' projects (which RLS rightly refuses to a
   normal client), covered by SQL tests against the real schema. Cost: one migration, so the
   owner runs `npx supabase@2 db push --linked` once. **Chosen by the owner.**
2. Keep many separate calls from the app (as today). Not all-or-nothing, and cannot lock a
   shared group or unlink the user from someone else's project. Rejected: can't meet rule 2/3.
3. A new Edge Function using the service-role key. Can do everything, but adds a privileged
   key path and a separate function deploy for no gain over 1. Rejected.

## Design

### Migration `20261221000100_your_data`

Adds, changes no existing rows:

- `split_groups.locked_at timestamptz` and `bpt_projects.locked_at timestamptz` (null = normal).
  Set only by `erase_my_data`.
- **Split lock guard:** for client roles (`is_client_role()`), any insert/update/delete on
  `split_groups`, `split_members`, `split_expenses`, `split_expense_shares`,
  `split_settlements` of a group with `locked_at` set is refused with
  errcode `42501`, hint `group_locked`. Server roles (Edge Functions, e.g. delete-account
  unlinking a member) are not blocked.
- **Business lock:** a locked project is also `status = 'closed'`, so the existing closed guard
  already refuses every write. Add: a client can't change `status` (reopen) or `locked_at` of a
  locked project (hint `project_locked`), and can't delete it.
- The owner-reassign triggers (`reassign_group_owner`, `reassign_bpt_owner`) must **not** hand
  ownership over when the group/project is locked (they still do for account deletion of an
  unlocked one).
- `erase_my_data()`, `restore_my_data(p jsonb)`: `security definer`, `set search_path = public`,
  refuse when `auth.uid()` is null, `revoke … from anon`, granted to `authenticated`. Added to
  `API_FUNCTIONS` in `scripts/gen-db-types.mjs`; `database.types.ts` regenerated.

### `erase_my_data()` — one transaction, for the caller only

1. **Personal data:** delete the caller's `debts` (payments cascade), `investments` (payments
   cascade), `goals`, `expenses`, `credit_tabs` (tab payments cascade), `incomes`,
   `app_notifications`, `notifications_log`. Reset `user_settings` to the sign-up defaults
   (same values as `handle_new_user`, budget income from the profile's income), keeping the row.
   Sample rows go too.
2. **Split groups the caller owns** (their member row has `role = 'owner'`):
   - no other member with a non-null `user_id` → delete the group (the existing before-delete
     trigger removes expenses and settlements first);
   - otherwise → set `locked_at = now()`, unlink the caller's member row (below), and clear
     `invite_email` / `invite_phone` on every placeholder row (no `user_id`) of that group, so no
     one can join a view-only group later. Ownership is not reassigned.
3. **Split groups where the caller is a member only:** unlink the caller's member row. Group
   stays unlocked; others keep working. **If the group is locked and the caller is its last
   linked member, delete the group** (nobody could see it any more). *(Builder's call.)*
4. **Business projects the caller owns** (partner row `role = 'owner'`):
   - no other partner with a non-null `user_id` → delete the project (receipt files: see
     "Receipts" below);
   - otherwise → `status = 'closed'`, `locked_at = now()`, unlink the caller's partner row, and
     clear invite contacts on every placeholder partner row, as for Split.
5. **Business projects where the caller is a partner only:** unlink the caller's partner row.
   If the project is locked and the caller is its last linked partner, delete it (receipts first,
   as below). *(Builder's call.)*
5a. **The caller's id on rows that stay** is cleared (set to null), the same as
   `on delete set null` does when an account is deleted: `split_groups.created_by`,
   `split_expenses.created_by`, `split_settlements.created_by`, every `bpt_*.created_by`,
   `bpt_projects.created_by`, `bpt_activity.actor`, `bpt_business.updated_by` (only where those
   columns exist). The person's **name** stays on the entries through their member/partner row.
   Clearing `created_by` also matters for visibility: the `split_groups_select` and
   `bpt_projects_select` policies let the creator see the row, so without it the eraser would
   still see a locked project or a group they left. Where a screen shows "added by" from
   `created_by`, it falls back to no name (the builder checks each such screen). *(Builder's call.)*
6. **Unlink** = `user_id = null`, `invite_email = null`, `invite_phone = null` (so the invite
   trigger can never link the row back to the user); `display_name` stays so past entries keep
   a name; role stays as it was (an owner row stays `owner` with no account, which is what makes
   the project/group owner-less and so un-reopenable).
7. Kept: the profile, sign-in, avatar, language, currency, push subscriptions, and admin/security
   logs (`login_events`, `usage_daily`, `admin_audit`). These are the account itself or
   security records, not money data. *(Builder's call recorded for the owner.)*
8. Returns nothing; receipts are handled by the app first (see Receipts).

### Receipts (Storage)

Supabase doesn't allow deleting Storage files from SQL, and the receipt delete policy needs the
user to still be a partner. So the app, **before** calling `erase_my_data()`, removes the
receipt files of the owned, **unshared** projects (the ones step 4 will delete), using the
same rule ("no other partner with an account"). If the erase then fails, those files are gone
while the rows remain — the same order and trade-off `deleteProject` already uses. Receipts of
shared projects stay (the others still view them).

### Backup (Download / Copy)

- The app calls `export_my_data()` and saves
  `{ app: 'debt-free-tracker', version: 2, exported_at, data: <export_my_data result> }`.
- The file name stays `debt-free-backup-YYYY-MM-DD.json`.
- `export_my_data` already includes profile (no role/disabled/demo flags), settings, every
  personal table, notifications, Split groups and Business projects the user belongs to.

### Restore — `restore_my_data(p jsonb)`, one transaction

- Accepts version 2 (`data` from `export_my_data`) and version 1 (`tables` + `settings`); the
  app converts v1 to the same shape before calling (`parseBackup` checks both).
- Replaces only the caller's **personal** data, and only the sections present in the file:
  `debts` + `debt_payments`, `investments` + `investment_payments`, `goals`, `user_settings`,
  and (v2) `expenses`, `credit_tabs` + `tab_payments`, `incomes`.
  A v1 file therefore leaves spends, shop tabs and incomes as they are.
- Never touches Split, Business, notifications, the profile or other users' rows.
- Rows keep their ids so links survive; `user_id` is forced to the caller; unknown columns are
  ignored; table checks and size limits still apply.
- **Security:** the function runs as `security definer`, so row-level security and the
  client-only trigger guards do **not** protect it (`is_client_role()` is false there). It must
  check ownership itself and refuse the whole restore if a file points at anything that isn't the
  caller's: `debt_payments.debt_id`, `investment_payments.investment_id`,
  `tab_payments.tab_id`, `expenses.paid_with` (a card of the caller's), `expenses.tab_id` (a tab
  of the caller's). It also forces any column a client guard would force (owner ids, `is_sample`
  kept as in the file). SQL tests cover a crafted file for each of these.
- `debts.split_group_id` ("Track in Debts") is kept only when the caller is still a member of
  that group, otherwise set to null (it may point at a group erase deleted or the caller left).
- "Paid from" links on spends survive a restore: links to cards that exist after the restore are
  kept (this matters for v1 files, which don't carry spends).
- `incomes.bpt_project_id` is kept only when the caller is still a partner of that project,
  otherwise set to null.
- An id that already belongs to **another** user's row → the whole restore is refused with a
  clear message (hint `backup_conflict`); nothing changes.
- Notifications are not restored (only the server writes them; they are short-lived).

### Screens and text (English and Malayalam, keys in all three i18n files)

- **Your data:** buttons unchanged. Under Erase all data, one line: what is removed, and that
  shared Split groups and Business projects you own stay view-only for the others, and you leave
  the ones you joined.
- **Restore toast** (`ok_restored`): says debts, savings, goals, spends, shop tabs and settings
  are back, and that Split groups and Business projects aren't changed by a restore.
- New error messages for `group_locked`, `project_locked`, `backup_conflict`.
- **Split group, locked:** a note at the top ("This group is view-only. Its owner has left, so
  nothing can be added or changed.") and every add/edit/delete/settle/invite control hidden.
- **Business project, locked:** the closed banner reads as view-only with no "reopen" hint, and
  Reopen/Delete are hidden. Lists show the existing Closed tag.

### Tests (test first)

- SQL (`supabase/tests`, new file): erase removes every personal table; owned unshared group
  and project deleted; owned shared ones locked, caller unlinked, ownership not reassigned,
  every client write refused with the hints; member-only: caller unlinked, others can still
  write; invite contact cleared so it can't re-link; another user's data untouched; restore
  v1/v2, all-or-nothing on a bad row, conflict refused, Paid-from links kept, Split untouched;
  anon refused. Add the new deletes to `99_app_deletes`.
- api unit tests: backup v2 shape, `parseBackup` v1 and v2, v1→v2 conversion, receipt pre-delete
  picks only owned unshared projects.
- Fake Supabase (`apps/user/e2e/fake-supabase.ts`): handlers for `export_my_data`,
  `erase_my_data`, `restore_my_data` with the same rules. It is **also the shipped browser
  demo** (`apps/user/src/demo/boot.ts`), so these handlers and the lock must behave correctly
  there, not just pass the tests.
- e2e: update `more-items.spec.ts` (backup holds spends; erase removes spends; restore brings
  them back; message text); locked Split group and locked Business project are view-only.
- Full check list in HANDOFF §7, including the fit sweep in both languages.

## Left to the builder

Function and migration names; SQL structure; exact copy wording (plain, short, both languages);
where the locked note sits on each screen; how the fake Supabase models the lock.

## Release

Branch, owner merges. Then on the Mac: `npx supabase@2 db push --linked` (adds the columns and
functions; changes no rows). No Edge Function changes.
