import { chromium, expect } from '@playwright/test';
import process from 'node:process';
const origin =
  process.argv[2] === 'worker'
    ? 'http://127.0.0.1:8772'
    : 'http://localhost:3000';
async function full() {
  const res = await globalThis.fetch(origin + '/shop');
  expect(res.status).toBe(200);
  expect(await res.text()).toContain('</html>');
}
await full();
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(origin + '/');
  for (let n = 0; n < 3; n++) {
    await page.goto(origin + '/shop', { waitUntil: 'commit' });
    await page.reload({ waitUntil: 'commit' });
    await page.goto(origin + '/collections');
    await expect(page.locator('h1')).toHaveText('Collections');
    const controller = new globalThis.AbortController();
    const response = await globalThis.fetch(origin + '/shop', {
      signal: controller.signal,
    });
    const reader = response.body.getReader();
    expect((await reader.read()).done).toBe(false);
    process.stdout.write(
      JSON.stringify({
        at: new Date().toISOString(),
        origin,
        cycle: n + 1,
        phase: 'abort-after-body-read',
        status: response.status,
      }) + '\n',
    );
    controller.abort();
    await Promise.all([full(), full(), full()]);
    process.stdout.write('stream cycle ' + (n + 1) + ' passed\n');
  }
} finally {
  await browser.close();
}
