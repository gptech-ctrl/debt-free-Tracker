import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

/** Offline: loaded data stays, expenses are kept on the phone and sent later, other edits wait. */
const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;

async function signIn(page: Page): Promise<string> {
  const u = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' });
  sb.rows('user_settings').push({
    user_id: u.id,
    strategy: 'avalanche',
    extra_monthly: 0,
    budget: { income: 30000, preset: 'jars', salary_day: 1 },
    retirement: {},
    npv: {},
    habits: {},
    reminders: {},
    last_savings_tab: null,
  });
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
  return u.id;
}

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
});

test('an expense logged offline waits on the phone, then sends once, when back online', async ({
  page,
  context,
}) => {
  await signIn(page);
  await page.goto('/spend');
  await expect(page.getByLabel('Amount (₹)')).toBeVisible();

  await context.setOffline(true);
  const banner = page.getByRole('status').filter({ hasText: "You're offline" });
  await expect(banner).toContainText('you can still log expenses');
  await page.getByLabel('Amount (₹)').fill('250');
  await page.getByRole('button', { name: 'Groceries' }).click();
  await expect(page.getByText(/Saved on this phone/)).toBeVisible();
  await expect(banner).toContainText('1 expense waiting to send');
  await page.getByText('All 1 entries').click();
  await expect(page.locator('details').getByText('Waiting to send')).toBeVisible();
  // Kept across a restart of the app.
  expect(sb.rows('expenses')).toHaveLength(0);

  await context.setOffline(false);
  await expect(page.getByText('1 expense sent')).toBeVisible();
  await expect(page.locator('details').getByText('Waiting to send')).toHaveCount(0);
  expect(sb.rows('expenses')).toHaveLength(1);
  expect(sb.rows('expenses')[0]).toMatchObject({ amount: 250, category: 'groceries' });
  await expect(banner).toHaveCount(0);
});

test('a queued expense sent twice still makes one row', async ({ page }) => {
  const uid = await signIn(page);
  const id = '30000000-0000-4000-8000-000000000001';
  const item = {
    id,
    amount: 99,
    jar: 'wants',
    category: 'shopping',
    note: '',
    spentOn: new Date().toISOString().slice(0, 10),
    paidWith: null,
  };
  // The first send got through but the answer was lost, so the item is still queued.
  sb.rows('expenses').push({
    id,
    user_id: uid,
    amount: 99,
    jar: 'wants',
    category: 'shopping',
    note: null,
    spent_on: item.spentOn,
    paid_with: null,
    created_at: new Date().toISOString(),
  });
  await page.evaluate(
    ([uid, it]) => localStorage.setItem(`dft.outbox.${uid}`, JSON.stringify([it])),
    [uid, item] as const,
  );
  await page.reload();
  await expect(page.getByText('1 expense sent')).toBeVisible();
  expect(sb.rows('expenses').filter((r) => r.id === id)).toHaveLength(1);
});

test('other changes offline: the form stays open with what was typed, and says why', async ({
  page,
  context,
}) => {
  await signIn(page);
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByText('You can be debt-free by')).toBeVisible();
  await page.goto('/debts');
  await page
    .getByRole('button', { name: /SBI Home Loan/ })
    .first()
    .click();
  await page.getByRole('dialog').getByRole('button', { name: 'Edit' }).click();
  const sheet = page.getByRole('dialog');
  await context.setOffline(true);
  await sheet.getByLabel('Name *').fill('SBI loan (renamed)');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/needs the internet.*Nothing you typed is lost/)).toBeVisible();
  await expect(sheet.getByLabel('Name *')).toHaveValue('SBI loan (renamed)');
  await context.setOffline(false);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Changes saved.').first()).toBeVisible();
});
