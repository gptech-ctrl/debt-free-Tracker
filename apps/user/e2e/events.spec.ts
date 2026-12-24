import { openAdd } from './redesign-helpers';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';
import { expectFits } from './fits';

/** Events: the Spend page section and the event sheet (create, validate, budget bar, closed, limit). */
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

const event = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  user_id: uid,
  name: id,
  kind: 'travel',
  start_date: '2026-12-12',
  end_date: null,
  budget: null,
  notes: null,
  closed_at: null,
  created_at: '2026-12-12T00:00:00Z',
  ...over,
});
const spend = (id: string, amount: number, eventId: string) => ({
  id,
  user_id: uid,
  amount,
  jar: 'wants',
  category: 'other',
  note: id,
  spent_on: '2026-12-13',
  paid_with: null,
  tab_id: null,
  event_id: eventId,
  created_at: '2026-12-13T00:00:00Z',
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

test('no events yet: the section says what events are for', async ({ page }) => {
  await signIn(page);
  await page.goto('/spend#events');
  const section = page.getByRole('region', { name: 'Events' });
  await expect(
    section.getByText('No events yet. Group spends for a hospital visit, trip or wedding.'),
  ).toBeVisible();
});

test('More › Events lands on Spend with the Events section in view', async ({ page }) => {
  await signIn(page);
  await page.goto('/more');
  await page
    .getByRole('region', { name: 'More' })
    .getByRole('button', { name: /^Events/ })
    .click();
  await expect(page).toHaveURL(/\/spend#events$/);
  await expect(page.locator('#events')).toBeInViewport();
});

test('create an event: name, type, budget', async ({ page }) => {
  await signIn(page);
  await page.goto('/spend#events');
  const section = page.getByRole('region', { name: 'Events' });
  await section.getByRole('button', { name: '+ New event' }).click();
  const sheet = page.getByRole('dialog', { name: 'New event' });
  await expectFits(sheet);
  const chips = sheet.getByRole('group', { name: 'Type' }).getByRole('button');
  await expect(chips).toHaveText([
    'Travel',
    'Medical',
    'Wedding',
    'Festival',
    'Home repair',
    'Education',
    'Others',
  ]);
  await sheet.getByLabel('Name *').fill('Goa trip');
  await sheet.getByRole('button', { name: 'Travel' }).click();
  await sheet.getByLabel('Budget (optional)').fill('40000');
  await sheet.getByRole('button', { name: 'Create event' }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => sb.rows('spend_events').length).toBe(1);
  const row = sb.rows('spend_events')[0]!;
  expect(row).toMatchObject({ name: 'Goa trip', kind: 'travel', budget: 40000 });
  const card = section.getByRole('link', { name: /Goa trip/ });
  await expect(card).toContainText('₹0');
  await expect(card).toContainText('Budget ₹40,000');
});

test('validation: blank name, end before start, negative budget save nothing', async ({ page }) => {
  await signIn(page);
  await page.goto('/spend#events');
  await page.getByRole('button', { name: '+ New event' }).click();
  const sheet = page.getByRole('dialog', { name: 'New event' });
  await sheet.getByRole('button', { name: 'Create event' }).click();
  await expect(sheet.getByText('Enter a name for the event.')).toBeVisible();

  await sheet.getByLabel('Name *').fill('Trip');
  await sheet.getByLabel('Starts *').fill('');
  await sheet.getByRole('button', { name: 'Create event' }).click();
  await expect(sheet.getByText('Pick a start date.')).toBeVisible();
  await sheet.getByLabel('Starts *').fill('2026-12-12');
  await sheet.getByLabel('Ends (optional)').fill('2026-12-10');
  await sheet.getByRole('button', { name: 'Create event' }).click();
  await expect(sheet.getByText('The end date can’t be before the start date.')).toBeVisible();

  await sheet.getByLabel('Ends (optional)').fill('');
  await sheet.getByLabel('Budget (optional)').fill('-5');
  await sheet.getByRole('button', { name: 'Create event' }).click();
  await expect(sheet.getByText('Enter a budget of 0 or more, or leave it empty.')).toBeVisible();
  expect(sb.rows('spend_events')).toHaveLength(0);
});

test('budget bar: caution with what is left, over in red with what is over', async ({ page }) => {
  sb.rows('spend_events').push(
    event('Goa trip', { budget: 40000 }),
    event('Amma hospital', { budget: 45000 }),
  );
  sb.rows('expenses').push(
    spend('a', 34000, 'Goa trip'),
    spend('b', 30000, 'Amma hospital'),
    spend('c', 18200, 'Amma hospital'),
  );
  await signIn(page);
  await page.goto('/spend#events');
  const goa = page.locator('[data-event="Goa trip"]');
  await expect(goa).toContainText('₹6,000 left');
  await expect(goa.getByRole('meter')).toHaveAttribute('aria-valuenow', '85');
  await expect(goa.getByRole('meter').locator('i')).toHaveClass(/caution/);
  const amma = page.locator('[data-event="Amma hospital"]');
  await expect(amma).toContainText('₹3,200 over');
  await expect(amma.getByRole('meter').locator('i')).toHaveClass(/high/);
});

test('an event with no budget or a budget of 0 shows no bar', async ({ page }) => {
  sb.rows('spend_events').push(event('Free', {}), event('Zero', { budget: 0 }));
  sb.rows('expenses').push(spend('a', 500, 'Free'), spend('b', 700, 'Zero'));
  await signIn(page);
  await page.goto('/spend#events');
  await expect(page.locator('[data-event="Free"]')).toContainText('₹500');
  await expect(page.locator('[data-event="Zero"]')).toContainText('₹700');
  await expect(page.locator('#events').getByRole('meter')).toHaveCount(0);
});

test('a closed event is folded under "1 closed event" with a Closed tag', async ({ page }) => {
  sb.rows('spend_events').push(event('Onam 2026', { closed_at: '2026-09-07T00:00:00Z' }));
  await signIn(page);
  await page.goto('/spend#events');
  const section = page.getByRole('region', { name: 'Events' });
  await section.getByText('1 closed event').click();
  const card = section.getByRole('link', { name: /Onam 2026/ });
  await expect(card).toContainText('Closed');
});

test('at 50 open events, creating one says the limit is reached', async ({ page }) => {
  for (let i = 0; i < 50; i++) sb.rows('spend_events').push(event(`E${i}`));
  await signIn(page);
  await page.goto('/spend#events');
  await page.getByRole('button', { name: '+ New event' }).click();
  const sheet = page.getByRole('dialog', { name: 'New event' });
  await sheet.getByLabel('Name *').fill('One too many');
  await sheet.getByRole('button', { name: 'Travel' }).click();
  await sheet.getByRole('button', { name: 'Create event' }).click();
  await expect(page.getByText('You can keep up to 50 events open. Close one first.')).toBeVisible();
  expect(sb.rows('spend_events')).toHaveLength(50);
});

test('offline: a new event saves at once, waits on the phone, and syncs later', async ({
  page,
  context,
}) => {
  await signIn(page);
  await page.goto('/spend#events');
  await page.getByRole('button', { name: '+ New event' }).click();
  const sheet = page.getByRole('dialog', { name: 'New event' });
  await sheet.getByLabel('Name *').fill('Offline trip');
  await sheet.getByRole('button', { name: 'Travel' }).click();
  await context.setOffline(true);
  await sheet.getByRole('button', { name: 'Create event' }).click();
  await expect(sheet).toBeHidden();
  const card = page.getByRole('link', { name: /Offline trip/ });
  await expect(card.getByText('Waiting to sync')).toBeVisible();
  expect(sb.rows('spend_events')).toHaveLength(0);
  await context.setOffline(false);
  await expect(card.getByText('Waiting to sync')).toHaveCount(0);
  expect(sb.rows('spend_events')).toHaveLength(1);
  expect(sb.rows('spend_events')[0]).toMatchObject({ name: 'Offline trip' });
});

// ------------------------------------------------------------------ event page and exports

const CARD = 'card-hdfc';
const GOA_ID = 'goa-trip';
/** [date, note, amount, category, jar, paid from card?] */
const GOA: [string, string, number, string, string, boolean][] = [
  ['2026-12-12', 'Flights', 14200, 'petrol', 'needs', true],
  ['2026-12-12', 'Taxi to airport', 850, 'petrol', 'needs', false],
  ['2026-12-13', 'Hotel, 3 nights', 9600, 'fun', 'wants', true],
  ['2026-12-13', "Dinner at Britto's", 2300, 'eat_out', 'wants', true],
  ['2026-12-14', 'Scooter rent', 1200, 'petrol', 'needs', false],
  ['2026-12-14', 'Fuel', 400, 'petrol', 'needs', false],
  ['2026-12-15', 'Cashew and feni gifts', 1850, 'shopping', 'wants', false],
  ['2026-12-15', 'Lunch at Panjim', 1050, 'eat_out', 'wants', true],
  ['2026-12-16', 'Beach shack lunch', 1000, 'eat_out', 'wants', false],
];

function seedGoa(over: Record<string, unknown> = {}) {
  sb.rows('debts').push({
    id: CARD,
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
  sb.rows('spend_events').push(
    event(GOA_ID, { name: 'Goa trip', end_date: '2026-12-16', budget: 40000, ...over }),
  );
  GOA.forEach(([date, note, amount, category, jar, card], i) =>
    sb.rows('expenses').push({
      ...spend(`g${i}`, amount, GOA_ID),
      spent_on: date,
      note,
      category,
      jar,
      paid_with: card ? CARD : null,
    }),
  );
}

test('event page: header, KPIs, categories, paid from, spends', async ({ page }) => {
  seedGoa();
  await signIn(page);
  await page.goto(`/spend/events/${GOA_ID}`);
  await expect(page.getByRole('heading', { name: 'Goa trip' })).toBeVisible();
  await expect(page.getByText('Travel · 12 – 16 Dec 2026 · 9 spends')).toBeVisible();
  await expect(page.getByTestId('event-spent')).toContainText('₹32,450');
  await expect(page.getByTestId('event-budget')).toContainText('₹40,000');
  await expect(page.getByTestId('event-left')).toContainText('₹7,550');
  await expect(page.getByRole('meter', { name: 'Budget used' })).toBeVisible();
  const section = (name: string) =>
    page.locator('section').filter({ has: page.getByRole('heading', { name, exact: true }) });
  const cats = section('By category');
  await expect(cats.getByRole('listitem').first()).toContainText('Petrol & travel');
  await expect(cats.getByRole('listitem').first()).toContainText('₹16,650');
  const paid = section('Paid from');
  await expect(paid.getByRole('listitem').first()).toContainText('HDFC card');
  await expect(paid.getByRole('listitem').first()).toContainText('₹27,150');
  const rows = page.getByRole('list', { name: 'Spends' }).getByRole('listitem');
  await expect(rows).toHaveCount(9);
  await expect(rows.first()).toContainText('Beach shack lunch');
  await expect(rows.last()).toContainText('Flights');
  await expectFits(page.locator('main'));
});

test('an event with no budget shows Spent and Spends only, with no meter', async ({ page }) => {
  seedGoa({ budget: null });
  await signIn(page);
  await page.goto(`/spend/events/${GOA_ID}`);
  await expect(page.getByTestId('event-spent')).toContainText('₹32,450');
  await expect(page.getByTestId('event-count')).toContainText('9');
  await expect(page.getByTestId('event-budget')).toHaveCount(0);
  await expect(page.getByTestId('event-left')).toHaveCount(0);
  await expect(page.getByRole('meter')).toHaveCount(0);
});

test('+ Add spend saves onto the event and into the month total', async ({ page }) => {
  seedGoa();
  await signIn(page);
  await page.goto('/spend');
  await expect(page.getByText(/Total ₹32,450/)).toBeVisible();
  await page.getByTestId('spend-pills').getByRole('button', { name: 'Events' }).click();
  await page.getByRole('link', { name: /Goa trip/ }).click();
  await page.getByRole('button', { name: '+ Add spend' }).click();
  const add = page.getByRole('dialog', { name: 'Add an expense' });
  await add.getByLabel('Amount (₹)').fill('500');
  await add.getByRole('button', { name: 'Eating out' }).click();
  await expect(add).toBeHidden();
  await expect(page.getByTestId('event-spent')).toContainText('₹32,950');
  await expect(page.getByRole('list', { name: 'Spends' }).getByRole('listitem')).toHaveCount(10);
  await expect.poll(() => sb.rows('expenses').find((r) => r.amount === 500)?.event_id).toBe(GOA_ID);
  await page.getByRole('link', { name: 'Back to Spending' }).click();
  await page.getByTestId('hero').getByRole('link', { name: 'Spending' }).click();
  await expect(page.getByText(/Total ₹32,950/)).toBeVisible();
});

test('close hides + Add spend and shows Closed; reopen brings it back', async ({ page }) => {
  seedGoa();
  await signIn(page);
  await page.goto(`/spend/events/${GOA_ID}`);
  await page.getByRole('button', { name: 'Close event' }).click();
  await expect(page.getByText('Closed', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '+ Add spend' })).toHaveCount(0);
  await expect.poll(() => sb.rows('spend_events')[0]!.closed_at).toBeTruthy();
  await page.getByRole('button', { name: 'Reopen event' }).click();
  await expect(page.getByRole('button', { name: '+ Add spend' })).toBeVisible();
  await expect(page.getByText('Closed', { exact: true })).toHaveCount(0);
});

test('Edit renames the event and the header follows', async ({ page }) => {
  seedGoa();
  await signIn(page);
  await page.goto(`/spend/events/${GOA_ID}`);
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Edit event' });
  await sheet.getByLabel('Name *').fill('Goa and Gokarna');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Goa and Gokarna' })).toBeVisible();
  await expect.poll(() => sb.rows('spend_events')[0]!.name).toBe('Goa and Gokarna');
});

test('Delete event (two taps) goes back to Spend; the spends stay in the month', async ({
  page,
}) => {
  seedGoa();
  await signIn(page);
  await page.goto(`/spend/events/${GOA_ID}`);
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Edit event' });
  await sheet.getByRole('button', { name: 'Delete', exact: true }).click();
  await sheet.getByRole('button', { name: 'Tap again to delete' }).click();
  await expect(page).toHaveURL(/\/spend$/);
  await expect(page.getByText('Event deleted; spends kept')).toBeVisible();
  await expect.poll(() => sb.rows('spend_events').length).toBe(0);
  expect(sb.rows('expenses')).toHaveLength(9);
  expect(sb.rows('expenses').every((r) => r.event_id == null)).toBe(true);
  await expect(page.getByText(/Total ₹32,450/)).toBeVisible();
});

test('event sheet has no Cancel; Edit shows Save changes and the delete note above Delete', async ({
  page,
}) => {
  seedGoa();
  await signIn(page);
  await page.goto('/spend#events');
  await page
    .getByRole('region', { name: 'Events' })
    .getByRole('button', { name: '+ New event' })
    .click();
  const add = page.getByRole('dialog', { name: 'New event' });
  await expect(add.getByRole('button', { name: 'Create event' })).toBeVisible();
  await expect(add.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
  await expect(add.getByRole('button', { name: 'Delete', exact: true })).toHaveCount(0);
  await add.getByRole('button', { name: 'Close' }).click();
  await page.goto(`/spend/events/${GOA_ID}`);
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Edit event' });
  await expect(sheet.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
  const tail = await sheet.evaluate((el) => {
    const form = el.querySelector('form')!;
    const kids = [...form.querySelectorAll('button, small')];
    return kids.slice(-3).map((x) => x.textContent?.trim());
  });
  expect(tail).toEqual([
    'Save changes',
    'Deleting an event keeps its spends as ordinary spends.',
    'Delete',
  ]);
});

test('an unknown event shows the not-found state', async ({ page }) => {
  seedGoa();
  await signIn(page);
  await page.goto('/spend/events/00000000-0000-4000-8000-000000000000');
  await expect(page.getByText('This event was not found. It may have been deleted.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Back to Spending' })).toBeVisible();
});

test('CSV and PDF download as event-goa-trip-*', async ({ page }) => {
  seedGoa();
  await signIn(page);
  await page.goto(`/spend/events/${GOA_ID}`);
  const csvDl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'CSV', exact: true }).click();
  const csv = await csvDl;
  expect(csv.suggestedFilename()).toMatch(/^event-goa-trip-\d{4}-\d{2}-\d{2}\.csv$/);
  const lines = readFileSync(await csv.path(), 'utf8')
    .replace(/^\ufeff/, '')
    .trim()
    .split('\r\n');
  expect(lines).toHaveLength(11);
  expect(lines[0]).toBe('Date,Note,Category,Jar,Paid from,Amount');
  expect(lines[1]).toBe('2026-12-16,Beach shack lunch,Eating out,Wants,Savings / bank,1000');
  expect(lines[10]).toBe('Total,,,,,32450');

  const pdfDl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'PDF', exact: true }).click();
  const pdf = await pdfDl;
  expect(pdf.suggestedFilename()).toMatch(/^event-goa-trip-\d{4}-\d{2}-\d{2}\.pdf$/);
  const bytes = readFileSync(await pdf.path(), 'latin1');
  expect(bytes.startsWith('%PDF-')).toBe(true);
  expect(bytes.match(/\/Type \/Page\b/g)).toHaveLength(1);
});

test('an event with a budget of 0 shows Spent and Spends only, with no meter', async ({ page }) => {
  seedGoa({ budget: 0 });
  await signIn(page);
  await page.goto(`/spend/events/${GOA_ID}`);
  await expect(page.getByTestId('event-spent')).toContainText('₹32,450');
  await expect(page.getByTestId('event-count')).toContainText('9');
  await expect(page.getByTestId('event-budget')).toHaveCount(0);
  await expect(page.getByTestId('event-left')).toHaveCount(0);
  await expect(page.getByRole('meter')).toHaveCount(0);
});

test("someone else's event shows the not-found state", async ({ page }) => {
  const other = sb.addUser({ email: 'ravi@example.com', password: PW, fullName: 'Ravi' }).id;
  sb.rows('spend_events').push(event('theirs', { user_id: other, name: 'Secret trip' }));
  sb.rows('expenses').push({ ...spend('t1', 999, 'theirs'), user_id: other });
  await signIn(page);
  await page.goto('/spend/events/theirs');
  await expect(page.getByText('This event was not found. It may have been deleted.')).toBeVisible();
  await expect(page.getByText('Secret trip')).toHaveCount(0);
  await expect(page.getByText('₹999')).toHaveCount(0);
});

test('Add an expense: Event field lists None, open events and + New event, and saves the link', async ({
  page,
}) => {
  sb.rows('spend_events').push(
    event('goa', { name: 'Goa trip' }),
    event('old', { name: 'Onam 2026', closed_at: '2026-09-07T00:00:00Z' }),
  );
  await signIn(page);
  await page.goto('/spend');
  await openAdd(page);
  const form = page.getByRole('dialog', { name: 'Add an expense' });
  const field = form.getByLabel('Event (optional)');
  // A closed event is not offered on a new spend.
  await expect(field.locator('option')).toHaveText(['None', 'Goa trip', '+ New event…']);
  await form.getByLabel('Amount (₹)').first().fill('850');
  await field.selectOption({ label: 'Goa trip' });
  await form.getByRole('button', { name: 'Eating out' }).first().click();
  await expect(page.getByText(/Saved ₹850 to Eating out · Goa trip/)).toBeVisible();
  await expect.poll(() => sb.rows('expenses').length).toBe(1);
  expect(sb.rows('expenses')[0]).toMatchObject({ amount: 850, event_id: 'goa' });
  // The sheet closes after saving; the next one starts afresh (see the test below).
  await expect(form).toBeHidden();
});

test('the + sheet starts with None again after it is closed and reopened', async ({ page }) => {
  sb.rows('spend_events').push(event('goa', { name: 'Goa trip' }));
  await signIn(page);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page
    .getByRole('button', { name: /Expense/ })
    .first()
    .click();
  let sheet = page.getByRole('dialog', { name: 'Add an expense' });
  await sheet.getByLabel('Event (optional)').selectOption({ label: 'Goa trip' });
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page
    .getByRole('button', { name: /Expense/ })
    .first()
    .click();
  sheet = page.getByRole('dialog', { name: 'Add an expense' });
  await expect(sheet.getByLabel('Event (optional)')).toHaveValue('');
});

test('+ New event… on Add an expense creates the event and picks it', async ({ page }) => {
  await signIn(page);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page
    .getByRole('button', { name: /Expense/ })
    .first()
    .click();
  const sheet = page.getByRole('dialog', { name: 'Add an expense' });
  await sheet.getByLabel('Event (optional)').selectOption({ label: '+ New event…' });
  const ev = page.getByRole('dialog', { name: 'New event' });
  await ev.getByLabel('Name *').fill('Cousin wedding');
  await ev.getByRole('button', { name: 'Travel' }).click();
  await ev.getByRole('button', { name: 'Create event' }).click();
  await expect(ev).toBeHidden();
  await expect.poll(() => sb.rows('spend_events').length).toBe(1);
  const made = sb.rows('spend_events')[0]!;
  await expect(sheet.getByLabel('Event (optional)')).toHaveValue(String(made.id));
});

test('Esc in + New event… closes only that sheet and keeps the typed amount', async ({ page }) => {
  await signIn(page);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page
    .getByRole('button', { name: /Expense/ })
    .first()
    .click();
  const sheet = page.getByRole('dialog', { name: 'Add an expense' });
  await sheet.getByLabel('Amount (₹)').fill('425');
  await sheet.getByLabel('Event (optional)').selectOption({ label: '+ New event…' });
  const ev = page.getByRole('dialog', { name: 'New event' });
  await expect(ev).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(ev).toBeHidden();
  await expect(sheet).toBeVisible();
  await expect(sheet.getByLabel('Amount (₹)')).toHaveValue('425');
});

test('+ Add spend on an event page preselects that event; a closed event is not offered', async ({
  page,
}) => {
  seedGoa();
  sb.rows('spend_events').push(
    event('old', { name: 'Onam 2026', closed_at: '2026-09-07T00:00:00Z' }),
  );
  await signIn(page);
  await page.goto(`/spend/events/${GOA_ID}`);
  await page.getByRole('button', { name: '+ Add spend' }).click();
  const add = page.getByRole('dialog', { name: 'Add an expense' });
  const field = add.getByLabel('Event (optional)');
  await expect(field).toHaveValue(GOA_ID);
  await expect(field.locator('option')).toHaveText(['None', 'Goa trip', '+ New event…']);
});

test('offline: a spend with an event queues, then syncs and shows on the event page', async ({
  page,
  context,
}) => {
  sb.rows('spend_events').push(event('goa', { name: 'Goa trip' }));
  await signIn(page);
  await page.goto('/spend');
  await expect(page.getByTestId('spend-pills')).toBeVisible();
  await context.setOffline(true);
  await openAdd(page);
  await page.getByLabel('Amount (₹)').fill('300');
  await page.getByLabel('Event (optional)').selectOption({ label: 'Goa trip' });
  await page.getByRole('button', { name: 'Groceries' }).click();
  await expect(page.getByText(/Saved ₹300 to Groceries · Goa trip/)).toBeVisible();
  expect(sb.rows('expenses')).toHaveLength(0);
  await context.setOffline(false);
  await expect(page.getByText('Synced 1 changes.')).toBeVisible();
  expect(sb.rows('expenses')[0]).toMatchObject({ amount: 300, event_id: 'goa' });
  await page.getByTestId('spend-pills').getByRole('button', { name: 'Events' }).click();
  await page.getByRole('link', { name: /Goa trip/ }).click();
  await expect(page.getByTestId('event-spent')).toContainText('₹300');
});
