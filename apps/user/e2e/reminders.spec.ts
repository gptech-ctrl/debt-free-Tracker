import { openMore } from './redesign-helpers';
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

const PW = 'Str0ng!Passw0rd';

test('reminder settings, push fallback and calendar export', async ({ page }) => {
  const sb = new FakeSupabase();
  await sb.install(page);
  const u = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' });
  sb.rows('user_settings').push({ user_id: u.id, strategy: 'avalanche', extra_monthly: 0 });
  sb.rows('debts').push({
    id: 'd1',
    user_id: u.id,
    type: 'loan',
    name: 'Activa scooter loan',
    balance: 40000,
    interest_rate: 11,
    emi: 3450,
    due_day: 8,
    closed: false,
  });
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await openMore(page);
  await page
    .getByRole('region', { name: 'More' })
    .getByRole('button', { name: 'Reminders' })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Reminders' })).toBeVisible();

  await expect(page.getByRole('button', { name: 'Send a test notification' })).toBeDisabled();
  await page.getByRole('switch', { name: 'Enable phone notifications' }).click();
  await expect(page.getByText("This browser can't show notifications.")).toBeVisible();

  await page.getByRole('button', { name: '3 days before' }).click();
  await expect(page.getByText('Reminder settings saved').first()).toBeVisible();
  await page.getByRole('switch', { name: 'Goal deposit reminders on the 1st' }).click();
  await expect
    .poll(() => sb.rows('user_settings')[0]!.reminders)
    .toMatchObject({ days_before: 3, goals: true, push: false });

  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export to calendar (.ics)' }).click();
  const ics = readFileSync(await (await dl).path(), 'utf8');
  expect(ics).toContain('SUMMARY:Activa scooter loan');
  expect(ics).toMatch(/RRULE:FREQ=MONTHLY;BYMONTHDAY=8;COUNT=\d+/);
  expect(ics).toContain('TRIGGER;RELATED=START:-P2DT15H');
});

test('notifications blocked: says why, how to allow, and offers the calendar instead', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(Notification, 'permission', { get: () => 'denied' });
  });
  const sb = new FakeSupabase();
  await sb.install(page);
  const u = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' });
  sb.rows('user_settings').push({ user_id: u.id, strategy: 'avalanche', extra_monthly: 0 });
  sb.rows('debts').push({
    id: 'd1',
    user_id: u.id,
    type: 'loan',
    name: 'Activa scooter loan',
    balance: 40000,
    interest_rate: 11,
    emi: 3450,
    due_day: 8,
    closed: false,
  });
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
  await page.goto('/reminders');
  const panel = page.getByRole('region', { name: 'Notifications are blocked for this site' });
  await expect(panel).toContainText('Reminders need your permission');
  await expect(panel).toContainText('set Notifications to Allow');
  const dl = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Add due dates to my calendar' }).click();
  expect((await dl).suggestedFilename()).toBe('debt-free-reminders.ics');
  await expect(panel.getByRole('button', { name: 'Check again' })).toBeVisible();
});
