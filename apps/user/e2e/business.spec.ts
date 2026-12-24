import { openMore } from './redesign-helpers';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;

async function signIn(page: Page) {
  const u = sb.addUser({ email: 'anu@example.com', password: PW, fullName: 'Anu Thomas' });
  sb.rows('user_settings').push({ user_id: u.id, strategy: 'avalanche', extra_monthly: 0 });
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('anu@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'No debts yet' })).toBeVisible();
  return u;
}

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
});

async function openMenu(page: Page) {
  await openMore(page);
  return page.getByRole('region', { name: 'More' });
}

test('Business has its own tab, and a row on More', async ({ page }) => {
  await signIn(page);
  await page
    .getByRole('navigation', { name: 'Menu' })
    .getByRole('link', { name: 'Business' })
    .click();
  await expect(page).toHaveURL(/#?\/business$/);
  await expect(page.getByRole('heading', { name: 'No business projects yet' })).toBeVisible();
  const menu = await openMenu(page);
  await menu.getByRole('button', { name: /^Business tracker/ }).click();
  await expect(page).toHaveURL(/#?\/business$/);
});

async function fillExpense(page: Page, title: string, amount: string, cat: string, by: string) {
  await page.getByRole('button', { name: 'Add expense' }).first().click();
  const s = page.getByRole('dialog');
  await s.getByLabel('What was it for? *').fill(title);
  await s.getByLabel('Amount *').fill(amount);
  await s.getByRole('button', { name: cat, exact: true }).click();
  await s.getByLabel('Paid by').selectOption({ label: by });
  await s.getByRole('button', { name: 'Save expense' }).click();
  await expect(s).toBeHidden();
}

async function line(s: Locator, i: number, product: string, qty: string) {
  await s.getByLabel(`Item ${i}`).selectOption({ label: product });
  await s.getByLabel(`Qty ${i}`).fill(qty);
}

test('plum cake: project, expenses, products, orders, payments, settle up', async ({ page }) => {
  await signIn(page);
  await page.goto('/business');
  await page.getByRole('button', { name: 'New business project' }).first().click();
  const ps = page.getByRole('dialog');
  await ps.getByRole('button', { name: 'Create project' }).click();
  await expect(ps.getByLabel('Project name *')).toHaveAccessibleDescription(
    'Give the project a name.',
  );
  await ps.getByLabel('Project name *').fill('Christmas plum cake 2026');
  await ps.getByRole('button', { name: 'By %' }).click();
  await ps.getByRole('button', { name: '+ Add partner' }).click();
  await ps.getByLabel('Partner name 2').fill('Riya');
  await ps.getByLabel('Email to invite, or a mobile to note (optional) 2').fill('riya@example.com');
  await ps.getByLabel('Share % 1').fill('50');
  await ps.getByLabel('Share % 2').fill('40');
  await expect(ps.getByText('Shares add up to 90%. They need to make 100%.')).toBeVisible();
  await ps.getByRole('button', { name: 'Create project' }).click();
  // The failed save moves focus to the first share; wait for it before typing elsewhere.
  await expect(ps.getByLabel('Share % 1')).toBeFocused();
  await ps.getByLabel('Share % 2').fill('50');
  await expect(ps.getByText('Shares add up to 100% ✓')).toBeVisible();
  await ps.getByRole('button', { name: 'Create project' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Christmas plum cake 2026' }),
  ).toBeVisible();
  await expect
    .poll(() => sb.rows('bpt_partners').find((m) => m.display_name === 'Riya'))
    .toMatchObject({ invite_email: 'riya@example.com', user_id: null, share_pct: 50 });

  await page.getByRole('link', { name: 'Expenses' }).click();
  await fillExpense(page, 'Cake procurement', '18000', 'Materials', 'Anu Thomas (you)');
  await fillExpense(page, 'Cake boxes', '2400', 'Packing', 'Riya');
  await fillExpense(page, 'Greeting cards', '1200', 'Printing', 'Riya');
  await fillExpense(page, 'Courier', '1900', 'Delivery', 'Anu Thomas (you)');
  await expect(page.getByText('Cake boxes')).toBeVisible();

  // Products have their own tab: name, specification, rate and cost.
  await page.getByRole('link', { name: 'Products', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'No products yet' })).toBeVisible();
  for (const [name, spec, price, cost] of [
    ['Plum cake 1 kg', 'Rich fruit, rum-soaked, 1 kg tin', '900', '520'],
    ['Plum cake 250 g', '', '350', '140'],
  ]) {
    await page.getByRole('button', { name: 'Add product' }).first().click();
    const s = page.getByRole('dialog');
    await s.getByLabel('Product name *').fill(name!);
    await s.getByLabel('Specification (optional)').fill(spec!);
    await s.getByLabel('Rate *').fill(price!);
    await s.getByLabel('Cost to make (optional)').fill(cost!);
    await s.getByRole('button', { name: 'Save' }).click();
    await expect(s).toBeHidden();
  }
  const kg = page.getByRole('button', { name: /^Plum cake 1 kg/ });
  await expect(kg).toContainText('Rich fruit, rum-soaked, 1 kg tin');
  await expect(kg).toContainText('Rate ₹900');
  // Product saves go through the queue: wait for them to land.
  await expect
    .poll(() => sb.rows('bpt_products').map((p) => p.spec ?? null))
    .toEqual(['Rich fruit, rum-soaked, 1 kg tin', null]);
  await page.getByRole('link', { name: 'Orders', exact: true }).click();
  const orders: [string, [string, string][], [string, string][]][] = [
    [
      "St. Mary's Parish",
      [
        ['Plum cake 1 kg', '20'],
        ['Plum cake 250 g', '10'],
      ],
      [
        ['18000', 'Riya'],
        ['3500', 'Anu Thomas (you)'],
      ],
    ],
    [
      'Meera Nair',
      [
        ['Plum cake 1 kg', '5'],
        ['Plum cake 250 g', '10'],
      ],
      [['3500', 'Anu Thomas (you)']],
    ],
    [
      'Walk-in sales',
      [
        ['Plum cake 1 kg', '3'],
        ['Plum cake 250 g', '8'],
      ],
      [['5500', 'Anu Thomas (you)']],
    ],
  ];
  for (const [cust, lines, pays] of orders) {
    await page.getByRole('button', { name: 'New order' }).first().click();
    const s = page.getByRole('dialog');
    await s.getByLabel('Customer name *').fill(cust);
    await line(s, 1, lines[0]![0], lines[0]![1]);
    await s.getByRole('button', { name: '+ Add item' }).click();
    await line(s, 2, lines[1]![0], lines[1]![1]);
    await s.getByRole('button', { name: 'Save order' }).click();
    await expect(s).toBeHidden();
    const card = page.getByRole('article', { name: cust });
    for (const [amt, by] of pays) {
      await card.getByRole('button', { name: 'Record payment' }).click();
      const p = page.getByRole('dialog');
      await p.getByLabel('Amount received *').fill(amt);
      await p.getByLabel('Received by').selectOption({ label: by });
      await p.getByRole('button', { name: 'Save payment' }).click();
      await expect(p).toBeHidden();
    }
  }
  await expect(
    page.getByRole('article', { name: 'Meera Nair' }).getByText('₹4,500 due'),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Products', exact: true }).click();
  await expect(page.getByText('42% margin')).toBeVisible();
  await expect(page.getByText('60% margin')).toBeVisible();
  await expect(page.getByText('Rate ₹900 · Cost ₹520 · Sold 28')).toBeVisible();

  await page.getByRole('link', { name: 'Overview' }).click();
  await expect(page.getByTestId('bz-profit')).toHaveText('₹7,000');
  await expect(page.getByText('If the ₹4,500 still pending comes in: ₹11,500')).toBeVisible();

  await page.getByRole('link', { name: 'Settle up' }).click();
  await expect(page.getByText('Riya pays you ₹10,900')).toBeVisible();
  await page.getByRole('button', { name: 'Record this payout' }).click();
  const po = page.getByRole('dialog');
  await expect(po.getByLabel('Amount *')).toHaveValue('10900');
  await po.getByRole('button', { name: 'Save payout' }).click();
  await expect(po).toBeHidden();
  await expect(page.getByText('Everyone is settled up.')).toBeVisible();

  // Home card and the activity list.
  await page.getByRole('link', { name: 'All projects' }).click();
  await expect(page.getByRole('button', { name: /Christmas plum cake 2026/ })).toBeVisible();
});

test('closed project is read-only until the owner reopens it', async ({ page }) => {
  await signIn(page);
  await page.goto('/business');
  await page.getByRole('button', { name: 'New business project' }).first().click();
  const ps = page.getByRole('dialog');
  await ps.getByLabel('Project name *').fill('Diwali sweets');
  await ps.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Diwali sweets' })).toBeVisible();
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Close project' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Close project' }).click();
  await expect(page.getByText(/This project is closed/)).toBeVisible();
  await page.getByRole('link', { name: 'Expenses' }).click();
  await expect(page.getByRole('button', { name: 'Add expense' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Reopen project' }).click();
  await page.getByRole('link', { name: 'Expenses' }).click();
  await expect(page.getByRole('button', { name: 'Add expense' }).first()).toBeVisible();
});

test('flag off hides the menu item and the route', async ({ page }) => {
  sb.features.business = false;
  await signIn(page);
  const menu = await openMenu(page);
  await expect(menu.getByRole('button', { name: /^Business tracker/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.goto('/business');
  await expect(page.getByRole('heading', { name: 'No business projects yet' })).toHaveCount(0);
});

test('a partner invited by email who already has an account gets the project', async ({ page }) => {
  sb.addUser({
    email: 'meena@example.com',
    phone: '9876543210',
    password: PW,
    fullName: 'Meena Raj',
  });
  await signIn(page);
  await page.goto('/business');
  await page.getByRole('button', { name: 'New business project' }).first().click();
  const ps = page.getByRole('dialog');
  await ps.getByLabel('Project name *').fill('Plum store');
  await ps.getByRole('button', { name: '+ Add partner' }).click();
  await ps.getByLabel('Partner name 2').fill('Meena');
  await ps
    .getByLabel('Email to invite, or a mobile to note (optional) 2')
    .fill('meena@example.com');
  await ps.getByRole('button', { name: '+ Add partner' }).click();
  await ps.getByLabel('Partner name 3').fill('Joy');
  await ps.getByLabel('Email to invite, or a mobile to note (optional) 3').fill('joy@example.com');
  await ps.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Plum store' })).toBeVisible();

  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(page.getByText('Meena Raj', { exact: true })).toBeVisible();
  await expect(page.getByText('Joined')).toBeVisible();
  await expect(
    page.getByText('Waiting for joy@example.com: no account with this yet'),
  ).toBeVisible();

  // Meena signs in and finds the project.
  await openMore(page);
  await page
    .getByRole('region', { name: 'More' })
    .getByRole('button', { name: 'Sign out' })
    .click();
  await expect(page).toHaveURL(/\/signin$/);
  await page.getByLabel('Email or mobile number').fill('9876543210');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).not.toHaveURL(/\/signin$/);
  await page.goto('/business');
  await expect(page.getByRole('button', { name: /Plum store/ })).toBeVisible();
});

let seq = 0;
const rid = () => `71000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`;

/** A project with Anu as owner, or as a joined partner of Riya's; Riya paid one bill. */
function seedProject(uid: string, opts: { mine: boolean; closed?: boolean }) {
  const pid = rid();
  const now = new Date().toISOString();
  const other = opts.mine
    ? null
    : sb.addUser({ email: 'riya@example.com', password: PW, fullName: 'Riya' }).id;
  sb.rows('bpt_projects').push({
    id: pid,
    name: 'Christmas plum cake',
    description: null,
    start_date: '2026-11-01',
    end_date: null,
    status: opts.closed ? 'closed' : 'active',
    split_mode: 'equal',
    rest_mode: 'equal',
    currency: 'INR',
    next_invoice: 1,
    next_receipt: 1,
    created_by: other ?? uid,
    is_sample: false,
    created_at: now,
    updated_at: now,
  });
  const partner = (user: string | null, name: string, role: string, i: number) => {
    const id = rid();
    sb.rows('bpt_partners').push({
      id,
      project_id: pid,
      user_id: user,
      display_name: name,
      invite_email: null,
      invite_phone: null,
      role,
      share_pct: 0,
      fixed_fee: 0,
      joined_at: user ? now : null,
      last_seen_at: null,
      created_at: new Date(Date.now() + i).toISOString(),
      updated_at: now,
    });
    return id;
  };
  if (opts.mine) partner(uid, 'Anu Thomas', 'owner', 0);
  else partner(other, 'Riya', 'owner', 0);
  const riya = opts.mine ? partner(null, 'Riya', 'partner', 1) : null;
  if (!opts.mine) partner(uid, 'Anu Thomas', 'partner', 1);
  partner(null, 'Joy', 'partner', 2);
  if (riya) {
    // A bill Riya paid through a bill payment (the bill itself names no payer).
    const bill = rid();
    sb.rows('bpt_expenses').push({
      id: bill,
      project_id: pid,
      title: 'Cake boxes',
      amount: 2400,
      spent_on: '2026-11-02',
      category: 'packing',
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
    sb.rows('bpt_expense_payments').push({
      id: rid(),
      expense_id: bill,
      project_id: pid,
      amount: 2400,
      paid_by: riya,
      mode: 'cash',
      paid_on: '2026-11-02',
      created_by: uid,
      created_at: now,
      updated_at: now,
    });
  }
  return pid;
}

async function openSettings(page: Page) {
  await page.goto('/business');
  await page.getByRole('button', { name: /Christmas plum cake/ }).click();
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
}

test('a partner who is not the owner can open Edit project and sees every field disabled with the note', async ({
  page,
}) => {
  const u = await signIn(page);
  seedProject(u.id, { mine: false });
  await openSettings(page);
  await page.getByRole('button', { name: 'Edit project' }).click();
  const s = page.getByRole('dialog');
  await expect(s.getByLabel('Project name *')).toBeDisabled();
  for (const el of await s.locator('input, select, textarea').all())
    await expect(el).toBeDisabled();
  for (const name of ['Equal', 'By %', 'Fixed fee + rest', '+ Add partner'])
    await expect(s.getByRole('button', { name, exact: true })).toBeDisabled();
  for (const el of await s.getByRole('button', { name: /^Remove/ }).all())
    await expect(el).toBeDisabled();
  await expect(s.getByText('Only the owner can change this.')).toHaveCount(1);
  await expect(s.getByLabel('Project name *')).toHaveAccessibleDescription(
    'Only the owner can change this.',
  );
  await expect(s.getByRole('button', { name: 'Save changes' })).toHaveCount(0);
  await expect(s.getByRole('button', { name: /^Delete/ })).toHaveCount(0);
  await expect(s.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
  // Partners can't delete the project either.
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Delete project' })).toHaveCount(0);
});

test('removing a partner with entries shows an inline error next to them', async ({ page }) => {
  const u = await signIn(page);
  const pid = seedProject(u.id, { mine: true });
  await openSettings(page);
  await page.getByRole('button', { name: 'Edit project' }).click();
  const s = page.getByRole('dialog');
  await expect(s.getByText(/so they can't be removed/)).toHaveCount(0);
  await s.getByRole('button', { name: 'Remove 2' }).click();
  await expect(s.getByRole('alert')).toHaveText(
    "Riya is in an expense, payment or payout, so they can't be removed.",
  );
  await expect(s.getByRole('button', { name: 'Remove 2' })).toHaveAccessibleDescription(
    "Riya is in an expense, payment or payout, so they can't be removed.",
  );
  // Joy has nothing, so goes.
  await s.getByRole('button', { name: 'Remove 3' }).click();
  await expect(s.getByLabel('Partner name 3')).toHaveCount(0);
  await s.getByRole('button', { name: 'Save changes' }).click();
  await expect(s).toBeHidden();
  await expect
    .poll(() =>
      sb
        .rows('bpt_partners')
        .filter((m) => m.project_id === pid)
        .map((m) => m.display_name),
    )
    .toEqual(['Anu Thomas', 'Riya']);
});

test('Delete project needs the project name typed', async ({ page }) => {
  const u = await signIn(page);
  const pid = seedProject(u.id, { mine: true });
  await openSettings(page);
  await page.getByRole('button', { name: 'Delete project' }).click();
  await expect(page.getByText('Delete this project?')).toBeVisible();
  await expect(page.getByText('Type the project name to confirm.', { exact: false })).toBeVisible();
  await expect(page.getByLabel('Project name', { exact: true })).toBeFocused();
  const go = page.getByRole('button', { name: 'Delete project' });
  await expect(go).toHaveCount(1);
  await expect(go).toBeDisabled();
  await page.getByLabel('Project name', { exact: true }).fill('Christmas plum');
  await expect(go).toBeDisabled();
  await page.getByLabel('Project name', { exact: true }).fill('christmas plum cake ');
  await expect(go).toBeEnabled();
  await go.click();
  await expect(page).toHaveURL(/#?\/business$/);
  await expect(page.getByRole('button', { name: /Christmas plum cake/ })).toHaveCount(0);
  await expect.poll(() => sb.rows('bpt_projects').some((x) => x.id === pid)).toBe(false);
});

test('a closed project shows no Edit project for anyone', async ({ page }) => {
  const u = await signIn(page);
  seedProject(u.id, { mine: true, closed: true });
  await openSettings(page);
  await expect(page.getByRole('button', { name: 'Reopen project' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit project' })).toHaveCount(0);
  // A closed project can still be deleted, by name.
  await expect(page.getByRole('button', { name: 'Delete project' })).toBeVisible();
});

test('a closed project shows no Edit project to a partner either', async ({ page }) => {
  const u = await signIn(page);
  seedProject(u.id, { mine: false, closed: true });
  await openSettings(page);
  await expect(page.getByText(/This project is closed/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit project' })).toHaveCount(0);
});

test('project form has no Cancel; Edit says Save changes', async ({ page }) => {
  const u = await signIn(page);
  seedProject(u.id, { mine: true });
  await page.goto('/business');
  await page.getByRole('button', { name: 'New business project' }).first().click();
  const add = page.getByRole('dialog');
  await expect(add.getByRole('button', { name: 'Create project' })).toBeVisible();
  await expect(add.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await openSettings(page);
  await page.getByRole('button', { name: 'Edit project' }).click();
  const s = page.getByRole('dialog');
  await expect(s.getByRole('button', { name: 'Save changes' })).toBeVisible();
  await expect(s.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
  await expect(s.getByText('Only the owner can change this.')).toHaveCount(0);
  await s.getByLabel('Description (optional)').fill('For the parish');
  await s.getByRole('button', { name: 'Save changes' }).click();
  await expect(s).toBeHidden();
  await expect
    .poll(() => sb.rows('bpt_projects').find((x) => x.name === 'Christmas plum cake')?.description)
    .toBe('For the parish');
});

/** A product, an order for Meera (one line) with one payment, and a payout Anu → Riya. */
function seedSales(pid: string, uid: string) {
  const now = new Date().toISOString();
  const [anu, riya] = sb
    .rows('bpt_partners')
    .filter((m) => m.project_id === pid)
    .map((m) => m.id as string);
  sb.rows('bpt_products').push({
    id: rid(),
    project_id: pid,
    name: 'Plum cake 1 kg',
    spec: null,
    price: 900,
    unit_cost: 520,
    sort: 0,
    created_at: now,
    updated_at: now,
  });
  const order = rid();
  sb.rows('bpt_orders').push({
    id: order,
    project_id: pid,
    customer_name: 'Meera Nair',
    customer_phone: null,
    customer_email: null,
    customer_address: null,
    order_date: '2026-11-10',
    delivery_date: null,
    status: 'to_make',
    discount: 0,
    delivery_charge: 0,
    notes: null,
    created_by: uid,
    created_at: now,
    updated_at: now,
  });
  sb.rows('bpt_order_lines').push({
    id: rid(),
    order_id: order,
    product_id: null,
    name: 'Plum cake 1 kg',
    qty: 5,
    unit_price: 900,
    unit_cost: null,
    sort: 0,
    created_at: now,
    updated_at: now,
  });
  sb.rows('bpt_payments').push({
    id: rid(),
    project_id: pid,
    order_id: order,
    amount: 1000,
    paid_on: '2026-11-11',
    received_by: anu,
    mode: null,
    created_by: uid,
    created_at: now,
    updated_at: now,
  });
  sb.rows('bpt_payouts').push({
    id: rid(),
    project_id: pid,
    from_partner: anu,
    to_partner: riya,
    amount: 300,
    paid_on: '2026-11-12',
    mode: null,
    created_by: uid,
    created_at: now,
    updated_at: now,
  });
}

async function openTab(page: Page, name: string) {
  await page.goto('/business');
  await page.getByRole('button', { name: /Christmas plum cake/ }).click();
  await page.getByRole('link', { name, exact: true }).click();
}

/** Edit footer: Save changes and a Delete link that arms, then deletes; never a Cancel. */
async function editFooterDeletes(page: Page, s: Locator, gone: () => boolean) {
  await expect(s.getByRole('button', { name: 'Save changes' })).toBeVisible();
  await expect(s.getByRole('button', { name: 'Cancel', exact: true })).toHaveCount(0);
  await s.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(s.getByRole('button', { name: 'Tap again to delete' })).toBeVisible();
  expect(gone()).toBe(false);
  await s.getByRole('button', { name: 'Tap again to delete' }).click();
  await expect(s).toBeHidden();
  await expect.poll(gone, { timeout: 10_000 }).toBe(true);
}

test('product, order, payment and payout: Add has one primary; Edit has Save changes and Delete, no Cancel', async ({
  page,
}) => {
  const u = await signIn(page);
  const pid = seedProject(u.id, { mine: true });
  seedSales(pid, u.id);
  const s = page.getByRole('dialog');
  const addOnly = async (primary: string) => {
    await expect(s.getByRole('button', { name: primary, exact: true })).toBeVisible();
    await expect(s.getByRole('button', { name: 'Cancel', exact: true })).toHaveCount(0);
    await expect(s.getByRole('button', { name: 'Delete', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(s).toBeHidden();
  };

  await openTab(page, 'Products');
  await page.getByRole('button', { name: 'Add product' }).first().click();
  await addOnly('Save');
  await page.getByRole('button', { name: /^Plum cake 1 kg/ }).click();
  await expect(s.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0);
  await editFooterDeletes(
    page,
    s,
    () => !sb.rows('bpt_products').some((x) => x.project_id === pid),
  );

  await openTab(page, 'Settle up');
  await page.getByRole('button', { name: 'Record this payout' }).first().click();
  await addOnly('Save payout');
  await page.getByRole('button', { name: /→ Riya · 12 Nov 2026/ }).click();
  await editFooterDeletes(page, s, () => sb.rows('bpt_payouts').length === 0);

  await openTab(page, 'Orders');
  const card = () => page.getByRole('article', { name: 'Meera Nair' });
  await card().getByRole('button', { name: 'Record payment' }).click();
  await addOnly('Save payment');
  await card()
    .getByRole('button', { name: /^11 Nov 2026/ })
    .click();
  await editFooterDeletes(page, s, () => sb.rows('bpt_payments').length === 0);

  await page.getByRole('button', { name: 'New order' }).first().click();
  await addOnly('Save order');
  await card().getByRole('button', { name: 'Edit', exact: true }).click();
  await editFooterDeletes(page, s, () => sb.rows('bpt_orders').length === 0);
});

test('Edit payment and Edit payout titles', async ({ page }) => {
  const u = await signIn(page);
  const pid = seedProject(u.id, { mine: true });
  seedSales(pid, u.id);
  const s = page.getByRole('dialog');
  await openTab(page, 'Orders');
  const card = page.getByRole('article', { name: 'Meera Nair' });
  await card.getByRole('button', { name: 'Record payment' }).click();
  await expect(s).toHaveAccessibleName('Record payment');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await card.getByRole('button', { name: /^11 Nov 2026/ }).click();
  await expect(s).toHaveAccessibleName('Edit payment · Meera Nair');
  await page.getByRole('button', { name: 'Close', exact: true }).click();

  await openTab(page, 'Settle up');
  await page.getByRole('button', { name: 'Record this payout' }).first().click();
  await expect(s).toHaveAccessibleName('Record payout');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: /→ Riya · 12 Nov 2026/ }).click();
  await expect(s).toHaveAccessibleName('Edit payout');
});

test('order payment: Edit counts this payment as not received, and refuses more than is left', async ({
  page,
}) => {
  const u = await signIn(page);
  const pid = seedProject(u.id, { mine: true });
  seedSales(pid, u.id); // ₹4,500 order, ₹1,000 received
  sb.rows('bpt_payments').push({
    ...sb.rows('bpt_payments')[0]!,
    id: rid(),
    amount: 500,
    paid_on: '2026-11-12',
  });
  await openTab(page, 'Orders');
  const card = () => page.getByRole('article', { name: 'Meera Nair' });
  await card()
    .getByRole('button', { name: /^11 Nov 2026/ })
    .click();
  const s = page.getByRole('dialog', { name: 'Edit payment · Meera Nair' });
  await expect(s.getByText('Meera Nair · ₹500 of ₹4,500 received')).toBeVisible();
  const amt = s.getByLabel('Amount received *');
  await amt.fill('4001');
  await s.getByRole('button', { name: 'Save changes' }).click();
  await expect(s.getByRole('alert')).toHaveText('That is more than is left to pay (₹4,000).');
  await expect(amt).toBeFocused();
  expect(sb.rows('bpt_payments').map((x) => x.amount)).toEqual([1000, 500]);
  await amt.fill('4000');
  await s.getByRole('button', { name: 'Save changes' }).click();
  await expect(s).toBeHidden();
  await expect.poll(() => sb.rows('bpt_payments').map((x) => x.amount)).toEqual([4000, 500]);

  // Add: the same limit, without a payment of its own.
  await card()
    .getByRole('button', { name: /^12 Nov 2026/ })
    .click();
  await s.getByRole('button', { name: 'Delete', exact: true }).click();
  await s.getByRole('button', { name: 'Tap again to delete' }).click();
  await expect(s).toBeHidden();
  await card().getByRole('button', { name: 'Record payment' }).click();
  const add = page.getByRole('dialog', { name: 'Record payment' });
  await expect(add.getByLabel('Amount received *')).toHaveValue('500');
  await add.getByLabel('Amount received *').fill('501');
  await add.getByRole('button', { name: 'Save payment' }).click();
  await expect(add.getByRole('alert')).toHaveText('That is more than is left to pay (₹500).');
  expect(sb.rows('bpt_payments')).toHaveLength(1);
});

test('payout with the same partner twice shows the error in the form', async ({ page }) => {
  const u = await signIn(page);
  const pid = seedProject(u.id, { mine: true });
  seedSales(pid, u.id);
  await openTab(page, 'Settle up');
  await page.getByRole('button', { name: /→ Riya · 12 Nov 2026/ }).click();
  const s = page.getByRole('dialog');
  await s.getByLabel('To').selectOption({ label: 'Anu Thomas (you)' });
  await s.getByRole('button', { name: 'Save changes' }).click();
  await expect(s.getByRole('alert')).toHaveText('Pick two different partners.');
  await expect(s.getByLabel('To')).toHaveAccessibleDescription('Pick two different partners.');
  await expect(s.getByLabel('To')).toBeFocused();
  await s.getByLabel('To').selectOption({ label: 'Riya' });
  await s.getByLabel('Amount *').fill('0');
  await s.getByRole('button', { name: 'Save changes' }).click();
  await expect(s.getByRole('alert')).toHaveText('Enter an amount above 0.');
  await expect(s.getByLabel('Amount *')).toHaveAccessibleDescription('Enter an amount above 0.');
  await expect(s.getByLabel('Amount *')).toBeFocused();
  expect(sb.rows('bpt_payouts')[0]).toMatchObject({ amount: 300 });
});
