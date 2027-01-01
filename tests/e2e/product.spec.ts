import { test, expect } from './coverage-fixture';
const base = 'http://localhost:3000/products/';
for (const [slug, name, prices] of [
  ['ivory-pistachio', 'Ivory Pistachio', [25, 49, 95, 159, 215]],
  ['hazel-amour', 'Hazel Amour', [25, 45, 85, 145, 189]],
  ['midnight-biscoff', 'Midnight Biscoff', [29, 59, 105, 189, 249]],
  ['the-rum-affair', 'The Rum Affair', [25, 45, 89, 155, 205]],
] as const)
  test(name + ' renders each confirmed price', async ({ page }) => {
    await page.goto(base + slug + '?variant=invalid');
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    for (const [i, price] of prices.entries()) {
      await page.locator('.pack-options label').nth(i).click();
      await expect(page.locator('.pack-price')).toHaveText('₹' + price);
    }
  });
test('share, merge, navigate and restore bag feedback', async ({ page }) => {
  await page.goto(base + 'hazel-amour?variant=hazel-amour-6');
  await page.getByLabel('Increase quantity').click();
  await expect(page.locator('.pdp-total')).toContainText('12 pieces');
  await expect(page.locator('.pdp-total')).toContainText('₹290');
  await page.getByRole('button', { name: 'Add to bag' }).click();
  await page.getByRole('button', { name: 'Add to bag' }).click();
  await expect(page.locator('.bag')).toContainText('(4)');
  await page.getByText('2 pieces', { exact: true }).first().click();
  await page.getByRole('button', { name: 'Add to bag' }).click();
  await expect(page.locator('.bag')).toContainText('(6)');
  await page
    .getByRole('link', { name: 'Ivory Pistachio', exact: true })
    .click();
  await expect(page.locator('h1')).toHaveText('Ivory Pistachio');
  await expect(page.locator('.bag')).toContainText('(6)');
});
test('lightbox keyboard controls and missing image', async ({
  page,
  browser,
}) => {
  await page.goto(base + 'ivory-pistachio');
  const zoom = page.getByRole('button', { name: /Enlarge image/ });
  await zoom.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(zoom).toBeFocused();
  const missing = await browser.newPage();
  try {
    await missing.route('**/studies/ivory-*.webp', (r) =>
      r.fulfill({ status: 404, body: '' }),
    );
    await missing.goto(base + 'ivory-pistachio');
    await expect(
      missing.locator('.detail-gallery').getByText('Image unavailable').first(),
    ).toBeVisible();
  } finally {
    await missing.close();
  }
});
test('product breakpoints and reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(base + 'the-rum-affair');
  for (const width of [320, 375, 390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  expect(
    await page
      .locator('.pack-price')
      .evaluate((el) => getComputedStyle(el).animationName),
  ).toBe('none');
});
test('gallery supports empty and ordered multiple-image records', async ({
  page,
}) => {
  await page.goto('http://localhost:3000/design-system');
  await page.getByLabel('Preview state').selectOption('Empty gallery');
  const g = page.getByRole('region', { name: 'Product photographs' });
  await expect(g.getByText('Photograph pending').first()).toBeVisible();
  await expect(g.getByRole('button')).toHaveCount(0);
  await page.getByLabel('Preview state').selectOption('Gallery');
  await g.getByRole('button', { name: 'View image 2' }).click();
  await expect(g.getByRole('button', { name: 'View image 2' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await g.getByRole('button', { name: /Enlarge image/ }).click();
  await page.getByRole('button', { name: 'Next image' }).click();
  await page.keyboard.press('Escape');
  await expect(g.getByRole('button', { name: 'View image 3' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});
