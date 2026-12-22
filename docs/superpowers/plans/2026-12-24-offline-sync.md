# Offline-First Sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every save shows at once and syncs in the background through one durable queue.
Split and Business queue too, and shared clashes go to a "Couldn't sync" list.

**Architecture:**
- **Queue:** a per-user op queue in IndexedDB (`apps/user/src/sync/`) with a single-sender
  runner. It replaces the spends-only localStorage outbox.
- **Display:** pending ops are overlaid on TanStack query data at read time by idempotent
  per-family reducers.
- **Server:** multi-step and balance writes move into atomic, idempotent RPCs. Shared writes
  carry `updated_at` as a base version.

**Tech Stack:** React 18, TanStack Query 5, `idb-keyval`, Supabase Postgres (plpgsql, SQL
tests), `@dft/api`, Vitest, Playwright against `apps/user/e2e/fake-supabase.ts`.

**Spec:** `docs/superpowers/specs/2026-12-24-offline-sync-design.md`

## Global Constraints

- Existing `@dft/ui` components and `packages/ui/src/tokens.css` tokens only. No new colours.
- **i18n:**
  - every new key goes in `packages/i18n/src/en.json`, `ml.json` and `added-keys.json`, with
    the spec's copy table verbatim;
  - retired keys are removed from all three once unused;
  - `parity.test.ts` and `usage.test.ts` pass.
- **Fake server:** every API call (new RPCs, CAS `updated_at=eq.` filters, storage uploads) has
  a handler in `apps/user/e2e/fake-supabase.ts`. That file is also the demo. The fake sets
  `updated_at = now()` on every insert and update.
- **App deletes:** every delete the app makes is in `supabase/tests/99_app_deletes.test.sql`
  (new: `delete_debt_payment`, CAS deletes of shared rows).
- **Migrations:**
  - `supabase/migrations/20261224000100_offline_sync_personal.sql` and
    `20261224000200_offline_sync_shared.sql`;
  - then `pnpm db:types` (and commit `database.types.ts`);
  - new functions revoke from `public, anon` and grant to `authenticated`.
- `REQUEST_TIMEOUT_MS` stays `20_000`. Saves never await the network, except the spec's
  online-only list.
- Lint 0 warnings (`pnpm lint`); `pnpm format`. No model names in code, comments or commits.
- Commit trailer, in this order:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
  `Claude-Session: https://claude.ai/code/session_01AjyTrKYTDHVvSJhks4as95`
- No push. Delivery is a zip (HANDOFF §15). `db push` of both migrations runs before the site
  push.
- **Commands:**
  - app unit: `pnpm --filter user exec vitest run <file>`;
  - api: `pnpm --filter @dft/api exec vitest run <file>`;
  - db: `pnpm db:test`;
  - one e2e: `pnpm --filter user exec playwright test --trace off e2e/<file>`.

## Review Focus

1. **A send that landed but whose answer was lost (a 20 s timeout).** The retry must not make a
   duplicate or a false "Couldn't sync". (Task 2 and 3 SQL repeat tests; Task 4
   `whyMissed → echo`; Task 1 runner retry test.)
2. **Two offline edits of the same shared row, or an edit of a row created offline.** The
   second must not clash with the first. (Task 1 rebase tests; Task 10 e2e.)
3. **Another person signs in on the same phone with ops waiting.** Nothing is sent under their
   account, and the ops resume for the first user. (Task 1 `isCurrent` test; Task 5 e2e.)
4. **The app is closed while an op is `sending`, or two tabs are open.** Each op lands exactly
   once. (Task 1 crash and lock tests; Task 5 two-page e2e.)
5. **A group or debt created offline that fails, with expenses or payments queued after it.**
   The dependents show as blocked, and Discard removes them together. (Task 1 cascade test;
   Task 9 e2e.)

---

### Task 1: Queue core (store, queue, runner)

**Files:**
- Create:
  - `apps/user/src/sync/ids.ts`
  - `apps/user/src/sync/store.ts`
  - `apps/user/src/sync/queue.ts`
  - `apps/user/src/sync/runner.ts`
- Test:
  - `apps/user/src/sync/queue.test.ts`
  - `apps/user/src/sync/runner.test.ts`

**Interfaces (Produces):**
- `newId(): string`. Moved from `newSpendId`, with the same fallback.
- **Op types:**
  - `type OpStatus = 'pending' | 'sending' | 'conflict' | 'refused' | 'blocked'`
  - `type Reason = 'changed' | 'deleted' | 'closed' | 'locked' | 'removed' | 'refused'`
  - `type Base = string | { after: string } | null`
  - `interface OpLabel { area: 'spend'|'tab'|'event'|'debt'|'savings'|'split'|'biz'|'settings'; title: string; amount?: number }`
  - `interface Op { id: string; uid: string; seq: number; kind: string; payload: unknown; base: Base; rows: string[]; creates: string[]; needs: string[]; label: OpLabel; createdAt: string; status: OpStatus; reason?: Reason; errorKey?: string; tries: number; nextAt?: number; hasBlob?: boolean }`
- **Store:**
  - `interface OpStore { all(uid): Promise<Op[]>; put(op): Promise<void>; del(id, uid): Promise<void>; putBlob(opId, b: Blob): Promise<void>; getBlob(opId): Promise<Blob | undefined>; delBlob(opId): Promise<void> }`
  - `idbStore(): OpStore` uses `idb-keyval` `createStore('dft-sync','kv')`, with keys
    `op.<uid>.<seq padded 12>` and `blob.<opId>`.
  - `memoryStore(): OpStore`.
- **Queue:** `createQueue(store: OpStore)` returns:
  - `enqueue(uid, o: { kind; payload; base?; rows; creates?; needs?; label; blob? }): Promise<Op>`
  - `list(uid): Op[]` (a sync snapshot)
  - `load(uid): Promise<void>`
  - `update(id, patch)`
  - `remove(id)`
  - `cancel(id): boolean` (only when `status !== 'sending'`)
  - `discard(id): string[]` (the ids removed, cascading through `needs`)
  - `rebase(rowId, landed: { opId: string; updatedAt: string })`
  - `subscribe(f)`
- **Runner:** `createRunner(deps)` returns `{ kick(): Promise<{ sent: number }>; stop(): void }`.
  - `deps`: `{ queue; uid: () => string | undefined; isCurrent: (uid) => boolean; send: (op, blob?) => Promise<SendResult>; classify: (e, op: Op) => 'retry' | 'session' | Reason; refreshSession: () => Promise<'ok' | 'network' | 'ended'>; onLanded: (op, r: SendResult) => Promise<void>; lock: <T>(name, f: () => Promise<T>) => Promise<T | undefined>; now; sleep }`
  - `type SendResult = { versions?: Record<string, string> }`

- [ ] **Step 1: Write the failing tests** in `queue.test.ts`:
  - `enqueue survives a reload`:
    - `enqueue` on `memoryStore` X;
    - a new `createQueue(X)` then `load('a')`;
    - `list('a')` has the op, with `status:'pending'`.
  - `keeps each user's queue apart`: ops for `a` and `b`; `list('a')` length 1.
  - `two queues on one store don't lose ops` (two tabs):
    - 20 interleaved `enqueue`s from `createQueue(X)` and `createQueue(X)`;
    - after `load`, 20 ops with unique `seq`.
  - `a sending op found at load is pending again`.
  - `cancel refuses a sending op`: `cancel` returns false and the op stays.
  - `discard cascades`:
    - op A `creates:['g1']`, B `needs:['g1']`, C unrelated;
    - `discard(A)` returns `[A,B]` and C stays.
  - `rebase fills {after}`:
    - op B `base:{after:A.id}`, `rows:['x']`;
    - `rebase('x',{opId:A.id,updatedAt:'T1'})` → B.base `'T1'`.
    - Op C with `base:'T0'` on row x, queued after A (whose base was `'T0'`) → also `'T1'`.
  - `migrates the old outbox` (see Task 5's `migrateOutbox`; the test lives there).
- [ ] **Step 2: Write the failing tests** in `runner.test.ts`. Use fake `send`, `sleep` and `now`.
  - `sends in order, one at a time`: 3 ops; the send log is `[1,2,3]`; max concurrent 1.
  - `stops the pass on a network error and backs off 2,4,8…60 s`:
    - `classify` → `'retry'`;
    - `nextAt` grows `2000, 4000, 8000` and caps at `60000`;
    - later ops are not sent.
  - `never sends another user's op`:
    - `isCurrent` returns false after op 1;
    - op 2 is not sent and stays `pending`.
  - `session: refresh once then retry`: the first send throws `session`, `refreshSession` → `'ok'`,
    and the second try lands. With `'ended'`, the loop stops and the op stays `pending`.
  - `conflict marks the op and moves on`:
    - `classify` → `'changed'` → `status:'conflict'`, `reason:'changed'`;
    - the next op is still sent.
  - `blocked when a needed create is stuck`:
    - A conflicts; B `needs` A's id → `status:'blocked'`, not sent;
    - after `discard(A)`, B is gone.
  - `only one runner sends when the lock is held`:
    - two runners share a store and a fake lock;
    - each op is sent once.
  - `landed op is removed only after onLanded resolves`, and `rebase` is called with
    `versions`.
- [ ] **Step 3: Run** `pnpm --filter user exec vitest run src/sync`. Expected: FAIL (modules
  missing).
- [ ] **Step 4: Implement** the four files with the signatures above.
  - `seq` = `Date.now() * 1000 + counter`, so it is unique across tabs.
  - `list` is a cached snapshot, refreshed on `load` and on `BroadcastChannel('dft-sync')`
    messages.
  - Every `put` and `del` posts `{uid}` on that channel.
- [ ] **Step 5: Run the tests again.** Expected: PASS.
- [ ] **Step 6: Commit**: `Sync: durable op queue and runner`.

### Task 2: Personal RPCs (debt payments, undo delete)

**Files:**
- Create:
  - `supabase/migrations/20261224000100_offline_sync_personal.sql`
  - `supabase/tests/99e_offline_sync_personal.test.sql`
- Modify:
  - `supabase/tests/99_app_deletes.test.sql`
  - `packages/api/src/database.types.ts` (regenerated)

**Interfaces (Produces, SQL):**
- `record_debt_payment(p_id uuid, p_debt uuid, p_amount numeric, p_paid_on date) returns jsonb`
  → `{id, debt_updated_at, balance, closed}`.
- `delete_debt_payment(p_id uuid) returns void`.
- `undo_delete(p_table text, p_row jsonb, p_children jsonb) returns void`, with `p_table` in
  `debts | investments | goals`.

- [ ] **Step 1: Write the failing SQL tests** (style of `99c_events.test.sql`, `tests.throws_code`):
  - **Payment math** on loan, gold, chitty, card and lent, for each of these:
    - loan 100000 @12%, pay 5000 → interest 1000, principal 4000, balance 96000;
    - gold monthly interest 800, pay 3000 → balance −2200;
    - chitty 20 months, instalment 5000, 3 paid, pay 5000 → months 4, balance 80000;
    - card 20000, pay 20000 → balance 0, `closed` true, `closed_at` set.
  - **Delta, not absolute:** two `record_debt_payment` calls on the same debt (as two phones
    would) → balance reduced by both.
  - **Repeat id:** the same `p_id` twice → 1 payment row; the balance is reduced once.
  - **`delete_debt_payment`:**
    - restores the balance (and the chitty months), and reopens a debt the payment closed;
    - calling it again → no error.
  - Another user's debt → 42501 for both functions.
  - **`undo_delete('debts', row, payments)`:**
    - brings back the same ids;
    - a second call → no error, still 1 row;
    - `undo_delete('expenses', …)` → 22023;
    - `dft.restoring` is not `'on'` afterwards.
  - `anon` can't execute any of them (42501).
  - `99_app_deletes`: `delete_debt_payment` on a payment of a debt with 2 payments.
- [ ] **Step 2: Run** `pnpm db:test`. Expected: FAIL (functions missing).
- [ ] **Step 3: Write the migration.**
  - `security invoker`, `set search_path = public`.
  - `record_debt_payment`:
    - `select … for update` on the debt;
    - `insert into debt_payments … on conflict (id) do nothing`; when not inserted, return
      the current state without touching the balance;
    - the math copies `packages/core/src/debts.ts` `applyPayment` (rate/1200 for loan; 0 for
      chitty, paylater and lent);
    - interest is rounded to a whole rupee; ≤ 0.5 → 0 and closed.
  - `delete_debt_payment` uses the row's `principal_part` (null → `amount`).
  - `undo_delete` wraps `restore_rows` as `undo_delete_spend` does.
- [ ] **Step 4: Run `pnpm db:test`.** Expected: PASS. Then `pnpm db:types`. Expected: the three
  functions are in `database.types.ts`.
- [ ] **Step 5: Commit**: `Sync: atomic debt payments and undo delete in the database`.

### Task 3: Shared RPCs (Split, Business) with base versions

**Files:**
- Create:
  - `supabase/migrations/20261224000200_offline_sync_shared.sql`
  - `supabase/tests/99f_offline_sync_shared.test.sql`
- Modify:
  - `supabase/tests/99_app_deletes.test.sql`
  - `packages/api/src/database.types.ts`

**Interfaces (Produces, SQL; all return `jsonb {id, updated_at}` unless noted):**
- `split_save_group(p_id uuid, p_name text, p_owner_member uuid, p_members jsonb, p_base timestamptz)`.
  `p_members` is `[{id, display_name, invite_email, invite_phone}]`, the full list without
  the owner.
- `split_save_expense(p_id uuid, p_group uuid, p_expense jsonb, p_shares jsonb, p_base timestamptz)`.
- `bpt_save_project(p_id uuid, p_project jsonb, p_owner_partner uuid, p_partners jsonb, p_base timestamptz)`.
- `bpt_copy_project(p_from uuid, p_id uuid, p_name text, p_owner_partner uuid)`.
- **Recreated with trailing defaults:**
  - `bpt_save_expense(…, p_new boolean default false, p_base timestamptz default null)`;
  - `bpt_save_order(…, p_new boolean default false, p_base timestamptz default null)`;
  - `bpt_save_invoice(…, p_id uuid default null)`.
- `add_group_owner` / `add_bpt_owner` read `current_setting('dft.owner_member_id', true)`.
- A clash raises `errcode 'PT409'`, with message `changed` and hint `changed`.

- [ ] **Step 1: Write the failing SQL tests:**
  - **Create with client ids:**
    - `split_save_group` with ids G and M_owner → the owner row has id M_owner;
    - members inserted with their ids;
    - a repeat call with `p_base` null → no new rows.
  - **Base check:**
    - update with the old `updated_at` after Ben renamed the group → SQLSTATE `PT409`;
    - with `p_base` null → the update applies (Keep mine).
  - **Removing a used member:** a member with a share → hint `member_used`, and nothing changed
    (atomic).
  - `split_save_expense`:
    - replaces the shares fully;
    - a repeat with the same id and `p_base` null is idempotent;
    - a locked group → hint `group_locked`.
  - `bpt_save_project`:
    - the owner partner has id P_owner;
    - partners replaced; a used partner removed → hint `partner_used`;
    - a closed project → hint `project_closed`.
  - `bpt_copy_project`: the new id, with the source's partners, products and business details,
    and no money rows.
  - `bpt_save_expense` with `p_new` true and an existing id → no-op, returns the id. A payment
    with the same `id` twice → 1 payment.
  - `bpt_save_order` with `p_base` stale → `PT409`.
  - `bpt_save_invoice` with `p_id` twice → 1 invoice, with the same number.
  - **A non-member** calling each → 42501 (RLS).
  - The plain path `add_group_owner` (no setting) still makes an owner row.
  - `99_app_deletes`: delete a split settlement and a bpt product with
    `… where id = … and updated_at = …`.
- [ ] **Step 2: Run** `pnpm db:test`. Expected: FAIL.
- [ ] **Step 3: Write the migration.**
  - `security invoker`; lock the parent row `for update` first.
  - **Base check:** `if p_base is not null and v.updated_at is distinct from p_base then raise … using errcode='PT409'`.
  - Set `dft.owner_member_id` with `set_config(…, true)` and clear it before returning.
  - Drop the old `bpt_save_*` signatures and grant the new ones.
- [ ] **Step 4: Run `pnpm db:test`**, then `pnpm db:types`. Expected: PASS, and the types are updated.
- [ ] **Step 5: Commit**: `Sync: atomic Split and Business saves with base versions`.

### Task 4: API op senders and fake server

**Files:**
- Create:
  - `packages/api/src/sync.ts`
  - `packages/api/test/sync.test.ts`
- Modify:
  - `packages/api/src/{debts,savings,split,business,spending,tabs,events,account,auth,notifications,reminders}.ts`;
  - `packages/api/src/index.ts`;
  - `apps/user/e2e/fake-supabase.ts`.

**Interfaces (Produces):**
- `isDuplicateId(e): boolean`: `code === '23505'` and the message or details match `/_pkey/`.
- `type SyncReason` (the same union as Task 1's `Reason`; Task 5 makes the app's `Reason` an
  alias of it). `class SyncConflict extends Error { reason: SyncReason }`.
- `classifySyncError(e, shared: boolean): 'retry' | 'session' | SyncReason`:
  - network or 5xx → `retry`;
  - `session` → `session`;
  - `PT409` → `changed`;
  - hint `project_closed` → `closed`;
  - `group_locked` or `project_locked` → `locked`;
  - 42501 → `shared ? 'removed' : 'refused'`;
  - anything else → `refused`.
- **CAS helpers:**
  - `casUpdate(client, table, id, base: string | null, patch, parent?: {table, id}): Promise<string>`
    returns the new `updated_at`;
  - `casDelete(client, table, id, base, parent?)`;
  - both throw `SyncConflict`.
- `whyMissed(client, table, id, sent: object, parent?): Promise<'echo' | 'changed' | 'deleted' | 'removed'>`.
- **Op kinds:**
  - `type OpKind` is the union of the kinds listed in the steps below;
  - `interface OpPayloads` maps each kind to its payload, and each payload carries every id
    it writes;
  - `SHARED_KINDS: ReadonlySet<OpKind>`.
- `sendOp(client, op: {kind, payload, base}, blob?: Blob): Promise<{ versions?: Record<string,string> }>`.
- **Changed signatures:**
  - `recordPayment(client, id, debtId, amount, date)` calls `record_debt_payment`;
  - `deletePayment(client, id)` replaces `undoPayment`;
  - `undoDelete(client, table, row, children)` replaces `restoreDebt`, `restoreInvestment` and
    `restoreGoal`;
  - `saveGroup(client, g: {id, name, ownerMember, members, base})` replaces `createGroup` and
    `updateGroup`;
  - `saveExpense(client, {id, groupId, memberIds, draft, base})`;
  - `saveProject(client, {id, draft, ownerPartner, base})`;
  - `copyProject(client, fromId, newId, name, ownerPartner)`.
  - Every insert function takes a required `id`.

- [ ] **Step 1: Write failing api tests** (mock client, style of `debts.test.ts`):
  - `isDuplicateId: pkey yes, phone unique no`.
  - `classifySyncError maps PT409, project_closed, group_locked, 42501 shared and own`.
  - `casUpdate sends eq updated_at and returns the new version`.
  - `casUpdate with 0 rows`:
    - an echo row → resolves;
    - a different row → throws `SyncConflict('changed')`;
    - no row with the parent visible → `deleted`;
    - the parent hidden → `removed`.
  - `insertDebt sends the client id and treats a pkey 23505 as success`.
  - `sendOp('debtPayment.record')` calls rpc `record_debt_payment` with `p_id`.
  - `sendOp('split.expense.save')` calls `split_save_expense` with `p_base`.
  - `sendOp('biz.receipt.upload')` uploads to the payload path with `upsert:false`, and an
    "already exists" error resolves.
  - `sendOp('profile.update')` throws when the email changed (online-only).
- [ ] **Step 2: Run** `pnpm --filter @dft/api exec vitest run test/sync.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `sync.ts`** and update the api functions with the signatures above.
  - **Kinds:**
    - `spend.add|update|delete|undoDelete`
    - `tab.save|setClosed|delete`, `tabPayment.add|delete`
    - `event.save|setClosed|delete`
    - `debt.add|update|setClosed|delete|undoDelete`, `debtPayment.record|delete`
    - `plan.save`, `cardBill.save`
    - `investment.add|update|delete|undoDelete|setStopped`, `investmentPayment.mark|unmark`
    - `goal.add|update|delete|undoDelete`, `savingsSettings.save`
    - `split.group.save|delete`, `split.expense.save|delete`, `split.settlement.save|delete`
    - `biz.project.save|status|delete|copy`, `biz.business.save`, `biz.product.save|delete`
    - `biz.expense.save|delete`, `biz.billPayment.add|update|delete`
    - `biz.order.save|status|delete`, `biz.payment.save|delete`, `biz.payout.save|delete`
    - `biz.invoice.save|delete`, `biz.income.save|remove`, `biz.receipt.upload|remove`
    - `prefs.save`, `habits.save`, `reminders.save`, `profile.update`
    - `avatar.upload|remove`, `install.seen`, `notifications.markRead|delete`
- [ ] **Step 4: Fake server.**
  - Add handlers for the new RPCs, mirroring the SQL rules: ids, `PT409` with status 409,
    hints, idempotent repeats.
  - Add `updated_at=eq.` filtering on update and delete, and `Prefer: return=representation`
    for `select` after update.
  - Storage upload answers 409 `Duplicate` when the path exists.
  - `delayMs` (default 0) is awaited before every REST, RPC and storage answer.
  - Add the method `touch(table, id, patch)` (merges `patch`, bumps `updated_at`) so a test can
    play another person.
  - The existing e2e must stay green: run `pnpm --filter user e2e`.
- [ ] **Step 5: Run** `pnpm --filter @dft/api test`. Expected: PASS.
- [ ] **Step 6: Commit**: `Sync: op senders, conflict checks and fake server`.

### Task 5: Sync provider, overlay, Shell wiring and spends

**Files:**
- Create:
  - `apps/user/src/sync/SyncProvider.tsx`
  - `apps/user/src/sync/overlay.ts`
  - `apps/user/src/sync/overlays/spends.ts`
  - `apps/user/src/sync/SyncTag.tsx`
  - `apps/user/src/sync/migrateOutbox.ts`
  - `apps/user/e2e/offline-sync.spec.ts`
- Modify:
  - `apps/user/src/app/Shell.tsx` (flush effect, `useOutbox` and banner → `useSync`)
  - `apps/user/src/App.tsx` (provider)
  - `apps/user/src/spend/data.ts`
  - `apps/user/src/spend/SpendPage.tsx`
  - `apps/user/e2e/states-offline.spec.ts` (first two tests)
- Delete:
  - `apps/user/src/lib/outbox.ts` and `outbox.test.ts`, after the migration test moves its
    cases.

**Interfaces:**
- Consumes: Task 1 `createQueue`, `createRunner`, `Op`, `newId`; Task 4 `sendOp`,
  `classifySyncError`, `SHARED_KINDS`.
- **Produces:**
  - `type Family = 'spends'|'tabs'|'events'|'debts'|'plan'|'investments'|'goals'|'savings-settings'|'split'|'business'|'incomes'|'notifications'|'reminders'|'habits'|'profile'`
  - `FAMILIES: Record<OpKind, Family[]>`
  - `registerOverlay<T>(f: Family, r: (data: T, op: Op) => T)`
  - `useOverlaid<T>(f: Family, data: T | undefined): T | undefined`
  - `useSync(): { enqueue<K extends OpKind>(kind: K, payload: OpPayloads[K], o: { rows: string[]; label: OpLabel; base?: Base; creates?: string[]; needs?: string[]; blob?: Blob }): Promise<Op>; cancel(id): boolean; discard(id): string[]; keepMine(id): void; retry(id): void; waiting: number; problems: Op[]; stateOf(rowId): 'waiting' | 'problem' | null }`
  - `<SyncTag id: string />`
  - `migrateOutbox(storage: Storage, queue, uid): Promise<number>`

- [ ] **Step 1: Write failing unit tests:**
  - `overlays/spends.test.ts`:
    - `spend.add appears once`;
    - `apply twice equals apply once`;
    - `server row with same id is not doubled`;
    - `spend.delete hides it`;
    - `spend.update replaces fields`.
  - `migrateOutbox.test.ts`:
    - two queued spends → two `spend.add` ops, in order;
    - a `failed` one → `status:'refused'` with `errorKey`;
    - the localStorage key is removed;
    - a second run is a no-op.
- [ ] **Step 2: Write the failing e2e** `offline-sync.spec.ts`:
  - `a spend saves instantly offline with Waiting to sync, then lands once`:
    - `setOffline(true)`, add ₹120 tea;
    - the row shows within 500 ms with text "Waiting to sync";
    - the banner shows "1 change waiting to sync.";
    - `setOffline(false)` → the tag is gone and the fake has exactly 1 row.
  - `slow network: the sheet closes at once and the tag clears later`:
    - `fake.delayMs = 3000`, add a spend;
    - the sheet is closed in < 500 ms, the tag is visible, and the tag is gone within 6 s.
  - `edit and delete offline sync in order`: add, edit the amount to 150, delete, all offline,
    then online → the fake has 0 rows and no error toast.
  - `old outbox spends are migrated`:
    - seed `localStorage['dft.outbox.<uid>']` with one spend before load;
    - it shows with the tag, and lands.
  - `another user never sends my queue`:
    - queue offline as Asha, sign out, sign in as Ben online → the fake has no Asha spend;
    - sign back in as Asha → it lands.
  - `two tabs send once`: two pages of one context with one queued spend, go online → 1 row.
- [ ] **Step 3: Run** the unit tests and
  `pnpm --filter user exec playwright test --trace off e2e/offline-sync.spec.ts`. Expected: FAIL.
- [ ] **Step 4: Implement.**
  - `SyncProvider`:
    - holds `idbStore()` (memory fallback + `sync_memory_only` banner);
    - runs `migrateOutbox` on uid change;
    - starts the runner with `isCurrent = uidNow.current === uid`;
    - `refreshSession` wraps `supabase.auth.refreshSession` with `refreshEnded`;
    - `lock` uses `navigator.locks.request(name, {ifAvailable:true})`;
    - kicks on enqueue, `online`, visible, every 30 s while waiting, and sign-in;
    - `onLanded` invalidates `FAMILIES[kind]` and awaits them (10 s cap);
    - toasts `sync_done_n` and `sync_failed_t`.
  - `useSpendActions`: `add`, `update` and `remove` enqueue and return at once. Undo calls
    `cancel` or else enqueues `spend.undoDelete`.
  - `useSafeToSpend` and `useSpends` return `useOverlaid('spends', …)`.
  - The SpendPage row uses `<SyncTag id={x.id}/>`.
  - Add the copy keys `sync_tag`, `sync_off_banner`, `sync_waiting_1`, `sync_waiting_n`,
    `sync_done_n`, `sync_failed_t`, `sync_problem_tag`, `sync_memory_only`.
- [ ] **Step 5: Run** the unit tests, `offline-sync.spec.ts`, `states-offline.spec.ts`,
  `spend-edit.spec.ts`, `events.spec.ts` and `pwa.spec.ts`. Expected: PASS.
- [ ] **Step 6: Commit**: `Sync: provider, overlays and instant spends`.

### Task 6: Tabs and events

**Files:**
- Create: `apps/user/src/sync/overlays/{tabs,events}.ts` and their tests.
- Modify:
  - `apps/user/src/spend/{tabsData,eventsData,TabPage,EventPage}.ts(x)`;
  - the tab and event sheets (rows get `SyncTag`).
- Test: `apps/user/e2e/offline-sync.spec.ts`.

**Interfaces:** Consumes Task 5 `useSync`, `useOverlaid`, `registerOverlay`.

- [ ] **Step 1: Failing tests:**
  - **Reducers:** `tab.save new then tabPayment.add shows paid`; `event.setClosed closes`;
    idempotency for each kind.
  - **e2e** `a shop tab opened offline with its first purchase, then a payment, syncs in order`:
    - the tab page shows Bought and Paid at once;
    - online → the fake has the tab, 1 spend with that `tab_id`, and 1 payment.
  - **e2e** `an event created offline can take a spend offline`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The tab with its first purchase is two ops: `tab.save` `creates:[tabId]`, then `spend.add`
    `needs:[tabId]`.
  - Tab and event limits are checked locally from the cached lists before enqueue.
- [ ] **Step 4: Run** the unit tests plus `offline-sync`, `tabs` and `events`. Expected: PASS.
- [ ] **Step 5: Commit**: `Sync: shop tabs and events offline`.

### Task 7: Debts, payments, plan and card bills

**Files:**
- Create: `apps/user/src/sync/overlays/{debts,plan}.ts` and their tests.
- Modify:
  - `apps/user/src/debts/{data.ts,DebtSheets.tsx,CardBillSheet.tsx}`;
  - `apps/user/src/split/SplitPage.tsx` (`trackInDebts` enqueues `debt.add`).
- Test: `apps/user/e2e/offline-sync.spec.ts`.

- [ ] **Step 1: Failing tests:**
  - **Reducer:** `debtPayment.record uses paidPreview and is not applied twice when the server
    rows already hold the payment id`.
  - **Reducer:** `debt.undoDelete restores the payments`.
  - **e2e** `a debt and its payment created offline`:
    - both show at once;
    - online → the fake balance = original − principal, and 1 payment.
  - **e2e** `payment Undo while offline cancels it`: no payment is sent.
  - **e2e** `two payments from two pages both count` (delta, not absolute).
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** The payment id comes from `newId()` (not `pending-…`).
  `pay()` enqueues `debtPayment.record` with `needs:[debtId]` when the debt is still queued.
- [ ] **Step 4: Run** the unit tests plus `offline-sync`, `debts` and `cards`. Expected: PASS.
- [ ] **Step 5: Commit**: `Sync: debts and payments offline`.

### Task 8: Savings

**Files:**
- Create: `apps/user/src/sync/overlays/{investments,goals,savingsSettings}.ts` and their tests.
- Modify: `apps/user/src/savings/data.ts`.
- Test: `apps/user/e2e/savings.spec.ts`.

- [ ] **Step 1: Failing tests:**
  - **Reducers:** mark / unmark idempotent; undoDelete restores payments.
  - **e2e** `mark an RD due paid offline, then Undo, then mark again`: online → 1 payment.
- [ ] **Step 2–4:** run (FAIL), implement, then run `savings.spec.ts` and the unit tests (PASS).
- [ ] **Step 5: Commit**: `Sync: savings offline`.

### Task 9: "Couldn't sync" page

**Files:**
- Create:
  - `apps/user/src/sync/SyncPage.tsx`
  - `apps/user/e2e/sync-problems.spec.ts`
- Modify:
  - `apps/user/src/Routes.tsx` (`/sync`)
  - `apps/user/src/more/MorePage.tsx` (DrawerItem "Sync", subtitle counts)
  - `apps/user/src/app/Shell.tsx` (`sync_problems_n` link)
  - i18n

**Interfaces:** Consumes `useSync().problems`, `keepMine`, `retry` and `discard`.

- [ ] **Step 1: Failing e2e:**
  - `a refused own change shows with Try again and Discard`:
    - fake refuses a spend on a tab closed meanwhile (hint `tab_closed`);
    - the banner links to `/sync`;
    - the row shows "Not saved: …";
    - Discard arms to "Tap again to discard" (`sync_discard_arm_1`), then the second tap
      removes it and the spend disappears from Spend.
  - `discarding a stuck debt also discards its queued payment`: the arm text is "Tap again to
    discard 2 changes".
  - `Keep mine is not offered for closed, locked or removed`.
  - `empty state says Everything is synced.`
- [ ] **Step 2: Run** `e2e/sync-problems.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Uses `Row`, `Button`, `EmptyState` and `Tag`.
  - `useSync` passes `classify = (e, op) => classifySyncError(e, SHARED_KINDS.has(op.kind))` (set in Task 5).
  - The two-tap Discard copies the existing two-tap pattern (no popup).
  - The reason line uses `sync_why_*`, and `sync_blocked` for blocked ops.
  - Keys: `sync_h`, `sync_more`, `sync_keep`, `sync_discard`, `sync_discard_arm`, `sync_discard_arm_1`,
    `sync_why_*`, `sync_blocked`, `sync_empty`, `sync_problems_n`.
- [ ] **Step 4: Run** it plus `more`, `a11y` and `fit-sweep` (Malayalam at 320 px). Expected: PASS.
- [ ] **Step 5: Commit**: `Sync: Couldn't sync list`.

### Task 10: Split offline and clashes

**Files:**
- Create: `apps/user/src/sync/overlays/split.ts` and its test.
- Modify: `apps/user/src/split/{SplitSheets,SplitPage,data}.ts(x)`.
- Test: `apps/user/e2e/offline-shared.spec.ts` (new).

**Interfaces:** Consumes Task 4 `saveGroup`, `saveExpense`, `casUpdate`, `casDelete`, and
`base` = the record's `updated_at`.

- [ ] **Step 1: Failing tests:**
  - **Reducer:** `group created offline shows with me as owner (ownerMember id)`; expense
    shares are applied once.
  - **e2e** `group and expense created offline land, with the expense paid by me`.
  - **e2e** `someone else edits the expense meanwhile`:
    - `fake.touch('split_expenses', id, {title:'X'})` while offline, then online;
    - the "Couldn't sync" row shows "Someone else changed this after you last saw it.";
    - Keep mine → the fake has my title.
  - **e2e** `two offline edits of my expense do not clash with each other` (rebase).
  - **e2e** `group locked meanwhile → Discard only`.
  - **e2e** `removed from the group meanwhile → "You're no longer in this group or project."`
- [ ] **Step 2: Run** `e2e/offline-shared.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Realtime refreshes stay; the overlay keeps pending edits on top.
- [ ] **Step 4: Run** it plus `split.spec.ts`. Expected: PASS.
- [ ] **Step 5: Commit**: `Sync: Split offline with clash handling`.

### Task 11: Business offline, receipts and invoices

**Files:**
- Create: `apps/user/src/sync/overlays/business.ts` and its test.
- Modify:
  - `apps/user/src/business/{sheets,BusinessPage,InvoiceBuilder,data,hooks}.ts(x)`;
  - `apps/user/src/sync/SyncProvider.tsx` (`useLocalBlobUrl(path)`).
- Test: `apps/user/e2e/offline-shared.spec.ts`.

- [ ] **Step 1: Failing tests:**
  - **Reducer:** a bill with its first payment shows "Part paid"; `biz.order.save` lines
    are replaced.
  - **e2e** `bill with a photo receipt offline`:
    - the receipt opens from the phone at once;
    - online → the fake storage has the path and the bill's `receipt_path` matches.
  - **e2e** `project closed by the owner meanwhile → Couldn't sync, Discard only`.
  - **e2e** `invoice saved offline shows "Number given when synced" with Share disabled`;
    online → the number `INV-…` shows.
  - **e2e** `copy project offline then add an expense to the copy`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The receipt upload op is queued before the bill op (`needs:[path]`).
  - Project delete stays type-the-name. Its op removes receipts after the row delete.
  - Add the key `inv_no_pending`.
- [ ] **Step 4: Run** it plus all `business*.spec.ts`. Expected: PASS.
- [ ] **Step 5: Commit**: `Sync: Business offline, receipts and invoices`.

### Task 12: Settings, profile, notifications

**Files:**
- Create: `apps/user/src/sync/overlays/settings.ts` (habits, reminders, prefs, profile,
  notifications) and its test.
- Modify:
  - `apps/user/src/more/{ProfilePage,RemindersPage,DrawerSheets}.tsx`
  - `apps/user/src/notifications/data.ts`
  - `apps/user/src/habits/Banners.tsx`
  - `apps/user/src/spend/data.ts` (`useHabits`)
  - `apps/user/src/auth/AuthProvider.tsx` (profile overlay)
- Test: `apps/user/e2e/offline-sync.spec.ts`.

- [ ] **Step 1: Failing e2e:**
  - `profile name changed offline shows at once and lands`;
  - `avatar picked offline shows from the phone and uploads later`;
  - `mark all notifications read offline`;
  - `email field change offline shows "This needs the internet."` (the email stays
    online-only).
- [ ] **Step 2–4:** run (FAIL), implement, run with `more`, `reminders` and `notifications`
  (PASS).
- [ ] **Step 5: Commit**: `Sync: settings and profile offline`.

### Task 13: Online-only guards and removing the submit block

**Files:**
- Modify:
  - `apps/user/src/app/Shell.tsx` (delete the `submit` blocker; the + always opens `addMenu`)
  - `apps/user/src/more/{PasswordPage,DataPage,RemindersPage,ProfilePage}.tsx`
  - the receipt viewer in `business/`
  - the sign-out confirm (`sync_signout_warn`)
  - i18n (add `sync_needs_net`, `sync_no_space`, `sync_signout_warn`; remove `off_banner`,
    `off_blocked`, `ob_*`)
- Test: `apps/user/e2e/states-offline.spec.ts`.

- [ ] **Step 1: Failing e2e:**
  - Replace `other changes offline: the form stays open…` with
    `offline: a debt edit saves instantly; password, restore, erase, delete account, push
    on, and an unviewed receipt are disabled with "This needs the internet."`.
  - `sign out with 2 waiting shows the warning and keeps them`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** `grep -r "off_blocked\|data-offline-ok\|ob_" apps/user/src` must
  return nothing.
- [ ] **Step 4: Run** `states-offline`, `your-data`, `reminders` and `pwa`. Expected: PASS.
- [ ] **Step 5: Commit**: `Sync: only the approved actions need the internet`.

### Task 14: Docs, full checks, package

**Files:**
- Modify:
  - `docs/HANDOFF.md`: status; a §10 entry "24 Dec: Offline sync"; both migrations in the
    list; known issues;
  - `docs/SRS.md`, `docs/REQUIREMENTS.md` and `docs/UI_UX_SPEC.md`: §14.3 offline rules,
    the Sync page;
  - `docs/SCREEN_STATES.md`: waiting and problem states;
  - the help copy for offline (en, ml).

- [ ] **Step 1: Update the docs** listed above.
- [ ] **Step 2: Run every check.** Each must pass:
  - `pnpm db:test`
  - `pnpm db:types && git diff --exit-code packages/api/src/database.types.ts`
  - `pnpm test`
  - `pnpm --filter user e2e`
  - `pnpm --filter admin e2e`
  - `pnpm --filter user e2e:pages`
  - `pnpm --filter user e2e:crawl`
  - `pnpm demo:build`
  - `pnpm lint`
  - `pnpm format && git diff --exit-code`
  - `pnpm audit`
- [ ] **Step 3: Commit**: `Offline sync: docs`. Hand back for the whole-branch review and the
  zip. STEPS.txt says `db push` for `20261224000100` and `20261224000200` before the GitHub
  push.
