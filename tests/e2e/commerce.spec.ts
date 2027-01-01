import { test, expect } from './coverage-fixture';
const root = 'http://localhost:3000';
const refs = [
  { variantId: 'ivory-pistachio-6', quantity: 1 },
  { variantId: 'hazel-amour-2', quantity: 2 },
  { variantId: 'midnight-biscoff-8', quantity: 1 },
];
test('quick view, drawer editing and bag persistence', async ({ page }) => {
  await page.goto(root + '/shop');
  await page.getByRole('button', { name: 'Quick view Hazel Amour' }).click();
  await page.getByRole('button', { name: 'Add to bag' }).click();
  await page.keyboard.press('Escape');
  const bag = page.getByRole('button', { name: /Shopping bag,/ });
  await bag.focus();
  await page.keyboard.press('Enter');
  await page.getByLabel('Increase Hazel Amour quantity').click();
  await page.keyboard.press('Escape');
  await expect(bag).toBeFocused();
  await page.goto(root + '/cart');
  await page.reload();
  await expect(page.locator('.commerce-summary')).toContainText('2 packs');
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(page.getByText('Your bag is empty')).toBeVisible();
});
test('guest validation, payment retries, confirmation and clear', async ({
  page,
}) => {
  await page.goto(root + '/checkout');
  await expect(page.getByText('Your shopping bag is empty.')).toBeVisible();
  await page.evaluate(
    (refs) => localStorage.setItem('meloura.bag.v1', JSON.stringify(refs)),
    refs,
  );
  await page.reload();
  await page.getByRole('button', { name: 'Get simulated quotes' }).click();
  await expect(page.getByLabel('Full name')).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  await page.getByRole('button', { name: 'Use sample guest details' }).click();
  await page.getByRole('button', { name: 'Get simulated quotes' }).click();
  await page.getByRole('button', { name: 'Review demo order' }).click();
  for (const s of ['Failure', 'Cancelled']) {
    await page.getByLabel('Payment outcome').selectOption(s);
    await page.getByRole('button', { name: 'Place simulated order' }).click();
    await expect(
      page.getByRole('button', { name: 'Place simulated order' }),
    ).toBeDisabled();
    await expect(page.getByText(/Your bag is saved/)).toBeVisible();
    await expect(page.locator('.bag')).toContainText('(4)');
  }
  await page.getByLabel('Payment outcome').selectOption('Success');
  await page.getByRole('button', { name: 'Place simulated order' }).click();
  await expect(
    page.getByRole('heading', { name: 'Demo order complete' }),
  ).toBeVisible();
  await expect(page.locator('.commerce-summary')).toContainText('₹498');
  await expect(page.locator('.bag')).toContainText('(0)');
  await page.reload();
  await expect(
    page.getByText('No active confirmation in this session.'),
  ).toBeVisible();
});
test('review persisted changes and confirm clear', async ({ page }) => {
  await page.goto(root + '/cart');
  await page.evaluate(
    (refs) =>
      localStorage.setItem(
        'meloura.bag.v1',
        JSON.stringify([{ ...refs[0], pricePaise: 5 }]),
      ),
    refs,
  );
  await page.reload();
  await expect(page.getByText(/updated pack price/)).toBeVisible();
  await page.getByRole('button', { name: 'Accept bag updates' }).click();
  await page.getByRole('button', { name: 'Clear bag', exact: true }).click();
  await page.getByRole('button', { name: 'Clear all items' }).click();
  await expect(page.getByText('Your bag is empty')).toBeVisible();
});
test('commerce reflows across seven widths', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(root);
  await page.evaluate(
    (refs) => localStorage.setItem('meloura.bag.v1', JSON.stringify(refs)),
    refs,
  );
  for (const path of ['/cart', '/checkout', '/checkout/success']) {
    await page.goto(root + path);
    for (const width of [320, 375, 390, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    }
  }
});
