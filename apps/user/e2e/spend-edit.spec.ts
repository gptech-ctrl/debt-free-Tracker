import { openAdd } from './redesign-helpers';
import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

/** Edit spend: tap a row, change it, save; the event, shop tab and card links survive a save. */
const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;
let uid: string;

async function signIn(page: Page) {
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
}

const spend = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  user_id: uid,
  amount: 400,
  jar: 'needs',
  category: 'other',
  note: id,
  spent_on: '2026-12-13',
  paid_with: null,
  tab_id: null,
  event_id: null,
  created_at: '2026-12-13T00:00:00Z',
  ...over,
});
const event = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  id,
  user_id: uid,
  name,
  kind: 'travel',
  start_date: '2026-12-12',
  end_date: null,
  budget: null,
  notes: null,
  closed_at: null,
  created_at: '2026-12-12T00:00:00Z',
  ...over,
});
const tab = (over: Record<string, unknown> = {}) => ({
  id: 'tab-1',
  user_id: uid,
  shop: 'Kumar Hardware',
  purpose: 'Kitchen tap',
  clear_by: null,
  opened_on: '2026-12-01',
  closed_at: null,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  ...over,
});

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
  uid = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' }).id;
  sb.rows('user_settings').push({
    user_id: uid,
    strategy: 'avalanche',
    extra_monthly: 0,
    budget: { income: 60000, preset: 'jars', salary_day: 1 },
    retirement: {},
    npv: {},
    habits: {},
    reminders: {},
    last_savings_tab: null,
  });
});

async function openEdit(page: Page, note: string) {
  await page.goto('/spend');
  await page.locator('[data-testid="spend-list"] li', { hasText: note }).getByText(note).click();
  const sheet = page.getByRole('dialog', { name: 'Edit spend' });
  await expect(sheet).toBeVisible();
  return sheet;
}

test('tap a spend: Edit spend opens filled in; a category tap only moves the pressed chip; Save changes updates', async ({
  page,
}) => {
  sb.rows('expenses').push(spend('Weekly shop', { amount: 400, category: 'groceries' }));
  await signIn(page);
  const sheet = await openEdit(page, 'Weekly shop');
  await expect(sheet.getByLabel('Amount (₹)')).toHaveValue('400');
  await expect(sheet.getByLabel('Note')).toHaveValue('Weekly shop');
  await expect(sheet.getByText('Tap a category to change it, then save.')).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Groceries' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const writes: string[] = [];
  page.on('request', (r) => {
    if (r.method() !== 'GET' && r.url().includes('/rest/v1/')) writes.push(r.method());
  });
  await sheet.getByRole('button', { name: 'Eating out' }).click();
  await expect(sheet.getByRole('button', { name: 'Eating out' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(sheet.getByRole('button', { name: 'Groceries' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  expect(writes).toEqual([]);
  expect(sb.rows('expenses')[0]).toMatchObject({ category: 'groceries', amount: 400 });
  await sheet.getByLabel('Amount (₹)').fill('450');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByText('Spend updated')).toBeVisible();
  await expect
    .poll(() => sb.rows('expenses')[0])
    .toMatchObject({ category: 'eat_out', amount: 450 });
  expect(sb.rows('expenses')).toHaveLength(1);
  await expect(page.getByText(/Total ₹450/)).toBeVisible();
});

test('Edit spend can move a spend into an event and out again', async ({ page }) => {
  sb.rows('spend_events').push(event('goa', 'Goa trip'));
  sb.rows('expenses').push(spend('Taxi'));
  await signIn(page);
  let sheet = await openEdit(page, 'Taxi');
  await sheet.getByLabel('Event (optional)').selectOption({ label: 'Goa trip' });
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => sb.rows('expenses')[0]).toMatchObject({ event_id: 'goa' });
  await page.getByTestId('spend-pills').getByRole('button', { name: 'Events' }).click();
  await page.getByRole('link', { name: /Goa trip/ }).click();
  await expect(page.getByTestId('event-spent')).toContainText('₹400');
  // Edit from the event page, then clear the event: it leaves the report.
  await page.getByRole('list', { name: 'Spends' }).getByText('Taxi').click();
  sheet = page.getByRole('dialog', { name: 'Edit spend' });
  await expect(sheet.getByLabel('Event (optional)')).toHaveValue('goa');
  await sheet.getByLabel('Event (optional)').selectOption({ label: 'None' });
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => sb.rows('expenses')[0]!.event_id ?? null).toBeNull();
  await expect(page.getByText('No spends on this event yet.')).toBeVisible();
});

test('a spend in a closed event keeps it after Save, and the event shows as the current choice', async ({
  page,
}) => {
  sb.rows('spend_events').push(
    event('old', 'Onam 2026', { closed_at: '2026-09-07T00:00:00Z' }),
    event('goa', 'Goa trip'),
  );
  sb.rows('expenses').push(spend('Sadya', { amount: 900, event_id: 'old' }));
  await signIn(page);
  const sheet = await openEdit(page, 'Sadya');
  const field = sheet.getByLabel('Event (optional)');
  await expect(field).toHaveValue('old');
  await expect(field.locator('option')).toHaveText([
    'None',
    'Goa trip',
    'Onam 2026',
    '+ New event…',
  ]);
  // Picking another event does not drop the closed one from the list.
  await field.selectOption({ label: 'None' });
  await field.selectOption({ label: 'Onam 2026' });
  await expect(field).toHaveValue('old');
  await sheet.getByLabel('Amount (₹)').fill('950');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => sb.rows('expenses')[0]).toMatchObject({ amount: 950, event_id: 'old' });
});

test('editing a shop-tab purchase keeps it on the tab and the tab’s Bought rises', async ({
  page,
}) => {
  sb.rows('credit_tabs').push(tab());
  sb.rows('expenses').push(spend('Tap', { amount: 1850, tab_id: 'tab-1' }));
  await signIn(page);
  const sheet = await openEdit(page, 'Tap');
  await expect(sheet.getByLabel('Paid from')).toHaveValue('tab:tab-1');
  await sheet.getByLabel('Amount (₹)').fill('2000');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => sb.rows('expenses')[0]).toMatchObject({ amount: 2000, tab_id: 'tab-1' });
  expect(sb.rows('expenses')[0]!.paid_with ?? null).toBeNull();
  await page.goto('/spend/tabs/tab-1');
  await expect(page.getByTestId('tab-bought')).toContainText('₹2,000');
});

test('editing a card purchase keeps the card', async ({ page }) => {
  sb.rows('debts').push({
    id: 'card-1',
    user_id: uid,
    type: 'card',
    name: 'HDFC card',
    lender: null,
    balance: 12000,
    original_amount: 12000,
    interest_rate: 42,
    credit_limit: 200000,
    min_due: 600,
    due_day: 5,
    statement_day: null,
    last_bill_on: null,
    closed: false,
    is_sample: false,
    created_at: '2026-01-01T00:00:00Z',
  });
  sb.rows('expenses').push(spend('Shoes', { amount: 3000, paid_with: 'card-1' }));
  await signIn(page);
  const sheet = await openEdit(page, 'Shoes');
  await expect(sheet.getByLabel('Paid from')).toHaveValue('card-1');
  await sheet.getByLabel('Describe it *').fill('Shoes (blue)');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet).toBeHidden();
  await expect
    .poll(() => sb.rows('expenses')[0])
    .toMatchObject({ note: 'Shoes (blue)', paid_with: 'card-1' });
});

test('Edit spend ends with Save changes and a Delete link under it, no Cancel', async ({
  page,
}) => {
  sb.rows('expenses').push(spend('Taxi'));
  await signIn(page);
  const sheet = await openEdit(page, 'Taxi');
  // The buttons after the last category chip, in DOM order.
  const after = await sheet.evaluate((el) => {
    const btns = [...el.querySelectorAll('button')];
    const last = btns.map((b) => b.hasAttribute('aria-pressed')).lastIndexOf(true);
    return btns.slice(last + 1).map((b) => b.textContent?.trim());
  });
  expect(after).toEqual(['Save changes', 'Delete']);
  await expect(sheet.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(sheet.getByRole('button', { name: 'Tap again to delete' })).toBeVisible();
  expect(sb.rows('expenses')).toHaveLength(1);
  await sheet.getByRole('button', { name: 'Tap again to delete' }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => sb.rows('expenses').length).toBe(0);
  await expect(page.getByText('Expense deleted')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => sb.rows('expenses').length).toBe(1);
});

test('Add an expense and Edit spend show the same fields in the same order', async ({ page }) => {
  sb.rows('expenses').push(spend('Taxi', { category: 'bills' }));
  await signIn(page);
  const labels = (el: Element) =>
    [...el.querySelectorAll('form label > span:first-child')].map((x) => x.textContent?.trim());
  const sheet = await openEdit(page, 'Taxi');
  const edit = await sheet.evaluate(labels);
  expect(edit).toEqual(['Amount (₹)', 'Paid from', 'Date', 'Note (optional)', 'Event (optional)']);
  await sheet.getByRole('button', { name: 'Close' }).click();
  // The evening reminder's link opens Add an expense.
  await page.goto('/spend?add=today');
  const add = page.getByRole('dialog', { name: 'Add an expense' });
  await expect(add).toBeVisible();
  expect(await add.evaluate(labels)).toEqual(edit);
  await expect(add.getByRole('button', { name: 'Save changes' })).toHaveCount(0);
  await add.getByLabel('Amount (₹)').fill('120');
  await add.getByRole('button', { name: 'Groceries' }).click();
  await expect.poll(() => sb.rows('expenses').length).toBe(2);
});

test('a waiting spend can be edited, and its × still removes it', async ({ page, context }) => {
  await signIn(page);
  await page.goto('/spend');
  await expect(page.getByTestId('spend-pills')).toBeVisible();
  await context.setOffline(true);
  await openAdd(page);
  await page.getByLabel('Amount (₹)').fill('250');
  await page.getByRole('button', { name: 'Groceries' }).click();
  const row = page.locator('[data-testid="spend-list"] li');
  await expect(row.getByText('Waiting to sync')).toBeVisible();
  await row.getByText('Groceries').click();
  const sheet = page.getByRole('dialog', { name: 'Edit spend' });
  await sheet.getByLabel('Amount (₹)').fill('300');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet).toBeHidden();
  await expect(row).toContainText('₹300');
  await row.getByRole('button', { name: /^Delete/ }).click();
  await expect(page.locator('[data-testid="spend-list"] li')).toHaveCount(0);
});

test('linking a spend to a closed event it is not in: the change couldn’t sync', async ({
  page,
}) => {
  sb.rows('spend_events').push(event('goa', 'Goa trip'));
  sb.rows('expenses').push(spend('Taxi'));
  await signIn(page);
  const sheet = await openEdit(page, 'Taxi');
  await sheet.getByLabel('Event (optional)').selectOption({ label: 'Goa trip' });
  // The event is closed (elsewhere) while Edit is open.
  sb.rows('spend_events')[0]!.closed_at = '2026-12-20T00:00:00Z';
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText("Couldn't sync: Taxi")).toBeVisible();
  await expect(page.locator('[data-testid="spend-list"] li', { hasText: 'Taxi' })).toContainText(
    "Couldn't sync",
  );
  expect(sb.rows('expenses')[0]!.event_id ?? null).toBeNull();
  // The row shows a tag (not a link inside its button); the banner opens the list, which says why.
  await expect(
    page.locator('[data-testid="spend-list"] li', { hasText: 'Taxi' }).getByRole('link'),
  ).toHaveCount(0);
  await page.getByRole('link', { name: "1 change couldn't sync. Review" }).click();
  await expect(page).toHaveURL(/\/sync$/);
  await expect(
    page.getByText('Not saved: This event is closed. Reopen it to add spends.'),
  ).toBeVisible();
});

async function deleteFromEdit(page: Page, note: string) {
  const sheet = await openEdit(page, note);
  await sheet.getByRole('button', { name: 'Delete', exact: true }).click();
  await sheet.getByRole('button', { name: 'Tap again to delete' }).click();
  await expect(sheet).toBeHidden();
}

test('Undo after deleting a spend in a closed event brings it back in the event', async ({
  page,
}) => {
  sb.rows('spend_events').push(event('old', 'Onam 2026', { closed_at: '2026-09-07T00:00:00Z' }));
  sb.rows('expenses').push(spend('Sadya', { amount: 900, event_id: 'old' }));
  await signIn(page);
  await deleteFromEdit(page, 'Sadya');
  await expect.poll(() => sb.rows('expenses').length).toBe(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => sb.rows('expenses').length).toBe(1);
  expect(sb.rows('expenses')[0]).toMatchObject({ id: 'Sadya', event_id: 'old', amount: 900 });
  await page.goto('/spend/events/old');
  await expect(page.getByText('Sadya')).toBeVisible();
  await expect(page.getByText('₹900').first()).toBeVisible();
});

test('Undo after deleting a purchase on a closed tab brings it back on the tab', async ({
  page,
}) => {
  sb.rows('credit_tabs').push(tab({ closed_at: '2026-12-10T00:00:00Z' }));
  sb.rows('expenses').push(spend('Tap', { amount: 1850, tab_id: 'tab-1' }));
  await signIn(page);
  await deleteFromEdit(page, 'Tap');
  await expect.poll(() => sb.rows('expenses').length).toBe(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => sb.rows('expenses').length).toBe(1);
  expect(sb.rows('expenses')[0]).toMatchObject({ id: 'Tap', tab_id: 'tab-1' });
  await expect(page.getByText('This tab is closed.')).toHaveCount(0);
  await page.goto('/spend/tabs/tab-1');
  await expect(page.getByTestId('tab-bought')).toContainText('₹1,850');
});

test('Undo tapped twice makes one spend', async ({ page }) => {
  sb.rows('expenses').push(spend('Taxi'));
  await signIn(page);
  await deleteFromEdit(page, 'Taxi');
  await expect.poll(() => sb.rows('expenses').length).toBe(0);
  await page.getByRole('button', { name: 'Undo' }).evaluate((el: HTMLElement) => {
    el.click();
    el.click();
  });
  await expect.poll(() => sb.rows('expenses').length).toBe(1);
  await page.goto('/spend');
  await expect(page.locator('[data-testid="spend-list"] li', { hasText: 'Taxi' })).toHaveCount(1);
  expect(sb.rows('expenses')).toHaveLength(1);
});
