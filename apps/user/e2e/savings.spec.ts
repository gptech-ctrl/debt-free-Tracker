import { allDebts } from './redesign-helpers';
import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;

/** Signs Asha in; `seed` adds her rows first, so the first fetch has them. */
async function signIn(page: Page, seed?: (uid: string) => void) {
  const u = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' });
  seed?.(u.id);
  sb.rows('user_settings').push({
    user_id: u.id,
    strategy: 'avalanche',
    extra_monthly: 0,
    budget: {},
    retirement: {},
    npv: {},
    last_savings_tab: null,
  });
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'No debts yet' })).toBeVisible();
}

/** A 5-year monthly RD started six months ago, tracked from this month: this month's due is open. */
function seedRd(uid: string, amount: number) {
  const now = new Date();
  const ymd = (y: number, m: number, d: number) =>
    new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
  sb.rows('investments').push({
    id: 'inv-rd',
    user_id: uid,
    kind: 'rd',
    name: 'Post office RD',
    provider: null,
    amount,
    freq: 'monthly',
    start_date: ymd(now.getFullYear(), now.getMonth() - 6, 5),
    tenure_years: 5,
    tenure_months: null,
    expected_return: 6.5,
    cover_amount: null,
    maturity_benefit: null,
    current_value: null,
    for_retirement: false,
    notes: null,
    track_from: ymd(now.getFullYear(), now.getMonth(), 1),
    stopped: false,
    stopped_on: null,
    is_sample: false,
    created_at: now.toISOString(),
    updated_at: now.toISOString(),
  });
}

function seedGoal(uid: string) {
  const now = new Date();
  sb.rows('goals').push({
    id: 'goal-1',
    user_id: uid,
    name: 'Goa trip',
    category: 'travel',
    monthly_amount: 2000,
    target_amount: 24000,
    start_month: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`,
    already_saved: 0,
    need_by_month: null,
    savings_account: false,
    achieved: false,
    is_sample: false,
    created_at: now.toISOString(),
    updated_at: now.toISOString(),
  });
}

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
});

test('investments and goals with sample data, add and mark paid', async ({ page }) => {
  await signIn(page);
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByText('You can be debt-free by')).toBeVisible();
  // Savings and net worth sit with the totals on Debts now. Moved to in the app: a reload within
  // the cache's 1 s write delay would bring back the data from before the sample, still fresh.
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Debts' }).click();
  await allDebts(page);
  await expect(page.getByText('Saved and invested')).toBeVisible();
  expect(sb.rows('investments')).toHaveLength(9);
  expect(sb.rows('goals')).toHaveLength(5);

  await page.getByRole('link', { name: /Saved and invested/ }).click();
  await expect(page).toHaveURL(/\/savings\/investments$/);
  await expect(page.getByRole('heading', { name: 'Investments and insurance' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Insurance', exact: true })).toBeVisible();
  await expect(page.getByText('Estimated value now')).toBeVisible();

  await page.getByRole('button', { name: 'Add investment' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Recurring deposit' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByLabel(/Expected return/)).toHaveValue('6.5');
  await sheet.getByLabel('Name *').fill('Post office RD');
  await sheet.getByLabel('Amount each time (₹) *').fill('1000');
  await sheet.getByLabel('Tenure: years').fill('5');
  await expect(sheet.getByText(/60 payments · ₹60,000 in total/)).toBeVisible();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: /Post office RD/ }).first()).toBeVisible();
  await expect.poll(() => sb.rows('investments').length).toBe(10);

  await page
    .getByRole('button', { name: /Post office RD/ })
    .first()
    .click();
  await page.getByRole('dialog').getByRole('button', { name: 'Mark next payment paid' }).click();
  await expect(page.getByText('Payment recorded')).toBeVisible();
  await expect.poll(() => sb.rows('investment_payments').length).toBe(1);
  await page.keyboard.press('Escape');

  await page.getByRole('link', { name: 'Goals' }).click();
  await expect(page.getByRole('heading', { name: 'Goals', level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: /Goa trip with family/ })).toBeVisible();
  await page.getByRole('button', { name: 'Add goal' }).click();
  const g = page.getByRole('dialog');
  // The sheet focuses its first field shortly after opening; wait so typing isn't redirected.
  await expect(g.getByLabel('Goal name *')).toBeFocused();
  await g.getByLabel('Goal name *').fill('Wedding gift');
  await g.getByLabel('Saving each month (₹) *').fill('1000');
  await g.getByLabel('Amount you need (₹) *').fill('10000');
  await expect(g.getByText('Payments needed')).toBeVisible();
  await g.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: /Wedding gift/ })).toBeVisible();
  await expect.poll(() => sb.rows('goals').length).toBe(6);
});

test('retirement, compare and budget', async ({ page }) => {
  await signIn(page);
  await page.goto('/savings/retirement');
  await expect(page.getByText(/You need ₹.+ by age 60/)).toBeVisible();
  await expect(page.getByLabel('Your age')).toHaveValue('36');

  await page.getByRole('link', { name: 'Compare' }).click();
  await expect(page.getByText(/Electric auto has the highest NPV/)).toBeVisible();
  await expect(page.getByText('Accept').first()).toBeVisible();

  await page.getByRole('link', { name: 'Budget' }).click();
  await expect(page.getByLabel('Monthly take-home income (₹)')).toHaveValue('50000');
  await page.getByRole('button', { name: /Custom/ }).click();
  await page.getByLabel('Essentials %').fill('60');
  await expect(page.getByRole('alert')).toContainText('Make the split add up to 100%.');
  await expect
    .poll(() => (sb.rows('user_settings')[0]?.budget as { preset?: string })?.preset)
    .toBe('custom');
});

test('mark an RD due paid offline, then Undo, then mark again', async ({ page, context }) => {
  await signIn(page, (uid) => seedRd(uid, 1000));
  await page.goto('/savings/investments');
  await page
    .getByRole('button', { name: /Post office RD/ })
    .first()
    .click();
  const sheet = page.getByRole('dialog', { name: 'Post office RD' });
  const mark = sheet.getByRole('button', { name: 'Mark next payment paid' });
  // The due the button marks: it moves on to next month's once this one is paid.
  const next = () => sheet.locator('p', { hasText: 'Next payment:' }).innerText();
  await expect(mark).toBeVisible();
  const due = await next();

  await context.setOffline(true);
  await mark.click();
  await expect(page.getByText('Payment recorded')).toBeVisible();
  await expect.poll(next).not.toBe(due);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(next).toBe(due);
  await mark.click();
  await expect.poll(next).not.toBe(due);
  expect(sb.rows('investment_payments')).toHaveLength(0);
  // The first mark and its Undo cancelled each other on the phone: one change waits.
  await expect(page.getByRole('status').filter({ hasText: "You're offline" })).toContainText(
    '1 change waiting to sync.',
  );

  await context.setOffline(false);
  await expect.poll(() => sb.rows('investment_payments').length).toBe(1);
  await expect(mark).toBeVisible();
  await expect.poll(next).not.toBe(due);
  // Nothing left waiting, so nothing more will be sent.
  await page.goto('/more');
  await expect(page.getByText('Everything is synced.')).toBeVisible();
  expect(sb.rows('investment_payments')).toHaveLength(1);
  // One insert, and no delete: the first mark and its Undo never left the phone.
  const writes = sb.calls.filter((c) => /^(POST|DELETE) .*investment_payments/.test(c.path));
  expect(writes).toHaveLength(1);
});

test('investment detail has Mark next paid, Edit, Stop and no Delete; Delete is in Edit', async ({
  page,
}) => {
  await signIn(page, (uid) => seedRd(uid, 1000));
  await page.goto('/savings/investments');
  await page
    .getByRole('button', { name: /Post office RD/ })
    .first()
    .click();
  const sheet = page.getByRole('dialog', { name: 'Post office RD' });
  await expect(sheet.getByRole('button', { name: 'Mark next payment paid' })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Edit', exact: true })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Stop / close' })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Delete' })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Edit', exact: true }).click();
  const edit = page.getByRole('dialog', { name: 'Edit investment' });
  await edit.getByRole('button', { name: 'Delete' }).click();
  await edit.getByRole('button', { name: 'Tap again to delete' }).click();
  await expect(page.getByText('Deleted')).toBeVisible();
  await expect(edit).toBeHidden();
  await expect.poll(() => sb.rows('investments').length).toBe(0);
});

test('goal detail has Edit and Mark achieved and no Delete; Delete is in Edit', async ({
  page,
}) => {
  await signIn(page, seedGoal);
  await page.goto('/savings/goals');
  await page.getByRole('button', { name: /Goa trip/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Goa trip' });
  await expect(sheet.getByRole('button', { name: 'Edit', exact: true })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Mark as achieved' })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Delete' })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Edit', exact: true }).click();
  const edit = page.getByRole('dialog', { name: 'Edit goal' });
  await edit.getByRole('button', { name: 'Delete' }).click();
  await edit.getByRole('button', { name: 'Tap again to delete' }).click();
  await expect(edit).toBeHidden();
  await expect.poll(() => sb.rows('goals').length).toBe(0);
});

test('tap a payment in an investment’s history: Edit payment shows For the payment due …, Amount and Paid on', async ({
  page,
}) => {
  await signIn(page, (uid) => seedRd(uid, 5000));
  await page.goto('/savings/investments');
  await page
    .getByRole('button', { name: /Post office RD/ })
    .first()
    .click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'Payment history' })).toBeVisible();
  await expect(sheet.getByText('No payments recorded yet.')).toBeVisible();
  // The due "Mark next payment paid" marks: it moves on while this one is paid.
  const next = () => sheet.locator('p', { hasText: 'Next payment:' }).innerText();
  const open = await next();
  await sheet.getByRole('button', { name: 'Mark next payment paid' }).click();
  await expect.poll(() => sb.rows('investment_payments').length).toBe(1);
  await expect.poll(next).not.toBe(open);
  await expect(sheet.getByRole('button', { name: /₹5,000/ })).toHaveCount(1);
  const due = String(sb.rows('investment_payments')[0]!.due_date);
  const today = iso(new Date());

  await sheet.getByRole('button', { name: /₹5,000/ }).click();
  // Named like the debt and tab payment edits.
  await expect(
    sheet.getByRole('heading', { name: 'Edit payment · Post office RD', exact: true }),
  ).toBeVisible();
  const [y, m, d] = due.split('-').map(Number);
  const dueText = new Date(y!, m! - 1, d!).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  await expect(sheet.getByText(`For the payment due ${dueText}`)).toBeVisible();
  await expect(sheet.getByLabel('Amount (₹) *')).toHaveValue('5000');
  await expect(sheet.getByLabel('Date')).toHaveValue(today);
  await sheet.getByLabel('Amount (₹) *').fill('4500');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => sb.rows('investment_payments')[0]?.amount).toBe(4500);
  expect(sb.rows('investment_payments')[0]).toMatchObject({ due_date: due, paid_on: today });

  await page
    .getByRole('button', { name: /Post office RD/ })
    .first()
    .click();
  await sheet.getByRole('button', { name: /₹4,500/ }).click();
  await sheet.getByRole('button', { name: 'Delete' }).click();
  await sheet.getByRole('button', { name: 'Tap again to delete' }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => sb.rows('investment_payments').length).toBe(0);
  await page
    .getByRole('button', { name: /Post office RD/ })
    .first()
    .click();
  // The history is one row shorter and that due is open again.
  await expect(sheet.getByText('No payments recorded yet.')).toBeVisible();
  await expect(sheet.getByRole('button', { name: /₹4,500/ })).toHaveCount(0);
  await expect.poll(next).toBe(open);
});

test('investment and goal forms have no Cancel; Edit shows Save changes', async ({ page }) => {
  await signIn(page, (uid) => {
    seedRd(uid, 1000);
    seedGoal(uid);
  });
  await page.goto('/savings/investments');
  await page.getByRole('button', { name: 'Add investment' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Recurring deposit' }).click();
  const add = page.getByRole('dialog', { name: 'New investment' });
  await expect(add.getByRole('button', { name: 'Save', exact: true })).toBeVisible();
  await expect(add.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
  await expect(add.getByRole('button', { name: 'Delete' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page
    .getByRole('button', { name: /Post office RD/ })
    .first()
    .click();
  await page.getByRole('dialog').getByRole('button', { name: 'Edit', exact: true }).click();
  const inv = page.getByRole('dialog', { name: 'Edit investment' });
  await expect(inv.getByRole('button', { name: 'Save changes' })).toBeVisible();
  await expect(inv.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
  await inv.getByLabel('Name *').fill('Post office RD 2');
  await inv.getByRole('button', { name: 'Save changes' }).click();
  await expect.poll(() => sb.rows('investments')[0]?.name).toBe('Post office RD 2');

  await page.goto('/savings/goals');
  await page.getByRole('button', { name: 'Add goal' }).click();
  const gAdd = page.getByRole('dialog', { name: 'New goal' });
  await expect(gAdd.getByRole('button', { name: 'Save', exact: true })).toBeVisible();
  await expect(gAdd.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /Goa trip/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Edit', exact: true }).click();
  const g = page.getByRole('dialog', { name: 'Edit goal' });
  await expect(g.getByRole('button', { name: 'Save changes' })).toBeVisible();
  await expect(g.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
});

test('a payment without an amount shows the instalment in the list and the form; a huge amount is a field error', async ({
  page,
}) => {
  const today = iso(new Date());
  await signIn(page, (uid) => {
    seedRd(uid, 5000);
    sb.rows('investment_payments').push({
      id: 'pay-null',
      investment_id: 'inv-rd',
      user_id: uid,
      due_date: `${today.slice(0, 8)}05`,
      paid_on: today,
      amount: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
  });
  await page.goto('/savings/investments');
  await page
    .getByRole('button', { name: /Post office RD/ })
    .first()
    .click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: /₹5,000/ }).click();
  await expect(sheet.getByLabel('Amount (₹) *')).toHaveValue('5000');
  await sheet.getByLabel('Amount (₹) *').fill('2000000000');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet.getByText(/Enter an amount above zero/)).toBeVisible();
  await expect(sheet.getByLabel('Amount (₹) *')).toBeFocused();
  expect(sb.rows('investment_payments')[0]!.amount).toBeNull();
});
