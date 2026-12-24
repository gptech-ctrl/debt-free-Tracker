import { openAdd, openMore } from './redesign-helpers';
import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

/**
 * Signed in, the main navigation never goes away: a bottom tab bar on phones, a top bar on
 * wide screens, and the profile menu (avatar) on both, on every screen and after scrolling.
 */
const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;

const SCREENS = [
  '/',
  '/debts',
  '/debts/plan',
  '/savings',
  '/split',
  '/calendar',
  '/spend',
  '/report',
  '/money-date',
  '/profile',
  '/password',
  '/data',
  '/reminders',
  '/emi',
  '/prepay',
  '/tools/rules',
  '/tools/loan',
  '/learn/basics',
  '/learn/quiz',
  '/privacy',
  '/terms',
];

async function signIn(page: Page) {
  const u = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' });
  sb.rows('user_settings').push({
    user_id: u.id,
    strategy: 'avalanche',
    extra_monthly: 0,
    budget: { income: 30000, preset: 'jars', salary_day: 1 },
    retirement: {},
    npv: {},
    last_savings_tab: null,
  });
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'No debts yet' })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
  await signIn(page);
});

test('tabs and the profile menu stay on every signed-in screen', async ({ page }, info) => {
  test.setTimeout(90_000);
  const phone = info.project.name === 'phone';
  const vh = page.viewportSize()!.height;
  for (const path of SCREENS) {
    await page.goto(path);
    await expect(page.locator('main h1').first(), path).toBeVisible();
    // Scroll to the very bottom: the bars must not scroll away.
    await page.mouse.wheel(0, 20_000);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const tabs = page.getByRole('navigation', { name: 'Menu' });
    await expect(tabs.getByRole('link', { name: 'Home' }), path).toBeVisible();
    await expect(tabs.getByRole('link', { name: 'Debts' }), path).toBeInViewport();
    await expect(tabs.getByRole('link', { name: 'More' }), path).toBeInViewport();
    const box = (await tabs.boundingBox())!;
    if (phone) expect(Math.round(box.y + box.height), path).toBeLessThanOrEqual(vh - 12);
    else expect(box.y, path).toBeLessThan(120);
  }
});

test('from a free tool, the tabs and profile menu work', async ({ page }) => {
  await page.goto('/tools/loan');
  await openMore(page);
  await expect(
    page.getByRole('region', { name: 'More' }).getByText('asha@example.com'),
  ).toBeVisible();
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Debts' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /debts/i })).toBeVisible();
});

test('a screen that fails to load says so and can try again', async ({ page }) => {
  let fail = true;
  await page.route('**/rest/v1/expenses**', (r) =>
    fail ? r.fulfill({ status: 500, body: '{"message":"boom"}' }) : r.fallback(),
  );
  await page.goto('/spend');
  const alert = page.getByRole('alert');
  await expect(alert).toContainText("Couldn't load this screen", { timeout: 15_000 });
  // Says what happened and how to fix it, never a bare "Something went wrong".
  await expect(alert).toContainText('The server had a problem');
  await expect(alert).not.toContainText('Something went wrong');
  fail = false;
  await alert.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Spending' })).toBeVisible();
  await expect(page.getByTestId('safe-card')).toBeVisible();
});

test('a failed debts load is not shown as "No debts yet"', async ({ page }) => {
  await page.route('**/rest/v1/debts?**', (r) =>
    r.request().method() === 'GET'
      ? r.fulfill({ status: 500, body: '{"message":"boom"}' })
      : r.fallback(),
  );
  await page.goto('/debts');
  await expect(page.getByRole('alert')).toContainText("Couldn't load this screen", {
    timeout: 15_000,
  });
  await expect(page.getByText('No debts yet')).toHaveCount(0);
});

test('Savings opens even when the settings request fails', async ({ page }) => {
  await page.route('**/rest/v1/user_settings**', (r) =>
    r.request().method() === 'GET'
      ? r.fulfill({ status: 500, body: '{"message":"boom"}' })
      : r.fallback(),
  );
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'More' }).click();
  await page.getByRole('region', { name: 'More' }).getByRole('button', { name: 'Savings' }).click();
  await expect(page).toHaveURL(/\/savings\/investments$/, { timeout: 15_000 });
  await expect(page.getByText('Nothing added yet')).toBeVisible();
});

const bar = (page: Page) => page.getByRole('navigation', { name: 'Menu' }).getByRole('link');

test('Split sits after Business in the bar and is marked on /split', async ({ page }) => {
  await expect(bar(page)).toHaveText(['Home', 'Spend', 'Debts', 'Business', 'Split', 'More']);
  await page.goto('/split');
  await expect(page.locator('main h1').first()).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Menu' });
  await expect(nav.getByRole('link', { name: 'Split' })).toHaveAttribute('aria-current', 'page');
  await expect(nav.getByRole('link', { name: 'More' })).not.toHaveAttribute('aria-current', 'page');
});

test('with Business off the bar reads Home, Spend, Debts, Split, More', async ({ page }) => {
  sb.features.business = false;
  await page.reload();
  await expect(bar(page)).toHaveText(['Home', 'Spend', 'Debts', 'Split', 'More']);
});

test('More has Events instead of Split, and Events opens Spend at #events', async ({ page }) => {
  await page.goto('/more');
  const more = page.getByRole('region', { name: 'More' });
  await expect(more.getByRole('button', { name: 'Split', exact: true })).toHaveCount(0);
  await more.getByRole('button', { name: /^Events/ }).click();
  await expect(page).toHaveURL(/\/spend#events$/);
});

test('on phones the bar floats as a glass pill with a capsule on the current tab', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'phone');
  const nav = page.getByRole('navigation', { name: 'Menu' });
  const css = await nav.evaluate((el) => {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const cur = el.querySelector('[aria-current="page"]')!;
    return {
      position: cs.position,
      radius: cs.borderTopLeftRadius,
      bottom: parseFloat(cs.bottom),
      left: r.left,
      right: window.innerWidth - r.right,
      capsule: getComputedStyle(cur).backgroundColor,
      ind: getComputedStyle(el.querySelector(':scope > i')!).display,
    };
  });
  expect(css.position).toBe('fixed');
  expect(css.radius).toBe('32px');
  expect(css.bottom).toBeGreaterThanOrEqual(12);
  expect(css.left).toBeGreaterThanOrEqual(12);
  expect(css.right).toBeGreaterThanOrEqual(12);
  expect(css.capsule).not.toBe('rgba(0, 0, 0, 0)');
  expect(css.ind).toBe('none');
  for (const [scheme, fill] of [
    ['light', 'rgba(255, 255, 255, 0.35)'],
    ['dark', 'rgba(18, 27, 69, 0.34)'],
  ] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await expect(nav).toHaveCSS('background-color', fill);
    await expect(nav).toHaveCSS('backdrop-filter', /blur\(14px\)/);
  }
});

test('on phones in light mode the labels stay readable over a dark card', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'phone');
  await page.emulateMedia({ colorScheme: 'light' });
  const nav = page.getByRole('navigation', { name: 'Menu' });
  // Worst case: the whole bar sits over the navy of a card face.
  const lowest = await nav.evaluate((el) => {
    const rgba = (c: string) => c.match(/[\d.]+/g)!.map(Number);
    const [r, g, b, a = 1] = rgba(getComputedStyle(el).backgroundColor);
    const lum = (rgb: number[]) => {
      const [R, G, B] = rgb.map((v) => (v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * R! + 0.7152 * G! + 0.0722 * B!;
    };
    const bg = lum([r!, g!, b!].map((v, i) => v * a + [10, 18, 51][i]! * (1 - a)));
    return Math.min(
      ...[...el.querySelectorAll('a:not([aria-current])')].map(
        (x) => (bg + 0.05) / (lum(rgba(getComputedStyle(x).color).slice(0, 3)) + 0.05),
      ),
    );
  });
  // The owner chose 65% see-through over the usual 4.5:1.
  expect(lowest).toBeGreaterThanOrEqual(3);
});

test('dropdown arrows sit inside the box, and amount boxes have no step arrows', async ({
  page,
}) => {
  await page.goto('/spend');
  const style = (el: Element) => {
    const cs = getComputedStyle(el);
    return [cs.appearance, cs.paddingRight, cs.backgroundImage !== 'none'];
  };
  expect(await page.locator('select').first().evaluate(style)).toEqual(['none', '40px', true]);
  await openAdd(page);
  await expect(page.getByLabel('Amount (₹)')).toHaveCSS('appearance', 'textfield');
});
