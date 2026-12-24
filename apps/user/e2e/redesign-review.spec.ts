import { expect, test } from '@playwright/test';
import { signedIn } from './redesign-helpers';

test('People: Received opens the payment from them to me, with the amount', async ({ page }) => {
  await signedIn(page, { sample: true });
  await page.goto('/split');
  await page.getByRole('button', { name: 'People', exact: true }).click();
  // The sample has Arjun owing me ₹8,633.
  await expect(page.getByRole('button', { name: /^Arjun owes you/ })).toBeVisible();
  await page.getByRole('button', { name: 'Record money received' }).first().click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByLabel('Who paid').locator('option:checked')).toHaveText('Arjun');
  await expect(sheet.getByLabel('To whom').locator('option:checked')).toContainText(/you/i);
  await expect(sheet.getByLabel('Amount (₹) *')).toHaveValue(/^8633/);
});

test('the offline banner shows on a screen that has no header block', async ({ page, context }) => {
  await signedIn(page);
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Debts' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'No debts yet' })).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByRole('status').filter({ hasText: "You're offline" })).toBeVisible();
});

test('the header block is at the top of each screen on a phone', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone');
  await signedIn(page, { sample: true });
  for (const path of ['/business/reports', '/debts/plan', '/debts/breakdown', '/debts/cards']) {
    await page.goto(path);
    await expect(page.getByTestId('hero'), path).toBeVisible();
    await expect.poll(async () => (await page.getByTestId('hero').boundingBox())?.y, path).toBe(0);
  }
});

test('the tour has its debts to point at when a payment is late', async ({ page }) => {
  await signedIn(page, { sample: true });
  await page.goto('/debts');
  await expect(page.getByTestId('overdue-focus')).toBeVisible();
  await expect(page.locator('[data-tour="debts"]')).toBeVisible();
});

test('a late debt with a change waiting says so', async ({ page, context }) => {
  await signedIn(page, { sample: true });
  await page.goto('/debts');
  const focus = page.getByTestId('overdue-focus');
  const name = await focus.locator('b').first().innerText();
  await focus.getByRole('button', { name: 'Details' }).click();
  const detail = page.getByRole('dialog', { name });
  await expect(detail).toBeVisible();
  await context.setOffline(true);
  await detail.getByRole('button', { name: 'Edit', exact: true }).click();
  const edit = page.getByRole('dialog', { name: 'Edit debt' });
  await edit.getByLabel('Name *').fill(`${name} x`);
  await edit.getByRole('button', { name: 'Save changes' }).click();
  await expect(edit).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(focus.getByText('Waiting to sync')).toBeVisible();
});
