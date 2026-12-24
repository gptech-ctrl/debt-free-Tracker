import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from '../e2e/fake-supabase';
import { SUPABASE } from '../playwright.pages.config';

const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;

/** Fails the test on any Content-Security-Policy violation or page error. */
function watch(page: Page): string[] {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (/Content Security Policy|Refused to/i.test(m.text())) problems.push(m.text());
  });
  return problems;
}

test.describe('app flows', () => {
  // Service workers off here so page.route sees every request.
  test.use({ serviceWorkers: 'block' });

  test.beforeEach(async ({ page }) => {
    sb = new FakeSupabase(SUPABASE);
    await sb.install(page);
  });

  test('reel links open the free tools without an account', async ({ page }) => {
    const problems = watch(page);
    await page.goto('/debt-free/#/tools/loan?bal=48600&rate=11&emi=1809&extra=3500');
    await expect(page.getByRole('heading', { level: 1, name: 'Free money tools' })).toBeVisible();
    await expect(page.getByText('EMIs left').locator('..')).toContainText('31');
    await expect(page.getByText('Months sooner').locator('..')).toContainText('21');
    await page.getByRole('link', { name: 'Money rules' }).click();
    await expect(page).toHaveURL(/\/debt-free\/#\/tools\/rules$/);
    await page.getByLabel('Monthly take-home income (₹)').fill('30000');
    await expect(page.locator('[data-jar="savings"]')).toContainText('₹6,000');
    await page.goto('/debt-free/#/learn/quiz');
    await expect(page.getByRole('heading', { level: 1, name: 'Learn' })).toBeVisible();
    await page.getByRole('link', { name: 'Module 1: Money basics' }).click();
    await expect(page).toHaveURL(/\/debt-free\/#\/learn\/basics$/);
    await expect(page.locator('[data-lesson]')).toHaveCount(10);
    expect(problems).toEqual([]);
  });

  test('user app: sign in and move around with #/ routes under /debt-free/', async ({ page }) => {
    const problems = watch(page);
    sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' });
    await page.goto('/debt-free/');
    await expect(page).toHaveURL(/\/debt-free\/#\/signin$/);
    const csp = await page
      .locator('meta[http-equiv="Content-Security-Policy"]')
      .getAttribute('content');
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain('https://*.supabase.co');
    expect(csp).not.toContain('frame-ancestors');

    await page.getByLabel('Email or mobile number').fill('asha@example.com');
    await page.getByLabel('Password', { exact: true }).fill(PW);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/debt-free\/#\/$/);

    await page.getByRole('link', { name: 'Debts' }).first().click();
    await expect(page).toHaveURL(/\/debt-free\/#\/debts$/);
    await page.reload();
    await expect(page).toHaveURL(/\/debt-free\/#\/debts$/);
    await expect(page.getByRole('link', { name: 'Debts' }).first()).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(problems).toEqual([]);
  });

  test('admin app works at /debt-free/admin/ and links back to the user app', async ({ page }) => {
    const problems = watch(page);
    sb.addUser({ email: 'admin@example.com', password: PW, fullName: 'Anand GP', role: 'admin' });
    await page.goto('/debt-free/admin');
    await expect(page).toHaveURL(/\/debt-free\/admin\/#\/signin$/);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    await page.getByLabel('Email or mobile number').fill('admin@example.com');
    await page.getByLabel('Password', { exact: true }).fill(PW);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page).not.toHaveURL(/signin/);
    const back = page.locator('a[href="../"]').first();
    await expect(back).toHaveCount(1);
    // Opens the user app in a new tab.
    const [tab] = await Promise.all([page.context().waitForEvent('page'), back.click()]);
    await expect(tab).toHaveURL(/\/debt-free\/(#\/.*)?$/);
    expect(problems).toEqual([]);
  });

  test("refuses to run inside another site's frame", async ({ page }) => {
    await page.goto('/debt-free/admin/robots.txt');
    await page.setContent(
      '<iframe src="http://localhost:4173/debt-free/" width="800" height="600"></iframe>',
    );
    const frame = page.frameLocator('iframe');
    await page.waitForTimeout(1500);
    await expect(frame.locator('#root')).toBeEmpty();
  });

  test('a profile photo can be added under the Content-Security-Policy', async ({ page }) => {
    const u = sb.addUser({
      email: 'asha@example.com',
      password: 'Str0ng!Passw0rd',
      fullName: 'Asha',
    });
    sb.rows('user_settings').push({ user_id: u.id, strategy: 'avalanche', extra_monthly: 0 });
    await page.goto('/debt-free/#/signin');
    await page.getByLabel('Email or mobile number').fill('asha@example.com');
    await page.getByLabel('Password', { exact: true }).fill('Str0ng!Passw0rd');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByTestId('safe-card')).toBeVisible();
    await page.goto('/debt-free/#/profile');
    // A real 1×1 PNG.
    await page.locator('input[type=file]').setInputFiles({
      name: 'me.png',
      mimeType: 'image/png',
      buffer: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpV5wAAAABJRU5ErkJggg==',
        'base64',
      ),
    });
    await expect(page.getByRole('button', { name: 'Remove', exact: true })).toBeVisible();
    await expect(page.getByText('Choose a JPG or PNG image.')).toHaveCount(0);
  });

  test('a bill photo is read on the phone from the sub-path', async ({ page }) => {
    const problems = watch(page);
    const u = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha' });
    sb.rows('user_settings').push({ user_id: u.id, strategy: 'avalanche', extra_monthly: 0 });
    await page.goto('/debt-free/#/signin');
    await page.getByLabel('Email or mobile number').fill('asha@example.com');
    await page.getByLabel('Password', { exact: true }).fill(PW);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByTestId('safe-card')).toBeVisible();
    await page.goto('/debt-free/#/spend');
    await page.getByRole('button', { name: 'Add an expense', exact: true }).last().click();
    const url = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 900;
      c.height = 200;
      const g = c.getContext('2d')!;
      g.fillStyle = '#fff';
      g.fillRect(0, 0, 900, 200);
      g.fillStyle = '#000';
      g.font = '40px Arial';
      g.fillText('Grand Total 1234.50', 40, 100);
      return c.toDataURL('image/png');
    });
    await page.locator('input[type=file]').setInputFiles({
      name: 'bill.png',
      mimeType: 'image/png',
      buffer: Buffer.from(url.split(',')[1]!, 'base64'),
    });
    await expect(page.getByRole('spinbutton', { name: /Amount/ })).toHaveValue('1234.5', {
      timeout: 60_000,
    });
    expect(problems).toEqual([]);
  });
});

test('service workers, install manifest and icons resolve under the sub-path', async ({ page }) => {
  sb = new FakeSupabase(SUPABASE);
  await sb.install(page);
  await page.goto('/debt-free/');
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  expect(scope).toBe('http://localhost:4173/debt-free/');

  for (const [base, icon] of [
    ['/debt-free/', 'icon-192.png'],
    ['/debt-free/admin/', 'icon-admin-192.png'],
  ] as const) {
    const res = await page.request.get(`${base}manifest.webmanifest`);
    expect(res.ok()).toBe(true);
    const m = (await res.json()) as { start_url: string; scope: string; icons: { src: string }[] };
    const at = new URL(`${base}manifest.webmanifest`, 'http://localhost:4173');
    expect(new URL(m.start_url, at).pathname).toBe(base);
    expect(new URL(m.scope, at).pathname).toBe(base);
    expect(m.icons[0]!.src).toBe(icon);
    expect((await page.request.get(new URL(m.icons[0]!.src, at).href)).ok()).toBe(true);
  }

  // The user worker serves the app shell for its own pages, but leaves /admin/ to the admin app.
  await page.goto('/debt-free/admin/');
  await expect(page.locator('meta[name="robots"]')).toHaveCount(1);
  const adminScope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  expect(adminScope).toBe('http://localhost:4173/debt-free/admin/');
});
