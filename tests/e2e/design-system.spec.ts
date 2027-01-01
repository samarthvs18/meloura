import { test, expect } from './coverage-fixture';
const url = 'http://localhost:3000/design-system';
for (const width of [390, 768, 1440]) {
  test('responsive catalogue at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(url);
    const card = page.getByRole('article', {
      name: 'Ivory Pistachio',
      exact: true,
    });
    await expect(card.getByText('Photograph pending')).toBeVisible();
    await card.getByLabel('Pack size').selectOption('ivory-pistachio-3');
    await card.getByRole('button', { name: 'Increase quantity' }).click();
    await expect(card.getByText('Subtotal')).toContainText('₹190');
    await card.getByLabel('Pack size').selectOption('ivory-pistachio-2');
    await expect(card.getByText('Subtotal')).toContainText('₹98');
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    if (width < 640) {
      await page.getByRole('button', { name: 'Menu' }).click();
      await expect(
        page.getByRole('navigation', { name: 'Main' }),
      ).toBeVisible();
    }
  });
}
test('keyboard drawer, reduced motion, and failed image recovery', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(url);
  expect(
    await page
      .locator('.draw')
      .evaluate((el) => getComputedStyle(el).animationName),
  ).toBe('none');
  const trigger = page.getByRole('button', { name: 'Open drawer' });
  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await page.getByLabel('Preview state').selectOption('Image error');
  await expect(page.getByText('Image unavailable')).toBeVisible();
});
