import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from '../e2e/fake-supabase';
import { SUPABASE } from '../playwright.pages.config';

// Clicks through every screen of the GitHub Pages build like a user would: every link and
// every button, on a desktop and a phone screen. A link must stay inside the app and land on a
// screen; a button must visibly do something; nothing may throw.

const PW = 'Str0ng!Passw0rd';
const BASE = '/debt-free/';
const SCREENS = [
  '/',
  '/debts',
  '/debts/plan',
  '/debts/breakdown',
  '/debts/cards',
  '/savings/investments',
  '/savings/goals',
  '/savings/retirement',
  '/savings/compare',
  '/savings/budget',
  '/split',
  '/calendar',
  '/profile',
  '/password',
  '/emi',
  '/prepay',
  '/data',
  '/reminders',
  '/spend',
  '/money-date',
  '/report',
  '/tools/rules',
  '/tools/loan',
  '/tools/small',
  '/tools/hike',
  '/learn/basics',
  '/learn/safety',
  '/learn/quiz',
];
// Screens open without an account.
const PUBLIC = [
  '/signin',
  '/signup',
  '/forgot',
  '/tools/rules',
  '/tools/loan',
  '/learn/basics',
  '/learn/quiz',
  '/privacy',
  '/terms',
];
// Buttons that destroy data or end the session are checked elsewhere.
const SKIP = /delete|erase|sign out|remove|clear|restore|reset|undo|×|close|cancel|log out/i;

async function signIn(page: Page, sb: FakeSupabase) {
  // Signed in as an admin next to another member's data, like the live site: an admin's
  // policy can read every row, and the app must still show only their own.
  const other = sb.addUser({ email: 'ravi@example.com', password: PW, fullName: 'Ravi Kumar' });
  const me = sb.addUser({
    email: 'asha@example.com',
    password: PW,
    fullName: 'Asha Menon',
    role: 'admin',
  });
  for (const [id, income] of [
    [other.id, 90000],
    [me.id, 30000],
  ] as const)
    sb.rows('user_settings').push({
      user_id: id,
      strategy: 'avalanche',
      extra_monthly: 0,
      budget: { income, preset: 'jars', salary_day: 1 },
      retirement: {},
      npv: {},
      habits: {},
      reminders: {},
      last_savings_tab: null,
    });
  sb.rows('expenses').push({
    id: 'e-other',
    user_id: other.id,
    amount: 777,
    jar: 'needs',
    category: 'food',
    note: 'Ravi lunch',
    spent_on: new Date().toISOString().slice(0, 10),
    created_at: new Date().toISOString(),
  });
  await page.goto(`${BASE}#/signin`);
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByText('This is sample data')).toBeVisible();
}

async function open(page: Page, path: string) {
  const url = `${BASE}#${path}`;
  // A hash-only goto keeps the page, so a sheet opened by the last action (some open a moment
  // later, from an effect) would cover this screen: always start from a fresh page.
  if (!page.url().endsWith(url)) await page.goto(url);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 8000 });
  await page.waitForTimeout(300);
}

/** Counts DOM mutations and URL changes caused by one action. */
async function effectOf(page: Page, act: () => Promise<void>): Promise<boolean> {
  let other = false; // a download, a file picker or the print dialog counts as doing something
  const hit = () => (other = true);
  page.on('download', hit);
  page.on('filechooser', hit);
  await page.evaluate(() => {
    const w = window as unknown as {
      __m: number;
      __u: string;
      __o?: MutationObserver;
      print: () => void;
    };
    w.__m = 0;
    w.print = () => void (w.__m += 1); // headless has no print dialog; count the call
    w.__u = location.href;
    w.__o?.disconnect();
    w.__o = new MutationObserver((l) => (w.__m += l.length));
    w.__o.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
  });
  await act();
  await page.waitForTimeout(450);
  page.off('download', hit);
  page.off('filechooser', hit);
  if (other) return true;
  return page
    .evaluate(() => {
      const w = window as unknown as { __m: number; __u: string };
      return w.__m > 0 || w.__u !== location.href;
    })
    .catch(() => true); // navigated away: the page changed
}

test.describe.configure({ mode: 'parallel' });
test.use({ serviceWorkers: 'block' });

for (const viewport of [
  { name: 'desktop', width: 1280, height: 900 },
  { name: 'phone', width: 390, height: 844 },
]) {
  for (const path of [...SCREENS, 'DRAWER', ...PUBLIC.map((p) => `public:${p}`)]) {
    test(`${viewport.name} ${path}: links and buttons work`, async ({ page }) => {
      test.setTimeout(5 * 60_000);
      await page.setViewportSize(viewport);
      const sb = new FakeSupabase(SUPABASE);
      await sb.install(page);
      const problems: string[] = [];
      const report = (m: string) => {
        problems.push(m);
        console.log(`PROBLEM [${viewport.name}] ${m}`);
      };
      page.on('pageerror', (e) => report(`${path}: page error: ${e.message}`));
      page.on('console', (m) => {
        if (
          m.type() === 'error' &&
          !/Failed to load resource|realtime\/v1\/websocket/.test(m.text())
        )
          report(`${path}: console error: ${m.text().slice(0, 200)}`);
      });
      if (path.startsWith('public:'))
        return crawlScreen(page, path.slice(7), report).then(() => expect(problems).toEqual([]));
      await signIn(page, sb);
      if (path === 'DRAWER') await crawlDrawer(page, report);
      else await crawlScreen(page, path, report);
      expect(problems).toEqual([]);
    });
  }
}

async function crawlScreen(page: Page, path: string, report: (m: string) => void) {
  await open(page, path);
  // Links: must stay in the app and show a screen.
  const links = await page
    .locator('main a[href], header a[href]')
    .evaluateAll((as) =>
      as
        .filter((a) => (a as HTMLElement).offsetParent !== null)
        .map((a) => ({ href: a.getAttribute('href')!, text: (a.textContent ?? '').trim() })),
    );
  for (const l of [...new Map(links.map((x) => [x.href + x.text, x])).values()]) {
    if (/^(https?:|mailto:|tel:)/.test(l.href)) continue;
    if (!l.href.startsWith('#/')) {
      report(`${path}: link "${l.text}" leaves the app (href="${l.href}")`);
      continue;
    }
    await open(page, path);
    const a = page.locator(`a[href="${l.href}"]:visible`).filter({ hasText: l.text }).first();
    if (!(await a.count())) continue;
    await a
      .click({ timeout: 3000 })
      .catch(() => report(`${path}: link "${l.text}" can't be clicked`));
    const ok = await expect(page.getByRole('heading', { level: 1 }).first())
      .toBeVisible({ timeout: 5000 })
      .then(() => true)
      .catch(() => false);
    const url = page.url();
    const want = l.href.slice(1).split('?')[0]!;
    if (!url.includes(`${BASE}#/`)) report(`${path}: link "${l.text}" went to ${url}`);
    else if (!ok) report(`${path}: link "${l.text}" (${l.href}) shows no screen`);
    else if (want !== '/' && new URL(url).hash.replace(/^#/, '').split('?')[0] === '/')
      report(`${path}: link "${l.text}" (${l.href}) bounced to Home`);
  }

  // Buttons: each must do something visible.
  await open(page, path);
  const names = await page.locator('main button, header button').evaluateAll((bs) =>
    bs
      .filter(
        (b) =>
          (b as HTMLElement).offsetParent !== null &&
          !(b as HTMLButtonElement).disabled &&
          // Already selected: clicking it again rightly changes nothing.
          b.getAttribute('aria-pressed') !== 'true' &&
          b.getAttribute('aria-checked') !== 'true',
      )
      .map((b) => (b.getAttribute('aria-label') || b.textContent || '').trim())
      .filter(Boolean),
  );
  for (const name of [...new Set(names)]) {
    if (SKIP.test(name)) continue;
    await open(page, path);
    const b = page.getByRole('button', { name, exact: true }).first();
    if (!(await b.isVisible().catch(() => false))) continue;
    if (await b.isDisabled()) continue;
    const did = await effectOf(page, () => b.click({ timeout: 3000 }).catch(() => {}));
    if (!did) report(`${path}: button "${name}" does nothing`);
  }
}

async function crawlDrawer(page: Page, report: (m: string) => void) {
  await open(page, '/');
  await page.getByRole('button', { name: 'Menu' }).first().click();
  const items = await page
    .getByRole('dialog')
    .locator('a, button')
    .evaluateAll((els) => els.map((e) => (e.textContent ?? '').trim()).filter(Boolean));
  for (const name of items) {
    if (SKIP.test(name) || /English|മലയാളം|Install/.test(name)) continue;
    await open(page, '/');
    await page.getByRole('button', { name: 'Menu' }).first().click();
    const el = page.getByRole('dialog').getByText(name, { exact: true }).first();
    const did = await effectOf(page, () => el.click({ timeout: 3000 }).catch(() => {}));
    if (!did) report(`drawer: "${name}" does nothing`);
    else if (!page.url().includes(BASE)) report(`drawer: "${name}" left the app (${page.url()})`);
  }
}
