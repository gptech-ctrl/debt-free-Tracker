import { expect, test, type Locator, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';
import { expectFits, overlaps } from './fits';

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
  // Saved on the phone at once; it reaches the server just after.
  await expect.poll(() => sb.rows('bpt_expenses').at(-1)!.title).toBe('Dry fruits');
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
  await s.getByRole('button', { name: 'Save changes' }).click();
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

// ---------------------------------------------------------------- Edit = Add (form parity)
let seq = 0;
const rid = () => `30000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`;
const pad = (x: number) => String(x).padStart(2, '0');
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** A bill of the sample project as a partner's phone left it: `pays` by 'me' or 'Riya'. */
function seedBill(
  title: string,
  amount: number,
  pays: { amount: number; by: 'me' | 'Riya'; mode?: string; on?: string }[],
  due: string | null = null,
) {
  const proj = sb.rows('bpt_projects')[0]!;
  const partners = sb.rows('bpt_partners').filter((x) => x.project_id === proj.id);
  const who = (b: 'me' | 'Riya') =>
    partners.find((x) => (b === 'me' ? x.user_id != null : x.display_name === b))!.id;
  const uid = partners.find((x) => x.user_id != null)!.user_id;
  const now = new Date().toISOString();
  const id = rid();
  sb.rows('bpt_expenses').push({
    id,
    project_id: proj.id,
    title,
    amount,
    spent_on: '2026-12-01',
    category: 'materials',
    paid_by: null,
    mode: null,
    is_personal: false,
    receipt_path: null,
    supplier: null,
    due_date: due,
    created_by: uid,
    created_at: now,
    updated_at: now,
  });
  for (const x of pays)
    sb.rows('bpt_expense_payments').push({
      id: rid(),
      expense_id: id,
      project_id: proj.id,
      amount: x.amount,
      paid_by: who(x.by),
      mode: x.mode ?? null,
      paid_on: x.on ?? '2026-12-02',
      created_by: uid,
      created_at: now,
      updated_at: now,
    });
  return { id, riya: who('Riya'), me: who('me') };
}

async function openExpenses(page: Page) {
  await page.goto('/business');
  await page.getByRole('button', { name: /Christmas plum cake/ }).click();
  await tab(page, 'Expenses');
}

async function editBill(page: Page, title: string) {
  await page
    .locator(`[data-bill="${title}"]`)
    .getByRole('button', { name: new RegExp(`^${title}`) })
    .click();
  return page.getByRole('dialog', { name: 'Edit expense' });
}

const pressed = (s: Locator, name: string) =>
  expect(s.getByRole('group', { name: 'Paid?' }).getByRole('button', { name })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
const saves = () => sb.calls.filter((c) => c.path.includes('bpt_save_expense')).length;
const waiting = (page: Page) => page.locator('main').getByText('Waiting to sync', { exact: true });

test('Edit bill shows Paid in full / Part paid / Not paid yet prefilled, with Paid by and Mode', async ({
  page,
}) => {
  await signInWithSample(page);
  const gas = seedBill('Gas cylinder', 1000, [{ amount: 1000, by: 'Riya', mode: 'upi' }]);
  seedBill('Flour', 1000, [{ amount: 400, by: 'me' }]);
  seedBill('Sugar', 500, [], '2026-12-30');
  await openExpenses(page);

  let s = await editBill(page, 'Gas cylinder');
  await pressed(s, 'Paid in full');
  await expect(s.getByLabel('Paid by')).toHaveValue(String(gas.riya));
  await expect(s.getByLabel('Paid with (optional)')).toHaveValue('upi');
  await expect(s.getByLabel('Pay by (optional)')).toHaveCount(0);
  await expect(s.getByRole('button', { name: 'Save changes' })).toBeVisible();
  await expect(s.getByRole('button', { name: 'Delete', exact: true })).toBeVisible();
  await expect(s.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
  await expectFits(s);
  await page.keyboard.press('Escape');

  s = await editBill(page, 'Flour');
  await pressed(s, 'Part paid');
  await expect(s.getByLabel('Amount paid now *')).toHaveValue('400');
  await expect(s.getByLabel('Paid by')).toBeEnabled();
  await expect(s.getByLabel('Pay by (optional)')).toBeVisible();
  await page.keyboard.press('Escape');

  s = await editBill(page, 'Sugar');
  await pressed(s, 'Not paid yet');
  await expect(s.getByLabel('Pay by (optional)')).toHaveValue('2026-12-30');
  await expect(s.getByLabel('Paid by')).toHaveCount(0);
});

test('picking Not paid yet on a paid bill shows the inline error and changes nothing', async ({
  page,
}) => {
  await signInWithSample(page);
  const gas = seedBill('Gas cylinder', 500, [{ amount: 500, by: 'me' }]);
  await openExpenses(page);
  const bill = sb.rows('bpt_expenses').find((x) => x.id === gas.id)!;
  const at = bill.updated_at;
  const before = saves();

  const s = await editBill(page, 'Gas cylinder');
  await s.getByRole('button', { name: 'Not paid yet' }).click();
  await s.getByRole('button', { name: 'Save changes' }).click();
  const msg = 'Already paid ₹500. Remove that payment first, or pick Part paid.';
  await expect(s.getByRole('alert').filter({ hasText: msg })).toBeVisible();
  await expect(s.getByRole('button', { name: 'Not paid yet' })).toBeFocused();
  await expect(s).toBeVisible();
  await expect(waiting(page)).toHaveCount(0);
  expect(saves()).toBe(before);
  expect(bill.updated_at).toBe(at);

  await s.getByRole('button', { name: 'Part paid' }).click();
  await expect(s.getByText(msg)).toHaveCount(0);
});

test('Part paid → Paid in full on a bill with two payments saves the rest as a new payment today', async ({
  page,
}) => {
  await signInWithSample(page);
  const b = seedBill('Butter', 1000, [
    { amount: 300, by: 'me' },
    { amount: 300, by: 'Riya' },
  ]);
  await openExpenses(page);
  const s = await editBill(page, 'Butter');
  await pressed(s, 'Part paid');
  const part = s.getByLabel('Amount paid now *');
  await expect(part).toHaveValue('600');
  await expect(part).toHaveAttribute('readonly', '');
  await expect(s.getByText('Paid in 2 payments. Tap a payment below to change it.')).toBeVisible();
  await expect(s.getByLabel('Paid by')).toBeDisabled();
  await expect(s.getByLabel('Paid with (optional)')).toBeDisabled();

  await s.getByRole('button', { name: 'Paid in full' }).click();
  await expect(s.getByText('₹400 more will be saved as paid today.')).toBeVisible();
  await s.getByLabel('Paid by').selectOption({ label: 'Riya' });
  await s.getByRole('button', { name: 'Save changes' }).click();
  await expect(s).toBeHidden();

  const pays = () => sb.rows('bpt_expense_payments').filter((x) => x.expense_id === b.id);
  await expect.poll(() => pays().length).toBe(3);
  const added = pays().at(-1)!;
  expect([added.amount, added.paid_by, added.paid_on]).toEqual([400, b.riya, todayIso()]);
  await expect(waiting(page)).toHaveCount(0);
  await expect(
    page.locator('[data-bill="Butter"]').getByText('Paid', { exact: true }),
  ).toBeVisible();
});

test('Edit a paid-in-one-go bill to a lower amount moves its payment with it', async ({ page }) => {
  await signInWithSample(page);
  await openExpenses(page);
  const bill = sb.rows('bpt_expenses').find((e) => e.title === 'Courier')!;
  const pay = sb.rows('bpt_expense_payments').find((x) => x.expense_id === bill.id)!;
  const before = sb.calls.length;

  const s = await editBill(page, 'Courier');
  await pressed(s, 'Paid in full');
  await s.getByLabel('Amount *').fill('1500');
  await s.getByLabel('Paid with (optional)').selectOption({ label: 'Cash' });
  await s.getByRole('button', { name: 'Save changes' }).click();
  await expect(s).toBeHidden();
  await expect.poll(() => [bill.amount, pay.amount, pay.mode]).toEqual([1500, 1500, 'cash']);
  // One server call carries both: they can't land half done.
  const writes = sb.calls
    .slice(before)
    .filter((c) => !c.path.startsWith('GET') && c.path.includes('bpt_'));
  expect(writes.map((c) => c.path)).toEqual(['POST /rest/v1/rpc/bpt_save_expense']);
  await expect(
    page.locator('[data-bill="Courier"]').getByText('Paid', { exact: true }),
  ).toBeVisible();
});

test('bill amount below what is paid shows the inline error', async ({ page }) => {
  await signInWithSample(page);
  seedBill('Butter', 1000, [
    { amount: 300, by: 'me' },
    { amount: 300, by: 'Riya' },
  ]);
  await openExpenses(page);
  const before = saves();
  const s = await editBill(page, 'Butter');
  await s.getByLabel('Amount *').fill('500');
  await s.getByRole('button', { name: 'Save changes' }).click();
  await expect(
    s.getByText("The bill can't be less than what is already paid (₹600)."),
  ).toBeVisible();
  await expect(s.getByLabel('Amount *')).toBeFocused();
  expect(saves()).toBe(before);
});

test('tap a bill payment: Edit payment prefilled; Delete link replaces the ×', async ({ page }) => {
  await signInWithSample(page);
  const b = seedBill('Butter', 1000, [
    { amount: 300, by: 'me', mode: 'cash', on: '2026-12-02' },
    { amount: 300, by: 'Riya', mode: 'upi', on: '2026-12-03' },
  ]);
  await openExpenses(page);
  const row = page.locator('[data-bill="Butter"]');
  const pays = () => sb.rows('bpt_expense_payments').filter((x) => x.expense_id === b.id);

  // From the Pay sheet.
  await row.getByRole('button', { name: '₹400 left · Pay' }).click();
  const pay = page.getByRole('dialog', { name: 'Pay: Butter' });
  await expect(pay.getByRole('button', { name: /Delete payment of/ })).toHaveCount(0);
  await expect(pay.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
  await pay.getByRole('button', { name: /^Riya paid/ }).click();
  const ed = page.getByRole('dialog', { name: 'Edit payment · Butter' });
  await expect(ed.getByLabel('Amount *')).toHaveValue('300');
  await expect(
    ed.getByRole('group', { name: 'Who paid?' }).getByRole('button', { name: 'Riya' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(ed.getByLabel('Date')).toHaveValue('2026-12-03');
  await expect(ed.getByLabel('Paid with (optional)')).toHaveValue('upi');
  // This payment counts as not paid yet: ₹400 left + ₹300.
  await expect(ed.getByTestId('bill-left')).toContainText('₹700');
  await ed.getByLabel('Amount *').fill('800');
  await ed.getByRole('button', { name: 'Save changes' }).click();
  await expect(ed.getByText('That is more than is left to pay (₹700).')).toBeVisible();
  await ed.getByRole('button', { name: 'Full ₹700' }).click();
  await expectFits(ed);
  await ed.getByRole('button', { name: 'Save changes' }).click();
  await expect(ed).toBeHidden();
  await expect.poll(() => pays().map((x) => x.amount)).toEqual([300, 700]);
  await expect(row.getByText('Paid', { exact: true })).toBeVisible();

  // From the bill's Edit list: Delete is two taps.
  const s = await editBill(page, 'Butter');
  await s.getByRole('button', { name: /^Riya paid/ }).click();
  await expect(ed.getByLabel('Amount *')).toHaveValue('700');
  await expect(ed.getByTestId('bill-left')).toContainText('₹700');
  await ed.getByRole('button', { name: 'Delete', exact: true }).click();
  await ed.getByRole('button', { name: 'Tap again to delete' }).click();
  await expect(ed).toBeHidden();
  // Sent once its Undo is over.
  await expect.poll(() => pays().map((x) => x.amount), { timeout: 10_000 }).toEqual([300]);
  await expect(row.getByRole('button', { name: '₹700 left · Pay' })).toBeVisible();
});

test('Undo of a bill payment delete: held on the phone while Undo shows, never sent', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await signInWithSample(page);
  const b = seedBill('Butter', 1000, [
    { amount: 300, by: 'me', mode: 'cash', on: '2026-12-02' },
    { amount: 300, by: 'Riya', mode: 'upi', on: '2026-12-03' },
  ]);
  await openExpenses(page);
  const row = page.locator('[data-bill="Butter"]');
  const pays = () => sb.rows('bpt_expense_payments').filter((x) => x.expense_id === b.id);
  const del = () =>
    sb.calls.filter((c) => c.path.startsWith('DELETE') && c.path.includes('bpt_expense_payments'))
      .length;
  const toast = page.getByRole('status').filter({ hasText: 'Deleted' });
  const remove = async () => {
    await row.getByRole('button', { name: '₹400 left · Pay' }).click();
    await page
      .getByRole('dialog', { name: 'Pay: Butter' })
      .getByRole('button', { name: /^Riya paid/ })
      .click();
    const ed = page.getByRole('dialog', { name: 'Edit payment · Butter' });
    await ed.getByRole('button', { name: 'Delete', exact: true }).click();
    await ed.getByRole('button', { name: 'Tap again to delete' }).click();
    await expect(ed).toBeHidden();
  };

  // Undo within the hold: the server never hears of it, and the payment is back.
  await remove();
  await expect(row.getByRole('button', { name: '₹700 left · Pay' })).toBeVisible();
  await toast.getByRole('button', { name: 'Undo' }).click();
  await expect(row.getByRole('button', { name: '₹400 left · Pay' })).toBeVisible();
  await page.waitForTimeout(6500); // past the hold
  expect(del()).toBe(0);
  expect(pays()).toHaveLength(2);
  await expect(row.getByRole('button', { name: '₹400 left · Pay' })).toBeVisible();

  // No Undo: nothing is sent while the toast shows, then the delete goes.
  await remove();
  await expect(toast).toBeVisible();
  await page.waitForTimeout(3000);
  expect(del()).toBe(0);
  await expect.poll(del, { timeout: 10_000 }).toBe(1);
  await expect.poll(() => pays().map((x) => x.amount)).toEqual([300]);
});

test('a payment of the bill made while a delete of another is held waits for it, so it is not overpaid', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await signInWithSample(page);
  const b = seedBill('Butter', 1000, [
    { amount: 300, by: 'me', mode: 'cash', on: '2026-12-02' },
    { amount: 300, by: 'Riya', mode: 'upi', on: '2026-12-03' },
  ]);
  await openExpenses(page);
  const row = page.locator('[data-bill="Butter"]');
  const pays = () => sb.rows('bpt_expense_payments').filter((x) => x.expense_id === b.id);
  // Delete the wrong payment, then record the right one: ₹700 is left once the delete lands.
  await row.getByRole('button', { name: '₹400 left · Pay' }).click();
  await page
    .getByRole('dialog', { name: 'Pay: Butter' })
    .getByRole('button', { name: /^Riya paid/ })
    .click();
  const ed = page.getByRole('dialog', { name: 'Edit payment · Butter' });
  await ed.getByRole('button', { name: 'Delete', exact: true }).click();
  await ed.getByRole('button', { name: 'Tap again to delete' }).click();
  await expect(ed).toBeHidden();
  await row.getByRole('button', { name: '₹700 left · Pay' }).click();
  const pay = page.getByRole('dialog', { name: 'Pay: Butter' });
  await pay.getByLabel('Amount *').fill('700');
  await pay.getByRole('button', { name: 'Save payment' }).click();
  await expect(pay).toBeHidden();
  await page.waitForTimeout(2000); // inside the hold: neither has gone
  expect(pays().map((x) => Number(x.amount))).toEqual([300, 300]);
  await expect
    .poll(() => pays().map((x) => Number(x.amount)), { timeout: 10_000 })
    .toEqual([300, 700]);
  const del = sb.calls.findIndex(
    (c) => c.path.startsWith('DELETE') && c.path.includes('bpt_expense_payments'),
  );
  const add = sb.calls.findIndex(
    (c) => c.path.startsWith('POST') && c.path.includes('bpt_expense_payments'),
  );
  expect(del).toBeGreaterThan(-1);
  expect(add).toBeGreaterThan(del);
  await page.waitForTimeout(500);
  await expect(page.getByText("Couldn't sync")).toHaveCount(0);
});

test("a payment the server refuses as overpaid lands in Couldn't sync and the bill shows the server values", async ({
  page,
  context,
}) => {
  await signInWithSample(page);
  const b = seedBill('Flour', 1000, [{ amount: 400, by: 'me' }]);
  await openExpenses(page);
  const row = page.locator('[data-bill="Flour"]');

  await context.setOffline(true);
  const s = await editBill(page, 'Flour');
  await s.getByRole('button', { name: 'Paid in full' }).click();
  await s.getByRole('button', { name: 'Save changes' }).click();
  await expect(s).toBeHidden();
  await expect(row.getByText('Paid', { exact: true })).toBeVisible();
  // Meanwhile Riya pays ₹300 of it from her phone.
  sb.rows('bpt_expense_payments').push({
    ...sb.rows('bpt_expense_payments').find((x) => x.expense_id === b.id)!,
    id: rid(),
    amount: 300,
    paid_by: b.riya,
  });
  sb.touch('bpt_expense_payments', String(sb.rows('bpt_expense_payments').at(-1)!.id));

  await context.setOffline(false);
  // Refused: kept on this phone, marked, until it is discarded.
  await expect(row.getByRole('link', { name: "Couldn't sync" })).toBeVisible();
  const paidNow = () =>
    sb
      .rows('bpt_expense_payments')
      .filter((x) => x.expense_id === b.id)
      .map((x) => x.amount);
  expect(paidNow()).toEqual([400, 300]);
  await page.getByRole('link', { name: "1 change couldn't sync. Review" }).click();
  const stuck = page.locator('main').getByText('Flour', { exact: true }).locator('../..');
  await expect(stuck).toContainText('That is more than is left to pay on this bill.');
  await stuck.getByRole('button', { name: 'Discard' }).click();
  await stuck.getByRole('button', { name: 'Tap again to discard' }).click();
  await expect(page.getByRole('heading', { name: 'Everything is synced.' })).toBeVisible();
  await openExpenses(page);
  await expect(row.getByRole('button', { name: '₹300 left · Pay' })).toBeVisible();
  expect(paidNow()).toEqual([400, 300]);
});

test('a bill edit then an edit of one of its payments, both offline, sync with no clash', async ({
  page,
  context,
}) => {
  await signInWithSample(page);
  const b = seedBill('Butter', 1000, [
    { amount: 300, by: 'me' },
    { amount: 300, by: 'Riya' },
  ]);
  await openExpenses(page);
  await context.setOffline(true);
  const s = await editBill(page, 'Butter');
  await s.getByLabel('What was it for? *').fill('Salted butter');
  await s.getByRole('button', { name: 'Save changes' }).click();
  await expect(s).toBeHidden();
  const row = page.locator('[data-bill="Salted butter"]');
  await row.getByRole('button', { name: '₹400 left · Pay' }).click();
  await page
    .getByRole('dialog', { name: 'Pay: Salted butter' })
    .getByRole('button', { name: /^Riya paid/ })
    .click();
  const ed = page.getByRole('dialog', { name: 'Edit payment · Salted butter' });
  await ed.getByLabel('Amount *').fill('350');
  await ed.getByRole('button', { name: 'Save changes' }).click();
  await expect(ed).toBeHidden();

  await context.setOffline(false);
  await expect(waiting(page)).toHaveCount(0);
  await expect(page.getByRole('link', { name: /couldn't sync/ })).toHaveCount(0);
  const bill = sb.rows('bpt_expenses').find((x) => x.id === b.id)!;
  const amounts = sb
    .rows('bpt_expense_payments')
    .filter((x) => x.expense_id === b.id)
    .map((x) => x.amount);
  expect([bill.title, amounts]).toEqual(['Salted butter', [300, 350]]);
});

test("a bill save waits on a stuck edit of its payment, and doesn't overwrite a partner's change", async ({
  page,
  context,
}) => {
  await signInWithSample(page);
  const b = seedBill('Flour', 1000, [{ amount: 400, by: 'me' }]);
  await openExpenses(page);
  const pay = sb.rows('bpt_expense_payments').find((x) => x.expense_id === b.id)!;
  const bill = sb.rows('bpt_expenses').find((x) => x.id === b.id)!;
  const billAt = bill.updated_at;
  await context.setOffline(true);

  // 1. Edit the payment.
  await page
    .locator('[data-bill="Flour"]')
    .getByRole('button', { name: '₹600 left · Pay' })
    .click();
  await page
    .getByRole('dialog', { name: 'Pay: Flour' })
    .getByRole('button', { name: /paid ·/ })
    .click();
  const ed = page.getByRole('dialog', { name: 'Edit payment · Flour' });
  await ed.getByLabel('Amount *').fill('500');
  await ed.getByRole('button', { name: 'Save changes' }).click();
  await expect(ed).toBeHidden();

  // 2. Then edit its bill: the amount paid moves the same payment.
  const s = await editBill(page, 'Flour');
  await expect(s.getByLabel('Amount paid now *')).toHaveValue('500');
  await s.getByLabel('Amount paid now *').fill('450');
  await s.getByRole('button', { name: 'Save changes' }).click();
  await expect(s).toBeHidden();

  // 3. Riya had changed that payment from her phone.
  sb.touch('bpt_expense_payments', String(pay.id), { mode: 'cash' });

  await context.setOffline(false);
  await page.getByRole('link', { name: /couldn't sync\. Review/ }).click();
  await expect(page.getByText('Someone else changed this after you last saw it.')).toBeVisible();
  await expect(page.getByText("Waits for “Flour”, which couldn't sync.")).toBeVisible();
  expect([pay.amount, pay.mode, bill.updated_at]).toEqual([400, 'cash', billAt]);
  await page.getByRole('button', { name: 'Discard' }).first().click();
  await page.getByRole('button', { name: 'Tap again to discard 2 changes' }).click();
  await expect(page.getByRole('heading', { name: 'Everything is synced.' })).toBeVisible();
  expect([pay.amount, pay.mode, bill.updated_at]).toEqual([400, 'cash', billAt]);
});

test('Expenses at 320 px in Malayalam: a part-paid pill never covers a long payer name', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await signInWithSample(page);
  seedBill('Butter', 15000, [{ amount: 2500, by: 'Riya', mode: 'upi' }]);
  const riya = sb.rows('bpt_partners').find((x) => x.display_name === 'Riya')!;
  riya.display_name = 'രാധാകൃഷ്ണൻ കുഞ്ഞിക്കൃഷ്ണൻ';
  await openExpenses(page);
  await expect(page.locator('[data-bill="Butter"]')).toBeVisible();
  sb.users[0]!.lang = 'ml';
  await page.evaluate(() => localStorage.setItem('dft.lang', 'ml'));
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ml');
  const row = page.locator('[data-bill="Butter"]');
  await expect(row).toContainText('രാധാകൃഷ്ണൻ');
  await row.scrollIntoViewIfNeeded();
  await page.waitForTimeout(800); // the rows' entry animation settles
  // The pill stays in its own column: it never lies over the name or the "paid by" line.
  const hits = await row.evaluate((r) => {
    const pill = r.querySelector('button[class*="pay"]')!.getBoundingClientRect();
    return [...r.querySelectorAll('[class*="rname"], [class*="rsub"]')]
      .map((e) => e.getBoundingClientRect())
      .filter(
        (b) =>
          b.left < pill.right && pill.left < b.right && b.top < pill.bottom && pill.top < b.bottom,
      ).length;
  });
  expect(hits).toBe(0);
  expect(await overlaps(row)).toEqual([]);
  await expectFits(row);
});
