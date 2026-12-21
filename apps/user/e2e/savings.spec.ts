import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;

async function signIn(page: Page) {
  const u = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' });
  sb.rows('user_settings').push({
    user_id: u.id,
    strategy: 'avalanche',
    extra_monthly: 0,
    budget: {},
    retirement: {},
    npv: {},
    last_savings_tab: null,
  });
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'No debts yet' })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
});

test('investments and goals with sample data, add and mark paid', async ({ page }) => {
  await signIn(page);
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByText('You can be debt-free by')).toBeVisible();
  // Savings and net worth sit with the totals on Debts now.
  await page.goto('/debts');
  await expect(page.getByText('Saved and invested')).toBeVisible();
  expect(sb.rows('investments')).toHaveLength(9);
  expect(sb.rows('goals')).toHaveLength(5);

  await page.goto('/savings');
  await expect(page).toHaveURL(/\/savings\/investments$/);
  await expect(page.getByRole('heading', { name: 'Investments and insurance' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Insurance', exact: true })).toBeVisible();
  await expect(page.getByText('Estimated value now')).toBeVisible();

  await page.getByRole('button', { name: 'Add investment' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Recurring deposit' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByLabel(/Expected return/)).toHaveValue('6.5');
  await sheet.getByLabel('Name *').fill('Post office RD');
  await sheet.getByLabel('Amount each time (₹) *').fill('1000');
  await sheet.getByLabel('Tenure: years').fill('5');
  await expect(sheet.getByText(/60 payments · ₹60,000 in total/)).toBeVisible();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: /Post office RD/ }).first()).toBeVisible();
  expect(sb.rows('investments')).toHaveLength(10);

  await page
    .getByRole('button', { name: /Post office RD/ })
    .first()
    .click();
  await page.getByRole('dialog').getByRole('button', { name: 'Mark next payment paid' }).click();
  await expect(page.getByText('Payment recorded')).toBeVisible();
  expect(sb.rows('investment_payments')).toHaveLength(1);
  await page.keyboard.press('Escape');

  await page.getByRole('link', { name: 'Goals' }).click();
  await expect(page.getByRole('heading', { name: 'Goals', level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: /Goa trip with family/ })).toBeVisible();
  await page.getByRole('button', { name: 'Add goal' }).click();
  const g = page.getByRole('dialog');
  // The sheet focuses its first field shortly after opening; wait so typing isn't redirected.
  await expect(g.getByLabel('Goal name *')).toBeFocused();
  await g.getByLabel('Goal name *').fill('Wedding gift');
  await g.getByLabel('Saving each month (₹) *').fill('1000');
  await g.getByLabel('Amount you need (₹) *').fill('10000');
  await expect(g.getByText('Payments needed')).toBeVisible();
  await g.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: /Wedding gift/ })).toBeVisible();
  expect(sb.rows('goals')).toHaveLength(6);
});

test('retirement, compare and budget', async ({ page }) => {
  await signIn(page);
  await page.goto('/savings/retirement');
  await expect(page.getByText(/You need ₹.+ by age 60/)).toBeVisible();
  await expect(page.getByLabel('Your age')).toHaveValue('36');

  await page.getByRole('link', { name: 'Compare' }).click();
  await expect(page.getByText(/Electric auto has the highest NPV/)).toBeVisible();
  await expect(page.getByText('Accept').first()).toBeVisible();

  await page.getByRole('link', { name: 'Budget' }).click();
  await expect(page.getByLabel('Monthly take-home income (₹)')).toHaveValue('50000');
  await page.getByRole('button', { name: /Custom/ }).click();
  await page.getByLabel('Essentials %').fill('60');
  await expect(page.getByRole('alert')).toContainText('Make the split add up to 100%.');
  await expect
    .poll(() => (sb.rows('user_settings')[0]?.budget as { preset?: string })?.preset)
    .toBe('custom');
});
