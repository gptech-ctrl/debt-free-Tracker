import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { layoutProblems } from './fits';
import { expectHero, signedIn } from './redesign-helpers';

const ROUTES = [
  '/',
  '/due',
  '/debts',
  '/spend',
  '/spend#funds',
  '/spend#tabs',
  '/bills',
  '/savings/investments',
  '/savings/goals',
  '/split',
  '/business',
  '/more',
  '/data',
  '/report',
  '/calendar',
];

test('phones get the hero instead of the header; desktop keeps the header', async ({
  page,
}, info) => {
  await signedIn(page);
  await page.goto('/data');
  await expectHero(page, 'Your data');
  const hero = page.getByTestId('hero');
  if (info.project.name === 'phone') {
    await expect(page.locator('header > div').first()).toBeHidden();
    await expect(hero.getByRole('link', { name: 'Notifications' })).toBeVisible();
    await hero.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
  } else {
    await expect(page.locator('header > div').first()).toBeVisible();
    await expect(hero.getByRole('button', { name: 'Add', exact: true })).toBeHidden();
  }
});

test('signed out, the language button stays', async ({ page }) => {
  await page.goto('/signin');
  await expect(page.getByRole('button', { name: 'മലയാളം' })).toBeVisible();
});

test('spending: funds, tabs and events are views with a way back', async ({ page }) => {
  await signedIn(page, { sample: true });
  await page.goto('/spend');
  const pills = page.getByTestId('spend-pills');
  for (const [name, hash] of [
    [/^Funds/, '#funds'],
    ['Shop tabs', '#tabs'],
    ['Events', '#events'],
  ] as const) {
    await pills.getByRole('button', { name }).click();
    await expect(page).toHaveURL(new RegExp(`/spend${hash}$`));
    await page.getByTestId('hero').getByRole('link', { name: 'Spending' }).click();
  }
  await expectHero(page, 'Spending');
});

test('debts open on what is overdue, one at a time', async ({ page }) => {
  await signedIn(page, { sample: true });
  await page.goto('/debts');
  const view = page.getByRole('group', { name: 'View' });
  if (!(await view.isVisible())) return;
  await expect(page.getByTestId('overdue-focus')).toBeVisible();
  await view.getByRole('button', { name: 'All debts' }).click();
  await expect(page.locator('[data-tour="debts"]')).toBeVisible();
});

test('appearance: dark under a light phone, kept after a reload', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await signedIn(page);
  await page.goto('/more');
  await page.getByRole('button', { name: 'Dark', exact: true }).click();
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(10, 18, 51)');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'Match phone' }).click();
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(245, 246, 250)');
});

test('share the app sends the address and nothing personal', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await signedIn(page, { sample: true });
  await page.goto('/more');
  await page.getByRole('button', { name: /^Share the app/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Share the app' });
  await expect(sheet).toContainText('http://localhost:');
  await expect(sheet).not.toContainText(/Asha|@|₹/);
  await sheet.getByRole('button', { name: 'Copy link' }).click();
  await expect(page.getByText('Link copied')).toBeVisible();
});

test('every redesigned screen fits a 320px phone in Malayalam', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone');
  test.setTimeout(120_000);
  await signedIn(page, { sample: true });
  await page.setViewportSize({ width: 320, height: 640 });
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'More' }).click();
  await page.getByRole('button', { name: 'മലയാളം' }).click();
  const bad: string[] = [];
  for (const path of ROUTES) {
    await page.goto(path);
    await expect(page.getByTestId('hero').first()).toBeVisible();
    await page.waitForTimeout(500);
    bad.push(...(await layoutProblems(page.locator('#main'))).map((p) => `${path}: ${p}`));
  }
  expect(bad).toEqual([]);
});

for (const scheme of ['light', 'dark'] as const)
  test(`no serious accessibility problems in ${scheme}`, async ({ page }, info) => {
    test.skip(info.project.name !== 'phone');
    test.setTimeout(150_000);
    await page.emulateMedia({ colorScheme: scheme });
    await signedIn(page, { sample: true });
    const bad: string[] = [];
    for (const path of ROUTES) {
      await page.goto(path);
      await expect(page.getByTestId('hero').first()).toBeVisible();
      await page.waitForTimeout(900);
      const r = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical'))
        bad.push(
          `${path}: ${v.id} ${v.nodes
            .slice(0, 2)
            .map((n) => n.target.join(' '))
            .join(' | ')}`,
        );
    }
    expect(bad).toEqual([]);
  });
