import { openMore } from './redesign-helpers';
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;

async function signIn(page: Page, email: string, sample: boolean) {
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  if (sample) {
    await page.getByRole('button', { name: 'Load sample data' }).click();
    await expect(page.getByText('You can be debt-free by')).toBeVisible();
  } else await expect(page).not.toHaveURL(/\/signin$/);
}

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
});

async function openOrders(page: Page) {
  await page.goto('/business');
  await page.getByRole('button', { name: /Christmas plum cake/ }).click();
  await page.getByRole('link', { name: 'Orders', exact: true }).click();
  return page.getByRole('article', { name: 'Meera Nair' });
}

test('invoice: fill from order, save with a number, save PDF, receipt, remind, partner sees it', async ({
  page,
}) => {
  const anu = sb.addUser({ email: 'anu@example.com', password: PW, fullName: 'Anu Thomas' });
  sb.rows('user_settings').push({ user_id: anu.id, strategy: 'avalanche', extra_monthly: 0 });
  await signIn(page, 'anu@example.com', true);
  const card = await openOrders(page);

  // Remind on WhatsApp with the amount due.
  const remind = card.getByRole('link', { name: 'Remind' });
  await expect(remind).toHaveAttribute('href', /^https:\/\/wa\.me\/919712345608\?text=/);
  const text = decodeURIComponent((await remind.getAttribute('href'))!.split('text=')[1]!);
  expect(text).toContain('Hi Meera Nair');
  expect(text).toContain('₹4,500');

  await card.getByRole('button', { name: 'Invoice' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Invoice' })).toBeVisible();
  await expect(page.getByLabel('Bill to name')).toHaveValue('Meera Nair');
  await expect(page.getByLabel('Bill to phone')).toHaveValue('9712345608');
  await expect(page.getByLabel('Item 1 name')).toHaveValue('Plum cake 1 kg');
  await expect(page.getByLabel('Item 1 qty')).toHaveValue('5');
  // No cost price anywhere in the builder.
  await expect(page.getByText('520')).toHaveCount(0);
  const showNo = page.getByRole('switch', { name: 'Show invoice number' });
  await expect(showNo).toHaveAttribute('aria-checked', 'true');
  await showNo.click();
  await expect(page.getByLabel('Number', { exact: true })).toHaveCount(0);
  await showNo.click();
  await page.getByLabel('Business name').fill('Anu Bakes');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('heading', { level: 2, name: /^INV-\d{4}-001$/ })).toBeVisible();
  expect(sb.rows('bpt_invoices')).toHaveLength(1);
  expect(JSON.stringify(sb.rows('bpt_invoices')[0]!.data)).not.toContain('520');
  // Business details are saved for every partner.
  expect(sb.rows('bpt_business')[0]!.data).toMatchObject({ name: 'Anu Bakes' });

  // Share → Save PDF downloads a real PDF.
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page
      .getByRole('dialog')
      .getByRole('button', { name: /Save PDF/ })
      .click(),
  ]);
  expect(dl.suggestedFilename()).toMatch(/^INV-\d{4}-001-.*\.pdf$/);
  const bytes = await readFile((await dl.path())!);
  expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  expect(bytes.length).toBeGreaterThan(2000);

  // Receipt for the advance payment.
  const card2 = await openOrders(page);
  await expect(card2.getByRole('link', { name: /INV-\d{4}-001/ })).toBeVisible();
  await card2.getByRole('button', { name: 'Receipt for ₹3,500' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Receipt' })).toBeVisible();
  await expect(page.getByLabel('Title')).toHaveValue('RECEIPT');
  await expect(page.getByLabel('Stamp')).toHaveValue('paid');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('heading', { level: 2, name: /^RCPT-\d{4}-001$/ })).toBeVisible();

  // Riya links to the project and sees the invoice.
  const riya = sb.addUser({ email: 'riya@example.com', password: PW, fullName: 'Riya Varghese' });
  sb.rows('user_settings').push({ user_id: riya.id, strategy: 'avalanche', extra_monthly: 0 });
  const row = sb.rows('bpt_partners').find((m) => m.display_name === 'Riya')!;
  row.user_id = riya.id;
  await openMore(page);
  await page
    .getByRole('region', { name: 'More' })
    .getByRole('button', { name: 'Sign out' })
    .click();
  await expect(page).toHaveURL(/\/signin$/);
  await signIn(page, 'riya@example.com', false);
  const card3 = await openOrders(page);
  await card3.getByRole('link', { name: /INV-\d{4}-001/ }).click();
  await expect(page.getByRole('heading', { level: 2, name: /^INV-\d{4}-001$/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Make a new version' })).toBeVisible();
});

test('Share… opens the share sheet inside the tap, and says so when sharing fails', async ({
  page,
}) => {
  // A phone browser: files can be shared. Record whether share() ran inside the click itself
  // (iPhone Safari refuses it once the tap has been spent waiting for the PDF).
  await page.addInitScript(() => {
    const w = window as unknown as { shares: boolean[]; shareResult: string };
    w.shares = [];
    w.shareResult = 'ok';
    navigator.canShare = () => true;
    navigator.share = () => {
      w.shares.push(window.event?.type === 'click');
      if (w.shareResult === 'ok') return Promise.resolve();
      return Promise.reject(
        new DOMException('no', w.shareResult === 'abort' ? 'AbortError' : 'NotAllowedError'),
      );
    };
  });
  sb.addUser({ email: 'anu@example.com', password: PW, fullName: 'Anu Thomas' });
  await signIn(page, 'anu@example.com', true);
  const card = await openOrders(page);
  await card.getByRole('button', { name: 'Invoice' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('heading', { level: 2, name: /^INV-\d{4}-001$/ })).toBeVisible();

  const share = page.getByRole('dialog').getByRole('button', { name: /Share…/ });
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  await share.click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { shares: boolean[] }).shares))
    .toEqual([true]);
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // Cancelled by the person: nothing to say.
  await page.evaluate(() => ((window as unknown as { shareResult: string }).shareResult = 'abort'));
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  await share.click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText(/Couldn't open sharing/)).toHaveCount(0);

  // Refused by the browser: say so and point to Save PDF.
  await page.evaluate(() => ((window as unknown as { shareResult: string }).shareResult = 'deny'));
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  await share.click();
  await expect(page.getByText(/Couldn't open sharing/)).toBeVisible();
});
