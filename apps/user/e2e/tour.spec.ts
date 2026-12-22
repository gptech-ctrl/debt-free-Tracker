import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

/** The guided tour, started from Help: sample data, six stops, clear or keep. */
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

const tourCard = (page: Page, n: number) => page.getByRole('dialog', { name: `Tour · ${n} of 6` });

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
  uid = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' }).id;
});

test('an empty account: samples load, six stops, then clear them', async ({ page }) => {
  await signIn(page);
  await page.goto('/help/start');
  await page.getByRole('button', { name: 'Take the tour' }).click();
  await expect(tourCard(page, 1)).toBeVisible();
  await expect.poll(() => sb.rows('debts').filter((d) => d.is_sample).length).toBeGreaterThan(0);
  await expect(page).toHaveURL(/\/$/);
  await expect(tourCard(page, 1)).toContainText('Your debt-free date');
  // It scrolls to the debt-free card, the last block on Home.
  await expect(page.locator('[data-tour="debtfree"]')).toBeInViewport({ ratio: 1 });
  // Focus moves to the card, so the keyboard works straight away.
  await expect(tourCard(page, 1)).toBeFocused();

  const next = async (n: number) => {
    await tourCard(page, n).getByRole('button', { name: 'Next' }).click();
    await expect(tourCard(page, n + 1)).toBeVisible();
  };
  await next(1);
  await expect(tourCard(page, 2)).toContainText('Add anything from here');
  await next(2);
  await expect(page).toHaveURL(/\/debts$/);
  await next(3);
  await expect(page).toHaveURL(/\/spend$/);
  // Back returns one stop.
  await tourCard(page, 4).getByRole('button', { name: 'Back' }).click();
  await expect(tourCard(page, 3)).toBeVisible();
  await expect(page).toHaveURL(/\/debts$/);
  await next(3);
  await next(4);
  await next(5);
  const last = tourCard(page, 6);
  await expect(last).toContainText('Tap ? on any screen');
  await expect(last.getByRole('button', { name: 'Next' })).toHaveCount(0);
  await last.getByRole('button', { name: 'Clear samples and start mine' }).click();
  await expect(last).toHaveCount(0);
  await expect.poll(() => sb.rows('debts').length).toBe(0);
  await expect(page).toHaveURL(/\/$/);
  expect(await page.evaluate((u) => localStorage.getItem(`dft.tour.${u}`), uid)).toBe('done');
});

test('Escape ends the tour; own debts are used, no samples', async ({ page }) => {
  sb.rows('debts').push({
    id: 'd1',
    user_id: uid,
    type: 'loan',
    name: 'Car loan',
    lender: 'SBI',
    balance: 200000,
    original_amount: 300000,
    interest_rate: 9,
    emi: 6000,
    due_day: 5,
    closed: false,
    is_sample: false,
    created_at: '2026-01-01T00:00:00Z',
  });
  await signIn(page);
  await page.goto('/help/start');
  await page.getByRole('button', { name: 'Take the tour' }).click();
  await expect(tourCard(page, 1)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(sb.rows('debts')).toHaveLength(1);

  // Replay to the end: with their own data the last stop just says Done.
  await page.goto('/help/start');
  await page.getByRole('button', { name: 'Take the tour' }).click();
  for (let n = 1; n < 6; n++) await tourCard(page, n).getByRole('button', { name: 'Next' }).click();
  await expect(
    tourCard(page, 6).getByRole('button', { name: 'Clear samples and start mine' }),
  ).toHaveCount(0);
  await tourCard(page, 6).getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(sb.rows('debts')).toHaveLength(1);
});

test('a double tap on Take the tour loads the samples once', async ({ page }) => {
  await signIn(page);
  await page.goto('/help/start');
  // Slow saves, so the second tap lands while the first is still loading.
  await page.route('**/rest/v1/debts**', async (route) => {
    if (route.request().method() === 'POST') await new Promise((r) => setTimeout(r, 700));
    await route.fallback();
  });
  const btn = page.getByRole('button', { name: 'Take the tour' });
  await btn.click();
  await page.waitForTimeout(150);
  await btn.click({ force: true }).catch(() => {});
  await expect(tourCard(page, 1)).toBeVisible();
  const first = sb.rows('debts').length;
  expect(first).toBeGreaterThan(0);
  await page.waitForTimeout(2500);
  expect(sb.rows('debts').length).toBe(first);
});

test('if the samples cannot load, the tour does not start', async ({ page }) => {
  await signIn(page);
  await page.route('**/rest/v1/debts**', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"boom"}' })
      : route.fallback(),
  );
  await page.goto('/help/start');
  await page.getByRole('button', { name: 'Take the tour' }).click();
  await expect(page.getByRole('status').or(page.getByRole('alert')).first()).toBeVisible();
  await page.waitForTimeout(3500);
  await expect(page.getByRole('dialog', { name: /Tour ·/ })).toHaveCount(0);
});

test('with Savings switched off the tour still has six stops (More stands for it)', async ({
  page,
}) => {
  sb.features = {
    ...sb.features,
    invest: false,
    goals: false,
    retire: false,
    compare: false,
    budget: false,
  };
  await signIn(page);
  await page.goto('/help/start');
  await page.getByRole('button', { name: 'Take the tour' }).click();
  await expect(page.getByRole('dialog', { name: 'Tour · 1 of 6' })).toBeVisible();
});

test('after a click on the dimmed page, Escape still ends the tour', async ({ page }) => {
  await signIn(page);
  await page.goto('/help/start');
  await page.getByRole('button', { name: 'Take the tour' }).click();
  await expect(tourCard(page, 1)).toBeVisible();
  await page.mouse.click(5, 400);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
