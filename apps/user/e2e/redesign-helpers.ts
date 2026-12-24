import { expect, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

const PW = 'Str0ng!Passw0rd';

export async function signedIn(page: Page, opts: { sample?: boolean } = {}) {
  const sb = new FakeSupabase();
  await sb.install(page);
  const u = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' });
  sb.rows('user_settings').push({ user_id: u.id, strategy: 'avalanche', extra_monthly: 0 });
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
  if (opts.sample) {
    await page.getByRole('button', { name: 'Load sample data' }).click();
    await expect(page.getByText('You can be debt-free by')).toBeVisible();
  }
  return sb;
}

/** One h1 with that name, inside the hero. */
export async function expectHero(page: Page, title: string | RegExp) {
  await expect(
    page.getByTestId('hero').getByRole('heading', { level: 1, name: title }),
  ).toHaveCount(1);
}

/** Debts opens on what is overdue when something is: go to the whole list. */
export async function allDebts(page: Page) {
  await expect(
    page
      .getByTestId('overdue-focus')
      .or(page.locator('[data-tour="debts"]'))
      .or(page.getByRole('heading', { level: 1, name: /^(Debts|No debts yet|കടങ്ങൾ)$/ }))
      .first(),
  ).toBeVisible();
  const all = page.getByRole('button', { name: /^(All debts|എല്ലാ കടങ്ങളും)$/ });
  if (await all.isVisible()) await all.click();
}

/** Spending adds from the floating +: open its sheet unless it is open already. */
export async function openAdd(page: Page, label = 'Add an expense') {
  const sheet = page.getByRole('dialog', { name: label });
  // A sheet just saved is still on its way out.
  await sheet.waitFor({ state: 'hidden', timeout: 2000 }).catch(() => {});
  if (!(await sheet.isVisible()))
    await page.getByRole('button', { name: label, exact: true }).last().click();
  await expect(sheet).toBeVisible();
}

/** The More tab holds what the header's avatar used to open; phones have no header now. */
export async function openMore(page: Page) {
  await page
    .getByRole('navigation', { name: 'Menu' })
    .getByRole('link', { name: 'More', exact: true })
    .click();
}
