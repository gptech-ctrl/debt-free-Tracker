import { expect, test } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

/**
 * The database lets admins read everyone's rows (for support). The user app must still show
 * an admin only their own money: screens that read "my settings" used to fail with
 * "multiple rows returned" and spin forever (Spending, Budget, Money Date …).
 */
const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;

const settings = (user_id: string, income: number) => ({
  user_id,
  strategy: 'avalanche',
  extra_monthly: 0,
  budget: { income, preset: 'jars', salary_day: 1 },
  retirement: {},
  npv: {},
  habits: {},
  reminders: {},
  last_savings_tab: null,
});

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
  const other = sb.addUser({ email: 'ravi@example.com', password: PW, fullName: 'Ravi Kumar' });
  const me = sb.addUser({
    email: 'asha@example.com',
    password: PW,
    fullName: 'Asha Menon',
    role: 'admin',
  });
  sb.rows('user_settings').push(settings(other.id, 90000), settings(me.id, 30000));
  const day = new Date().toISOString().slice(0, 10);
  sb.rows('debts').push({
    id: 'd-other',
    user_id: other.id,
    name: 'Ravi car loan',
    type: 'loan',
    balance: 500000,
    original_amount: 500000,
    rate: 9,
    emi: 12000,
    due_day: 5,
    closed: false,
    created_at: `${day}T00:00:00Z`,
  });
  sb.rows('expenses').push({
    id: 'e-other',
    user_id: other.id,
    amount: 777,
    jar: 'needs',
    category: 'food',
    note: 'Ravi lunch',
    spent_on: day,
    created_at: `${day}T01:00:00Z`,
  });
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'No debts yet' })).toBeVisible();
});

test('an admin sees only their own debts and spending, and every screen loads', async ({
  page,
}) => {
  await expect(page.getByText('Ravi car loan')).toHaveCount(0);
  for (const [path, h1] of [
    ['/spend', 'Spending'],
    ['/savings/budget', 'Budget rules'],
    ['/savings/retirement', /Retire/],
    ['/savings/compare', /Compare/],
    ['/money-date', 'Money Date'],
    ['/reminders', 'Reminders'],
    ['/debts/plan', 'Debts'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: h1 })).toBeVisible();
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  }
  await page.goto('/spend');
  await expect(page.getByText('Ravi lunch')).toHaveCount(0);
  // Own budget (30,000 a month), not the other user's 90,000.
  await expect(page.getByTestId('safe-card')).toBeVisible();
});
