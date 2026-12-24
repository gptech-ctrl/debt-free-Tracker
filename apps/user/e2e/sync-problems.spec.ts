import { allDebts } from './redesign-helpers';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';
import { expectFits } from './fits';

/** The "Couldn't sync" page: what couldn't land, why, and Keep mine / Try again / Discard. */
const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;
let uid: string;

async function signIn(page: Page) {
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
  uid = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' }).id;
  sb.rows('user_settings').push({
    user_id: uid,
    strategy: 'avalanche',
    extra_monthly: 0,
    budget: { income: 60000, preset: 'jars', salary_day: 1 },
    retirement: {},
    npv: {},
    habits: {},
    reminders: {},
    last_savings_tab: null,
  });
});

/** The row of the stuck change named `title`. */
const stuck = (page: Page, title: string) =>
  page.locator('main').getByText(title, { exact: true }).locator('../..');

test('a refused own change shows with Try again and Discard', async ({ page }) => {
  sb.rows('credit_tabs').push({
    id: 'tab-1',
    user_id: uid,
    shop: 'Kumar Hardware',
    purpose: null,
    clear_by: null,
    opened_on: '2026-12-01',
    closed_at: null,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
  });
  await signIn(page);
  await page.goto('/spend/tabs/tab-1');
  await page.getByRole('button', { name: '+ Purchase' }).click();
  const add = page.getByRole('dialog', { name: 'Add an expense' });
  await add.getByLabel('Amount (₹)').fill('700');
  await add.getByLabel('Note (optional)').fill('Putty');
  // The tab is closed (elsewhere) while the form is open.
  sb.rows('credit_tabs')[0]!.closed_at = '2026-12-20T00:00:00Z';
  await add.getByRole('button', { name: 'Bills' }).click();
  await expect(page.getByText("Couldn't sync: Putty")).toBeVisible();

  await page.getByRole('link', { name: "1 change couldn't sync. Review" }).click();
  await expect(page).toHaveURL(/\/sync$/);
  await expect(page.getByRole('heading', { level: 1, name: "Couldn't sync" })).toBeVisible();
  const row = stuck(page, 'Putty');
  await expect(row).toContainText('₹700');
  await expect(row).toContainText('Not saved: This tab is closed. Reopen it to add purchases.');
  await expect(row.getByRole('button', { name: 'Try again' })).toBeVisible();
  await expect(row.getByRole('button', { name: 'Keep mine' })).toHaveCount(0);

  const discard = row.getByRole('button', { name: 'Discard' });
  await discard.click();
  await expect(row.getByRole('button', { name: 'Tap again to discard' })).toBeVisible();
  await row.getByRole('button', { name: 'Tap again to discard' }).click();
  await expect(page.getByRole('heading', { name: 'Everything is synced.' })).toBeVisible();
  await expect(page.getByRole('link', { name: /couldn't sync/ })).toHaveCount(0);

  // Gone from the phone too: a reload doesn't bring it back.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Everything is synced.' })).toBeVisible();
  await page.goto('/spend');
  await expect(page.getByText('Putty')).toHaveCount(0);
  expect(sb.rows('expenses')).toHaveLength(0);
});

test('discarding a stuck debt also discards its queued payment', async ({ page, context }) => {
  // The server refuses the new debt.
  await page.route(/\/rest\/v1\/debts/, (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({ code: '23514', message: 'check violation' }),
        })
      : route.fallback(),
  );
  await signIn(page);
  await page.goto('/debts');
  await allDebts(page);
  await expect(page.getByRole('heading', { name: 'No debts yet' })).toBeVisible();
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Add first debt' }).click();
  await page.getByRole('button', { name: 'Loan / EMI' }).click();
  const sheet = page.getByRole('dialog', { name: 'New debt' });
  await sheet.getByLabel('Name *').fill('Bike loan');
  await sheet.getByLabel('Outstanding balance (₹) *').fill('100000');
  await sheet.getByLabel('Interest rate (% a year) *').fill('12');
  await sheet.getByLabel('Due day of the month *').fill('5');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden();
  await allDebts(page);
  await page.getByRole('button', { name: /Bike loan/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Record payment' }).click();
  const pay = page.getByRole('dialog', { name: 'Record payment · Bike loan' });
  await pay.getByLabel('Amount').fill('10000');
  await pay.getByRole('button', { name: 'Save' }).click();
  await expect(pay).toBeHidden();

  await context.setOffline(false);
  await page.getByRole('link', { name: "2 changes couldn't sync. Review" }).click();
  const debt = stuck(page, 'Bike loan').first(); // then its payment, named the same
  await expect(debt).toContainText('Not saved:');
  await expect(page.getByText("Waits for “Bike loan”, which couldn't sync.")).toBeVisible();
  await expect(page.locator('main').getByRole('button', { name: 'Discard' })).toHaveCount(2);

  await debt.getByRole('button', { name: 'Discard' }).click();
  await debt.getByRole('button', { name: 'Tap again to discard 2 changes' }).click();
  await expect(page.getByRole('heading', { name: 'Everything is synced.' })).toBeVisible();
  // Reloaded with the server now taking debts: what was discarded is never sent.
  await page.unroute(/\/rest\/v1\/debts/);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Everything is synced.' })).toBeVisible();
  await page.waitForTimeout(1500);
  await page.goto('/debts');
  await allDebts(page);
  await expect(page.getByRole('heading', { name: 'No debts yet' })).toBeVisible();
  expect(sb.rows('debts')).toHaveLength(0);
  expect(sb.rows('debt_payments')).toHaveLength(0);
});

type Seed = {
  id: string;
  kind: string;
  reason?: string;
  creates?: string[];
  needs?: string[];
  rows?: string[];
  payload?: unknown;
};

/** Puts stuck ops straight into this phone's queue, as a shared clash would leave them. */
async function seedStuck(page: Page, ops: Seed[], before?: () => void) {
  const full = ops.map((o, i) => ({
    creates: [],
    needs: [],
    ...o,
    uid,
    seq: 1000 + i,
    payload: {},
    base: '2026-12-01T00:00:00Z',
    rows: [`row-${o.id}`],
    ...(o.rows && { rows: o.rows }),
    ...(o.payload !== undefined && { payload: o.payload }),
    label: { area: o.kind.startsWith('biz') ? 'biz' : 'split', title: `Item ${o.id}` },
    createdAt: '2026-12-20T10:00:00Z',
    status: !o.reason ? 'blocked' : o.reason === 'refused' ? 'refused' : 'conflict',
    tries: 1,
  }));
  await page.evaluate(async (ops) => {
    const db = await new Promise<IDBDatabase>((ok, no) => {
      const r = indexedDB.open('dft-sync');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
    });
    const tx = db.transaction('kv', 'readwrite');
    // The key format of idbStore's opKey in apps/user/src/sync/store.ts.
    for (const op of ops)
      tx.objectStore('kv').put(op, `op.${op.uid}.${String(op.seq).padStart(12, '0')}.${op.id}`);
    await new Promise((ok) => (tx.oncomplete = ok));
    db.close();
  }, full);
  before?.();
  await page.reload();
}

test('Keep mine is not offered for closed, locked or removed, nor for a deleted row an update cannot remake', async ({
  page,
}) => {
  await signIn(page);
  await page.goto('/sync');
  await expect(page.getByRole('heading', { name: 'Everything is synced.' })).toBeVisible();
  await seedStuck(page, [
    { id: 'a', kind: 'split.expense.save', reason: 'changed' },
    { id: 'b', kind: 'biz.expense.save', reason: 'closed' },
    { id: 'c', kind: 'split.expense.save', reason: 'locked' },
    { id: 'd', kind: 'split.group.save', reason: 'removed' },
    { id: 'e', kind: 'biz.order.status', reason: 'deleted' },
    { id: 'f', kind: 'biz.order.status', reason: 'changed' },
  ]);
  const row = (id: string) => stuck(page, `Item ${id}`);
  await expect(row('a')).toContainText('Someone else changed this after you last saw it.');
  await expect(row('a').getByRole('button', { name: 'Keep mine' })).toBeVisible();
  // An update-only change can't make its row again, but can still win over another's edit.
  await expect(row('f').getByRole('button', { name: 'Keep mine' })).toBeVisible();
  await expect(row('b')).toContainText("This was closed, so it can't change.");
  await expect(row('c')).toContainText('This is view-only now.');
  await expect(row('d')).toContainText("You're no longer in this group or project.");
  await expect(row('e')).toContainText('Someone else deleted this.');
  for (const id of ['b', 'c', 'd', 'e']) {
    await expect(row(id).getByRole('button', { name: 'Keep mine' }), id).toHaveCount(0);
    await expect(row(id).getByRole('button', { name: 'Discard' }), id).toBeVisible();
  }
  // Closed, view-only or removed can't be tried again: only Discard.
  for (const id of ['b', 'c', 'd'])
    await expect(row(id).getByRole('button', { name: 'Try again' }), id).toHaveCount(0);
  await page.waitForTimeout(800); // the rows' entry animation settles
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual(
    [],
  );
});

test('empty state says Everything is synced.', async ({ page }) => {
  await signIn(page);
  await page.goto('/more');
  await page
    .getByRole('region', { name: 'More' })
    .getByRole('button', { name: 'Sync', exact: true })
    .click();
  await expect(page).toHaveURL(/\/sync$/);
  await expect(page.getByRole('heading', { name: 'Everything is synced.' })).toBeVisible();
});

test('the list fits at 320 px in Malayalam, with a Discard armed', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await signIn(page);
  await page.goto('/sync');
  await expect(page.getByRole('heading', { name: 'Everything is synced.' })).toBeVisible();
  await seedStuck(
    page,
    [
      { id: 'a', kind: 'split.group.save', reason: 'changed', creates: ['g1'] },
      { id: 'b', kind: 'split.expense.save', needs: ['g1'] },
      { id: 'c', kind: 'biz.expense.save', reason: 'closed' },
    ],
    () => {
      sb.users[0]!.lang = 'ml';
    },
  );
  await page.evaluate(() => localStorage.setItem('dft.lang', 'ml'));
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ml');
  const row = stuck(page, 'Item a');
  await row.getByRole('button', { name: 'ഉപേക്ഷിക്കുക' }).click();
  await expect(
    row.getByRole('button', { name: '2 മാറ്റങ്ങൾ ഉപേക്ഷിക്കാൻ വീണ്ടും ടാപ്പ് ചെയ്യുക' }),
  ).toBeVisible();
  await page.waitForTimeout(800); // the rows' entry animation settles
  await expectFits(page.locator('main'));
});

test("a row that couldn't sync shows a red tag, not a link inside its button", async ({ page }) => {
  sb.rows('debts').push({
    id: 'loan-1',
    user_id: uid,
    type: 'loan',
    name: 'Bike loan',
    balance: 90750,
    original_amount: 100000,
    interest_rate: 9,
    emi: 10000,
    due_day: 5,
    closed: false,
    is_sample: false,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  });
  sb.rows('debt_payments').push({
    id: 'pay-1',
    debt_id: 'loan-1',
    user_id: uid,
    paid_on: '2026-12-02',
    amount: 10000,
    interest_part: 750,
    principal_part: 9250,
    months_applied: null,
    created_at: '2026-12-02T00:00:00Z',
    updated_at: '2026-12-02T00:00:00Z',
  });
  await signIn(page);
  await seedStuck(page, [
    {
      id: 'a',
      kind: 'debtPayment.update',
      reason: 'refused',
      rows: ['pay-1', 'loan-1'],
      payload: { id: 'pay-1', amount: 10000, date: '2026-12-02' },
    },
  ]);
  await page.goto('/debts');
  await allDebts(page);
  const nested = page.locator(':is(button, [role=button]) a');
  // The list row's button sits beside its right column, so the link there is not nested.
  await expect(page.getByRole('link', { name: "Couldn't sync", exact: true })).toBeVisible();
  await expect(nested).toHaveCount(0);
  await page.getByRole('button', { name: /Bike loan/ }).click();
  const pay = page.getByRole('dialog').getByRole('button', { name: /₹10,000/ });
  await expect(pay).toContainText("Couldn't sync");
  await expect(nested).toHaveCount(0);
});
