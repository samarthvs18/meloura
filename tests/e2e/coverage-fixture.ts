import { test as base, expect } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
export { expect };
export const test = base.extend<{ recordHits: void }>({
  recordHits: [
    async ({ context }, use) => {
      if (process.env.MELOURA_BROWSER_COVERAGE !== '1') return use();
      const dir = 'coverage/runtime';
      await attachCoverage(context);
      await use();
      for (const page of context.pages()) {
        const data = await page
          .evaluate(
            () =>
              (window as unknown as { __coverage__?: unknown }).__coverage__,
          )
          .catch(() => undefined);
        if (data)
          writeFileSync(
            dir + '/browser-' + randomUUID() + '.json',
            JSON.stringify(data),
          );
      }
    },
    { auto: true },
  ],
});

export async function attachCoverage(
  context: import('@playwright/test').BrowserContext,
) {
  if (process.env.MELOURA_BROWSER_COVERAGE !== '1') return;
  const dir = 'coverage/runtime';
  mkdirSync(dir, { recursive: true });
  await context.exposeBinding('__qaSnapshot', ({ frame }, data: unknown) => {
    if (!/^https?:\/\/localhost:(3000|5173)\//.test(frame.url())) return;
    writeFileSync(
      dir + '/browser-' + randomUUID() + '.json',
      JSON.stringify(data),
    );
  });
  await context.addInitScript(() => {
    const scope = window as unknown as {
      __coverage__?: unknown;
      __qaSnapshot: (data: unknown) => Promise<void>;
    };
    window.addEventListener('pagehide', () => {
      if (scope.__coverage__) void scope.__qaSnapshot(scope.__coverage__);
    });
  });
}
