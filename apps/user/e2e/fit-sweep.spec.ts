import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';
import { layoutProblems, overlaps } from './fits';

/**
 * On small phones, in English and Malayalam: nothing on any screen pokes out past the screen
 * or its box, no button label breaks onto two lines, and no text sits on top of other text.
 */
const PW = 'Str0ng!Passw0rd';

const SCREENS = [
  '/',
  '/debts',
  '/debts/plan',
  '/debts/breakdown',
  '/debts/cards',
  '/savings/investments',
  '/savings/goals',
  '/savings/retire',
  '/savings/compare',
  '/savings/budget',
  '/split',
  '/business',
  '/calendar',
  '/emi',
  '/prepay',
  '/data',
  '/reminders',
  '/spend',
  '/report',
  '/money-date',
  '/profile',
  '/password',
  '/help',
  '/help/faq',
  '/help/guides/business',
  '/learn/basics',
  '/learn/safety',
  '/learn/quiz',
  '/tools/rules',
  '/tools/loan',
  '/tools/small',
  '/tools/hike',
  '/privacy',
  '/terms',
];
const STATES = ['validation', 'empty', 'error', 'offline'];
const STATE_SCREENS = [
  '/debts',
  '/savings/investments',
  '/savings/goals',
  '/split',
  '/business',
  '/spend',
  '/calendar',
  '/report',
];

async function signIn(page: Page, lang: string) {
  const sb = new FakeSupabase();
  await sb.install(page);
  await page.addInitScript((l) => localStorage.setItem('dft.lang', l), lang);
  // The account's saved language, so the app stays in it after sign-in.
  const u = sb.addUser({
    email: 'asha@example.com',
    password: PW,
    fullName: 'Asha Menon',
    lang: lang as 'en' | 'ml',
  });
  sb.rows('user_settings').push({ user_id: u.id, strategy: 'avalanche', extra_monthly: 0 });
  await page.goto('/signin');
  await page.locator('input[type=password]').fill(PW);
  await page
    .locator('input[name=identifier], input[type=email], input[type=text]')
    .first()
    .fill('asha@example.com');
  await page.locator('form button[type=submit]').click();
  await page
    .locator(
      '[data-testid=load-sample], button:has-text("Load sample data"), button:has-text("സാമ്പിൾ")',
    )
    .first()
    .click();
  await expect(page.locator('h1').first()).toBeVisible();
  await page.waitForTimeout(800);
  await expect(page.locator('html')).toHaveAttribute('lang', lang);
  return sb;
}

async function check(page: Page, where: string, out: string[]) {
  await page.waitForTimeout(500);
  for (const p of await layoutProblems(page.locator('body'))) out.push(`${where}: ${p}`);
  // Text drawn over other text, a screen at a time down the page.
  const tall = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < tall; y += 600) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await page.waitForTimeout(60);
    for (const p of await overlaps(page.locator('body'))) out.push(`${where}: ${p}`);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
}

for (const lang of ['en', 'ml'])
  for (const width of [320, 360, 1280])
    test(`every screen fits at ${width}px in ${lang}`, async ({ page }, info) => {
      test.skip(info.project.name !== 'phone');
      test.setTimeout(240_000);
      await page.setViewportSize({ width, height: 740 });
      await signIn(page, lang);
      const out: string[] = [];
      for (const s of SCREENS) {
        await page.goto(s);
        await expect(page.locator('h1').first()).toBeVisible();
        await check(page, s, out);
      }
      // The first sample project and split group, with every tab.
      await page.goto('/business');
      await page.locator('main button').filter({ hasText: /2026/ }).first().click();
      await expect(page.locator('h1')).toBeVisible();
      const base = new URL(page.url()).hash.replace('#', '') || new URL(page.url()).pathname;
      for (const tab of ['', '/expenses', '/products', '/orders', '/settle', '/settings']) {
        await page.goto(base + tab);
        await check(page, `business${tab || '/overview'}`, out);
      }
      await page.goto('/split');
      const g = page
        .locator('main a[href*="/split/"], main button')
        .filter({ hasText: /\w/ })
        .first();
      if (await g.count()) {
        await g.click();
        await check(page, 'split group', out);
      }
      for (const s of STATE_SCREENS)
        for (const st of STATES) {
          await page.goto(`${s}?state=${st}`);
          await check(page, `${s}?state=${st}`, out);
        }
      // Every form behind the + button, then the business forms.
      await page.goto('/');
      await page.locator('header button').last().click();
      const options = await page.getByRole('dialog').locator('button').count();
      await page.keyboard.press('Escape');
      for (let i = 1; i < options; i++) {
        await page.goto('/');
        await page.locator('header button').last().click();
        const menu = page.getByRole('dialog');
        await check(page, 'add menu', out);
        await menu.locator('button').nth(i).click();
        await page.waitForTimeout(300);
        // A picker (type of investment, which group) leads to the form itself.
        const pick = page.getByRole('dialog').locator('[aria-pressed], ul button, li button');
        if (await pick.count()) {
          await check(page, `add form ${i} (picker)`, out);
          await pick.first().click();
        }
        await check(page, `add form ${i}`, out);
        await page.keyboard.press('Escape');
      }
      await page.goto('/business');
      await page.locator('main button').first().click();
      await check(page, 'new business project', out);
      await page.keyboard.press('Escape');
      for (const tab of ['/expenses', '/products', '/orders']) {
        await page.goto(base + tab);
        await page.locator('main button').filter({ hasText: /\S/ }).first().click();
        await check(page, `business${tab} form`, out);
        await page.keyboard.press('Escape');
      }
      // Menu and the + menu.
      await page.goto('/');
      await page.locator('header button[aria-haspopup], header button').first().click();
      await check(page, 'menu', out);
      await page.keyboard.press('Escape');
      // Still in the language the sweep is for.
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      expect(out, out.join('\n')).toEqual([]);
    });
