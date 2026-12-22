import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from '../../user/e2e/fake-supabase';

const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;

async function signIn(page: Page, email = 'admin@example.com') {
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
});

test('no accounts yet, then members are turned away', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/signin$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Debt-Free Tracker Admin');
  await expect(page.getByText(/There are no accounts yet/)).toBeVisible();
  await expect(page.getByRole('link', { name: /Create/ })).toHaveCount(0);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);

  sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' });
  await signIn(page, 'asha@example.com');
  await expect(page.getByRole('alert')).toHaveText('This account does not have admin access.');
  await expect(page.getByText(/Admin pages are only for the people who run the app/)).toBeVisible();
  await expect(page.getByRole('link', { name: /Open the user app/ })).toBeVisible();
});

test('dashboard, users, detail with actions and audit', async ({ page }) => {
  sb.addUser({ email: 'admin@example.com', password: PW, fullName: 'Anand GP', role: 'admin' });
  const asha = sb.addUser({
    email: 'asha@example.com',
    password: PW,
    fullName: 'Asha Menon',
    phone: '9847011111',
  });
  sb.rows('debts').push({
    id: 'd1',
    user_id: asha.id,
    type: 'loan',
    name: 'SBI home loan',
    balance: 500000,
    interest_rate: 8.5,
    emi: 9000,
    due_day: 5,
    closed: false,
  });
  // A debit card is not a debt.
  sb.rows('debts').push({
    id: 'd2',
    user_id: asha.id,
    type: 'card',
    card_kind: 'debit',
    name: 'Salary account',
    balance: 0,
    closed: false,
  });
  await signIn(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
  await expect(page.getByText('Admins: 1')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Users who may need help' })).toBeVisible();

  await page.getByRole('link', { name: 'Users' }).click();
  await expect(page.getByText('1–2 of 2', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Admins' }).click();
  await expect(page.getByText('1–1 of 1 · 2 users in all')).toBeVisible();
  await page.getByRole('button', { name: 'All' }).click();
  await page.getByLabel('Search name, email or mobile').fill('nobody-by-this-name');
  await expect(page.getByText('No one matches “nobody-by-this-name”.')).toBeVisible();
  await page.getByLabel('Search name, email or mobile').fill('asha');
  await expect(page.getByText('1–1 of 1 · 2 users in all')).toBeVisible();
  await page.getByRole('button', { name: /Asha Menon/ }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Asha Menon' })).toBeVisible();
  await expect(page.getByText("Read-only view of this user's data.")).toBeVisible();
  await expect(
    page.getByRole('cell', { name: 'SBI home loan' }).or(page.getByText('SBI home loan')),
  ).toBeVisible();
  await expect(page.getByText('Salary account')).toHaveCount(0);
  expect(sb.audit).toContainEqual({ action: 'view_user', target: asha.id });

  await page.getByRole('button', { name: 'Temporary password' }).click();
  await expect(page.getByTestId('temp-password')).toHaveText('Temp#Pass123a');
  expect(asha.mustChange).toBe(true);
  await page.getByRole('button', { name: "I've saved it" }).click();

  await page.getByRole('button', { name: 'Disable' }).click();
  await expect(page.getByText('Saved', { exact: true }).first()).toBeVisible();
  expect(asha.disabled).toBe(true);
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('button', { name: 'Tap again to delete' }).click();
  await expect(page).toHaveURL(/\/users$/);
  expect(sb.users.map((u) => u.email)).toEqual(['admin@example.com']);
});

test('feature controls and announcement', async ({ page }) => {
  sb.addUser({ email: 'admin@example.com', password: PW, fullName: 'Anand GP', role: 'admin' });
  await signIn(page);
  await page.getByRole('link', { name: 'Feature controls' }).click();
  const sw = page.getByRole('switch', { name: 'Split expenses' });
  await expect(page.getByRole('switch', { name: 'Reset with a recovery code' })).toHaveCount(0);
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  expect(sb.features.split).toBe(false);
  await page.getByLabel('Announcement').fill('Onam offer: new budget presets');
  await page.getByRole('button', { name: 'Save announcement' }).click();
  await expect(page.getByText('Saved')).toBeVisible();
  expect(sb.announcement).toBe('Onam offer: new budget presets');
});

test('forgot password emails the code straight away', async ({ page }) => {
  sb.addUser({ email: 'admin@example.com', password: PW, fullName: 'Anand GP', role: 'admin' });
  await page.goto('/forgot');
  await page.getByLabel('Email or mobile number').fill('admin@example.com');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Code sent to your registered email.')).toBeVisible();
  await expect(page.getByText('We sent a 6-digit code to a•••@example.com.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Email me a code' })).toHaveCount(0);
});

test('the app name in the header goes to the dashboard', async ({ page }) => {
  sb.addUser({ email: 'admin@example.com', password: PW, fullName: 'Anand GP', role: 'admin' });
  await signIn(page);
  await page.getByRole('link', { name: 'Feature controls' }).click();
  await expect(page).toHaveURL(/\/features$/);
  await page.getByRole('banner').getByRole('link', { name: 'DFT Admin' }).click();
  await expect(page).toHaveURL(/\/$/);
});

test('users list: 20 a page, and search waits for typing to pause', async ({ page }) => {
  sb.addUser({ email: 'admin@example.com', password: PW, fullName: 'Anand GP', role: 'admin' });
  for (let i = 1; i <= 24; i++)
    sb.addUser({ email: `u${i}@example.com`, password: PW, fullName: `Member ${i}` });
  await signIn(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
  const searches: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/rpc/admin_users')) searches.push(r.postData() ?? '');
  });
  await page.getByRole('link', { name: 'Users' }).click();
  await expect(page.getByText('1–20 of 25', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Previous' })).toBeDisabled();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText('21–25 of 25', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled();
  await page.getByRole('button', { name: 'Previous' }).click();
  await expect(page.getByText('1–20 of 25', { exact: true })).toBeVisible();

  searches.length = 0;
  await page
    .getByLabel('Search name, email or mobile')
    .pressSequentially('member 2', { delay: 40 });
  await expect(page.getByText(/^1–\d+ of \d+ · 25 users in all$/)).toBeVisible();
  // One search after the pause, not one per key (8 keys typed).
  expect(searches.filter((b) => b.includes('member')).length).toBeLessThanOrEqual(2);
  await expect(page.getByRole('button', { name: 'Next' })).toHaveCount(0);
});

test('a search that finds nobody fixes the typo and offers other searches', async ({ page }) => {
  sb.addUser({ email: 'admin@example.com', password: PW, fullName: 'Anand GP', role: 'admin' });
  sb.addUser({
    email: 'asha@gmail.com',
    password: PW,
    fullName: 'Asha Menon',
    phone: '9847011111',
  });
  await signIn(page);
  await page.getByRole('link', { name: 'Users' }).click();
  await page.getByLabel('Search name, email or mobile').fill('asha@gmial.com');
  const none = page.getByRole('status').filter({ hasText: 'No one matches' });
  await expect(none).toContainText('No one matches “asha@gmial.com”');
  await expect(none).toContainText('Try their name or mobile number instead');
  await none.getByRole('button', { name: 'Search asha@gmail.com' }).click();
  await expect(page.getByLabel('Search name, email or mobile')).toHaveValue('asha@gmail.com');
  await expect(page.getByRole('button', { name: /Asha Menon/ })).toBeVisible();

  // A number typed with +91, spaces and dashes is found as it is.
  await page.getByLabel('Search name, email or mobile').fill('+91 98470-11111');
  await expect(page.getByRole('button', { name: /Asha Menon/ })).toBeVisible();

  await page.getByLabel('Search name, email or mobile').fill('zzz');
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(page.getByLabel('Search name, email or mobile')).toHaveValue('');
  await expect(page.getByRole('button', { name: /Anand GP/ })).toBeVisible();
});

test('CSV copy blocked by the browser: the CSV is shown to copy by hand', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: () => Promise.reject(new DOMException('denied', 'NotAllowedError')) },
    });
  });
  sb.addUser({ email: 'admin@example.com', password: PW, fullName: 'Anand GP', role: 'admin' });
  await signIn(page);
  await page.getByRole('link', { name: 'Users' }).click();
  await page.getByRole('button', { name: 'Copy as CSV' }).click();
  const sheet = page.getByRole('dialog', { name: 'Copy it yourself' });
  await expect(sheet.getByRole('textbox')).toHaveValue(/Anand GP/);
});
