import { expect } from '@playwright/test';
import { test } from './admin-auth-fixture';
import { localAuth } from '../../apps/api/test-support/local-staff';

test.skip(
  process.env.MELOURA_E2E_LIVE_ADMIN !== '1' ||
    process.env.MELOURA_E2E_LIVE !== '1',
  'Requires the live local admin and storefront',
);

test('manages independently priced packs from admin through storefront withdrawal', async ({
  page,
  signIn,
}) => {
  test.setTimeout(90000);
  const { db } = localAuth();
  const slug = 'm34-' + crypto.randomUUID().slice(0, 8);
  const admin = 'http://localhost:5173';
  const shop =
    process.env.MELOURA_M38_PREVIEW === '1'
      ? 'http://localhost:8772'
      : 'http://localhost:3000';
  const workers = 'http://127.0.0.1:8787';
  let productId: string | undefined;
  const add = async (
    size: number,
    price: string,
    position: string,
    sku = slug + '-' + size,
  ) => {
    await page
      .getByRole('button', { name: 'Add variant', exact: true })
      .click();
    await page.getByLabel('Variant label').fill('Test pack ' + size);
    await page.getByLabel('Pieces per pack').fill(String(size));
    await page.getByLabel('SKU', { exact: true }).fill(sku);
    await page.getByLabel('Pack price (INR)').fill(price);
    await page.getByLabel('Display order').fill(position);
    await page.getByRole('button', { name: 'Save variant' }).click();
  };
  const row = (sku: string) => page.getByRole('row').filter({ hasText: sku });
  try {
    await signIn('manager');
    await page.goto(admin + '/products/new');
    await page.getByLabel('Product name').fill(slug + ' test chocolate');
    await page.getByLabel('Slug').fill(slug);
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(
      page.getByText('No variants recorded on this page.'),
    ).toBeVisible();
    const persisted = await db
      .from('products')
      .select('id')
      .eq('slug', slug)
      .single();
    expect(persisted.error).toBeNull();
    productId = persisted.data!.id;

    await add(4, '96.5', '20');
    await expect(row(slug + '-4')).toContainText('₹96.50');
    await add(12, '231.07', '0');
    await expect(row(slug + '-12')).toContainText('₹231.07');
    await add(24, '', '');
    await expect(row(slug + '-24')).toContainText('Price pending');
    await page.reload();
    await expect(page.getByRole('row').nth(1)).toContainText(slug + '-12');
    await expect(page.getByRole('row').nth(2)).toContainText(slug + '-4');
    await expect(page.getByRole('row').nth(3)).toContainText(slug + '-24');

    for (const [size, sku] of [
      [12, slug + '-dup'],
      [18, slug + '-4'],
    ] as const) {
      await add(size, '100', '', sku);
      await expect(page.getByRole('alert')).toHaveText(
        'This SKU or pack size is already in use.',
      );
      page.once('dialog', (dialog) => dialog.accept());
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    }
    await page
      .getByRole('button', { name: 'Edit variant ' + slug + '-12' })
      .click();
    await expect(page.getByLabel('Pieces per pack')).not.toBeEditable();
    const price = page.getByLabel('Pack price (INR)');
    await price.fill('2.345');
    await page.getByRole('button', { name: 'Save variant' }).click();
    await expect(price).toHaveAttribute('aria-invalid', 'true');
    await price.fill('245.19');
    await page.getByRole('button', { name: 'Save variant' }).click();
    await expect(row(slug + '-12')).toContainText('₹245.19');
    await expect(row(slug + '-4')).toContainText('₹96.50');
    await expect(row(slug + '-24')).toContainText('Price pending');

    for (const [label, width] of [
      ['mobile', 390],
      ['tablet', 768],
      ['small-desktop', 1024],
      ['desktop', 1440],
      ['large-desktop', 1920],
    ] as const) {
      await page.setViewportSize({ width, height: 1000 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      if (
        process.env.MELOURA_CAPTURE_M34 === '1' &&
        ['mobile', 'tablet', 'desktop'].includes(label)
      )
        await page.screenshot({
          path: 'docs/frontend/screens/m34-' + label + '.png',
          fullPage: true,
          animations: 'disabled',
        });
    }
    const variants = await db
      .from('product_variants')
      .select('id,piece_count,price_paise')
      .eq('product_id', productId)
      .order('piece_count');
    expect(variants.error).toBeNull();
    expect(
      variants.data?.map((pack) => [pack.piece_count, pack.price_paise]),
    ).toEqual([
      [4, 9650],
      [12, 24519],
      [24, null],
    ]);
    const variantId = variants.data![1].id;

    // Synthetic local publication exposes packs for discovery. Live checkout availability remains gated.
    expect(
      (
        await db
          .from('product_variants')
          .update({ active: true })
          .in(
            'id',
            variants.data!.slice(0, 2).map(({ id }) => id),
          )
      ).error,
    ).toBeNull();
    expect(
      (
        await db
          .from('products')
          .update({ status: 'published' })
          .eq('id', productId)
      ).error,
    ).toBeNull();
    const productUrl = shop + '/products/' + slug;
    await page.goto(shop + '/shop?q=' + slug + '&pack=12');
    await expect(
      page.getByRole('heading', { name: slug + ' test chocolate' }),
    ).toBeVisible();
    await page.goto(productUrl);
    const productResponse = await page.request.get(
      workers + '/v1/catalogue/products/' + slug,
    );
    expect(productResponse.ok()).toBeTruthy();
    expect(
      (await productResponse.json()).variants.map(
        (pack: { pieces: number }) => pack.pieces,
      ),
    ).toEqual([12, 4]);
    await expect(
      page.getByText('₹245.19', { exact: true }).first(),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Add to bag' }),
    ).toBeDisabled();
    await page.evaluate(
      ({ productId, variantId }) =>
        localStorage.setItem(
          'meloura.bag.v1',
          JSON.stringify({
            version: 2,
            lines: [{ productId, variantId, pricePaise: 23107, quantity: 2 }],
          }),
        ),
      { productId, variantId },
    );
    const cart = await page.context().newPage();
    try {
      await cart.goto(shop + '/cart');
      await cart
        .getByRole('button', { name: 'Import saved selections' })
        .click();
      await expect(
        cart.getByText(/Review the current pack prices/),
      ).toBeVisible();
      await expect(
        cart.getByText('A selected pack is no longer available.'),
      ).toBeVisible();
    } finally {
      await cart.close();
    }

    await page.goto(admin + '/products/' + productId + '/edit');
    await page
      .getByRole('button', { name: 'Deactivate ' + slug + '-12' })
      .click();
    await page.getByRole('button', { name: 'Confirm deactivation' }).click();
    await expect(row(slug + '-12')).toContainText('inactive');
    await page.getByRole('button', { name: 'Archive ' + slug + '-12' }).click();
    await page.getByRole('button', { name: 'Confirm archive' }).click();
    await expect(row(slug + '-12')).toContainText('archived');
    expect(
      (
        await (
          await page.request.get(workers + '/v1/catalogue/products/' + slug)
        ).json()
      ).variants.map((pack: { pieces: number }) => pack.pieces),
    ).toEqual([4]);
    const audit = await db
      .from('audit_logs')
      .select('action,before_data,after_data')
      .eq('entity_id', variantId);
    expect(audit.error).toBeNull();
    expect(audit.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          action: 'variant_update',
          before_data: expect.objectContaining({ pricePaise: 23107 }),
          after_data: expect.objectContaining({
            pricePaise: 24519,
            currency: 'INR',
          }),
        }),
        expect.objectContaining({
          action: 'variant_update',
          after_data: expect.objectContaining({ active: false }),
        }),
        expect.objectContaining({
          action: 'variant_archive',
          after_data: expect.objectContaining({
            archivedAt: expect.any(String),
          }),
        }),
      ]),
    );
  } finally {
    if (productId) {
      const variants = await db
        .from('product_variants')
        .select('id')
        .eq('product_id', productId);
      expect(variants.error).toBeNull();
      const ids = (variants.data ?? []).map(({ id }) => id);
      if (ids.length) {
        const attached = await db
          .from('cart_items')
          .select('cart_id')
          .in('variant_id', ids);
        expect(attached.error).toBeNull();
        const carts = [
          ...new Set((attached.data ?? []).map(({ cart_id }) => cart_id)),
        ];
        if (carts.length)
          expect(
            (
              await db
                .from('carts')
                .delete()
                .in('id', carts)
                .not('guest_scope_hash', 'is', null)
            ).error,
          ).toBeNull();
      }
      expect(
        (await db.from('product_variants').delete().eq('product_id', productId))
          .error,
      ).toBeNull();
      expect(
        (await db.from('products').delete().eq('id', productId)).error,
      ).toBeNull();
    }
  }
});
