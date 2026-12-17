import { expect, test } from '@playwright/test';
import { FakeSupabase } from '../../user/e2e/fake-supabase';

/** Admin session expired: a calm note, then back to the same page with the search kept. */
const PW = 'Str0ng!Passw0rd';

test('the session ends on Users: sign in again, back on Users with the search', async ({
  page,
}) => {
  const sb = new FakeSupabase();
  await sb.install(page);
  const admin = sb.addUser({
    email: 'admin@example.com',
    password: PW,
    fullName: 'Anand GP',
    role: 'admin',
  });
  sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' });
  const signIn = async () => {
    await page.getByLabel('Email or mobile number').fill('admin@example.com');
    await page.getByLabel('Password', { exact: true }).fill(PW);
    await page.getByRole('button', { name: 'Sign in' }).click();
  };
  await page.goto('/signin');
  await signIn();
  await page.getByRole('link', { name: 'Users' }).click();
  await expect(page.getByText(/of 2/).first()).toBeVisible();

  sb.revoke(admin.id);
  await page.getByLabel('Search name, email or mobile').fill('asha');

  await expect(page).toHaveURL(/\/signin$/);
  await expect(page.getByText(/^Your session ended.*what you typed is kept\.$/)).toBeVisible();
  await signIn();
  await expect(page).toHaveURL(/\/users$/);
  await expect(page.getByLabel('Search name, email or mobile')).toHaveValue('asha');
});
