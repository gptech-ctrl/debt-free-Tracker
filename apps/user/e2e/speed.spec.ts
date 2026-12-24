import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;

async function signInWithSample(page: Page) {
  const u = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' });
  sb.rows('user_settings').push({ user_id: u.id, strategy: 'avalanche', extra_monthly: 0 });
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByText('Sample data added')).toBeVisible();
}

/** Holds every new payment until `release()` (or fails it), like a very slow network. */
async function holdPayments(page: Page, mode: 'hold' | 'fail') {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  await page.route('**/rest/v1/rpc/record_debt_payment**', async (route) => {
    if (mode === 'fail') return route.abort('internetdisconnected');
    await gate;
    await route.fallback();
  });
  return release;
}

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
});

test('the loading screen is in the page before any script runs', async ({ page }) => {
  await page.route('**/*.js', (r) => r.abort()); // no app at all
  await page.goto('/signin').catch(() => undefined);
  await expect(page.getByRole('status', { name: 'Loading' })).toBeVisible();
  await expect(page.getByText('Debt-Free Tracker')).toBeVisible();
});

/** The sample's scooter loan in "This month" (due this month, so it can be marked paid). */
async function firstDueRow(page: Page) {
  await page.getByRole('link', { name: 'See all' }).first().click();
  await expect(page.getByRole('region', { name: 'Due now' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  const byName = page
    .locator('div')
    .filter({ has: page.getByRole('button', { name: /^Activa scooter loan/ }) })
    .last();
  return { row: byName, byName };
}

test('Mark paid updates the screen at once, before the server answers', async ({ page }) => {
  await signInWithSample(page);
  const release = await holdPayments(page, 'hold');
  const before = sb.rows('debt_payments').length;
  const { row, byName } = await firstDueRow(page);
  await row.getByRole('button', { name: 'Mark paid', exact: true }).click();
  // The toast and the row change while the save is still held back.
  await expect(page.getByText(/Payment recorded|Closed/).first()).toBeVisible();
  await expect(byName).toContainText('Paid');
  await expect(byName.getByRole('button', { name: 'Mark paid' })).toHaveCount(0);
  expect(sb.rows('debt_payments')).toHaveLength(before);
  release();
  await expect.poll(() => sb.rows('debt_payments').length).toBe(before + 1);
  await expect(byName).toContainText('Paid');
});

test('a failed Mark paid stays on the screen and lands once the network is back', async ({
  page,
}) => {
  await signInWithSample(page);
  const before = sb.rows('debt_payments').length;
  await holdPayments(page, 'fail');
  const { row, byName } = await firstDueRow(page);
  await row.getByRole('button', { name: 'Mark paid', exact: true }).click();
  await expect(page.getByText(/Payment recorded|Closed/).first()).toBeVisible();
  await expect(byName).toContainText('Paid');
  await page.unroute('**/rest/v1/rpc/record_debt_payment**');
  await expect.poll(() => sb.rows('debt_payments').length, { timeout: 20_000 }).toBe(before + 1);
  await expect(byName).toContainText('Paid');
  await expect(page.getByText("Couldn't sync")).toHaveCount(0);
});

test('Malayalam downloads only when chosen, and screens switch without English flashes', async ({
  page,
}) => {
  const ml: string[] = [];
  page.on('request', (r) => {
    if (/\/ml[-.][^/]*\.js|ml\.json/.test(r.url())) ml.push(r.url());
  });
  await page.goto('/signin');
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  expect(ml).toHaveLength(0);
  await page.getByRole('button', { name: 'മലയാളം' }).click();
  await expect(page.getByRole('button', { name: 'സൈൻ ഇൻ ചെയ്യുക' })).toBeVisible();
  expect(ml.length).toBeGreaterThan(0);
  await page.reload();
  await expect(page.getByRole('button', { name: 'സൈൻ ഇൻ ചെയ്യുക' })).toBeVisible();
});
