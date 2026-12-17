import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;

async function signIn(page: Page) {
  const u = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' });
  sb.rows('user_settings').push({ user_id: u.id, strategy: 'avalanche', extra_monthly: 0 });
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'No debts yet' })).toBeVisible();
  return u;
}

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
});

test('add a loan, record a payment, see the plan, delete', async ({ page }) => {
  await signIn(page);
  await page.goto('/debts');
  await expect(page.getByRole('heading', { name: 'No debts yet' })).toBeVisible();
  await page.getByRole('button', { name: 'Add first debt' }).click();
  await page.getByRole('button', { name: 'Loan / EMI' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet.getByRole('alert')).toBeVisible();
  await sheet.getByLabel('Name *').fill('Home loan');
  await sheet.getByLabel('Outstanding balance (₹) *').fill('500000');
  await sheet.getByLabel('Interest rate (% a year) *').fill('9');
  await sheet.getByLabel('Months left').fill('60');
  await sheet.getByLabel('Due day of the month *').fill('5');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Debt added. It’s now in your payoff plan.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Home loan/ })).toBeVisible();
  expect(sb.rows('debts')[0]).toMatchObject({
    name: 'Home loan',
    emi: 10379,
    original_amount: 500000,
  });

  await page.getByRole('button', { name: /Home loan/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Record payment' }).click();
  await expect(page.getByRole('dialog').getByLabel('Amount')).toHaveValue('10379');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Payment recorded')).toBeVisible();
  await expect.poll(() => sb.rows('debt_payments').length).toBe(1);

  await page.getByRole('link', { name: 'Payoff plan' }).click();
  await expect(page.getByRole('heading', { name: 'Your debt-free plan' })).toBeVisible();
  await page.locator('#extraN').fill('5000');
  await expect(page.getByText(/less interest/)).toBeVisible();
  await expect.poll(() => sb.rows('user_settings')[0]?.extra_monthly).toBe(5000);

  await page.getByRole('link', { name: 'Breakdown' }).click();
  await expect(page.getByText('Total interest this month')).toBeVisible();

  await page.getByRole('link', { name: 'My debts' }).click();
  await page.getByRole('button', { name: /Home loan/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Tap again to delete' }).click();
  await expect(page.getByRole('heading', { name: 'No debts yet' })).toBeVisible();
});

test('credit cards view and the add menu', async ({ page }) => {
  await signIn(page);
  await page.goto('/debts/cards');
  await expect(page.getByText('No credit cards added.')).toBeVisible();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Debt or loan' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Credit card', exact: true }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Name *').fill('HDFC card');
  await sheet.getByLabel('Credit limit (₹) *').fill('100000');
  await sheet.getByLabel('Statement date (day of month) *').fill('20');
  await sheet.getByLabel('Due day of the month *').fill('12');
  await sheet.getByRole('button', { name: 'Save' }).click();
  // The current bill is the next step.
  await page.getByRole('button', { name: 'Add current bill' }).first().click();
  await page.getByRole('dialog').getByLabel('Total bill (₹)').fill('45000');
  await page.getByRole('dialog').getByRole('button', { name: 'Save bill' }).click();
  await expect(page.getByText('45% of limit used')).toBeVisible();
  await expect(page.getByText('Caution').first()).toBeVisible();
});
