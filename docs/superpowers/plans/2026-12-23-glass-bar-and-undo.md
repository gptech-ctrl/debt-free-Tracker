# Glass Bar and Full Undo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the phone bottom bar a floating Liquid Glass pill (option A). Make Undo of a deleted
spend bring it back exactly as it was, including a closed event or a closed shop tab.

**Architecture:**
- **Bar:** CSS only, in the shared `TabNav` phone block, plus the page padding and toast offsets
  that depend on the bar.
- **Undo:** a new SECURITY INVOKER SQL function `undo_delete_spend`. It reuses `restore_rows`
  under the existing `dft.restoring` switch. `guard_expense_tab` learns to honour that switch,
  as `guard_expense_event` already does.

**Tech Stack:** React 18 + CSS modules (`@dft/ui`), Supabase Postgres (plpgsql, pgTAP-style
tests), `@dft/api`, Playwright e2e against `apps/user/e2e/fake-supabase.ts`.

**Spec:** `docs/superpowers/specs/2026-12-23-glass-bar-and-undo-design.md`

## Global Constraints

- **Bar scope:** the bar changes only at `max-width: 760px`. Desktop top tabs are unchanged.
  The order and labels are unchanged.
- **Bar values (from the approved boards):**
  - bar 12px from bottom/left/right (+ `env(safe-area-inset-bottom)`);
  - min-height 64px; padding 5px; radius 32px;
  - background `light-dark(rgba(255,255,255,.64), rgba(18,27,69,.62))`;
  - `backdrop-filter: blur(30px) saturate(180%)` (with the `-webkit-` prefix);
  - edge `1px solid light-dark(rgba(255,255,255,.85), rgba(255,255,255,.16))`;
  - top shine `linear-gradient(180deg, light-dark(rgba(255,255,255,.55), rgba(255,255,255,.10)) 0%, transparent 48%)`;
  - shadow `0 14px 34px light-dark(rgba(10,18,51,.16), rgba(0,0,0,.45))`.
- **Active capsule:**
  - background `light-dark(rgba(10,18,51,.07), rgba(255,255,255,.12))`, radius 27px,
    inset top highlight;
  - icon colour `var(--fill)`; label colour `var(--ink)`;
  - the `.ind` underline and the icon pill are hidden on phones.
- **Fallback:** `@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))`
  → a solid `var(--surf)` bar.
- No new colour tokens. Use existing tokens plus the white/navy alpha above.
- Migration file: `supabase/migrations/20261223000100_undo_spend.sql`. Then `pnpm db:types`.
- Every API call has a handler in `apps/user/e2e/fake-supabase.ts`.
- Lint 0 warnings; `pnpm format`. No model names in code or commits.
- Commit trailer, in this order:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
  `Claude-Session: https://claude.ai/code/session_01AjyTrKYTDHVvSJhks4as95`
- No push. Delivery is a zip (HANDOFF §15). `db push` runs before the site push.

## Review Focus

1. **Undo pressed twice** (double tap, or a slow network): there must be exactly one spend, with
   no error toast. (Task 1 SQL test, Task 2 e2e.)
2. **Undo used to put a *new* spend on a closed event or tab:** calling `undo_delete_spend` with a
   fresh id must not become a way around the closed checks for spends that never existed. Ruling
   for the builder: this is acceptable. It only affects the caller's own closed events and tabs,
   and RLS still blocks other users' events and tabs (Ruling C of the Events branch). The SQL test
   pins that another user's event and tab come back unlinked.
3. **Six tabs at 320 px wide in Malayalam:** no label overflows the pill and every tab is ≥ 44 px
   tall. (Task 3 e2e, fit-sweep.)
4. **The last row of a long page and the toasts:** they must sit fully above the floating bar.
   (Task 3 e2e.)
5. **A phone without backdrop-filter:** the bar is solid and readable. (Task 3: CSS `@supports`
   block; an e2e that forces the fallback class is not needed, a review check is enough.)

---

### Task 1: `undo_delete_spend` in the database and the API

**Files:**
- Create: `supabase/migrations/20261223000100_undo_spend.sql`
- Create: `supabase/tests/99d_undo_spend.test.sql`
- Modify: `packages/api/src/database.types.ts` (regenerated), `packages/api/src/spending.ts`,
  `packages/api/src/index.ts` (export)
- Test: `packages/api/test/` (the existing spending test file)

**Interfaces:**
- Produces:
  - SQL `public.undo_delete_spend(p_spend jsonb) returns void`.
  - TS `undoDeleteSpend(client: DftClient, s: Spend): Promise<void>`. It sends
    `{ ...toRow(s), id: s.id }`, plus `created_at` if `Spend` carries it, so the order is kept.

- [ ] **Step 1: Write the failing SQL test** `99d_undo_spend.test.sql`, in the style of
  `99c_events.test.sql`, using its `tests.throws_code` helper. Assertions:
  1. As Asha: delete a spend linked to her closed event and closed tab, call
     `undo_delete_spend(<its row as jsonb>)` → the row exists with the same `id`, `event_id`,
     `tab_id`, amount and `spent_on`.
  2. Calling it again with the same row → no error; still exactly 1 row with that id.
  3. A normal `insert into expenses` with Asha's closed `event_id` still stores `event_id` null.
     A normal insert with her closed `tab_id` still throws hint `tab_closed`.
  4. Undo with Ben's `event_id` / `tab_id` → no error, stored with null links; Ben's rows gain nothing.
  5. After the call, `current_setting('dft.restoring', true)` is not `'on'`.
  6. `anon` can't execute it (42501).

- [ ] **Step 2: Run it** with `pnpm db:test`. Expected: FAIL, because the function does not
  exist.

- [ ] **Step 3: Write the migration.**
  - `create or replace` `guard_expense_tab` with the same body as
    `20261220000100_v2_tabs_bills.sql`, plus this first line in the body:
    `if current_setting('dft.restoring', true) = 'on' then return new; end if;`.
  - `undo_delete_spend(p_spend jsonb)`: `language plpgsql security invoker set search_path = public`.
    The body:
    1. `perform set_config('dft.restoring', 'on', true)`;
    2. `begin perform public.restore_rows('expenses', jsonb_build_array(p_spend)); exception when unique_violation then null; end;`;
    3. `perform set_config('dft.restoring', 'off', true)`.
  - Revoke from public and anon; grant to authenticated.

- [ ] **Step 4: Run `pnpm db:test`.** Expected: all pass, 99d included. Then `pnpm db:types`.
  Expected: `database.types.ts` gains `undo_delete_spend`.

- [ ] **Step 5: API.**
  - Add `undoDeleteSpend` to `spending.ts`: `client.rpc('undo_delete_spend', { p_spend })`; throw
    on error.
  - Unit test: it calls the rpc with an object containing `id`, `event_id` and `tab_id` of the
    spend.
  - Run `pnpm --filter @dft/api test`. Expected: PASS.

- [ ] **Step 6: Commit**: `Undo: bring a deleted spend back exactly as it was (database)`.

### Task 2: Undo in the app and the fake server

**Files:**
- Modify: `apps/user/src/spend/data.ts` (`remove`'s Undo action),
  `apps/user/e2e/fake-supabase.ts` (rpc `undo_delete_spend`)
- Test: `apps/user/e2e/spend-edit.spec.ts` (or `events.spec.ts` where the closed-event fixtures
  live)

**Interfaces:**
- Consumes: `undoDeleteSpend(client, s)` from Task 1.

- [ ] **Step 1: Write the failing e2e tests:**
  - `Undo after deleting a spend in a closed event brings it back in the event`: delete the spend
    from the closed event's page (or the month list), tap Undo, and the event page lists it again
    with the same amount. The fake stores it with that `event_id`.
  - `Undo after deleting a purchase on a closed tab brings it back on the tab`: there's no error
    toast, and the tab's Bought total is the same as before the delete.
  - `Undo tapped twice makes one spend`: tap Undo twice fast, and the month list has one row.

- [ ] **Step 2: Run them**:
  `pnpm --filter user exec playwright test --trace off e2e/spend-edit.spec.ts`. Expected: FAIL.

- [ ] **Step 3: Implement.**
  - In the fake: rpc `undo_delete_spend` inserts the row for the session user.
    - Keep its `event_id` and `tab_id` even when closed.
    - Store null links when the event or tab is missing or belongs to someone else.
    - Do nothing when the id already exists.
  - In `data.ts`: the Undo action calls `undoDeleteSpend(db(), s)` and then `refresh`. Errors use
    the existing `errorKey` toast.

- [ ] **Step 4: Run the spec again.** Expected: PASS. Also run `e2e/events.spec.ts`. Expected:
  PASS.

- [ ] **Step 5: Commit**: `Undo: restore the spend with its event and tab`.

### Task 3: Floating Liquid Glass bar (option A)

**Files:**
- Modify:
  - `packages/ui/src/components/TabNav.module.css` (the ≤ 760px and ≤ 380px blocks);
  - `packages/ui/src/components/Layout.module.css:277` (main bottom padding);
  - `packages/ui/src/components/Toast.module.css:53` (toast offset);
  - `packages/ui/src/tokens.css` (only if a `--tabbar-*` value must change).
- Test: `apps/user/e2e/nav.spec.ts`, `apps/user/e2e/layout.spec.ts`, `apps/user/e2e/fit-sweep.spec.ts`

**Interfaces:** none (CSS only; `TabNav.tsx` markup unchanged).

- [ ] **Step 1: Write the failing e2e** in `nav.spec.ts`, phone viewport 390×844:
  - The `nav` has `position: fixed`, a computed `border-radius` of 32px, and
    `bottom` ≥ 12px. Its left and right edges are ≥ 12px from the viewport.
  - The active link's computed `background-color` is not transparent. The `.ind` element
    (the `nav > i`) is `display: none`.
- [ ] **Step 2: Write the failing e2e** in `layout.spec.ts`:
  - On a long page (Home with sample data), scroll to the end. The last focusable element's
    bottom is ≤ the nav's top.
  - A toast's bottom is ≤ the nav's top.
- [ ] **Step 3: Run them**:
  `pnpm --filter user exec playwright test --trace off e2e/nav.spec.ts e2e/layout.spec.ts`.
  Expected: FAIL.
- [ ] **Step 4: Implement the CSS with the Global Constraints values.**
  - `.tabs` gets `isolation: isolate; overflow: hidden`.
  - Add a `::before` for the shine (`pointer-events: none`).
  - The tabs get `border-radius: 27px` and `padding: 7px 0`, with labels at 11px and a gap of 3px.
  - Inside the phone block, the active `svg` pill background is removed and `.ind` is hidden.
  - Main bottom padding: `calc(96px + 12px + env(safe-area-inset-bottom, 0))`.
  - Toast: `bottom: calc(88px + 12px + env(safe-area-inset-bottom, 0))`.
  - Add the `@supports not` fallback.
  - Keep `:focus-visible` outlines visible inside the pill.
- [ ] **Step 5: Run** `nav`, `layout`, `fit-sweep` and `a11y` specs. Expected: PASS. Check at
  320px with Malayalam that no label is clipped; adjust the ≤ 380px block if needed.
- [ ] **Step 6: Screenshot check.** Build the demo with `pnpm demo:build` and compare Home and
  Spend, dark and light, at 390×844, with the approved boards. Look by eye; this is not a
  pixel test.
- [ ] **Step 7: Commit**: `Bottom bar: floating Liquid Glass (option A)`.

### Task 4: Docs, full checks, package

**Files:**
- Modify:
  - `docs/UI_UX_SPEC.md`: bottom bar section;
  - `docs/HANDOFF.md`:
    - top status;
    - §10 entry "23 Dec: Glass bottom bar, full Undo";
    - the migration list;
    - remove the "Undo loses its event" known issue;
  - `docs/SRS.md` and `docs/REQUIREMENTS.md`: the spend Undo rule.

- [ ] **Step 1: Update the docs** listed above.
- [ ] **Step 2: Run every check.** Each must pass:
  - `pnpm db:test`
  - `pnpm db:types` then `git diff --exit-code packages/api/src/database.types.ts`
  - `pnpm test`
  - `pnpm --filter user e2e`
  - `pnpm --filter admin e2e`
  - `pnpm --filter user e2e:pages`
  - `pnpm --filter user e2e:crawl`
  - `pnpm demo:build`
  - `pnpm lint`
  - `pnpm format` then `git diff --exit-code`
  - `pnpm audit`
- [ ] **Step 3: Commit** `Glass bar and Undo: docs`. Then hand back for the whole-branch review
  and the zip (HANDOFF §15; STEPS.txt says `db push` for `20261223000100_undo_spend.sql`
  before the GitHub push).
