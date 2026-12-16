import { expect, test } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

const PW = 'Str0ng!Passw0rd';

test('manifest, service worker file and install sheet', async ({ page, request }) => {
  const sb = new FakeSupabase();
  await sb.install(page);
  const m = await (await request.get('/manifest.webmanifest')).json();
  expect(m).toMatchObject({
    id: '/',
    name: 'Debt-Free Tracker',
    short_name: 'Debt-Free',
    theme_color: '#1d2bd8',
    display: 'standalone',
    start_url: '/',
  });
  expect(m.icons.map((i: { purpose: string }) => i.purpose)).toEqual(
    expect.arrayContaining(['any', 'maskable']),
  );
  expect((await request.get('/sw.js')).ok()).toBe(true);

  await page.goto('/signin');
  await expect(page.locator('link[rel="manifest"]')).toHaveCount(1);
  await page.getByRole('button', { name: /Get the app/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Install the app' });
  await expect(sheet.getByText('Free · no app store needed')).toBeVisible();
  await expect(sheet.getByRole('heading', { name: 'On a computer' })).toBeVisible();
});

test('offline banner blocks writes, and data is kept for offline reading', async ({
  page,
  context,
}) => {
  const sb = new FakeSupabase();
  await sb.install(page);
  const u = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' });
  sb.rows('user_settings').push({ user_id: u.id, strategy: 'avalanche', extra_monthly: 0 });
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByText('You can be debt-free by')).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise((r) => {
            const req = indexedDB.open('keyval-store');
            req.onsuccess = () => {
              const g = req.result
                .transaction('keyval')
                .objectStore('keyval')
                .get('dft.user.cache');
              g.onsuccess = () => r(typeof g.result === 'string' && g.result.includes('SBI'));
              g.onerror = () => r(false);
            };
            req.onerror = () => r(false);
          }),
      ),
    )
    .toBe(true);

  await context.setOffline(true);
  await expect(
    page
      .getByText(
        "You're offline. You can view your data; changes will work when you're back online.",
      )
      .first(),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add', exact: true })).toHaveCount(0);
  await context.setOffline(false);
  await expect(page.getByRole('button', { name: 'Add', exact: true })).toBeVisible();
});
