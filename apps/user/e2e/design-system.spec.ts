import { expect, test } from '@playwright/test';

const noHorizontalScroll = () => document.documentElement.scrollWidth <= window.innerWidth;

test('tabs move the indicator and mark the current page', async ({ page }, info) => {
  await page.goto('/dev/gallery');
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
  await nav.getByRole('link', { name: 'Split' }).click();
  await expect(nav.getByRole('link', { name: 'Split' })).toHaveAttribute('aria-current', 'page');
  await expect(nav.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current', 'page');
  // Phones mark the current tab with a capsule instead (nav.spec.ts).
  if (info.project.name !== 'phone') {
    const split = await nav.getByRole('link', { name: 'Split' }).boundingBox();
    await expect
      .poll(async () => {
        const ind = await nav.locator('i').boundingBox();
        return ind && split ? Math.abs(ind.x + ind.width / 2 - (split.x + split.width / 2)) : 999;
      })
      .toBeLessThan(2);
  }
  expect(await page.evaluate(noHorizontalScroll)).toBe(true);
});

test('add sheet opens with focus on the first field and closes on Esc', async ({ page }) => {
  await page.goto('/dev/gallery');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'New debt' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel('Name')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('drawer opens from the avatar and closes on the backdrop', async ({ page }) => {
  await page.goto('/dev/gallery');
  await page.getByRole('button', { name: 'Menu' }).click();
  const drawer = page.getByRole('dialog', { name: 'Menu' });
  await expect(drawer.getByRole('button', { name: 'Sign out' })).toBeVisible();
  const vp = page.viewportSize()!;
  await page.mouse.click(vp.width - 10, vp.height / 2);
  await expect(drawer).toBeHidden();
});

test('toast offers undo', async ({ page }) => {
  await page.goto('/dev/gallery');
  await page.getByRole('button', { name: 'Mark paid' }).click();
  await expect(page.getByRole('status')).toContainText('Payment recorded');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('status')).toContainText('Saved');
});

test('Midnight Minimal: Urbanist type, lime main button, navy dark background', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/dev/gallery');
  const body = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
  expect(body.toLowerCase()).toMatch(/^"?urbanist/);
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).toBe('rgb(10, 18, 51)');
  const main = page.getByRole('button', { name: 'Add first debt' });
  await expect(main).toHaveCSS('background-color', 'rgb(198, 242, 78)');
  await expect(main).toHaveCSS('color', 'rgb(10, 18, 51)');
});
