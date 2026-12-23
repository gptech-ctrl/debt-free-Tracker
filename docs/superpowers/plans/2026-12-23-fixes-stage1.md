# Stage 1: Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix iPhone photo upload, count unpaid bills, make the graph a Month-first dropdown, and let a bill link to an event or tab.

**Architecture:** Unpaid bills are computed in `@dft/core` and added to views, never stored. The link is two nullable columns on `recurring_bills` that `bill_pay` copies onto the spend.

**Tech Stack:** React 18, TypeScript, Vite, Supabase SQL/RPC, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-23-fixes-and-reports-design.md` (stage 1 only)

## Global Constraints
- Existing `@dft/ui` components and tokens only; no new colours, radius or dependencies.
- New strings go in `en.json`, `ml.json` and `added-keys.json`.
- Least code that works; touch only what the task needs.
- Commit trailer: the one your session rules give. No model names in code or commit text. Don't push.
- e2e: `CI=1 pnpm --filter user exec playwright test --trace off /<file>.spec.ts` (leading slash).
- Every task ends with `pnpm typecheck && pnpm lint` clean.

## Review Focus
- A bill marked paid offline: it must leave the unpaid total and appear as a spend at once, never both.
- Undo of Mark paid: the unpaid occurrence returns, the spend (and tab amount) goes.
- A bill whose first date is years ago: Safe to spend counts only last and this salary month.
- A linked event or tab deleted or closed before payment: the payment still saves.
- A restored or tampered backup naming another person's tab: the link is dropped.

---

### Task 1: Photo upload on iPhone

**Files:**
- Modify: `apps/user/src/auth/photo.ts`, `apps/user/src/auth/SignUp.tsx`, `apps/user/src/more/ProfilePage.tsx`
- Test: `apps/user/src/auth/photo.test.ts` (create)

**Interfaces:**
- Produces: `isPhoto(file: { type: string; name: string }): boolean`, `PHOTO_ACCEPT: string` in `photo.ts`

- [ ] **Step 1: Failing test**
```ts
it.each([
  ['image/jpeg', 'a.jpg', true], ['IMAGE/PNG', 'a.PNG', true], ['image/webp', 'a.webp', true],
  ['', 'IMG_1.JPG', true], ['application/octet-stream', 'x.jpeg', true], ['', 'x.png', true],
  ['', 'x.heic', false], ['application/octet-stream', 'x.pdf', false],
  ['image/gif', 'x.gif', false], ['text/plain', 'x.jpg', false],
])('%s %s → %s', (type, name, ok) => expect(isPhoto({ type, name })).toBe(ok));
```
- [ ] **Step 2:** `pnpm --filter user test -- photo` fails (no `isPhoto`).
- [ ] **Step 3:** Implement; `photoToDataUrl` rejects when `!isPhoto(file)`; both inputs use `accept={PHOTO_ACCEPT}` (`image/jpeg,image/png,image/webp,.jpg,.jpeg,.png`).
- [ ] **Step 4:** In `more-items.spec.ts` add an upload of `{ name: 'ME.PNG', mimeType: 'application/octet-stream' }` expecting no `err_photo`. Run unit test and that spec: pass.
- [ ] **Step 5:** Commit `Photo upload: accept iPhone files without a type`.

### Task 2: Graph dropdown, Month first

**Files:**
- Modify: `apps/user/src/home/MonthlySpend.tsx`, `home.module.css`, i18n help text `hg_home_s`
- Test: `apps/user/e2e/home.spec.ts`

**Interfaces:**
- Produces: `<select aria-label={t('hm_range')}>` with values `month | quarter | half | year`, initial `month`

- [ ] **Step 1:** Change the period test to use `page.getByLabel('Period').selectOption('quarter' | 'year' | 'month')` and assert it starts at `month`, with the day chart named `/^Monthly expenditure, Month: /` visible without any tap. The older six-bar tests first `selectOption('half')`. Add: the select's right edge is within 2px of the chart's right edge at 390px.
- [ ] **Step 2:** Run `/home.spec.ts`: fails.
- [ ] **Step 3:** Replace `ChipGroup` with the select, sized like `.sort select` (`min-height: 40px; width: auto`). The panel stays hidden only when there is nothing in the last six months.
- [ ] **Step 4:** Run `/home.spec.ts` and `/fit-sweep.spec.ts`: pass.
- [ ] **Step 5:** Commit `Home graph: one dropdown, starting on Month`.

### Task 3: Unpaid bills count

**Files:**
- Modify: `packages/core/src/recurring.ts`, `spending.ts`, `index.ts`; `apps/user/src/spend/data.ts`, `SpendPage.tsx` (SafeCard); `apps/user/src/home/MonthlySpend.tsx`; `supabase/functions/send-reminders/handler.ts`
- Test: `packages/core/test/recurring.test.ts`, `spending.test.ts`, `packages/api/test/functions/send-reminders.test.ts`, `apps/user/e2e/home.spec.ts`

**Interfaces:**
- Produces: `billSpends(bills: readonly UnpaidBill[], from: Date, to: Date): Spend[]` where `UnpaidBill = { id; kind: BillKind; name; amount; every_months: BillEvery; start_date; paid_count }`. One row per unpaid due date with `from <= due < to`: `id: 'bill:<id>:<n>'`, `jar: 'needs'`, `category: kind === 'rent' ? 'rent' : 'bills'`, `spentOn: due`.
- `safeToSpend` takes `billsDue?: number`, subtracts it from `left`, returns it as `billsDue` (0 if absent).

- [ ] **Step 1: Failing tests**
```ts
const rent = { id: 'r', kind: 'rent', name: 'Flat', amount: 8000, every_months: 1,
  start_date: '2026-10-31', paid_count: 1 } as const;
expect(billSpends([rent], new Date(2026, 10, 1), new Date(2027, 0, 1)).map((s) => s.spentOn))
  .toEqual(['2026-11-30', '2026-12-31']);            // October is paid; month ends clamp
expect(billSpends([{ ...rent, every_months: 12 }], new Date(2026, 10, 1), new Date(2027, 0, 1))).toEqual([]);
// safeToSpend: the same input with billsDue: 8000 has `left` 8000 lower, never below 0.
```
- [ ] **Step 2:** Run `pnpm --filter @dft/core test`: fails.
- [ ] **Step 3:** Implement. `useSafeToSpend` passes the sum of `billSpends(useBills(null), cycleBack(today, day, 1).start, cycle.end)`. SafeCard adds a line `sp_safe_bills` ("{x} set aside for unpaid bills") when above 0. `MonthlySpend` concatenates `billSpends(bills, first shown month's start, this cycle's end)` to the spends; Average a day keeps counting only dated-up-to-today saved spends. The reminders handler passes the same `billsDue` from the personal bills it already loads.
- [ ] **Step 4: e2e** `a new bill shows in this month at once, and paying it doesn't count twice`: add a ₹8,000 rent due today; Month total ₹8,000; Safe to spend lower by ₹8,000 ÷ days left; Mark paid; total still ₹8,000 and safe figure unchanged; Undo; still ₹8,000.
- [ ] **Step 5:** Run core, function and e2e tests: pass. Commit `Unpaid bills count in the graph and Safe to spend`.

### Task 4: Link a bill to an event or tab

**Files:**
- Create: `supabase/migrations/20261227000100_bill_links.sql`, `supabase/tests/99j_bill_links.test.sql`
- Modify: `packages/api/src/recurring.ts`, `sync.ts`, `database.types.ts` (`pnpm db:types`); `apps/user/src/bills/BillSheet.tsx`, `data.ts`; `apps/user/src/sync/overlays/recurring.ts`, `spends.ts`; `apps/user/e2e/fake-supabase.ts`
- Test: the SQL file, `apps/user/e2e/recurring.spec.ts`

**Interfaces:**
- Columns `event_id uuid references spend_events on delete set null`, `tab_id uuid references credit_tabs on delete set null`, not both.
- `BillFields` gains `event_id: string | null; tab_id: string | null`; `BillPay` gains `eventId?: string | null; tabId?: string | null` (for what the phone shows; the server uses the bill's own link).

- [ ] **Step 1: SQL tests** — `bill_pay` puts the bill's `event_id` / `tab_id` on the spend; with the tab closed or the event closed the spend saves unlinked; a project bill keeps both null; a bill saved or restored naming another user's event or tab stores null; `bill_unpay` removes the linked spend; export then restore keeps the link.
- [ ] **Step 2:** `pnpm db:test` fails.
- [ ] **Step 3:** Migration: the columns, a before-insert/update trigger that nulls links that aren't the bill owner's (and on project bills), and `bill_pay` recreated with the two values (only while the tab/event is open).
- [ ] **Step 4:** `pnpm db:types && pnpm db:test`: pass.
- [ ] **Step 5: e2e** — with no event or tab the form saves with "None"; choose an event, mark paid, the event total includes it; choose a tab, mark paid, the tab's due rises; an event made offline can be chosen and syncs in order.
- [ ] **Step 6:** Field "Link to Event / Tab (Optional)" (`rb_link`): a select with "None", an Events group (`useOpenEvents`) and a Tabs group (`useOpenTabs`), personal bills only; `bill.add`/`bill.edit` need the chosen event or tab. Optimistic spend carries `eventId`/`tabId`, and `tab.delete`/`event.delete` clear them on bills.
- [ ] **Step 7:** Run `/recurring.spec.ts /offline-sync.spec.ts /your-data.spec.ts`: pass. Commit `Rent and bills: optional link to an event or tab`.

### Task 5: Checks, docs and zip

- [ ] **Step 1:** `pnpm typecheck && pnpm lint && pnpm test && pnpm db:test`, the full user and admin e2e, `deno check` of send-reminders after `pnpm functions:copy-core`.
- [ ] **Step 2:** Screenshots of the four changes, light and dark, 390px and 1280px.
- [ ] **Step 3:** HANDOFF: release order **1. `db push` 2. deploy `send-reminders` 3. push the site**.
- [ ] **Step 4:** Build the zip as in HANDOFF §15 with a new folder name `debt-free-fixes-27dec`; run its script on a fresh clone of the public repo and diff against `git archive HEAD`: no difference.
