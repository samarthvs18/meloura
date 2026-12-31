import { expect } from '@playwright/test';
import { test } from './admin-auth-fixture';
test('storefront renders fixture with API response', async ({ page }) => {
  await page.goto('http://localhost:3000/products/phase-0');
  await expect(page).toHaveTitle('MÉLOURA runtime fixture');
  await expect(page.getByText('API status: ok')).toBeVisible();
  expect(
    (await page.goto('http://localhost:3000/products/missing'))?.status(),
  ).toBe(404);
});
test('admin can reach API from a nested SPA route', async ({
  page,
  signIn,
}) => {
  await signIn();
  await page.goto('http://localhost:5173/runtime');
  await page.getByRole('button', { name: 'Check API connection' }).click();
  await expect(page.getByRole('status', { name: 'API status' })).toHaveText(
    'ok',
  );
});
