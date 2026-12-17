import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from '../../user/e2e/fake-supabase';

/** The dev/test-only ?state= preview in the admin app. */
const PW = 'Str0ng!Passw0rd';

async function signIn(page: Page) {
  const sb = new FakeSupabase();
  await sb.install(page);
  sb.addUser({ email: 'admin@example.com', password: PW, fullName: 'Anand GP', role: 'admin' });
  sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' });
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('admin@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
}

test('noresults: the users search finds nobody and offers a way on', async ({ page }) => {
  await signIn(page);
  await page.goto('/users?state=noresults');
  await expect(page.getByRole('note', { name: 'Screen state preview' })).toContainText('noresults');
  await page.getByLabel('Search name, email or mobile').fill('asha');
  await expect(page.getByRole('button', { name: 'Clear search' })).toBeVisible();
});

test('error: the users list says what went wrong', async ({ page }) => {
  await signIn(page);
  await page.goto('/users?state=error');
  await expect(page.getByRole('alert')).toContainText('The server had a problem', {
    timeout: 15_000,
  });
});
