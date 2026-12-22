import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

/** Business offline: saves show at once, receipts open from the phone, invoices get numbers on sync. */
const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
  const u = sb.addUser({ email: 'anu@example.com', password: PW, fullName: 'Anu Thomas' });
  sb.rows('user_settings').push({ user_id: u.id, strategy: 'avalanche', extra_monthly: 0 });
});

/** Signed in with the plum cake sample project, open on its overview. */
async function openSample(page: Page) {
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('anu@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByText('You can be debt-free by')).toBeVisible();
  await page.goto('/business');
  await page.getByRole('button', { name: /Christmas plum cake/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Christmas plum cake/ })).toBeVisible();
}

const tab = (page: Page, name: string) => page.getByRole('link', { name, exact: true }).click();
const waiting = (page: Page) => page.locator('main').getByText('Waiting to sync', { exact: true });
const stuck = (page: Page, title: string) =>
  page.locator('main').getByText(title, { exact: true }).locator('../..');

// A 1×1 PNG: small enough to be kept as it is.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

async function addBill(page: Page, title: string, amount: string, receipt = false) {
  await page.getByRole('button', { name: 'Add expense' }).first().click();
  const s = page.getByRole('dialog');
  await s.getByLabel('What was it for? *').fill(title);
  await s.getByLabel('Amount *').fill(amount);
  if (receipt)
    await s
      .getByLabel('Attach receipt')
      .setInputFiles({ name: 'bill.png', mimeType: 'image/png', buffer: PNG });
  await s.getByRole('button', { name: 'Save expense' }).click();
  await expect(s).toBeHidden({ timeout: 2000 });
}

test('bill with a photo receipt offline', async ({ page, context }) => {
  await openSample(page);
  await tab(page, 'Expenses');
  await context.setOffline(true);
  await addBill(page, 'Butter paper', '450', true);
  const row = page.locator('[data-bill="Butter paper"]');
  await expect(row).toContainText('Waiting to sync');
  await expect(row.getByLabel('View receipt')).toBeVisible();

  // The receipt opens from the phone at once, offline.
  await row.getByRole('button', { name: /Butter paper/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Edit expense' });
  const [popup] = await Promise.all([
    page.waitForEvent('popup'),
    sheet.getByRole('button', { name: 'View receipt' }).click(),
  ]);
  expect(popup.url()).toMatch(/^blob:/);
  await popup.close();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  expect(sb.rows('bpt_expenses').some((e) => e.title === 'Butter paper')).toBe(false);

  await context.setOffline(false);
  await expect(waiting(page)).toHaveCount(0);
  const bill = sb.rows('bpt_expenses').find((e) => e.title === 'Butter paper')!;
  expect(bill.receipt_path).toMatch(/^[\w-]+\/[\w-]+\.png$/);
  expect(sb.storage).toContain(`POST /storage/v1/object/bpt-receipts/${bill.receipt_path}`);
  await expect(page.getByText(/couldn't sync/)).toHaveCount(0);

  // Uploaded from this phone, so it stays here once sent: it opens offline without a first view.
  await context.setOffline(true);
  await row.getByRole('button', { name: /Butter paper/ }).click();
  await expect(sheet.getByRole('button', { name: 'View receipt' })).toBeEnabled();
  const [kept] = await Promise.all([
    page.waitForEvent('popup'),
    sheet.getByRole('button', { name: 'View receipt' }).click(),
  ]);
  expect(kept.url()).toMatch(/^blob:/);
  await kept.close();
});

test("project closed by the owner meanwhile → Couldn't sync, Discard only", async ({
  page,
  context,
}) => {
  await openSample(page);
  await tab(page, 'Expenses');
  await context.setOffline(true);
  await addBill(page, 'Ribbon', '120');
  await expect(page.locator('[data-bill="Ribbon"]')).toContainText('Waiting to sync');
  sb.touch('bpt_projects', String(sb.rows('bpt_projects')[0]!.id), { status: 'closed' });

  await context.setOffline(false);
  await page.getByRole('link', { name: "1 change couldn't sync. Review" }).click();
  const row = stuck(page, 'Ribbon');
  await expect(row).toContainText("This was closed, so it can't change.");
  await expect(row.getByRole('button', { name: 'Keep mine' })).toHaveCount(0);
  await expect(row.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  await row.getByRole('button', { name: 'Discard' }).click();
  await row.getByRole('button', { name: 'Tap again to discard' }).click();
  await expect(page.getByRole('heading', { name: 'Everything is synced.' })).toBeVisible();
  expect(sb.rows('bpt_expenses').some((e) => e.title === 'Ribbon')).toBe(false);
});

test('invoice saved offline shows "Number given when synced" with Share disabled', async ({
  page,
  context,
}) => {
  await openSample(page);
  await tab(page, 'Orders');
  const card = page.getByRole('article', { name: 'Meera Nair' });
  await context.setOffline(true);
  await card.getByRole('button', { name: 'Invoice' }).click();
  await expect(page.getByLabel('Bill to name')).toHaveValue('Meera Nair');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const head = page.getByRole('heading', { level: 2 });
  await expect(head).toHaveText('Number given when synced');
  await expect(page.getByRole('button', { name: 'Share', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Make a new version' })).toHaveCount(0);
  expect(sb.rows('bpt_invoices')).toHaveLength(0);

  await context.setOffline(false);
  await expect(head).toHaveText(/^INV-\d{4}-001$/);
  await expect(page.getByRole('button', { name: 'Share', exact: true })).toBeEnabled();
  expect(sb.rows('bpt_invoices')).toHaveLength(1);
  await page.getByRole('link', { name: /Back to orders/ }).click();
  await expect(card.getByRole('link', { name: /INV-\d{4}-001/ })).toBeVisible();
});

test('copy project offline then add an expense to the copy', async ({ page, context }) => {
  await openSample(page);
  await tab(page, 'Settings');
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Copy project' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: /Christmas plum cake \d{4} \(copy\)/ }),
  ).toBeVisible();
  await tab(page, 'Expenses');
  await addBill(page, 'Cake tins', '800');
  await expect(page.locator('[data-bill="Cake tins"]')).toContainText('Waiting to sync');
  expect(sb.rows('bpt_projects')).toHaveLength(1);

  await context.setOffline(false);
  await expect(waiting(page)).toHaveCount(0);
  const copy = sb.rows('bpt_projects').find((p) => String(p.name).endsWith('(copy)'))!;
  expect(copy).toBeTruthy();
  const bill = sb.rows('bpt_expenses').find((e) => e.title === 'Cake tins')!;
  expect(bill.project_id).toBe(copy.id);
  const pay = sb.rows('bpt_expense_payments').find((x) => x.expense_id === bill.id)!;
  const mine = sb.rows('bpt_partners').find((m) => m.id === pay.paid_by)!;
  expect(mine).toMatchObject({ project_id: copy.id, role: 'owner' });
  await expect(page.getByText(/couldn't sync/)).toHaveCount(0);
  // The copy's other partner shows once it has synced (in its Partners list: a bare "Riya" only
  // matched the Expenses page while it was still on screen).
  await tab(page, 'Settings');
  await expect(page.getByRole('heading', { level: 2, name: 'Partners' })).toBeVisible();
  await expect(page.getByText('Riya · 50%', { exact: true })).toBeVisible();
});

test("business details changed by a partner meanwhile → Couldn't sync; the invoice still lands", async ({
  page,
  context,
}) => {
  await openSample(page);
  const pid = String(sb.rows('bpt_projects')[0]!.id);
  const old = new Date(Date.now() - 60_000).toISOString();
  const details = {
    project_id: pid,
    data: { name: 'Anu Bakes' },
    created_at: old,
    updated_at: old,
  };
  sb.rows('bpt_business').push(details);
  // Opened again in-app, so the project is fetched with its details.
  await page
    .getByRole('link', { name: /All projects/ })
    .first()
    .click();
  await page.getByRole('button', { name: /Christmas plum cake/ }).click();
  await tab(page, 'Orders');
  const card = page.getByRole('article', { name: 'Meera Nair' });
  await card.getByRole('button', { name: 'Invoice' }).click();
  await expect(page.getByLabel('Business name')).toHaveValue('Anu Bakes');
  await context.setOffline(true);
  await page.getByLabel('Business name').fill('Anu Cakes');
  // Riya saves other details meanwhile.
  Object.assign(details, { data: { name: 'Riya Bakes' }, updated_at: new Date().toISOString() });
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('heading', { level: 2 })).toHaveText('Number given when synced');

  await context.setOffline(false);
  await page.getByRole('link', { name: "1 change couldn't sync. Review" }).click();
  await expect(stuck(page, 'Anu Cakes')).toContainText(
    'Someone else changed this after you last saw it.',
  );
  expect(details.data).toEqual({ name: 'Riya Bakes' });
  await expect.poll(() => sb.rows('bpt_invoices').length).toBe(1);
});

test('a receipt taken off a bill is kept while the bill edit is stuck; Discard drops both', async ({
  page,
  context,
}) => {
  await openSample(page);
  await tab(page, 'Expenses');
  await addBill(page, 'Oven repair', '700', true);
  await expect(waiting(page)).toHaveCount(0);
  const bill = sb.rows('bpt_expenses').find((e) => e.title === 'Oven repair')!;
  const path = String(bill.receipt_path);

  await context.setOffline(true);
  await page
    .locator('[data-bill="Oven repair"]')
    .getByRole('button', { name: /Oven repair/ })
    .click();
  const sheet = page.getByRole('dialog', { name: 'Edit expense' });
  await sheet.getByRole('button', { name: 'Remove receipt' }).click();
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet).toBeHidden();
  sb.touch('bpt_expenses', String(bill.id), { title: 'Oven repair' });

  await context.setOffline(false);
  await page.getByRole('link', { name: /couldn't sync\. Review/ }).click();
  await expect(page.getByText('Someone else changed this after you last saw it.')).toBeVisible();
  await expect(page.getByText("Waits for “Oven repair”, which couldn't sync.")).toBeVisible();
  expect(sb.storage.filter((x) => x.startsWith('DELETE'))).toEqual([]);
  await page.getByRole('button', { name: 'Discard' }).first().click();
  await page.getByRole('button', { name: 'Tap again to discard 2 changes' }).click();
  await expect(page.getByRole('heading', { name: 'Everything is synced.' })).toBeVisible();
  expect(sb.storage.filter((x) => x.startsWith('DELETE'))).toEqual([]);
  expect(bill.receipt_path).toBe(path);
});

test('a bill edit that moves its payment clashes when a partner changed the payment meanwhile', async ({
  page,
  context,
}) => {
  await openSample(page);
  await tab(page, 'Expenses');
  const bill = sb.rows('bpt_expenses').find((e) => e.title === 'Courier')!;
  const pay = sb.rows('bpt_expense_payments').find((x) => x.expense_id === bill.id)!;
  await context.setOffline(true);
  await page
    .locator('[data-bill="Courier"]')
    .getByRole('button', { name: /Courier/ })
    .click();
  const sheet = page.getByRole('dialog', { name: 'Edit expense' });
  await sheet.getByLabel('Amount *').fill('1500');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet).toBeHidden();
  // Riya changes how the payment was made, from her phone.
  sb.touch('bpt_expense_payments', String(pay.id), { mode: 'cash' });

  await context.setOffline(false);
  await page.getByRole('link', { name: "1 change couldn't sync. Review" }).click();
  await expect(page.getByText('Someone else changed this after you last saw it.')).toBeVisible();
  expect([bill.amount, pay.amount, pay.mode]).toEqual([1900, 1900, 'cash']);
  await page.getByRole('button', { name: 'Discard' }).click();
  await page.getByRole('button', { name: 'Tap again to discard' }).click();
  await expect(page.getByRole('heading', { name: 'Everything is synced.' })).toBeVisible();
  expect([bill.amount, pay.amount, pay.mode]).toEqual([1900, 1900, 'cash']);
});

test('a payment a partner deleted is not brought back by a bill edit, unless Keep mine', async ({
  page,
  context,
}) => {
  await openSample(page);
  await tab(page, 'Expenses');
  const bill = sb.rows('bpt_expenses').find((e) => e.title === 'Courier')!;
  const pays = () => sb.rows('bpt_expense_payments').filter((x) => x.expense_id === bill.id);
  const payId = pays()[0]!.id;
  await context.setOffline(true);
  await page
    .locator('[data-bill="Courier"]')
    .getByRole('button', { name: /Courier/ })
    .click();
  const sheet = page.getByRole('dialog', { name: 'Edit expense' });
  await sheet.getByLabel('Amount *').fill('1500');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet).toBeHidden();
  // Riya deletes the payment meanwhile.
  sb.tables.bpt_expense_payments = sb.rows('bpt_expense_payments').filter((x) => x.id !== payId);

  await context.setOffline(false);
  await page.getByRole('link', { name: "1 change couldn't sync. Review" }).click();
  await expect(page.getByText('Someone else changed this after you last saw it.')).toBeVisible();
  expect(bill.amount).toBe(1900);
  expect(pays()).toHaveLength(0);
  // Keep mine: my bill and its payment, as I saved them.
  await page.getByRole('button', { name: 'Keep mine' }).click();
  await expect(page.getByRole('heading', { name: 'Everything is synced.' })).toBeVisible();
  await expect.poll(() => [bill.amount, pays().map((x) => x.amount)]).toEqual([1500, [1500]]);
});

test('a bill edit that moves its payment is one change: a clash keeps both as they were', async ({
  page,
  context,
}) => {
  await openSample(page);
  await tab(page, 'Expenses');
  const bill = sb.rows('bpt_expenses').find((e) => e.title === 'Courier')!;
  const pay = sb.rows('bpt_expense_payments').find((x) => x.expense_id === bill.id)!;
  await context.setOffline(true);
  await page
    .locator('[data-bill="Courier"]')
    .getByRole('button', { name: /Courier/ })
    .click();
  const sheet = page.getByRole('dialog', { name: 'Edit expense' });
  await sheet.getByLabel('Amount *').fill('1500');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet).toBeHidden();
  // Someone else changes the bill meanwhile: the one change clashes, nothing lands half done.
  sb.touch('bpt_expenses', String(bill.id));

  await context.setOffline(false);
  await page.getByRole('link', { name: "1 change couldn't sync. Review" }).click();
  await expect(page.getByText('Someone else changed this after you last saw it.')).toBeVisible();
  await expect(page.getByText(/Waits for/)).toHaveCount(0);
  expect([bill.amount, pay.amount]).toEqual([1900, 1900]);
  await page.getByRole('button', { name: 'Discard' }).click();
  await page.getByRole('button', { name: 'Tap again to discard' }).click();
  await expect(page.getByRole('heading', { name: 'Everything is synced.' })).toBeVisible();
  expect([bill.amount, pay.amount]).toEqual([1900, 1900]);
});
