import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

const PW = 'Str0ng!Passw0rd';

/** Serious and critical WCAG 2.1 A/AA problems only. */
async function audit(page: Page, where: string) {
  const r = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const bad = r.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map(
      (v) =>
        `${where}: ${v.id} (${v.impact}) ${v.nodes
          .slice(0, 3)
          .map((n) => n.target.join(' '))
          .join(' | ')}`,
    );
  expect(bad, bad.join('\n')).toEqual([]);
}

test('accessibility of the main screens, and screen logging', async ({ page }) => {
  test.setTimeout(90_000);
  const sb = new FakeSupabase();
  await sb.install(page);
  const u = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' });
  sb.rows('user_settings').push({ user_id: u.id, strategy: 'avalanche', extra_monthly: 0 });
  await page.goto('/signin');
  await page.waitForTimeout(800);
  await audit(page, 'sign in');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByText('You can be debt-free by')).toBeVisible();
  await page.waitForTimeout(900); // count-up animations settle
  await audit(page, 'home');
  for (const [path, heading] of [
    ['/debts', null],
    ['/debts/plan', null],
    ['/savings/investments', 'Investments'],
    ['/savings/budget', null],
    ['/split', null],
    ['/business', 'Business tracker'],
    ['/calendar', null],
    ['/emi', 'EMI calculator'],
    ['/data', 'Your data'],
    ['/reminders', 'Reminders'],
    ['/spend', 'Spending'],
    ['/report', 'Monthly report'],
    ['/money-date', 'Money Date'],
    ['/sync', "Couldn't sync"],
  ] as const) {
    await page.goto(path);
    if (heading) await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    else await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await page.waitForTimeout(800);
    await audit(page, path);
  }
  // A business project (from the sample) and its tabs.
  await page.goto('/business');
  await page.getByRole('button', { name: /Christmas plum cake/ }).click();
  for (const tab of ['Overview', 'Expenses', 'Orders', 'Settle up', 'Settings']) {
    await page.getByRole('link', { name: tab, exact: true }).click();
    await page.waitForTimeout(800);
    await audit(page, `business ${tab}`);
  }
  await page.getByRole('button', { name: 'Menu' }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'More' })).toBeVisible();
  await page.waitForTimeout(800);
  await audit(page, 'more');
  for (const path of ['/tools/rules', '/tools/loan', '/learn/basics', '/learn/quiz']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await page.waitForTimeout(500);
    await audit(page, path);
  }
  expect(sb.screens).toEqual(
    expect.arrayContaining([
      'home',
      'debts',
      'plan',
      'invest',
      'budget',
      'split',
      'calendar',
      'emi',
      'data',
      'reminders',
    ]),
  );
});
