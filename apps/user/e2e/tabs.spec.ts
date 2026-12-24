import { openAdd } from './redesign-helpers';
import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';
import { expectFits } from './fits';

/** Shop tabs: things taken on credit from one shop and paid off later, in parts or in full. */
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

test('open a tab, buy more on it, pay in parts, close it, delete it in Edit tab (spends stay)', async ({
  page,
}) => {
  await signIn(page);
  await page.goto('/spend#tabs');
  const section = page.getByRole('region', { name: 'Shop tabs' });
  await expect(section.getByText('Things you took on credit')).toBeVisible();
  await section.getByRole('button', { name: 'Open a tab' }).click();

  const open = page.getByRole('dialog', { name: 'Open a shop tab' });
  await expectFits(open);
  await open.getByLabel('Shop name *').fill('Ravi Paints');
  await open.getByLabel('What is it for?').fill('Home painting');
  await open.getByLabel('First purchase (₹)').fill('30000');
  await open.getByRole('button', { name: 'Needs', exact: true }).click();
  await open.getByRole('button', { name: 'Open tab' }).click();
  await expect(open).toBeHidden();

  // The first purchase is an ordinary spend on the tab, not on a card.
  await expect.poll(() => sb.rows('expenses').length).toBe(1);
  const first = sb.rows('expenses')[0]!;
  expect(first.tab_id).toBe(sb.rows('credit_tabs')[0]!.id);
  expect(first.paid_with ?? null).toBeNull();
  expect(first.jar).toBe('needs');
  await expect(section.getByText('₹30,000 due')).toBeVisible();

  // Tab page: bought / paid / due.
  await section.getByRole('link', { name: /Ravi Paints/ }).click();
  await expect(page).toHaveURL(/\/spend\/tabs\//);
  await expect(page.getByRole('heading', { name: 'Ravi Paints' })).toBeVisible();
  const kpi = (label: string) => page.getByTestId(`tab-${label}`);
  await expect(kpi('bought')).toContainText('₹30,000');
  await expect(kpi('paid')).toContainText('₹0');
  await expect(kpi('due')).toContainText('₹30,000');
  await expectFits(page.locator('main'));

  // + Purchase opens Add spend with this tab picked.
  await page.getByRole('button', { name: '+ Purchase' }).click();
  const add = page.getByRole('dialog', { name: 'Add an expense' });
  await expect(add.getByLabel('Paid from')).toHaveValue(/^tab:/);
  await add.getByLabel('Amount (₹)').fill('5200');
  await add.getByLabel('Note (optional)').fill('Putty and primer');
  await expect(
    add.getByText("Adds ₹5,200 to the tab. You'll owe Ravi Paints ₹35,200."),
  ).toBeVisible();
  await add.getByRole('button', { name: 'Bills' }).click();
  await expect(add).toBeHidden();
  await expect(kpi('bought')).toContainText('₹35,200');
  await expect(page.getByText('Putty and primer')).toBeVisible();

  // Pay part.
  await page.getByRole('button', { name: 'Pay the shop' }).click();
  const pay = page.getByRole('dialog', { name: 'Pay Ravi Paints' });
  await expect(pay.getByText('Due now: ₹35,200')).toBeVisible();
  await pay.getByLabel('Amount (₹) *').fill('15000');
  await expect(pay.getByText("After this you'll still owe ₹20,200.")).toBeVisible();
  await expectFits(pay);
  await pay.getByRole('button', { name: 'Save payment' }).click();
  await expect(pay).toBeHidden();
  await expect(kpi('paid')).toContainText('₹15,000');
  await expect(kpi('due')).toContainText('₹20,200');
  // A payment is not a spend.
  await expect.poll(() => sb.rows('tab_payments').length).toBe(1);
  expect(sb.rows('expenses')).toHaveLength(2);

  // Home shows the open tab.
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Home' }).click();
  await expect(page.getByText('Shop tabs: ₹20,200 due')).toBeVisible();
  await page.goto('/due');
  const card = page.getByRole('region', { name: 'Open shop tabs' });
  await expect(card.getByText('Ravi Paints')).toBeVisible();
  await expect(card.getByText('₹20,200')).toBeVisible();
  await card.getByRole('link', { name: 'Ravi Paints' }).click();

  // Pay the rest with the Full chip.
  await page.getByRole('button', { name: 'Pay the shop' }).click();
  await pay.getByRole('button', { name: 'Full ₹20,200' }).click();
  await expect(pay.getByLabel('Amount (₹) *')).toHaveValue('20200');
  await pay.getByRole('button', { name: 'Save payment' }).click();
  await expect(kpi('due')).toContainText('₹0');

  // Nothing due: closes without asking.
  await page.getByRole('button', { name: 'Close tab' }).click();
  await expect(page.getByText('Closed', { exact: true })).toBeVisible();
  await expect.poll(() => sb.rows('credit_tabs')[0]!.closed_at).toBeTruthy();

  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Home' }).click();
  await expect(page.getByRole('region', { name: 'Open shop tabs' })).toHaveCount(0);
  await page.getByTestId('safe-card').getByRole('link', { name: 'Add an expense' }).click();
  await page.goto('/spend#tabs');
  await section.getByText('Closed tabs (1)').click();
  await section.getByRole('link', { name: /Ravi Paints/ }).click();

  // Deleting is in Edit tab: it says the purchases stay as spends; it takes two taps.
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const edit = page.getByRole('dialog', { name: 'Edit tab' });
  await expect(edit.getByText('Purchases stay in your spending')).toBeVisible();
  await edit.getByRole('button', { name: 'Delete', exact: true }).click();
  await edit.getByRole('button', { name: 'Tap again to delete' }).click();
  await expect(page).toHaveURL(/\/spend$/);
  await expect.poll(() => sb.rows('credit_tabs').length).toBe(0);
  expect(sb.rows('tab_payments')).toHaveLength(0);
  expect(sb.rows('expenses')).toHaveLength(2);
  expect(sb.rows('expenses').every((e) => e.tab_id == null)).toBe(true);
});

test('closing a tab with money still due asks first; a closed tab is not offered for new spends', async ({
  page,
}) => {
  sb.rows('credit_tabs').push(
    {
      id: 'tab-1',
      user_id: uid,
      shop: 'Kumar Hardware',
      purpose: 'Kitchen tap',
      clear_by: null,
      opened_on: '2026-12-01',
      closed_at: null,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    },
    {
      id: 'tab-2',
      user_id: uid,
      shop: 'Old Shop',
      purpose: null,
      clear_by: null,
      opened_on: '2026-01-01',
      closed_at: '2026-02-01T00:00:00Z',
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-02-01T00:00:00Z',
    },
  );
  sb.rows('expenses').push({
    id: 'e-1',
    user_id: uid,
    amount: 1850,
    jar: 'needs',
    category: 'other',
    note: 'Tap',
    spent_on: '2026-12-01',
    paid_with: null,
    tab_id: 'tab-1',
    created_at: '2026-12-01T00:00:00Z',
  });
  await signIn(page);
  await page.goto('/spend');
  await openAdd(page);
  const from = page.getByLabel('Paid from');
  await expect(from.locator('option')).toHaveText([
    'Savings / bank',
    'Kumar Hardware · Kitchen tap',
  ]);

  await page.goto('/spend/tabs/tab-1');
  await page.getByRole('button', { name: 'Close tab' }).click();
  await expect(page.getByText('₹1,850 is still due. Close anyway?')).toBeVisible();
  expect(sb.rows('credit_tabs')[0]!.closed_at).toBeNull();
  await page.getByRole('button', { name: 'Close anyway' }).click();
  await expect(page.getByText('Closed', { exact: true })).toBeVisible();
  // A closed tab can be opened again.
  await page.getByRole('button', { name: 'Reopen tab' }).click();
  await expect(page.getByRole('button', { name: 'Pay the shop' })).toBeVisible();
});

test('a tab that is not yours shows not found', async ({ page }) => {
  await signIn(page);
  await page.goto('/spend/tabs/nope');
  await expect(page.getByText('This tab was not found')).toBeVisible();
  await page.getByRole('link', { name: 'Back to Spending' }).click();
  await expect(page).toHaveURL(/\/spend$/);
});

// ---------------------------------------------------------------- Edit tab, edit payments

function seedTab(over: Record<string, unknown> = {}) {
  sb.rows('credit_tabs').push({
    id: 'tab-1',
    user_id: uid,
    shop: 'Kumar Hardware',
    purpose: 'Kitchen tap',
    clear_by: null,
    opened_on: '2026-12-01',
    closed_at: null,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    ...over,
  });
}
function purchase(id: string, over: Record<string, unknown> = {}) {
  sb.rows('expenses').push({
    id,
    user_id: uid,
    amount: 2000,
    jar: 'wants',
    category: 'other',
    note: 'Tap',
    spent_on: '2026-12-01',
    paid_with: null,
    tab_id: 'tab-1',
    event_id: null,
    created_at: '2026-12-01T10:00:00Z',
    ...over,
  });
}
function payment(over: Record<string, unknown> = {}) {
  sb.rows('tab_payments').push({
    id: 'pay-1',
    user_id: uid,
    tab_id: 'tab-1',
    amount: 500,
    paid_on: '2026-12-05',
    mode: 'cash',
    note: null,
    created_at: '2026-12-05T00:00:00Z',
    updated_at: '2026-12-05T00:00:00Z',
    ...over,
  });
}
async function openEditTab(page: Page) {
  await signIn(page);
  await page.goto('/spend/tabs/tab-1');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  return page.getByRole('dialog', { name: 'Edit tab' });
}
const pressed = (sheet: ReturnType<Page['getByRole']>, name: string) =>
  sheet.getByRole('button', { name, exact: true });

test('Edit tab shows the first purchase prefilled and saves changes to it', async ({ page }) => {
  seedTab();
  purchase('e-1');
  const sheet = await openEditTab(page);
  await expect(sheet.getByLabel('First purchase (₹)')).toHaveValue('2000');
  await expect(sheet.getByLabel('Bought on')).toHaveValue('2026-12-01');
  await expect(pressed(sheet, 'Wants')).toHaveAttribute('aria-pressed', 'true');
  await expect(pressed(sheet, 'Needs')).toHaveAttribute('aria-pressed', 'false');
  // Same footer as every Edit form: Save changes, no Cancel.
  await expect(sheet.getByRole('button', { name: 'Cancel' })).toHaveCount(0);

  await sheet.getByLabel('First purchase (₹)').fill('2500');
  await pressed(sheet, 'Needs').click();
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet).toBeHidden();
  await expect
    .poll(() => sb.rows('expenses').find((e) => e.id === 'e-1'))
    .toMatchObject({ amount: 2500, jar: 'needs', note: 'Tap', tab_id: 'tab-1' });
  expect(sb.rows('expenses')).toHaveLength(1);
  await expect(page.getByTestId('tab-bought')).toContainText('₹2,500');
});

test('a first purchase saved under food stays under food unless a chip is tapped', async ({
  page,
}) => {
  seedTab();
  purchase('e-1', { jar: 'needs', category: 'food', event_id: null });
  const sheet = await openEditTab(page);
  await expect(pressed(sheet, 'Needs')).toHaveAttribute('aria-pressed', 'true');
  await sheet.getByLabel('First purchase (₹)').fill('2100');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet).toBeHidden();
  await expect
    .poll(() => sb.rows('expenses')[0])
    .toMatchObject({ amount: 2100, jar: 'needs', category: 'food' });
});

test('Edit tab with no first purchase adds one when the amount is filled', async ({ page }) => {
  seedTab();
  const sheet = await openEditTab(page);
  await expect(sheet.getByLabel('First purchase (₹)')).toHaveValue('');
  await sheet.getByLabel('First purchase (₹)').fill('1200');
  await pressed(sheet, 'Wants').click();
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => sb.rows('expenses').length).toBe(1);
  expect(sb.rows('expenses')[0]).toMatchObject({ amount: 1200, jar: 'wants', tab_id: 'tab-1' });
  expect(sb.rows('expenses')[0]!.paid_with ?? null).toBeNull();
  await expect(page.getByTestId('tab-bought')).toContainText('₹1,200');
});

test('emptying the first purchase amount shows the inline note and saves nothing', async ({
  page,
}) => {
  seedTab();
  purchase('e-1');
  const sheet = await openEditTab(page);
  await sheet.getByLabel('What is it for?').fill('Kitchen sink');
  await sheet.getByLabel('First purchase (₹)').fill('');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  const note = sheet.getByRole('alert');
  await expect(note).toHaveText("To remove the first purchase, delete it from the tab's history.");
  await expect(sheet.getByLabel('First purchase (₹)')).toBeFocused();
  await expect(sheet).toBeVisible();
  expect(sb.rows('credit_tabs')[0]!.purpose).toBe('Kitchen tap');
  expect(sb.rows('expenses')[0]!.amount).toBe(2000);
});

test('a first purchase moved off the tab: the next one is shown', async ({ page }) => {
  seedTab();
  purchase('e-1');
  purchase('e-2', {
    amount: 700,
    jar: 'needs',
    note: 'Washer',
    spent_on: '2026-12-03',
    created_at: '2026-12-03T10:00:00Z',
  });
  await signIn(page);
  await page.goto('/spend/tabs/tab-1');
  // Move the first purchase off the tab through Edit spend.
  await page.getByRole('button', { name: /^Tap/ }).click();
  const spend = page.getByRole('dialog', { name: 'Edit spend' });
  await spend.getByLabel('Paid from').selectOption('');
  await spend.getByRole('button', { name: 'Save changes' }).click();
  await expect(spend).toBeHidden();
  await expect.poll(() => sb.rows('expenses').find((e) => e.id === 'e-1')!.tab_id).toBeNull();

  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Edit tab' });
  await expect(sheet.getByLabel('First purchase (₹)')).toHaveValue('700');
  await expect(sheet.getByLabel('Bought on')).toHaveValue('2026-12-03');
  await expect(pressed(sheet, 'Needs')).toHaveAttribute('aria-pressed', 'true');
});

test('Delete tab is in Edit tab (two taps); the page has no Delete tab', async ({ page }) => {
  seedTab();
  purchase('e-1');
  await signIn(page);
  await page.goto('/spend/tabs/tab-1');
  await expect(page.getByRole('button', { name: 'Delete tab' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Edit tab' });
  await expect(
    sheet.getByText('Purchases stay in your spending; only the tab and its payments go.'),
  ).toBeVisible();
  await sheet.getByRole('button', { name: 'Delete', exact: true }).click();
  expect(sb.rows('credit_tabs')).toHaveLength(1);
  await sheet.getByRole('button', { name: 'Tap again to delete' }).click();
  await expect(page).toHaveURL(/\/spend$/);
  await expect.poll(() => sb.rows('credit_tabs').length).toBe(0);
  expect(sb.rows('expenses')).toHaveLength(1);
});

test('tap a payment row: Edit payment, prefilled; Delete link replaces the ×', async ({ page }) => {
  seedTab();
  purchase('e-1');
  payment();
  await signIn(page);
  await page.goto('/spend/tabs/tab-1');
  await expect(page.getByRole('button', { name: /Delete payment of/ })).toHaveCount(0);
  await expect(page.getByText('×')).toHaveCount(0);
  await expect(page.getByTestId('tab-paid')).toContainText('₹500');
  await expect(page.getByTestId('tab-due')).toContainText('₹1,500');

  await page.getByRole('button', { name: /^Paid by Cash/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Edit payment · Kumar Hardware' });
  await expect(sheet.getByLabel('Amount (₹) *')).toHaveValue('500');
  await expect(sheet.getByLabel('Date')).toHaveValue('2026-12-05');
  await expect(sheet.getByLabel('Paid by')).toHaveValue('cash');
  // Full counts this payment as unpaid.
  await expect(sheet.getByRole('button', { name: 'Full ₹2,000' })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
  await sheet.getByLabel('Amount (₹) *').fill('700');
  await expect(sheet.getByText("After this you'll still owe ₹1,300.")).toBeVisible();
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByTestId('tab-paid')).toContainText('₹700');
  await expect(page.getByTestId('tab-due')).toContainText('₹1,300');
  await expect.poll(() => sb.rows('tab_payments')[0]!.amount).toBe(700);
  expect(sb.rows('tab_payments')[0]).toMatchObject({ id: 'pay-1', mode: 'cash' });

  await page.getByRole('button', { name: /^Paid by Cash/ }).click();
  await sheet.getByRole('button', { name: 'Delete', exact: true }).click();
  expect(sb.rows('tab_payments')).toHaveLength(1);
  await sheet.getByRole('button', { name: 'Tap again to delete' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByTestId('tab-paid')).toContainText('₹0');
  await expect.poll(() => sb.rows('tab_payments').length).toBe(0);
});

test('tap a purchase row: Edit spend opens for it; a closed tab has no tappable rows', async ({
  page,
}) => {
  seedTab();
  purchase('e-1');
  payment();
  await signIn(page);
  await page.goto('/spend/tabs/tab-1');
  await page.getByRole('button', { name: /^Tap/ }).click();
  const spend = page.getByRole('dialog', { name: 'Edit spend' });
  await expect(spend.getByLabel('Amount (₹)')).toHaveValue('2000');
  await expect(spend.getByLabel('Paid from')).toHaveValue('tab:tab-1');
  await spend.getByRole('button', { name: 'Close' }).click();
  await expect(spend).toBeHidden();

  sb.rows('credit_tabs')[0]!.closed_at = '2026-12-10T00:00:00Z';
  await page.reload();
  await expect(page.getByText('Closed', { exact: true })).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: /^Tap/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Tap/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Paid by Cash/ })).toHaveCount(0);
});

test('re-tapping the pressed chip keeps the first purchase in its own category', async ({
  page,
}) => {
  seedTab();
  purchase('e-1', { jar: 'needs', category: 'food' });
  const sheet = await openEditTab(page);
  await expect(pressed(sheet, 'Needs')).toHaveAttribute('aria-pressed', 'true');
  await pressed(sheet, 'Needs').click();
  await pressed(sheet, 'Wants').click();
  await pressed(sheet, 'Needs').click(); // back on its own chip
  await sheet.getByLabel('First purchase (₹)').fill('2200');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet).toBeHidden();
  await expect
    .poll(() => sb.rows('expenses')[0])
    .toMatchObject({ amount: 2200, jar: 'needs', category: 'food' });
});

test('a first purchase under a fund opens with that fund chip pressed', async ({ page }) => {
  const settings = sb.rows('user_settings')[0]!;
  settings.budget = {
    ...(settings.budget as object),
    funds: [{ id: 'f1', name: 'Petrol', monthly: 500, jar: 'needs' }],
  };
  seedTab();
  purchase('e-1', { jar: 'needs', category: 'fund:f1' });
  const sheet = await openEditTab(page);
  await expect(pressed(sheet, 'Petrol')).toHaveAttribute('aria-pressed', 'true');
  await expect(pressed(sheet, 'Needs')).toHaveAttribute('aria-pressed', 'false');
  await sheet.getByLabel('First purchase (₹)').fill('2400');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet).toBeHidden();
  await expect
    .poll(() => sb.rows('expenses')[0])
    .toMatchObject({ amount: 2400, jar: 'needs', category: 'fund:f1' });
});

test('history rows are named with their amount; Half in Edit payment counts this payment as unpaid', async ({
  page,
}) => {
  seedTab();
  purchase('e-1');
  payment();
  await signIn(page);
  await page.goto('/spend/tabs/tab-1');
  await expect(page.getByRole('button', { name: /^Tap .*\+ ₹2,000$/ })).toBeVisible();
  await page.getByRole('button', { name: /^Paid by Cash .*− ₹500$/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Edit payment · Kumar Hardware' });
  await sheet.getByRole('button', { name: 'Half ₹1,000' }).click();
  await expect(sheet.getByLabel('Amount (₹) *')).toHaveValue('1000');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => sb.rows('tab_payments')[0]!.amount).toBe(1000);
  await expect(page.getByTestId('tab-due')).toContainText('₹1,000');
});
