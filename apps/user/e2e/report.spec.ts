import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

/** Monthly report: income, spent, saved, debts paid, what paid for spends; CSV and print. */
const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;
let uid: string;

const now = new Date();
const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
const day1 = `${month}-01`;

async function signIn(page: Page) {
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
}

function spend(id: string, amount: number, jar: string, category: string, paid_with?: string) {
  sb.rows('expenses').push({
    id,
    user_id: uid,
    amount,
    jar,
    category,
    note: null,
    spent_on: day1,
    paid_with: paid_with ?? null,
    created_at: `${day1}T10:00:00Z`,
  });
}

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
  uid = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' }).id;
  sb.rows('user_settings').push({
    user_id: uid,
    strategy: 'avalanche',
    extra_monthly: 0,
    budget: { income: 30000, preset: 'jars', salary_day: 1 },
    retirement: {},
    npv: {},
    habits: {},
    reminders: {},
    last_savings_tab: null,
  });
});

test('Home → Monthly report shows the month’s figures and what paid for them', async ({ page }) => {
  sb.rows('debts').push({
    id: 'card-1',
    user_id: uid,
    type: 'card',
    name: 'Regalia',
    lender: 'HDFC Bank',
    balance: 12000,
    original_amount: 12000,
    interest_rate: 42,
    credit_limit: 200000,
    min_due: 600,
    due_day: 5,
    closed: false,
    is_sample: false,
    created_at: '2026-01-01T00:00:00Z',
  });
  spend('e1', 1000, 'needs', 'groceries', 'card-1');
  spend('e2', 500, 'wants', 'eating_out');
  spend('e3', 2000, 'savings', 'savings');
  await signIn(page);
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'More' }).click();
  await page
    .getByRole('region', { name: 'More' })
    .getByRole('button', { name: 'Monthly report' })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Monthly report' })).toBeVisible();
  const sum = page.getByTestId('rp-summary');
  await expect(sum.getByText('₹30,000')).toBeVisible(); // income
  await expect(sum.getByText('₹1,500')).toBeVisible(); // spent
  await expect(sum.getByText('₹2,000')).toBeVisible(); // saved
  await expect(sum.getByText('₹26,500')).toBeVisible(); // left over
  const src = page.getByTestId('rp-source');
  await expect(src.getByText('HDFC Bank · Regalia')).toBeVisible();
  await expect(src.getByText('Savings / bank')).toBeVisible();

  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download CSV' }).click(),
  ]);
  expect(dl.suggestedFilename()).toBe(`debt-free-report-${month}.csv`);
  const text = await (await dl.createReadStream()).toArray();
  const raw = Buffer.concat(text).toString('utf8');
  expect(raw.startsWith('\ufeff')).toBe(true); // Excel reads ₹ and Malayalam
  const csv = raw.slice(1);
  expect(csv.split('\n')[0]).toBe('Section,Item,Amount');
  expect(csv).toContain('Summary,Income,30000');
  expect(csv).toContain('Paid from,HDFC Bank · Regalia,1000');
});

test('A month with nothing logged says so and offers to log an expense', async ({ page }) => {
  await signIn(page);
  await page.goto('/report');
  await expect(page.getByText('Nothing logged this month yet')).toBeVisible();
  await page.getByRole('button', { name: 'Log an expense' }).click();
  await expect(page.getByRole('dialog').getByLabel('Amount (₹)')).toBeVisible();
});

test('Picking an earlier month shows that month, even beyond the Spending screen’s history', async ({
  page,
}) => {
  const old = new Date(now.getFullYear(), now.getMonth() - 8, 1);
  const oldMonth = `${old.getFullYear()}-${String(old.getMonth() + 1).padStart(2, '0')}`;
  sb.rows('expenses').push({
    id: 'old',
    user_id: uid,
    amount: 777,
    jar: 'needs',
    category: 'groceries',
    note: null,
    spent_on: `${oldMonth}-15`,
    paid_with: null,
    created_at: `${oldMonth}-15T10:00:00Z`,
  });
  await signIn(page);
  await page.goto('/report');
  await expect(page.getByText('Nothing logged this month yet')).toBeVisible();
  await page.getByLabel('Month').selectOption(oldMonth);
  await expect(page.getByTestId('rp-summary').getByText('₹777')).toBeVisible();
});
