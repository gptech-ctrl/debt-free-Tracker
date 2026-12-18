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
  await page.getByRole('button', { name: 'Menu' }).click();
  return page.getByRole('dialog', { name: 'Menu' });
}

test('menu: Business tracker sits directly above EMI calculator', async ({ page }) => {
  await signIn(page);
  const menu = await openMenu(page);
  const labels = (await menu.locator('a, button').allInnerTexts()).map((s) => s.trim());
  const bi = labels.findIndex((s) => s.startsWith('Business tracker'));
  expect(bi).toBeGreaterThan(-1);
  expect(labels[bi + 1]).toBe('EMI calculator');
  await menu.getByRole('button', { name: /^Business tracker/ }).click();
  await expect(page).toHaveURL(/#?\/business$/);
  await expect(page.getByRole('heading', { name: 'No business projects yet' })).toBeVisible();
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
  await ps.getByLabel('Email or mobile to invite (optional) 2').fill('riya@example.com');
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
  expect(sb.rows('bpt_partners').find((m) => m.display_name === 'Riya')).toMatchObject({
    invite_email: 'riya@example.com',
    user_id: null,
    share_pct: 50,
  });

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
  expect(sb.rows('bpt_products')[0]).toMatchObject({ spec: 'Rich fruit, rum-soaked, 1 kg tin' });
  expect(sb.rows('bpt_products')[1]!.spec).toBeNull();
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
  await page.getByRole('link', { name: '‹ All projects' }).click();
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

test('a partner invited by mobile number who already has an account gets the project', async ({
  page,
}) => {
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
  await ps.getByLabel('Email or mobile to invite (optional) 2').fill('+91 98765 43210');
  await ps.getByRole('button', { name: '+ Add partner' }).click();
  await ps.getByLabel('Partner name 3').fill('Joy');
  await ps.getByLabel('Email or mobile to invite (optional) 3').fill('joy@example.com');
  await ps.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Plum store' })).toBeVisible();

  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(page.getByText('Meena Raj')).toBeVisible();
  await expect(page.getByText('Joined')).toBeVisible();
  await expect(
    page.getByText('Waiting for joy@example.com: no account with this yet'),
  ).toBeVisible();

  // Meena signs in and finds the project.
  await page.getByRole('button', { name: 'Menu' }).click();
  await page
    .getByRole('dialog', { name: 'Menu' })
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
