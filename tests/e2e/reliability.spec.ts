import { test } from './admin-auth-fixture';
import { expect } from './coverage-fixture';
test('session outage blocks a deep link and retry restores the verified session', async ({
  page,
  signIn,
}) => {
  await signIn();
  const path = '**/v1/staff/session';
  await page.route(path, (route) =>
    route.request().method() === 'OPTIONS'
      ? route.continue()
      : route.fulfill({
          status: 503,
          headers: { 'access-control-allow-origin': 'http://localhost:5173' },
          json: { error: 'Dependency unavailable' },
        }),
  );
  await page.goto('http://localhost:5173/products');
  await expect(page.getByRole('alert')).toContainText('could not verify');
  await expect(
    page.getByRole('heading', { name: 'Products', exact: true }),
  ).toHaveCount(0);
  await page.unroute(path);
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(
    page.getByRole('heading', { name: 'Products', exact: true }),
  ).toBeVisible();
});
test('quick view unmount and refresh retain the last acknowledged cart', async ({
  page,
}) => {
  await page.goto('http://localhost:3000/shop');
  await page.getByRole('button', { name: 'Quick view Hazel Amour' }).click();
  await page.keyboard.press('Escape');
  await page.reload({ waitUntil: 'commit' });
  await page.goto('http://localhost:3000/cart');
  await expect(page.getByText('Your bag is empty')).toBeVisible();
});
