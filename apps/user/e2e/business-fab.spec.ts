import { expect, test, type Page } from '@playwright/test';
import { expectFits } from './fits';
import { FakeSupabase } from './fake-supabase';

const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;

async function signInWithSample(page: Page) {
  const u = sb.addUser({ email: 'anu@example.com', password: PW, fullName: 'Anu Thomas' });
  sb.rows('user_settings').push({ user_id: u.id, strategy: 'avalanche', extra_monthly: 0 });
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('anu@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByText('You can be debt-free by')).toBeVisible();
}

async function openProject(page: Page) {
  await page.goto('/business');
  await page.getByRole('button', { name: /Christmas plum cake/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Christmas plum cake/ })).toBeVisible();
}

const NAMES = ['Add to project', 'Add expense', 'New order', 'Add product'];
async function expectNoFab(page: Page) {
  for (const name of NAMES)
    await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
}

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
});

test('Overview: + opens a menu with Add expense and New order', async ({ page }) => {
  await signInWithSample(page);
  await openProject(page);
  const fab = page.getByRole('button', { name: 'Add to project' });
  await fab.click();
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('menuitem', { name: 'Add expense' })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'New order' })).toBeVisible();
  await expect(fab).toHaveAttribute('aria-expanded', 'true');
});

test('Overview: menu → Add expense opens the form, closing it returns focus to the +', async ({
  page,
}) => {
  await signInWithSample(page);
  await openProject(page);
  await page.getByRole('button', { name: 'Add to project' }).click();
  await page.getByRole('menuitem', { name: 'Add expense' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('menu')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Add to project' })).toBeFocused();
});

test('Overview: Esc and an outside tap close the menu and refocus the +', async ({ page }) => {
  await signInWithSample(page);
  await openProject(page);
  const fab = page.getByRole('button', { name: 'Add to project' });
  await fab.click();
  await expect(page.getByRole('menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toBeHidden();
  await expect(fab).toBeFocused();
  await fab.click();
  await expect(page.getByRole('menu')).toBeVisible();
  await page.mouse.click(20, 300);
  await expect(page.getByRole('menu')).toBeHidden();
  await expect(fab).toBeFocused();
});

test('Overview: menu → New order opens the order form', async ({ page }) => {
  await signInWithSample(page);
  await openProject(page);
  await page.getByRole('button', { name: 'Add to project' }).click();
  await page.getByRole('menuitem', { name: 'New order' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

for (const [tab, name] of [
  ['Expenses', 'Add expense'],
  ['Orders', 'New order'],
  ['Products', 'Add product'],
] as const)
  test(`${tab}: + opens ${name} directly`, async ({ page }) => {
    await signInWithSample(page);
    await openProject(page);
    await page.getByRole('link', { name: tab, exact: true }).click();
    await page.getByRole('button', { name, exact: true }).last().click();
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(page.getByRole('dialog')).toBeVisible();
  });

test('Settle up and Settings: no +', async ({ page }) => {
  await signInWithSample(page);
  await openProject(page);
  for (const tab of ['Settle up', 'Settings']) {
    await page.getByRole('link', { name: tab, exact: true }).click();
    await expect(page.getByRole('link', { name: tab, exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expectNoFab(page);
  }
});

test('Invoice page: no +', async ({ page }) => {
  await signInWithSample(page);
  await openProject(page);
  await page.getByRole('link', { name: 'Orders', exact: true }).click();
  await page
    .getByRole('article', { name: 'Meera Nair' })
    .getByRole('button', { name: 'Invoice' })
    .click();
  await expect(page.getByRole('heading', { level: 2, name: 'Invoice' })).toBeVisible();
  await expectNoFab(page);
});

test('Closed project: no + on any tab, and it returns when reopened', async ({ page }) => {
  await signInWithSample(page);
  await openProject(page);
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Close project' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Close project' }).click();
  await expect(page.getByText(/This project is closed/)).toBeVisible();
  for (const tab of ['Overview', 'Expenses', 'Orders', 'Products']) {
    await page.getByRole('link', { name: tab, exact: true }).click();
    await expectNoFab(page);
  }
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Reopen project' }).click();
  await page.getByRole('link', { name: 'Expenses', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Add expense', exact: true }).first(),
  ).toBeVisible();
});

test('Phone: the top Add buttons are hidden, the + is not', async ({ page }) => {
  test.skip(page.viewportSize()!.width > 760, 'phone only');
  await signInWithSample(page);
  await openProject(page);
  const vh = page.viewportSize()!.height;
  for (const [tab, name] of [
    ['Expenses', 'Add expense'],
    ['Orders', 'New order'],
    ['Products', 'Add product'],
  ] as const) {
    await page.getByRole('link', { name: tab, exact: true }).click();
    // includeHidden: the hidden top button is left out of the accessibility tree otherwise.
    const buttons = page.getByRole('button', { name, exact: true, includeHidden: true });
    await expect(buttons).toHaveCount(2); // the top button (hidden on phones) and the +
    await expect(buttons.first()).toBeHidden();
    const fab = buttons.last();
    await expect(fab).toBeVisible();
    const box = (await fab.boundingBox())!;
    expect([Math.round(box.width), Math.round(box.height)]).toEqual([54, 54]);
    await expect.poll(async () => (await fab.boundingBox())!.y + 54).toBeLessThanOrEqual(vh - 92);
  }
});

test('Desktop: both the top button and the + show', async ({ page }) => {
  test.skip(page.viewportSize()!.width <= 760, 'desktop only');
  await signInWithSample(page);
  await openProject(page);
  await page.getByRole('link', { name: 'Expenses', exact: true }).click();
  const buttons = page.getByRole('button', { name: 'Add expense', exact: true });
  await expect(buttons).toHaveCount(2);
  await expect(buttons.first()).toBeVisible();
  const { width, height } = page.viewportSize()!;
  await expect
    .poll(async () => {
      const box = (await buttons.last().boundingBox())!;
      return [width - (box.x + box.width), height - (box.y + box.height)].map((n) => Math.round(n));
    })
    .toEqual([24, 24]);
});

test('The last row scrolls above the +', async ({ page }) => {
  await signInWithSample(page);
  await openProject(page);
  await page.getByRole('link', { name: 'Expenses', exact: true }).click();
  const fab = page.getByRole('button', { name: 'Add expense', exact: true }).last();
  await expect(fab).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const last = page.locator('[data-bill]').last();
  await expect(last).toBeVisible();
  await expect
    .poll(async () => {
      const l = (await last.boundingBox())!;
      const f = (await fab.boundingBox())!;
      return l.y + l.height <= f.y;
    })
    .toBe(true);
});

test('Malayalam: menu labels fit at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await signInWithSample(page);
  await page.evaluate(() => localStorage.setItem('dft.lang', 'ml'));
  await page.goto('/business');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ml');
  await page.getByRole('button', { name: /Christmas plum cake/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Christmas plum cake/ })).toBeVisible();
  await page.locator('[aria-haspopup=menu]').click();
  const menu = page.getByRole('menu');
  await expect(menu).toBeVisible();
  await expectFits(menu);
  expect((await menu.boundingBox())!.x).toBeGreaterThanOrEqual(0);
});

test('Toast stays visible above the +', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await signInWithSample(page);
  // A customer with no phone: Remind copies the message and shows a toast.
  for (const o of sb.rows('bpt_orders')) o.customer_phone = '';
  await openProject(page);
  await page.getByRole('link', { name: 'Orders', exact: true }).click();
  await page
    .getByRole('article', { name: 'Meera Nair' })
    .getByRole('button', { name: 'Remind' })
    .click();
  const toast = page.getByRole('status').getByText(/no phone number/);
  await expect(toast).toBeVisible();
  await toast.click({ trial: true });
});
