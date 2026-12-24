import { openMore } from './redesign-helpers';
import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
});

const jar = (page: Page, k: string) => page.locator(`[data-jar="${k}"]`);

test('signed out: the free tools open without an account', async ({ page }) => {
  await page.goto('/signin');
  await page.getByRole('link', { name: 'Try the free money tools' }).click();
  await expect(page).toHaveURL(/\/tools\/rules$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Free money tools' })).toBeVisible();

  // Salary jars follow the income as it is typed.
  const income = page.getByLabel('Monthly take-home income (₹)');
  await income.fill('30000');
  await expect(jar(page, 'needs')).toContainText('₹15,000');
  await expect(jar(page, 'wants')).toContainText('₹9,000');
  await expect(jar(page, 'savings')).toContainText('₹6,000');
  await income.fill('40000');
  await expect(jar(page, 'needs')).toContainText('₹20,000');
  await expect(jar(page, 'wants')).toContainText('₹12,000');
  await expect(jar(page, 'savings')).toContainText('₹8,000');

  // Six rules
  await expect(page.locator('[data-rule="mr_rent"]')).toContainText('₹14,000');
  await expect(page.locator('[data-rule="mr_ef"]')).toContainText('₹60,000');
  await expect(page.locator('[data-rule="freedom"]')).toContainText('₹96,00,000');
  await page.getByLabel('Monthly expenses (₹, optional)').fill('25000');
  await expect(page.locator('[data-rule="mr_ef"]')).toContainText('₹75,000');
  await expect(page.getByRole('button', { name: 'Use this income in my budget' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Create an account' })).toBeVisible();

  // Loan payoff: the bike loan from the reel
  await page.getByRole('link', { name: 'Loan payoff' }).click();
  await expect(page.getByText('Filled in with the bike loan from our reel.')).toBeVisible();
  await expect(page.getByText('EMIs left').locator('..')).toContainText('31');
  await expect(page.getByText('Months sooner').locator('..')).toContainText('21');
  await expect(page.getByText('EMIs cut').locator('..')).toContainText('7');

  // Small expenses
  await page.getByRole('link', { name: 'Small expenses' }).click();
  await expect(page.getByText('Every year').locator('..')).toContainText('₹10,950');
  await page.getByRole('button', { name: 'a week' }).click();
  await expect(page.getByText('Every year').locator('..')).toContainText('₹1,560');

  // Salary hike
  await page.getByRole('link', { name: 'Salary hike' }).click();
  await expect(page.getByText('To savings first').locator('..')).toContainText('₹2,500');
  await expect(page.getByText('Savings go from ₹6,000 to ₹8,500 a month.')).toBeVisible();

  // Malayalam
  await page.getByRole('button', { name: 'മലയാളം' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'സൗജന്യ മണി ടൂളുകൾ' })).toBeVisible();
});

test('links from the reels prefill the numbers; bad values are ignored', async ({ page }) => {
  await page.goto('/tools/loan?bal=100000&rate=24&emi=1000');
  await expect(page.getByLabel('Loan balance now (₹)')).toHaveValue('100000');
  await expect(page.getByRole('alert')).toContainText("doesn't cover the interest");
  await expect(page.getByText('Filled in with the bike loan')).toHaveCount(0);

  await page.goto('/tools/rules?income=abc');
  await expect(page.getByLabel('Monthly take-home income (₹)')).toHaveValue('30000');
  await page.goto('/tools/small?amt=50&times=1&every=month');
  await expect(page.getByText('Every year').locator('..')).toContainText('₹600');
  await page.goto('/tools/nope');
  await expect(page).toHaveURL(/\/tools\/rules$/);
  await page.goto('/debts');
  await expect(page).toHaveURL(/\/signin$/);
});

test('signed in: jars on the budget, new split, income from the tools', async ({ page }) => {
  const u = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' });
  sb.rows('user_settings').push({
    user_id: u.id,
    strategy: 'avalanche',
    extra_monthly: 0,
    budget: { income: 30000, preset: 'india' },
    retirement: {},
    npv: {},
    last_savings_tab: null,
  });
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'No debts yet' })).toBeVisible();

  await page.goto('/savings/budget');
  await expect(page.getByRole('heading', { name: 'Salary jars', level: 2 })).toBeVisible();
  await expect(page.getByText('Want 50 / 30 / 20? Choose Salary jars above.')).toBeVisible();
  await page.getByRole('button', { name: /Salary jars/ }).click();
  await expect(jar(page, 'needs')).toContainText('₹15,000');
  await expect(jar(page, 'wants')).toContainText('₹9,000');
  await expect(jar(page, 'savings')).toContainText('₹6,000');
  await expect(page.getByText('Want 50 / 30 / 20?')).toHaveCount(0);
  await page.getByLabel('Monthly take-home income (₹)').fill('50000');
  await expect(jar(page, 'savings')).toContainText('₹10,000');
  await expect
    .poll(() => sb.rows('user_settings')[0]?.budget as { preset?: string; income?: number })
    .toMatchObject({ preset: 'jars', income: 50000 });

  await openMore(page);
  await page.getByRole('button', { name: 'Free money tools' }).click();
  await expect(page).toHaveURL(/\/tools\/rules$/);
  // The URL changes before the budget screen is swapped out; wait for the tools page.
  await expect(page.getByRole('heading', { level: 1, name: 'Free money tools' })).toBeVisible();
  await expect(page.getByLabel('Monthly take-home income (₹)')).toHaveValue('50000');
  await page.getByLabel('Monthly take-home income (₹)').fill('62000');
  await page.getByRole('button', { name: 'Use this income in my budget' }).click();
  await expect(page.getByText('Saved to your budget')).toBeVisible();
  await expect
    .poll(() => (sb.rows('user_settings')[0]?.budget as { income?: number }).income)
    .toBe(62000);
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Home' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'No debts yet' })).toBeVisible();
});
