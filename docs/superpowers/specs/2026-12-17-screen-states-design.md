# Screen states — design

**Why.** A screen isn't done until it handles what really happens to people using a money app
on a phone in India: patchy data, a session that ends mid-form, a browser that blocks
notifications, a search with a typo. Every one of these must say what happened and what to do
next. Never a bare "Something went wrong". What someone typed is never lost.

**The ten states** (the owner's rules, binding):

1. Empty: say why it's empty, then one next step (a button).
2. Loading: a skeleton in the shape of the real content, not a lone spinner.
3. Error: what went wrong and how to fix it (retry, plus another way).
4. Offline: keep what's loaded on screen, say what still works, save the user's actions to send
   when the net is back.
5. Slow network: real progress (steps or %), and a lighter option if there is one.
6. No results: fix likely typos and suggest other searches. Never a dead end.
7. Permission denied: why the permission is needed, and a way back or a manual option.
8. Session expired: save what the user typed before signing them out, bring them back to it
   after login.
9. Form validation: the message right under the field that's wrong, saying how to fix it.
10. Success: confirm it clearly, then show what happens next.

Plus a dev-only switch (`?state=offline` etc.) to preview each state, and a list of how to
trigger each one for real (`docs/SCREEN_STATES.md`).

## Approaches considered

- **A. Per-screen hand-built states.** Each screen renders its own ten variants. Most faithful,
  but ~25 screens × 10 states, and they drift apart.
- **B. Shared state machinery, applied screen by screen (chosen).** One Loader (loading, error,
  offline, slow with progress), one draft store, one outbox, one field-error pattern and one
  success-toast pattern; each screen supplies only its own words and its next step. The dev
  switch works at the network layer, so previews run through the real code paths.
- **C. A generic overlay** that paints a canned state over any screen. Cheap, but shows states
  the screen doesn't really have and proves nothing.

## Decisions

**Offline (4).** Cached data stays on screen (already persisted to IndexedDB). A banner says
what still works: viewing anything opened before, and logging expenses.
- **Expenses are queued** in an outbox on the device (per user), shown in history as "Waiting to
  send", and sent automatically when the connection returns. Each queued expense carries its own
  id, so sending twice can't create a duplicate.
- **Other changes are not queued** (Mark paid, edits, deletes, settings). Their writes depend on
  the current balance, and replaying them later could double-count a payment. Instead, the save
  is held: the form stays open with what was typed, and the message says it needs the internet
  and nothing typed is lost.

**Slow network (5).** After 3 s the skeleton gains real progress: "Loading 2 of 3 — your
savings", with a bar from the share of the screen's requests that have finished. After 12 s:
Try again, plus the lighter option of logging an expense meanwhile (works even offline).

**Error (3).** Messages are specific: can't reach the server (check connection), no access
(sign out and in again), server trouble (try again in a minute). Every error gives Try again
plus another way: Home, or Reload the app.

**Session expired (8).** When the session ends without the person signing out:
- what they were typing is already saved per form (drafts in this tab's session storage, tagged
  with their user id);
- the open sheet and the screen are remembered;
- Sign in says "Your session ended. Sign in again and you'll go back to where you were;
  what you typed is saved";
- after sign-in they return to the screen, the sheet reopens with the draft, and a note says so.
Signing out on purpose, or signing in as someone else, throws drafts away (shared phones).

**Form validation (9).** Every form shows the message under the field that's wrong, marks it
`aria-invalid`, moves focus to the first one, and says how to fix it ("Enter the balance, for
example 15000").

**Permission denied (7).** Phone notifications blocked: why reminders need it, how to allow it in
the browser, and the manual option (calendar export). No access to data (403): what it means,
and Sign out / sign in again. Admin pages without the admin role: why, and a link back to the
user app. Clipboard blocked: show the text to copy by hand.

**No results (6).** Admin user search: typo fixes (email domains such as gmial.com, spaces in a
mobile number, +91), other searches (by email, by mobile, clear filters). Debt filter chips with
nothing to show: say so and offer "Show all".

**Success (10).** Saves end with a toast that says what happened and what's next, with an action
where it helps (Debt added → "View plan"; Bill saved → "Pay now"; Expense saved offline →
"Will send when you're online").

**Dev switch.** In `pnpm dev` and the test build only (never in production or the public demo),
`?state=<name>` previews the state on the current screen. A small banner names the state.
- `loading`, `slow`, `error`, `offline`, `empty`, `noresults` and `denied` are made at the
  network layer.
- `session` ends the session as an expiry would.
- `validation` and `success` run the screen's main form with empty or sample input.

**Can't happen.** A screen whose state can't happen says so in `docs/SCREEN_STATES.md`, with the
reason. Examples: the free calculators load nothing, so they have no loading/error/offline/empty
states; Learn has no form.

## Non-goals

- Background Sync API / service-worker queue (the outbox flushes while the app is open).
- Queuing edits, deletes or payments offline.
- Server-side drafts.

## Anti-goals

- Any state that loses typed input.
- Any message that is only "Something went wrong" or only "Try again".
- The dev switch reaching a production build.
