import { allDebts } from './redesign-helpers';
import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

/** Permission denied and filters with nothing in them: a way forward, never a dead end. */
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
  sb.rows('user_settings').push({ user_id: uid, strategy: 'avalanche', extra_monthly: 0 });
});

test('copying blocked by the browser: the text is shown to copy by hand', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: () => Promise.reject(new DOMException('denied', 'NotAllowedError')) },
    });
  });
  await signIn(page);
  await page.goto('/data');
  await page.getByRole('button', { name: 'Copy backup' }).click();
  const sheet = page.getByRole('dialog', { name: 'Copy it yourself' });
  await expect(sheet).toContainText("Your browser didn't allow copying");
  await expect(sheet.getByRole('textbox')).toHaveValue(/"debts"/);
});

test('a filter left with nothing in it offers Show all', async ({ page }) => {
  for (const [id, type, name] of [
    ['d1', 'loan', 'Bike loan'],
    ['d2', 'gold', 'Gold loan'],
  ] as const)
    sb.rows('debts').push({
      id,
      user_id: uid,
      type,
      name,
      balance: 10000,
      interest_rate: 10,
      emi: 1000,
      due_day: 5,
      closed: false,
    });
  await signIn(page);
  await page.goto('/debts');
  await allDebts(page);
  await page.getByRole('group', { name: 'All' }).getByRole('button', { name: 'Gold loan' }).click();
  // Delete the only gold loan while the filter is on: the list is left empty.
  await page.getByRole('button', { name: /^Gold loan .+/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Tap again to delete' }).click();
  await expect(page.getByText('No active debts of this type.')).toBeVisible();
  await page.getByRole('button', { name: 'Show all debts' }).click();
  await expect(page.getByRole('button', { name: /Bike loan/ })).toBeVisible();
});
