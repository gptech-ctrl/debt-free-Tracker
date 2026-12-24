import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';
import { expectFits } from './fits';

/** One project's statements: P&L, order P&L, cash flow, money owed, categories (stage 2). */
const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;
let uid: string;

const P = '70000000-0000-4000-8000-000000000001';
const at = '2026-12-01T00:00:00Z';
const stamps = { created_at: at, updated_at: at };
const id = (n: number) => `70000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 20, 10, 0));
  sb = new FakeSupabase();
  await sb.install(page);
  uid = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' }).id;
  sb.rows('user_settings').push({ user_id: uid, strategy: 'avalanche', extra_monthly: 0 });
  sb.rows('bpt_projects').push({
    id: P,
    name: 'Plum cakes',
    status: 'active',
    start_date: '2026-04-01',
    split_mode: 'equal',
    rest_mode: 'equal',
    currency: 'INR',
    created_by: uid,
    is_sample: false,
    ...stamps,
  });
  [uid, null].forEach((user, i) =>
    sb.rows('bpt_partners').push({
      id: id(2 + i),
      project_id: P,
      user_id: user,
      display_name: i ? 'Riya' : 'Asha',
      role: i ? 'partner' : 'owner',
      share_pct: 0,
      fixed_fee: 0,
      ...stamps,
    }),
  );
  sb.rows('bpt_expenses').push({
    id: id(10),
    project_id: P,
    title: 'Flour',
    supplier: 'Mill',
    amount: 1000,
    spent_on: '2026-12-02',
    due_date: '2026-12-30',
    category: 'materials',
    is_personal: false,
    ...stamps,
  });
  sb.rows('bpt_expense_payments').push({
    id: id(11),
    expense_id: id(10),
    project_id: P,
    amount: 400,
    paid_by: id(2),
    mode: 'cash',
    paid_on: '2026-12-02',
    ...stamps,
  });
  // 22 orders of ₹100, one item costing ₹10 each; ₹500 received on the first.
  for (let n = 0; n < 22; n++) {
    sb.rows('bpt_orders').push({
      id: id(100 + n),
      project_id: P,
      customer_name: `Client ${n + 1}`,
      order_date: '2026-12-05',
      delivery_date: '2026-12-10',
      status: 'delivered',
      discount: 0,
      delivery_charge: 0,
      ...stamps,
    });
    sb.rows('bpt_order_lines').push({
      id: id(200 + n),
      order_id: id(100 + n),
      name: 'Cake',
      qty: 1,
      unit_price: 100,
      unit_cost: 10,
      sort: 0,
      ...stamps,
    });
  }
  sb.rows('bpt_payments').push({
    id: id(12),
    project_id: P,
    order_id: id(100),
    amount: 500,
    paid_on: '2026-12-06',
    received_by: id(2),
    mode: 'upi',
    ...stamps,
  });
});

async function open(page: Page, url = '/business/reports') {
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
  await page.goto(url);
}
const report = (page: Page, value: string) =>
  page.getByRole('combobox', { name: 'Report', exact: true }).selectOption(value);
const kpi = (page: Page, name: string) => page.getByTestId(`kpi-${name}`);
const table = (page: Page, name: string) => page.getByRole('table', { name });

test('Project P&L: accrual and cash, with the partner split', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('combobox', { name: 'Report', exact: true })).toHaveValue('summary');
  await report(page, 'pnl');
  await expect(page.getByRole('combobox', { name: 'Project', exact: true })).toHaveValue(P);
  await expect(kpi(page, 'Net profit')).toContainText('₹1,200');
  await expect(table(page, 'Partner split')).toContainText('Riya₹600');
  await page.getByRole('button', { name: 'Cash', exact: true }).click();
  await expect(kpi(page, 'Net profit')).toContainText('₹100');
  await expectFits(page.getByRole('main'));
});

test('Order P&L: 20 at a time, and an order opens to its items and money', async ({ page }) => {
  await open(page);
  await report(page, 'orders');
  const rows = table(page, 'Orders').locator('tbody tr');
  await expect(rows).toHaveCount(20);
  await page.getByRole('button', { name: 'Show more' }).click();
  await expect(rows).toHaveCount(22);
  await page.getByRole('button', { name: /Client 1$/ }).click();
  await expect(table(page, 'Orders')).toContainText('Cake × 1');
  await expect(table(page, 'Orders')).toContainText('Received 6 Dec 2026');
  await expectFits(page.getByRole('main'));
});

test('a project has its own Reports tab; money owed has no Cash or Accrual', async ({ page }) => {
  await open(page, `/business/${P}`);
  await page.getByRole('link', { name: 'Reports', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Report', exact: true })).toHaveValue('pnl');
  await expect(page.getByRole('combobox', { name: 'Project', exact: true })).toHaveCount(0);
  await report(page, 'cash');
  await expect(kpi(page, 'Money in')).toContainText('₹500');
  await expect(kpi(page, 'Money out')).toContainText('₹400');
  await report(page, 'ar');
  await expect(page.getByRole('button', { name: 'Accrual' })).toHaveCount(0);
  await expect(table(page, 'By age')).toContainText('1–30 days₹2,100');
  await report(page, 'ap');
  await expect(table(page, 'Still to pay')).toContainText('Mill');
  await expect(kpi(page, 'You owe')).toContainText('₹600');
  await report(page, 'category');
  await expect(table(page, 'By category')).toContainText('Materials₹1,000');
});

test('downloads: a PDF, an Excel workbook and a CSV ledger', async ({ page }) => {
  await open(page);
  await report(page, 'pnl');
  const get = async (button: string | RegExp) => {
    const [d] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: button }).click(),
    ]);
    const path = `test-results/${d.suggestedFilename()}`;
    await d.saveAs(path);
    return { name: d.suggestedFilename(), body: readFileSync(path) };
  };
  await page.waitForTimeout(800);
  const pdf = await get(/PDF/);
  expect(pdf.name).toBe('plum-cakes-pnl-2026-04-01-to-2027-03-31.pdf');
  expect(pdf.body.subarray(0, 5).toString()).toBe('%PDF-');
  const excel = await get('Excel (.xlsx)');
  expect(excel.name).toMatch(/books.*\.xlsx$/);
  expect(excel.body.toString()).toContain('Raw Transaction Ledger');
  const csv = await get(/CSV/);
  expect(csv.body.toString()).toContain('Date,Voucher/Invoice #,Category,Party Name,Mode');
  expect(csv.body.toString()).toContain('Debit,1000,,Flour');
  // Cash flow is always cash, so its files are too: payments made, not bills raised.
  await report(page, 'cash');
  const cash = await get(/CSV/);
  expect(cash.body.toString()).toContain('Cash,Debit,400,,Flour');
  expect(cash.body.toString()).not.toContain('Debit,1000');
});

test('GST project: tax from invoices, Taxes on orders, partner ledger', async ({ page }) => {
  sb.rows('bpt_projects')[0]!.gst_on = true;
  Object.assign(sb.rows('bpt_expenses')[0]!, { amount: 1180, gst: 180, order_id: id(100) });
  sb.rows('bpt_invoices').push({
    id: id(13),
    project_id: P,
    order_id: id(100),
    kind: 'invoice',
    number: 'INV-1',
    replaced_by: null,
    data: {
      date: '2026-12-06',
      items: [{ name: 'Cake', qty: 1, price: 100 }],
      discount: 0,
      delivery: 0,
      taxPct: 18,
      show: { tax: true, discount: true, delivery: true, advance: false, notes: false },
    },
    ...stamps,
  });
  sb.rows('bpt_capital').push({
    id: id(14),
    project_id: P,
    partner_id: id(2),
    kind: 'capital',
    amount: 5000,
    entry_date: '2026-12-01',
    ...stamps,
  });
  await open(page);
  await report(page, 'gst');
  await expect(kpi(page, 'Output tax')).toContainText('₹18');
  await expect(kpi(page, 'Input tax')).toContainText('₹180');
  await expect(kpi(page, 'Net payable')).toContainText('162');
  await report(page, 'orders');
  await expect(table(page, 'Orders').locator('thead')).toContainText('Taxes');
  await expectFits(page.getByRole('main'));
  await report(page, 'partners');
  await expect(table(page, 'Partner ledger')).toContainText('Asha₹5,000');
});

test('GST project: the customer can be recorded as paying the invoice with its tax', async ({
  page,
}) => {
  sb.rows('bpt_projects')[0]!.gst_on = true;
  sb.rows('bpt_invoices').push({
    id: id(13),
    project_id: P,
    order_id: id(101),
    kind: 'invoice',
    number: 'INV-2',
    replaced_by: null,
    data: {
      date: '2026-12-06',
      items: [{ name: 'Cake', qty: 1, price: 100 }],
      taxPct: 18,
      show: { tax: true },
    },
    ...stamps,
  });
  await open(page, `/business/${P}/orders`);
  await page.getByText('Client 2', { exact: true }).click();
  await page
    .getByRole('button', { name: /Record payment|Add payment/ })
    .first()
    .click();
  const s = page.getByRole('dialog').last();
  await expect(s.getByLabel(/Amount/)).toHaveValue('118');
  await s.getByRole('button', { name: /Save/ }).click();
  await expect.poll(() => sb.rows('bpt_payments').some((x) => x.amount === 118)).toBe(true);
});
