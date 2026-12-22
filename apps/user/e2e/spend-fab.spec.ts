import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

/** Spend: the floating + opens the Add an expense sheet (two taps: amount, then a category). */
const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
  const u = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' });
  sb.rows('user_settings').push({
    user_id: u.id,
    strategy: 'avalanche',
    extra_monthly: 0,
    budget: { income: 60000, preset: 'jars', salary_day: 1 },
    retirement: {},
    npv: {},
    habits: {},
    reminders: {},
    last_savings_tab: null,
  });
});

async function signIn(page: Page) {
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
}

const plus = (page: Page) =>
  page.getByRole('button', { name: 'Add an expense', exact: true }).last();
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Add an expense' });

test('Spend: + opens Add an expense and saves with two taps', async ({ page }) => {
  await signIn(page);
  await page.goto('/spend');
  await plus(page).click();
  await expect(sheet(page)).toBeVisible();
  await sheet(page).getByLabel('Amount (₹)').fill('120');
  await sheet(page).getByRole('button', { name: 'Eating out' }).click();
  await expect(sheet(page)).toBeHidden();
  await expect.poll(() => sb.rows('expenses').map((r) => r.amount)).toContain(120);
});

test('Spend: Esc closes the sheet and focus returns to the +', async ({ page }) => {
  await signIn(page);
  await page.goto('/spend');
  await plus(page).click();
  await expect(sheet(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toBeHidden();
  await expect(plus(page)).toBeFocused();
});

test('Spend: the + sits above the bar on phones', async ({ page }) => {
  test.skip(page.viewportSize()!.width > 760, 'phone only');
  await signIn(page);
  await page.goto('/spend');
  const box = (await plus(page).boundingBox())!;
  expect([Math.round(box.width), Math.round(box.height)]).toEqual([54, 54]);
  const bar = (await page.getByRole('navigation', { name: 'Menu' }).boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(bar.y);
});

test('Other pages have no +', async ({ page }) => {
  await signIn(page);
  for (const path of ['/', '/debts', '/split'])
    await test.step(path, async () => {
      await page.goto(path);
      await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Add an expense', exact: true })).toHaveCount(
        0,
      );
    });
});
