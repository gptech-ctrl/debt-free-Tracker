import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

/** The redesigned Home: safe-to-spend card, money grid, notices and due summaries. */
const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
  const u = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' });
  sb.rows('user_settings').push({ user_id: u.id, strategy: 'avalanche', extra_monthly: 0 });
});

const setIncome = () =>
  (sb.rows('user_settings')[0]!.budget = { income: 60000, preset: 'jars', salary_day: null });

async function signIn(page: Page) {
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'No debts yet' })).toBeVisible();
}

test('safe to spend: what is left, days to salary, and + Expense', async ({ page }) => {
  setIncome();
  await signIn(page);
  const card = page.getByTestId('safe-card');
  await expect(card).toContainText('days to salary');
  await card.getByRole('link', { name: 'Add an expense' }).click();
  await expect(page).toHaveURL(/\/spend$/);
});

test('safe to spend without income asks for it', async ({ page }) => {
  sb.users[0]!.annualIncome = 0;
  await signIn(page);
  await page.getByTestId('safe-card').getByRole('link', { name: 'Set income' }).click();
  await expect(page).toHaveURL(/\/savings\/budget$/);
});

test('the money grid opens eight places', async ({ page }) => {
  await signIn(page);
  const money = page.getByRole('region', { name: 'Money', exact: true });
  await expect(money.getByRole('link')).toHaveText([
    'Cards',
    'Loans',
    'Bills',
    'Savings',
    'Events',
    'Report',
    'Calendar',
    'EMI',
  ]);
  await money.getByRole('link', { name: 'Events' }).click();
  await expect(page).toHaveURL(/\/spend#events$/);
});

test('one notice at a time: the announcement first, "+1 more" for the sample note', async ({
  page,
}) => {
  sb.announcement = 'Maintenance on Sunday night.';
  await signIn(page);
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByText('You can be debt-free by')).toBeVisible();
  await expect(page.getByText('Maintenance on Sunday night.')).toBeVisible();
  await expect(page.getByText(/This is sample data/)).toHaveCount(0);
  await page.getByRole('button', { name: /^\+\d+ more$/ }).click();
  await expect(page.getByText(/This is sample data/)).toBeVisible();
  await page.getByRole('button', { name: 'Clear samples' }).click();
  await expect(page.getByRole('heading', { name: 'No debts yet' })).toBeVisible();
});

const uid = () => sb.users[0]!.id;
const rentOn = (start: string) =>
  sb.rows('recurring_bills').push({
    id: '10000000-0000-4000-8000-000000000001',
    user_id: uid(),
    project_id: null,
    kind: 'rent',
    name: 'House rent',
    amount: 9000,
    every_months: 1,
    start_date: start,
    paid_count: 0,
    details: {},
    created_at: '2026-01-01T00:00:00Z',
  });

/** A pay-later debt, so Home shows the full layout; due long ago it leads the overdue list. */
const debtDue = (due: string) =>
  sb.rows('debts').push({
    id: '30000000-0000-4000-8000-000000000001',
    user_id: uid(),
    type: 'paylater',
    name: 'Simpl',
    balance: 990,
    original_amount: 990,
    due_date: due,
    closed: false,
    is_sample: false,
    created_at: '2026-01-01T00:00:00Z',
  });
const signInWithDebt = async (page: Page, due: string) => {
  debtDue(due);
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByTestId('safe-card')).toBeVisible();
};

test('two investments due the same day: paying one leaves no copy behind', async ({ page }) => {
  for (const [n, name] of [
    [1, 'SIP A'],
    [2, 'SIP B'],
  ] as const)
    sb.rows('investments').push({
      id: `20000000-0000-4000-8000-00000000000${n}`,
      user_id: uid(),
      kind: 'sip',
      name,
      amount: 1000,
      freq: 'monthly',
      start_date: '2025-01-01',
      track_from: `${new Date().toISOString().slice(0, 7)}-01`,
      is_sample: false,
      created_at: '2026-01-01T00:00:00Z',
    });
  await signInWithDebt(page, '2020-01-01');
  const overdue = page.getByRole('region', { name: /overdue/ });
  const marks = overdue.getByRole('button', { name: 'Mark paid' });
  await expect(marks).toHaveCount(3);
  await marks.first().click(); // Simpl, above the two SIPs
  await expect(marks).toHaveCount(2);
  await marks.first().click(); // SIP A
  await expect(marks).toHaveCount(1);
  await expect(overdue.getByText('SIP A')).toHaveCount(0);
});

test('nothing overdue: says so, and See all still opens the due page', async ({ page }) => {
  await signInWithDebt(page, '2030-01-01');
  await expect(page.getByText('Nothing overdue')).toBeVisible();
  await page.getByRole('link', { name: 'See all' }).click();
  await expect(page).toHaveURL(/\/due$/);
});

test('nothing overdue is not claimed when bills did not load', async ({ page }) => {
  await page.route('**/rest/v1/recurring_bills**', (r) => r.abort());
  await signInWithDebt(page, '2030-01-01');
  await page.waitForLoadState('networkidle');
  await expect(page.getByTestId('safe-card')).toBeVisible();
  await expect(page.getByText('Nothing overdue')).toHaveCount(0);
});

test('a bill due early next month is on the due page too', async ({ page }) => {
  const d = new Date();
  d.setDate(d.getDate() + 12);
  rentOn(d.toLocaleDateString('en-CA'));
  await signIn(page);
  await page.getByRole('link', { name: 'See all' }).first().click();
  await expect(page.getByRole('region', { name: 'Due now' }).getByText('House rent')).toBeVisible();
});
