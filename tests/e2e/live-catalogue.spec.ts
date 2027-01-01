import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, test } from './coverage-fixture';
import {
  elevate,
  syntheticStaff,
} from '../../apps/api/test-support/local-staff';
import {
  apiClient,
  catalogueClient,
} from '../../packages/api-client/src/index';

test.skip(
  process.env.MELOURA_E2E_LIVE !== '1',
  'Requires an explicitly selected live catalogue Worker',
);

const storefront = 'http://localhost:3000';
const worker = 'http://127.0.0.1:8787';

function removeSyntheticProducts(ids: string[]) {
  if (!ids.length) return;
  const { DB_URL } = JSON.parse(
    execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'json'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }),
  );
  const url = new URL(DB_URL);
  if (url.hostname !== '127.0.0.1' || url.port !== '54322')
    throw Error('Isolated local Supabase required');
  if (ids.some((id) => !/^[0-9a-f-]{36}$/i.test(id)))
    throw Error('Invalid fixture ID');
  const keys = ids.map((id) => "'" + id + "'").join(',');
  execFileSync('psql', ['-X', '-w', '-v', 'ON_ERROR_STOP=1', '-1'], {
    input: `delete from public.product_images where product_id in (${keys});
delete from public.media_assets where product_id in (${keys});
delete from public.carts where guest_scope_hash is not null and id in (
  select ci.cart_id from public.cart_items ci join public.product_variants v on v.id=ci.variant_id where v.product_id in (${keys})
);
delete from public.product_variants where product_id in (${keys});
delete from public.products where id in (${keys});`,
    env: {
      ...process.env,
      PGHOST: url.hostname,
      PGPORT: url.port,
      PGUSER: decodeURIComponent(url.username),
      PGPASSWORD: decodeURIComponent(url.password),
      PGDATABASE: url.pathname.slice(1),
    },
  });
}

test('SSR follows real catalogue edits, private visibility, and safe bag reconciliation', async ({
  page,
}) => {
  test.setTimeout(90000);
  const staff = await syntheticStaff('manager');
  const db = staff.db;
  const products: string[] = [];
  const collections: string[] = [];
  const tag = 'm32-' + crypto.randomUUID().slice(0, 8);
  try {
    const { session } = await elevate(staff.env, staff.email, staff.password);
    const headers = { Authorization: 'Bearer ' + session.access_token };
    const { admin } = catalogueClient(
      apiClient(worker, { token: () => session.access_token }),
    );
    await page.goto(storefront + '/shop?q=' + tag);
    await expect(
      page.getByRole('heading', { name: 'No chocolates match' }),
    ).toBeVisible();
    const fixture = await admin.createProduct({
      name: tag + ' Long botanical chocolate presentation name',
      slug: tag,
      description: 'Synthetic local catalogue fixture.',
    });
    products.push(fixture.id);
    const variant = await admin.createVariant(fixture.id, {
      name: 'Twelve pieces',
      sku: tag,
      pieces: 12,
      pricePaise: 14207,
    });
    const group = await admin.createCollection({
      name: tag + ' Editorial collection with a long title',
      slug: tag,
    });
    collections.push(group.id);
    const info = await admin.createCollection({
      name: tag + ' Informational',
      slug: tag + '-info',
      description: 'Synthetic informational collection',
      informational: true,
    });
    collections.push(info.id);
    await admin.setMembership(group.id, fixture.id, { position: 0 });
    expect(
      (await page.request.get(storefront + '/products/' + tag)).status(),
    ).toBe(404);
    expect(
      (await page.request.get(storefront + '/collections/' + tag)).status(),
    ).toBe(404);

    // Fixture-only publication and activation. Purchase remains unavailable.
    expect(
      (
        await db
          .from('products')
          .update({ status: 'published', featured: true })
          .eq('id', fixture.id)
      ).error,
    ).toBeNull();
    expect(
      (
        await db
          .from('product_variants')
          .update({ active: true })
          .eq('id', variant.id)
      ).error,
    ).toBeNull();
    expect(
      (
        await db
          .from('collections')
          .update({ status: 'published' })
          .in('id', collections)
      ).error,
    ).toBeNull();

    const html = await (
      await page.request.get(storefront + '/products/' + tag)
    ).text();
    expect(html).toContain('₹142.07');
    expect(html).toContain('Long botanical chocolate presentation name');
    await page.goto(storefront + '/shop?q=' + tag + '&pack=12&min=142.07');
    await expect(page.getByRole('option', { name: '12 pc' })).toHaveCount(1);
    await expect(
      page.getByRole('heading', { name: /Long botanical/ }),
    ).toBeVisible();
    await expect(
      page
        .getByRole('region', { name: 'Browse chocolates' })
        .getByText('₹142.07'),
    ).toBeVisible();
    await page
      .getByRole('button', { name: /Quick view.*Long botanical/ })
      .click();
    await expect(
      page.getByRole('dialog').getByRole('button', { name: 'Add to bag' }),
    ).toBeDisabled();
    await page.keyboard.press('Escape');
    await page.goto(storefront + '/collections/' + tag);
    await expect(
      page.getByRole('heading', { name: /Editorial collection/ }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: /Long botanical/ }),
    ).toBeVisible();
    await page.goto(storefront + '/collections/' + tag + '-info');
    await expect(
      page.getByText('Synthetic informational collection'),
    ).toBeVisible();

    const current = (await admin.variants(fixture.id)).items[0];
    await admin.updateVariant(variant.id, {
      updatedAt: current.updatedAt,
      pricePaise: 16023,
    });
    const product = await admin.product(fixture.id);
    await admin.updateProduct(fixture.id, {
      version: product.version,
      name: tag + ' Renamed chocolate',
    });
    const png = readFileSync(
      'assets/test-fixtures/meloura-staging-private-media-test.png',
    );
    const upload = await page.request.post(
      worker + '/v1/media/manage/products/' + fixture.id + '/upload',
      { headers: { ...headers, 'Content-Type': 'image/png' }, data: png },
    );
    expect(upload.status()).toBe(201);
    const gallery = await page.request.get(
      worker + '/v1/media/manage/products/' + fixture.id,
      { headers },
    );
    const [image] = await gallery.json();
    for (const action of [
      {
        operation: 'alt',
        imageId: image.id,
        alt: 'Synthetic cacao colour swatch',
      },
      { operation: 'publish', imageId: image.id },
    ]) {
      expect(
        (
          await page.request.post(
            worker + '/v1/media/manage/products/' + fixture.id + '/actions',
            { headers, data: action },
          )
        ).status(),
      ).toBe(200);
    }
    await page.goto(storefront + '/products/' + tag);
    await expect(
      page.getByRole('heading', { name: /Renamed chocolate/ }),
    ).toBeVisible();
    await expect(page.getByText('₹160.23', { exact: true })).toBeVisible();
    await expect(
      page.getByRole('img', { name: 'Synthetic cacao colour swatch' }),
    ).toHaveJSProperty('complete', true);
    expect(
      await page
        .getByRole('img', { name: 'Synthetic cacao colour swatch' })
        .evaluate((el) => (el as HTMLImageElement).naturalWidth),
    ).toBeGreaterThan(0);
    expect(
      await page.locator('meta[name=robots]').getAttribute('content'),
    ).toContain('noindex');
    if (process.env.MELOURA_CAPTURE_M32 === '1') {
      for (const [label, width, height] of [
        ['mobile', 390, 844],
        ['tablet', 768, 1024],
        ['desktop', 1440, 1080],
      ] as const) {
        await page.setViewportSize({ width, height });
        await page.screenshot({
          path: `docs/frontend/screens/m32-${label}.png`,
          fullPage: true,
          animations: 'disabled',
        });
      }
    }
    for (const width of [320, 375, 390, 430, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    }
    await page.evaluate(
      ({ productId, variantId }) => {
        localStorage.setItem(
          'meloura.bag.v1',
          JSON.stringify({
            version: 2,
            lines: [{ productId, variantId, pricePaise: 14207, quantity: 2 }],
          }),
        );
      },
      { productId: fixture.id, variantId: variant.id },
    );
    await page.goto(storefront + '/cart');
    await page.getByRole('button', { name: 'Import saved selections' }).click();
    await expect(
      page.getByText('A selected pack is no longer available.'),
    ).toBeVisible();
    await expect(
      page.getByText(/Review the current pack prices/),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Proceed to checkout' }),
    ).toHaveCount(0);

    const priced = (await admin.variants(fixture.id)).items[0];
    await admin.updateVariant(variant.id, {
      updatedAt: priced.updatedAt,
      active: false,
    });
    await page.goto(storefront + '/products/' + tag);
    await expect(
      page.getByRole('button', { name: 'Add to bag' }),
    ).toBeDisabled();
    expect(
      (
        await db
          .from('products')
          .update({ status: 'draft' })
          .eq('id', fixture.id)
      ).error,
    ).toBeNull();
    await page.goto(storefront + '/shop?q=' + tag);
    await expect(
      page.getByRole('heading', { name: 'No chocolates match' }),
    ).toBeVisible();
    expect(
      (await page.request.get(storefront + '/products/' + tag)).status(),
    ).toBe(404);
  } finally {
    if (products.length) {
      const media = await db
        .from('media_assets')
        .select('object_path')
        .in('product_id', products);
      expect(media.error).toBeNull();
      if (media.data?.length)
        expect(
          (
            await db.storage
              .from('meloura-media')
              .remove(media.data.map((row) => row.object_path))
          ).error,
        ).toBeNull();
    }
    if (collections.length)
      expect(
        (await db.from('collections').delete().in('id', collections)).error,
      ).toBeNull();
    removeSyntheticProducts(products);
    await staff.cleanup();
  }
});

test('renders all twenty approved prices from isolated published packs', async ({
  page,
}) => {
  test.setTimeout(90000);
  const staff = await syntheticStaff('manager');
  const products: string[] = [];
  page.on('response', (response) => {
    if (
      response.status() >= 400 &&
      response.request().resourceType() === 'document'
    )
      process.stdout.write(
        'Price fixture navigation returned ' + response.status() + '\n',
      );
  });
  page.on('pageerror', (event) =>
    process.stdout.write('Price fixture page error ' + event.name + '\n'),
  );
  const tag = 'm32-prices-' + crypto.randomUUID().slice(0, 8);
  const approved = [
    ['Ivory Pistachio', [2500, 4900, 9500, 15900, 21500]],
    ['Hazel Amour', [2500, 4500, 8500, 14500, 18900]],
    ['Midnight Biscoff', [2900, 5900, 10500, 18900, 24900]],
    ['The Rum Affair', [2500, 4500, 8900, 15500, 20500]],
  ] as const;
  try {
    const { session } = await elevate(staff.env, staff.email, staff.password);
    const { admin } = catalogueClient(
      apiClient(worker, { token: () => session.access_token }),
    );
    const packs = [1, 2, 3, 6, 8];
    for (const [index, [name, prices]] of approved.entries()) {
      const slug = tag + '-' + index;
      const p = await admin.createProduct({ name, slug });
      products.push(p.id);
      for (const [n, pieces] of packs.entries())
        await admin.createVariant(p.id, {
          name: pieces + ' pieces',
          sku: slug + '-' + pieces,
          pieces,
          pricePaise: prices[n],
        });
      expect(
        (
          await staff.db
            .from('products')
            .update({ status: 'published' })
            .eq('id', p.id)
        ).error,
      ).toBeNull();
      expect(
        (
          await staff.db
            .from('product_variants')
            .update({ active: true })
            .eq('product_id', p.id)
        ).error,
      ).toBeNull();
      await page.goto(storefront + '/products/' + slug);
      await expect(
        page.getByRole('heading', { name, exact: true }),
      ).toBeVisible();
      for (const [n, pieces] of packs.entries()) {
        const radio = page.getByRole('radio', {
          name: pieces + (pieces === 1 ? ' piece' : ' pieces'),
          exact: true,
        });
        await radio.click();
        await expect(radio).toBeChecked();
        await expect(page.locator('.pack-price')).toHaveText(
          '₹' + prices[n] / 100,
        );
        await expect(
          page.getByRole('button', { name: 'Add to bag' }),
        ).toBeDisabled();
      }
    }
  } finally {
    removeSyntheticProducts(products);
    await staff.cleanup();
  }
});
