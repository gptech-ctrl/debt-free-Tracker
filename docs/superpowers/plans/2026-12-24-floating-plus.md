# Floating + Button Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One shared floating + (lime circle) on every open Business project tab that adds
something, and on the Spend page. On the project Overview it opens a small glass menu (Add
expense / New order). On phones the old top "Add" buttons are hidden.

**Architecture:**
- **Components:** `Fab` and `FabMenu` in `@dft/ui` (one file, one CSS module). They own the look,
  the position, the in-flow spacer, Esc, outside tap and focus return.
- **Wiring:** `Project()` in `BusinessPage.tsx` picks the + from the route. `SpendPage.tsx`
  renders one that opens `SpendSheet`. A CSS media query hides the top buttons on phones.

**Tech Stack:** React 18 + CSS modules (`@dft/ui`), Vitest + Testing Library, Playwright e2e
against `apps/user/e2e/fake-supabase.ts`.

**Spec:** `docs/superpowers/specs/2026-12-24-floating-plus-design.md`

## Global Constraints

- **Order of work:** the glass bar plan lands first (bar 64px tall, 12px from the bottom).
- **Position:** phones (≤ 760px) `right: 18px; bottom: calc(12px + 64px + 16px + env(safe-area-inset-bottom, 0px))`;
  desktop `right: 24px; bottom: 24px`. Size 54×54, `--acc` background, `--acc-ink` icon.
  `z-index: 35` (bar 30, Sheet 50, Drawer 58, Toast 60).
- **Menu glass:** the bar's values: background `light-dark(rgba(255,255,255,.64), rgba(18,27,69,.62))`;
  `backdrop-filter: blur(30px) saturate(180%)` (+ `-webkit-`); edge
  `1px solid light-dark(rgba(255,255,255,.85), rgba(255,255,255,.16))`; shadow
  `0 14px 34px light-dark(rgba(10,18,51,.16), rgba(0,0,0,.45))`; the same `@supports not`
  fallback to `var(--surf)`. Radius 22px, items ≥ 48px tall.
- **Labels (aria-label, from existing keys):** `bz_fab_menu` (new, "Add to project"),
  `bz_add_exp`, `bz_add_order`, `bz_add_product`, `sp_add`.
- **No new colour tokens.** Reuse `useEscape` and `useDialogFocus`; do not write new key handling.
- **i18n:** `bz_fab_menu` in `en.json`, `ml.json` and `added-keys.json`.
- **Hidden:** Settle up, Settings, invoice, doc, and every tab of a closed or locked project.
- **Existing e2e:** on desktop both the top button and the + are visible with the same name.
  The + is rendered after the content, so `.first()` is the top button. Any lookup of these names
  without `.first()` must get one.
- Every API call has a handler in `fake-supabase.ts` (nothing new here).
- Lint 0 warnings; `pnpm format`. No model names in code or commits.
- Commit trailer, in this order:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
  `Claude-Session: https://claude.ai/code/session_01AjyTrKYTDHVvSJhks4as95`
- No push. Delivery is a zip (HANDOFF §15).

## Review Focus

1. **Duplicate accessible names:** "Add expense", "New order", "Add product" now exist twice on
   desktop. Existing specs use `.first()` (business, business-bills, business-more) but a spec
   without it breaks. (Task 2 step 5: grep and fix.)
2. **The + covering the last row or a toast:** the spacer must leave the last row fully above the
   +. A toast may overlap the + (it is above, z 60) but must not be blocked by it. (Task 2 e2e.)
3. **Focus return from the menu:** choosing an item must leave focus on the + before the sheet
   opens, so closing the sheet (Esc or ×) lands on the +. Esc on the menu alone also lands on the +.
   (Task 1 unit, Task 2 e2e.)
4. **Closed or locked project:** no + on any tab, for owners and partners; reopening brings it
   back without a reload. (Task 2 e2e.)
5. **Malayalam widths:** the menu labels wrap inside `max-width: calc(100vw - 36px)` at 320px and
   are not clipped. (Task 2 e2e with `expectFits`.)

---

### Task 1: `Fab` and `FabMenu` in `@dft/ui`

**Files:**
- Create: `packages/ui/src/components/Fab.tsx`, `packages/ui/src/components/Fab.module.css`
- Modify: `packages/ui/src/index.ts` (export), `packages/ui/src/icons.tsx` (only if no plus icon
  exists), `packages/i18n/src/en.json`, `ml.json`, `added-keys.json`
- Test: `packages/ui/test/components.test.tsx`

**Interfaces:**
- Produces:
  - `Fab({ label: string; onClick: () => void; expanded?: boolean; menu?: boolean; ref? })`: the
    button, with a 70px (phone) / 78px (desktop) `aria-hidden` spacer after it.
    `aria-expanded` and `aria-haspopup="menu"` are set only when `menu` is true.
  - `FabMenu({ label: string; items: { id: string; label: string; onSelect: () => void }[] })`:
    a `Fab` plus the glass card (`role="menu"`, items `role="menuitem"`).

- [ ] **Step 1: Write the failing unit tests** (`describe('Fab')`, `describe('FabMenu')`):
  1. `Fab` renders a button named by `label`; clicking calls `onClick` once.
  2. `FabMenu` is closed at first: no `menu` role; the + has `aria-expanded="false"`.
  3. Click the + → `menu` appears with the items; `aria-expanded="true"`; the first item has focus.
  4. Press Esc → the menu is gone, the + has focus, `aria-expanded="false"`.
  5. Press the mouse on `document.body` → the menu closes and the + has focus. A press inside
     the card does not close it.
  6. Click an item → `onSelect` called once, the menu is closed, and `document.activeElement`
     is the + at the moment `onSelect` runs (assert inside the mock).
  7. With a `Sheet` open above, Esc closes only the Sheet (the menu is already closed, and
     nothing throws): render `FabMenu` + an open `Sheet`; Esc leaves the menu state alone.
- [ ] **Step 2: Run** `pnpm --filter @dft/ui test`. Expected: FAIL (no `Fab`).
- [ ] **Step 3: Implement.**
  - Button per Global Constraints; the plus icon rotates 45° when `expanded`
    (`transition: transform .18s`, none under `prefers-reduced-motion`).
  - `FabMenu`: `useState(open)`; `useEscape(open, close)`; a `pointerdown` listener on
    `document` while open that closes if the target is outside the card and the +; the first
    item focused in an effect; a `focusout` check that closes when focus leaves both.
  - `close(focusFab = true)` calls `fabRef.current?.focus()`. An item click does
    `close(); onSelect()`, in that order.
  - Spacer: `<div aria-hidden className={styles.space} />`, height 70px, 78px above 760px.
  - Add the `@supports not` fallback and the `@media (min-width: 761px)` desktop position.
  - Add `bz_fab_menu`: `en` "Add to project", `ml` "പ്രോജക്ടിൽ ചേർക്കുക".
- [ ] **Step 4: Run** `pnpm --filter @dft/ui test` and `pnpm --filter @dft/i18n test`. Expected:
  PASS (the parity and usage tests see the new key).
- [ ] **Step 5: Commit**: `UI: Fab and FabMenu (floating + with a glass menu)`.

### Task 2: Business project wiring, phone top buttons, e2e

**Files:**
- Modify: `apps/user/src/business/BusinessPage.tsx` (`Project()`; the Expenses l.499, Orders
  l.771 and Products l.819 top buttons), `apps/user/src/business/BusinessPage.module.css`
  (`.topAdd`), any `apps/user/e2e/*.spec.ts` found in step 5
- Test: create `apps/user/e2e/business-fab.spec.ts` (copy `signInWithSample` and `openProject`
  from `business-more.spec.ts`; they open "Christmas plum cake")

**Interfaces:**
- Consumes: `FabMenu`, `Fab`; `useBizSheets().open({ k: 'expense' | 'order' | 'product', p })`;
  `p.closed` (true for closed and locked).
- `Project()` computes `tab` from `useLocation().pathname` (`base`, `/expenses`, `/orders`,
  `/products`; anything else is "none") and renders after `<Routes>`:
  - `closed` or tab "none" → nothing;
  - overview → `<FabMenu label={t('bz_fab_menu')} items={[expense, order]} />`;
  - expenses / orders / products → `<Fab label={t('bz_add_exp' | 'bz_add_order' | 'bz_add_product')} onClick={() => open({ k, p: p.id })} />`.

- [ ] **Step 1: Write the failing e2e** in `business-fab.spec.ts` (runs in both projects, phone
  390 and desktop 1280; use `test.describe` with `page.viewportSize()` where a step is phone-only):
  1. `Overview: + opens a menu with Add expense and New order`: open the project; click button
     "Add to project"; `menu` has `menuitem` "Add expense" and "New order"; the + has
     `aria-expanded="true"`.
  2. `Overview: menu → Add expense opens the form, closing it returns focus to the +`: choose
     "Add expense"; dialog visible; menu gone; press Esc; the dialog is hidden and the button
     "Add to project" is focused.
  3. `Overview: Esc and an outside tap close the menu and refocus the +`: open; Esc → menu
     hidden, + focused. Open again; click the project heading → menu hidden.
  4. `Overview: menu → New order opens the order form`.
  5. `Expenses: + opens Add expense directly`: link "Expenses"; no `menu` role after clicking
     the + named "Add expense" (`.last()`); dialog visible.
  6. `Orders: + opens New order directly` (same, name "New order").
  7. `Products: + opens Add product` (link "Products"; name "Add product").
  8. `Settle up and Settings: no +`: on each of the two tabs, buttons named "Add to project",
     "Add expense", "New order", "Add product" have count 0.
  9. `Invoice page: no +`: open an order's invoice builder (as `business-invoice.spec.ts` does)
     → no + buttons.
  10. `Closed project: no + on any tab, and it returns when reopened`: Settings → Close project
      (confirm); visit Overview, Expenses, Orders, Products: no + (count 0 for the five names).
      Reopen; Expenses shows "Add expense" again.
  11. `Phone: the top Add buttons are hidden, the + is not` (skip when
      `page.viewportSize()!.width > 760`): on Expenses, Orders, Products the top button's
      `toBeHidden()` and the + `toBeVisible()`; the + box is 54×54 and its bottom edge is
      ≥ 12 + 64 + 16px above the viewport bottom (`box.y + box.height <= vh - 92`).
  12. `Desktop: both the top button and the + show` (skip when width ≤ 760): two buttons named
      "Add expense"; the + is 24px from the right and bottom edges (±1px).
  13. `The last row scrolls above the +`: on Expenses scroll to the page end; the last
      `listitem` bottom ≤ the + top.
  14. `Malayalam: menu labels fit at 320px`: set language to Malayalam (as `fit-sweep.spec.ts`
      does), viewport 320×640, open the menu; `expectFits(menu)` (from `fits.ts`); the menu's
      left edge ≥ 0.
  15. `Toast stays visible above the +`: trigger a save toast (add an expense) and assert the
      toast's `Undo`/status text is clickable (not intercepted: `click({ trial: true })`).
- [ ] **Step 2: Run**
  `pnpm --filter user exec playwright test --trace off e2e/business-fab.spec.ts`. Expected:
  FAIL (no + exists).
- [ ] **Step 3: Implement** the `Project()` wiring above. In `BusinessPage.module.css` add
  `@media (max-width: 760px) { .topAdd { display: none } }`. Give `className={styles.topAdd}`
  to the Expenses `add` button only where it is the top button (not where it is passed to
  `EmptyState actions`), the same for Orders' `addOrder` and Products' `add` (the one inside
  `p.products.length > 0 && add`). Where one variable is used in both places, split it in two.
- [ ] **Step 4: Run** the new spec. Expected: PASS in phone and desktop.
- [ ] **Step 5: Fix existing specs.** Run
  `grep -nE "name: '(Add expense|New order|Add product)'" apps/user/e2e/*.spec.ts` and add
  `.first()` to any Business lookup that lacks it (the Split and `your-data` lookups are
  unaffected). Then run
  `pnpm --filter user exec playwright test --trace off e2e/business.spec.ts e2e/business-bills.spec.ts e2e/business-more.spec.ts e2e/business-invoice.spec.ts e2e/business-reports.spec.ts e2e/a11y.spec.ts e2e/fit-sweep.spec.ts`.
  Expected: PASS.
- [ ] **Step 6: Commit**: `Business: floating + on every tab that adds something`.

### Task 3: Spend + and e2e

**Files:**
- Modify: `apps/user/src/spend/SpendPage.tsx` (near l.372, next to the `editing` sheet)
- Test: `apps/user/e2e/spend-fab.spec.ts` (sign in as in `spend-edit.spec.ts`)

**Interfaces:** consumes `Fab`, `SpendSheet` (no props = Add). State `adding: boolean`.

- [ ] **Step 1: Write the failing e2e:**
  1. `Spend: + opens Add an expense and saves with two taps`: click button "Add an expense";
     `dialog` named "Add an expense" visible; fill Amount (₹) `120`; tap "Eating out"; the dialog
     is hidden; `sb.rows('expenses')` has an amount-120 row.
  2. `Spend: Esc closes the sheet and focus returns to the +`.
  3. `Spend: the + sits above the bar on phones` (phone only): its bottom edge is above the bar's
     top; 54×54.
  4. `Other pages have no +`: Home, Debts and Split show no button named "Add an expense".
- [ ] **Step 2: Run**
  `pnpm --filter user exec playwright test --trace off e2e/spend-fab.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement**: `<Fab label={t('sp_add')} onClick={() => setAdding(true)} />` and
  `{adding && <SpendSheet onClose={() => setAdding(false)} />}`. The inline form on the page
  stays; sheet tests scope by `getByRole('dialog', …)`.
- [ ] **Step 4: Run** the new spec plus
  `e2e/spend-edit.spec.ts e2e/events.spec.ts e2e/tabs.spec.ts e2e/cards.spec.ts e2e/notifications.spec.ts`
  (they use "Add an expense"). Expected: PASS.
- [ ] **Step 5: Commit**: `Spend: floating + for Add an expense`.

### Task 4: Docs, full checks, package

**Files:**
- Modify: `docs/UI_UX_SPEC.md` (new "Floating +" section), `docs/HANDOFF.md` (top status, §10
  entry "24 Dec: Floating +"), `docs/SRS.md` and `docs/REQUIREMENTS.md` (BIZ-FAB rules and the
  Spend +).

- [ ] **Step 1: Update the docs** listed above.
- [ ] **Step 2: Run every check.** Each must pass:
  - `pnpm test`
  - `pnpm --filter user e2e`
  - `pnpm --filter admin e2e`
  - `pnpm --filter user e2e:pages`
  - `pnpm --filter user e2e:crawl`
  - `pnpm demo:build`
  - `pnpm lint`
  - `pnpm format` then `git diff --exit-code`
  - `pnpm audit`
- [ ] **Step 3: Screenshot check** with `pnpm demo:build`: Overview (menu open and closed),
  Expenses, Spend; dark and light at 390×844 and 320×640. Look by eye.
- [ ] **Step 4: Commit** `Floating +: docs`. Then hand back for the whole-branch review and the
  zip (HANDOFF §15). No database change, so no `db push`.
