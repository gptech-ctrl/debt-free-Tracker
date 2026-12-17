import { expect, test } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

/** A brand-new account: every screen says what to do next instead of loading or blank. */
const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
  const u = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' });
  sb.rows('user_settings').push({
    user_id: u.id,
    strategy: 'avalanche',
    extra_monthly: 0,
    budget: {},
    retirement: {},
    npv: {},
    habits: {},
    reminders: {},
    last_savings_tab: null,
  });
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'No debts yet' })).toBeVisible();
});

test('empty screens show a message and a next step, not a loader', async ({ page }) => {
  test.setTimeout(90_000);
  for (const [path, message, button] of [
    ['/debts', 'No debts yet', 'Add first debt'],
    ['/debts/plan', 'No debts yet', 'Add first debt'],
    ['/debts/breakdown', 'No debts yet', 'Add first debt'],
    ['/debts/cards', 'No credit cards added', 'Add a credit card'],
    ['/savings/investments', 'Nothing added yet', 'Add investment'],
    ['/savings/goals', 'No goals yet', 'Add goal'],
    ['/split', 'No groups yet', 'New group'],
    ['/calendar', 'Nothing on your calendar yet', 'Add first debt'],
    ['/prepay', 'No loans to work with yet', 'Add a loan'],
    ['/spend', 'No spending logged yet. Log an expense above', null],
  ] as const) {
    await page.goto(path);
    await expect(page.getByText(message).first(), path).toBeVisible();
    if (button)
      await expect(
        page.getByRole('main').getByRole('button', { name: button }).first(),
        path,
      ).toBeVisible();
    await expect(page.locator('main [aria-busy="true"]'), path).toHaveCount(0);
  }
});

test('the empty calendar and prepayment screens open the add-debt form', async ({ page }) => {
  await page.goto('/calendar');
  await page.getByRole('button', { name: 'Add first debt' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.goto('/prepay');
  await page.getByRole('button', { name: 'Add a loan' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('the Data page says where the data is kept', async ({ page }) => {
  await page.goto('/data');
  await expect(page.getByText('Your data is saved to your account.')).toBeVisible();
  await expect(page.getByText('Nothing is sent anywhere')).toHaveCount(0);
});
