import { allDebts, openAdd } from './redesign-helpers';
import { expect, test, type Page } from '@playwright/test';
import { toLocalISODate } from '@dft/core';
import { FakeSupabase } from './fake-supabase';
import { expectFits, overlaps } from './fits';

const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;

async function signIn(page: Page, seed = () => {}) {
  const u = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' });
  sb.rows('user_settings').push({ user_id: u.id, strategy: 'avalanche', extra_monthly: 0 });
  seed();
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'No debts yet' })).toBeVisible();
}

/** Signed in, on Spending, where the monthly graph is. */
async function onSpend(page: Page, seed = () => {}) {
  await signIn(page, seed);
  await page.goto('/spend');
}

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
});

test('home: announcement, sample data, the blocks, due now, clear', async ({ page }) => {
  sb.announcement = 'Maintenance on Sunday night.';
  await signIn(page);
  await expect(page.getByText('Maintenance on Sunday night.')).toBeVisible();
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByText('You can be debt-free by')).toBeVisible();
  expect(sb.rows('debts')).toHaveLength(10);
  expect(sb.rows('debt_payments')).toHaveLength(4);
  await page.getByRole('button', { name: /^\+\d+ more$/ }).click();
  await expect(page.getByText(/This is sample data/)).toBeVisible();
  await expect(page.getByText(/^Good (morning|afternoon|evening), Asha$/)).toBeVisible();
  // One list of everything due; the overdue scooter loan is in it.
  await page.goto('/due');
  const due = page.getByRole('region', { name: 'Due now' });
  await expect(due.getByRole('heading', { name: 'Due now' })).toBeVisible();
  await expect(due.getByText('Activa scooter loan')).toBeVisible();
  // The plan, totals and the monthly summary live on Debts now.
  await expect(page.getByRole('img', { name: 'Your plan' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /Monthly summary/ })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Next payment' })).toHaveCount(0);
  // The debt-free card opens Debts, which has them.
  await page.goto('/');
  await page.getByRole('link', { name: /You can be debt-free by/ }).click();
  await expect(page).toHaveURL(/\/debts$/);
  await allDebts(page);
  await expect(page.getByRole('img', { name: 'Your plan' })).toBeVisible();
  await expect(page.getByText('Total owed').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: /Monthly summary/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy summary' })).toBeVisible();
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Home' }).click();
  await page.getByRole('button', { name: /^\+\d+ more$/ }).click();
  await page.getByRole('button', { name: 'Clear samples' }).click();
  await expect(page.getByRole('heading', { name: 'No debts yet' })).toBeVisible();
  expect(sb.rows('debts')).toHaveLength(0);
});

test('calendar: month grid, day selection, navigation', async ({ page }) => {
  await signIn(page);
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByText('You can be debt-free by')).toBeVisible();
  await page.goto('/calendar');
  const now = new Date();
  const monthName = now.toLocaleString('en-IN', { month: 'long', year: 'numeric' });
  await expect(page.getByRole('heading', { level: 1, name: monthName })).toBeVisible();
  const day5 = new Date(now.getFullYear(), now.getMonth(), 5).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  await page.getByRole('button', { name: new RegExp(`^${day5}`) }).click();
  await expect(page.getByText('SBI Home Loan')).toBeVisible();
  await page.getByRole('button', { name: 'Next month' }).click();
  await expect(page.getByRole('heading', { level: 1, name: monthName })).toHaveCount(0);
});

/** A spend `back` months ago; without a salary day a month is a calendar month. */
function addSpend(amount: number, back = 0, jar = 'needs') {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth() - back, 1);
  const spent_on = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
  sb.rows('expenses').push({
    id: `s${sb.rows('expenses').length}`,
    user_id: sb.users[0]!.id,
    amount,
    jar,
    category: jar === 'savings' ? 'saved' : 'groceries',
    note: null,
    spent_on,
    created_at: `${spent_on}T01:00:00Z`,
  });
}
const setIncome = () =>
  (sb.rows('user_settings')[0]!.budget = { income: 60000, preset: 'jars', salary_day: null });
const graph = (page: Page) => page.getByRole('img', { name: /^Monthly expenditure: / });
const pickPeriod = (page: Page, value: string, label = 'Period') =>
  page.getByLabel(label, { exact: true }).selectOption(value);
const months = (locale = 'en-IN') =>
  [5, 4, 3, 2, 1, 0].map((back) => {
    const now = new Date();
    return new Intl.DateTimeFormat(locale, { month: 'short' }).format(
      new Date(now.getFullYear(), now.getMonth() - back, 1),
    );
  });

test('order: Safe to spend, Money, Overdue, Coming up, the month, the debt-free card', async ({
  page,
}) => {
  await signIn(page, () => {
    setIncome();
    addSpend(18400);
  });
  await page.getByRole('button', { name: 'Load sample data' }).click();
  const overdue = page.getByRole('region', { name: /overdue/i });
  await expect(overdue.getByRole('button', { name: 'Mark paid' }).first()).toBeVisible();
  const ys = await Promise.all(
    [
      page.getByTestId('safe-card'),
      page.getByRole('region', { name: 'Money', exact: true }),
      overdue,
      page.getByRole('region', { name: 'Coming up' }),
      page.getByRole('heading', { name: 'Monthly expenditure' }),
      page.locator('[data-tour="debtfree"]'),
    ].map(async (l) => (await l.boundingBox())!.y),
  );
  expect(ys).toEqual([...ys].sort((a, b) => a - b));
  expect(await overdue.getByRole('button', { name: 'Mark paid' }).count()).toBeLessThanOrEqual(3);
  await overdue.getByRole('link', { name: 'See all' }).click();
  await expect(page).toHaveURL(/\/due$/);
});

test('nothing late says so', async ({ page }) => {
  const u = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' });
  sb.rows('user_settings').push({ user_id: u.id, strategy: 'avalanche', extra_monthly: 0 });
  sb.rows('debts').push({
    id: 'd0000000-0000-4000-8000-000000000001',
    user_id: u.id,
    type: 'paylater',
    name: 'Simpl',
    balance: 900,
    closed: false,
    due_date: toLocalISODate(new Date(Date.now() + 5 * 86_400_000)),
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  });
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Nothing overdue')).toBeVisible();
  await expect(page.getByText(/^Next: Simpl on /)).toBeVisible();
});

test('monthly graph: six months, this month right, savings left out, no new request', async ({
  page,
}) => {
  await onSpend(page, () => {
    setIncome();
    addSpend(36000, 3);
    addSpend(18000, 1);
    addSpend(17000);
    addSpend(1400);
    addSpend(9000, 0, 'savings');
  });
  const [a, b, c, d, e, f] = months();
  await pickPeriod(page, 'half');
  await expect(graph(page)).toHaveAttribute(
    'aria-label',
    `Monthly expenditure: ${a} ₹0, ${b} ₹0, ${c} ₹36,000, ${d} ₹0, ${e} ₹18,000, ${f} ₹18,400`,
  );
  const col = graph(page).locator('> div');
  await expect(col).toHaveText([`₹0${a}`, `₹0${b}`, `₹36K${c}`, `₹0${d}`, `₹18K${e}`, `₹18K${f}`]);
  // The bars keep their proportions with the amounts above them.
  const h = await graph(page)
    .locator('i')
    .evaluateAll((els) => els.map((x) => (x as HTMLElement).offsetHeight));
  expect(Math.abs(h[2]! / h[4]! - 2)).toBeLessThan(0.1);
  // Safe to spend comes before the graph.
  const y = async (l: ReturnType<Page['locator']>) => (await l.boundingBox())!.y;
  const at = await y(graph(page));
  expect(at).toBeGreaterThan(await y(page.getByTestId('safe-card')));
  await page.waitForLoadState('networkidle');
  // The graph asks for nothing of its own: Home and Spending share one spends query.
  const asked = sb.calls.filter((x) => x.path.includes('/rest/v1/expenses?select=*'));
  expect(new Set(asked.map((x) => x.path).filter((x) => x.includes('spent_on=gte'))).size).toBe(1);
});

test('monthly graph: a spend still waiting to sync counts at once', async ({ page }) => {
  await onSpend(page, setIncome);
  // No spends yet: no graph.
  await expect(page.getByTestId('safe-card')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Monthly expenditure' })).toHaveCount(0);
  await page.route(/\/rest\/v1\/expenses/, (r) =>
    r.request().method() === 'POST' ? r.abort('internetdisconnected') : r.fallback(),
  );
  await openAdd(page);
  await page.getByLabel('Amount (₹)').fill('120');
  await page.getByRole('button', { name: 'Tea & snacks' }).click();
  await pickPeriod(page, 'half');
  await expect(graph(page)).toHaveAttribute('aria-label', new RegExp(`${months()[5]} ₹120$`));
  expect(sb.rows('expenses')).toHaveLength(0);
});

test('monthly graph fits at 320px in Malayalam', async ({ page }) => {
  await onSpend(page, () => {
    setIncome();
    for (const back of [0, 1, 2, 3, 4, 5]) addSpend(1_25_000 + back * 10_000, back);
  });
  sb.users[0]!.lang = 'ml';
  await page.evaluate(() => localStorage.setItem('dft.lang', 'ml'));
  await page.setViewportSize({ width: 320, height: 720 });
  await page.reload();
  await pickPeriod(page, 'half', 'കാലയളവ്');
  const img = page.getByRole('img', { name: /^മാസച്ചെലവ്: / });
  await expect(img).toContainText(months('ml-IN')[5]!);
  await expectFits(page.getByRole('main'));
  await img.scrollIntoViewIfNeeded();
  expect(await overlaps(img)).toEqual([]);
});

test('monthly graph: a dropdown, starting on Month', async ({ page }) => {
  await onSpend(page, () => {
    setIncome();
    addSpend(5000, 9);
    addSpend(36000, 3);
    addSpend(1400);
    addSpend(600);
    addSpend(9000, 0, 'savings');
  });
  const period = page.getByLabel('Period', { exact: true });
  const col = graph(page).locator('> div');
  const daily = page.getByRole('img', { name: /^Monthly expenditure, Month: / });
  // Month comes first, in one dropdown at the right of the heading.
  await expect(period).toHaveValue('month');
  await expect(daily).toBeVisible();
  const right = async (l: typeof period) => {
    const box = (await l.boundingBox())!;
    return box.x + box.width;
  };
  expect(Math.abs((await right(period)) - (await right(daily)))).toBeLessThan(3);
  // Beside the heading, not under it, on a 390px phone too.
  const middle = async (l: ReturnType<Page['locator']>) => {
    const box = (await l.boundingBox())!;
    return box.y + box.height / 2;
  };
  const heading = page.getByRole('heading', { name: 'Monthly expenditure' });
  expect(Math.abs((await middle(heading)) - (await middle(period)))).toBeLessThan(6);
  await period.selectOption('half');
  await expect(col).toHaveCount(6);
  await period.selectOption('quarter');
  await expect(col).toHaveCount(3);
  await period.selectOption('year');
  await expect(col).toHaveCount(12);
  await expect(graph(page)).toHaveAttribute('aria-label', /₹5,000/);
  await period.selectOption('month');
  await expect(daily).toHaveAttribute('aria-label', /₹2,000/);
  const panel = page.getByRole('heading', { name: 'Monthly expenditure' }).locator('xpath=../..');
  await expect(panel).toContainText('Total₹2,000');
  await expect(panel).toContainText('Groceries');
  await expectFits(page.getByRole('main'));
});

test('an unpaid bill counts at once, and paying it does not count twice', async ({ page }) => {
  await signIn(page, () => {
    setIncome();
    sb.rows('recurring_bills').push({
      id: 'b0000000-0000-4000-8000-000000000001',
      user_id: sb.users[0]!.id,
      project_id: null,
      kind: 'rent',
      name: 'Flat rent',
      details: null,
      amount: 8000,
      every_months: 1,
      start_date: toLocalISODate(new Date()),
      paid_count: 0,
      last_entry: null,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    });
  });
  const panel = page.getByRole('heading', { name: 'Monthly expenditure' }).locator('xpath=../..');
  const safe = page.getByTestId('safe-card');
  await expect(panel).toContainText('Total₹8,000');
  await expect(safe).toContainText('₹8,000 set aside for unpaid bills');
  const figure = await safe.locator('b').first().textContent();

  await page.goto('/due');
  await page
    .getByRole('region', { name: 'Due now' })
    .getByRole('button', { name: 'Mark paid' })
    .click();
  await page.getByRole('dialog').getByRole('button', { name: 'Mark paid' }).click();
  await expect.poll(() => sb.rows('expenses')).toHaveLength(1);
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Home' }).click();
  await expect(safe).not.toContainText('set aside');
  await expect(panel).toContainText('Total₹8,000');
  await expect(safe.locator('b').first()).toHaveText(figure!);

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(safe).toContainText('₹8,000 set aside for unpaid bills');
  await expect(panel).toContainText('Total₹8,000');
});
