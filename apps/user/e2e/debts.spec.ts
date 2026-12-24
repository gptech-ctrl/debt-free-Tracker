import { allDebts } from './redesign-helpers';
import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';
import { expectFits } from './fits';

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
  return u;
}

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
});

test('add a loan, record a payment, see the plan, delete', async ({ page }) => {
  await signIn(page);
  await page.goto('/debts');
  await allDebts(page);
  await expect(page.getByRole('heading', { name: 'No debts yet' })).toBeVisible();
  await page.getByRole('button', { name: 'Add first debt' }).click();
  await page.getByRole('button', { name: 'Loan / EMI' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet.getByRole('alert')).toBeVisible();
  await sheet.getByLabel('Name *').fill('Home loan');
  await sheet.getByLabel('Outstanding balance (₹) *').fill('500000');
  await sheet.getByLabel('Interest rate (% a year) *').fill('9');
  await sheet.getByLabel('Months left').fill('60');
  await sheet.getByLabel('Due day of the month *').fill('5');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Debt added. It’s now in your payoff plan.')).toBeVisible();
  await allDebts(page);
  await expect(page.getByRole('button', { name: /Home loan/ })).toBeVisible();
  await expect.poll(() => sb.rows('debts').length).toBe(1);
  expect(sb.rows('debts')[0]).toMatchObject({
    name: 'Home loan',
    emi: 10379,
    original_amount: 500000,
  });

  await page.getByRole('button', { name: /Home loan/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Record payment' }).click();
  await expect(page.getByRole('dialog').getByLabel('Amount')).toHaveValue('10379');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Payment recorded')).toBeVisible();
  await expect.poll(() => sb.rows('debt_payments').length).toBe(1);

  await page.getByRole('link', { name: 'Payoff plan' }).click();
  await expect(page.getByRole('heading', { name: 'Your debt-free plan' })).toBeVisible();
  await page.locator('#extraN').fill('5000');
  await expect(page.getByText(/less interest/)).toBeVisible();
  await expect.poll(() => sb.rows('user_settings')[0]?.extra_monthly).toBe(5000);

  await page.getByRole('link', { name: 'Breakdown' }).click();
  await expect(page.getByText('Total interest this month')).toBeVisible();

  await page.getByRole('link', { name: 'My debts' }).click();
  await allDebts(page);
  await page.getByRole('button', { name: /Home loan/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Tap again to delete' }).click();
  await expect(page.getByRole('heading', { name: 'No debts yet' })).toBeVisible();
});

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** A ₹1,00,000 loan at 9% with one ₹10,000 payment: ₹750 interest, ₹9,250 off the balance. */
function seedLoan(uid: string, paidOn: string) {
  sb.rows('debts').push({
    id: 'loan-1',
    user_id: uid,
    type: 'loan',
    name: 'Bike loan',
    balance: 90750,
    original_amount: 100000,
    interest_rate: 9,
    emi: 10000,
    due_day: 5,
    closed: false,
    is_sample: false,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  });
  sb.rows('debt_payments').push({
    id: 'pay-1',
    debt_id: 'loan-1',
    user_id: uid,
    paid_on: paidOn,
    amount: 10000,
    interest_part: 750,
    principal_part: 9250,
    months_applied: null,
    created_at: '2026-01-02T00:00:00Z',
    updated_at: '2026-01-02T00:00:00Z',
  });
}

test('a ₹100 typo against ₹1,000 interest, edited to ₹10,000: ₹9,000 off, as if typed right', async ({
  page,
}) => {
  const u = await signIn(page);
  sb.rows('debts').push({
    id: 'loan-2',
    user_id: u.id,
    type: 'loan',
    name: 'Car loan',
    balance: 100000,
    original_amount: 100000,
    interest_rate: 12,
    emi: 10000,
    due_day: 5,
    closed: false,
    is_sample: false,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  });
  await page.goto('/debts');
  await allDebts(page);
  await page.getByRole('button', { name: /Car loan/ }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Record payment' }).click();
  await sheet.getByLabel('Amount').fill('100');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => sb.rows('debt_payments')[0]?.interest_due).toBe(1000);
  await page.getByRole('button', { name: /Car loan/ }).click();
  await sheet.getByRole('button', { name: /₹100\b/ }).click();
  await sheet.getByLabel('Amount').fill('10000');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect.poll(() => sb.rows('debts')[0]?.balance, { timeout: 10_000 }).toBe(91000);
  expect(sb.rows('debt_payments')[0]).toMatchObject({ interest_part: 1000, principal_part: 9000 });
});

test('Delete is in Edit debt, not on the detail sheet', async ({ page }) => {
  const u = await signIn(page);
  seedLoan(u.id, iso(new Date()));
  await page.goto('/debts');
  await allDebts(page);
  await page.getByRole('button', { name: /Bike loan/ }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('button', { name: 'Record payment' })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Edit', exact: true })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Close', exact: true })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Delete' })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(sheet.getByRole('button', { name: 'Save changes' })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Delete' }).click();
  await sheet.getByRole('button', { name: 'Tap again to delete' }).click();
  await expect(page.getByRole('heading', { name: 'No debts yet' })).toBeVisible();
  await expect.poll(() => sb.rows('debts').length).toBe(0);
});

test('Edit debt sends only what changed: a balance moved since by another phone stays', async ({
  page,
}) => {
  const u = await signIn(page);
  seedLoan(u.id, iso(new Date()));
  await page.goto('/debts');
  await allDebts(page);
  await page.getByRole('button', { name: /Bike loan/ }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Edit', exact: true }).click();
  // Another phone records a payment while this form is open.
  sb.rows('debts')[0]!.balance = 80000;
  await sheet.getByLabel('Name *').fill('Bike loan SBI');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect.poll(() => sb.rows('debts')[0]?.name).toBe('Bike loan SBI');
  const patch = sb.calls.find((c) => c.path.startsWith('PATCH /rest/v1/debts'));
  expect(Object.keys(patch!.body as object)).toEqual(['name']);
  expect(sb.rows('debts')[0]).toMatchObject({ balance: 80000 });
});

test('tap a payment in history: Edit payment, change the amount, balance follows', async ({
  page,
  browser,
}) => {
  const paidOn = iso(new Date(Date.now() - 10 * 864e5));
  const u = await signIn(page);
  seedLoan(u.id, paidOn);
  await page.goto('/debts');
  await allDebts(page);
  await page.getByRole('button', { name: /Bike loan/ }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: /₹10,000/ }).click();
  await expect(sheet.getByRole('heading', { name: 'Edit payment · Bike loan' })).toBeVisible();
  await expect(sheet.getByLabel('Amount')).toHaveValue('10000');
  await expect(sheet.getByLabel('Date')).toHaveValue(paidOn);
  await expect(sheet.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
  await sheet.getByLabel('Amount').fill('12000');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet).toBeHidden();
  // Sent once its Undo is over.
  await expect.poll(() => sb.rows('debts')[0]?.balance, { timeout: 10_000 }).toBe(88750);
  expect(sb.rows('debt_payments')[0]).toMatchObject({ amount: 12000, paid_on: paidOn });

  await page.getByRole('button', { name: /Bike loan/ }).click();
  const row = sheet.getByRole('button', { name: /₹12,000/ });
  await expect(row).toBeVisible();

  // A second phone has the same payment open.
  const phone2 = await browser.newContext();
  const other = await phone2.newPage();
  await sb.install(other);
  await other.goto('/signin');
  await other.getByLabel('Email or mobile number').fill('asha@example.com');
  await other.getByLabel('Password', { exact: true }).fill(PW);
  await other.getByRole('button', { name: 'Sign in' }).click();
  await expect(other).not.toHaveURL(/\/signin/);
  await other.goto('/debts');
  await allDebts(other);
  await other.getByRole('button', { name: /Bike loan/ }).click();
  await other
    .getByRole('dialog')
    .getByRole('button', { name: /₹12,000/ })
    .click();
  await expect(other.getByRole('dialog').getByLabel('Amount')).toHaveValue('12000');

  await row.click();
  await sheet.getByRole('button', { name: 'Delete' }).click();
  await sheet.getByRole('button', { name: 'Tap again to delete' }).click();
  await expect(sheet).toBeHidden();
  // Sent once its Undo is over.
  await expect.poll(() => sb.rows('debt_payments').length, { timeout: 10_000 }).toBe(0);
  // What the payment took off goes back: ₹88,750 + ₹11,250.
  expect(sb.rows('debts')[0]).toMatchObject({ balance: 100000 });
  await allDebts(page);
  await page.getByRole('button', { name: /Bike loan/ }).click();
  await expect(sheet.getByText('No payments recorded yet.')).toBeVisible();

  // Deleting it again from the other phone changes nothing and shows no error.
  const del = () => sb.calls.filter((c) => c.path.includes('/rpc/delete_debt_payment')).length;
  await other.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await other.getByRole('dialog').getByRole('button', { name: 'Tap again to delete' }).click();
  await expect.poll(del, { timeout: 10_000 }).toBe(2);
  await other.waitForTimeout(500);
  await expect(other.getByText("Couldn't sync")).toHaveCount(0);
  expect(sb.rows('debts')[0]).toMatchObject({ balance: 100000 });
  await phone2.close();
});

test('cards view and the add menu', async ({ page }) => {
  await signIn(page);
  await page.goto('/debts/cards');
  await expect(page.getByText('No cards added.')).toBeVisible();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Debt or loan' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Card', exact: true }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Name *').fill('HDFC card');
  await sheet.getByLabel('Credit limit (₹) *').fill('100000');
  await sheet.getByLabel('Statement date (day of month) *').fill('20');
  await sheet.getByLabel('Due day of the month *').fill('12');
  await sheet.getByRole('button', { name: 'Save' }).click();
  // The current bill is the next step.
  await page.getByRole('button', { name: 'Add current bill' }).first().click();
  await page.getByRole('dialog').getByLabel('Total bill (₹)').fill('45000');
  await page.getByRole('dialog').getByRole('button', { name: 'Save bill' }).click();
  await expect(page.getByText('45% of limit used')).toBeVisible();
  await expect(page.getByText('Caution').first()).toBeVisible();
});

// The phone and desktop projects run this at 390px and 1280px.
for (const colorScheme of ['light', 'dark'] as const)
  test(`the + menu: six options, each with an icon and a line under it (${colorScheme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await signIn(page);
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    const options = page.getByRole('dialog').locator('button[aria-pressed]');
    await expect(options).toHaveText([
      'ExpenseDaily spending, bills & purchases',
      'Debt or loanLoans, credit cards & repayments',
      'Rent & billsRent, electricity, water & more',
      'Investment or insurancePortfolios & coverage policies',
      'Savings goalTargets for future dreams & funds',
      'Shared expenseSplit costs with friends or family',
    ]);
    for (const option of await options.all()) {
      const icon = (await option.locator('svg').boundingBox())!;
      const title = (await option.locator('b').boundingBox())!;
      expect(icon.x + icon.width).toBeLessThan(title.x);
    }
    await expectFits(page.getByRole('dialog'));
  });

test('the + menu fits at 320px in Malayalam', async ({ page }) => {
  (await signIn(page)).lang = 'ml';
  await page.evaluate(() => localStorage.setItem('dft.lang', 'ml'));
  await page.setViewportSize({ width: 320, height: 720 });
  await page.reload();
  await page.getByRole('button', { name: 'ചേർക്കുക', exact: true }).click();
  await expect(page.getByText('സുഹൃത്തുക്കളോ കുടുംബമോ ആയി ചെലവ് പങ്കിടുക')).toBeVisible();
  await expectFits(page.getByRole('dialog'));
});

test('Undo of a payment delete: it waits on the phone while Undo shows', async ({
  page,
  context,
}) => {
  const u = await signIn(page);
  seedLoan(u.id, iso(new Date()));
  await page.goto('/debts');
  await allDebts(page);
  const sheet = page.getByRole('dialog');
  // Opened once online, so the screen and its sheets are loaded before going offline.
  await page.getByRole('button', { name: /Bike loan/ }).click();
  await sheet.getByRole('button', { name: /₹10,000/ }).click();
  await expect(sheet.getByLabel('Amount')).toHaveValue('10000');
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  const del = () => sb.calls.filter((c) => c.path.includes('/rpc/delete_debt_payment')).length;
  const remove = async () => {
    await page.getByRole('button', { name: /Bike loan/ }).click();
    await sheet.getByRole('button', { name: /₹10,000/ }).click();
    await sheet.getByRole('button', { name: 'Delete' }).click();
    await sheet.getByRole('button', { name: 'Tap again to delete' }).click();
    await expect(sheet).toBeHidden();
  };
  const toast = page.getByRole('status').filter({ hasText: 'Deleted' });

  // Offline: the delete waits on this phone, so Undo takes it back.
  await context.setOffline(true);
  await remove();
  await toast.getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('button', { name: /Bike loan/ }).click();
  await expect(sheet.getByRole('button', { name: /₹10,000/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await context.setOffline(false);
  await page.waitForTimeout(1500);
  expect(del()).toBe(0);
  expect(sb.rows('debt_payments')).toHaveLength(1);

  // Online: the delete is held while its Undo shows, so Undo means the server never hears of it
  // (recording it again after it synced would work the interest out anew).
  await remove();
  await toast.getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('button', { name: /Bike loan/ }).click();
  await expect(sheet.getByRole('button', { name: /₹10,000/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(6500); // past the hold
  expect(del()).toBe(0);
  expect(sb.rows('debt_payments')).toHaveLength(1);

  // Online, no Undo: nothing is sent while the toast shows, then the delete goes.
  await remove();
  await expect(toast).toBeVisible();
  await page.waitForTimeout(3000);
  expect(del()).toBe(0);
  await expect.poll(del, { timeout: 10_000 }).toBe(1);
  await expect.poll(() => sb.rows('debt_payments').length).toBe(0);
  expect(sb.rows('debts')[0]).toMatchObject({ balance: 100000 });
});

test('Undo of a payment edit: held on the phone while Undo shows, never sent back', async ({
  page,
}) => {
  const u = await signIn(page);
  seedLoan(u.id, iso(new Date()));
  await page.goto('/debts');
  await allDebts(page);
  const sheet = page.getByRole('dialog');
  const upd = () => sb.calls.filter((c) => c.path.includes('/rpc/update_debt_payment')).length;
  const edit = async (from: string, to: string) => {
    await page.getByRole('button', { name: /Bike loan/ }).click();
    await sheet.getByRole('button', { name: new RegExp(from) }).click();
    await sheet.getByLabel('Amount').fill(to);
    await sheet.getByRole('button', { name: 'Save changes' }).click();
    await expect(sheet).toBeHidden();
  };
  const toast = page.getByRole('status').filter({ hasText: 'Saved' });

  // Undo while it is held: the server never hears of the edit, and no reverse edit is sent.
  await edit('₹10,000', '5000');
  await toast.getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('button', { name: /Bike loan/ }).click();
  await expect(sheet.getByRole('button', { name: /₹10,000/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(6500); // past the hold
  expect(upd()).toBe(0);
  expect(sb.rows('debt_payments')[0]).toMatchObject({ amount: 10000, interest_part: 750 });
  expect(sb.rows('debts')[0]).toMatchObject({ balance: 90750 });

  // No Undo: nothing is sent while the toast shows, then the edit goes.
  await edit('₹10,000', '12000');
  await page.waitForTimeout(3000);
  expect(upd()).toBe(0);
  await expect.poll(upd, { timeout: 10_000 }).toBe(1);
  await expect.poll(() => sb.rows('debts')[0]?.balance).toBe(88750);
});

test('the payment form checks like the investment one: up to ₹100 crore, a date', async ({
  page,
}) => {
  const u = await signIn(page);
  seedLoan(u.id, iso(new Date()));
  await page.goto('/debts');
  await allDebts(page);
  await page.getByRole('button', { name: /Bike loan/ }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: /₹10,000/ }).click();
  await sheet.getByLabel('Amount').fill('2000000000');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet.getByText(/Enter an amount/)).toBeVisible();
  await expect(sheet.getByLabel('Amount')).toBeFocused();
  await sheet.getByLabel('Amount').fill('12000');
  await sheet.getByLabel('Date').fill('');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet.getByText("Enter the date. It's needed to save.")).toBeVisible();
  await expect(sheet.getByLabel('Date')).toBeFocused();
  await page.waitForTimeout(300);
  expect(sb.calls.filter((c) => c.path.includes('/rpc/update_debt_payment'))).toHaveLength(0);
});
