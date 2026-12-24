import { allDebts, openAdd } from './redesign-helpers';
import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

/** Offline: loaded data stays, changes are kept on the phone and synced later; a few need the internet. */
const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;

async function signIn(page: Page): Promise<string> {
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
  return u.id;
}

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
});

test('an expense logged offline waits on the phone, then syncs once, when back online', async ({
  page,
  context,
}) => {
  await signIn(page);
  await page.goto('/spend');
  await expect(page.getByTestId('spend-pills')).toBeVisible();

  await context.setOffline(true);
  const banner = page.getByRole('status').filter({ hasText: "You're offline" });
  await expect(banner).toContainText('Changes save on this phone');
  await openAdd(page);
  await page.getByLabel('Amount (₹)').fill('250');
  await page.getByRole('button', { name: 'Groceries', exact: true }).click();
  await expect(banner).toContainText('1 change waiting to sync.');
  await expect(page.getByTestId('spend-list').getByText('Waiting to sync')).toBeVisible();
  expect(sb.rows('expenses')).toHaveLength(0);

  await context.setOffline(false);
  await expect(page.getByText('Synced 1 changes.')).toBeVisible();
  await expect(page.getByTestId('spend-list').getByText('Waiting to sync')).toHaveCount(0);
  expect(sb.rows('expenses')).toHaveLength(1);
  expect(sb.rows('expenses')[0]).toMatchObject({ amount: 250, category: 'groceries' });
  await expect(banner).toHaveCount(0);
});

test('a queued expense sent twice still makes one row', async ({ page }) => {
  const uid = await signIn(page);
  const id = '30000000-0000-4000-8000-000000000001';
  const item = {
    id,
    amount: 99,
    jar: 'wants',
    category: 'shopping',
    note: '',
    spentOn: new Date().toISOString().slice(0, 10),
    paidWith: null,
  };
  // The first send got through but the answer was lost, so the item is still queued.
  sb.rows('expenses').push({
    id,
    user_id: uid,
    amount: 99,
    jar: 'wants',
    category: 'shopping',
    note: null,
    spent_on: item.spentOn,
    paid_with: null,
    created_at: new Date().toISOString(),
  });
  await page.evaluate(
    ([uid, it]) => localStorage.setItem(`dft.outbox.${uid}`, JSON.stringify([it])),
    [uid, item] as const,
  );
  await page.reload();
  await expect(page.getByText('Synced 1 changes.')).toBeVisible();
  expect(sb.rows('expenses').filter((r) => r.id === id)).toHaveLength(1);
});

/** Goes to a More item inside the app (screens offline only open if already loaded). */
async function more(page: Page, item: string) {
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'More' }).click();
  await page.getByRole('region', { name: 'More' }).getByRole('button', { name: item }).click();
}

const NEEDS_NET = 'This needs the internet.';

test('offline: a debt edit saves instantly; password, restore, erase, delete account, push on, and an unviewed receipt are disabled with "This needs the internet."', async ({
  page,
  context,
}) => {
  const uid = await signIn(page);
  sb.rows('debts').push({
    id: 'debt-1',
    user_id: uid,
    type: 'paylater',
    name: 'LazyPay',
    balance: 10000,
    original_amount: 10000,
    interest_rate: 0,
    due_date: '2027-01-05',
    closed: false,
    is_sample: false,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  });
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByText('You can be debt-free by')).toBeVisible();
  // A bill whose receipt was uploaded from another phone: never opened on this one.
  const bill = sb.rows('bpt_expenses')[0]!;
  bill.receipt_path = `${String(bill.project_id)}/r1.png`;
  const title = String(bill.title);

  // Open each screen once while online, so its code is on the phone.
  const tabs = page.getByRole('navigation', { name: 'Menu' });
  await tabs.getByRole('link', { name: 'Business' }).click();
  await page.getByRole('button', { name: /Christmas plum cake/ }).click();
  await page.getByRole('link', { name: 'Expenses', exact: true }).click();
  await page.locator(`[data-bill="${title}"]`).getByRole('button', { name: title }).click();
  const sheet = page.getByRole('dialog', { name: 'Edit expense' });
  await expect(sheet.getByRole('button', { name: 'View receipt' })).toBeEnabled();
  await sheet.getByRole('button', { name: 'Close', exact: true }).click();
  await tabs.getByRole('link', { name: 'Debts' }).click();
  await allDebts(page);
  await expect(page.getByRole('button', { name: /LazyPay/ }).first()).toBeVisible();
  for (const item of ['Change password', 'Your data', 'Reminders']) {
    await more(page, item);
    await expect(page.getByRole('heading', { level: 1, name: item })).toBeVisible();
  }

  await context.setOffline(true);
  // A debt edit closes at once and waits to sync.
  await tabs.getByRole('link', { name: 'Debts' }).click();
  await allDebts(page);
  await page
    .getByRole('button', { name: /LazyPay/ })
    .first()
    .click();
  await page.getByRole('dialog').getByRole('button', { name: 'Edit', exact: true }).click();
  const edit = page.getByRole('dialog', { name: 'Edit debt' });
  await edit.getByLabel('Name *').fill('LazyPay Later');
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect(edit).toBeHidden({ timeout: 2000 });
  await expect(page.getByRole('button', { name: /LazyPay Later/ }).first()).toBeVisible();
  await expect(page.locator('main').getByText('Waiting to sync').first()).toBeVisible();
  expect(sb.rows('debts').find((d) => d.id === 'debt-1')!.name).toBe('LazyPay');

  await more(page, 'Change password');
  await expect(page.getByRole('button', { name: 'Change password' })).toBeDisabled();
  await expect(page.locator('main').getByText(NEEDS_NET)).toBeVisible();

  await more(page, 'Your data');
  await expect(page.getByRole('button', { name: 'Restore from file' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Erase all data' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Load sample data' })).toBeDisabled();
  await expect(page.locator('main').getByText(NEEDS_NET).first()).toBeVisible();

  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'More' }).click();
  await page
    .getByRole('region', { name: 'More' })
    .getByRole('button', { name: 'Delete my account' })
    .click();
  const del = page.getByRole('dialog', { name: 'Delete your account?' });
  await expect(del.getByRole('button', { name: 'Delete my account' })).toBeDisabled();
  await expect(del.getByText(NEEDS_NET)).toBeVisible();
  await del.getByRole('button', { name: 'Cancel' }).click();

  await more(page, 'Reminders');
  const push = page.getByRole('switch', { name: 'Enable phone notifications' });
  await expect(push).toBeDisabled();
  await expect(page.locator('main').getByText(NEEDS_NET)).toBeVisible();
  // Other reminder settings still save offline.
  await expect(
    page.getByRole('switch', { name: 'Goal deposit reminders on the 1st' }),
  ).toBeEnabled();

  await tabs.getByRole('link', { name: 'Business' }).click();
  await page.getByRole('button', { name: /Christmas plum cake/ }).click();
  await page.getByRole('link', { name: 'Expenses', exact: true }).click();
  await page.locator(`[data-bill="${title}"]`).getByRole('button', { name: title }).click();
  await expect(sheet.getByRole('button', { name: 'View receipt' })).toBeDisabled();
  await expect(sheet.getByText(NEEDS_NET)).toBeVisible();
  await sheet.getByRole('button', { name: 'Close', exact: true }).click();

  await context.setOffline(false);
  await expect
    .poll(() => sb.rows('debts').find((d) => d.id === 'debt-1')!.name)
    .toBe('LazyPay Later');
});

test('sign out with 2 waiting shows the warning and keeps them', async ({ page, context }) => {
  await signIn(page);
  // The More screen's code is loaded while online.
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'More' }).click();
  await expect(page.getByRole('region', { name: 'More' })).toBeVisible();
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Spend' }).click();
  await expect(page.getByTestId('spend-pills')).toBeVisible();

  await context.setOffline(true);
  await openAdd(page);
  await page.getByLabel('Amount (₹)').fill('250');
  await page.getByRole('button', { name: 'Groceries', exact: true }).click();
  await expect(page.getByText('1 change waiting to sync.')).toBeVisible();
  await openAdd(page);
  await page.getByLabel('Amount (₹)').fill('80');
  await page.getByRole('button', { name: 'Groceries', exact: true }).click();
  await expect(page.getByText('2 changes waiting to sync.')).toBeVisible();
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'More' }).click();
  const out = page.getByRole('region', { name: 'More' }).getByRole('button', { name: 'Sign out' });
  await out.click();
  await expect(
    page.getByText(
      "2 changes haven't synced. They stay on this phone and sync next time you sign in here.",
    ),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/more$/);
  await out.click();
  await expect(page).toHaveURL(/\/signin$/);
  // Signed out offline, the session is gone from this phone too.
  await expect
    .poll(() =>
      page.evaluate(() => Object.keys(localStorage).filter((k) => k.endsWith('-auth-token'))),
    )
    .toEqual([]);

  // Signed out, nothing is sent; signed back in, both land once, and only after the sign-in.
  await context.setOffline(false);
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Synced 2 changes.')).toBeVisible();
  // The second sign-in: the last password sign-in in the log.
  const signedIn = Math.max(
    ...sb.calls.flatMap((c, i) =>
      c.path.startsWith('POST /auth/v1/token?grant_type=password') ? [i] : [],
    ),
  );
  const sends = sb.calls.flatMap((c, i) =>
    c.path.startsWith('POST /rest/v1/expenses') ? [i] : [],
  );
  expect(sends.length).toBeGreaterThan(0);
  expect(sends.every((i) => i > signedIn)).toBe(true);
  expect(
    sb
      .rows('expenses')
      .map((e) => Number(e.amount))
      .sort((a, b) => a - b),
  ).toEqual([80, 250]);
});

// A 1×1 PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

test('a photo picked offline shows in the header from the phone, then the saved one, fresh', async ({
  page,
  context,
}) => {
  await signIn(page);
  await page.goto('/profile');
  await expect(page.getByLabel('Full name *')).toHaveValue('Asha Menon');
  await context.setOffline(true);
  await page
    .getByLabel('Profile photo')
    .setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: PNG });
  const header = page.locator('header img').first();
  await expect(header).toHaveAttribute('src', /^blob:/);

  await context.setOffline(false);
  await expect.poll(() => sb.users[0]!.avatarPath).toBe(`${sb.users[0]!.id}/avatar.jpg`);
  // Marked with the profile's new version, so the browser can't show an older photo.
  await expect(header).toHaveAttribute(
    'src',
    new RegExp(`avatars/.+/avatar\\.jpg\\?v=${encodeURIComponent(sb.users[0]!.updatedAt!)}`),
  );
});

test('a reload right after a sync shows the synced change, not the data from before', async ({
  page,
  context,
}) => {
  await signIn(page);
  await page.goto('/spend');
  await expect(page.getByTestId('spend-pills')).toBeVisible();
  await context.setOffline(true);
  await openAdd(page);
  await page.getByLabel('Amount (₹)').fill('250');
  await page.getByRole('button', { name: 'Groceries', exact: true }).click();
  await context.setOffline(false);
  await expect(page.getByText('Synced 1 changes.')).toBeVisible();
  await page.reload();
  await expect(page.locator('[data-testid="spend-list"] li')).toHaveCount(1);
});

/** The receipts kept on this phone (IndexedDB `dft-sync`, keys `seen.<uid>.<path>`). */
const seenKeys = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string[]>((ok, fail) => {
        const req = indexedDB.open('dft-sync');
        req.onerror = () => fail(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const all = db.transaction('kv').objectStore('kv').getAllKeys();
          all.onsuccess = () => {
            ok((all.result as string[]).filter((k) => String(k).startsWith('seen.')));
            db.close();
          };
          all.onerror = () => fail(all.error);
        };
      }),
  );

test('a receipt viewed online opens offline; one never viewed needs the internet; removing it or signing out forgets it', async ({
  page,
  context,
}) => {
  const uid = await signIn(page);
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByText('You can be debt-free by')).toBeVisible();
  const [a, b] = sb.rows('bpt_expenses');
  a!.receipt_path = `${String(a!.project_id)}/ra.png`;
  b!.receipt_path = `${String(b!.project_id)}/rb.png`;
  const billA = String(a!.title);
  const billB = String(b!.title);
  const tabs = page.getByRole('navigation', { name: 'Menu' });
  const sheet = page.getByRole('dialog', { name: 'Edit expense' });
  const openBill = async (title: string) => {
    await tabs.getByRole('link', { name: 'Business' }).click();
    await page.getByRole('button', { name: /Christmas plum cake/ }).click();
    await page.getByRole('link', { name: 'Expenses', exact: true }).click();
    await page.locator(`[data-bill="${title}"]`).getByRole('button', { name: title }).click();
  };
  const view = sheet.getByRole('button', { name: 'View receipt' });

  // Viewed once online: kept on this phone for this user.
  await openBill(billA);
  const [online] = await Promise.all([page.waitForEvent('popup'), view.click()]);
  await online.close();
  await expect.poll(() => seenKeys(page)).toEqual([`seen.${uid}.${String(a!.receipt_path)}`]);
  await sheet.getByRole('button', { name: 'Close', exact: true }).click();

  await context.setOffline(true);
  await openBill(billA);
  await expect(view).toBeEnabled();
  await expect(sheet.getByText(NEEDS_NET)).toHaveCount(0);
  const [offline] = await Promise.all([page.waitForEvent('popup'), view.click()]);
  expect(offline.url()).toMatch(/^blob:/);
  await offline.close();
  await sheet.getByRole('button', { name: 'Close', exact: true }).click();
  // Never viewed here: needs the internet.
  await openBill(billB);
  await expect(view).toBeDisabled();
  await expect(sheet.getByText(NEEDS_NET)).toBeVisible();
  await sheet.getByRole('button', { name: 'Close', exact: true }).click();
  await context.setOffline(false);

  // Taken off the bill: the kept copy goes.
  await openBill(billA);
  await sheet.getByRole('button', { name: 'Remove receipt' }).click();
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => seenKeys(page)).toEqual([]);

  // Viewed again elsewhere, then signing out forgets every kept receipt.
  await openBill(billB);
  const [again] = await Promise.all([page.waitForEvent('popup'), view.click()]);
  await again.close();
  await expect.poll(() => seenKeys(page)).toHaveLength(1);
  await sheet.getByRole('button', { name: 'Close', exact: true }).click();
  await tabs.getByRole('link', { name: 'More' }).click();
  await page
    .getByRole('region', { name: 'More' })
    .getByRole('button', { name: 'Sign out' })
    .click();
  await expect(page).toHaveURL(/\/signin$/);
  await expect.poll(() => seenKeys(page)).toEqual([]);
});

test('a receipt download that finishes after signing out keeps no copy', async ({ page }) => {
  await signIn(page);
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByText('You can be debt-free by')).toBeVisible();
  const [a] = sb.rows('bpt_expenses');
  a!.receipt_path = `${String(a!.project_id)}/ra.png`;
  const title = String(a!.title);
  // The file itself comes slowly: held until after signing out.
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  await page.route(
    (u) =>
      u.pathname.includes('/storage/v1/object/sign/bpt-receipts/') && u.search.includes('token'),
    async (route) => {
      await held;
      await route.fallback();
    },
  );
  const tabs = page.getByRole('navigation', { name: 'Menu' });
  await tabs.getByRole('link', { name: 'Business' }).click();
  await page.getByRole('button', { name: /Christmas plum cake/ }).click();
  await page.getByRole('link', { name: 'Expenses', exact: true }).click();
  await page.locator(`[data-bill="${title}"]`).getByRole('button', { name: title }).click();
  const sheet = page.getByRole('dialog', { name: 'Edit expense' });
  const [popup] = await Promise.all([
    page.waitForEvent('popup'),
    sheet.getByRole('button', { name: 'View receipt' }).click(),
  ]);
  await popup.close();
  await sheet.getByRole('button', { name: 'Close', exact: true }).click();
  await tabs.getByRole('link', { name: 'More' }).click();
  await page
    .getByRole('region', { name: 'More' })
    .getByRole('button', { name: 'Sign out' })
    .click();
  await expect(page).toHaveURL(/\/signin$/);

  const done = page.waitForResponse((r) => r.url().includes('token=') && r.ok());
  release();
  await done;
  // Give a late save the moment it would need, then check nothing was kept.
  await page.waitForTimeout(300);
  expect(await seenKeys(page)).toEqual([]);
});

/** The lowest contrast of any text in `el` with the element's own background (WCAG ratio). */
const contrast = (el: Element) => {
  const cx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const light = (color: string) => {
    cx.clearRect(0, 0, 1, 1);
    cx.fillStyle = color;
    cx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = cx.getImageData(0, 0, 1, 1).data;
    if (a !== 255) return NaN; // see-through: the page would show behind the sticky banner
    const [R, G, B] = [r!, g!, b!].map((v) =>
      v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4,
    );
    return 0.2126 * R! + 0.7152 * G! + 0.0722 * B!;
  };
  const bg = light(getComputedStyle(el).backgroundColor);
  return Math.min(
    ...[el, ...el.querySelectorAll('*')].map((x) => {
      const fg = light(getComputedStyle(x).color);
      return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
    }),
  );
};

for (const colorScheme of ['light', 'dark'] as const)
  test(`the top banners are easy to read (${colorScheme})`, async ({ page, context }) => {
    await page.emulateMedia({ colorScheme });
    // The server refuses the spend, so the "couldn't sync" banner follows the offline one.
    await page.route(/\/rest\/v1\/expenses/, (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({ status: 400, json: { code: '23514', message: 'check violation' } })
        : route.fallback(),
    );
    await signIn(page);
    await page.goto('/spend');
    await expect(page.getByTestId('spend-pills')).toBeVisible();
    await context.setOffline(true);
    await openAdd(page);
    await page.getByLabel('Amount (₹)').fill('250');
    await page.getByRole('button', { name: 'Groceries', exact: true }).click();
    const offline = page.getByRole('status').filter({ hasText: "You're offline" });
    await expect(offline).toContainText('1 change waiting to sync.');
    expect(await offline.evaluate(contrast)).toBeGreaterThanOrEqual(4.5);
    await context.setOffline(false);
    const problem = page.getByRole('status').filter({ hasText: "1 change couldn't sync. Review" });
    await expect(problem).toBeVisible();
    expect(await problem.evaluate(contrast)).toBeGreaterThanOrEqual(4.5);
  });
