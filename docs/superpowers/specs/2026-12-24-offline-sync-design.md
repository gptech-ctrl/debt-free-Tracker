# Offline-first sync: design

Date: 24 Dec 2026. Branch: `claude/glass-undo` (work item 3 of 4, after the floating +).
Owner decisions: "3. Offline sync" in the 23 Dec decision list (all recommended options).

## Intent

Every save shows at once and syncs in the background, on a fast, slow or missing connection.
A small "Waiting to sync" tag sits on the row until it lands. Split and Business queue too.
Your own data: the latest change to reach the server wins. Shared items that someone else
changed, closed, locked, or that you were removed from, go to a **"Couldn't sync"** list with
**Keep mine** / **Discard**.

## Owner decisions (binding)

1. Instant save everywhere; sync in the background; slow networks never block a form.
2. Split and Business changes queue offline as well.
3. Own data: latest wins. Shared: clash → "Couldn't sync" list, Keep mine or Discard.
4. Online-only (with a "needs the internet" note): sign in and sign up; change password or
   email; backup restore, erase all data, delete account; turning on phone notifications;
   opening a receipt not already viewed. Invoice numbers are given when the invoice syncs.

## Non-goals

- Field-level merging of shared items (a clash is per item, as the owner described it).
- Offline reads of screens never opened (reads still come from the persisted query cache).
- Background Sync API in the service worker (the queue runs while the app is open).
- Changing what online-only actions do.

## Anti-goals (a failure even if it works)

- A change sent twice (a duplicate spend, payment, member or bill payment).
- One user's queued change sent under another account.
- A balance that drifts because two phones each wrote an absolute value.
- A false "Couldn't sync" caused by the user's own earlier change.
- A form that waits on the network before closing.

## Decisions

**D1. One durable op queue in IndexedDB, not TanStack persisted mutations.**
- Reasons: 35+ call sites call `@dft/api` directly, so persisted mutations mean a
  `useMutation` + `setMutationDefaults` per kind registered before resume; they replay in
  parallel with no dependency order; they have no "conflict" state for a list; the async
  persister JSON-serialises, so Blobs (receipts, avatar) can't be kept.
- Store: `idb-keyval` (already a dependency), its own database `dft-sync`, store `kv`.
- **One record per op** (`op.<uid>.<seq>`) and one per Blob (`blob.<opId>`). Two tabs
  enqueuing at once can't overwrite each other's ops.
- If IndexedDB is missing, a memory store is used and the banner says changes are kept only
  until the app closes.
- **Op shape:**
  `{ id, uid, seq, kind, payload, base, rows, creates, needs, label, createdAt, status, error?, tries, nextAt? }`.
  - `status`: `pending | sending | conflict | refused | blocked`; `rows`: ids it writes
    (drives the tag); `creates` / `needs`: ids it makes / depends on; `label`: area, title,
    amount.
- **Migration:** on first start, each user's localStorage `dft.outbox.<uid>` spends become
  `spend.add` ops, in order. A spend with `failed` becomes a `refused` op. Then the key is removed.
- **No coalescing.** Ops replay one by one, in order (create, edit, delete all go). Merging
  them races with a send in another tab and saves little.

**D2. The client makes the id for every insert.**
- `newId()` (today's `newSpendId`, moved to `sync/ids.ts`) is used for debts, payments,
  groups, members, expenses, shares, settlements, projects, partners, products, bills, bill
  payments, orders, order lines, payments, payouts, invoices, incomes, events, tabs, tab
  payments, goals and investments.
- Later queued ops refer to rows made offline: group → expense, debt → payment.
- **DB:** ids already default to `gen_random_uuid()` and there are no column-level insert
  grants, so client ids are accepted. No column change.
- **Idempotent insert:** a 23505 whose constraint is the table's `_pkey` means "an earlier
  send landed", so it counts as success (`isDuplicateId(e)`). Other 23505s (a phone number
  taken, an invoice number used) are real refusals.
- **Rows the database makes by trigger** need ids the client knows: the group owner's
  `split_members` row (`add_group_owner`) and the project owner's `bpt_partners` row
  (`add_bpt_owner`). Those triggers read `current_setting('dft.owner_member_id', true)`,
  falling back to `gen_random_uuid()`; the new RPCs set it from `p_owner_member`.

**D3. Multi-step and client-computed writes move to atomic RPCs.**
- All are `security invoker`, so RLS and every guard still apply.
- All are idempotent on a repeated id, take `p_base timestamptz` (null = no check) where the
  item is shared, and return `jsonb {id, updated_at}`.
- **Migration `20261224000100_offline_sync_personal.sql`:**
  - `record_debt_payment(p_id, p_debt, p_amount, p_paid_on)`:
    - a SQL port of core `applyPayment` (loan and gold interest, chitty months, the rest
      straight), applied to the **current** balance under `for update`;
    - writes the payment with its interest and principal parts;
    - closes the debt at ≤ 0.5.
  - `delete_debt_payment(p_id)`: reverses one payment by delta (balance += principal part
    or the amount; chitty months −= `max(1, round(amount / instalment))`), reopens a closed
    debt; gone already → no-op. Replaces `undoPayment`'s absolute `before` write.
  - `undo_delete(p_table text, p_row jsonb, p_children jsonb)`, for `debts`, `investments` and
    `goals` (`spend` keeps `undo_delete_spend` from the glass-undo work):
    reuses `restore_rows` under `dft.restoring`; children are `debt_payments` /
    `investment_payments`; `unique_violation` → no-op. Replaces `restoreDebt`,
    `restoreInvestment` and `restoreGoal`.
- **Migration `20261224000200_offline_sync_shared.sql`:**
  - `split_save_group(p_id, p_name, p_owner_member, p_members jsonb, p_base)`: group and
    members in one go; removing a member who has entries raises hint `member_used`.
  - `split_save_expense(p_id, p_group, p_expense jsonb, p_shares jsonb, p_base)`: the row plus
    a full replace of its shares; Undo after a delete = call it again with the old id.
  - `bpt_save_project(p_id, p_project jsonb, p_owner_partner, p_partners jsonb, p_base)`:
    covers `createProject` and `updateProject`; removing a partner who has entries raises
    hint `partner_used`.
  - `bpt_copy_project(p_from, p_id, p_name, p_owner_partner)`: a server-side copy of the
    partners, products and business details.
  - `bpt_save_expense`, `bpt_save_order` and `bpt_save_invoice` are dropped and recreated
    with extra trailing params:
    `p_new boolean default false` (`p_id` is a client id to insert; an existing id is a
    no-op) and `p_base timestamptz default null`. Payment and line objects may carry `id`
    (`on conflict (id) do nothing`). Invoices gain `p_id uuid default null`; the server still
    gives the number when it syncs.

**D4. Clash detection for shared items: `updated_at` as the base version.**
- `base` is the row's `updated_at` from the cached query data when the user opened the edit.
- **Single-row shared writes** (settlement, product, bill payment, order status, payment,
  payout, income, project status, business details, group or project delete) use
  `casUpdate` / `casDelete`: `.eq('id', id).eq('updated_at', base).select('id, updated_at')`.
- **Multi-row writes** use the RPC's `p_base`. A mismatch raises `errcode 'PT409'` (HTTP 409),
  hint `changed`.
- When a CAS write hits 0 rows, `whyMissed` reads the row (and its group or project) and
  answers:
  - `echo`: the row now holds exactly what we sent. Our earlier send landed and its answer
    was lost, so this is **success**.
  - `changed`: the row differs.
  - `deleted`: the row is gone, but the group or project is visible.
  - `removed`: the group or project is no longer visible.
- **Trigger refusals map to reasons:** hint `project_closed` → `closed`; `group_locked` or
  `project_locked` → `locked`; other 42501s on shared rows → `removed`.
- **Rebase:** when an op on row X lands, later pending ops on X take the new `updated_at`
  as their base, so a second offline edit never clashes with the first. An edit of a row
  still waiting to be created gets `base: {after: <opId>}`, filled in when that op lands.
- **Deletes of shared items** use the base too. Deleting something someone edited is a clash;
  deleting something already gone is success.
- **Own data** sends no base. An update that finds no row (deleted on another phone) is dropped
  as done.
- **Keep mine:** `changed` → sent again with `base = null`; `deleted` → an edit becomes a
  create with the same id (if the parent is still open); `closed`, `locked`, `removed` → not
  offered (Discard only), with the reason shown.
- **Discard** removes the op, and every queued op whose `needs` includes an id it `creates`.
  The button arms to "Tap again to discard N changes", never a popup. The caches are then
  refetched.

**D5. Optimistic display: overlay pending ops on query data at read time.**
- Each data hook passes its query data through `useOverlaid(family, data)`. It applies this
  user's non-discarded ops, in order, through a per-family reducer (`overlays/<area>.ts`).
- The cache itself is never mutated, so a refetch or a Realtime refresh can't wipe a pending
  change.
- Reducers must be **idempotent**: applying an op to data that already has its effect changes
  nothing (upsert by id; a debt payment is applied only if its id is absent). An echo between
  the send and the refetch then never double-counts.
- When an op lands: invalidate its families, wait for the refetch (at most 10 s), then remove
  the op. No flicker back.
- About 20 data hooks change. Screens only gain `<SyncTag id=…/>` on rows. Undo of a
  still-pending op cancels it (`sync.cancel`) when it is not `sending`; otherwise it queues the
  inverse op.
- Debt payment previews use the TS `applyPayment` (`paidPreview`). The server result replaces
  them on refetch.

**D6. Files.**
- Receipt and avatar Blobs go in `blob.<opId>`.
- Receipt paths are already chosen by the client (`<project>/<uuid>.<ext>`). The upload op is
  queued before the bill op that uses the path.
- A repeated upload answering "already exists" counts as success. The avatar upload is an
  upsert.
- A pending receipt opens from its local Blob; a synced, never-viewed one needs the internet.
- `QuotaExceededError` on enqueue keeps the form open with `sync_no_space`.

**D7. Sync loop (`sync/runner.ts`).**
- **Order:** strict FIFO per user. Skip `conflict` and `refused` ops. An op whose `needs` hit
  a stuck op is marked `blocked`, and is retried when that op lands or is discarded.
- **Triggers:** enqueue; the `online` event; `visibilitychange` to visible; every 30 s while
  ops wait; sign-in.
- **Backoff** on a network error or 5xx: 2, 4, 8 … 60 s, then stop the pass (keep the order).
- **Session:**
  - Before each op, `isCurrent()` checks that the signed-in uid equals `op.uid`. Every
    personal insert also sends `user_id`, so RLS refuses another account.
  - A 401 / `session` error → one `auth.refreshSession()`. A network failure keeps the op
    pending; a refused refresh stops the loop, the existing session-ended flow runs, and the
    ops wait for that same user.
- **Multi-tab:** only the tab holding `navigator.locks` `dft-sync-<uid>` (`ifAvailable`)
  sends; `BroadcastChannel('dft-sync')` tells other tabs to re-read the store. Without Web
  Locks every tab may send, which is safe because ops are idempotent.
- **Crash safety:** a `sending` op found at start is treated as `pending`, and re-sending it is
  idempotent.
- **Sign out with ops waiting:** the confirm shows `sync_signout_warn`. The ops stay for that
  user.

**D8. Slow network.**
- Saves never wait. Each sync request keeps `REQUEST_TIMEOUT_MS = 20_000`.
- A timeout is ambiguous, so the op retries. Ids, `echo` and `on conflict do nothing` make it
  safe.

**D9. Server refusals.**
- Forms check everything they can from cached data first (limits, closed state, amounts over
  what's left).
- A refusal that still comes back marks the op `refused` with its `errorKey` reason. A toast
  says "Couldn't sync: {title}". The row stays in the list with **Try again** / **Discard**.

**D10. Fire-and-forget calls are not queued.** `log_screen`, `log_login` and `bpt_mark_seen`
are dropped offline, as today.

## UI (existing components and tokens only)

- **Shell banner** (existing `styles.banner`): offline → `sync_off_banner` + `sync_waiting_1/_n`;
  online with problems → `sync_problems_n` as a link to `/sync`.
- **Row tag:** `<SyncTag id>` renders `Tag` `sync_tag` when waiting. For a conflict or
  refusal it shows a red `small` link `sync_problem_tag` → `/sync`. It replaces `ob_tag` and
  `ob_failed`.
- **`/sync` "Couldn't sync" page** (More › "Sync", a `DrawerItem` with a count subtitle):
  - one `Row` per stuck op: label title and amount, area, the reason line;
  - lime `Button` Keep mine (or Try again), plus a plain two-tap Discard text button;
  - empty state `sync_empty` (`EmptyState`).
- **Toasts:** `sync_done_n` once a pass sends ≥ 1 op; `sync_failed_t` on a new problem.
- **Online-only controls:** disabled with `sync_needs_net` under them while `!useOnline()`.
  The Shell submit blocker and `off_blocked` go away. The header + always opens `addMenu`.
- **Invoices waiting to sync:** "Number given when synced" (`inv_no_pending`). Share and PDF
  are disabled until it lands.

**Copy (en / ml):**

| key | en | ml |
|---|---|---|
| `sync_tag` | Waiting to sync | സിങ്ക് ചെയ്യാൻ കാത്തിരിക്കുന്നു |
| `sync_off_banner` | You're offline. Changes save on this phone and sync when you're back online. | നിങ്ങൾ ഓഫ്‌ലൈനാണ്. മാറ്റങ്ങൾ ഈ ഫോണിൽ സേവ് ആകും, ഓൺലൈനിൽ തിരിച്ചെത്തുമ്പോൾ സിങ്ക് ചെയ്യും. |
| `sync_waiting_1` / `_n` | 1 change waiting to sync. / {n} changes waiting to sync. | 1 മാറ്റം സിങ്ക് ചെയ്യാൻ കാത്തിരിക്കുന്നു. / {n} മാറ്റങ്ങൾ സിങ്ക് ചെയ്യാൻ കാത്തിരിക്കുന്നു. |
| `sync_done_n` | Synced {n} changes. | {n} മാറ്റങ്ങൾ സിങ്ക് ചെയ്തു. |
| `sync_problems_n` | {n} changes couldn't sync. Review | {n} മാറ്റങ്ങൾ സിങ്ക് ചെയ്യാനായില്ല. നോക്കുക |
| `sync_problem_tag` | Couldn't sync | സിങ്ക് ചെയ്യാനായില്ല |
| `sync_failed_t` | Couldn't sync: {t} | സിങ്ക് ചെയ്യാനായില്ല: {t} |
| `sync_h` / `sync_more` | Couldn't sync / Sync | സിങ്ക് ചെയ്യാനായില്ല / സിങ്ക് |
| `sync_keep` / `sync_discard` | Keep mine / Discard | എന്റേത് നിലനിർത്തുക / ഉപേക്ഷിക്കുക |
| `sync_discard_arm` | Tap again to discard {n} changes | {n} മാറ്റങ്ങൾ ഉപേക്ഷിക്കാൻ വീണ്ടും ടാപ്പ് ചെയ്യുക |
| `sync_discard_arm_1` | Tap again to discard | ഉപേക്ഷിക്കാൻ വീണ്ടും ടാപ്പ് ചെയ്യുക |
| `sync_why_changed` | Someone else changed this after you last saw it. | നിങ്ങൾ അവസാനം കണ്ടതിനു ശേഷം മറ്റൊരാൾ ഇത് മാറ്റി. |
| `sync_why_deleted` | Someone else deleted this. | മറ്റൊരാൾ ഇത് ഡിലീറ്റ് ചെയ്തു. |
| `sync_why_closed` | This was closed, so it can't change. | ഇത് ക്ലോസ് ചെയ്തതിനാൽ മാറ്റാനാവില്ല. |
| `sync_why_locked` | This is view-only now. | ഇത് ഇപ്പോൾ കാണാൻ മാത്രം. |
| `sync_why_removed` | You're no longer in this group or project. | നിങ്ങൾ ഇപ്പോൾ ഈ ഗ്രൂപ്പിലോ പ്രോജക്റ്റിലോ ഇല്ല. |
| `sync_why_refused` | Not saved: {r} | സേവ് ആയില്ല: {r} |
| `sync_blocked` | Waits for “{t}”, which couldn't sync. | സിങ്ക് ചെയ്യാനാവാത്ത “{t}” നായി കാത്തിരിക്കുന്നു. |
| `sync_empty` | Everything is synced. | എല്ലാം സിങ്ക് ആയി. |
| `sync_needs_net` | This needs the internet. | ഇതിന് ഇന്റർനെറ്റ് വേണം. |
| `sync_no_space` | Not enough space on this phone to save this. Free some space and try again. | ഇത് സേവ് ചെയ്യാൻ ഫോണിൽ സ്ഥലമില്ല. കുറച്ച് സ്ഥലം ഒഴിവാക്കി വീണ്ടും ശ്രമിക്കുക. |
| `sync_memory_only` | This browser can't keep changes offline; they're kept until the app closes. | ഈ ബ്രൗസറിൽ മാറ്റങ്ങൾ ഓഫ്‌ലൈനായി സൂക്ഷിക്കാനാവില്ല; ആപ്പ് അടയ്ക്കുന്നത് വരെ മാത്രം. |
| `sync_signout_warn` | {n} changes haven't synced. They stay on this phone and sync next time you sign in here. | {n} മാറ്റങ്ങൾ സിങ്ക് ആയിട്ടില്ല. അവ ഈ ഫോണിൽ തുടരും, അടുത്ത തവണ ഇവിടെ സൈൻ ഇൻ ചെയ്യുമ്പോൾ സിങ്ക് ചെയ്യും. |
| `inv_no_pending` | Number given when synced | സിങ്ക് ചെയ്യുമ്പോൾ നമ്പർ ലഭിക്കും |

Retired: `off_banner`, `off_blocked`, `ob_*` (removed from en, ml and added-keys after the last use).

## Testing

- **Unit (vitest):** queue store; runner order, backoff, session, multi-tab lock, crash
  recovery, rebase, blocked and discard cascade; reducer idempotency for every family.
- **API:** each sender's request shape; `isDuplicateId`; `whyMissed` → echo, changed, deleted
  or removed.
- **SQL:** each RPC's atomicity, idempotent repeat and `p_base` → PT409; closed and locked
  hints; debt payment math equal to core's (loan, gold, chitty, card); owner-id settings.
- **e2e** (fake server, also the demo): `context.setOffline` for offline; `fake.delayMs` route
  delay for slow; direct edits of `fake.tables` play "another person"; every new RPC and CAS
  filter has a handler, and the fake bumps `updated_at` on every write.

## OWNER QUESTIONS (answered 2026-12-21: all recommended answers approved by the owner)

1. **Sample data:** "Load sample data" and "Clear sample data" each write many rows. Keep them
   online-only (added to the list)? *Recommended: yes.*
2. **"Latest change wins" for your own data** means the change that *reaches the server* last,
   not the one *made* last. Phone clocks can't be trusted. Use that rule? *Recommended: yes.*
