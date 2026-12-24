import { allDebts, openAdd } from './redesign-helpers';
import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';
import { expectFits } from './fits';

/** Cards: "Paid from" on spends, Add expense from the + menu, the monthly bill, and debit cards. */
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
  await sheet.getByLabel('Paid from').selectOption({ label: 'HDFC Bank · Regalia · Credit' });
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
  await expect(page.getByTestId('spend-list').getByText('HDFC Bank · Regalia')).toBeVisible();
});

test('a remembered card that is gone falls back to savings / bank', async ({ page }) => {
  addCard();
  await signIn(page);
  await page.goto('/spend');
  await openAdd(page);
  await page.getByLabel('Paid from').selectOption('card-1');
  sb.rows('debts').length = 0;
  await page.reload();
  await openAdd(page);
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
  await page.getByRole('button', { name: 'Card', exact: true }).click();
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
  await page.getByRole('dialog').getByRole('button', { name: 'Card', exact: true }).click();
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
  await turn(page);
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
  await turn(page);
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
  await allDebts(page);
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

const addDebit = (over: Record<string, unknown> = {}) =>
  addCard({
    id: 'debit-1',
    name: 'Salary account',
    lender: 'SBI',
    card_kind: 'debit',
    balance: 0,
    original_amount: 0,
    interest_rate: 0,
    credit_limit: null,
    min_due: null,
    due_day: null,
    ...over,
  });
function addSpend(id: string, amount: number, spent_on: string, paid_with: string) {
  sb.rows('expenses').push({
    id,
    user_id: uid,
    amount,
    jar: 'needs',
    category: 'groceries',
    note: null,
    spent_on,
    paid_with,
    created_at: `${spent_on}T10:00:00Z`,
  });
}
const patches = () => sb.calls.filter((c) => c.path.startsWith('PATCH /rest/v1/debts')).length;
const face = (page: Page, name: RegExp) =>
  page.getByRole('main').getByRole('button', { name }).first();
/** Turns the first card over: its buttons are on the back. */
const turn = (page: Page) => page.locator('main button[aria-expanded]').first().click();
/** Cards page → the card's Edit sheet. */
async function editCard(page: Page) {
  await page.goto('/debts/cards');
  await turn(page);
  await page.getByRole('button', { name: 'Edit', exact: true }).first().click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'Edit card' })).toBeVisible();
  return sheet;
}

test('Add a card: Debit asks for the name, bank and notes only', async ({ page }) => {
  await signIn(page);
  await page.goto('/debts/cards');
  await page.getByRole('main').getByRole('button', { name: 'Add a card' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'Add a card' })).toBeVisible();
  const pill = (name: string) =>
    sheet.getByRole('group', { name: 'Card type' }).getByRole('button', { name });
  await expect(pill('Credit')).toHaveAttribute('aria-pressed', 'true');
  expect(await formLabels(page)).toEqual(CARD_FORM);
  await sheet.getByLabel('Credit limit (₹) *').fill('5000');
  await pill('Debit').click();
  await expect(pill('Debit')).toHaveAttribute('aria-pressed', 'true');
  expect(await formLabels(page)).toEqual([
    'Name *',
    'Bank that issued the card',
    'Notes (optional)',
  ]);
  await expect(sheet.getByText('Spends paid with this card come from your savings.')).toBeVisible();
  await sheet.getByLabel('Name *').fill('Salary account');
  await sheet.getByLabel('Bank that issued the card').fill('SBI');
  await sheet.getByRole('button', { name: 'Save' }).click();
  const toast = page.getByRole('status').filter({ hasText: 'Debit card added.' });
  await expect(toast.getByRole('button', { name: 'Undo' })).toBeVisible();
  await expect(toast.getByRole('button', { name: /View plan|Add current bill/ })).toHaveCount(0);
  await expect.poll(() => sb.rows('debts')[0]?.card_kind).toBe('debit');
  expect(sb.rows('debts')[0]).toMatchObject({ lender: 'SBI', balance: 0, credit_limit: null });
});

test('Cards: one list, each card with its pill; tapping opens the bill details or Edit', async ({
  page,
}) => {
  const now = new Date();
  addCard();
  addDebit();
  addSpend('e1', 2000, iso(now), 'debit-1');
  addSpend('e2', 1200, iso(new Date(now.getFullYear(), now.getMonth(), 1)), 'debit-1');
  // The salary month starts on the 1st: the day before is last month's.
  addSpend('e3', 999, iso(new Date(now.getFullYear(), now.getMonth(), 0)), 'debit-1');
  addSpend('e4', 50, iso(now), 'card-1');
  await signIn(page);
  await page.goto('/debts/cards');
  const credit = face(page, /Regalia/);
  await expect(credit).toContainText('Credit');
  await expect(credit).toContainText('₹12,000');
  await expect(credit).toContainText('6% of limit used');
  const debit = face(page, /Salary account/);
  await expect(debit).toContainText('Debit');
  await expect(debit).toContainText('Spent this month₹3,200');
  await expect(debit).toContainText('Pays from savings · No bill');
  // The buttons are on the back; the usage tiles count the credit card alone.
  await expect(page.getByRole('button', { name: 'Pay bill' })).toHaveCount(0);
  await expect(page.getByText('₹1,88,000')).toBeVisible();

  const sheet = page.getByRole('dialog');
  await credit.click();
  await expect(page.getByRole('button', { name: 'Pay bill' })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Add current bill' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Details' }).click();
  for (const text of ['Credit limit (₹)', 'Minimum due (₹)', '₹399/mo'])
    await expect(sheet.getByText(text)).toBeVisible();
  await page.keyboard.press('Escape');
  // Turning the debit card turns the credit card back: Edit is its only button.
  await debit.click();
  await expect(page.getByRole('button', { name: 'Details' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Pay bill' })).toHaveCount(0);
  await page.getByRole('main').getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(sheet.getByRole('heading', { name: 'Edit card' })).toBeVisible();
});

test('a card with a bill cannot switch to Debit until the bill is paid', async ({ page }) => {
  addCard({ balance: 12400, statement_day: 20 });
  await signIn(page);
  let sheet = await editCard(page);
  // A card from before the kind is credit: saving it unchanged sends nothing.
  await sheet.getByRole('button', { name: 'Credit' }).click();
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet).toBeHidden();
  sheet = await editCard(page);
  // The saved bill counts, not what is typed.
  await sheet.getByLabel('Current bill (₹)').fill('0');
  await sheet.getByRole('button', { name: 'Debit' }).click();
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet.getByRole('alert')).toHaveText(
    "Pay off this card's ₹12,400 bill first, then switch it to Debit.",
  );
  await expect(sheet.getByRole('button', { name: 'Debit' })).toBeFocused();
  expect(patches()).toBe(0);
  await page.keyboard.press('Escape');

  // Paying in full closes the card; switched to Debit it is back on the Cards page.
  await page.goto('/debts/cards');
  await turn(page);
  await page.getByRole('button', { name: 'Pay bill' }).click();
  await sheet.getByRole('button', { name: 'Full bill · ₹12,400' }).click();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => sb.rows('debts')[0]?.closed).toBe(true);
  await page.goto('/debts');
  await allDebts(page);
  await page
    .getByRole('button', { name: /Regalia/ })
    .first()
    .click();
  sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Edit', exact: true }).click();
  await sheet.getByRole('button', { name: 'Debit' }).click();
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect.poll(() => sb.rows('debts')[0]?.card_kind).toBe('debit');
  await page.goto('/debts/cards');
  await expect(face(page, /Regalia/)).toContainText('Debit');
});

test('a ₹0 card switches to Debit and back to Credit; its spends stay linked', async ({ page }) => {
  addCard({ balance: 0, min_due: null, statement_day: 20 });
  addSpend('e1', 300, iso(new Date()), 'card-1');
  await signIn(page);
  let sheet = await editCard(page);
  await sheet.getByRole('button', { name: 'Debit' }).click();
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('status').filter({ hasText: /^Saved/ })).toBeVisible();
  await expect.poll(() => sb.rows('debts')[0]?.card_kind).toBe('debit');
  expect(sb.rows('debts')[0]).toMatchObject({ credit_limit: null, statement_day: null });

  sheet = await editCard(page);
  await sheet.getByRole('button', { name: 'Credit' }).click();
  for (const [label, value] of [
    ['Credit limit (₹) *', '90000'],
    ['Statement date (day of month) *', '18'],
    ['Due day of the month *', '5'],
  ] as const) {
    await sheet.getByRole('button', { name: 'Save changes' }).click();
    await expect(sheet.getByLabel(label)).toBeFocused();
    await sheet.getByLabel(label).fill(value);
  }
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect.poll(() => sb.rows('debts')[0]?.card_kind).toBe('credit');
  expect(sb.rows('debts')[0]).toMatchObject({ balance: 0, credit_limit: 90000, due_day: 5 });
  expect(sb.rows('expenses')[0]!.paid_with).toBe('card-1');
});

test('switching to Debit when the server has a newer bill: Couldn’t sync, and the bill stays', async ({
  page,
}) => {
  addCard({ balance: 0, min_due: null, statement_day: 20 });
  await signIn(page);
  const sheet = await editCard(page);
  await sheet.getByRole('button', { name: 'Debit' }).click();
  // Entered on another phone meanwhile.
  sb.rows('debts')[0]!.balance = 700;
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('main').getByText("Couldn't sync", { exact: true })).toBeVisible();
  expect(patches()).toBe(1);
  expect(sb.rows('debts')[0]!.balance).toBe(700);
  expect(sb.rows('debts')[0]!.card_kind).not.toBe('debit');
});

test('Paid from names each card’s kind; a debit spend works offline and changes no balance', async ({
  page,
  context,
}) => {
  addCard();
  addDebit();
  await signIn(page);
  await page.goto('/spend');
  await openAdd(page);
  await expect(page.getByLabel('Paid from').locator('option')).toHaveText([
    'Savings / bank',
    'HDFC Bank · Regalia · Credit',
    'SBI · Salary account · Debit',
  ]);
  await context.setOffline(true);
  await page.getByLabel('Paid from').selectOption({ label: 'SBI · Salary account · Debit' });
  await openAdd(page);
  await page.getByLabel('Amount (₹)').fill('450');
  await page.getByRole('button', { name: 'Groceries' }).click();
  await expect(page.getByText('Saved ₹450 · Groceries')).toBeVisible();
  expect(sb.rows('expenses')).toHaveLength(0);
  await context.setOffline(false);
  await expect.poll(() => sb.rows('expenses')[0]?.paid_with).toBe('debit-1');
  expect(sb.rows('debts').map((d) => d.balance)).toEqual([12000, 0]);
  await page.goto('/report');
  await expect(page.getByTestId('rp-source').getByText('SBI · Salary account')).toBeVisible();
});

test('with only a debit card, every debt screen is as it is with no debts', async ({ page }) => {
  const main = page.getByRole('main');
  const paths = ['/', '/debts', '/debts/plan', '/debts/breakdown', '/calendar', '/reminders'];
  await signIn(page);
  const before: string[] = [];
  for (const path of paths) {
    await page.goto(path);
    await expect(main.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(main.locator('[aria-busy="true"]')).toHaveCount(0);
    before.push(await main.innerText());
  }
  addDebit();
  await page.goto('/debts/cards');
  await expect(face(page, /Salary account/)).toBeVisible();
  await expect(page.getByText('Available')).toHaveCount(0);
  await expect(page.getByRole('meter')).toHaveCount(0);
  for (const [i, path] of paths.entries()) {
    await page.goto(path);
    await expect.poll(() => main.innerText(), path).toBe(before[i]);
  }
});

test('a credit card with a due line keeps the card shape at 390px', async ({ page }) => {
  addCard();
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto('/debts/cards');
  const face = page.locator('main button', { has: page.getByText('Credit', { exact: true }) });
  await expect(face).toContainText(/due/i);
  const ratio = await face.evaluate((e: HTMLElement) => e.offsetWidth / e.offsetHeight);
  expect(ratio).toBeGreaterThan(1.57);
});

test('a 120-character name fits at 320px in Malayalam, and the pill stays whole', async ({
  page,
}) => {
  const name = 'ശമ്പള അക്കൗണ്ട് കാർഡ് '.repeat(6).slice(0, 120);
  addCard({ name, lender: name });
  addDebit({ name, lender: name });
  sb.users[0]!.lang = 'ml';
  await page.addInitScript(() => localStorage.setItem('dft.lang', 'ml'));
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('/signin');
  await page.locator('input[type=password]').fill(PW);
  await page.locator('input[name=identifier], input[type=text]').first().fill('asha@example.com');
  await page.locator('form button[type=submit]').click();
  await expect(page).not.toHaveURL(/\/signin/);
  await expect(page.locator('main h1').first()).toBeVisible();
  await page.goto('/debts/cards');
  for (const kind of ['ക്രെഡിറ്റ്', 'ഡെബിറ്റ്']) {
    const pill = page.locator('main button').getByText(kind, { exact: true });
    await pill.scrollIntoViewIfNeeded();
    await expect(pill).toBeInViewport({ ratio: 1 });
    expect(await pill.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  }
  await expectFits(page.getByRole('main'));
});

test('a tap turns a card over for its buttons, and turns it back', async ({ page }) => {
  addCard();
  await signIn(page);
  await page.goto('/debts/cards');
  const front = face(page, /Credit/);
  const pay = page.getByRole('button', { name: 'Pay bill' });
  const back = page.getByRole('main').getByRole('button', { name: 'Regalia', exact: true });
  const height = (await front.boundingBox())!.height;
  await expect(pay).toBeHidden();
  await front.press('Enter');
  await expect(pay).toBeVisible();
  await expect(back).toBeFocused();
  await expect(front).toBeHidden();
  await back.press('Enter');
  await expect(front).toBeFocused();
  await expect(pay).toBeHidden();
  // Once it has finished turning.
  await expect.poll(async () => (await front.boundingBox())!.height).toBeCloseTo(height, 0);
});

test('a card takes its bank\u2019s colour; an unknown bank keeps the usual one', async ({
  page,
}) => {
  addCard();
  addCard({ id: 'card-2', name: 'Local', lender: 'Town Co-op' });
  await signIn(page);
  await page.goto('/debts/cards');
  const image = (name: RegExp) =>
    face(page, name).evaluate((e) => getComputedStyle(e).backgroundImage);
  expect(await image(/Regalia/)).toContain('rgb(11, 61, 122)');
  expect(await image(/Local/)).toBe('none');
});
