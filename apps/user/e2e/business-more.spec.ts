import { expect, test, type Page } from '@playwright/test';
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

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
});

test('delivery dates show in Calendar and open the orders', async ({ page }) => {
  await signInWithSample(page);
  await page.goto('/calendar');
  await page.getByRole('button', { name: /^24 \w+ \d{4}/ }).click();
  const row = page.getByText(/Deliver · Christmas plum cake/);
  await expect(row).toBeVisible();
  await expect(page.getByText('Meera Nair')).toBeVisible();
  await row.click();
  await expect(page.getByRole('article', { name: 'Meera Nair' })).toBeVisible();
});

test('profit share goes into income and the monthly report', async ({ page }) => {
  await signInWithSample(page);
  await openProject(page);
  await page.getByRole('link', { name: 'Settle up', exact: true }).click();
  await expect(page.getByText('Your profit share: ₹3,500')).toBeVisible();
  await page.getByRole('button', { name: 'Add to my income' }).click();
  await expect(page.getByText(/^Added ₹3,500 on /)).toBeVisible();
  expect(sb.rows('incomes')).toHaveLength(1);
  expect(sb.rows('incomes')[0]).toMatchObject({
    amount: 3500,
    source: expect.stringMatching(/plum cake/),
  });

  // Through the menu, as a person would (no reload).
  await page.getByRole('button', { name: 'Menu' }).first().click();
  await page
    .getByRole('region', { name: 'More' })
    .getByRole('button', { name: 'Monthly report' })
    .click();
  await expect(page.getByTestId('rp-summary')).toContainText('Other income');
  await expect(page.getByTestId('rp-other')).toContainText('₹3,500');

  await openProject(page);
  await page.getByRole('link', { name: 'Settle up', exact: true }).click();
  await page.getByRole('button', { name: 'Remove from income' }).click();
  await expect(page.getByRole('button', { name: 'Add to my income' })).toBeVisible();
  expect(sb.rows('incomes')).toHaveLength(0);
});

test('copy a project: same partners and products, no money', async ({ page }) => {
  await signInWithSample(page);
  await openProject(page);
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Copy project' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /\(copy\)$/ })).toBeVisible();
  await expect(page.getByText('Riya', { exact: false }).first()).toBeVisible();
  await page.getByRole('link', { name: 'Orders', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'No orders yet' })).toBeVisible();
  await page.getByRole('link', { name: 'Products', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Plum cake 1 kg/ })).toContainText(
    'Rich fruit, rum-soaked, 1 kg tin',
  );
  await page.getByRole('link', { name: 'Expenses', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'No expenses yet' })).toBeVisible();
});

test('help for this screen opens the Business tracker guide', async ({ page }) => {
  await signInWithSample(page);
  await page.goto('/business');
  await page.getByRole('button', { name: 'Help for this screen' }).click();
  await expect(page).toHaveURL(/\/help\/guides\/business$/);
  await expect(page.getByRole('heading', { name: 'Business tracker' })).toBeVisible();
});

test('a big phone photo is shrunk and attached as the receipt', async ({ page }) => {
  await signInWithSample(page);
  await openProject(page);
  await page.getByRole('link', { name: 'Expenses', exact: true }).click();
  await page.getByRole('button', { name: 'Add expense' }).first().click();
  const s = page.getByRole('dialog');
  await s.getByLabel('What was it for? *').fill('Oven repair');
  await s.getByLabel('Amount *').fill('1200');
  // A noisy 4000×3000 JPEG, as a phone camera makes: well over 2 MB.
  const size = await s.getByLabel('Attach receipt').evaluate(async (el) => {
    const c = document.createElement('canvas');
    c.width = 4000;
    c.height = 3000;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(4000, 3000);
    for (let i = 0; i < img.data.length; i++) img.data[i] = (Math.random() * 256) | 0;
    ctx.putImageData(img, 0, 0);
    const blob = await new Promise<Blob>((ok) => c.toBlob((b) => ok(b!), 'image/jpeg', 0.95));
    const dt = new DataTransfer();
    dt.items.add(new File([blob], 'IMG_2041.jpg', { type: 'image/jpeg' }));
    const input = el as HTMLInputElement;
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return blob.size;
  });
  expect(size).toBeGreaterThan(2 * 1024 * 1024);
  const upload = page.waitForRequest(
    (r) => r.method() === 'POST' && r.url().includes('/storage/v1/object/bpt-receipts/'),
  );
  await expect(page.getByText('Choose a photo, or a PDF up to 2 MB.')).toHaveCount(0);
  await s.getByRole('button', { name: 'Save expense' }).click();
  const sent = (await upload).postDataBuffer()!;
  expect(sent.length).toBeLessThan(2 * 1024 * 1024);
  await expect(s).toBeHidden();
  expect(sb.rows('bpt_expenses').find((e) => e.title === 'Oven repair')?.receipt_path).toMatch(
    /\.jpg$/,
  );
});
