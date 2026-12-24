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
  '/notifications',
  '/sync',
  '/spend',
  '/bills',
  '/more',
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

/** A shop tab with a long name, a purchase and a part payment (v2). */
function seedTab(sb: FakeSupabase, uid: string) {
  sb.rows('credit_tabs').push({
    id: 'fit-tab',
    user_id: uid,
    shop: 'Sree Krishna Paints and Hardware Traders',
    purpose: 'Home painting, two bedrooms and the hall',
    clear_by: '2027-01-15',
    opened_on: '2026-11-28',
    closed_at: null,
  });
  sb.rows('expenses').push({
    id: 'fit-tab-e',
    user_id: uid,
    amount: 3843210,
    jar: 'needs',
    category: 'other',
    note: 'Paint, putty, primer, brushes, rollers and masking tape',
    spent_on: '2026-11-28',
    paid_with: null,
    tab_id: 'fit-tab',
  });
  sb.rows('tab_payments').push({
    id: 'fit-tab-p',
    user_id: uid,
    tab_id: 'fit-tab',
    amount: 1500000,
    paid_on: '2026-12-10',
    mode: 'upi',
    note: null,
  });
}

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
  seedTab(sb, u.id);
  // Rent with long words, on Rent & bills and in Home's Due now.
  sb.rows('recurring_bills').push({
    id: 'fit-bill',
    user_id: u.id,
    project_id: null,
    kind: 'rent',
    name: 'House rent for the flat near the railway station',
    details: 'Paid to Sree Krishna Menon by bank transfer',
    amount: 1234567,
    every_months: 1,
    start_date: '2026-11-28',
    paid_count: 0,
    last_entry: null,
  });
  // A debit card on the Cards page. Very long names are cut on purpose; cards.spec.ts checks those.
  sb.rows('debts').push({
    id: 'fit-debit',
    user_id: u.id,
    type: 'card',
    card_kind: 'debit',
    name: 'Salary account for the household',
    lender: 'South Indian Bank',
    balance: 0,
    closed: false,
    created_at: '2026-12-01T00:00:00Z',
  });
  // A long inbox line with an unread count on the bell.
  sb.rows('app_notifications').push({
    id: 1,
    user_id: u.id,
    kind: 'biz_activity',
    vars: {
      what: 'bill_pay_add',
      project: 'Sree Krishna Pickles and Home Foods',
      who: 'Riya Thomas',
      name: 'Anu Varghese',
      title: 'Dry fruits and spices for the festival batch',
      amount: 1234567,
    },
    url: '/business',
    read_at: null,
    created_at: new Date().toISOString(),
  });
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
      // Every tab in the bar is tall enough to tap and its label stays inside the pill.
      const tabs = await page.locator('nav:has(> i)').evaluate((nav) => {
        const n = nav.getBoundingClientRect();
        return [...nav.querySelectorAll('a')].map((a) => {
          const r = a.getBoundingClientRect();
          const l = a.querySelector('span')!.getBoundingClientRect();
          return {
            name: a.textContent,
            tall: r.height >= 44,
            inside:
              l.left >= n.left &&
              l.right <= n.right &&
              l.top >= n.top &&
              l.bottom <= n.bottom &&
              l.left >= r.left - 1 &&
              l.right <= r.right + 1,
          };
        });
      });
      for (const t of tabs) if (!t.tall || !t.inside) out.push(`bar tab: ${JSON.stringify(t)}`);
      for (const s of ['/spend/tabs/fit-tab']) {
        await page.goto(s);
        await expect(page.locator('h1').first()).toBeVisible();
        await check(page, s, out);
        await page
          .getByRole('button', { name: /Pay|കൊടുക്കുക/ })
          .first()
          .click();
        await check(page, `${s} pay sheet`, out);
        await page.keyboard.press('Escape');
      }
      await page.goto('/spend');
      const openTab = page.locator('#tabs button').last();
      if (await openTab.count()) {
        await openTab.click();
        await check(page, '/spend open tab sheet', out);
        await page.keyboard.press('Escape');
      }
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
        await page.waitForLoadState('networkidle');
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
      await page.locator('[data-tour="add"]:visible').click();
      const options = await page.getByRole('dialog').locator('button').count();
      await page.keyboard.press('Escape');
      for (let i = 1; i < options; i++) {
        await page.goto('/');
        await page.locator('[data-tour="add"]:visible').click();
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
      await page.locator('main button:visible').first().click();
      await check(page, 'new business project', out);
      await page.keyboard.press('Escape');
      for (const tab of ['/expenses', '/products', '/orders']) {
        await page.goto(base + tab);
        await page.locator('main button').last().click();
        await check(page, `business${tab} form`, out);
        await page.keyboard.press('Escape');
      }
      // A bill not paid yet (v2): the form's three choices, the list row and the pay sheet.
      await page.goto(base + '/expenses');
      await page.waitForLoadState('networkidle');
      await page.locator('main button').last().click();
      const bill = page.getByRole('dialog');
      await bill.locator('input[name=title]').fill('Dry fruits and nuts from the wholesale market');
      await bill.locator('input[name=amount]').fill('1234567');
      const paidQ = bill.locator('[role=group]').nth(1).locator('button');
      await paidQ.nth(1).click();
      await check(page, 'business bill form (part paid)', out);
      await paidQ.nth(2).click();
      await check(page, 'business bill form (not paid)', out);
      await bill.locator('button[type=submit]').click();
      await expect(bill).toBeHidden();
      await check(page, 'business expenses with an unpaid bill', out);
      await page.locator('[data-bill] button[class*=payNone]').first().click();
      await check(page, 'business pay a bill', out);
      await page.keyboard.press('Escape');
      await page.goto(base);
      await check(page, 'business overview with bills to pay', out);
      // Business reports: all partners, then one partner (v2 §6).
      await page.goto('/business/reports');
      await expect(page.locator('main [aria-pressed]').first()).toBeVisible();
      await check(page, 'business reports', out);
      await page.locator('main [aria-pressed]').nth(1).click();
      await check(page, 'business reports, one partner', out);
      // Menu and the + menu.
      await page.goto('/');
      // Phones have no header: their menu is the More screen.
      const menu = page.locator('header button:visible').first();
      if (await menu.count()) await menu.click();
      else await page.goto('/more');
      await check(page, 'menu', out);
      await page.keyboard.press('Escape');
      // Still in the language the sweep is for.
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      expect(out, out.join('\n')).toEqual([]);
    });
