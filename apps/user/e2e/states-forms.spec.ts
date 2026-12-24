import { allDebts } from './redesign-helpers';
import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

/** Form validation (message under the wrong field, how to fix it) and success (what's next). */
const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;

async function signIn(page: Page, seed?: (uid: string) => void) {
  const u = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' });
  sb.rows('user_settings').push({
    user_id: u.id,
    strategy: 'avalanche',
    extra_monthly: 0,
    budget: { income: 30000, preset: 'jars', salary_day: 1 },
    retirement: {},
    npv: {},
    habits: {},
    reminders: {},
    last_savings_tab: null,
  });
  seed?.(u.id);
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
});

test('debt form: the message sits under the wrong field and says how to fix it', async ({
  page,
}) => {
  await signIn(page);
  await page.goto('/debts');
  await allDebts(page);
  await page.getByRole('button', { name: 'Add first debt' }).click();
  await page.getByRole('button', { name: 'Loan / EMI' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Name *').fill('Home loan');
  await sheet.getByRole('button', { name: 'Save' }).click();
  const bal = sheet.getByLabel('Outstanding balance (₹) *');
  await expect(bal).toBeFocused();
  await expect(bal).toHaveAttribute('aria-invalid', 'true');
  await expect(bal).toHaveAccessibleDescription(/Enter the outstanding balance/);
  // What was typed stays.
  await expect(sheet.getByLabel('Name *')).toHaveValue('Home loan');

  await bal.fill('500000');
  await sheet.getByLabel('Interest rate (% a year) *').fill('75');
  await sheet.getByLabel('Due day of the month *').fill('5');
  await sheet.getByRole('button', { name: 'Save' }).click();
  const rate = sheet.getByLabel('Interest rate (% a year) *');
  await expect(rate).toBeFocused();
  await expect(rate).toHaveAccessibleDescription(/from 0 to 60, for example 14/);
  await rate.fill('9');
  await sheet.getByRole('button', { name: 'Save' }).click();

  // Success: say it clearly and what happens next, with a way there.
  await expect(page.getByText('Debt added. It’s now in your payoff plan.')).toBeVisible();
  await page.getByRole('button', { name: 'View plan' }).click();
  await expect(page).toHaveURL(/\/debts\/plan/);
});

test('goal form: a missing target is flagged under that field', async ({ page }) => {
  await signIn(page);
  await page.goto('/savings/goals');
  await page
    .getByRole('button', { name: /Add (a |first )?goal/ })
    .first()
    .click();
  const g = page.getByRole('dialog');
  await expect(g.getByLabel('Goal name *')).toBeFocused();
  await g.getByLabel('Goal name *').fill('Bike');
  await g.getByLabel('Saving each month (₹) *').fill('1000');
  await g.getByRole('button', { name: 'Save' }).click();
  const target = g.getByLabel('Amount you need (₹) *');
  await expect(target).toBeFocused();
  await expect(target).toHaveAccessibleDescription(/Enter the amount you need/);
});

test('payment: a zero amount is flagged under Amount', async ({ page }) => {
  await signIn(page, (uid) =>
    sb.rows('debts').push({
      id: 'd1',
      user_id: uid,
      type: 'loan',
      name: 'Scooter',
      balance: 40000,
      interest_rate: 11,
      emi: 3450,
      due_day: 8,
      closed: false,
      is_sample: false,
      created_at: '2026-01-01T00:00:00Z',
    }),
  );
  await page.goto('/debts');
  await allDebts(page);
  await page
    .getByRole('button', { name: /Scooter/ })
    .first()
    .click();
  await page.getByRole('dialog').getByRole('button', { name: 'Record payment' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Amount').fill('0');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet.getByLabel('Amount')).toHaveAccessibleDescription(
    /Enter an amount above zero, for example/,
  );
});
