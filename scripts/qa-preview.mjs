import { chromium, firefox, webkit, expect } from '@playwright/test';
const origin = 'http://127.0.0.1:8772';
for (const path of ['/api/cart', '/api/checkout', '/api/order']) {
  const response = await globalThis.fetch(origin + path, { redirect: 'error' });
  expect(response.status).toBe(200);
  const policy = response.headers.get('cache-control');
  expect(policy).toContain('private');
  expect(policy).toContain('no-store');
  expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(0);
}
for (const engine of [chromium, firefox, webkit]) {
  const browser = await engine.launch();
  try {
    for (const [path, title] of [
      ['/', 'MÉLOURA'],
      ['/shop', 'Shop chocolates'],
      ['/collections', 'Collections'],
    ]) {
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        reducedMotion: 'reduce',
      });
      const response = await page.goto(origin + path);
      expect(response.status()).toBe(200);
      await expect(page.locator('h1')).toHaveText(title);
      await page.evaluate(() =>
        globalThis.document.fonts.ready.then(() => true),
      );
      expect(
        await page.evaluate(
          () =>
            globalThis.document.documentElement.scrollWidth <=
            globalThis.innerWidth,
        ),
      ).toBe(true);
      globalThis.console.log(engine.name(), path, 'PASS');
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
