import { expect } from '@playwright/test';
import { test } from './admin-auth-fixture';
const base = 'http://localhost:5173';
test('demo editor can create, publish, archive and audit', async ({
  page,
  signIn,
}) => {
  await signIn();
  await page.goto(base + '/products/new');
  await page.getByLabel('Product name').fill('Synthetic test');
  await page.getByLabel('Slug', { exact: true }).fill('synthetic-test');
  await page.getByRole('button', { name: 'Variants', exact: true }).click();
  await page.getByRole('button', { name: 'Add variant' }).click();
  await page.getByLabel('Pack size').fill('13');
  await page.getByLabel('Price (paise)').fill('77200');
  await page.getByRole('button', { name: 'Publish demo product' }).click();
  await expect(page.getByText('Save · product saved locally.')).toBeVisible();
  await page.goto(base + '/products');
  await page.getByLabel('Search products').fill('Synthetic');
  await expect(page.getByText('₹772.00')).toBeVisible();
  await page.getByRole('button', { name: 'Archive', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm archive' }).click();
  await expect(page.locator('tbody')).toContainText('archived');
  await page.goto(base + '/audit-logs');
  await expect(page.locator('tbody')).toContainText('Archive product');
});
test('role navigation and responsive admin deep links', async ({
  page,
  signIn,
}) => {
  await signIn('fulfilment');
  await page.goto(base);
  await expect(
    page
      .getByRole('navigation', { name: 'Admin workspace' })
      .getByText('Products'),
  ).toHaveCount(0);
  await page.goto(base + '/products');
  await expect(page.getByRole('alert')).toContainText('cannot access');
  await page.goto(base + '/orders/DEMO-001');
  await expect(
    page.getByRole('heading', { name: 'Order detail' }),
  ).toBeVisible();
  for (const width of [390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
});
test('media ordering, content preview, inventory and reset', async ({
  page,
  signIn,
}) => {
  await signIn();
  await page.goto(base + '/media');
  const image = {
    name: 'sample.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==',
      'base64',
    ),
  };
  await page
    .getByLabel('Select or drop images', { exact: true })
    .setInputFiles([image, { ...image, name: 'other.png' }]);
  const cards = page.locator('.media-grid article');
  await expect(cards).toHaveCount(2);
  await cards.nth(1).getByLabel('Alternative text').fill('Second photo');
  await cards.nth(1).getByRole('button', { name: 'Move earlier' }).click();
  await expect(cards.first().getByLabel('Alternative text')).toHaveValue(
    'Second photo',
  );
  await cards.first().getByLabel('Replace image').setInputFiles(image);
  await expect(cards.first().locator('img')).toHaveAttribute('src', /^blob:/);
  await page.goto(base + '/content');
  await page.getByLabel('Heading', { exact: true }).fill('Synthetic editorial');
  await expect(page.locator('.preview h2')).toHaveText('Synthetic editorial');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Update · content saved locally.')).toBeVisible();
  await page.goto(base + '/inventory');
  await page.getByLabel('Adjustment').fill('4');
  await page.getByLabel('Reason').fill('Synthetic test');
  await page.getByRole('button', { name: 'Apply adjustment' }).click();
  await expect(page.getByText('4 · Synthetic test')).toBeVisible();
  await page.getByRole('button', { name: 'Reset demo data' }).click();
  await page.getByRole('button', { name: 'Confirm reset' }).click();
  await expect(page.getByText('Demo data reset.')).toBeVisible();
});

test('invalid stored shape can be reset and fulfilment views omit financial actions', async ({
  page,
  signIn,
}) => {
  await signIn();
  await page.goto(base);
  await page.evaluate(() =>
    localStorage.setItem(
      'meloura.admin.v1',
      JSON.stringify({ version: 1, data: { products: [] } }),
    ),
  );
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('Reset to recover');
  await page.getByRole('button', { name: 'Reset demo data' }).click();
  await page.getByRole('button', { name: 'Confirm reset' }).click();
  await expect(page.getByText('Demo data reset.')).toBeVisible();
  await signIn('fulfilment');
  await page.goto(base + '/orders/DEMO-001');
  await expect(
    page.getByRole('columnheader', { name: 'Snapshot price' }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Cancel demo order' }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Mark preparing' }),
  ).toBeVisible();
});
