import { allDebts, openAdd, openMore } from './redesign-helpers';
import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

/** Offline-first sync: every save shows at once, waits on the phone, and lands once. */
const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;

function addUser(email: string, fullName: string): string {
  const u = sb.addUser({ email, password: PW, fullName });
  sb.rows('user_settings').push({
    user_id: u.id,
    strategy: 'avalanche',
    extra_monthly: 0,
    budget: { income: 30000, preset: 'jars', salary_day: 1 },
    retirement: {},
    npv: {},
    habits: {},
    reminders: {},
    last_savings_tab: null,
  });
  return u.id;
}

async function signIn(page: Page, email = 'asha@example.com') {
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
}

async function signOut(page: Page) {
  await page.goto('/more');
  const out = page.getByRole('region', { name: 'More' }).getByRole('button', { name: 'Sign out' });
  await out.click();
  // With changes waiting, the first tap says they stay on this phone; the second signs out.
  const warn = page.getByText(/(change hasn't|changes haven't) synced/);
  await expect(warn.or(page.getByLabel('Email or mobile number'))).toBeVisible();
  if (await warn.isVisible()) await out.click();
  await expect(page).toHaveURL(/\/signin$/);
}

async function openSpend(page: Page) {
  await page.goto('/spend');
  await expect(page.getByTestId('spend-pills')).toBeVisible();
}

/** Log ₹`amount` of tea on the Spend page's form. */
async function addTea(page: Page, amount = '120') {
  await openAdd(page);
  await page.getByLabel('Amount (₹)').fill(amount);
  await page.getByRole('button', { name: 'Tea & snacks' }).click();
}

/**
 * Loads a screen's code while online, then comes back to Spend inside the app. The service
 * worker keeps it for offline use in the real app; these tests block the service worker.
 */
async function loadScreen(page: Page, path: string) {
  await page.goto(path);
  await page.getByRole('link', { name: 'Back to Spending' }).first().click();
  await expect(page.getByTestId('hero')).toBeVisible();
}

const rows = (page: Page) => page.locator('[data-testid="spend-list"] li');
const tags = (page: Page) => page.locator('main').getByText('Waiting to sync', { exact: true });
const tag = (page: Page) => rows(page).getByText('Waiting to sync');
const banner = (page: Page) => page.getByRole('status').filter({ hasText: "You're offline" });
const posts = () => sb.calls.filter((c) => c.path.startsWith('POST /rest/v1/expenses')).length;
const isSpends = (url: URL) => url.pathname.endsWith('/rest/v1/expenses');

/** Holds every spend insert until `release()`; `sent()` counts those made so far. */
async function holdInserts(page: Page) {
  let release = () => {};
  let n = 0;
  const held = new Promise<void>((ok) => (release = ok));
  await page.route(isSpends, async (route) => {
    if (route.request().method() === 'POST') {
      n++;
      await held;
    }
    await route.fallback().catch(() => {}); // a request from before a reload is gone
  });
  return { release, sent: () => n };
}

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
  addUser('asha@example.com', 'Asha Menon');
});

test('a spend saves instantly offline with Waiting to sync, then lands once', async ({
  page,
  context,
}) => {
  await signIn(page);
  await openSpend(page);
  await context.setOffline(true);
  await addTea(page);
  await expect(tag(page)).toBeAttached({ timeout: 500 });
  await expect(rows(page)).toContainText('₹120');
  await expect(tag(page)).toBeVisible();
  await expect(banner(page)).toContainText('1 change waiting to sync.');
  expect(sb.rows('expenses')).toHaveLength(0);

  await context.setOffline(false);
  await expect(tag(page)).toHaveCount(0);
  await expect(banner(page)).toHaveCount(0);
  expect(sb.rows('expenses')).toHaveLength(1);
  expect(sb.rows('expenses')[0]).toMatchObject({ amount: 120, category: 'tea' });
});

test('slow network: the sheet closes at once and the tag clears later', async ({ page }) => {
  await signIn(page);
  await openSpend(page);
  sb.delayMs = 3000;
  await page.getByRole('button', { name: 'Add an expense', exact: true }).last().click();
  const sheet = page.getByRole('dialog', { name: 'Add an expense' });
  await sheet.getByLabel('Amount (₹)').fill('120');
  await sheet.getByRole('button', { name: 'Tea & snacks' }).click();
  await expect(sheet).toBeHidden({ timeout: 500 });
  await expect(tag(page)).toBeVisible();
  await expect(tag(page)).toHaveCount(0, { timeout: 6000 });
  expect(sb.rows('expenses')).toHaveLength(1);
});

test('edit and delete offline sync in order', async ({ page, context }) => {
  await signIn(page);
  await openSpend(page);
  await context.setOffline(true);
  await addTea(page);
  await rows(page).getByText('Tea & snacks').click();
  const edit = page.getByRole('dialog', { name: 'Edit spend' });
  await edit.getByLabel('Amount (₹)').fill('150');
  await edit.getByRole('button', { name: 'Save changes' }).click();
  await expect(edit).toBeHidden();
  await expect(rows(page)).toContainText('₹150');
  await rows(page)
    .getByRole('button', { name: /^Delete/ })
    .click();
  await expect(rows(page)).toHaveCount(0);
  await expect(banner(page)).toContainText('3 changes waiting to sync.');

  await context.setOffline(false);
  await expect(page.getByText('Synced 3 changes.')).toBeVisible();
  expect(sb.rows('expenses')).toHaveLength(0);
  await expect(page.getByText(/Couldn't sync/)).toHaveCount(0);
});

test('saved offline, then the app reloads mid-send: still waiting, and lands once', async ({
  page,
  context,
}) => {
  await signIn(page);
  await openSpend(page);
  await context.setOffline(true);
  await addTea(page);
  await expect(tag(page)).toBeAttached();
  const { release, sent } = await holdInserts(page);
  await context.setOffline(false);
  await expect.poll(sent).toBe(1); // the send is under way when the app closes

  await page.reload();
  await expect(tag(page)).toBeVisible();
  release();
  await expect(tag(page)).toHaveCount(0);
  expect(sb.rows('expenses')).toHaveLength(1);
});

test('old outbox spends are migrated', async ({ page }) => {
  await signIn(page);
  const uid = sb.users[0]!.id;
  const item = {
    id: '30000000-0000-4000-8000-000000000001',
    amount: 99,
    jar: 'wants',
    category: 'shopping',
    note: '',
    spentOn: new Date().toISOString().slice(0, 10),
    paidWith: null,
  };
  await page.evaluate(
    ([uid, it]) => localStorage.setItem(`dft.outbox.${uid}`, JSON.stringify([it])),
    [uid, item] as const,
  );
  const { release } = await holdInserts(page);
  await openSpend(page);
  await expect(rows(page)).toContainText('₹99');
  await expect(tag(page)).toBeVisible();
  expect(await page.evaluate((uid) => localStorage.getItem(`dft.outbox.${uid}`), uid)).toBeNull();
  release();
  await expect(tag(page)).toHaveCount(0);
  expect(sb.rows('expenses')).toMatchObject([{ id: item.id, amount: 99 }]);
});

test('another user never sends my queue', async ({ page, context }) => {
  const asha = sb.users[0]!.id;
  addUser('ben@example.com', 'Ben Thomas');
  await signIn(page);
  await openSpend(page);
  await context.setOffline(true);
  await addTea(page);
  await expect(tag(page)).toBeAttached();
  // Asha's spend can't get through while she signs out.
  await page.route(isSpends, (route) =>
    route.request().method() === 'POST' ? route.abort() : route.fallback(),
  );
  await context.setOffline(false);
  await signOut(page);

  await signIn(page, 'ben@example.com');
  await page.unroute(isSpends);
  await openSpend(page);
  await page.waitForTimeout(3000);
  expect(sb.rows('expenses')).toHaveLength(0);

  await signOut(page);
  await signIn(page);
  await expect
    .poll(() => sb.rows('expenses').map((r) => r.user_id), { timeout: 40_000 })
    .toEqual([asha]);
});

test('two tabs send once', async ({ page, context }) => {
  await signIn(page);
  await openSpend(page);
  const other = await context.newPage();
  await sb.install(other);
  await openSpend(other);
  await context.setOffline(true);
  await addTea(page);
  await expect(tag(other)).toBeVisible();

  await context.setOffline(false);
  await expect(tag(page)).toHaveCount(0);
  await expect(tag(other)).toHaveCount(0);
  expect(sb.rows('expenses')).toHaveLength(1);
  expect(posts()).toBe(1);
});

test('a shop tab opened offline with its first purchase, then a payment, syncs in order', async ({
  page,
  context,
}) => {
  await signIn(page);
  await loadScreen(page, '/spend/tabs/none');
  await page.getByTestId('spend-pills').getByRole('button', { name: 'Shop tabs' }).click();
  await context.setOffline(true);
  const section = page.getByRole('region', { name: 'Shop tabs' });
  await section.getByRole('button', { name: 'Open a tab' }).click();
  const open = page.getByRole('dialog', { name: 'Open a shop tab' });
  await open.getByLabel('Shop name *').fill('Ravi Paints');
  await open.getByLabel('First purchase (₹)').fill('1200');
  await open.getByRole('button', { name: 'Open tab' }).click();
  await expect(open).toBeHidden({ timeout: 500 });
  await section.getByRole('link', { name: /Ravi Paints/ }).click();

  const kpi = (label: string) => page.getByTestId(`tab-${label}`);
  await expect(kpi('bought')).toContainText('₹1,200');
  await page.getByRole('button', { name: 'Pay the shop' }).click();
  const pay = page.getByRole('dialog', { name: 'Pay Ravi Paints' });
  await pay.getByLabel('Amount (₹) *').fill('500');
  await pay.getByRole('button', { name: 'Save payment' }).click();
  await expect(pay).toBeHidden({ timeout: 500 });
  await expect(kpi('paid')).toContainText('₹500');
  await expect(kpi('due')).toContainText('₹700');
  await expect(tags(page)).toHaveCount(3);
  expect(sb.rows('credit_tabs')).toHaveLength(0);

  await context.setOffline(false);
  await expect(tags(page)).toHaveCount(0);
  const tab = sb.rows('credit_tabs');
  expect(tab).toHaveLength(1);
  expect(sb.rows('expenses')).toHaveLength(1);
  expect(sb.rows('expenses')[0]).toMatchObject({ amount: 1200, tab_id: tab[0]!.id });
  expect(sb.rows('tab_payments')).toHaveLength(1);
  expect(sb.rows('tab_payments')[0]).toMatchObject({ amount: 500, tab_id: tab[0]!.id });
  const order = sb.calls
    .map((c) => c.path.match(/^POST \/rest\/v1\/(credit_tabs|expenses|tab_payments)/)?.[1])
    .filter(Boolean);
  expect(order).toEqual(['credit_tabs', 'expenses', 'tab_payments']);
  await expect(kpi('due')).toContainText('₹700');
  await expect(page.getByText("Couldn't sync")).toHaveCount(0);
});

test('an event created offline can take a spend offline', async ({ page, context }) => {
  await signIn(page);
  await loadScreen(page, '/spend/events/none');
  await page.getByTestId('spend-pills').getByRole('button', { name: 'Events' }).click();
  await context.setOffline(true);
  await page.getByRole('button', { name: '+ New event' }).click();
  const ev = page.getByRole('dialog', { name: 'New event' });
  await ev.getByLabel('Name *').fill('Cousin wedding');
  await ev.getByRole('button', { name: 'Travel' }).click();
  await ev.getByRole('button', { name: 'Create event' }).click();
  await expect(ev).toBeHidden({ timeout: 500 });
  const section = page.getByRole('region', { name: 'Events' });
  await expect(section.getByText('Waiting to sync')).toBeVisible();
  await section.getByRole('link', { name: /Cousin wedding/ }).click();
  await expect(page.getByRole('heading', { name: 'Cousin wedding' })).toBeVisible();

  await page.getByRole('button', { name: '+ Add spend' }).click();
  const add = page.getByRole('dialog', { name: 'Add an expense' });
  await expect(add.getByLabel('Event (optional)')).toHaveValue(/.+/);
  await add.getByLabel('Amount (₹)').fill('300');
  await add.getByRole('button', { name: 'Groceries' }).click();
  await expect(add).toBeHidden({ timeout: 500 });
  await expect(page.getByTestId('event-spent')).toContainText('₹300');
  const spends = page.getByRole('list', { name: 'Spends' });
  await expect(spends.getByText('Waiting to sync')).toBeVisible();
  expect(sb.rows('spend_events')).toHaveLength(0);

  await context.setOffline(false);
  await expect(tags(page)).toHaveCount(0);
  expect(sb.rows('spend_events')).toHaveLength(1);
  expect(sb.rows('expenses')).toHaveLength(1);
  expect(sb.rows('expenses')[0]).toMatchObject({
    amount: 300,
    event_id: sb.rows('spend_events')[0]!.id,
  });
  await expect(page.getByTestId('event-spent')).toContainText('₹300');
});

/** A debt already on the server: ₹10,000 owed on Simpl. */
function addSimpl() {
  sb.rows('debts').push({
    id: 'debt-1',
    user_id: sb.users[0]!.id,
    type: 'paylater',
    name: 'Simpl',
    balance: 10000,
    original_amount: 10000,
    interest_rate: 0,
    due_date: '2027-01-05',
    closed: false,
    is_sample: false,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  });
}

/** Records a payment of ₹`amount` on debt `name` from My debts. */
async function payDebt(page: Page, name: string, amount: string) {
  await page.getByRole('button', { name: new RegExp(name) }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Record payment' }).click();
  const pay = page.getByRole('dialog', { name: `Record payment · ${name}` });
  await pay.getByLabel('Amount').fill(amount);
  await pay.getByRole('button', { name: 'Save' }).click();
  await expect(pay).toBeHidden({ timeout: 500 });
}

/** The debt's row on My debts (its name button's row). */
const debtRow = (page: Page, name: string) =>
  page
    .getByRole('button', { name: new RegExp(name) })
    .first()
    .locator('..');
const payCalls = () => sb.calls.filter((c) => c.path.includes('/rpc/record_debt_payment')).length;

test('a debt and its payment created offline', async ({ page, context }) => {
  await signIn(page);
  await page.goto('/debts');
  await allDebts(page);
  await expect(page.getByRole('heading', { name: 'No debts yet' })).toBeVisible();
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Add first debt' }).click();
  await page.getByRole('button', { name: 'Loan / EMI' }).click();
  const sheet = page.getByRole('dialog', { name: 'New debt' });
  await sheet.getByLabel('Name *').fill('Bike loan');
  await sheet.getByLabel('Outstanding balance (₹) *').fill('100000');
  await sheet.getByLabel('Interest rate (% a year) *').fill('12');
  await sheet.getByLabel('Due day of the month *').fill('5');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden({ timeout: 500 });
  await allDebts(page);
  await expect(debtRow(page, 'Bike loan')).toContainText('₹1,00,000');
  await expect(debtRow(page, 'Bike loan').getByText('Waiting to sync')).toBeVisible();

  // ₹1,000 of the ₹10,000 is the month's interest at 12%.
  await payDebt(page, 'Bike loan', '10000');
  await expect(page.getByText('Payment recorded. Bike loan now owes ₹91,000.')).toBeVisible();
  await expect(debtRow(page, 'Bike loan')).toContainText('₹91,000');
  expect(sb.rows('debts')).toHaveLength(0);

  await context.setOffline(false);
  await expect(tags(page)).toHaveCount(0);
  expect(sb.rows('debts')).toHaveLength(1);
  expect(sb.rows('debts')[0]).toMatchObject({ balance: 91000, original_amount: 100000 });
  expect(sb.rows('debt_payments')).toHaveLength(1);
  expect(sb.rows('debt_payments')[0]).toMatchObject({ amount: 10000, principal_part: 9000 });
  await expect(debtRow(page, 'Bike loan')).toContainText('₹91,000');
  await expect(page.getByText("Couldn't sync")).toHaveCount(0);
});

test('payment Undo while offline cancels it', async ({ page, context }) => {
  addSimpl();
  await signIn(page);
  await page.goto('/debts');
  await allDebts(page);
  await expect(debtRow(page, 'Simpl')).toContainText('₹10,000');
  await context.setOffline(true);
  await payDebt(page, 'Simpl', '2000');
  await expect(debtRow(page, 'Simpl')).toContainText('₹8,000');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(debtRow(page, 'Simpl')).toContainText('₹10,000');
  await expect(tags(page)).toHaveCount(0);

  await context.setOffline(false);
  await expect(banner(page)).toHaveCount(0);
  await page.waitForTimeout(1500);
  expect(payCalls()).toBe(0);
  expect(sb.rows('debt_payments')).toHaveLength(0);
  expect(sb.rows('debts')[0]).toMatchObject({ balance: 10000 });
});

test('two payments from two pages both count', async ({ page, context, browser }) => {
  addSimpl();
  await signIn(page);
  await page.goto('/debts');
  await allDebts(page);
  await expect(debtRow(page, 'Simpl')).toContainText('₹10,000');
  const phone2 = await browser.newContext();
  const other = await phone2.newPage();
  await sb.install(other);
  await signIn(other);
  await other.goto('/debts');
  await allDebts(other);
  await expect(debtRow(other, 'Simpl')).toContainText('₹10,000');

  await context.setOffline(true);
  await phone2.setOffline(true);
  await payDebt(page, 'Simpl', '1000');
  await payDebt(other, 'Simpl', '2000');
  await expect(debtRow(page, 'Simpl')).toContainText('₹9,000');
  await expect(debtRow(other, 'Simpl')).toContainText('₹8,000');

  // Each phone sends what it paid, not the balance it saw.
  await context.setOffline(false);
  await phone2.setOffline(false);
  await expect.poll(() => sb.rows('debt_payments').length).toBe(2);
  expect(sb.rows('debts')[0]).toMatchObject({ balance: 7000 });
  await expect(tags(page)).toHaveCount(0);
  await page.reload();
  await expect(debtRow(page, 'Simpl')).toContainText('₹7,000');
  await phone2.close();
});

// ---------------------------------------------------------------- settings, profile, notifications
const me = () => sb.users.find((u) => u.email === 'asha@example.com')!;
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

async function openProfile(page: Page) {
  await page.goto('/profile');
  await expect(page.getByLabel('Full name *')).toHaveValue('Asha Menon');
}

test('profile name changed offline shows at once and lands', async ({ page, context }) => {
  await signIn(page);
  await openProfile(page);
  await context.setOffline(true);
  await page.getByLabel('Full name *').fill('Asha M');
  await page.getByLabel('Mobile number *').fill('98470 22222');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByText('Profile saved')).toBeVisible({ timeout: 1000 });
  const shown = page.getByRole('main').getByText('Asha M', { exact: true });
  await expect(shown).toBeVisible();
  await expect(banner(page)).toContainText('1 change waiting to sync.');
  expect(me().fullName).toBe('Asha Menon');

  await context.setOffline(false);
  await expect(banner(page)).toHaveCount(0);
  await expect.poll(() => me().fullName).toBe('Asha M');
  expect(me().phone).toBe('9847022222');
  await expect(shown).toBeVisible();
  // Inside the app, the landed name stays.
  await page.getByRole('link', { name: 'Home' }).first().click();
  await openMore(page);
  await page
    .getByRole('region', { name: 'More' })
    .getByRole('link', { name: /asha@example\.com/ })
    .click();
  await expect(page.getByLabel('Full name *')).toHaveValue('Asha M');
  await expect(shown).toBeVisible();
});

test('avatar picked offline shows from the phone and uploads later', async ({ page, context }) => {
  await signIn(page);
  await openProfile(page);
  await context.setOffline(true);
  await page
    .getByLabel('Profile photo')
    .setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: PNG });
  const photo = page.getByRole('main').locator('img').first();
  await expect(photo).toHaveAttribute('src', /^blob:/);
  await expect(page.getByRole('button', { name: 'Remove' })).toBeVisible();
  expect(sb.storage).toHaveLength(0);

  await context.setOffline(false);
  await expect.poll(() => me().avatarPath).toBe(`${me().id}/avatar.jpg`);
  expect(sb.storage.filter((s) => s.includes('/avatars/'))).toHaveLength(1);
  await expect(photo).toHaveAttribute('src', /avatars\/.+\/avatar\.jpg/);
  await expect(banner(page)).toHaveCount(0);
});

test('mark all notifications read offline', async ({ page, context }) => {
  for (const n of [1, 2])
    sb.rows('app_notifications').push({
      id: 9000 + n,
      user_id: me().id,
      kind: 'reminder',
      vars: { rk: 'due', name: `Loan ${n}`, amount: 1000, days: 1 },
      url: '/debts',
      read_at: null,
      created_at: new Date(Date.now() - n * 3_600_000).toISOString(),
    });
  await signIn(page);
  await page.getByRole('link', { name: 'Notifications, 2 unread' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Mark all read' }).click();
  await expect(page.getByRole('button', { name: 'Mark all read' })).toBeHidden();
  await expect(page.getByRole('link', { name: 'Notifications', exact: true })).toBeVisible();
  await expect(banner(page)).toContainText('1 change waiting to sync.');
  expect(sb.rows('app_notifications').some((r) => r.read_at)).toBe(false);

  await context.setOffline(false);
  await expect.poll(() => sb.rows('app_notifications').every((r) => r.read_at)).toBe(true);
  await expect(page.getByRole('link', { name: 'Notifications', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mark all read' })).toBeHidden();
});

test('email field change offline shows "This needs the internet."', async ({ page, context }) => {
  await signIn(page);
  await openProfile(page);
  const email = page.getByLabel('Email *');
  await email.fill('asha.new@example.com');
  await context.setOffline(true);
  await expect(email).toBeDisabled();
  await expect(page.getByText('This needs the internet.')).toBeVisible();
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByText('This needs the internet.')).toBeVisible();
  await expect(email).toHaveValue('asha.new@example.com');
  await expect(banner(page)).not.toContainText('waiting to sync');
  await page.waitForTimeout(500);

  await context.setOffline(false);
  await expect(email).toBeEnabled();
  await expect(page.getByText('This needs the internet.')).toHaveCount(0);
  expect(me().email).toBe('asha@example.com');
});

test('funds added offline land one by one, keeping one added on another phone', async ({
  page,
  context,
}) => {
  await signIn(page);
  await openSpend(page);
  // Another phone adds a fund after this page loaded.
  const st = sb.rows('user_settings')[0]!;
  st.budget = {
    ...(st.budget as object),
    funds: [{ id: 'gym-1', name: 'Gym', jar: 'wants', monthly: 1500 }],
  };
  await page
    .getByTestId('spend-pills')
    .getByRole('button', { name: /^Funds/ })
    .click();
  await context.setOffline(true);
  const add = async (name: string, monthly: string) => {
    await page.getByLabel('Fund name *').fill(name);
    await page.getByLabel('Each month (₹) *').fill(monthly);
    await page.getByRole('button', { name: 'Add fund' }).click();
    await expect(page.locator(`[data-fund="${name}"]`)).toBeVisible({ timeout: 1000 });
  };
  await add('Petrol', '2000');
  await add('Milk', '900');
  // Edit fund changes and deletes one fund by its id, offline too.
  const sheet = page.getByRole('dialog', { name: 'Edit fund' });
  await page.locator('[data-fund="Milk"]').click();
  await sheet.getByLabel('Each month (₹) *').fill('950');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet).toBeHidden();
  await page.locator('[data-fund="Petrol"]').click();
  await sheet.getByRole('button', { name: 'Delete', exact: true }).click();
  await sheet.getByRole('button', { name: 'Tap again to delete' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.locator('[data-fund="Petrol"]')).toHaveCount(0);
  await expect(banner(page)).toContainText('4 changes waiting to sync.');

  await context.setOffline(false);
  await expect(banner(page)).toHaveCount(0);
  const funds = () =>
    (sb.rows('user_settings')[0]!.budget as { funds?: { name: string; monthly: number }[] })
      .funds ?? [];
  await expect.poll(() => funds().map((f) => f.name)).toEqual(['Gym', 'Milk']);
  expect(funds()[1]!.monthly).toBe(950);
  expect(sb.rows('user_settings')[0]!.budget).toMatchObject({ income: 30000, salary_day: 1 });
});

test('a Budget page saved from an old screen keeps a fund added on another phone', async ({
  page,
  browser,
}) => {
  await signIn(page);
  await page.goto('/savings/budget');
  const income = page.getByLabel('Monthly take-home income (₹)');
  await expect(income).toHaveValue('30000');

  // Phone A adds a fund; this page still shows the budget without it.
  const phoneA = await browser.newContext();
  const other = await phoneA.newPage();
  await sb.install(other);
  await signIn(other);
  await openSpend(other);
  await other
    .getByTestId('spend-pills')
    .getByRole('button', { name: /^Funds/ })
    .click();
  await other.getByLabel('Fund name *').fill('Gym');
  await other.getByLabel('Each month (₹) *').fill('1500');
  await other.getByRole('button', { name: 'Add fund' }).click();
  const funds = () =>
    ((sb.rows('user_settings')[0]!.budget as { funds?: { name: string }[] }).funds ?? []).map(
      (f) => f.name,
    );
  await expect.poll(funds).toEqual(['Gym']);
  await phoneA.close();

  // Phone B saves its old Budget page.
  await income.fill('45000');
  await expect
    .poll(() => (sb.rows('user_settings')[0]!.budget as { income?: number }).income)
    .toBe(45000);
  await expect(banner(page)).toHaveCount(0);
  expect(funds()).toEqual(['Gym']);
});
