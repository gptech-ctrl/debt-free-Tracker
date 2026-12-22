import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

/** Alignment: boxes side by side in a form line up, however long their labels are. */
const PW = 'Str0ng!Passw0rd';

async function signIn(page: Page) {
  const sb = new FakeSupabase();
  await sb.install(page);
  const u = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' });
  sb.rows('user_settings').push({
    user_id: u.id,
    strategy: 'avalanche',
    extra_monthly: 0,
    budget: { income: 30000, preset: 'jars', salary_day: 1 },
    retirement: {},
    npv: {},
    habits: {},
    reminders: {},
    last_savings_tab: null,
  });
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
}

/** Every pair of inputs that start in the same column row has the same top edge. */
async function rowsAligned(page: Page, scope: string) {
  const boxes = await page
    .locator(`${scope} label:has(> span) > input, ${scope} label:has(> span) > select`)
    .evaluateAll((els) =>
      els
        .filter((e) => (e as HTMLElement).offsetParent)
        .map((e) => {
          const r = e.getBoundingClientRect();
          const l = e.closest('label')!.getBoundingClientRect();
          return { top: Math.round(r.top), labelTop: Math.round(l.top) };
        }),
    );
  const byRow = new Map<number, number[]>();
  for (const b of boxes) byRow.set(b.labelTop, [...(byRow.get(b.labelTop) ?? []), b.top]);
  const rows = [...byRow.values()].filter((r) => r.length > 1);
  expect(rows.length).toBeGreaterThan(0);
  for (const r of rows) expect(Math.max(...r) - Math.min(...r)).toBeLessThanOrEqual(1);
}

test('add debt form: boxes in a row line up when one label wraps', async ({ page }) => {
  await signIn(page);
  await page.goto('/debts?state=validation');
  await expect(page.getByRole('dialog')).toBeVisible();
  await rowsAligned(page, '[role=dialog]');
});

test('new investment form: boxes in a row line up', async ({ page }) => {
  await signIn(page);
  await page.goto('/savings/investments?state=validation');
  await expect(page.getByRole('dialog')).toBeVisible();
  await rowsAligned(page, '[role=dialog]');
});

test('the last row of a long page and the toast sit above the floating bar', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'phone');
  await signIn(page);
  await page.getByRole('button', { name: 'Load sample data' }).click();
  const toast = page.getByRole('status').filter({ hasText: 'Sample data added' });
  await expect(toast).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Menu' });
  const navTop = (await nav.boundingBox())!.y;
  const t = (await toast.boundingBox())!;
  expect(t.y + t.height).toBeLessThanOrEqual(navTop);
  await expect(page.getByRole('button', { name: 'Load sample data' })).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(300);
  const lastBottom = await page.evaluate(() => {
    const els = [
      ...document.querySelectorAll<HTMLElement>('main a[href], main button, main input'),
    ].filter((e) => e.offsetParent);
    return els[els.length - 1]!.getBoundingClientRect().bottom;
  });
  expect(lastBottom).toBeLessThanOrEqual(navTop);
});
