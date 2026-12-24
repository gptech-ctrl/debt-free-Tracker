import { openAdd } from './redesign-helpers';
import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

/** A clear picture of some printed lines, made in the browser. */
async function picture(page: Page, lines: string[]) {
  const url = await page.evaluate((ls) => {
    const c = document.createElement('canvas');
    c.width = 900;
    c.height = 80 + ls.length * 70;
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#000';
    g.font = '40px Arial';
    ls.forEach((l, i) => g.fillText(l, 40, 80 + i * 70));
    return c.toDataURL('image/png');
  }, lines);
  return {
    name: 'bill.png',
    mimeType: 'image/png',
    buffer: Buffer.from(url.split(',')[1]!, 'base64'),
  };
}

test('a bill photo fills the spend form, keeps what was typed and saves nothing', async ({
  page,
}) => {
  const sb = new FakeSupabase();
  await sb.install(page);
  const u = sb.addUser({
    email: 'asha@example.com',
    password: 'Str0ng!Passw0rd',
    fullName: 'Asha',
  });
  sb.rows('user_settings').push({ user_id: u.id, strategy: 'avalanche', extra_monthly: 0 });
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill('Str0ng!Passw0rd');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'No debts yet' })).toBeVisible();
  await page.goto('/spend');
  await openAdd(page);
  await page.getByLabel('Note (optional)').fill('Lunch');
  await page
    .locator('input[type="file"][aria-label="Scan with Camera / Upload"]')
    .setInputFiles(await picture(page, ['ANNA STORES', 'Date 05/12/2026', 'Grand Total 1234.50']));
  await expect(page.getByRole('status').filter({ hasText: 'Check the details' })).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByRole('spinbutton', { name: /Amount/ })).toHaveValue('1234.5');
  await expect(page.getByLabel('Note (optional)')).toHaveValue('Lunch');
  await expect(page.locator('input[type="date"]').first()).toHaveValue('2026-12-05');
  expect(sb.rows('expenses')).toHaveLength(0);
});
