import { openMore } from './redesign-helpers';
import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;

async function signIn(page: Page) {
  const me = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' });
  sb.rows('user_settings').push({ user_id: me.id, strategy: 'avalanche', extra_monthly: 0 });
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'No debts yet' })).toBeVisible();
  return me;
}

const tabs = (page: Page) => page.getByRole('navigation', { name: 'Menu' });
const more = (page: Page) => page.getByRole('region', { name: 'More' });

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
});

test('six labelled tabs: Home, Spend, Debts, Business, Split, More', async ({ page }) => {
  await signIn(page);
  const links = tabs(page).getByRole('link');
  await expect(links).toHaveText(['Home', 'Spend', 'Debts', 'Business', 'Split', 'More']);
  await tabs(page).getByRole('link', { name: 'Spend' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Spending' })).toBeVisible();
  await expect(tabs(page).getByRole('link', { name: 'Spend' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  // Pages that used to be tabs or menu items mark More.
  for (const path of ['/savings', '/calendar', '/report', '/help', '/profile']) {
    await page.goto(path);
    await expect(tabs(page).getByRole('link', { name: 'More' }), path).toHaveAttribute(
      'aria-current',
      'page',
    );
  }
});

test('with Business switched off the bar has five tabs', async ({ page }) => {
  sb.features.business = false;
  await signIn(page);
  await expect(tabs(page).getByRole('link')).toHaveText([
    'Home',
    'Spend',
    'Debts',
    'Split',
    'More',
  ]);
  await tabs(page).getByRole('link', { name: 'More' }).click();
  await expect(more(page).getByRole('button', { name: /^Business/ })).toHaveCount(0);
});

test('the avatar opens More with the profile card', async ({ page }) => {
  await signIn(page);
  await openMore(page);
  await expect(page).toHaveURL(/\/more$/);
  await expect(page.getByRole('heading', { level: 1, name: 'More' })).toBeVisible();
  const card = more(page).getByRole('link', { name: /Asha Menon/ });
  await expect(card).toContainText('asha@example.com');
  await card.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Profile' })).toBeVisible();
});

test('every old menu item is on More and goes where it did', async ({ page }) => {
  await signIn(page);
  const items: [string, RegExp][] = [
    ['Savings', /\/savings/],
    ['Events', /\/spend#events$/],
    ['Calendar', /\/calendar/],
    ['Monthly report', /\/report$/],
    ['Money Date', /\/money-date$/],
    ['Free money tools', /\/tools\/rules$/],
    ['Learn', /\/learn/],
    ['EMI calculator', /\/emi$/],
    ['Prepayment calculator', /\/prepay$/],
    ['Reminders', /\/reminders$/],
    ['Your data', /\/data$/],
    ['Sync', /\/sync$/],
    ['Change password', /\/password$/],
    ['Help', /\/help$/],
  ];
  for (const [label, url] of items) {
    await page.goto('/more');
    await more(page).getByRole('button', { name: label, exact: true }).click();
    await expect(page, label).toHaveURL(url);
    await expect(page.locator('main h1').first(), label).toBeVisible();
  }
  await page.goto('/more');
  await more(page)
    .getByRole('button', { name: /^Business/ })
    .click();
  await expect(page).toHaveURL(/\/business$/);
  await page.goto('/more');
  await more(page)
    .getByRole('button', { name: /^Currency/ })
    .click();
  await expect(page.getByRole('dialog', { name: 'Currency' })).toBeVisible();
  await page.keyboard.press('Escape');
  await more(page).getByRole('button', { name: 'Install the app' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  // Admin console is for admins only.
  await expect(more(page).getByRole('link', { name: 'Admin console' })).toHaveCount(0);
});

test('language switches in place, sign out and delete account work', async ({ page }) => {
  await signIn(page);
  await page.goto('/more');
  await more(page).getByRole('button', { name: 'മലയാളം' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ml');
  await expect(page).toHaveURL(/\/more$/);
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await more(page).getByRole('button', { name: 'Delete my account' }).click();
  await expect(page.getByRole('dialog', { name: 'Delete your account?' })).toBeVisible();
  await page.keyboard.press('Escape');
  await more(page).getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/signin$/);
});

test('dark: the chosen language is navy on lime, readable', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await signIn(page);
  await page.goto('/more');
  const on = more(page).getByRole('button', { name: 'English', pressed: true });
  await expect(on).toHaveCSS('background-color', 'rgb(198, 242, 78)');
  await expect(on).toHaveCSS('color', 'rgb(10, 18, 51)');
});

test('Your data: Load sample data shows it is working until the samples are in', async ({
  page,
}) => {
  await signIn(page);
  // Slow writes down, so the wait is long enough to see.
  await page.route('**/rest/v1/**', async (r) => {
    if (r.request().method() === 'POST') await new Promise((res) => setTimeout(res, 150));
    await r.fallback();
  });
  await page.goto('/data');
  const load = page.getByRole('button', { name: /Load sample data|Loading/ });
  await load.click();
  await expect(load).toHaveAttribute('aria-busy', 'true');
  await expect(load).toBeDisabled();
  await expect(page.getByText(/^Sample data added/)).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole('button', { name: 'Load sample data' })).toBeEnabled();
});
