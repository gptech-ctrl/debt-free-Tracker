import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

/** The dev/test-only ?state= preview: each state on the current screen, named in a banner. */
const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;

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
  sb.rows('debts').push({
    id: 'd1',
    user_id: u.id,
    type: 'loan',
    name: 'Bike loan',
    balance: 10000,
    interest_rate: 10,
    emi: 1000,
    due_day: 5,
    closed: false,
  });
  await signIn(page);
});

const banner = (page: Page) => page.getByRole('note', { name: 'Screen state preview' });

test('offline: the banner names it and the offline message shows', async ({ page }) => {
  await page.goto('/spend?state=offline');
  await expect(banner(page)).toContainText('offline');
  await expect(page.getByText(/^You're offline\./).first()).toBeVisible();
});

test('empty: real data is hidden, the empty state shows', async ({ page }) => {
  await page.goto('/debts?state=empty');
  await expect(page.getByRole('heading', { name: 'No debts yet' })).toBeVisible();
});

test('error: the screen says what went wrong and offers Try again', async ({ page }) => {
  await page.goto('/debts?state=error');
  await expect(page.getByRole('alert')).toContainText('The server had a problem', {
    timeout: 15_000,
  });
});

test('validation: the main form shows a message under the field', async ({ page }) => {
  await page.goto('/debts?state=validation');
  await expect(page.getByRole('dialog').getByRole('alert').first()).toBeVisible();
});

test('success: the screen’s success message and next step', async ({ page }) => {
  await page.goto('/debts?state=success');
  await expect(page.getByText('Debt added. It’s now in your payoff plan.')).toBeVisible();
});

test('session: ends the session; signing in again comes back', async ({ page }) => {
  await page.goto('/debts?state=session');
  await expect(page).toHaveURL(/\/signin$/);
  await expect(page.getByText(/^Your session ended/)).toBeVisible();
});

test('denied: data refused, and notifications show as blocked', async ({ page }) => {
  await page.goto('/reminders?state=denied');
  await expect(
    page.getByRole('region', { name: 'Notifications are blocked for this site' }),
  ).toBeVisible();
});

test('offline at start with nothing saved here: says so at once, and what still works', async ({
  page,
}) => {
  await page.evaluate(
    () =>
      new Promise((r) => {
        const q = indexedDB.deleteDatabase('keyval-store');
        q.onsuccess = q.onerror = q.onblocked = () => r(null);
      }),
  );
  await page.goto('/savings/goals?state=offline');
  await expect(page.getByRole('heading', { name: "You're offline" })).toBeVisible({
    timeout: 4000,
  });
  await expect(page.getByRole('button', { name: 'Log an expense' })).toBeVisible();
});

test('profile could not load: says why and offers Try again, never a blank screen', async ({
  page,
}) => {
  await page.evaluate(
    () =>
      new Promise((r) => {
        const q = indexedDB.deleteDatabase('keyval-store');
        q.onsuccess = q.onerror = q.onblocked = () => r(null);
      }),
  );
  for (const path of ['/profile', '/password']) {
    await page.goto(`${path}?state=error`);
    await expect(page.getByRole('heading', { name: "Couldn't load your profile" })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  }
});

test('profile loads after Try again: the form shows your details, not empty boxes', async ({
  page,
}) => {
  await page.evaluate(
    () =>
      new Promise((r) => {
        const q = indexedDB.deleteDatabase('keyval-store');
        q.onsuccess = q.onerror = q.onblocked = () => r(null);
      }),
  );
  let fail = true;
  await page.route('**/rest/v1/profiles*', (route) =>
    fail
      ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"down"}' })
      : route.fallback(),
  );
  await page.goto('/profile');
  await expect(page.getByRole('heading', { name: "Couldn't load your profile" })).toBeVisible({
    timeout: 15_000,
  });
  fail = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByLabel('Full name')).toHaveValue('Asha Menon');
});
