import { expect } from '@playwright/test';
import { test } from './admin-auth-fixture';

test.skip(
  process.env.MELOURA_E2E_LIVE_ADMIN !== '1',
  'Requires local live inventory',
);

test('protected inventory reflows and fulfiller cannot enter stock', async ({
  page,
  signIn,
}) => {
  await signIn('fulfilment');
  const origin = 'http://localhost:5173';
  const listing = page.getByRole('region', {
    name: 'Catalogue stock configuration',
  });
  const detail = page.getByRole('region', { name: 'Loose stock details' });
  const start = Date.now();
  await page.goto(origin + '/inventory');
  const chocolate = listing.getByRole('button', {
    name: 'Ivory Pistachio',
    exact: true,
  });
  await expect(chocolate).toBeVisible();
  const listMs = Date.now() - start;
  const detailStart = Date.now();
  await chocolate.click();
  await expect(
    detail.getByText('Loose stock has no verified opening count.'),
  ).toBeVisible();
  const detailMs = Date.now() - detailStart;
  await expect(
    detail.getByRole('button', { name: 'Record opening count' }),
  ).toHaveCount(0);
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    if (process.env.MELOURA_M42_CAPTURE === '1') {
      await detail.screenshot({
        path: 'docs/qa/captures/m4.2/inventory-' + width + '.png',
      });
    }
  }
  console.log('M4.2 local inventory list/detail ready', listMs, detailMs, 'ms');
});
