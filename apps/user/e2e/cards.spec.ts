import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';
import { expectFits } from './fits';

/** Credit cards: "Paid from" on spends, Add expense from the + menu, and the monthly bill. */
const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;
let uid: string;

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function addCard(over: Record<string, unknown> = {}) {
  const row = {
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
    statement_day: null,
    last_bill_on: null,
    closed: false,
    is_sample: false,
    created_at: '2026-01-01T00:00:00Z',
    ...over,
  };
  sb.rows('debts').push(row);
  return row;
}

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

test('+ → Add expense, paid with a card; the card balance does not change', async ({ page }) => {
  addCard();
  await signIn(page);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page
    .getByRole('button', { name: /Expense/ })
    .first()
    .click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Amount (₹)').fill('450');
  await sheet.getByLabel('Paid from').selectOption({ label: 'HDFC Bank · Regalia' });
  await sheet.getByRole('button', { name: 'Groceries' }).click();
  await expect(page.getByText('Saved ₹450 · Groceries')).toBeVisible();
  await expect.poll(() => sb.rows('expenses')[0]?.paid_with).toBe('card-1');
  expect(sb.rows('debts')[0]!.balance).toBe(12000);

  // The choice is remembered for the next spend.
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page
    .getByRole('button', { name: /Expense/ })
    .first()
    .click();
  await expect(page.getByRole('dialog').getByLabel('Paid from')).toHaveValue('card-1');
  await page.keyboard.press('Escape');

  // The spend shows what paid for it.
  await page.goto('/spend');
  await page.getByText('All 1 entries').click();
  await expect(page.locator('details').getByText('HDFC Bank · Regalia')).toBeVisible();
});

test('a remembered card that is gone falls back to savings / bank', async ({ page }) => {
  addCard();
  await signIn(page);
  await page.goto('/spend');
  await page.getByLabel('Paid from').selectOption('card-1');
  sb.rows('debts').length = 0;
  await page.reload();
  await expect(page.getByLabel('Paid from')).toHaveValue('');
  await expect(page.getByLabel('Paid from').locator('option')).toHaveText(['Savings / bank']);
});

test('the card statement prompt asks for this month’s bill, prefilled with the balance plus card spends', async ({
  page,
}) => {
  const today = new Date();
  const y = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  addCard({ statement_day: y.getDate() > 28 ? 28 : y.getDate() });
  // When yesterday is after the 28th, the statement was on the 28th; move it to keep the test simple.
  const stmt = new Date(y.getFullYear(), y.getMonth(), Math.min(y.getDate(), 28));
  const inside = iso(new Date(stmt.getFullYear(), stmt.getMonth(), stmt.getDate() - 3));
  for (const [i, amount] of [700, 1300].entries())
    sb.rows('expenses').push({
      id: `e${i}`,
      user_id: uid,
      amount,
      jar: 'wants',
      category: 'shopping',
      note: null,
      spent_on: inside,
      paid_with: 'card-1',
      created_at: `${inside}T10:00:0${i}Z`,
    });
  await signIn(page);
  const banner = page.getByTestId('card-bills');
  await expect(banner).toContainText('HDFC Bank · Regalia statement is out');
  await banner.getByRole('button', { name: 'Enter bill' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toContainText('₹2,000 logged on this card');
  // Balance carried from earlier bills (₹12,000) plus the new card spends.
  await expect(sheet.getByLabel('Total bill (₹)')).toHaveValue('14000');
  await sheet.getByLabel('Total bill (₹)').fill('');
  await sheet.getByLabel('Minimum due (₹)').fill('900');
  await sheet.getByRole('button', { name: 'Save bill' }).click();
  await expect(sheet).toContainText('Enter the total from your statement, for example 15400.');
  await sheet.getByLabel('Total bill (₹)').fill('500');
  await sheet.getByRole('button', { name: 'Save bill' }).click();
  await expect(sheet).toContainText("The minimum due can't be more than the total bill.");
  await sheet.getByLabel('Total bill (₹)').fill('15400');
  await sheet.getByLabel('Minimum due (₹)').fill('770');
  await sheet.getByRole('button', { name: 'Save bill' }).click();
  await expect(page.getByText('Bill saved. Regalia now owes ₹15,400.')).toBeVisible();
  await expect.poll(() => sb.rows('debts')[0]!.balance).toBe(15400);
  expect(sb.rows('debts')[0]!.min_due).toBe(770);
  expect(sb.rows('debts')[0]!.last_bill_on).toBe(iso(stmt));
  await expect(banner).toHaveCount(0);
});

test('a card without a statement date never asks', async ({ page }) => {
  addCard();
  await signIn(page);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByTestId('card-bills')).toHaveCount(0);
});

/** The card form, Add and Edit alike: its labels and the Bill details heading, in order. */
const CARD_FORM = [
  'Name *',
  'Bank that issued the card',
  'Credit limit (₹) *',
  'Statement date (day of month) *',
  'Due day of the month *',
  'Interest rate (% a year)',
  'Notes (optional)',
  'Bill details (optional)',
  'Current bill (₹)',
  'Minimum due (₹)',
];
const formLabels = (page: Page) =>
  page.getByRole('dialog').locator('form label > span:first-child, form h3').allInnerTexts();

test('Add card shows Bill details (optional) with Current bill and Minimum due, after Notes', async ({
  page,
}) => {
  await signIn(page);
  await page.getByRole('button', { name: 'Add first debt' }).click();
  await page.getByRole('button', { name: 'Credit card' }).click();
  const sheet = page.getByRole('dialog');
  expect(await formLabels(page)).toEqual(CARD_FORM);
  await expect(sheet.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
  await sheet.getByLabel('Name *').fill('Millennia');
  await sheet.getByLabel('Bank that issued the card').fill('HDFC Bank');
  await sheet.getByLabel('Credit limit (₹) *').fill('100000');
  await sheet.getByLabel('Due day of the month *').fill('5');
  await sheet.getByRole('button', { name: 'Save' }).click();
  // The statement date is needed to ask for each month's bill.
  await expect(sheet.getByText(/Enter the statement date/)).toBeVisible();
  await sheet.getByLabel('Statement date (day of month) *').fill('32');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet.getByRole('alert')).toBeVisible();
  await sheet.getByLabel('Statement date (day of month) *').fill('18');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => sb.rows('debts')[0]?.statement_day).toBe(18);
  const row = sb.rows('debts')[0]!;
  expect(row.lender).toBe('HDFC Bank');
  expect(row.balance).toBe(0);
  // Bill left blank: the next step is the current bill, now or later from the card.
  // The message and both its buttons fit on a phone; no button label wraps.
  await expectFits(page.getByRole('status').filter({ hasText: 'Card added' }));
  await page.getByRole('button', { name: 'Add current bill' }).first().click();
  const bill = page.getByRole('dialog');
  await bill.getByLabel('Total bill (₹)').fill('5000');
  await bill.getByRole('button', { name: 'Save bill' }).click();
  await expect.poll(() => sb.rows('debts')[0]?.balance).toBe(5000);

  // A card added with its bill: no "Add current bill" step.
  await page.goto('/debts/cards');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Debt or loan' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Credit card', exact: true }).click();
  await sheet.getByLabel('Name *').fill('Amazon Pay');
  await sheet.getByLabel('Credit limit (₹) *').fill('50000');
  await sheet.getByLabel('Statement date (day of month) *').fill('10');
  await sheet.getByLabel('Due day of the month *').fill('28');
  await sheet.getByLabel('Current bill (₹)').fill('5000');
  await sheet.getByLabel('Minimum due (₹)').fill('6000');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet.getByLabel('Minimum due (₹)')).toBeFocused();
  await expect(sheet.getByText("The minimum due can't be more than the total bill.")).toBeVisible();
  await sheet.getByLabel('Minimum due (₹)').fill('250');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => sb.rows('debts')[1]?.balance).toBe(5000);
  expect(sb.rows('debts')[1]).toMatchObject({ name: 'Amazon Pay', min_due: 250 });
  await expect(page.getByRole('status').filter({ hasText: 'Debt added' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add current bill' })).toHaveCount(0);
});

test('Edit card shows the same form with Bill details prefilled from the current bill', async ({
  page,
}) => {
  addCard({ statement_day: 20 });
  await signIn(page);
  await page.goto('/debts/cards');
  await page.getByRole('button', { name: 'Edit', exact: true }).first().click();
  const sheet = page.getByRole('dialog');
  expect(await formLabels(page)).toEqual(CARD_FORM);
  await expect(sheet.getByLabel('Statement date (day of month) *')).toHaveValue('20');
  await expect(sheet.getByLabel('Current bill (₹)')).toHaveValue('12000');
  await expect(sheet.getByLabel('Minimum due (₹)')).toHaveValue('600');
  await expect(sheet.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
  await sheet.getByLabel('Current bill (₹)').fill('15000');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect.poll(() => sb.rows('debts')[0]?.balance).toBe(15000);
});

test('an old card without a statement day must get one on Save', async ({ page }) => {
  addCard();
  await signIn(page);
  await page.goto('/debts/cards');
  await page.getByRole('button', { name: 'Edit', exact: true }).first().click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Notes (optional)').fill('Lounge access');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet.getByText(/Enter the statement date/)).toBeVisible();
  await expect(sheet.getByLabel('Statement date (day of month) *')).toBeFocused();
  // Nothing typed is lost.
  await expect(sheet.getByLabel('Notes (optional)')).toHaveValue('Lounge access');
  await expect(sheet.getByLabel('Current bill (₹)')).toHaveValue('12000');
  expect(sb.rows('debts')[0]?.statement_day).toBeNull();
  await sheet.getByLabel('Statement date (day of month) *').fill('20');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect.poll(() => sb.rows('debts')[0]?.statement_day).toBe(20);
  expect(sb.rows('debts')[0]).toMatchObject({ notes: 'Lounge access', balance: 12000 });
});

test('Edit payment on a card: Full bill counts the payment being edited', async ({ page }) => {
  // A ₹12,000 bill with ₹5,000 paid: ₹7,000 left.
  addCard({ balance: 7000, statement_day: 20 });
  sb.rows('debt_payments').push({
    id: 'pay-1',
    debt_id: 'card-1',
    user_id: uid,
    paid_on: iso(new Date()),
    amount: 5000,
    interest_part: null,
    principal_part: 5000,
    months_applied: null,
    created_at: '2026-01-02T00:00:00Z',
    updated_at: '2026-01-02T00:00:00Z',
  });
  await signIn(page);
  await page.goto('/debts');
  await page
    .getByRole('button', { name: /Regalia/ })
    .first()
    .click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: /₹5,000/ }).click();
  await expect(sheet.getByRole('heading', { name: 'Edit payment · Regalia' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Full bill · ₹12,000' }).click();
  await expect(sheet.getByLabel('Amount')).toHaveValue('12000');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  // Sent once its Undo is over.
  await expect.poll(() => sb.rows('debts')[0]?.balance, { timeout: 10_000 }).toBe(0);
});
