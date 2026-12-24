import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';
import { expectFits } from './fits';

/** Stage 3: the order and GST of an expense, two categories, partner capital and drawings. */
const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
  const u = sb.addUser({ email: 'anu@example.com', password: PW, fullName: 'Anu Thomas' });
  sb.rows('user_settings').push({ user_id: u.id, strategy: 'avalanche', extra_monthly: 0 });
});

async function openSample(page: Page) {
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('anu@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByText('You can be debt-free by')).toBeVisible();
  await page.goto('/business');
  await page.getByRole('button', { name: /Christmas plum cake/ }).click();
}
const tab = (page: Page, name: string) => page.getByRole('link', { name, exact: true }).click();
const dialog = (page: Page) => page.getByRole('dialog');
const bill = (title: string) => sb.rows('bpt_expenses').find((e) => e.title === title)!;

async function newExpense(page: Page, title: string) {
  await tab(page, 'Expenses');
  await page.getByRole('button', { name: 'Add expense' }).first().click();
  await dialog(page).getByLabel('What was it for? *').fill(title);
  await dialog(page).getByLabel('Amount *').fill('118');
}

test('an expense can name its order; GST only when the project switch is on', async ({ page }) => {
  await openSample(page);
  await newExpense(page, 'Boxes');
  await expect(dialog(page).getByLabel('GST in this amount')).toHaveCount(0);
  await page.keyboard.press('Escape');

  await tab(page, 'Settings');
  await page.getByRole('switch', { name: 'GST' }).click();
  await expect(page.getByRole('switch', { name: 'GST' })).toBeChecked();

  await newExpense(page, 'Stickers');
  const s = dialog(page);
  await s.getByRole('button', { name: 'Commission', exact: true }).click();
  await s.getByLabel('For order (optional)').selectOption({ index: 1 });
  await s.getByLabel('GST in this amount').fill('200');
  await s.getByRole('button', { name: 'Save expense' }).click();
  await expect(s.getByText('GST can’t be more than the amount')).toBeVisible();
  await s.getByLabel('GST in this amount').fill('18');
  await expectFits(s);
  await s.getByRole('button', { name: 'Save expense' }).click();
  await expect(s).toBeHidden();
  await expect.poll(() => bill('Stickers')?.gst).toBe(18);
  expect(bill('Stickers').category).toBe('commission');
  expect(bill('Stickers').order_id).toBeTruthy();
});

test('capital and drawings: add, change, delete; offline; Settle up unchanged', async ({
  page,
  context,
}) => {
  await openSample(page);
  await tab(page, 'Settle up');
  const panel = page.locator('[data-capital]');
  const lines = page.getByRole('main').getByText(/pays|You pay|All settled/);
  // Read once it is on screen: an empty "before" would not compare anything.
  await expect(lines.first()).toBeVisible();
  const owed = await lines.allInnerTexts();

  await context.setOffline(true);
  await panel.getByRole('button', { name: 'Add capital or drawing' }).click();
  await dialog(page).getByLabel('Amount *').fill('5000');
  await dialog(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(panel).toContainText('Capital');
  await expect(panel).toContainText('₹5,000');
  await context.setOffline(false);
  await expect.poll(() => sb.rows('bpt_capital').length).toBe(1);

  await panel.getByRole('button', { name: /₹5,000/ }).click();
  await dialog(page).getByRole('button', { name: 'Drawing', exact: true }).click();
  await dialog(page).getByLabel('Amount *').fill('700');
  await dialog(page).getByRole('button', { name: 'Save changes' }).click();
  await expect(panel).toContainText('Drawing');
  await expect.poll(() => sb.rows('bpt_capital')[0]?.kind).toBe('drawing');
  expect(await lines.allInnerTexts()).toEqual(owed);
  await expectFits(page.getByRole('main'));

  await panel.getByRole('button', { name: /₹700/ }).click();
  await dialog(page).getByRole('button', { name: 'Delete', exact: true }).click();
  await dialog(page).getByRole('button', { name: 'Tap again to delete' }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(panel).not.toContainText('₹700');
  await expect.poll(() => sb.rows('bpt_capital').length).toBe(0);
});

test('a GST project: a new invoice starts with tax on, and its total is what is due', async ({
  page,
}) => {
  await openSample(page);
  await tab(page, 'Settings');
  await page.getByRole('switch', { name: 'GST' }).click();
  await tab(page, 'Orders');
  const meera = page.getByRole('article', { name: 'Meera Nair' });
  await meera.getByRole('button', { name: 'Invoice' }).click();
  await page.getByText('Show on invoice', { exact: true }).click();
  const tax = page.getByRole('switch', { name: 'Tax %' });
  await expect(tax).toBeChecked();

  // Saved with 18% tax: the payment sheet and "For order" show the total with it.
  await page.getByRole('spinbutton', { name: 'Tax %' }).fill('18');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('heading', { level: 2, name: /^INV-/ })).toBeVisible();
  await expect.poll(() => sb.rows('bpt_invoices')).toHaveLength(1);
  await page.goto('/business');
  await page.getByRole('button', { name: /Christmas plum cake/ }).click();
  await tab(page, 'Orders');
  const due = (await meera.innerText()).match(/of (₹[\d,.]+)/)![1]!;
  await meera.getByRole('button', { name: 'Record payment' }).click();
  await expect(dialog(page).getByText(`of ${due}`)).toBeVisible();
  await page.keyboard.press('Escape');
  await tab(page, 'Expenses');
  await page.getByRole('button', { name: 'Add expense' }).first().click();
  await expect(
    dialog(page).getByLabel('For order (optional)').locator('option', { hasText: due }),
  ).toHaveCount(1);
});
