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
}

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
});

test('home: announcement, sample data, hero, dues, summary, clear', async ({ page }) => {
  sb.announcement = 'Maintenance on Sunday night.';
  await signIn(page);
  await expect(page.getByText('Maintenance on Sunday night.')).toBeVisible();
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByText('You can be debt-free by')).toBeVisible();
  expect(sb.rows('debts')).toHaveLength(10);
  expect(sb.rows('debt_payments')).toHaveLength(4);
  await expect(page.getByText(/This is sample data/)).toBeVisible();
  await expect(page.getByText('Total owed').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: "This month's dues" })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Monthly summary/ })).toBeVisible();
  // The scooter loan is overdue in the sample set.
  await expect(page.getByRole('heading', { name: 'Next payment' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear samples' }).click();
  await expect(page.getByRole('heading', { name: 'No debts yet' })).toBeVisible();
  expect(sb.rows('debts')).toHaveLength(0);
});

test('calendar: month grid, day selection, navigation', async ({ page }) => {
  await signIn(page);
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByText('You can be debt-free by')).toBeVisible();
  await page.goto('/calendar');
  const now = new Date();
  const monthName = now.toLocaleString('en-IN', { month: 'long', year: 'numeric' });
  await expect(page.getByRole('heading', { level: 1, name: monthName })).toBeVisible();
  const day5 = new Date(now.getFullYear(), now.getMonth(), 5).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  await page.getByRole('button', { name: new RegExp(`^${day5}`) }).click();
  await expect(page.getByText('SBI Home Loan')).toBeVisible();
  await page.getByRole('button', { name: 'Next month' }).click();
  await expect(page.getByRole('heading', { level: 1, name: monthName })).toHaveCount(0);
});
