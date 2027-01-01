import { test, expect } from './coverage-fixture';
const base = 'http://localhost:3000';
const routes = [
  '/shop',
  '/collections',
  '/collections/the-chocolate-menu',
  '/collections/nut-and-fruit-atelier',
];
for (const width of [320, 375, 390, 768, 1024, 1440, 1920])
  test('browse layouts ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const path of routes) {
      await page.goto(base + path);
      await expect(page.locator('h1')).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    }
    await expect(page.getByRole('button', { name: /Quick view/ })).toHaveCount(
      0,
    );
  });
test('share filters, restore history, inspect exact pack and reset', async ({
  page,
}) => {
  await page.goto(base + '/shop?q=haz&pack=6');
  await expect(page.locator('.menu-tile')).toHaveCount(1);
  const trigger = page.getByRole('button', { name: 'Quick view Hazel Amour' });
  await trigger.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Pack size')).toHaveValue('hazel-amour-6');
  await dialog.getByLabel('Increase quantity').click();
  await expect(dialog.locator('.total')).toContainText('₹290');
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await page.getByRole('searchbox').fill('unmatched');
  await expect(page.getByText('No chocolates match')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('searchbox')).toHaveValue('haz');
  await page.goForward();
  await page.reload();
  await expect(page.getByText('No chocolates match')).toBeVisible();
  await page.getByRole('button', { name: 'Reset filters' }).click();
  await expect(page.locator('.menu-tile')).toHaveCount(4);
});
test('unknown collection returns 404', async ({ request }) =>
  expect((await request.get(base + '/collections/missing')).status()).toBe(
    404,
  ));
