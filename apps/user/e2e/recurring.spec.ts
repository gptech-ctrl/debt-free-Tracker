import { expect, test, type Page } from '@playwright/test';
import { billDue, startOfDay, toLocalISODate, type BillEvery } from '@dft/core';
import { FakeSupabase } from './fake-supabase';
import { expectFits } from './fits';

/** Rent and utility bills to pay: the user's own, and those of a business project. */
const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
  const u = sb.addUser({ email: 'anu@example.com', password: PW, fullName: 'Anu Thomas' });
  sb.rows('user_settings').push({ user_id: u.id, strategy: 'avalanche', extra_monthly: 0 });
});

async function signIn(page: Page) {
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('anu@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'No debts yet' })).toBeVisible();
}

/** Signed in with the plum cake sample project (Anu and Riya), open on its Expenses tab. */
async function openProject(page: Page) {
  await signIn(page);
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByText('You can be debt-free by')).toBeVisible();
  await page.goto('/business');
  await page.getByRole('button', { name: /Christmas plum cake/ }).click();
  await page.getByRole('link', { name: 'Expenses', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Rent & bills' })).toBeVisible();
}

/** The day `n` days from today. */
const day = (n: number) => {
  const d = startOfDay();
  d.setDate(d.getDate() + n);
  return toLocalISODate(d);
};

const bills = () => sb.rows('recurring_bills');
function seedBill(name: string, due: string, more: Record<string, unknown> = {}) {
  bills().push({
    id: `b0000000-0000-4000-8000-00000000000${bills().length}`,
    user_id: sb.users[0]!.id,
    project_id: null,
    kind: 'rent',
    name,
    details: null,
    amount: 12000,
    every_months: 1,
    start_date: due,
    paid_count: 0,
    last_entry: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...more,
  });
}

/** A bill's row in a list. */
const row = (page: Page, name: string) =>
  page
    .getByRole('main')
    .locator('.ui-stagger > div:not([data-bill])')
    .filter({ has: page.getByText(name, { exact: true }) });
const sheet = (page: Page) => page.getByRole('dialog');
const undo = (page: Page) => page.getByRole('button', { name: 'Undo' }).click();

test('add rent and an electricity bill: checks, order, edit and delete', async ({ page }) => {
  await signIn(page);
  await page.goto('/more');
  await page.getByRole('button', { name: 'Rent & bills', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Rent & bills' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'No rent or bills yet' })).toBeVisible();

  await page.getByRole('button', { name: 'Add rent or bill' }).click();
  const s = sheet(page);
  await expect(s.getByRole('group', { name: 'Type' }).getByRole('button')).toHaveText([
    'Rent',
    'Electricity',
    'Water',
    'Gas',
    'Internet',
    'Phone',
    'Others',
  ]);
  await expect(s.getByLabel('Frequency').locator('option')).toHaveText([
    'Monthly',
    'Every 2 months',
    'Quarterly',
    'Yearly',
  ]);
  const save = s.getByRole('button', { name: 'Save', exact: true });
  await save.click();
  await expect(s.getByText("Enter the name. It's needed to save.")).toBeVisible();
  await expect(s.getByLabel('Name *')).toBeFocused();
  await s.getByLabel('Name *').fill('Flat rent');
  await save.click();
  await expect(s.getByText('Enter an amount above zero, for example 8000.')).toBeVisible();
  await s.getByLabel('Amount *').fill('12000');
  await save.click();
  await expect(s.getByText("Enter the first due date. It's needed to save.")).toBeVisible();
  await s.getByLabel('First due date *').fill(day(5));
  await expectFits(s);
  await save.click();
  await expect(s).toBeHidden();
  await expect(row(page, 'Flat rent')).toContainText('in 5 days · Monthly');
  await expect(row(page, 'Flat rent')).toContainText('₹12,000');

  // A second one, already late: it comes first.
  await page.getByRole('button', { name: 'Add rent or bill' }).click();
  await s.getByRole('button', { name: 'Electricity' }).click();
  await s.getByLabel('Name *').fill('KSEB');
  await s.getByLabel('Details (optional)').fill('Consumer 1157');
  await s.getByLabel('Amount *').fill('1850');
  await s.getByLabel('Frequency').selectOption('Every 2 months');
  await s.getByLabel('First due date *').fill(day(-3));
  await save.click();
  await expect(row(page, 'KSEB')).toContainText(
    'Overdue · 3 days late · Every 2 months · Consumer 1157',
  );
  await expect(row(page, 'KSEB')).toHaveCount(1);
  await expect(page.getByRole('main').locator('.ui-stagger > div').first()).toContainText('KSEB');
  await expect
    .poll(() => bills().map((b) => [b.kind, b.name, b.details, b.amount, b.every_months]))
    .toEqual([
      ['rent', 'Flat rent', null, 12000, 1],
      ['electricity', 'KSEB', 'Consumer 1157', 1850, 2],
    ]);

  // Others says what it is.
  await row(page, 'KSEB').getByRole('button', { name: /^KSEB/ }).click();
  await s.getByRole('button', { name: 'Others' }).click();
  await s.getByLabel('Describe it *').fill(' ');
  await s.getByRole('button', { name: 'Save changes' }).click();
  await expect(s.getByText('Add a short description for Others.')).toBeVisible();
  await s.getByLabel('Describe it *').fill('Generator');
  await s.getByRole('button', { name: 'Save changes' }).click();
  await expect.poll(() => bills()[1]).toMatchObject({ kind: 'other', details: 'Generator' });

  await row(page, 'KSEB').getByRole('button', { name: /^KSEB/ }).click();
  await s.getByRole('button', { name: 'Delete' }).click();
  await s.getByRole('button', { name: 'Tap again to delete' }).click();
  await expect(row(page, 'KSEB')).toHaveCount(0);
  await expect.poll(() => bills().length).toBe(1);
});

for (const [kind, category] of [
  ['rent', 'rent'],
  ['electricity', 'bills'],
])
  test(`Mark paid (${kind}): the spend, the next date, and Undo of both`, async ({ page }) => {
    seedBill('Home', day(-3), { kind });
    await signIn(page);
    await page.goto('/bills');
    await row(page, 'Home').getByRole('button', { name: 'Mark paid' }).click();
    const s = sheet(page);
    // Last time's amount, which can be changed.
    await expect(s.getByLabel('Amount *')).toHaveValue('12000');
    await expect(s.getByLabel('Paid by')).toHaveCount(0);
    await s.getByLabel('Amount *').fill('0');
    await s.getByRole('button', { name: 'Mark paid' }).click();
    await expect(s.getByText(/^Enter an amount above zero/)).toBeVisible();
    await s.getByLabel('Amount *').fill('12500');
    await expectFits(s);
    await s.getByRole('button', { name: 'Mark paid' }).click();
    await expect(s).toBeHidden();
    await expect(row(page, 'Home')).not.toContainText('Overdue');
    await expect(row(page, 'Home')).toContainText('₹12,500');
    await expect.poll(() => sb.rows('expenses')).toHaveLength(1);
    expect(sb.rows('expenses')[0]).toMatchObject({
      amount: 12500,
      jar: 'needs',
      category,
      note: 'Home',
      spent_on: day(0),
      paid_with: null,
    });
    expect(bills()[0]).toMatchObject({ paid_count: 1, amount: 12500 });

    await undo(page);
    await expect(row(page, 'Home')).toContainText('Overdue · 3 days late');
    await expect(row(page, 'Home')).toContainText('₹12,000');
    await expect.poll(() => sb.rows('expenses')).toHaveLength(0);
    expect(bills()[0]).toMatchObject({ paid_count: 0, amount: 12000 });
  });

test('project rent: Paid by a partner, an expense paid in full, Undo', async ({ page }) => {
  await openProject(page);
  const before = sb.rows('bpt_expenses').length;
  await page.getByRole('button', { name: 'Add rent or bill' }).click();
  const s = sheet(page);
  await s.getByLabel('Name *').fill('Shop rent');
  await s.getByLabel('Amount *').fill('9000');
  await s.getByLabel('First due date *').fill(day(0));
  await s.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(row(page, 'Shop rent')).toContainText('Due today · Monthly');
  const pid = sb.rows('bpt_projects')[0]!.id;
  await expect.poll(() => bills()[0]).toMatchObject({ project_id: pid, user_id: null });

  await row(page, 'Shop rent').getByRole('button', { name: 'Mark paid' }).click();
  await expect(s.getByLabel('Paid by').locator('option')).toHaveText(['Anu Thomas (you)', 'Riya']);
  await s.getByLabel('Paid by').selectOption('Riya');
  await s.getByRole('button', { name: 'Mark paid' }).click();
  await expect(page.locator('[data-bill="Shop rent"]')).toContainText('Paid by Riya');
  await expect(row(page, 'Shop rent')).not.toContainText('Due today');
  await expect.poll(() => sb.rows('bpt_expenses').length).toBe(before + 1);
  const made = sb.rows('bpt_expenses').at(-1)!;
  expect(made).toMatchObject({ title: 'Shop rent', amount: 9000, category: 'other' });
  const riya = sb.rows('bpt_partners').find((x) => x.display_name === 'Riya')!;
  expect(sb.rows('bpt_expense_payments').find((x) => x.expense_id === made.id)).toMatchObject({
    amount: 9000,
    paid_by: riya.id,
  });

  await undo(page);
  await expect(page.locator('[data-bill="Shop rent"]')).toHaveCount(0);
  await expect(row(page, 'Shop rent')).toContainText('Due today');
  await expect.poll(() => sb.rows('bpt_expenses').length).toBe(before);
  expect(bills()[0]).toMatchObject({ paid_count: 0 });

  // Changed after it synced, then changed again: no clash with ourselves.
  for (const amount of ['9500', '9900']) {
    await row(page, 'Shop rent')
      .getByRole('button', { name: /^Shop rent/ })
      .click();
    await s.getByLabel('Amount *').fill(amount);
    await s.getByRole('button', { name: 'Save changes' }).click();
    await expect.poll(() => bills()[0]!.amount).toBe(Number(amount));
  }
  // Not one of my own bills.
  await page.goto('/bills');
  await expect(page.getByRole('heading', { name: 'No rent or bills yet' })).toBeVisible();
});

test('a project with no expenses has its bills; closed, they are read-only', async ({ page }) => {
  await openProject(page);
  const project = String(sb.rows('bpt_projects')[0]!.id);
  sb.tables.bpt_expenses = [];
  seedBill('Shop rent', day(2), { project_id: project, user_id: null });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'No expenses yet' })).toBeVisible();
  await expect(row(page, 'Shop rent').getByRole('button', { name: 'Mark paid' })).toBeVisible();

  sb.touch('bpt_projects', project, { status: 'closed' });
  await page.reload();
  await expect(row(page, 'Shop rent')).toContainText('in 2 days');
  await expect(row(page, 'Shop rent').getByRole('button')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add rent or bill' })).toHaveCount(0);

  sb.tables.recurring_bills = [];
  await page.reload();
  await expect(page.getByRole('heading', { name: 'No expenses yet' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Rent & bills' })).toHaveCount(0);
});

test("Home: Due now has my late bills and this month's, with or without debts", async ({
  page,
}) => {
  const now = startOfDay();
  const monthEnd = (n: number) =>
    toLocalISODate(new Date(now.getFullYear(), now.getMonth() + n + 1, 0));
  seedBill('Flat rent', monthEnd(0));
  seedBill('KSEB', monthEnd(-1), { kind: 'electricity' });
  seedBill('Water', monthEnd(1), { kind: 'water' });
  seedBill('Shop rent', day(-1), { user_id: null, project_id: 'p1' });
  await signIn(page);
  await page.goto('/due');
  await expect(
    page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Home' }),
  ).toHaveAttribute('aria-current', 'page');
  const due = page.getByRole('region', { name: 'Due now' });
  const names = due.locator('.ui-stagger > div');
  await expect(names).toHaveText([/^KSEB.*Overdue/, /^Flat rent/]);
  await page.goto('/');
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByText('You can be debt-free by')).toBeVisible();
  await page.goto('/due');
  await expect(due.getByText('Activa scooter loan')).toBeVisible();
  await expect(names.nth(0)).toContainText('KSEB');
  await expect(names.nth(1)).toContainText('Flat rent');
  await expect(due.getByText(/^(Water|Shop rent)$/)).toHaveCount(0);

  await names.nth(1).getByRole('button', { name: 'Mark paid' }).click();
  await sheet(page).getByRole('button', { name: 'Mark paid' }).click();
  await expect(due.getByText('Flat rent')).toHaveCount(0);
  await expect(sheet(page)).toBeHidden();
  await undo(page);
  await expect(due.getByText('Flat rent')).toBeVisible();
});

test('offline: add from the + menu and pay; both land once back online', async ({
  page,
  context,
}) => {
  await signIn(page);
  await page.goto('/bills');
  await expect(page.getByRole('heading', { name: 'No rent or bills yet' })).toBeVisible();
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const s = sheet(page);
  await s.getByRole('button', { name: /^Rent & bills/ }).click();
  await s.getByLabel('Name *').fill('Flat rent');
  await s.getByLabel('Amount *').fill('12000');
  await s.getByLabel('Frequency').selectOption('Yearly');
  await s.getByLabel('First due date *').fill(day(-1));
  await s.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(row(page, 'Flat rent')).toContainText('Waiting to sync');
  await row(page, 'Flat rent').getByRole('button', { name: 'Mark paid' }).click();
  await s.getByRole('button', { name: 'Mark paid' }).click();
  await expect(row(page, 'Flat rent')).not.toContainText('Overdue');
  expect(bills()).toHaveLength(0);

  await context.setOffline(false);
  await expect.poll(() => bills()[0]).toMatchObject({ name: 'Flat rent', paid_count: 1 });
  expect(sb.rows('expenses')).toHaveLength(1);
  await expect(row(page, 'Flat rent').getByText('Waiting to sync')).toHaveCount(0);
  const b = bills()[0]!;
  expect(billDue(String(b.start_date), b.every_months as BillEvery, 1) > day(300)).toBe(true);
});

test('paid on another phone while Mark paid is open: refused, not recorded twice', async ({
  page,
}) => {
  seedBill('Home', day(-3));
  await signIn(page);
  await page.goto('/bills');
  await row(page, 'Home').getByRole('button', { name: 'Mark paid' }).click();
  sb.touch('recurring_bills', String(bills()[0]!.id), { paid_count: 1, last_entry: 'other' });
  // Back to the app after a while: the list is fetched again under the sheet.
  await page.clock.setFixedTime(Date.now() + 60_000);
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
  await expect(row(page, 'Home')).not.toContainText('Overdue');
  await sheet(page).getByRole('button', { name: 'Mark paid' }).click();
  await expect(page.getByText("1 change couldn't sync. Review")).toBeVisible();
  expect(sb.rows('expenses')).toHaveLength(0);
  expect(bills()[0]).toMatchObject({ paid_count: 1 });
  // The spend shown on this phone only says so.
  await page.goto('/spend');
  await expect(
    page.getByRole('main').getByRole('button', { name: /Home.*Couldn't sync/ }),
  ).toBeVisible();
});

test("project: a refused payment's expense says it couldn't sync", async ({ page }) => {
  await openProject(page);
  const project = String(sb.rows('bpt_projects')[0]!.id);
  seedBill('Shop rent', day(-3), { project_id: project, user_id: null });
  await page.reload();
  await row(page, 'Shop rent').getByRole('button', { name: 'Mark paid' }).click();
  sb.touch('recurring_bills', String(bills()[0]!.id), { paid_count: 1, last_entry: 'other' });
  await sheet(page).getByRole('button', { name: 'Mark paid' }).click();
  await expect(page.locator('[data-bill="Shop rent"]')).toContainText("Couldn't sync");
});

test('a 51st bill is refused and says why', async ({ page }) => {
  for (let i = 10; i < 60; i++)
    seedBill(`Bill ${i}`, day(3), { id: `b0000000-0000-4000-8000-0000000000${i}` });
  await signIn(page);
  await page.goto('/bills');
  await page.getByRole('button', { name: 'Add rent or bill' }).click();
  const s = sheet(page);
  await s.getByLabel('Name *').fill('One more');
  await s.getByLabel('Amount *').fill('100');
  await s.getByLabel('First due date *').fill(day(5));
  await s.getByRole('button', { name: 'Save', exact: true }).click();
  await row(page, 'One more').getByRole('link', { name: "Couldn't sync" }).click();
  await expect(page.getByText('You can keep up to 50 bills in a list.')).toBeVisible();
  expect(bills()).toHaveLength(50);
});

test('offline: paid, then Undo before reconnecting, leaves nothing', async ({ page, context }) => {
  seedBill('Home', day(-3));
  await signIn(page);
  await page.goto('/bills');
  await expect(row(page, 'Home')).toBeVisible();
  await context.setOffline(true);
  await row(page, 'Home').getByRole('button', { name: 'Mark paid' }).click();
  await sheet(page).getByRole('button', { name: 'Mark paid' }).click();
  await expect(row(page, 'Home')).toContainText('Waiting to sync');
  await undo(page);
  await expect(row(page, 'Home')).toContainText('Overdue · 3 days late');
  await expect(row(page, 'Home')).not.toContainText('Waiting to sync');
  await context.setOffline(false);
  await expect(page.getByText("You're offline")).toHaveCount(0);
  await page.waitForLoadState('networkidle');
  expect(sb.calls.filter((c) => c.path.includes('/rpc/bill_'))).toHaveLength(0);
  expect(sb.rows('expenses')).toHaveLength(0);
  expect(bills()[0]).toMatchObject({ paid_count: 0 });
});

test('fits at 320px in Malayalam: the page, both sheets, Home and the More row', async ({
  page,
}) => {
  seedBill('തിരുവനന്തപുരത്തെ വീടിന്റെ വാടക', day(-12), {
    amount: 125000,
    every_months: 2,
    details: 'ഉടമ: രാധാകൃഷ്ണൻ നായർ',
  });
  await signIn(page);
  sb.users[0]!.lang = 'ml';
  await page.evaluate(() => localStorage.setItem('dft.lang', 'ml'));
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('/more');
  const more = page.getByRole('main').getByRole('button', { name: 'വാടകയും ബില്ലുകളും' });
  await expect(more).toBeVisible();
  await expectFits(more);
  await more.click();
  const pay = page.getByRole('main').getByRole('button', { name: 'അടച്ചു', exact: true });
  await expect(pay).toBeVisible();
  await expectFits(page.getByRole('main'));
  await pay.click();
  await expectFits(sheet(page));
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'വാടക / ബിൽ ചേർക്കുക' }).click();
  await expectFits(sheet(page));
  await page.keyboard.press('Escape');
  await page.goto('/');
  await expect(pay).toBeVisible();
  await expectFits(page.getByRole('main'));
});

const stamps = { created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' };
function seedEventAndTab() {
  const user_id = sb.users[0]!.id;
  sb.rows('spend_events').push({
    id: 'e0000000-0000-4000-8000-000000000001',
    user_id,
    name: 'Wedding',
    kind: 'other',
    start_date: '2026-01-01',
    end_date: null,
    budget: null,
    notes: null,
    closed_at: null,
    ...stamps,
  });
  sb.rows('credit_tabs').push({
    id: 'c0000000-0000-4000-8000-000000000001',
    user_id,
    shop: 'Corner store',
    purpose: null,
    clear_by: null,
    opened_on: '2026-01-01',
    closed_at: null,
    ...stamps,
  });
}

test('a bill linked to an event: saved, and the payment counts there', async ({ page }) => {
  await signIn(page);
  seedEventAndTab();
  await page.goto('/bills');
  await page.getByRole('button', { name: 'Add rent or bill' }).click();
  const s = sheet(page);
  const link = s.getByLabel('Link to Event / Tab (Optional)');
  await expect(link).toHaveValue('');
  await expect(link.locator('option')).toHaveText(['None', 'Wedding', 'Corner store']);
  await s.getByLabel('Name *').fill('Hall');
  await s.getByLabel('Amount *').fill('900');
  await s.getByLabel('First due date *').fill(day(0));
  await link.selectOption({ label: 'Wedding' });
  await expectFits(s);
  await s.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => bills()[0]?.event_id).toBe('e0000000-0000-4000-8000-000000000001');
  await row(page, 'Hall').getByRole('button', { name: 'Mark paid' }).click();
  await sheet(page).getByRole('button', { name: 'Mark paid' }).click();
  await expect.poll(() => sb.rows('expenses')[0]?.event_id).toBe(bills()[0]!.event_id);
  await page.goto('/spend#events');
  await expect(page.locator('[data-event="Wedding"]')).toContainText('₹900');
});

test('a bill linked to a tab: paid offline, the tab owes it at once', async ({ page }) => {
  seedBill('Cans', day(0), { amount: 700, tab_id: 'c0000000-0000-4000-8000-000000000001' });
  seedEventAndTab();
  await signIn(page);
  await page.route(/rpc\/bill_pay/, (r) => r.abort('internetdisconnected'));
  await page.goto('/bills');
  await row(page, 'Cans').getByRole('button', { name: 'Mark paid' }).click();
  await sheet(page).getByRole('button', { name: 'Mark paid' }).click();
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Spend' }).click();
  await page.getByTestId('spend-pills').getByRole('button', { name: 'Shop tabs' }).click();
  await expect(page.locator('[data-tab="Corner store"]')).toContainText('₹700 due');
  await page.unroute(/rpc\/bill_pay/);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => sb.rows('expenses')[0]?.tab_id).toBe(bills()[0]!.tab_id);
});

test('a bill saved with no link sends none, so it saves before the database update', async ({
  page,
}) => {
  await signIn(page);
  await page.goto('/bills');
  await page.getByRole('button', { name: 'Add rent or bill' }).click();
  const s = sheet(page);
  await s.getByLabel('Name *').fill('Water');
  await s.getByLabel('Amount *').fill('200');
  await s.getByLabel('First due date *').fill(day(0));
  await s.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => bills()).toHaveLength(1);
  expect(Object.keys(bills()[0]!)).not.toContain('event_id');
  expect(Object.keys(bills()[0]!)).not.toContain('tab_id');
});
