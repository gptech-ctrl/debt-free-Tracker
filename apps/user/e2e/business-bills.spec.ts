import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';
import { expectFits } from './fits';

/** Business bills paid later or in parts, by different partners (v2 §4). */
const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;

async function signInWithSample(page: Page) {
  const u = sb.addUser({ email: 'anu@example.com', password: PW, fullName: 'Anu Thomas' });
  sb.rows('user_settings').push({ user_id: u.id, strategy: 'avalanche', extra_monthly: 0 });
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('anu@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByText('You can be debt-free by')).toBeVisible();
}

const tab = (page: Page, name: string) => page.getByRole('link', { name, exact: true }).click();

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
});

test('an unpaid bill, paid in two parts by two partners; settle up counts only what is paid', async ({
  page,
}) => {
  await signInWithSample(page);
  await page.goto('/business');
  await page.getByRole('button', { name: /Christmas plum cake/ }).click();
  await tab(page, 'Settle up');
  await expect(page.getByText('Riya pays you ₹10,900')).toBeVisible();

  await tab(page, 'Expenses');
  const filters = page.getByRole('group', { name: 'Show' });
  await expect(filters.getByRole('button', { name: 'All 4' })).toBeVisible();
  await expect(filters.getByRole('button', { name: 'To pay 0' })).toBeVisible();

  // Add a bill not paid yet, with a supplier and a pay-by date.
  await page.getByRole('button', { name: 'Add expense' }).first().click();
  const s = page.getByRole('dialog');
  await s.getByLabel('What was it for? *').fill('Dry fruits');
  await s.getByLabel('Amount *').fill('8400');
  await s.getByLabel('Supplier (optional)').fill('Kerala Dry Fruits');
  await s.getByRole('button', { name: 'Not paid yet' }).click();
  await expect(s.getByLabel('Paid by')).toHaveCount(0);
  await s.getByLabel('Pay by (optional)').fill('2026-12-26');
  await expect(s.getByText("It won't change anyone's settle-up balance")).toBeVisible();
  await expectFits(s);
  await s.getByRole('button', { name: 'Save expense' }).click();
  await expect(s).toBeHidden();
  expect(
    sb
      .rows('bpt_expense_payments')
      .filter((x) => x.expense_id === sb.rows('bpt_expenses').at(-1)!.id),
  ).toHaveLength(0);

  const row = page.locator('[data-bill="Dry fruits"]');
  await expect(row).toContainText('Kerala Dry Fruits · due 26 Dec');
  await expect(row.getByRole('button', { name: 'Not paid · Pay' })).toBeVisible();
  await expect(filters.getByRole('button', { name: 'To pay 1' })).toBeVisible();
  await filters.getByRole('button', { name: 'To pay 1' }).click();
  await expect(page.locator('[data-bill]')).toHaveCount(1);
  await filters.getByRole('button', { name: 'All 5' }).click();

  // Profit counts the bill; balances don't move until someone pays it.
  await tab(page, 'Overview');
  await expect(page.getByTestId('bz-to-pay')).toContainText('₹8,400');
  await expect(page.getByText('Paid ₹23,500 · To pay ₹8,400')).toBeVisible();
  await expect(
    page.getByText("₹8,400 of bills still to pay isn't in anyone's balance yet"),
  ).toBeVisible();
  await tab(page, 'Settle up');
  await expect(page.getByText('Riya pays you ₹10,900')).toBeVisible();
  await expect(
    page.getByText("₹8,400 of bills still to pay isn't in anyone's balance yet"),
  ).toBeVisible();

  // Business home: the KPI and the project card.
  await page
    .getByRole('link', { name: /All projects/ })
    .first()
    .click();
  await expect(page.getByTestId('bz-k-topay')).toContainText('₹8,400');
  await expect(page.getByTestId('bz-k-topay')).toContainText('across 1 bill');
  await expect(page.getByText('₹8,400 of bills still to pay', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Christmas plum cake/ }).click();

  // Riya pays ₹600.
  await tab(page, 'Expenses');
  await row.getByRole('button', { name: 'Not paid · Pay' }).click();
  const pay = page.getByRole('dialog', { name: 'Pay: Dry fruits' });
  await expect(pay.getByTestId('bill-left')).toContainText('₹8,400');
  await pay.getByLabel('Amount *').fill('9000');
  await pay.getByRole('button', { name: 'Save payment' }).click();
  await expect(pay.getByText('That is more than is left to pay (₹8,400).')).toBeVisible();
  await pay.getByLabel('Amount *').fill('600');
  await pay.getByRole('group', { name: 'Who paid?' }).getByRole('button', { name: 'Riya' }).click();
  await expectFits(pay);
  await pay.getByRole('button', { name: 'Save payment' }).click();
  await expect(pay).toBeHidden();
  await expect(row).toContainText('₹600 paid by Riya');
  await expect(row.getByRole('button', { name: '₹7,800 left · Pay' })).toBeVisible();
  await tab(page, 'Settle up');
  await expect(page.getByText('Riya pays you ₹10,600')).toBeVisible();

  // Anu pays the rest with the Full chip; the earlier payment is listed.
  await tab(page, 'Expenses');
  await row.getByRole('button', { name: '₹7,800 left · Pay' }).click();
  await expect(pay.getByText(/Riya paid/)).toBeVisible();
  await pay.getByRole('button', { name: 'Full ₹7,800' }).click();
  await expect(pay.getByLabel('Amount *')).toHaveValue('7800');
  await pay.getByRole('button', { name: 'Save payment' }).click();
  await expect(pay).toBeHidden();
  await expect(row.getByText('Paid', { exact: true })).toBeVisible();
  await expect(filters.getByRole('button', { name: 'To pay 0' })).toBeVisible();
  await tab(page, 'Settle up');
  await expect(page.getByText('Riya pays you ₹14,500')).toBeVisible();
  await expect(page.getByText(/bills still to pay isn't in anyone's balance/)).toHaveCount(0);

  // The bill can't be made smaller than what is already paid.
  await tab(page, 'Expenses');
  await row.getByRole('button', { name: /^Dry fruits/ }).click();
  await expect(s.getByText('Paid ₹8,400 of ₹8,400')).toBeVisible();
  await s.getByLabel('Amount *').fill('5000');
  const saves = sb.rows('bpt_activity').length;
  await s.getByRole('button', { name: 'Save expense' }).click();
  // Said on the field, before anything is sent.
  await expect(
    s.getByText("The bill can't be less than what is already paid (₹8,400)."),
  ).toBeVisible();
  await expect(s.getByLabel('Amount *')).toBeFocused();
  expect(sb.rows('bpt_activity').length).toBe(saves);
  await page.keyboard.press('Escape');

  // The activity log says who paid what.
  const log = sb
    .rows('bpt_activity')
    .filter(
      (a) => a.kind === 'bill_pay_add' && (a.detail as { title: string }).title === 'Dry fruits',
    );
  expect(log.map((a) => (a.detail as { amount: number }).amount)).toEqual([600, 7800]);
});

test('orders paid in part say so', async ({ page }) => {
  await signInWithSample(page);
  await page.goto('/business');
  await page.getByRole('button', { name: /Christmas plum cake/ }).click();
  await tab(page, 'Orders');
  const meera = page.getByRole('article', { name: 'Meera Nair' });
  await expect(meera.getByText('Part paid')).toBeVisible();
  const parish = page.getByRole('article', { name: "St. Mary's Parish" });
  await expect(parish.getByText('Part paid')).toHaveCount(0);
});
