# Screen States Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every screen of the user and admin apps handles the ten screen states, with a dev-only `?state=` preview and a written list of real triggers.

**Architecture:** Shared machinery: Loader (loading/error/offline/slow), a draft store, an expense outbox, a field-error pattern, success toasts. Each screen supplies only its words and next step. The dev switch wraps the Supabase client's `fetch`, so previews run through real code paths.

**Tech Stack:** React 18, TanStack Query, Supabase JS, vitest, Playwright with FakeSupabase.

**Spec:** `docs/superpowers/specs/2026-12-17-screen-states-design.md`

## Global Constraints

- en.json and ml.json keep identical keys; new keys go through `addkeys.py` (appends to added-keys.json).
- No message is only "Something went wrong" or only "Try again"; every error names a cause and gives Try again plus another way.
- Typed input survives errors, offline and session expiry.
- The dev switch exists only when `import.meta.env.DEV || import.meta.env.MODE === 'e2e'`; production and `pages`/`demo` builds must not contain it (check with grep on the built bundle).
- Drafts live in sessionStorage, tagged with the user id; explicit sign-out clears them.
- Offline queue: expenses only.
- Full check sequence and `format:check` before each commit that ends a task.

## Review Focus

- An expense queued offline then sent twice (flaky reconnect) → one row only (client id, 23505 treated as sent).
- Draft from user A restored after user B signs in on the same tab → never; drafts are dropped.
- Session expiry while a sheet is open with half-typed numbers → after sign-in the same sheet reopens with the same values.
- Offline banner and outbox counts after a queued expense is sent → banner count drops to 0, history row loses "Waiting to send".
- `?state=` in a production build → no effect (switch code absent).

---

### Task 1: API foundations

**Files:** `packages/api/src/client.ts`, `packages/api/src/errors.ts` (or where `isNetworkError` lives), `packages/api/src/debts.ts`, `packages/api/src/savings.ts`, `packages/api/src/spending.ts`, tests in `packages/api/test/`.

**Produces:**
- `createDftClient({..., wrapFetch?: (f: typeof fetch) => typeof fetch})`.
- `errorKind(e): 'network' | 'denied' | 'session' | 'server'`. 401/JWT expired → session; 403/42501 → denied; fetch TypeError/timeout → network; else server.
- `debtFormToRow` / `investmentFormToRow` / `goalFormToRow` failures gain `field: string` (the first wrong field).
- `SpendInput.id?: string`; `insertSpend` sends it, and a 23505 on that id resolves as already saved.

- [ ] Tests first: errorKind cases; each validator returns the right field (missing balance → 'balance', due day 40 → 'dueDay', rate 70 → 'rate'); insertSpend duplicate id resolves. Watch them fail, implement, pass, commit.

### Task 2: Field-level validation and success messages in every form

**Files:** `apps/user/src/debts/DebtSheets.tsx` (debt form, pay), `savings/SavingsSheets.tsx` (investment, goal), `split/SplitSheets.tsx` (group, expense, settle), `spend/SpendPage.tsx` (fund form), `more/ProfilePage.tsx`, `more/PasswordPage.tsx`, `debts/CardBillSheet.tsx`; i18n `fx_*` keys (field fix messages), `ok_*` keys (success + next).

- Message under the wrong field (`Field error`), `aria-invalid`, focus the first wrong field. Messages say how to fix it, with an example.
- Success toasts say what's next, with an action where it helps: debt added → View plan; investment/goal added → see it in Savings; bill saved → Pay now; profile saved; password changed → next sign-in uses it; restore done → n items restored.
- [ ] e2e `states-forms.spec.ts` first: the debt form with a missing balance shows the message under Balance and focuses it; the goal form likewise; adding a debt toasts "View plan" and the action opens the plan.

### Task 3: Loader: error, offline, slow progress

**Files:** `apps/user/src/lib/Loader.tsx`, `apps/admin/src/lib/Loader.tsx`, `apps/user/src/lib/errors.ts`, i18n `ld_*`.

**Produces:** `Loader({queries, labels?, variant})`.
- From 3 s: "Loading {done} of {total} — {label of first unfinished}" and a progress bar (`role="progressbar"`).
- From 12 s: Try again, plus "Log an expense meanwhile" in the user app (opens spendAdd when SheetsProvider is present).
- Errors by kind: network / denied (Sign out and sign in again) / session / server, each with Try again plus Home or Reload.
- Offline paused: what still works.
- `errorKey` maps to the new kinds (`err_denied`, `err_server` replace bare `err_generic` text).
- [ ] e2e `states-loader.spec.ts`: a slow route shows progress "1 of 2"; a 403 shows the denied message with Sign out; a 500 shows the server message with Try again and Home.

### Task 4: Offline outbox and banner

**Files:** create `apps/user/src/lib/outbox.ts` (+ `outbox.test.ts`); modify `spend/data.ts` (`useSpendActions.add`), `spend/SpendPage.tsx` (pending rows), `app/Shell.tsx` (banner text, submit blocker exempts `form[data-offline-ok]`, flush on `online` and on start); i18n `ob_*`.

**Produces:** `outbox.add(uid, SpendInput & {id})`, `outbox.list(uid)`, `outbox.flush(uid, send)` (sends in order, removes each sent one, stops on network error), `useOutbox()` (count + items, live).
- A spend saved offline, or failing with a network error, is queued, and the toast says it will be sent.
- Other forms offline: submit is blocked, the form stays open with its values, and the toast says it needs the internet and nothing typed is lost.
- [ ] Unit tests for outbox first (add/list/flush order/stop on network error/per-user). e2e `states-offline.spec.ts`: go offline, log an expense → "Waiting to send" row and banner count 1; back online → sent, row normal, banner gone; a debt edit offline keeps the typed value and says why.

### Task 5: Session expiry: drafts, return, restore

**Files:** create `apps/user/src/lib/drafts.ts` (`useDraft<T>(key, initial): [T, set, clear]`, `drafts.clearAll()`, `returnTo` get/set/take); modify `auth/AuthProvider.tsx` (`endedBy: 'user' | 'expired'`; on expiry set the expired flag and returnTo), `Routes.tsx`/`redirect.ts` (after sign-in go to returnTo), `debts/sheets.tsx` (persist the open sheet in sessionStorage; restore it once), the forms from Task 2 (use `useDraft`, clear on submit or close), `auth/SignIn.tsx` (expired note), admin `auth` likewise (returnTo + note; no drafts beyond the Users search box); i18n `se_*`.
- [ ] Unit tests: drafts tagged by user are dropped for another user; clearAll. e2e `states-session.spec.ts`: open Add debt, type a name and balance, expire the session (fake revokes the token) → Sign in shows the note → sign in → back on the same screen with the sheet open and the values in place.

### Task 6: Permission denied and no results

**Files:** `more/RemindersPage.tsx` (denied panel: why, how to allow, calendar export as manual option), `lib/sample.ts` copyText fallback (show the text to copy), admin `Shell`/guard (non-admin page: why, link to user app), admin `pages/Users.tsx` (no results: typo fixes + other searches), create `apps/admin/src/lib/searchHints.ts` (+ test), user `debts/MyDebts.tsx` (filter with nothing → "Show all"); i18n `pd_*`, `nr_*`.

**Produces:** `searchHints(q): {fixed?: string; tips: ('email'|'mobile'|'clear')[]}`: common email domain typos (gmial, gmal, gnail, yaho, hotmial, outlok → correct), strips spaces/dashes/+91 from numbers, lower-cases.
- [ ] Unit tests for searchHints first; e2e: push denied shows the panel with Export to calendar; admin search "asha@gmial.com" offers "Search asha@gmail.com" and clicking it finds the user.

### Task 7: Dev `?state=` switch

**Files:** create `apps/user/src/dev/states.ts` and `apps/admin/src/dev/states.ts` (shared logic in `packages/api/src/devstates.ts`), `lib/supabase.ts` in both apps (pass `wrapFetch` only when the switch is enabled), `dev/StateBanner.tsx`, Shell (banner; validation/success hooks per screen via a small registry `dev/screens.ts` mapping route → open main form / show success).

**Produces:** `stateFromUrl(): DevState | null` (`loading|slow|error|offline|empty|noresults|denied|session|validation|success`), read from `location.search` or the hash's query; `devFetch(state)(fetch)`.
- **loading:** never resolves REST calls.
- **slow:** each REST call waits 4 s more than the last, so progress moves.
- **error:** 500.
- **offline:** rejects with TypeError, sets `navigator.onLine` false and fires `offline`.
- **empty:** REST GETs on user tables return `[]`.
- **noresults:** admin_users rpc returns no rows.
- **denied:** 403 plus `Notification.permission` reads 'denied'.
- **session:** triggers the expiry path once.
- **validation / success:** the screen registry's handlers.
- Auth calls are left alone so sign-in works.
- [ ] e2e `states-dev.spec.ts`: `/spend?state=offline` shows the offline banner; `/report?state=empty` shows the empty month; `/debts?state=validation` shows a field message. Build check: `pnpm build` output contains no `noresults` string.

### Task 8: Per-screen pass and the states document

**Files:** create `docs/SCREEN_STATES.md`; small fixes on any screen found lacking while walking the matrix with `?state=`.

- For every screen (user: Home, Debts ×4, Savings ×5, Split, Calendar, Spending, Report, Money Date, Profile, Password, Data, Reminders, EMI, Prepay, Tools, Learn, Privacy/Terms, Sign in, Sign up, Verify, Forgot, Set password; admin: Sign in, Forgot, Dashboard, Users, User detail, Feature controls): one row per state, either "built: how it looks" or "can't happen: why".
- The real-trigger list per state: DevTools offline/throttling, airplane mode, revoke the session in Supabase, block notifications in site settings, search a typo, submit an empty form, and so on.
- [ ] Walk every screen with each `?state=` in the dev build (scripted Playwright screenshot sweep to `qa-screens/states/`), fix gaps, then full check sequence, final review, merge, packages.
