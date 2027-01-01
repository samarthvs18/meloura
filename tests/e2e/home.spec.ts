import { expect, test } from './coverage-fixture';
for (const width of [320, 375, 390, 768, 1024, 1440, 1920]) {
  test('homepage navigation and layout at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('http://localhost:3000');
    await expect(
      page.getByRole('heading', { level: 1, name: 'MÉLOURA' }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(
      await page
        .locator('a[href^="#"]')
        .evaluateAll((links) =>
          links.every((el) =>
            document.getElementById(el.getAttribute('href')!.slice(1)),
          ),
        ),
    ).toBe(true);
    for (const [name, price] of [
      ['Ivory Pistachio', 25],
      ['Hazel Amour', 25],
      ['Midnight Biscoff', 29],
      ['The Rum Affair', 25],
    ])
      await expect(
        page.locator('.menu-tile').filter({
          has: page.getByRole('heading', { name: String(name), exact: true }),
        }),
      ).toContainText('From ₹' + price);
    if (width < 640) {
      await page.getByRole('button', { name: 'Menu', exact: true }).click();
      await page
        .getByRole('navigation', { name: 'Main' })
        .getByText('Shop', { exact: true })
        .click();
      await expect(page).toHaveURL(/\/shop$/);
    }
  });
}
test('quick view keyboard, pack pricing, fallback and reduced motion', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/studies/ivory-*.webp', (r) => r.abort());
  await page.goto('http://localhost:3000');
  expect(
    await page
      .locator('.hero-type h1')
      .evaluate((el) => getComputedStyle(el).animationName),
  ).toBe('none');
  const button = page.getByRole('button', {
    name: 'Quick view Ivory Pistachio',
  });
  await button.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Image unavailable')).toBeVisible();
  await dialog.getByLabel('Pack size').selectOption('ivory-pistachio-3');
  await dialog.getByLabel('Increase quantity').click();
  await expect(dialog.locator('.total')).toContainText('₹190');
  await page.keyboard.press('Escape');
  await expect(button).toBeFocused();
});
