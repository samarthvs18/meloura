import { test, expect } from './coverage-fixture';
import { AxeBuilder } from '@axe-core/playwright';
for (const [path, width] of [
  ['/', 390],
  ['/shop', 1280],
  ['/collections', 768],
] as const) {
  test('accessible browse ' + path, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('http://localhost:3000' + path);
    await expect(page.locator('h1')).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(
      result.violations.map((v) => [
        v.id,
        v.nodes.map((n) => n.target).slice(0, 4),
      ]),
    ).toEqual([]);
  });
}
