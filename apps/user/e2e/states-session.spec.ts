import { allDebts } from './redesign-helpers';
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
  await expect(page).not.toHaveURL(/\/signin/);
}

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
  uid = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' }).id;
  sb.rows('user_settings').push({ user_id: uid, strategy: 'avalanche', extra_monthly: 0 });
});

test('the session ends as a debt is saved: sign in again, back on the same screen, and it lands once', async ({
  page,
}) => {
  await page.goto('/signin');
  await signIn(page);
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
  await page.goto('/debts');
  await allDebts(page);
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
  // The save waited on the phone for the same person, and lands now.
  await allDebts(page);
  await expect(page.getByRole('button', { name: /Car loan/ })).toBeVisible();
  await expect.poll(() => sb.rows('debts').length).toBe(1);
  expect(sb.rows('debts')[0]).toMatchObject({ name: 'Car loan', balance: 250000, user_id: uid });
  await page.waitForTimeout(1500); // a second send would have landed by now
  expect(sb.rows('debts')).toHaveLength(1);
});

test('the session ends mid-form: sign in again, back on the same screen with the values', async ({
  page,
}) => {
  await page.goto('/signin');
  await signIn(page);
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
  // A new email still saves online only, so the form stays open with what was typed.
  await page.goto('/profile');
  await page.getByLabel('Full name *').fill('Asha M');
  await page.getByLabel('Email *').fill('asha.m@example.com');
  await page.getByLabel('Mobile number *').fill('98470 22222');

  sb.revoke(uid);
  await page.getByRole('button', { name: 'Save profile' }).click();

  await expect(page).toHaveURL(/\/signin$/);
  await expect(page.getByText(/^Your session ended.*what you typed is kept\.$/)).toBeVisible();
  await signIn(page);

  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByLabel('Full name *')).toHaveValue('Asha M');
  await expect(page.getByLabel('Email *')).toHaveValue('asha.m@example.com');
  await expect(page.getByLabel('Mobile number *')).toHaveValue('98470 22222');
});

test('signing out on purpose forgets drafts; another person never sees them', async ({ page }) => {
  sb.addUser({ email: 'ravi@example.com', password: PW, fullName: 'Ravi' });
  await page.goto('/signin');
  await signIn(page);
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
  await page.goto('/debts');
  await allDebts(page);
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
  await allDebts(page);
  await page.getByRole('button', { name: 'Add first debt' }).click();
  await page.getByRole('button', { name: 'Loan / EMI' }).click();
  await expect(page.getByRole('dialog').getByLabel('Name *')).toHaveValue('');
});
