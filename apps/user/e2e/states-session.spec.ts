import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

/** Session expired: what was typed is kept, and signing in again goes back to it. */
const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;
let uid: string;

async function signIn(page: Page, email = 'asha@example.com') {
  await page.getByLabel('Email or mobile number').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
  uid = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' }).id;
  sb.rows('user_settings').push({ user_id: uid, strategy: 'avalanche', extra_monthly: 0 });
});

test('the session ends mid-form: sign in again, back on the same screen with the values', async ({
  page,
}) => {
  await page.goto('/signin');
  await signIn(page);
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
  await page.goto('/debts');
  await page.getByRole('button', { name: 'Add first debt' }).click();
  await page.getByRole('button', { name: 'Loan / EMI' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Name *').fill('Car loan');
  await sheet.getByLabel('Outstanding balance (₹) *').fill('250000');
  await sheet.getByLabel('Interest rate (% a year) *').fill('9');
  await sheet.getByLabel('Due day of the month *').fill('5');

  sb.revoke(uid);
  await sheet.getByRole('button', { name: 'Save' }).click();

  await expect(page).toHaveURL(/\/signin$/);
  await expect(page.getByText(/^Your session ended.*what you typed is kept\.$/)).toBeVisible();
  await signIn(page);

  await expect(page).toHaveURL(/\/debts$/);
  const back = page.getByRole('dialog');
  await expect(back.getByLabel('Name *')).toHaveValue('Car loan');
  await expect(back.getByLabel('Outstanding balance (₹) *')).toHaveValue('250000');
  await expect(back.getByLabel('Interest rate (% a year) *')).toHaveValue('9');
  // Nothing was saved while signed out; saving now works.
  expect(sb.rows('debts')).toHaveLength(0);
});

test('signing out on purpose forgets drafts; another person never sees them', async ({ page }) => {
  sb.addUser({ email: 'ravi@example.com', password: PW, fullName: 'Ravi' });
  await page.goto('/signin');
  await signIn(page);
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
  await page.goto('/debts');
  await page.getByRole('button', { name: 'Add first debt' }).click();
  await page.getByRole('button', { name: 'Loan / EMI' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Name *').fill('Private loan');
  await sheet.getByLabel('Outstanding balance (₹) *').fill('1000');
  await sheet.getByLabel('Interest rate (% a year) *').fill('9');
  await sheet.getByLabel('Due day of the month *').fill('5');
  sb.revoke(uid);
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page).toHaveURL(/\/signin$/);

  // Someone else signs in on this device: Home, no sheet, no draft.
  await signIn(page, 'ravi@example.com');
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goto('/debts');
  await page.getByRole('button', { name: 'Add first debt' }).click();
  await page.getByRole('button', { name: 'Loan / EMI' }).click();
  await expect(page.getByRole('dialog').getByLabel('Name *')).toHaveValue('');
});
