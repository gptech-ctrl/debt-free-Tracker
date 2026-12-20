import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';
import { expectFits } from './fits';

/** Business reports across projects: a period, a partner filter, CSV and a PDF statement (v2 §6). */
const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;
let uid: string;
let seq = 0;
const id = () => `70000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`;

interface Seed {
  name: string;
  closed?: boolean;
  split?: 'equal' | 'percent';
  partners: { name: string; me?: boolean; phone?: string; pct?: number }[];
  /** [amount, date, paid] */
  bills: [number, string, number][];
  /** [total, date] — one order line each */
  orders: [number, string][];
  /** [amount, date] against the first order */
  pays: [number, string][];
}

function seed(s: Seed) {
  const pid = id();
  const now = new Date().toISOString();
  sb.rows('bpt_projects').push({
    id: pid,
    name: s.name,
    description: null,
    start_date: '2026-04-01',
    end_date: null,
    status: s.closed ? 'closed' : 'active',
    split_mode: s.split ?? 'equal',
    rest_mode: 'equal',
    currency: 'INR',
    next_invoice: 1,
    next_receipt: 1,
    created_by: uid,
    is_sample: false,
    created_at: now,
    updated_at: now,
  });
  const ids = s.partners.map((p, i) => {
    const pt = id();
    sb.rows('bpt_partners').push({
      id: pt,
      project_id: pid,
      user_id: p.me ? uid : null,
      display_name: p.me ? 'Asha' : p.name,
      invite_email: null,
      invite_phone: p.phone ?? null,
      role: p.me ? 'owner' : 'partner',
      share_pct: p.pct ?? 0,
      fixed_fee: 0,
      joined_at: p.me ? now : null,
      last_seen_at: null,
      created_at: new Date(Date.now() + i).toISOString(),
      updated_at: now,
    });
    return pt;
  });
  for (const [amount, date, paid] of s.bills) {
    const e = id();
    sb.rows('bpt_expenses').push({
      id: e,
      project_id: pid,
      title: `Bill ${amount}`,
      amount,
      spent_on: date,
      category: 'materials',
      paid_by: null,
      mode: null,
      is_personal: false,
      receipt_path: null,
      supplier: null,
      due_date: null,
      created_by: uid,
      created_at: now,
      updated_at: now,
    });
    if (paid)
      sb.rows('bpt_expense_payments').push({
        id: id(),
        expense_id: e,
        project_id: pid,
        amount: paid,
        paid_by: ids[0],
        mode: null,
        paid_on: date,
        created_by: uid,
        created_at: now,
        updated_at: now,
      });
  }
  const orders = s.orders.map(([total, date]) => {
    const o = id();
    sb.rows('bpt_orders').push({
      id: o,
      project_id: pid,
      customer_name: 'Customer',
      customer_phone: null,
      customer_email: null,
      customer_address: null,
      order_date: date,
      delivery_date: null,
      status: 'delivered',
      discount: 0,
      delivery_charge: 0,
      notes: null,
      created_by: uid,
      created_at: now,
      updated_at: now,
    });
    sb.rows('bpt_order_lines').push({
      id: id(),
      order_id: o,
      product_id: null,
      name: 'Item',
      qty: 1,
      unit_price: total,
      unit_cost: null,
      sort: 0,
      created_at: now,
      updated_at: now,
    });
    return o;
  });
  for (const [amount, date] of s.pays)
    sb.rows('bpt_payments').push({
      id: id(),
      project_id: pid,
      order_id: orders[0],
      amount,
      paid_on: date,
      received_by: ids[0],
      mode: null,
      created_by: uid,
      created_at: now,
      updated_at: now,
    });
}

async function signIn(page: Page) {
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 20, 10, 0));
  sb = new FakeSupabase();
  await sb.install(page);
  uid = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' }).id;
  sb.rows('user_settings').push({ user_id: uid, strategy: 'avalanche', extra_monthly: 0 });
  seed({
    name: 'Christmas plum cake 2026',
    partners: [
      { name: 'Asha', me: true },
      { name: 'Riya', phone: '9847012345' },
    ],
    bills: [
      [20000, '2026-12-03', 20000],
      [3500, '2026-12-05', 0],
    ],
    orders: [[30000, '2026-11-28']],
    pays: [
      [5000, '2026-11-28'],
      [20000, '2026-12-06'],
    ],
  });
  seed({
    name: 'Onam pickles',
    closed: true,
    split: 'percent',
    partners: [
      { name: 'Asha', me: true, pct: 40 },
      { name: 'Riya', phone: '+91 98470 12345', pct: 30 },
      { name: 'Sam', pct: 30 },
    ],
    bills: [[12000, '2026-08-10', 12000]],
    orders: [[18200, '2026-08-12']],
    pays: [[18200, '2026-09-05']],
  });
  seed({
    name: "Sam's stall",
    partners: [{ name: 'Asha', me: true }, { name: 'Sam' }],
    bills: [[500, '2026-10-01', 500]],
    orders: [[1000, '2026-10-02']],
    pays: [[1000, '2026-10-02']],
  });
});

test('financial year by default; Riya: 2 projects, her share, CSV and PDF', async ({ page }) => {
  await signIn(page);
  await page.goto('/business');
  await page.getByRole('link', { name: 'Reports' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Business reports' })).toBeVisible();
  await expect(page.getByLabel('Period')).toHaveValue('fy');
  const rows = page.getByRole('list', { name: 'Projects in this report' }).getByRole('listitem');
  await expect(rows).toHaveCount(3);
  await expect(page.getByText('1 Apr 2026 – 31 Mar 2027 · All partners')).toBeVisible();

  const people = page.getByRole('group', { name: 'Partners' });
  await people.getByRole('button', { name: 'Riya' }).click();
  await expect(people.getByRole('button', { name: 'Riya' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(rows).toHaveCount(2);
  await expect(page.getByText('Only projects Riya is in (1 other project hidden)')).toBeVisible();
  const kpis = page.getByTestId('report-kpis');
  await expect(kpis.getByText('₹43,200')).toBeVisible();
  await expect(kpis.getByText('₹7,700')).toBeVisible();
  await expect(page.getByTestId('report-share')).toContainText("Riya's share of profit");
  await expect(page.getByTestId('report-share')).toContainText('₹2,610');
  const cake = rows.filter({ hasText: 'Christmas plum cake 2026' });
  await expect(cake).toContainText('Active');
  await expect(cake).toContainText('To pay ₹3,500');
  await expect(rows.filter({ hasText: 'Onam pickles' })).toContainText('Settled');
  await expectFits(page.getByRole('main'));

  const csvDl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download CSV' }).click();
  const csv = await csvDl;
  expect(csv.suggestedFilename()).toBe('business-report-FY2026-27-riya.csv');
  const text = readFileSync(await csv.path(), 'utf8');
  const lines = text.trim().split('\r\n');
  expect(lines[0]).toContain('Project,From,To,Status,Partners,Billed,Received');
  expect(lines).toHaveLength(4);
  expect(lines[3]).toBe('Total,,,,,48200,43200,35500,7700,3500,2610');

  const pdfDl = page.waitForEvent('download');
  await page.getByRole('button', { name: /PDF/ }).click();
  const pdf = await pdfDl;
  expect(pdf.suggestedFilename()).toBe('business-report-FY2026-27-riya.pdf');
  const bytes = readFileSync(await pdf.path(), 'latin1');
  expect(bytes.startsWith('%PDF-')).toBe(true);
  expect(bytes.match(/\/Type \/Page\b/g)).toHaveLength(1);
});

test('Sam in last month: nothing, then "Show all partners"; custom dates', async ({ page }) => {
  await signIn(page);
  await page.goto('/business/reports');
  await page.getByLabel('Period').selectOption('last_month');
  await page.getByRole('group', { name: 'Partners' }).getByRole('button', { name: 'Sam' }).click();
  await expect(page.getByText('No projects for Sam in Nov 2026')).toBeVisible();
  await expect(page.getByRole('button', { name: /PDF/ })).toBeHidden();
  await page.getByRole('button', { name: 'Show all partners' }).click();
  const rows = page.getByRole('list', { name: 'Projects in this report' }).getByRole('listitem');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Christmas plum cake 2026');
  await expect(
    page.getByRole('group', { name: 'Partners' }).getByRole('button', { name: 'All partners' }),
  ).toHaveAttribute('aria-pressed', 'true');

  await page.getByLabel('Period').selectOption('custom');
  await page.getByLabel('From').fill('2026-10-01');
  await page.getByLabel('To', { exact: true }).fill('2026-10-31');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Sam's stall");
  await expectFits(page.getByRole('main'));
});
