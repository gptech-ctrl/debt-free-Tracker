import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

/** Split offline: saves show at once, land in order, and a clash with someone else is shown. */
const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;
let uid: string;

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
  uid = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' }).id;
  sb.rows('user_settings').push({ user_id: uid, strategy: 'avalanche', extra_monthly: 0 });
});

async function signIn(page: Page) {
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
}

const at = '2026-12-01T00:00:00.000Z';
/**
 * "Goa trip" with me, Ravi and Anu, and a ₹3,000 hotel Ravi paid. `mine`: I made it (else Ravi
 * did and I was added).
 */
function seedGroup(mine = true) {
  const stamps = { created_at: at, updated_at: at };
  sb.rows('split_groups').push({
    id: 'g1',
    name: 'Goa trip',
    created_by: mine ? uid : 'someone-else',
    is_sample: false,
    locked_at: null,
    ...stamps,
  });
  const member = (id: string, name: string, over: Record<string, unknown> = {}) => ({
    id,
    group_id: 'g1',
    user_id: null,
    display_name: name,
    invite_email: null,
    invite_phone: null,
    role: 'member',
    joined_at: null,
    ...stamps,
    ...over,
  });
  sb.rows('split_members').push(
    member('m-me', 'Asha', { user_id: uid, role: mine ? 'owner' : 'member' }),
    member('m-ravi', 'Ravi', mine ? {} : { user_id: 'someone-else', role: 'owner' }),
    member('m-anu', 'Anu'),
  );
  sb.rows('split_expenses').push({
    id: 'e1',
    group_id: 'g1',
    title: 'Hotel',
    amount: 3000,
    paid_by: 'm-ravi',
    spent_on: '2026-12-02',
    category: 'stay',
    mode: 'equal',
    created_by: null,
    ...stamps,
  });
  for (const m of ['m-me', 'm-ravi', 'm-anu'])
    sb.rows('split_expense_shares').push({
      expense_id: 'e1',
      member_id: m,
      value: 1,
      share_amount: 1000,
      ...stamps,
    });
}

const waiting = (page: Page) => page.locator('main').getByText('Waiting to sync', { exact: true });
const expense = (page: Page, title: string) =>
  page.getByRole('button', { name: new RegExp(title) });
const stuck = (page: Page, title: string) =>
  page.locator('main').getByText(title, { exact: true }).locator('../..');

async function addExpense(page: Page, title: string, amount: string) {
  await page.getByRole('button', { name: 'Add expense' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('What was it for? *').fill(title);
  await sheet.getByLabel('Amount (₹) *').fill(amount);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden({ timeout: 1000 });
}

async function editExpense(page: Page, from: string, fill: { title?: string; amount?: string }) {
  await expense(page, from).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Edit' }).click();
  const sheet = page.getByRole('dialog', { name: 'Edit expense' });
  if (fill.title) await sheet.getByLabel('What was it for? *').fill(fill.title);
  if (fill.amount) await sheet.getByLabel('Amount (₹) *').fill(fill.amount);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden({ timeout: 1000 });
}

test('group and expense created offline land, with the expense paid by me', async ({
  page,
  context,
}) => {
  await signIn(page);
  await page.goto('/split');
  await expect(page.getByRole('heading', { name: 'No groups yet' })).toBeVisible();
  await context.setOffline(true);
  await page.getByRole('button', { name: 'New group' }).first().click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Group name *').fill('Goa trip');
  await sheet.getByLabel('Members 2', { exact: true }).fill('Rahul');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Goa trip' })).toBeVisible();

  await addExpense(page, 'Dinner', '3000');
  await expect(expense(page, 'Dinner')).toBeVisible();
  await expect(page.getByText(/You are owed/).first()).toBeVisible();
  // An edit of the expense made offline waits on it and doesn't clash with it.
  await editExpense(page, 'Dinner', { title: 'Dinner at Saravana' });
  await expect(expense(page, 'Dinner at Saravana')).toBeVisible();
  await expect(waiting(page)).toHaveCount(1);
  expect(sb.rows('split_groups')).toHaveLength(0);

  await context.setOffline(false);
  await expect(waiting(page)).toHaveCount(0);
  const me = sb.rows('split_members').find((m) => m.user_id === uid);
  expect(me).toMatchObject({ role: 'owner' });
  expect(sb.rows('split_groups')).toHaveLength(1);
  expect(sb.rows('split_expenses')).toHaveLength(1);
  expect(sb.rows('split_expenses')[0]).toMatchObject({
    title: 'Dinner at Saravana',
    amount: 3000,
    paid_by: me!.id,
  });
  expect(sb.rows('split_expense_shares')).toHaveLength(2);
  await expect(page.getByText(/couldn't sync/)).toHaveCount(0);
  // The server's copy now shows, in-app (a reload could restore the cache saved before it).
  await page.getByRole('link', { name: '‹ All groups' }).click();
  await expect(page.getByRole('button', { name: /Goa trip/ })).toContainText('You are owed');
});

test('an edit form open while its offline expense lands syncs with no clash', async ({
  page,
  context,
}) => {
  seedGroup();
  await signIn(page);
  await page.goto('/split/g1');
  await expect(expense(page, 'Hotel')).toBeVisible();
  await context.setOffline(true);
  await addExpense(page, 'Taxi', '600');
  await expense(page, 'Taxi').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Edit' }).click();
  const sheet = page.getByRole('dialog', { name: 'Edit expense' });
  await expect(sheet).toBeVisible();

  // The expense lands and the screen refetches while the form stays open.
  await context.setOffline(false);
  await expect.poll(() => sb.rows('split_expenses').length).toBe(2);
  await expect(waiting(page)).toHaveCount(0);
  await sheet.getByLabel('What was it for? *').fill('Taxi to airport');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden();
  await expect
    .poll(() => sb.rows('split_expenses').find((e) => e.id !== 'e1')?.title)
    .toBe('Taxi to airport');
  await expect(waiting(page)).toHaveCount(0);
  await expect(page.getByText(/couldn't sync/i)).toHaveCount(0);
});

test('someone else edits the expense meanwhile', async ({ page, context }) => {
  seedGroup();
  await signIn(page);
  await page.goto('/split/g1');
  await expect(expense(page, 'Hotel')).toBeVisible();
  await context.setOffline(true);
  await editExpense(page, 'Hotel', { title: 'Resort' });
  await expect(expense(page, 'Resort')).toBeVisible();
  sb.touch('split_expenses', 'e1', { title: 'X' });

  await context.setOffline(false);
  await page.getByRole('link', { name: "1 change couldn't sync. Review" }).click();
  const row = stuck(page, 'Resort');
  await expect(row).toContainText('Someone else changed this after you last saw it.');
  await row.getByRole('button', { name: 'Keep mine' }).click();
  await expect.poll(() => sb.rows('split_expenses')[0]!.title).toBe('Resort');
  await expect(page.getByRole('heading', { name: 'Everything is synced.' })).toBeVisible();
});

test('two offline edits of my expense do not clash with each other', async ({ page, context }) => {
  seedGroup();
  await signIn(page);
  await page.goto('/split/g1');
  await expect(expense(page, 'Hotel')).toBeVisible();
  await context.setOffline(true);
  await editExpense(page, 'Hotel', { title: 'Resort' });
  await editExpense(page, 'Resort', { amount: '3600' });
  await expect(expense(page, 'Resort')).toContainText('₹3,600');
  await expect(waiting(page)).toHaveCount(1);

  await context.setOffline(false);
  await expect(waiting(page)).toHaveCount(0);
  expect(sb.rows('split_expenses')[0]).toMatchObject({ title: 'Resort', amount: 3600 });
  expect(
    sb.rows('split_expense_shares').map((s) => s.share_amount),
    'shares follow the new amount',
  ).toEqual([1200, 1200, 1200]);
  await expect(page.getByText(/couldn't sync/)).toHaveCount(0);
});

test('group locked meanwhile → Discard only', async ({ page, context }) => {
  seedGroup();
  await signIn(page);
  await page.goto('/split/g1');
  await expect(expense(page, 'Hotel')).toBeVisible();
  await context.setOffline(true);
  await addExpense(page, 'Taxi', '600');
  await expect(expense(page, 'Taxi')).toBeVisible();
  sb.touch('split_groups', 'g1', { locked_at: new Date().toISOString() });

  await context.setOffline(false);
  await page.getByRole('link', { name: "1 change couldn't sync. Review" }).click();
  const row = stuck(page, 'Taxi');
  await expect(row).toContainText('This is view-only now.');
  await expect(row.getByRole('button', { name: 'Keep mine' })).toHaveCount(0);
  await expect(row.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  await row.getByRole('button', { name: 'Discard' }).click();
  await row.getByRole('button', { name: 'Tap again to discard' }).click();
  await expect(page.getByRole('heading', { name: 'Everything is synced.' })).toBeVisible();
  expect(sb.rows('split_expenses')).toHaveLength(1);
});

test('removed from the group meanwhile → "You\'re no longer in this group or project."', async ({
  page,
  context,
}) => {
  seedGroup(false);
  await signIn(page);
  await page.goto('/split/g1');
  await expect(expense(page, 'Hotel')).toBeVisible();
  await context.setOffline(true);
  await addExpense(page, 'Taxi', '600');
  await expect(expense(page, 'Taxi')).toBeVisible();
  sb.tables.split_members = sb.rows('split_members').filter((m) => m.user_id !== uid);

  await context.setOffline(false);
  await page.getByRole('link', { name: "1 change couldn't sync. Review" }).click();
  const row = stuck(page, 'Taxi');
  await expect(row).toContainText("You're no longer in this group or project.");
  await expect(row.getByRole('button', { name: 'Keep mine' })).toHaveCount(0);
  await expect(row.getByRole('button', { name: 'Discard' })).toBeVisible();
  expect(sb.rows('split_expenses')).toHaveLength(1);
});
