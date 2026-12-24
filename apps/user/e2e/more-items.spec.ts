import { openMore } from './redesign-helpers';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase, type FakeUser } from './fake-supabase';
import { expectFits } from './fits';

const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;
let me: FakeUser;

async function signIn(page: Page) {
  me = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' });
  sb.rows('user_settings').push({ user_id: me.id, strategy: 'avalanche', extra_monthly: 0 });
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'No debts yet' })).toBeVisible();
}

const drawer = (page: Page) => page.getByRole('region', { name: 'More' });
async function openItem(page: Page, name: string) {
  await openMore(page);
  // Profile is the card at the top of More; everything else is a row.
  if (name === 'Profile')
    await drawer(page)
      .getByRole('link', { name: /asha@example\.com/ })
      .click();
  else await drawer(page).getByRole('button', { name, exact: true }).click();
}

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
});

test('profile and password', async ({ page }) => {
  await signIn(page);
  await openItem(page, 'Profile');
  await expect(page.getByRole('heading', { level: 1, name: 'Profile' })).toBeVisible();
  await expect(page.getByText(/Member since/)).toBeVisible();
  await page.getByLabel('Full name *').fill('Asha M');
  await page.getByLabel('Mobile number *').fill('98470 22222');
  await page.getByLabel('Annual income (₹)').fill('1200000');
  await expect(page.getByText('≈ ₹1,00,000 a month')).toBeVisible();
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByText('Profile saved')).toBeVisible();
  // Saved on the phone at once, then sent in the background.
  await expect
    .poll(() => ({ fullName: me.fullName, annualIncome: me.annualIncome, phone: me.phone }))
    .toEqual({ fullName: 'Asha M', annualIncome: 1200000, phone: '9847022222' });

  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );
  await page
    .getByLabel('Profile photo')
    .setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: png });
  await expect(page.getByRole('button', { name: 'Remove' })).toBeVisible();
  await expect.poll(() => me.avatarPath).toBe(`${me.id}/avatar.jpg`);
  expect(sb.storage[0]).toContain('avatars/');
  // An iPhone file with no real type.
  await page
    .getByLabel('Profile photo')
    .setInputFiles({ name: 'ME.PNG', mimeType: 'application/octet-stream', buffer: png });
  await expect.poll(() => sb.storage.length).toBe(2);
  await expect(page.getByText('Choose a JPG or PNG image.')).toHaveCount(0);

  await openItem(page, 'Change password');
  await page.getByLabel('Current password').fill('wrong-one');
  await page.getByLabel('New password').fill('N3w!Passw0rd#');
  await page.getByLabel('Confirm password').fill('N3w!Passw0rd#');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByText('Your current password is wrong.')).toBeVisible();
  await page.getByLabel('Current password').fill(PW);
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByText('Password changed')).toBeVisible();
  expect(me.password).toBe('N3w!Passw0rd#');

  await expect(page.getByText(/recovery code/i)).toHaveCount(0);
});

test('language, currency and calculators', async ({ page }) => {
  await signIn(page);
  await openMore(page);
  await drawer(page).getByRole('button', { name: 'മലയാളം' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ml');
  await expect.poll(() => me.lang).toBe('ml');
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await drawer(page)
    .getByRole('button', { name: /Currency/ })
    .click();
  await page.getByRole('dialog', { name: 'Currency' }).getByRole('button', { name: /USD/ }).click();
  await expect.poll(() => me.currency).toBe('USD');

  await openItem(page, 'EMI calculator');
  await expect(page.getByText('$10,747')).toBeVisible();
  await expect(page.locator('tbody tr')).toHaveCount(5);

  await openItem(page, 'Prepayment calculator');
  await expect(page.getByText('Add a loan with an EMI to use this.')).toBeVisible();
});

test('your data: sample, backup, erase, restore', async ({ page }) => {
  await signIn(page);
  await openItem(page, 'Your data');
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect.poll(() => sb.rows('debts').length).toBe(10);
  sb.rows('expenses').push({
    id: 'e0000000-0000-4000-8000-000000000001',
    user_id: me.id,
    amount: 250,
    jar: 'needs',
    category: 'groceries',
    note: null,
    spent_on: '2026-12-01',
    paid_with: null,
    tab_id: null,
  });
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download backup' }).click();
  const file = await (await dl).path();
  const backup = JSON.parse(readFileSync(file, 'utf8'));
  expect(backup).toMatchObject({ app: 'debt-free-tracker', version: 2 });
  expect(backup.data.debts).toHaveLength(10);
  expect(backup.data.expenses).toHaveLength(1);

  await page.getByRole('button', { name: 'Erase all data' }).click();
  await page.getByRole('button', { name: 'Tap again to erase everything' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'No debts yet' })).toBeVisible();
  expect(sb.rows('debts')).toHaveLength(0);
  expect(sb.rows('debt_payments')).toHaveLength(0);
  expect(sb.rows('expenses')).toHaveLength(0);

  await openItem(page, 'Your data');
  await page.getByLabel('Restore from file').setInputFiles(file);
  const preview = page.getByRole('dialog');
  await expect(preview).toContainText('Debts');
  await expect(preview).toContainText('10');
  expect(sb.rows('debts')).toHaveLength(0);
  await preview.getByRole('button', { name: 'Replace my data' }).click();
  await expect(
    page.getByText("Split groups and shared business projects aren't changed by a restore.", {
      exact: false,
    }),
  ).toBeVisible();
  expect(sb.rows('debts')).toHaveLength(10);
  expect(sb.rows('expenses')).toHaveLength(1);
  await page.getByLabel('Restore from file').setInputFiles({
    name: 'x.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"nope":1}'),
  });
  await expect(page.getByText("That file isn't a valid backup.")).toBeVisible();

  await openItem(page, 'Prepayment calculator');
  await expect(page.getByText('Months saved')).toBeVisible();
});

test('delete my account', async ({ page }) => {
  await signIn(page);
  await openMore(page);
  await drawer(page).getByRole('button', { name: 'Delete my account' }).click();
  const sheet = page.getByRole('dialog', { name: 'Delete your account?' });
  await sheet.getByRole('button', { name: 'Delete my account' }).click();
  await sheet.getByRole('button', { name: 'Tap again to delete' }).click();
  await expect(page).toHaveURL(/\/signin$/);
  expect(sb.users).toHaveLength(0);
});

test('the app name in the header goes to Home', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'phones have no header: the Home tab does this');
  await signIn(page);
  await page.goto('/reminders');
  await expect(page.getByRole('heading', { level: 1, name: 'Reminders' })).toBeVisible();
  await page.getByRole('banner').getByRole('link', { name: 'Debt-Free Tracker' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 1, name: 'No debts yet' })).toBeVisible();
});

test('Home shows the money tools one tap away', async ({ page }) => {
  await signIn(page);
  const tools = page.getByTestId('home-tools');
  await expect(tools.getByRole('heading', { name: 'Money tools' })).toBeVisible();
  await tools.getByRole('link', { name: /Loan payoff/ }).click();
  await expect(page).toHaveURL(/\/tools\/loan$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Free money tools' })).toBeVisible();
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Home' }).click();
  await page
    .getByTestId('home-tools')
    .getByRole('link', { name: /Spending/ })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Spending' })).toBeVisible();
  await page.goto('/');
  await page.getByTestId('home-tools').getByRole('link', { name: /Learn/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Learn' })).toBeVisible();
});

test('More has Add a card, which opens the card form with Credit picked', async ({ page }) => {
  await signIn(page);
  await openItem(page, 'Add a card');
  await expect(
    page.getByRole('dialog').getByRole('button', { name: 'Credit', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
});

test('with Cards switched off More has no Add a card', async ({ page }) => {
  sb.features.cards = false;
  await signIn(page);
  await page.goto('/more');
  await expect(drawer(page).getByRole('button', { name: 'Events', exact: true })).toBeVisible();
  await expect(drawer(page).getByRole('button', { name: 'Add a card' })).toHaveCount(0);
});

test('Add a card on More fits at 320px in Malayalam', async ({ page }) => {
  await signIn(page);
  me.lang = 'ml';
  await page.evaluate(() => localStorage.setItem('dft.lang', 'ml'));
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('/more');
  const row = page.getByRole('main').getByRole('button', { name: 'കാർഡ് ചേർക്കുക', exact: true });
  await expect(row).toBeVisible();
  await expectFits(row);
});
