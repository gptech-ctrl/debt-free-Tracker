import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;

async function signIn(page: Page) {
  const u = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' });
  sb.rows('user_settings').push({ user_id: u.id, strategy: 'avalanche', extra_monthly: 0 });
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'No debts yet' })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
});

test('create a group, add expenses, settle up, track in Debts', async ({ page }) => {
  await signIn(page);
  await page.goto('/split');
  await expect(page.getByRole('heading', { name: 'No groups yet' })).toBeVisible();
  await page.getByRole('button', { name: 'New group' }).first().click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Group name *').fill('Goa trip');
  await sheet.getByRole('button', { name: 'Save' }).click();
  // The message sits under the first member box and says how to fix it.
  await expect(sheet.getByLabel('Members 2', { exact: true })).toHaveAccessibleDescription(
    "Add at least one other person's name, for example Ravi.",
  );
  await sheet.getByLabel('Members 2', { exact: true }).fill('Rahul');
  await sheet.getByLabel('Email or mobile, to invite (optional) 2').fill('not-an-email@');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet.getByRole('alert')).toHaveText('Enter a valid email or Indian mobile number.');
  await sheet.getByLabel('Email or mobile, to invite (optional) 2').fill('98470 11111');
  await sheet.getByLabel('Members 3', { exact: true }).fill('Anu');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Goa trip' })).toBeVisible();
  expect(sb.rows('split_members').find((m) => m.display_name === 'Rahul')).toMatchObject({
    invite_phone: '9847011111',
    user_id: null,
  });
  await expect(page.getByText('Invited')).toBeVisible();

  await page.getByRole('button', { name: 'Add expense' }).click();
  const ex = page.getByRole('dialog');
  await ex.getByLabel('What was it for? *').fill('Dinner');
  await ex.getByLabel('Amount (₹) *').fill('3000');
  await expect(ex.getByText('₹1,000 each for 3 people')).toBeVisible();
  await ex.getByRole('button', { name: 'Percent' }).click();
  await ex.getByLabel('Anu Percent').fill('50');
  await expect(ex.getByText(/% \/ 100%/)).toBeVisible();
  await ex.getByRole('button', { name: 'Save' }).click();
  await expect(ex.getByRole('alert')).toHaveText(
    /^Fix the split so it adds up\. 116\.66% \/ 100%$/,
  );
  await ex.getByRole('button', { name: 'Equally' }).click();
  await ex.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: /Dinner/ })).toBeVisible();
  await expect(page.getByText(/You are owed/).first()).toBeVisible();
  expect(sb.rows('split_expense_shares')).toHaveLength(3);

  await expect(page.getByRole('heading', { name: 'Fewest payments to settle' })).toBeVisible();
  await page.getByRole('button', { name: 'Track in Debts' }).first().click();
  await expect(page.getByText('Added to Debts')).toBeVisible();
  expect(sb.rows('debts')[0]).toMatchObject({ type: 'lent', balance: 1000, notes: 'Goa trip' });

  await page.getByRole('button', { name: 'Record payment' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: /→ You/ }).first()).toBeVisible();
  expect(sb.rows('split_settlements')).toHaveLength(1);
});

test('sample groups and the Add menu', async ({ page }) => {
  await signIn(page);
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByText('You can be debt-free by')).toBeVisible();
  await page.goto('/split');
  await expect(page.getByRole('button', { name: /Munnar trip/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Flat 4B/ })).toBeVisible();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Shared expense/ })
    .click();
  await expect(page.getByRole('dialog').getByText('Which group?')).toBeVisible();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Munnar trip/ })
    .click();
  await expect(page.getByRole('dialog').getByText('Add expense')).toBeVisible();
});
