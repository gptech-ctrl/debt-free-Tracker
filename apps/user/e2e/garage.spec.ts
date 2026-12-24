import { openAdd } from './redesign-helpers';
import { expect, test, type Page } from '@playwright/test';
import { startOfDay, toLocalISODate } from '@dft/core';
import { FakeSupabase } from './fake-supabase';
import { expectFits } from './fits';

/** Garage and Policies: a vehicle, its renewals, tagged costs and a linked loan. */
const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;
const day = (n: number) => {
  const d = startOfDay();
  return toLocalISODate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
};

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
  const u = sb.addUser({ email: 'anu@example.com', password: PW, fullName: 'Anu Thomas' });
  sb.rows('user_settings').push({ user_id: u.id, strategy: 'avalanche', extra_monthly: 0 });
});

async function open(page: Page, path: string) {
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('anu@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto(path);
}

const sheet = (page: Page) => page.getByRole('dialog').last();
const save = async (page: Page) => {
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(page)).toBeHidden();
};

async function addBike(page: Page) {
  await page.getByRole('button', { name: 'Add vehicle' }).click();
  await sheet(page)
    .getByRole('textbox', { name: /Nickname/ })
    .fill('Activa');
  await sheet(page).getByRole('spinbutton', { name: 'Resale value today' }).fill('60000');
  await save(page);
  await page.getByRole('button', { name: /^Activa/ }).click();
}

test('a due insurance shows, renews and adds its expense', async ({ page }) => {
  await open(page, '/garage');
  await addBike(page);
  await page.getByRole('button', { name: 'Add document or policy' }).click();
  await sheet(page).getByLabel('Expires on *').fill(day(5));
  await sheet(page).getByRole('spinbutton', { name: 'Renewal amount' }).fill('1500');
  await save(page);

  await page.goto('/garage');
  await expect(page.getByRole('heading', { name: 'Due soon' })).toBeVisible();
  await expect(page.getByText('In 5 days')).toBeVisible();
  await page.getByRole('button', { name: 'Mark renewed & add expense' }).click();
  await expect(sheet(page).getByRole('spinbutton', { name: /Amount/ })).toHaveValue('1500');
  await expect(sheet(page).getByRole('combobox', { name: 'Vehicle', exact: true })).toContainText(
    'Activa',
  );
  await sheet(page).getByRole('button', { name: 'Bills', exact: true }).click();
  await expect(sheet(page)).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Due soon' })).toBeHidden();
  await expect.poll(() => sb.rows('expenses')[0]?.amount).toBe(1500);
  await expect.poll(() => sb.rows('vehicle_links')[0]?.sub).toBe('insurance');
  expect(sb.rows('renewals').map((r) => String(r.expires_on) > day(300))).toEqual([true]);
});

test('tagged fuel and a linked loan make the insights', async ({ page }) => {
  sb.rows('debts').push({
    id: 'd0000000-0000-4000-8000-000000000001',
    user_id: sb.users[0]!.id,
    type: 'loan',
    name: 'Bike loan',
    lender: null,
    balance: 45000,
    closed: false,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  });
  await open(page, '/garage');
  await addBike(page);
  await page.getByRole('combobox', { name: 'Link a loan' }).selectOption({ label: 'Bike loan' });
  await expect(page.getByTestId('insights')).toContainText('₹15,000');
  await page.getByRole('spinbutton', { name: 'Reading (km)' }).fill('500');
  await page.getByRole('button', { name: 'Save reading' }).click();
  await expect(page.getByText('Last reading: 500 km')).toBeVisible();

  await page.goto('/spend');
  await openAdd(page);
  await page.getByRole('spinbutton', { name: /Amount/ }).fill('5000');
  await page
    .getByRole('combobox', { name: 'Vehicle', exact: true })
    .selectOption({ label: 'Activa' });
  await page.getByRole('combobox', { name: 'Vehicle expense type' }).selectOption('fuel');
  await page.getByRole('button', { name: 'Petrol & travel', exact: true }).click();
  await expect.poll(() => sb.rows('vehicle_links')).toHaveLength(1);

  await page.goto('/garage');
  await page.getByRole('button', { name: /^Activa/ }).click();
  await page.getByRole('spinbutton', { name: 'Reading (km)' }).fill('1500');
  await page.getByRole('button', { name: 'Save reading' }).click();
  const insights = page.getByTestId('insights');
  await expect(insights).toContainText('₹5,000');
  await expect(insights).toContainText('₹5.00');
  await expectFits(page.getByRole('main'));

  await page.goto('/accounts');
  await expect(page.getByTestId('networth')).toContainText('Vehicles');
  await page.getByRole('switch', { name: 'Include vehicle resale value' }).click();
  await expect(page.getByTestId('networth')).not.toContainText('Vehicles');
});

test('a health policy under Policies; no vehicle means no selector', async ({ page }) => {
  await open(page, '/policies');
  await page.getByRole('button', { name: 'Add document or policy' }).click();
  await sheet(page).getByRole('textbox', { name: 'Name', exact: true }).fill('Family cover');
  await sheet(page).getByLabel('Expires on *').fill(day(0));
  await save(page);
  await expect(page.getByText('Family cover · Health insurance')).toBeVisible();
  await page.getByRole('button', { name: 'Mark renewed & add expense' }).click();
  await expect(sheet(page)).toBeVisible();
  await page.goto('/spend');
  await openAdd(page);
  await expect(page.getByRole('spinbutton', { name: /Amount/ })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Vehicle', exact: true })).toHaveCount(0);
});
