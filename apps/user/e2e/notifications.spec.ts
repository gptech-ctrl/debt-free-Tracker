import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';
import { expectFits } from './fits';

/** The bell inbox, the evening "did you spend today?" banner and the new reminder settings. */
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

const note = (n: number, row: Record<string, unknown>) => ({
  id: 9000 + n,
  user_id: uid,
  read_at: null,
  created_at: new Date(Date.now() - n * 3_600_000).toISOString(),
  ...row,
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

test('bell: unread count, list, tap opens and marks read, mark all read', async ({ page }) => {
  sb.rows('app_notifications').push(
    note(1, {
      kind: 'reminder',
      vars: { rk: 'due', name: 'Activa scooter loan', amount: 3450, days: 1 },
      url: '/debts',
    }),
    note(2, {
      kind: 'biz_activity',
      vars: {
        what: 'bill_pay_add',
        project: 'Pickle shop',
        who: 'Riya',
        amount: 600,
        title: 'Dry fruits',
        name: 'Riya',
      },
      url: '/business/p1',
    }),
    note(3, {
      kind: 'reminder',
      vars: { rk: 'month_end', name: '', amount: 12000, days: 2 },
      url: '/spend?show=tabs',
      read_at: new Date().toISOString(),
    }),
  );
  await signIn(page);
  const bell = page.getByRole('link', { name: 'Notifications, 2 unread' });
  await expect(bell).toBeVisible();
  await bell.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();
  await expectFits(page.getByRole('main'));
  const list = page.getByRole('list', { name: 'Notifications' });
  await expect(list.getByRole('listitem')).toHaveCount(3);
  await expect(list.getByText('Activa scooter loan · ₹3,450 due tomorrow')).toBeVisible();
  await expect(list.getByText('Riya recorded ₹600 paid by Riya for Dry fruits')).toBeVisible();
  await expect(list.getByText('Pickle shop', { exact: true })).toBeVisible();
  await expect(
    list.getByText('Month-end: 2 to clear, ₹12,000 in all. Tap to review.'),
  ).toBeVisible();

  // Tap: opens the screen and marks it read.
  await list.getByRole('button', { name: /Activa scooter loan/ }).click();
  await expect(page).toHaveURL(/\/debts$/);
  await expect.poll(() => sb.rows('app_notifications')[0]!.read_at).not.toBeNull();
  await expect(page.getByRole('link', { name: 'Notifications, 1 unread' })).toBeVisible();

  await page.getByRole('link', { name: 'Notifications, 1 unread' }).click();
  await page.getByRole('button', { name: 'Mark all read' }).click();
  await expect(page.getByRole('link', { name: 'Notifications', exact: true })).toBeVisible();
  await expect.poll(() => sb.rows('app_notifications').every((r) => r.read_at)).toBe(true);
  await expect(page.getByRole('button', { name: 'Mark all read' })).toBeHidden();
});

test('bell: empty inbox says what shows up here', async ({ page }) => {
  await signIn(page);
  await page.getByRole('link', { name: 'Notifications', exact: true }).click();
  await expect(page.getByText('No notifications yet.')).toBeVisible();
});

test('evening banner after the set time: add today, or "Nothing today" hides it', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(2026, 11, 20, 20, 30));
  await signIn(page);
  const banner = page.getByRole('status').filter({ hasText: 'Did you spend anything today?' });
  await expect(banner).toBeVisible();
  await expectFits(banner);

  await banner.getByRole('link', { name: "Add today's spend" }).click();
  await expect(page).toHaveURL(/\/spend/);
  await expect(page.getByRole('dialog', { name: 'Add an expense' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();

  await page.getByRole('link', { name: 'Home' }).first().click();
  await banner.getByRole('button', { name: 'Nothing today' }).click();
  await expect(banner).toBeHidden();
  await expect
    .poll(() => (sb.rows('user_settings')[0]!.reminders as Record<string, unknown>).no_spend_on)
    .toBe('2026-12-20');
});

test('evening banner waits for the chosen time and stays off when turned off', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 20, 19, 30));
  sb.rows('user_settings')[0]!.reminders = { evening_time: '20:00' };
  await signIn(page);
  await expect(page.getByTestId('safe-card')).toBeVisible();
  await expect(page.getByText('Did you spend anything today?')).toBeHidden();

  // Reminder settings: 7 PM, month-end and business bills switches.
  await page.goto('/reminders');
  await page.getByRole('button', { name: '7 PM' }).click();
  await expect
    .poll(() => (sb.rows('user_settings')[0]!.reminders as Record<string, unknown>).evening_time)
    .toBe('19:00');
  await page.getByRole('switch', { name: "Month-end: what's still to clear" }).click();
  await page.getByRole('switch', { name: 'Business bills due' }).click();
  await expect
    .poll(() => sb.rows('user_settings')[0]!.reminders)
    .toMatchObject({ evening: true, month_end: false, biz_bills: false });
  await expect(page.getByText('Reminders also show in the bell')).toBeVisible();

  await page.getByRole('link', { name: 'Home' }).first().click();
  await expect(page.getByText('Did you spend anything today?')).toBeVisible();
  await page.goto('/reminders');
  await page.getByRole('switch', { name: 'Evening reminder: did you spend today?' }).click();
  await expect(page.getByRole('button', { name: '7 PM' })).toBeHidden();
  await page.getByRole('link', { name: 'Home' }).first().click();
  await expect(page.getByTestId('safe-card')).toBeVisible();
  await expect(page.getByText('Did you spend anything today?')).toBeHidden();
});

test.describe('review fixes', () => {
  test.use({ timezoneId: 'Asia/Dubai' });

  test("the bell uses the user's currency", async ({ page }) => {
    sb.users[0]!.currency = 'USD';
    sb.rows('app_notifications').push(
      note(1, {
        kind: 'reminder',
        vars: { rk: 'due', name: 'Car loan', amount: 3450, days: 1 },
        url: '/debts',
      }),
    );
    await signIn(page);
    await page.getByRole('link', { name: 'Notifications, 1 unread' }).click();
    const line = page.getByRole('list', { name: 'Notifications' }).getByRole('listitem');
    await expect(line).toContainText('Car loan · $3,450 due tomorrow');
    await expect(line).not.toContainText('₹');
  });

  test("the phone's time zone is saved, so reminders come at local time", async ({ page }) => {
    await signIn(page);
    await expect
      .poll(() => (sb.rows('user_settings')[0]!.reminders as Record<string, unknown>).tz)
      .toBe('Asia/Dubai');
  });
});
