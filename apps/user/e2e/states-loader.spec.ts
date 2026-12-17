import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

/** Loading, slow network, error and offline states of a screen's first load. */
const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;

async function signIn(page: Page) {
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

test('slow network: real progress, then Try again and a lighter option', async ({ page }) => {
  await signIn(page);
  // Investments never answer; everything else does.
  await page.route('**/rest/v1/investments**', () => new Promise(() => {}));
  await page.goto('/report');
  const bar = page.getByRole('progressbar');
  await expect(bar).toBeVisible({ timeout: 6000 });
  await expect(page.getByText('3 of 4 loaded · still loading Investments')).toBeVisible();
  await expect(bar).toHaveAttribute('aria-valuenow', '75');
  // After 12 s: Try again, plus something useful to do meanwhile.
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Log an expense meanwhile' }).click();
  await expect(page.getByRole('dialog').getByLabel('Amount (₹)')).toBeVisible();
});

test('no access: says what it means and offers to sign in again', async ({ page }) => {
  await signIn(page);
  await page.route('**/rest/v1/investments**', (r) =>
    r.fulfill({
      status: 403,
      contentType: 'application/json',
      body: '{"code":"42501","message":"permission denied for table investments"}',
    }),
  );
  await page.goto('/calendar');
  const alert = page.getByRole('alert');
  await expect(alert).toContainText("You don't have access to this", { timeout: 15_000 });
  await alert.getByRole('button', { name: 'Sign out and sign in again' }).click();
  await expect(page).toHaveURL(/\/signin/);
});

test('server error: what happened, Try again, and another way (Home)', async ({ page }) => {
  await signIn(page);
  await page.route('**/rest/v1/investments**', (r) =>
    r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"boom"}' }),
  );
  await page.goto('/calendar');
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('The server had a problem', { timeout: 15_000 });
  await expect(alert.getByRole('button', { name: 'Try again' })).toBeVisible();
  await alert.getByRole('link', { name: 'Go to Home' }).click();
  await expect(page).toHaveURL(/\/$/);
});
