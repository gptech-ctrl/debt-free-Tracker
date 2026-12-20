import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

/** Help: the drawer item, the "?" button that opens the guide for this screen, FAQ search. */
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
  sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' });
});

test('Help in the menu opens Getting started; its steps link to the screens', async ({ page }) => {
  await signIn(page);
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Help', exact: true }).click();
  await expect(page).toHaveURL(/\/help\/start$/);
  await expect(page.getByRole('heading', { name: 'Help', level: 1 })).toBeVisible();
  await expect(page.getByText('Add your debts')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Take the tour' })).toBeVisible();
  await page.getByRole('link', { name: /Set your salary and jars/ }).click();
  await expect(page).toHaveURL(/\/savings\/budget$/);
});

test('"?" on the cards screen opens the Credit cards guide', async ({ page }) => {
  await signIn(page);
  await page.goto('/debts/cards');
  await page.getByRole('button', { name: 'Help for this screen' }).click();
  await expect(page).toHaveURL(/\/help\/guides\/cards$/);
  const guide = page.getByRole('button', { name: 'Credit cards', exact: true });
  await expect(guide).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByText(/Tap Add a credit card and enter its name/)).toBeVisible();
  // The other guides stay closed.
  await expect(page.getByRole('button', { name: 'Payoff plan', exact: true })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
});

test('v2: "?" on the bell inbox and on business reports opens their guides', async ({ page }) => {
  await signIn(page);
  await page.goto('/notifications');
  await page.getByRole('button', { name: 'Help for this screen' }).click();
  await expect(page).toHaveURL(/\/help\/guides\/notifications$/);
  await expect(page.getByText(/Tap Nothing today if you didn't/i)).toBeVisible();
  await page.goto('/business/reports');
  await page.getByRole('button', { name: 'Help for this screen' }).click();
  await expect(page).toHaveURL(/\/help\/guides\/bizreports$/);
  await expect(page.getByText('Pick one or more partners', { exact: false })).toBeVisible();
  await page.goto('/help/faq');
  await expect(
    page.getByText('Should I add shop credit as a shop tab or a credit card?'),
  ).toBeVisible();
});

test('FAQ search forgives a typo, and an empty result offers a way out', async ({ page }) => {
  await signIn(page);
  await page.goto('/help/faq');
  const search = page.getByLabel('Search the questions');
  await search.fill('statment');
  await expect(page.getByText('What is the statement date of my card?')).toBeVisible();
  await expect(page.getByText('Can I use it offline?')).toHaveCount(0);
  await search.fill('zebra crossing');
  await expect(page.getByText('No questions match “zebra crossing”.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(search).toHaveValue('');
  await expect(page.getByText('Can I use it offline?')).toBeVisible();
});

test('guides for switched-off features are hidden', async ({ page }) => {
  sb.features = { ...sb.features, split: false };
  await signIn(page);
  await page.goto('/help/guides');
  await expect(page.getByRole('button', { name: 'Payoff plan', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Split expenses', exact: true })).toHaveCount(0);
});

test('a guide that is switched off or unknown falls back to the list', async ({ page }) => {
  sb.features = { ...sb.features, split: false };
  await signIn(page);
  await page.goto('/help/guides/split');
  await expect(page).toHaveURL(/\/help\/guides$/);
  await page.goto('/help/guides/nope');
  await expect(page).toHaveURL(/\/help\/guides$/);
  await expect(page.getByRole('button', { name: 'Home', exact: true })).toBeVisible();
});
