import { execFileSync } from 'node:child_process';
import { expect } from '@playwright/test';
import { test } from './admin-auth-fixture';
import { localAuth } from '../../apps/api/test-support/local-staff';

test.skip(
  process.env.MELOURA_E2E_LIVE_ADMIN !== '1' ||
    process.env.MELOURA_E2E_LIVE !== '1',
  'Requires the live local apps',
);
test('publishes only ready products, reconciles sales changes, and restores privately', async ({
  page,
  signIn,
}) => {
  test.setTimeout(120000);
  page.setDefaultTimeout(12000);
  const { db } = localAuth();
  const slug = 'm37-' + crypto.randomUUID().slice(0, 8);
  const admin = 'http://localhost:5173';
  const shop =
    process.env.MELOURA_M37_PREVIEW === '1'
      ? 'http://localhost:8772'
      : 'http://localhost:3000';
  const worker = 'http://127.0.0.1:8787';
  const detail = shop + '/products/' + slug;
  let id: string | undefined;
  try {
    await signIn('manager');
    await page.goto(admin + '/products/new');
    await page.getByLabel('Product name').fill(slug + ' synthetic chocolate');
    await page.getByLabel('Slug').fill(slug);
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(
      page.getByRole('heading', { name: slug + ' synthetic chocolate' }),
    ).toBeVisible();
    const saved = await db
      .from('products')
      .select('id,version')
      .eq('slug', slug)
      .single();
    expect(saved.error).toBeNull();
    id = saved.data!.id;
    expect((await page.request.get(detail)).status()).toBe(404);
    await page.getByRole('link', { name: 'Protected preview' }).click();
    await expect(
      page.getByText('Staff preview. Purchase actions are disabled.'),
    ).toBeVisible();
    const edit = admin + '/products/' + id + '/edit';
    await page.goto(edit);
    const ready = page.getByRole('region', { name: 'Publication readiness' });
    await expect(
      ready.getByRole('button', { name: 'Publish product', exact: true }),
    ).toBeDisabled();
    const blocked = await page.evaluate(
      async ({ id, version, worker }) => {
        const { access_token } = JSON.parse(
          localStorage.getItem('meloura-admin-auth')!,
        );
        return (
          await fetch(worker + '/v1/admin/lifecycle/products/' + id, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: 'Bearer ' + access_token,
            },
            body: JSON.stringify({
              operation: 'publish',
              version,
              confirmed: true,
            }),
          })
        ).status;
      },
      { id, version: saved.data!.version, worker },
    );
    expect(blocked).toBe(422);
    for (const [label, value] of [
      ['Description', 'Synthetic QA product for local tests.'],
      ['Ingredients (one per line)', 'Synthetic ingredient'],
      ['Allergens (one per line)', 'Synthetic declaration'],
      ['Shelf life (days)', '14'],
      ['Storage instructions', 'Synthetic storage instructions'],
      ['Packaging', 'Synthetic packaging'],
      ['Alcohol information', 'Synthetic fixture declaration'],
    ]) {
      await page
        .getByRole(label === 'Shelf life (days)' ? 'spinbutton' : 'textbox', {
          name: label,
          exact: true,
        })
        .fill(value);
    }
    // Editing a channel before the product save finishes must survive readiness refresh.
    const localSales = ready.getByLabel('Approved local sales channel');
    await localSales.check();
    const refreshed = page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        response.url().endsWith('/lifecycle/products/' + id),
    );
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Product changes saved.')).toBeVisible();
    expect((await refreshed).status()).toBe(200);
    await expect(localSales).toBeChecked();
    await ready.getByRole('button', { name: 'Save sales channels' }).click();
    await expect(ready.getByText('Lifecycle change saved.')).toBeVisible();
    const persistedChannels = await db
      .from('products')
      .select('local_enabled,national_enabled')
      .eq('id', id)
      .single();
    expect(persistedChannels.error).toBeNull();
    expect(persistedChannels.data?.local_enabled).toBe(true);
    const packs = page.getByRole('region', { name: 'Variants and pricing' });
    for (const [pieces, price] of [
      [2, '44.20'],
      [6, '149.90'],
    ] as const) {
      const sku = slug + '-' + pieces;
      await packs
        .getByRole('button', { name: 'Add variant', exact: true })
        .click();
      await packs.getByLabel('Variant label').fill(pieces + ' test pieces');
      await packs.getByLabel('Pieces per pack').fill(String(pieces));
      await packs.getByLabel('SKU', { exact: true }).fill(sku);
      await packs.getByLabel('Pack price (INR)').fill(price);
      await packs.getByRole('button', { name: 'Save variant' }).click();
      await expect(
        packs.getByRole('button', {
          name: 'Availability for ' + sku,
          exact: true,
        }),
      ).toBeVisible();
      await packs
        .getByRole('button', { name: 'Availability for ' + sku })
        .click();
      const dialog = page.getByRole('dialog', {
        name: 'Pack availability and logistics',
      });
      await dialog.getByLabel('Fulfilment model').selectOption('ready_stock');
      for (const label of [
        'Net weight (g)',
        'Packaged weight (g)',
        'Width (mm)',
        'Height (mm)',
        'Length (mm)',
      ])
        await dialog.getByLabel(label, { exact: true }).fill('30');
      await dialog
        .getByRole('button', { name: 'Save pack specifications' })
        .click();
      await expect(dialog).toHaveCount(0);
      await packs
        .getByRole('button', { name: 'Availability for ' + sku })
        .click();
      await dialog.getByRole('button', { name: 'Activate pack' }).click();
      await expect(dialog).toHaveCount(0);
    }
    const photos = page.getByRole('region', { name: 'Product photographs' });
    await photos
      .getByLabel('Select or drop gallery images')
      .setInputFiles(
        'assets/test-fixtures/meloura-staging-private-media-test.png',
      );
    await photos
      .getByRole('button', { name: 'Upload selected images' })
      .click();
    await photos
      .getByLabel('Image alternative text')
      .fill('Synthetic cacao swatch');
    await photos.getByRole('button', { name: 'Save alt text' }).click();
    await photos.getByRole('button', { name: 'Publish image' }).click();
    await expect(
      ready.getByRole('button', { name: 'Publish product', exact: true }),
    ).toBeEnabled();
    if (process.env.MELOURA_CAPTURE_M37 === '1') {
      for (const [label, width] of [
        ['mobile', 390],
        ['tablet', 768],
        ['small', 1024],
        ['desktop', 1440],
        ['wide', 1920],
      ] as const) {
        await page.setViewportSize({ width, height: 1000 });
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(width);
        if ([390, 768, 1440].includes(width))
          await ready.screenshot({
            path: 'docs/frontend/screens/m37-' + label + '.png',
            animations: 'disabled',
          });
      }
    }
    async function transition(button: string, operation: string) {
      await ready.getByRole('button', { name: button, exact: true }).click();
      await page
        .getByRole('dialog', { name: 'Confirm ' + operation })
        .getByRole('button', { name: 'Confirm ' + operation })
        .click();
      await expect(
        page.getByRole('dialog', { name: 'Confirm ' + operation }),
      ).toHaveCount(0);
    }
    await transition('Publish product', 'publish');
    await expect(
      ready.getByRole('button', { name: 'Unpublish product', exact: true }),
    ).toBeVisible();
    const customer = await page.context().newPage();
    await customer.goto(detail);
    await expect(
      customer.getByRole('button', { name: 'Add to bag' }),
    ).toBeDisabled();
    const fixture = await db
      .from('product_variants')
      .select('id,piece_count')
      .eq('product_id', id)
      .order('piece_count');
    expect(fixture.error).toBeNull();
    const [two, six] = fixture.data!;
    // Isolated local inventory, using the existing ready-stock model only.
    expect(
      (
        await db.from('inventory').insert([
          { variant_id: two.id, on_hand: 4, reserved: 0 },
          { variant_id: six.id, on_hand: 0, reserved: 0 },
        ])
      ).error,
    ).toBeNull();
    const publicData = await (
      await page.request.get(worker + '/v1/catalogue/products/' + slug)
    ).json();
    expect(publicData.variants).toMatchObject([
      { id: two.id, availability: 'available' },
      { id: six.id, availability: 'out_of_stock' },
    ]);
    // Establish the public API state before testing a single storefront reload.
    expect((await customer.reload())?.status()).toBe(200);
    await expect(
      customer.getByRole('button', { name: 'Add to bag' }),
    ).toBeEnabled();
    const listing =
      worker +
      '/v1/catalogue/products?search=' +
      slug +
      '&availability=available';
    for (const [pieces, count] of [
      [2, 1],
      [6, 0],
    ]) {
      const result = await page.request.get(listing + '&pieces=' + pieces);
      expect(result.status()).toBe(200);
      expect((await result.json()).items).toHaveLength(count);
    }
    if (process.env.MELOURA_M37_MEASURE === '1') {
      const elapsed: number[] = [];
      for (let sample = 0; sample < 10; sample++) {
        const start = performance.now();
        const response = await page.request.get(listing + '&pieces=2');
        expect((await response.json()).items).toHaveLength(1);
        elapsed.push(performance.now() - start);
      }
      elapsed.sort((a, b) => a - b);
      process.stdout.write(
        'Local filtered purchase eligibility (n=10), median/P95 ms: ' +
          ((elapsed[4] + elapsed[5]) / 2).toFixed(2) +
          '/' +
          elapsed[9].toFixed(2) +
          '\n',
      );
    }
    const staffListing = await page.evaluate(
      async ({ worker, slug }) => {
        const { access_token } = JSON.parse(
          localStorage.getItem('meloura-admin-auth')!,
        );
        const response = await fetch(
          worker +
            '/v1/admin/product-summaries?search=' +
            slug +
            '&availability=available',
          {
            headers: { Authorization: 'Bearer ' + access_token },
          },
        );
        return {
          status: response.status,
          items: (await response.json()).items,
        };
      },
      { worker, slug },
    );
    expect(staffListing).toMatchObject({
      status: 200,
      items: [{ id, availability: 'available' }],
    });
    await customer.goto(shop + '/shop?q=' + slug + '&pack=2');
    await expect(
      customer
        .getByRole('region', { name: 'Browse chocolates' })
        .locator('.menu-tile')
        .filter({
          has: customer.getByRole('heading', {
            name: slug + ' synthetic chocolate',
          }),
        })
        .getByText('Available', { exact: true }),
    ).toBeVisible();
    await customer
      .getByRole('button', {
        name: 'Quick view ' + slug + ' synthetic chocolate',
      })
      .click();
    await expect(
      customer
        .getByRole('dialog', { name: 'Quick view' })
        .getByRole('button', { name: 'Add to bag' }),
    ).toBeEnabled();
    await customer.goto(detail);
    for (const width of [320, 390, 768, 1024, 1440, 1920]) {
      await customer.setViewportSize({ width, height: 900 });
      expect(
        await customer.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    }
    await customer.getByRole('button', { name: 'Add to bag' }).click();
    await expect(customer.getByText(/Added 1 × 2-piece/)).toBeVisible();
    await transition('Suspend product sales', 'suspend');
    await expect(
      ready.getByRole('button', { name: 'Resume product sales' }),
    ).toBeVisible();
    await customer.goto(shop + '/cart');
    await expect(
      customer.getByText('A selected pack is no longer available.'),
    ).toBeVisible();
    await transition('Resume product sales', 'resume');
    await expect(
      ready.getByRole('button', { name: 'Suspend product sales' }),
    ).toBeVisible();
    await customer.goto(detail);
    await expect(
      customer.getByRole('button', { name: 'Add to bag' }),
    ).toBeEnabled();
    await packs
      .getByRole('button', { name: 'Deactivate ' + slug + '-6' })
      .click();
    await page.getByRole('button', { name: 'Confirm deactivation' }).click();
    await expect(packs.getByText('Variant deactivated.')).toBeVisible();
    await customer.goto(detail + '?variant=' + six.id);
    await expect(
      customer.getByText(
        'This pack is no longer offered. Choose a pack to continue.',
      ),
    ).toBeVisible();
    await expect(
      customer.getByRole('button', { name: 'Add to bag' }),
    ).toBeDisabled();

    await transition('Unpublish product', 'unpublish');
    expect((await page.request.get(detail)).status()).toBe(404);
    await expect(
      ready.getByRole('button', { name: 'Publish product', exact: true }),
    ).toBeEnabled();
    await transition('Publish product', 'publish');
    await expect(
      ready.getByRole('button', { name: 'Unpublish product', exact: true }),
    ).toBeVisible();
    await page.goto(admin + '/products/' + id);
    await page
      .getByRole('button', { name: 'Archive product', exact: true })
      .click();
    await page.getByRole('button', { name: 'Confirm archive' }).click();
    await expect(
      ready.getByRole('button', { name: 'Restore product as draft' }),
    ).toBeVisible();
    expect((await page.request.get(detail)).status()).toBe(404);
    await transition('Restore product as draft', 'restore');
    await expect(
      ready.getByRole('button', { name: 'Publish product', exact: true }),
    ).toBeVisible();
    expect((await page.request.get(detail)).status()).toBe(404);
    const audits = await db
      .from('audit_logs')
      .select('action,request_id')
      .eq('entity_id', id);
    expect(audits.data?.map((item) => item.action)).toEqual(
      expect.arrayContaining([
        'lifecycle_publish',
        'lifecycle_unpublish',
        'lifecycle_suspend',
        'lifecycle_resume',
        'product_archive',
        'lifecycle_restore',
      ]),
    );
    await customer.close();
  } finally {
    if (id) {
      const assets = await db
        .from('media_assets')
        .select('object_path')
        .eq('product_id', id);
      if (assets.data?.length)
        expect(
          (
            await db.storage
              .from('meloura-media')
              .remove(assets.data.map((item) => item.object_path))
          ).error,
        ).toBeNull();
      const { DB_URL } = JSON.parse(
        execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'json'], {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore'],
        }),
      );
      const url = new URL(DB_URL);
      expect(['localhost', '127.0.0.1', '[::1]']).toContain(url.hostname);
      execFileSync('psql', ['-X', '-w', '-v', 'ON_ERROR_STOP=1'], {
        input: `begin;
delete from public.inventory where variant_id in (select id from public.product_variants where product_id='${id}');
delete from public.product_images where product_id='${id}';
delete from public.media_assets where product_id='${id}';
delete from public.carts where guest_scope_hash is not null and id in (
  select ci.cart_id from public.cart_items ci join public.product_variants v on v.id=ci.variant_id where v.product_id='${id}'
);
delete from public.product_variants where product_id='${id}';
delete from public.products where id='${id}';
commit;`,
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
  }
});
