# Glass bottom bar and full Undo: short design

Date: 23 Dec 2026. Status: choices approved by the owner (bar option A, "Undo restores its
event"); this document waits for approval.

## Why

- **Glass bar:** the owner wants the phone bottom bar to float and be see-through, like Apple's
  Liquid Glass, keeping the labels. Approved option A from the real-app boards (dark and light).
- **Undo:** deleting a spend and tapping Undo should bring it back exactly as it was. Today a spend
  from a closed event comes back without its event, and a purchase from a closed shop tab can't
  come back at all (the server refuses with "That tab is closed").

## Goals, non-goals, anti-goals

- **Goals:**
  - The phone bar (≤ 760 px wide) is a floating glass pill with the active tab in a glass capsule.
  - Undo of a deleted spend restores the spend with its event, tab, card and every other field.
- **Non-goals:**
  - The desktop top tabs stay as they are.
  - No change to the order or the labels (Home · Spend · Debts · Business · Split · More).
- **Anti-goals:**
  - Labels or the active tab harder to read than today (both themes, Malayalam, a 320 px screen).
  - A way for the user to put *new* spends on closed events or tabs.

## Approaches

**Glass bar:**
- A, active capsule (chosen).
- B, today's dot kept.
- A new floating component was rejected: it's not needed, because the bar is one shared
  component (`TabNav`) and this is a CSS change.

**Undo:**
- (1) **Chosen:** a database function `undo_delete_spend(p_spend jsonb)`. It re-inserts the spend
  with the same "restoring" switch that backup restore already uses, so the closed-event and
  closed-tab checks let it through. RLS still applies, so it only works on your own events and
  tabs.
- (2) Rejected: soft delete (a `deleted_at` column). It changes every spend query and the
  reports.
- (3) Rejected: hide Delete in closed events. The owner chose "Undo restores".

## The design

### Glass bar, phone only (`packages/ui/src/components/TabNav.module.css`, the ≤ 760 px block)

- **Shape:** the bar floats 12 px from the bottom and from each side, above the iPhone home
  indicator (safe area). It is about 64 px tall, rounded 32 px, with 5 px inner padding.
- **Glass:**
  - background: navy surface at 62% in dark, white at 64% in light;
  - `backdrop-filter: blur(30px) saturate(180%)`;
  - a thin bright edge, a soft shine on the top half, a soft shadow under it.
  - The values are those shown on the approved boards.
- **Active tab:**
  - a glass capsule around the icon and the label;
  - the icon uses `--fill`, which is lime on dark and navy on light;
  - the label uses `--ink`;
  - the sliding underline and the icon pill are not shown on phones.
- **Older phones:** a phone without `backdrop-filter` gets a solid `--surf` bar, using
  `@supports not (backdrop-filter: blur(1px))`.
- **Space:** each screen's bottom padding grows by the bar's float gap, so the last row scrolls
  fully above the bar. Toasts, the + button and sheets sit above the bar, as now.
- **Colours:** only existing tokens and white/navy alpha. Contrast of labels stays AA, checked in
  both themes.

### Undo restores everything

- **Migration** `20261223000100_undo_spend.sql`:
  - `guard_expense_tab` also returns early when `current_setting('dft.restoring', true) = 'on'`,
    the same as `guard_expense_event` already does.
  - New `undo_delete_spend(p_spend jsonb) returns void`, SECURITY INVOKER:
    1. set `dft.restoring` on, for this transaction only;
    2. insert the row (same columns as `restore_rows` uses for spends, `user_id = auth.uid()`);
    3. set it off.
    - Granted to `authenticated` only.
    - If the id already exists, nothing happens: a double tap on Undo is safe.
- **API:** `undoDeleteSpend(db, s: Spend)` in `packages/api/src/spending.ts`.
- **App:** the Undo action in `useSpendActions().remove` calls it instead of `insertSpend`.
- **Fake server:** handles the new RPC.
- **Tests:**
  - `supabase/tests` asserts Undo brings back `event_id` on a closed event and `tab_id` on a
    closed tab.
  - A normal insert to a closed event or tab is still cleared or refused.
  - Another user's event comes back unlinked (it is not visible to the caller); nothing is written to it.
- **Release:** run `db push` before the site push, as for Events.

## Left to the builder

- Exact CSS for the ≤ 380 px rule (six tabs at 320 px must not overflow).
- Where each page's bottom padding lives today.
