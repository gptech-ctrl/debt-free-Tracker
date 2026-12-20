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

test('open a tab, buy more on it, pay in parts, close it, delete it (spends stay)', async ({
  page,
}) => {
  await signIn(page);
  await page.goto('/spend');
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
  expect(sb.rows('expenses')).toHaveLength(2);
  expect(sb.rows('tab_payments')).toHaveLength(1);

  // Home shows the open tab.
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Home' }).click();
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
  expect(sb.rows('credit_tabs')[0]!.closed_at).toBeTruthy();

  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Home' }).click();
  await expect(page.getByRole('region', { name: 'Open shop tabs' })).toHaveCount(0);
  await page.getByTestId('safe-card').getByRole('link', { name: 'Add an expense' }).click();
  await section.getByText('Closed tabs (1)').click();
  await section.getByRole('link', { name: /Ravi Paints/ }).click();

  // Deleting says the purchases stay as spends; it takes two taps.
  await expect(page.getByText('Purchases stay in your spending')).toBeVisible();
  await page.getByRole('button', { name: 'Delete tab' }).click();
  await page.getByRole('button', { name: 'Tap again to delete' }).click();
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
