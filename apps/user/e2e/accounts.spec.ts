import { allDebts, openAdd } from './redesign-helpers';
import { expect, test, type Page } from '@playwright/test';
import { startOfDay, toLocalISODate } from '@dft/core';
import { FakeSupabase } from './fake-supabase';
import { expectFits } from './fits';

/** Accounts: balances, transfers, money in and adjustments. */
const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
  const u = sb.addUser({ email: 'anu@example.com', password: PW, fullName: 'Anu Thomas' });
  sb.rows('user_settings').push({ user_id: u.id, strategy: 'avalanche', extra_monthly: 0 });
});

async function open(page: Page) {
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('anu@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/accounts');
  await expect(page.getByRole('heading', { level: 1, name: 'Accounts' })).toBeVisible();
}

const sheet = (page: Page) => page.getByRole('dialog').last();

async function addAccount(page: Page, name: string, type: string, opening: string) {
  await page.getByRole('button', { name: 'Add account' }).click();
  await sheet(page)
    .getByRole('textbox', { name: /Account name/ })
    .fill(name);
  await sheet(page).getByRole('combobox', { name: 'Type' }).selectOption(type);
  await sheet(page).getByRole('spinbutton', { name: 'Opening balance' }).fill(opening);
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(page)).toBeHidden();
}

const bal = (page: Page, name: string) => page.getByTestId(`bal-${name}`);

test('add accounts, transfer, adjust and money in', async ({ page }) => {
  await open(page);
  await addAccount(page, 'HDFC', 'savings', '10000');
  await addAccount(page, 'Purse', 'cash', '0');

  await page.getByRole('button', { name: 'Transfer', exact: true }).click();
  await sheet(page).getByRole('combobox', { name: /^To/ }).selectOption({ label: 'Purse' });
  await sheet(page)
    .getByRole('spinbutton', { name: /Amount/ })
    .fill('2000');
  await sheet(page).getByRole('button', { name: 'Transfer' }).click();
  await expect(bal(page, 'HDFC')).toHaveText('₹8,000');
  await expect(bal(page, 'Purse')).toHaveText('₹2,000');
  // Neither income nor expense.
  expect(sb.rows('expenses')).toHaveLength(0);
  expect(sb.rows('incomes')).toHaveLength(0);

  await page.getByRole('button', { name: /^HDFC/ }).first().click();
  await sheet(page)
    .getByRole('spinbutton', { name: /Balance in your bank/ })
    .fill('7500');
  await sheet(page).getByRole('button', { name: 'Adjust balance' }).click();
  await expect(bal(page, 'HDFC')).toHaveText('₹7,500');
  await expect
    .poll(() => sb.rows('account_moves').map((m) => m.kind))
    .toEqual(['transfer', 'adjust']);

  await page.getByRole('button', { name: 'Money in' }).click();
  await sheet(page)
    .getByRole('spinbutton', { name: /Amount/ })
    .fill('30000');
  await sheet(page).getByRole('combobox', { name: 'Received in' }).selectOption({ label: 'HDFC' });
  await sheet(page).getByRole('switch', { name: 'This is my salary' }).click();
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(bal(page, 'HDFC')).toHaveText('₹37,500');
  await expect.poll(() => sb.rows('incomes')[0]?.salary).toBe(true);
  await expectFits(page.getByRole('main'));
});

test('paying a card from an account, from the + menu, lowers both', async ({ page }) => {
  sb.rows('debts').push({
    id: 'd0000000-0000-4000-8000-000000000001',
    user_id: sb.users[0]!.id,
    type: 'card',
    name: 'Regalia',
    lender: null,
    balance: 5000,
    closed: false,
    interest_rate: 36,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  });
  sb.rows('accounts').push({
    id: 'a0000000-0000-4000-8000-000000000001',
    user_id: sb.users[0]!.id,
    name: 'HDFC',
    kind: 'savings',
    project_id: null,
    opening: 10000,
    opened_on: toLocalISODate(startOfDay()),
    is_default: true,
    closed: false,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  });
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('anu@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
  await page.goto('/accounts');
  await page.getByRole('button', { name: 'Transfer', exact: true }).click();
  await sheet(page).getByRole('combobox', { name: /^To/ }).selectOption({ index: 1 });
  await sheet(page)
    .getByRole('spinbutton', { name: /Amount/ })
    .fill('1500');
  await sheet(page).getByRole('button', { name: 'Transfer' }).click();
  await expect(bal(page, 'HDFC')).toHaveText('₹8,500');
  await expect.poll(() => sb.rows('account_links')[0]?.source).toBe('debt_payments');
  await expect.poll(() => sb.rows('debt_payments')).toHaveLength(1);
  await expect(page.getByText('₹3,500').first()).toBeVisible();
});

test('a transfer made offline shows at once and syncs', async ({ page, context }) => {
  await open(page);
  await addAccount(page, 'HDFC', 'savings', '1000');
  await addAccount(page, 'Purse', 'cash', '0');
  await expect.poll(() => sb.rows('accounts')).toHaveLength(2);
  // Both are read back before the phone goes offline.
  await page.waitForLoadState('networkidle');
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Transfer', exact: true }).click();
  await sheet(page).getByRole('combobox', { name: /^To/ }).selectOption({ label: 'Purse' });
  await sheet(page)
    .getByRole('spinbutton', { name: /Amount/ })
    .fill('400');
  await sheet(page).getByRole('button', { name: 'Transfer' }).click();
  await expect(bal(page, 'Purse')).toHaveText('₹400');
  expect(sb.rows('account_moves')).toHaveLength(0);
  await context.setOffline(false);
  await expect.poll(() => sb.rows('account_moves'), { timeout: 20_000 }).toHaveLength(1);
});

function seedAccount(n: number, name: string, more: Record<string, unknown> = {}) {
  sb.rows('accounts').push({
    id: `a0000000-0000-4000-8000-00000000000${n}`,
    user_id: sb.users[0]!.id,
    name,
    kind: 'savings',
    project_id: null,
    opening: 10000,
    opened_on: toLocalISODate(startOfDay()),
    is_default: false,
    closed: false,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...more,
  });
}

async function signIn(page: Page) {
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('anu@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
}

test('a spend starts on the default account, moves with an edit, or takes none', async ({
  page,
}) => {
  seedAccount(1, 'HDFC', { is_default: true });
  seedAccount(2, 'Purse', { kind: 'cash' });
  await signIn(page);
  await page.goto('/spend');
  await openAdd(page);
  const from = page.getByRole('combobox', { name: 'Paid from' });
  await expect(from.locator('option:checked')).toHaveText('HDFC');
  await page.getByRole('spinbutton', { name: 'Amount (₹)' }).fill('300');
  await page.getByRole('spinbutton', { name: 'Amount (₹)' }).press('Enter');
  // Enter on "Others" asks what it was for.
  await page.getByRole('textbox', { name: /Describe it/ }).fill('Chaya');
  await page.getByRole('textbox', { name: /Describe it/ }).press('Enter');
  await expect.poll(() => sb.rows('account_links')).toHaveLength(1);
  await page.goto('/accounts');
  await expect(bal(page, 'HDFC')).toHaveText('₹9,700');

  await page.goto('/spend');
  await page
    .locator('[data-testid="spend-list"] li', { hasText: 'Chaya' })
    .getByText('Chaya')
    .click();
  await sheet(page).getByRole('combobox', { name: 'Paid from' }).selectOption({ label: 'Purse' });
  await sheet(page).getByRole('button', { name: 'Save changes' }).click();
  await expect
    .poll(() => sb.rows('account_links')[0]?.account_id)
    .toBe('a0000000-0000-4000-8000-000000000002');
  await page.goto('/accounts');
  await expect(bal(page, 'HDFC')).toHaveText('₹10,000');
  await expect(bal(page, 'Purse')).toHaveText('₹9,700');

  await page.goto('/spend');
  await openAdd(page);
  await page.getByRole('combobox', { name: 'Paid from' }).selectOption({ index: 0 });
  await page.getByRole('spinbutton', { name: 'Amount (₹)' }).fill('100');
  await page.getByRole('spinbutton', { name: 'Amount (₹)' }).press('Enter');
  await page.getByRole('textbox', { name: /Describe it/ }).fill('Bus');
  await page.getByRole('textbox', { name: /Describe it/ }).press('Enter');
  await expect.poll(() => sb.rows('expenses')).toHaveLength(2);
  expect(sb.rows('account_links')).toHaveLength(1);
});

test('a bill payment and a debt payment start on the default account', async ({ page }) => {
  seedAccount(1, 'HDFC', { is_default: true });
  sb.rows('recurring_bills').push({
    id: 'b0000000-0000-4000-8000-000000000001',
    user_id: sb.users[0]!.id,
    project_id: null,
    kind: 'rent',
    name: 'House rent',
    details: null,
    amount: 1000,
    every_months: 1,
    start_date: toLocalISODate(startOfDay()),
    paid_count: 0,
    last_entry: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  });
  sb.rows('debts').push({
    id: 'd0000000-0000-4000-8000-000000000001',
    user_id: sb.users[0]!.id,
    type: 'card',
    name: 'Regalia',
    lender: null,
    balance: 5000,
    closed: false,
    interest_rate: 36,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  });
  await signIn(page);
  await page.goto('/more');
  await page.getByRole('button', { name: 'Rent & bills', exact: true }).click();
  await page.getByRole('button', { name: 'Mark paid' }).click();
  await expect(
    sheet(page).getByRole('combobox', { name: 'Paid from' }).locator('option:checked'),
  ).toHaveText('HDFC');
  await sheet(page).getByRole('button', { name: 'Mark paid' }).click();
  await expect.poll(() => sb.rows('account_links').map((l) => l.source)).toEqual(['expenses']);

  await page.goto('/debts');
  await allDebts(page);
  await page.getByRole('button', { name: /^Regalia/ }).click();
  await sheet(page).getByRole('button', { name: 'Record payment' }).click();
  await expect(
    sheet(page).getByRole('combobox', { name: 'Paid from' }).locator('option:checked'),
  ).toHaveText('HDFC');
  await sheet(page).getByRole('spinbutton', { name: 'Amount (₹)' }).fill('500');
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => sb.rows('account_links')).toHaveLength(2);
  await page.goto('/accounts');
  await expect(bal(page, 'HDFC')).toHaveText('₹8,500');
});

test('an order payment is received in the default business account', async ({ page }) => {
  seedAccount(1, 'Till', { kind: 'biz_cash', is_default: true, opening: 0 });
  await signIn(page);
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByText('You can be debt-free by')).toBeVisible();
  await page.goto('/business');
  await page.getByRole('button', { name: /Christmas plum cake/ }).click();
  await page.getByRole('link', { name: 'Orders', exact: true }).click();
  await page.getByRole('button', { name: 'Record payment' }).first().click();
  await expect(
    sheet(page).getByRole('combobox', { name: 'Received in' }).locator('option:checked'),
  ).toHaveText('Till');
  await sheet(page)
    .getByRole('spinbutton', { name: /Amount received|Amount/ })
    .first()
    .fill('200');
  await sheet(page).getByRole('button', { name: 'Save payment' }).click();
  await expect.poll(() => sb.rows('account_links')[0]?.source).toBe('bpt_payments');
  await page.goto('/accounts');
  await expect(bal(page, 'Till')).toHaveText('₹200');
});

test('net worth: a gold asset is listed and matches the Debts screen', async ({ page }) => {
  sb.rows('debts').push({
    id: 'd0000000-0000-4000-8000-000000000009',
    user_id: sb.users[0]!.id,
    type: 'loan',
    name: 'Loan',
    lender: null,
    balance: 50000,
    emi: 2000,
    closed: false,
    interest_rate: 12,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  });
  await open(page);
  await addAccount(page, 'HDFC', 'savings', '10000');
  await addAccount(page, 'Shop', 'current', '5000');

  await page.getByRole('button', { name: 'Add asset' }).click();
  await sheet(page).getByRole('textbox', { name: /Name/ }).fill('Gold chain');
  await sheet(page).getByRole('combobox', { name: 'Category' }).selectOption('gold');
  await sheet(page).getByRole('spinbutton', { name: 'Current value' }).fill('175000');
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(page)).toBeHidden();

  const worth = page.getByTestId('networth');
  await expect(page.getByRole('heading', { name: /Net worth ₹1\.35L/ })).toBeVisible();
  await expect(worth).toContainText('Gold');
  await page.getByRole('switch', { name: 'Include business accounts' }).click();
  await expect(page.getByRole('heading', { name: /Net worth ₹1\.40L/ })).toBeVisible();
  await expect.poll(() => sb.rows('assets').length).toBe(1);
  await expectFits(page.getByRole('main'));

  await page.goto('/debts');
  await allDebts(page);
  await expect(page.getByRole('main')).toContainText('₹1,85,000Saved and invested');
});
