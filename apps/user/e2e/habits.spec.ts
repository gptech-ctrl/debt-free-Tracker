import { allDebts, openAdd } from './redesign-helpers';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

const PW = 'Str0ng!Passw0rd';
const en = JSON.parse(
  readFileSync(new URL('../../../packages/i18n/src/en.json', import.meta.url), 'utf8'),
) as Record<string, string>;
let sb: FakeSupabase;

const today = new Date();
const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

async function signIn(
  page: Page,
  budget: Record<string, unknown>,
  extra: Record<string, unknown> = {},
) {
  const u = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' });
  sb.rows('user_settings').push({
    user_id: u.id,
    strategy: 'avalanche',
    extra_monthly: 0,
    budget,
    retirement: {},
    npv: {},
    last_savings_tab: null,
    ...extra,
  });
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'No debts yet' })).toBeVisible();
  return u;
}

const safeToday = async (page: Page) =>
  Number(
    ((await page.getByTestId('safe-card').locator('b').first().textContent()) ?? '').replace(
      /[^\d]/g,
      '',
    ),
  );

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
});

test('spending: two-tap logging, jars, funds, breakdown, delete with undo', async ({ page }) => {
  await signIn(page, { income: 30000, preset: 'jars', salary_day: 1 });
  // Home shows the safe-to-spend card even before any debts.
  await expect(page.getByTestId('safe-card')).toContainText('Safe to spend today');
  await page.getByTestId('safe-card').getByRole('link', { name: 'Add an expense' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Spending' })).toBeVisible();
  const before = await safeToday(page);
  const daysLeft =
    new Date(today.getFullYear(), today.getMonth() + 1, 1).getDate() &&
    Math.round(
      (new Date(today.getFullYear(), today.getMonth() + 1, 1).getTime() -
        new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) /
        864e5,
    );
  expect(before).toBe(Math.floor(24000 / daysLeft));

  // Without an amount, tapping a category asks for one.
  await openAdd(page);
  await page.getByRole('button', { name: 'Tea & snacks' }).click();
  await expect(page.getByText('Enter an amount first.')).toBeVisible();
  await openAdd(page);
  await page.getByLabel('Amount (₹)').fill('15');
  await page.getByRole('button', { name: 'Tea & snacks' }).click();
  await expect(page.getByText('Saved ₹15 · Tea & snacks')).toBeVisible();
  await expect.poll(() => sb.rows('expenses').length).toBe(1);
  expect(sb.rows('expenses')[0]).toMatchObject({
    amount: 15,
    jar: 'wants',
    category: 'tea',
    spent_on: iso(today),
  });
  // The sheet closes once saved.
  await expect(page.getByRole('dialog', { name: 'Add an expense' })).toBeHidden();
  await expect(page.locator('[data-jar-meter="wants"]')).toContainText('₹15 of ₹9,000');
  await expect(page.locator('[data-cat="tea"]')).toContainText('₹15');

  // A Petrol fund keeps ₹500 aside; spending from it counts against it.
  await page
    .getByTestId('spend-pills')
    .getByRole('button', { name: /^Funds/ })
    .click();
  await page.getByLabel('Fund name *').fill('Petrol');
  await page.getByLabel('Each month (₹) *').fill('500');
  await page.getByRole('button', { name: 'Add fund' }).click();
  await expect(page.locator('[data-fund="Petrol"]')).toContainText('₹0 of ₹500');
  await expect
    .poll(() => (sb.rows('user_settings')[0]!.budget as { funds?: unknown[] }).funds?.length)
    .toBe(1);
  await openAdd(page);
  await page.getByLabel('Amount (₹)').fill('227');
  await page
    .getByRole('group', { name: 'Needs' })
    .getByRole('button', { name: 'Petrol', exact: true })
    .click();
  await expect(page.locator('[data-fund="Petrol"]')).toContainText('₹227 of ₹500');
  await expect(page.locator('[data-fund="Petrol"]')).toContainText('₹273 left');
  await page.getByTestId('hero').getByRole('link', { name: 'Spending' }).click();
  // Free money: 24,000 − 15 − 227 − 273 kept in the fund = 23,485.
  await expect.poll(() => safeToday(page)).toBe(Math.floor(23485 / daysLeft));

  // Delete with undo
  await page.getByRole('button', { name: 'Delete Tea & snacks ₹15' }).click();
  await expect.poll(() => sb.rows('expenses').length).toBe(1);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => sb.rows('expenses').length).toBe(2);

  // Salary day setting saves to the budget.
  await page.getByLabel('Salary comes on day').selectOption('25');
  await expect
    .poll(() => (sb.rows('user_settings')[0]!.budget as { salary_day?: number }).salary_day)
    .toBe(25);
});

test('tap a fund: Edit fund opens filled in, saves, and Delete takes two taps', async ({
  page,
}) => {
  await signIn(page, {
    income: 30000,
    preset: 'jars',
    salary_day: 1,
    funds: [{ id: 'f1', name: 'Petrol', monthly: 500, jar: 'needs' }],
  });
  const funds = () =>
    (sb.rows('user_settings')[0]!.budget as { funds?: { monthly: number }[] }).funds ?? [];
  await page.goto('/spend#funds');
  const row = page.locator('[data-fund="Petrol"]');
  await expect(row).toContainText('₹0 of ₹500');
  await expect(row.getByRole('button', { name: 'Remove Petrol' })).toHaveCount(0);
  await row.click();
  const sheet = page.getByRole('dialog', { name: 'Edit fund' });
  await expect(sheet.getByLabel('Fund name *')).toHaveValue('Petrol');
  await expect(sheet.getByLabel('Each month (₹) *')).toHaveValue('500');
  await expect(sheet.getByRole('button', { name: 'Needs' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await sheet.getByLabel('Each month (₹) *').fill('800');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => funds()[0]?.monthly).toBe(800);
  await expect(row).toContainText('₹0 of ₹800');
  await row.click();
  await sheet.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(sheet.getByRole('button', { name: 'Tap again to delete' })).toBeVisible();
  expect(funds()).toHaveLength(1);
  await sheet.getByRole('button', { name: 'Tap again to delete' }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => funds().length).toBe(0);
  await expect(row).toHaveCount(0);
});

test('no income yet: spending asks for it', async ({ page }) => {
  const u = await signIn(page, { income: 0 });
  u.annualIncome = 0;
  await page.goto('/spend');
  await expect(
    page.getByRole('heading', { name: 'Set up your salary jars to start' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Add my income' }).click();
  await expect(page).toHaveURL(/\/savings\/budget$/);
});

test('salary day and Money Date banners; Money Date checklist', async ({ page }) => {
  await signIn(
    page,
    { income: 30000, preset: 'jars', salary_day: today.getDate() },
    { reminders: { money_date_day: 1 } },
  );
  await expect(page.getByText('Salary day!')).toBeVisible();
  await page.getByRole('button', { name: '+1 more' }).click();
  await expect(page.getByText('15 minutes to check this month')).toBeVisible();
  await page.getByRole('link', { name: 'Start' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Money Date' })).toBeVisible();
  await expect(page.getByText('0 of 6 done')).toBeVisible();
  for (const l of ["Mark this month's EMIs and bills paid", 'See where the money went']) {
    await page.getByLabel(l).click();
    await expect(page.getByLabel(l)).toBeChecked();
  }
  await expect(page.getByText('2 of 6 done')).toBeVisible();
  const month = iso(today).slice(0, 7);
  await expect
    .poll(
      () =>
        (sb.rows('user_settings')[0]!.habits as { money_dates?: Record<string, string[]> })
          ?.money_dates?.[month],
    )
    .toEqual(['paid', 'spending']);
  for (const l of [
    'Update loan balances and card bills',
    'Check your jars against what you spent',
    'Update savings, emergency fund and investments',
    "Set next month's extra payment",
  ]) {
    await page.getByLabel(l).click();
    await expect(page.getByLabel(l)).toBeChecked();
  }
  await expect(page.getByText('Money Date done for this month. Well done!')).toBeVisible();
  await expect
    .poll(
      () =>
        (sb.rows('user_settings')[0]!.habits as { money_dates: Record<string, string[]> })
          .money_dates[month]?.length,
    )
    .toBe(6);
  // The offline query cache writes at most once a second.
  await page.waitForTimeout(1200);
  await page.goto('/');
  await expect(page.getByText('Salary day!')).toBeVisible();
  await expect(page.getByText('15 minutes to check this month')).toHaveCount(0);
});

test('progress card shares an image without amounts; habit reminder switches', async ({ page }) => {
  const u = await signIn(page, { income: 30000, preset: 'jars', salary_day: 1 });
  sb.rows('debts').push({
    id: '30000000-0000-4000-8000-000000000001',
    user_id: u.id,
    type: 'loan',
    sub_type: 'vehicle',
    name: 'Bike loan',
    balance: 48600,
    interest_rate: 11,
    emi: 1809,
    due_day: 20,
    closed: false,
    is_sample: false,
    created_at: new Date().toISOString(),
  });
  sb.rows('debt_payments').push({
    id: '30000000-0000-4000-8000-000000000002',
    debt_id: '30000000-0000-4000-8000-000000000001',
    user_id: u.id,
    paid_on: iso(new Date(today.getFullYear(), today.getMonth(), 1)),
    amount: 1809,
  });
  // The progress card moved from Home to Debts in the F redesign.
  await page.goto('/debts');
  await allDebts(page);
  await expect(page.getByRole('heading', { name: 'Your progress' })).toBeVisible();
  await expect(page.getByText('Payments made').locator('..')).toContainText('1');
  await expect(page.getByText('Paid on salary day').locator('..')).toContainText('1 mo in a row');
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Share my progress' }).click();
  expect((await dl).suggestedFilename()).toBe('debt-free-progress.png');
  await expect(page.getByText('Image saved to your downloads')).toBeVisible();

  await page.goto('/reminders');
  await page.getByRole('switch', { name: 'Safe to spend, every morning' }).click();
  await expect
    .poll(() => (sb.rows('user_settings')[0]!.reminders as { morning?: boolean })?.morning)
    .toBe(true);
  await page.getByLabel('Money Date on day').selectOption('15');
  await expect
    .poll(
      () => (sb.rows('user_settings')[0]!.reminders as { money_date_day?: number })?.money_date_day,
    )
    .toBe(15);
});

test('learn: lessons open without an account; 60-second quiz with a shareable score', async ({
  page,
}) => {
  await page.goto('/signin');
  await page.getByRole('link', { name: 'Learn the money basics' }).click();
  await expect(page).toHaveURL(/\/learn\/basics$/);
  await expect(page.locator('[data-lesson]')).toHaveCount(10);
  await expect(
    page.locator('[data-lesson="l8"]').getByRole('link', { name: 'Try it' }),
  ).toHaveAttribute('href', '/tools/small');
  await expect(
    page.locator('[data-lesson="l1"]').getByRole('link', { name: 'Try it with a free account' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Module 2: Safety net' }).click();
  await expect(page.locator('[data-lesson]')).toHaveCount(6);

  await page.getByRole('link', { name: '60-second quiz' }).click();
  await page.getByRole('button', { name: 'Start the quiz' }).click();
  const right = [1, 1, 1, 1, 2, 1, 1, 1, 1, 1];
  for (let i = 0; i < 10; i++) {
    await expect(page.getByText(`Question ${i + 1} of 10`)).toBeVisible();
    // Answer 3 wrong on purpose (questions 2, 5, 9).
    const pick = [1, 4, 8].includes(i) ? (right[i]! + 1) % 3 : right[i]!;
    await page
      .getByRole('button', { name: en[`qz_q${i + 1}_${'abc'[pick]}`], exact: true })
      .click();
  }
  await expect(page.getByText('7 out of 10')).toBeVisible();
  await expect(page.locator('[data-correct="false"]')).toHaveCount(3);
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Share my score' }).click();
  expect((await dl).suggestedFilename()).toBe('money-quiz.png');
});

test('quiz: time runs out at 60 seconds', async ({ page }) => {
  await page.clock.install();
  await page.goto('/learn/quiz');
  await page.getByRole('button', { name: 'Start the quiz' }).click();
  await page.getByRole('button', { name: en.qz_q1_b, exact: true }).click();
  await page.clock.fastForward(61_000);
  await expect(page.getByText('1 out of 10')).toBeVisible();
  await expect(page.getByText('not answered').first()).toBeVisible();
});
