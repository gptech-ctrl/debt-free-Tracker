import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

/** Review list fixes that show on screen: items 35, 39, 44 and 45. */
const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;
let uid: string;

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
  uid = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' }).id;
  sb.rows('user_settings').push({
    user_id: uid,
    strategy: 'avalanche',
    extra_monthly: 0,
    budget: {},
    retirement: {},
  });
});

async function signIn(page: Page) {
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByTestId('safe-card')).toBeVisible();
}

test('plan with only money lent does not say there are no debts', async ({ page }) => {
  sb.rows('debts').push({
    id: '30000000-0000-4000-8000-000000000002',
    user_id: uid,
    type: 'lent',
    name: 'Ravi',
    balance: 500,
    original_amount: 500,
    due_date: '2030-01-01',
    closed: false,
    is_sample: false,
    created_at: '2026-01-01T00:00:00Z',
  });
  await signIn(page);
  await page.goto('/debts/plan');
  await expect(page.getByRole('heading', { name: 'Nothing to pay off' })).toBeVisible();
});

test('learn links to sign-in, not sign-up, when sign-ups are off', async ({ page }) => {
  sb.features = { registration: false, otp: true };
  await page.goto('/learn/basics');
  await expect(page.getByRole('link', { name: 'Try it' }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Try it with a free account' })).toHaveCount(0);
  await expect(page.locator('a[href$="/signup"]')).toHaveCount(0);
});

test('retirement: an empty age is not saved as 0', async ({ page }) => {
  await signIn(page);
  await page.goto('/savings/retirement');
  const age = page.getByLabel('Your age');
  await age.fill('');
  await expect(page.getByText(/Enter a number from \d+ to \d+\./)).toBeVisible();
  await age.blur();
  // Left empty it keeps saying so, and the saved age is still the old one.
  await page.reload();
  await expect(age).toHaveValue('36');
});

test('a spend dated in the future is refused', async ({ page }) => {
  await signIn(page);
  await page.goto('/spend');
  await page.getByRole('button', { name: 'Add an expense' }).first().click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Amount (₹)').fill('100');
  await form.getByLabel('Date').fill('2030-01-01');
  await form
    .getByRole('button', { name: /^(Add|Save)/ })
    .last()
    .click();
  await expect(form.getByText('Choose today or an earlier date.')).toBeVisible();
  expect(sb.rows('expenses')).toHaveLength(0);
});
