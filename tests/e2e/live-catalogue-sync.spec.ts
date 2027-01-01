import { attachCoverage } from './coverage-fixture';
import { expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from './admin-auth-fixture';
import { localAuth } from '../../apps/api/test-support/local-staff';
import {
  apiClient,
  catalogueClient,
  lifecycleClient,
  merchandisingClient,
} from '../../packages/api-client/src/index';

test.skip(
  process.env.MELOURA_E2E_LIVE_ADMIN !== '1' ||
    process.env.MELOURA_E2E_LIVE !== '1',
  'Requires live local applications',
);
test('reconciles committed changes across independent customer and staff contexts', async ({
  page,
  browser,
  signIn,
}) => {
  test.setTimeout(180000);
  const { db } = localAuth();
  const sharedStock = process.env.MELOURA_M42_SHARED_STOCK === '1';
  const reservationTest =
    sharedStock && process.env.MELOURA_M44_RESERVATIONS === '1';
  const slug = 'm38-' + crypto.randomUUID().slice(0, 8);
  const origin = 'http://127.0.0.1:8787';
  const adminOrigin = 'http://localhost:5173';
  const localTls = process.env.MELOURA_E2E_TLS === '1';
  const shop =
    process.env.MELOURA_M38_PREVIEW === '1'
      ? 'http://localhost:8772'
      : localTls
        ? 'https://localhost:3000'
        : 'http://localhost:3000';
  const newGuest = async (
    options?: Parameters<typeof browser.newContext>[0],
  ) => {
    const guest = await browser.newContext({
      ignoreHTTPSErrors: localTls,
      ...options,
    });
    await attachCoverage(guest);
    return guest;
  };
  const shopper = await newGuest();
  const customer = await shopper.newPage();
  const collectionIds: string[] = [];
  let categoryId: string | undefined;
  let productId: string | undefined;
  try {
    await signIn(
      process.env.MELOURA_M49_ACCEPTANCE === '1' ? 'owner' : 'manager',
    );
    await page.goto(adminOrigin + '/products');
    await expect(
      page.getByRole('heading', { name: 'Products', exact: true }),
    ).toBeVisible();
    const token = await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem('meloura-admin-auth')!)
          .access_token as string,
    );
    const client = apiClient(origin, { token: () => token });
    const admin = catalogueClient(client).admin;
    const lifecycle = lifecycleClient(client);
    const merch = merchandisingClient(client);
    const product = await admin.createProduct({
      name: slug + ' Synthetic',
      slug,
      description: 'Synthetic test record',
      ingredients: ['Synthetic'],
      allergens: ['Synthetic declaration'],
      shelfLifeDays: 14,
      storageInstructions: 'Synthetic instructions',
      packaging: 'Synthetic packaging',
      alcoholContent: 'Synthetic declaration',
    });
    productId = product.id;
    const fixture = await admin.createVariant(product.id, {
      name: 'Synthetic pack',
      sku: slug + '-2',
      pieces: 2,
      pricePaise: 4910,
    });
    async function configure(id: string) {
      await lifecycle.update('variants', id, {
        operation: 'configure',
        updatedAt: (await lifecycle.variant(id)).updatedAt,
        fulfilment: 'ready_stock',
        netWeight: 25,
        packagedWeight: 40,
        width: 50,
        length: 50,
        height: 20,
      });
      await lifecycle.update('variants', id, {
        operation: 'activate',
        updatedAt: (await lifecycle.variant(id)).updatedAt,
      });
      if (!sharedStock)
        expect(
          (
            await db
              .from('inventory')
              .insert({ variant_id: id, on_hand: 8, reserved: 0 })
          ).error,
        ).toBeNull();
    }
    await configure(fixture.id);
    if (sharedStock) {
      const inventory = await page.context().newPage();
      inventory.setDefaultTimeout(12000);
      await inventory.goto(adminOrigin + '/inventory');
      await inventory.getByLabel('Product name').fill(slug);
      await inventory.getByRole('button', { name: 'Apply filters' }).click();
      await inventory
        .getByRole('button', { name: slug + ' Synthetic' })
        .click();
      await inventory.getByLabel('Verified opening count').fill('24');
      await inventory.getByLabel('Reason').fill('Synthetic shared stock');
      await inventory
        .getByRole('button', { name: 'Record opening count' })
        .click();
      await expect(inventory.getByText('24 pieces on hand')).toBeVisible();
      await inventory.reload();
      await inventory.getByLabel('Product name').fill(slug);
      await inventory
        .getByLabel('Existing inventory records')
        .selectOption('configured');
      await inventory.getByRole('button', { name: 'Apply filters' }).click();
      await inventory
        .getByRole('button', { name: slug + ' Synthetic' })
        .click();
      await expect(inventory.getByText('24 pieces on hand')).toBeVisible();
      await inventory.getByLabel('Pieces', { exact: true }).fill('2');
      await inventory
        .getByLabel('Reason')
        .fill('Synthetic production addition');
      await inventory
        .getByRole('button', { name: 'Save stock change' })
        .click();
      await expect(inventory.getByText('26 pieces on hand')).toBeVisible();
      await inventory.getByLabel('Stock action').selectOption('reduce');
      await inventory.getByLabel('Pieces', { exact: true }).fill('2');
      await inventory.getByLabel('Reason').fill('Synthetic wastage');
      await inventory
        .getByRole('button', { name: 'Save stock change' })
        .click();
      await inventory
        .getByRole('button', { name: 'Confirm reduction' })
        .click();
      await expect(inventory.getByText('24 pieces on hand')).toBeVisible();
      await inventory.getByLabel('Stock action').selectOption('threshold');
      await inventory.getByLabel(/Threshold in pieces/).fill('25');
      await inventory
        .getByLabel('Reason')
        .fill('Synthetic low-stock threshold');
      await inventory
        .getByRole('button', { name: 'Save stock change' })
        .click();
      await expect(
        inventory.getByText(/24 pieces on hand.*Low stock/),
      ).toBeVisible();

      const operations = inventory.getByRole('region', {
        name: 'Stock operations and history',
      });
      await operations.getByLabel('Quantity in pieces').fill('2');
      await operations
        .getByLabel('Operational notes')
        .fill('Synthetic structured addition');
      await operations
        .getByRole('button', { name: 'Review stock operation' })
        .click();
      const confirmation = operations.getByRole('dialog', {
        name: 'Confirm stock operation',
      });
      await confirmation
        .getByRole('button', { name: 'Confirm stock operation' })
        .click();
      await expect(
        operations.getByText('Stock movement recorded.'),
      ).toBeVisible();
      await expect(inventory.getByText(/26 pieces on hand/)).toBeVisible();
      await operations
        .getByLabel('Operation', { exact: true })
        .selectOption('count');
      await operations.getByLabel('Physically counted pieces').fill('24');
      await operations
        .getByLabel('Operational notes')
        .fill('Synthetic reconciliation count');
      await operations
        .getByRole('button', { name: 'Review stock operation' })
        .click();
      await confirmation
        .getByRole('button', { name: 'Confirm stock operation' })
        .click();
      await expect(
        operations.getByText('Physical count recorded.'),
      ).toBeVisible();
      await expect(
        operations.getByRole('heading', { name: 'Recent physical counts' }),
      ).toBeVisible();
      await expect(inventory.getByText(/24 pieces on hand/)).toBeVisible();
      if (process.env.MELOURA_M43_CAPTURE === '1') {
        for (const width of [390, 768, 1440]) {
          await inventory.setViewportSize({ width, height: 900 });
          expect(
            await inventory.evaluate(
              () => document.documentElement.scrollWidth,
            ),
          ).toBeLessThanOrEqual(width);
          await operations.screenshot({
            path: 'docs/qa/captures/m4.3/operations-' + width + '.png',
          });
        }
      }
      await inventory.close();
    }
    await lifecycle.update('products', product.id, {
      operation: 'channels',
      version: (await admin.product(product.id)).version,
      localEnabled: true,
      nationalEnabled: false,
    });
    const mediaBase = origin + '/v1/media/manage/products/' + product.id;
    const auth = { Authorization: 'Bearer ' + token };
    const assetResponse = await page.request.post(mediaBase + '/upload', {
      headers: { ...auth, 'Content-Type': 'image/png' },
      data: readFileSync(
        'assets/test-fixtures/meloura-staging-private-media-test.png',
      ),
    });
    expect(assetResponse.status()).toBe(201);
    const image = (
      await (await page.request.get(mediaBase, { headers: auth })).json()
    )[0];
    for (const operation of ['alt', 'publish']) {
      const changed = await page.request.post(mediaBase + '/actions', {
        headers: auth,
        data: {
          operation,
          imageId: image.id,
          ...(operation === 'alt' ? { alt: 'Synthetic sync photograph' } : {}),
        },
      });
      expect(changed.ok()).toBeTruthy();
    }
    const initialGroup = await merch.create('collections', {
      name: slug + ' First',
      slug,
      description: 'Synthetic collection',
    });
    collectionIds.push(initialGroup.id);
    await merch.add(
      'collections',
      initialGroup.id,
      [product.id],
      (await merch.group('collections', initialGroup.id)).updatedAt,
    );
    await lifecycle.update('collections', initialGroup.id, {
      operation: 'publish',
      updatedAt: (await merch.group('collections', initialGroup.id)).updatedAt,
      confirmed: true,
    });
    await customer.goto(shop + '/shop?q=' + slug);
    await expect(
      customer.getByRole('heading', { name: 'No chocolates match' }),
    ).toBeVisible();
    const started = Date.now();
    await lifecycle.update('products', product.id, {
      operation: 'publish',
      version: (await admin.product(product.id)).version,
      confirmed: true,
    });
    const committed = Date.now();
    expect(
      (
        await page.request.get(origin + '/v1/catalogue/products/' + slug)
      ).status(),
    ).toBe(200);
    const publicMs = Date.now() - committed;
    const name = slug + ' Synthetic';
    await expect(customer.getByRole('heading', { name })).toBeVisible({
      timeout: 15000,
    });
    const openMs = Date.now() - committed;
    expect(publicMs).toBeLessThan(2000);
    process.stdout.write(
      `M3.8 local publish: command ${committed - started} ms, fresh API ${publicMs} ms, open shop ${openMs} ms\n`,
    );
    await customer.getByRole('button', { name: 'Quick view ' + name }).click();
    const quick = customer.getByRole('dialog', { name: 'Quick view' });
    await expect(
      quick.getByText('₹49.10', { exact: true }).first(),
    ).toBeVisible();
    const addStarted = Date.now();
    await quick.getByRole('button', { name: 'Add to bag' }).click();
    await expect(quick.getByText('Added to your shopping bag.')).toBeVisible();
    process.stdout.write(
      'M4.5 local cart add and confirmation ' +
        (Date.now() - addStarted) +
        ' ms\n',
    );
    const cookie = (await shopper.cookies()).find(
      ({ name }) => name === '__Host-meloura-cart',
    );
    expect(
      cookie
        ? {
            secure: cookie.secure,
            httpOnly: cookie.httpOnly,
            sameSite: cookie.sameSite,
          }
        : null,
    ).toEqual({ secure: true, httpOnly: true, sameSite: 'Lax' });
    expect(
      await customer.evaluate(() =>
        document.cookie.includes('__Host-meloura-cart'),
      ),
    ).toBe(false);
    expect(
      await customer.evaluate(() => localStorage.getItem('meloura.bag.v1')),
    ).toBeNull();
    const reopened = await newGuest({
      storageState: await shopper.storageState(),
    });
    try {
      const persisted = await reopened.newPage();
      await persisted.goto(shop + '/cart');
      await expect(persisted.locator('.bag-line output')).toHaveText('1');
      await persisted.reload();
      await expect(persisted.locator('.bag-line output')).toHaveText('1');
      const owned = await persisted.request.get(shop + '/api/cart');
      expect(owned.headers()['cache-control']).toBe('private, no-store');
      expect(owned.headers()['vary']).toContain('Cookie');
      expect(await owned.json()).toMatchObject({ packCount: 1 });
      const other = await newGuest();
      try {
        const anonymous = await other.request.get(shop + '/api/cart');
        expect(anonymous.headers()['cache-control']).toBe('private, no-store');
        expect(await anonymous.json()).toBeNull();
      } finally {
        await other.close();
      }
      const denied = await persisted.request.post(shop + '/api/cart', {
        headers: { Origin: 'https://other.example.test' },
        data: {
          action: 'clear',
          cartId: null,
          version: 0,
          operationId: crypto.randomUUID(),
        },
      });
      expect(denied.status()).toBe(403);
      if (process.env.MELOURA_M45_CAPTURE === '1') {
        for (const width of [390, 768, 1440]) {
          await persisted.setViewportSize({ width, height: 900 });
          expect(
            await persisted.evaluate(
              () => document.documentElement.scrollWidth,
            ),
          ).toBeLessThanOrEqual(width);
          await persisted.locator('main').screenshot({
            path: 'docs/qa/captures/m4.5/cart-' + width + '.png',
          });
        }
      }
    } finally {
      await reopened.close();
    }

    const stale = await page.context().newPage();
    await stale.goto(adminOrigin + '/products/' + product.id + '/edit');
    await stale.getByLabel('Product name').fill('Unsaved local input');
    const before = await admin.product(product.id);
    await admin.updateProduct(product.id, {
      version: before.version,
      name: slug + ' Renamed',
    });
    await expect(
      stale.getByText('New catalogue changes are available.'),
    ).toBeVisible({ timeout: 15000 });
    await expect(stale.getByLabel('Product name')).toHaveValue(
      'Unsaved local input',
    );
    await expect(
      quick.getByRole('heading', { name: slug + ' Renamed' }),
    ).toBeVisible({ timeout: 15000 });
    await stale
      .getByRole('button', { name: 'Save changes', exact: true })
      .click();
    await expect(
      stale.getByText(/Product changed or the slug is already used/),
    ).toBeVisible();
    await expect(stale.getByLabel('Product name')).toHaveValue(
      'Unsaved local input',
    );
    await stale.close();

    // Suppress notifications while the authoritative price moves.
    await customer.route('**/api/catalogue-revision', (route) =>
      route.fulfill({ status: 503, body: 'temporary local fault' }),
    );
    const pack = (await admin.variants(product.id)).items[0];
    await admin.updateVariant(pack.id, {
      updatedAt: pack.updatedAt,
      pricePaise: 6143,
    });
    await quick.getByRole('button', { name: 'Add to bag' }).click();
    await expect(quick.getByText(/Catalogue details changed/)).toBeVisible();
    await customer.unroute('**/api/catalogue-revision');
    // Focus/online signals wake the same bounded observer after recovery.
    await customer.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(
      quick.getByText('₹61.43', { exact: true }).first(),
    ).toBeVisible({ timeout: 15000 });
    await customer.goto(shop + '/cart');
    await expect(customer.getByText(/updated pack price/)).toBeVisible();
    await customer.getByRole('button', { name: 'Accept bag updates' }).click();
    await expect(
      customer.getByText('₹61.43', { exact: true }).first(),
    ).toBeVisible();

    await customer.getByLabel('Increase ' + slug + ' Renamed quantity').click();
    await expect(customer.locator('.commerce-summary')).toContainText(
      '₹122.86',
    );
    if (sharedStock) {
      await customer.goto(shop + '/checkout');
      await customer.route('**/api/checkout', (route) =>
        route.request().method() === 'POST'
          ? route.fulfill({ status: 503, body: 'local fault' })
          : route.continue(),
      );
      await customer.getByRole('button', { name: 'Start checkout' }).click();
      await expect(
        customer.locator('.live-checkout').getByRole('alert'),
      ).toContainText('outcome is uncertain');
      await customer.unroute('**/api/checkout');
      await customer.getByRole('button', { name: 'Retry last action' }).click();
      await customer.getByLabel('Full name').fill('Synthetic Shopper');
      await customer.getByLabel('Email').fill('shopper@example.test');
      await customer
        .getByLabel('Mobile (required)', { exact: true })
        .fill('9876543210');
      await customer.getByRole('button', { name: 'Save contact' }).click();
      await expect(customer.locator('.commerce-summary')).toContainText(
        'Synthetic Shopper',
      );
      await customer.getByLabel('Recipient name').fill('Synthetic Recipient');
      await customer.getByLabel('Recipient mobile').fill('9876543211');
      await customer
        .getByLabel('House, flat or building')
        .fill('Test Building');
      await customer.getByLabel('Street or locality').fill('Test Street');
      await customer.getByLabel('City or town').fill('Test City');
      await customer.getByLabel('PIN code').fill('560001');
      await customer
        .getByLabel('State or union territory')
        .selectOption('Karnataka');
      await customer.getByRole('button', { name: 'Save address' }).click();
      await expect(customer.locator('.commerce-summary')).toContainText(
        'Synthetic Recipient',
      );
      await customer
        .getByRole('button', { name: 'Get simulated delivery options' })
        .click();
      await customer
        .getByRole('button', { name: /Local delivery.*simulated/ })
        .click();
      await expect(customer.locator('.commerce-summary')).toContainText(
        '₹122.86',
      );
      const countOrders = async () => {
        const result = await db
          .from('orders')
          .select('id', { count: 'exact', head: true });
        expect(result.error).toBeNull();
        return result.count;
      };
      const originalOrderCount = await countOrders();
      const originalStock = (await admin.inventoryPool(product.id)).balance!;
      await customer
        .getByRole('checkbox', { name: /I understand this test/ })
        .check();
      await customer
        .getByRole('button', { name: 'Confirm and hold stock' })
        .click();
      await expect(customer.getByText('Stock hold recorded.')).toBeVisible();
      await customer.reload();
      await expect(customer.getByText('Stock hold recorded.')).toBeVisible();
      await expect(customer.getByText(/Time remaining:/)).toBeVisible();
      const checkoutResponse = await customer.request.get(
        shop + '/api/checkout',
      );
      expect(checkoutResponse.headers()['cache-control']).toBe(
        'private, no-store',
      );
      expect(await checkoutResponse.json()).toMatchObject({
        status: 'reserved',
      });
      const secondGuest = await newGuest();
      try {
        const blankCheckout = await secondGuest.request.get(
          shop + '/api/checkout',
        );
        expect(await blankCheckout.json()).toBeNull();
        expect(blankCheckout.headers()['cache-control']).toBe(
          'private, no-store',
        );
        const denied = await customer.request.post(shop + '/api/checkout', {
          headers: { Origin: 'https://checkout.example.test' },
          data: { action: 'cancel' },
        });
        expect(denied.status()).toBe(403);
      } finally {
        await secondGuest.close();
      }
      if (process.env.MELOURA_M46_CAPTURE === '1') {
        for (const width of [390, 1440]) {
          await customer.setViewportSize({ width, height: 900 });
          expect(
            await customer.evaluate(() => document.documentElement.scrollWidth),
          ).toBeLessThanOrEqual(width);
          await customer.locator('main').screenshot({
            path: 'docs/qa/captures/m4.6/checkout-' + width + '.png',
          });
        }
        await customer.setViewportSize({ width: 1280, height: 900 });
      }
      if (process.env.MELOURA_M47_ORDERS === '1') {
        await customer
          .getByRole('button', { name: 'Create local simulated order' })
          .click();
        await expect(
          customer.getByRole('heading', { name: 'Order status' }),
        ).toBeVisible();
        const orderPage = await customer.request.get(shop + '/api/order');
        expect(orderPage.headers()['cache-control']).toBe('private, no-store');
        const order = await orderPage.json();
        expect(order).toMatchObject({
          subtotalPaise: 12286,
          payablePaise: null,
          status: 'draft',
          paymentStatus: 'unpaid',
        });
        expect(await countOrders()).toBe((originalOrderCount ?? 0) + 1);
        await customer.reload();
        await expect(
          customer.getByRole('heading', { name: order.reference }),
        ).toBeVisible();
        const orderAdmin = await page.context().newPage();
        try {
          await orderAdmin.goto(adminOrigin + '/orders');
          await orderAdmin.getByRole('link', { name: order.reference }).click();
          await expect(
            orderAdmin.getByRole('heading', { name: order.reference }),
          ).toBeVisible();
          await expect(
            orderAdmin.getByText('Merchandise subtotal ₹122.86', {
              exact: false,
            }),
          ).toBeVisible();
          await expect(
            orderAdmin.getByText('shopper@example.test'),
          ).toHaveCount(0);
          if (process.env.MELOURA_M47_CAPTURE === '1') {
            await orderAdmin.screenshot({
              path: 'docs/qa/captures/m4.7/admin-order.png',
              fullPage: true,
            });
            for (const width of [390, 1440]) {
              await customer.setViewportSize({ width, height: 900 });
              expect(
                await customer.evaluate(
                  () => document.documentElement.scrollWidth,
                ),
              ).toBeLessThanOrEqual(width);
              await customer.screenshot({
                path: 'docs/qa/captures/m4.7/order-' + width + '.png',
                fullPage: true,
              });
            }
            await customer.setViewportSize({ width: 1280, height: 900 });
          }
          if (process.env.MELOURA_M49_ACCEPTANCE === '1') {
            const purchasedPack = (await admin.variants(product.id)).items.find(
              (item) => item.id === fixture.id,
            )!;
            const beforeCancel = await db
              .from('inventory_pools')
              .select('on_hand,held_pieces')
              .eq('product_id', product.id)
              .single();
            expect(beforeCancel.error).toBeNull();
            expect(beforeCancel.data?.held_pieces).toBe(
              purchasedPack.pieces * 2,
            );
            await admin.updateVariant(fixture.id, {
              updatedAt: purchasedPack.updatedAt,
              pricePaise: 7549,
            });
            const currentProduct =
              await catalogueClient(client).public.product(slug);
            expect(
              currentProduct.variants.find((item) => item.id === fixture.id)
                ?.pricePaise,
            ).toBe(7549);
            await orderAdmin.reload();
            await expect(
              orderAdmin.getByText('Merchandise subtotal ₹122.86', {
                exact: false,
              }),
            ).toBeVisible();
            expect(
              (await (await customer.request.get(shop + '/api/order')).json())
                .items,
            ).toEqual(order.items);

            const heldDetail = await admin.reservation(order.reservation.id);
            expect(heldDetail.allocations).toEqual([
              expect.objectContaining({
                pool_product_id: product.id,
                pieces: purchasedPack.pieces * 2,
              }),
            ]);
            const started = Date.now();
            await orderAdmin
              .getByRole('button', { name: 'Cancel unpaid order' })
              .click();
            await orderAdmin
              .getByRole('button', { name: 'Confirm cancellation' })
              .click();
            await expect(
              orderAdmin.getByText('cancelled · Fulfilment not ready'),
            ).toBeVisible();
            await expect(
              customer.getByText('cancelled', { exact: true }),
            ).toBeVisible({ timeout: 15000 });
            process.stdout.write(
              'M4.9 admin-to-guest cancellation ' +
                (Date.now() - started) +
                ' ms\n',
            );
            const afterCancel = await db
              .from('inventory_pools')
              .select('on_hand,held_pieces')
              .eq('product_id', product.id)
              .single();
            expect(afterCancel.error).toBeNull();
            expect(afterCancel.data).toEqual({
              on_hand: beforeCancel.data?.on_hand,
              held_pieces: 0,
            });
            const released = await admin.reservation(order.reservation.id);
            expect(released.events.map((event) => event.operation)).toEqual([
              'create',
              'release',
            ]);
            const audited = await db
              .from('audit_logs')
              .select('action,actor_type')
              .eq('entity_id', order.id);
            expect(audited.error).toBeNull();
            expect(audited.data).toEqual(
              expect.arrayContaining([
                { action: 'order.create', actor_type: 'guest' },
                { action: 'order.cancelled', actor_type: 'staff' },
              ]),
            );
            for (const table of ['payments', 'shipments'] as const) {
              const result = await db
                .from(table)
                .select('id', { count: 'exact', head: true })
                .eq('order_id', order.id);
              expect(result.error).toBeNull();
              expect(result.count).toBe(0);
            }
            if (process.env.MELOURA_M49_CAPTURE === '1') {
              await orderAdmin.screenshot({
                path: 'docs/qa/captures/m4.9/admin-cancelled-order.png',
                fullPage: true,
              });
              await customer.setViewportSize({ width: 390, height: 900 });
              await customer.screenshot({
                path: 'docs/qa/captures/m4.9/mobile-cancelled-order.png',
                fullPage: true,
              });
            }
          } else if (process.env.MELOURA_M48_EXPIRY === '1') {
            const { DB_URL } = JSON.parse(
              execFileSync(
                'pnpm',
                ['exec', 'supabase', 'status', '-o', 'json'],
                {
                  encoding: 'utf8',
                  stdio: ['ignore', 'pipe', 'ignore'],
                },
              ),
            );
            const localDb = new URL(DB_URL);
            expect(['localhost', '127.0.0.1', '[::1]']).toContain(
              localDb.hostname,
            );
            expect(order.reservation.id).toMatch(/^[0-9a-f-]{36}$/);
            execFileSync(
              'psql',
              [
                '-X',
                '-w',
                '-v',
                'ON_ERROR_STOP=1',
                '-v',
                'fixture=' + order.reservation.id,
              ],
              {
                input:
                  "update public.stock_reservations set created_at=clock_timestamp()-interval '3 minutes',expires_at=clock_timestamp()-interval '1 second' where id=:'fixture';",
                env: {
                  ...process.env,
                  PGHOST: localDb.hostname,
                  PGPORT: localDb.port,
                  PGUSER: decodeURIComponent(localDb.username),
                  PGPASSWORD: decodeURIComponent(localDb.password),
                  PGDATABASE: localDb.pathname.slice(1),
                },
              },
            );
            const requested = Date.now();
            if (process.env.MELOURA_M48_AUTO !== '1') {
              const tick = await customer.request.get(
                'http://127.0.0.1:8789/cdn-cgi/local/scheduled',
              );
              expect(tick.ok()).toBe(true);
            }
            await expect(
              customer.getByText('expired', { exact: true }),
            ).toBeVisible({ timeout: 15000 });
            await expect(
              orderAdmin.getByText('expired · Fulfilment not ready'),
            ).toBeVisible({ timeout: 15000 });
            const processor = await page.context().newPage();
            try {
              await processor.goto(adminOrigin + '/inventory');
              await processor
                .getByText('Reservation processor and reconciliation', {
                  exact: true,
                })
                .click();
              await expect(
                processor.getByRole('heading', { name: 'Recent batches' }),
              ).toBeVisible();
              await expect(
                processor.getByText(/Last completed batch/),
              ).toBeVisible();
              if (process.env.MELOURA_M48_CAPTURE === '1')
                await processor.screenshot({
                  path: 'docs/qa/captures/m4.8/processor.png',
                  fullPage: true,
                });
            } finally {
              await processor.close();
            }
            process.stdout.write(
              'M4.8 scheduled release to both open views ' +
                (Date.now() - requested) +
                ' ms\n',
            );
            if (process.env.MELOURA_M48_CAPTURE === '1') {
              await orderAdmin.screenshot({
                path: 'docs/qa/captures/m4.8/admin-expired-order.png',
                fullPage: true,
              });
              await customer.setViewportSize({ width: 390, height: 900 });
              await customer.screenshot({
                path: 'docs/qa/captures/m4.8/guest-expired-order.png',
                fullPage: true,
              });
            }
          } else {
            await customer
              .getByRole('button', { name: 'Cancel unpaid order' })
              .click();
            await expect(
              customer.getByText('cancelled', { exact: true }),
            ).toBeVisible();
            await expect(
              orderAdmin.getByText('cancelled · Fulfilment not ready'),
            ).toBeVisible({ timeout: 15000 });
          }
        } finally {
          await orderAdmin.close();
        }
        expect(
          await (await customer.request.get(shop + '/api/cart')).json(),
        ).toBeNull();
      } else {
        await customer.getByRole('button', { name: 'Cancel checkout' }).click();
        await expect(
          customer.getByText('Checkout status: cancelled.'),
        ).toBeVisible();
        expect(await countOrders()).toBe(originalOrderCount);
      }
      const restoredStock = (await admin.inventoryPool(product.id)).balance!;
      expect(restoredStock.on_hand).toBe(originalStock.on_hand);
      if (process.env.MELOURA_M47_ORDERS === '1') return;
    }

    const second = await admin.createVariant(product.id, {
      name: '12-piece synthetic',
      sku: slug + '-12',
      pieces: 12,
      pricePaise: 17901,
    });
    await configure(second.id);
    await customer.goto(shop + '/products/' + slug);
    await expect(
      customer.getByRole('radio', { name: '12 pieces' }),
    ).toBeVisible();

    if (sharedStock) {
      const change = async (operation: 'reduce' | 'add') => {
        const pool = (await admin.inventoryPool(product.id)).balance!;
        await admin.adjustInventory(product.id, {
          operation,
          version: pool.version,
          quantity: 19,
          reason: 'Synthetic shared availability test',
          operationId: crypto.randomUUID(),
        });
      };
      await change('reduce');
      await expect
        .poll(async () => {
          const result = await catalogueClient(client).public.product(slug);
          return result.variants.map((pack) => pack.availability);
        })
        .toEqual(['available', 'out_of_stock']);
      await change('add');
      await expect
        .poll(async () => {
          const result = await catalogueClient(client).public.product(slug);
          return result.variants.map((pack) => pack.availability);
        })
        .toEqual(['available', 'available']);
      const mixed = await newGuest({
        storageState: {
          cookies: [],
          origins: [
            {
              origin: shop,
              localStorage: [
                {
                  name: 'meloura.bag.v1',
                  value: JSON.stringify({
                    version: 2,
                    lines: [
                      {
                        productId: product.id,
                        variantId: fixture.id,
                        quantity: 7,
                        pricePaise: 6143,
                      },
                      {
                        productId: product.id,
                        variantId: second.id,
                        quantity: 1,
                        pricePaise: 17901,
                      },
                    ],
                  }),
                },
              ],
            },
          ],
        },
      });
      try {
        const bag = await mixed.newPage();
        await bag.goto(shop + '/cart');
        await bag
          .getByRole('button', { name: 'Import saved selections' })
          .click();
        await bag.getByRole('button', { name: 'Accept bag updates' }).click();

        await expect(
          bag.getByText(/exceed the shared chocolate stock/),
        ).toBeVisible();
        await expect(
          bag.getByRole('link', { name: 'Proceed to checkout' }),
        ).toHaveCount(0);
        const firstPack = bag
          .locator('.bag-line')
          .filter({ hasText: '2-piece pack ·' })
          .filter({ hasNotText: '12-piece pack ·' });
        await expect(firstPack.locator('output')).toHaveText('7');
        await firstPack.getByRole('button', { name: /Decrease/ }).click();
        await expect(firstPack.locator('output')).toHaveText('6');
        await expect(
          bag.getByRole('link', { name: 'Proceed to checkout' }),
        ).toBeVisible();
      } finally {
        await mixed.close();
      }
    }

    if (reservationTest) {
      await customer.bringToFront();
      await customer.getByRole('radio', { name: '12 pieces' }).check();
      await expect(
        customer.getByRole('button', { name: 'Add to bag' }),
      ).toBeEnabled({ timeout: 15000 });
      const scope = crypto.randomUUID();
      const request = await db.rpc('shared_stock_reservation_create', {
        trusted_checkout: scope,
        operation_key: crypto.randomUUID(),
        correlation: crypto.randomUUID(),
        lines: [{ variant_id: fixture.id, quantity: 7, expected_paise: 6143 }],
      });
      expect(request.error).toBeNull();
      const hold = request.data as { id: string };
      const start = Date.now();
      await expect(
        customer.getByRole('button', { name: 'Add to bag' }),
      ).toBeDisabled({ timeout: 15000 });
      process.stdout.write(
        'M4.4 open PDP hold visibility ' + (Date.now() - start) + ' ms\n',
      );
      const inventory = await page.context().newPage();
      try {
        await inventory.goto(adminOrigin + '/inventory');
        await inventory
          .getByLabel('Existing inventory records')
          .selectOption('configured');
        await inventory.getByLabel('Product name').fill(slug);
        await inventory.getByRole('button', { name: 'Apply filters' }).click();
        await inventory
          .getByRole('button', { name: slug + ' Renamed' })
          .click();
        const reservations = inventory.getByRole('region', {
          name: 'Stock reservations',
        });
        await expect(
          reservations.getByText(
            '14 pieces reserved · 10 pieces available before catalogue checks',
          ),
        ).toBeVisible();
        await reservations
          .getByRole('row')
          .filter({ hasText: hold.id })
          .getByRole('button', { name: 'View reservation' })
          .click();
        await expect(
          reservations.getByText('Trusted checkout hold'),
        ).toBeVisible();
        if (process.env.MELOURA_M44_CAPTURE === '1') {
          for (const width of [390, 1440]) {
            await inventory.setViewportSize({ width, height: 900 });
            expect(
              await inventory.evaluate(
                () => document.documentElement.scrollWidth,
              ),
            ).toBeLessThanOrEqual(width);
            await reservations.screenshot({
              path: 'docs/qa/captures/m4.4/reservations-' + width + '.png',
            });
          }
        }
      } finally {
        await inventory.close();
      }
      expect(
        (
          await db.rpc('shared_stock_reservation_transition', {
            trusted_checkout: scope,
            target: hold.id,
            event_key: crypto.randomUUID(),
            action: 'release',
            evidence: 'Synthetic browser release',
            correlation: crypto.randomUUID(),
          })
        ).error,
      ).toBeNull();
      await customer.bringToFront();
      await expect(
        customer.getByRole('button', { name: 'Add to bag' }),
      ).toBeEnabled({ timeout: 15000 });
    }

    const oldAsset = image.media_asset_id as string;
    const replace = await page.request.post(
      mediaBase + '/upload?replace=' + image.id,
      {
        headers: { ...auth, 'Content-Type': 'image/png' },
        data: readFileSync(
          'assets/test-fixtures/meloura-staging-private-media-test.png',
        ),
      },
    );
    expect(replace.status()).toBe(201);
    const replaced = (await replace.json()).id as string;
    expect(replaced).not.toBe(oldAsset);
    for (const operation of ['alt', 'publish']) {
      const response = await page.request.post(mediaBase + '/actions', {
        headers: auth,
        data: {
          operation,
          imageId: image.id,
          ...(operation === 'alt'
            ? { alt: 'Synthetic replacement version' }
            : {}),
        },
      });
      expect(response.ok()).toBeTruthy();
    }
    const newer = customer
      .getByRole('img', { name: 'Synthetic replacement version' })
      .first();
    await expect(newer).toBeVisible({ timeout: 15000 });
    await expect(newer).toHaveAttribute('src', new RegExp(replaced));
    expect(
      (
        await page.request.get(origin + '/v1/media/public/' + oldAsset)
      ).status(),
    ).toBe(404);
    const additional = await page.request.post(mediaBase + '/upload', {
      headers: { ...auth, 'Content-Type': 'image/png' },
      data: readFileSync(
        'assets/test-fixtures/meloura-staging-private-media-test.png',
      ),
    });
    expect(additional.status()).toBe(201);
    const gallery = await (
      await page.request.get(mediaBase, { headers: auth })
    ).json();
    const added = gallery.find((row: { id: string }) => row.id !== image.id);
    for (const operation of ['alt', 'publish', 'order']) {
      const response = await page.request.post(mediaBase + '/actions', {
        headers: auth,
        data:
          operation === 'order'
            ? { operation, ids: [added.id, image.id] }
            : {
                operation,
                imageId: added.id,
                ...(operation === 'alt'
                  ? { alt: 'Synthetic ordered photograph' }
                  : {}),
              },
      });
      expect(response.ok()).toBeTruthy();
    }
    await customer
      .getByRole('button', { name: 'View image 1', exact: true })
      .click({ timeout: 15000 });
    await expect(
      customer
        .getByRole('img', { name: 'Synthetic ordered photograph' })
        .first(),
    ).toBeVisible();

    const category = await merch.create('categories', {
      name: slug + ' Category',
      slug,
    });
    categoryId = category.id;
    await merch.add(
      'categories',
      category.id,
      [product.id],
      (await merch.group('categories', category.id)).updatedAt,
    );
    await lifecycle.update('categories', category.id, {
      operation: 'publish',
      updatedAt: (await merch.group('categories', category.id)).updatedAt,
      confirmed: true,
    });
    const other = await merch.create('collections', {
      name: slug + ' Second',
      slug: slug + '-second',
      description: 'Synthetic collection',
    });
    collectionIds.push(other.id);
    await merch.add(
      'collections',
      other.id,
      [product.id],
      (await merch.group('collections', other.id)).updatedAt,
    );
    await merch.assign(
      'collections',
      other.id,
      product.id,
      (await merch.group('collections', other.id)).updatedAt,
      1,
    );
    await lifecycle.update('collections', other.id, {
      operation: 'publish',
      updatedAt: (await merch.group('collections', other.id)).updatedAt,
      confirmed: true,
    });
    await customer.goto(
      shop + '/shop?collection=' + slug + '-second&category=' + category.id,
    );
    await expect(
      customer.getByRole('heading', { name: slug + ' Renamed' }),
    ).toHaveCount(1);

    await customer.goto(shop + '/cart');
    await lifecycle.update('products', product.id, {
      operation: 'suspend',
      version: (await admin.product(product.id)).version,
    });
    await expect(
      customer.getByText('A selected pack is no longer available.'),
    ).toBeVisible({ timeout: 15000 });
    await lifecycle.update('products', product.id, {
      operation: 'resume',
      version: (await admin.product(product.id)).version,
    });
    await expect(
      customer.getByRole('link', { name: 'Proceed to checkout' }),
    ).toBeVisible({ timeout: 15000 });
    const latest = (await admin.variants(product.id)).items.find(
      (item) => item.id === fixture.id,
    )!;
    await admin.updateVariant(latest.id, {
      updatedAt: latest.updatedAt,
      active: false,
    });
    await expect(
      customer.getByText('A selected pack is no longer available.'),
    ).toBeVisible({ timeout: 15000 });
    await customer.goto(shop + '/products/' + slug);
    if (process.env.MELOURA_M38_BENCH === '1') {
      const api: number[] = [];
      const open: number[] = [];
      const records: Record<number, number> = {};
      customer.on('response', (response) => {
        if (new URL(response.url()).pathname === '/api/catalogue-revision')
          records[response.status()] = (records[response.status()] ?? 0) + 1;
      });
      await expect(customer.locator('.pack-price')).toContainText('₹179.01');
      for (let sample = 2; sample <= 6; sample++) {
        const variant = (await admin.variants(product.id)).items.find(
          (item) => item.id === second.id,
        )!;
        await admin.updateVariant(second.id, {
          pricePaise: 17900 + sample,
          updatedAt: variant.updatedAt,
        });
        const stamp = Date.now();
        const fresh = await page.request.get(
          origin + '/v1/catalogue/products/' + slug,
        );
        expect((await fresh.json()).variants).toEqual([
          expect.objectContaining({
            id: second.id,
            pricePaise: 17900 + sample,
          }),
        ]);
        api.push(Date.now() - stamp);
        await expect(customer.locator('.pack-price')).toContainText(
          '₹179.0' + sample,
          { timeout: 15000 },
        );
        open.push(Date.now() - stamp);
      }
      for (const [kind, list] of [
        ['API', api],
        ['open page', open],
      ] as const) {
        list.sort((a, b) => a - b);
        process.stdout.write(
          `M3.8 ${kind} n=5, median/P95: ${list[2]}/${list[4]} ms\n`,
        );
      }
      process.stdout.write(
        'M3.8 observed revision HTTP status counts: ' +
          JSON.stringify(records) +
          '\n',
      );
    }

    await lifecycle.update('products', product.id, {
      operation: 'unpublish',
      version: (await admin.product(product.id)).version,
    });
    await expect(
      customer.getByRole('heading', { name: slug + ' Renamed' }),
    ).toHaveCount(0, { timeout: 15000 });
    expect((await page.request.get(shop + '/products/' + slug)).status()).toBe(
      404,
    );
    expect((await admin.product(product.id)).status).toBe('draft');
    await lifecycle.update('products', product.id, {
      operation: 'publish',
      version: (await admin.product(product.id)).version,
      confirmed: true,
    });
    await admin.archiveProduct(product.id, {
      version: (await admin.product(product.id)).version,
    });
    expect((await page.request.get(shop + '/products/' + slug)).status()).toBe(
      404,
    );
  } finally {
    if (collectionIds.length)
      expect(
        (await db.from('collections').delete().in('id', collectionIds)).error,
      ).toBeNull();
    if (categoryId)
      expect(
        (await db.from('categories').delete().eq('id', categoryId)).error,
      ).toBeNull();
    if (productId) {
      const assets = await db
        .from('media_assets')
        .select('object_path')
        .eq('product_id', productId);
      if (assets.data?.length)
        expect(
          (
            await db.storage
              .from('meloura-media')
              .remove(assets.data.map(({ object_path }) => object_path))
          ).error,
        ).toBeNull();
      const { DB_URL } = JSON.parse(
        execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'json'], {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore'],
        }),
      );
      const url = new URL(DB_URL);
      expect(['127.0.0.1', 'localhost', '[::1]']).toContain(url.hostname);
      execFileSync('psql', ['-X', '-w', '-v', 'ON_ERROR_STOP=1'], {
        input: `begin;
create temp table browser_order_ids on commit drop as select o.id from public.orders o
  join public.guest_checkouts k on k.id=o.checkout_id join public.cart_items ci on ci.cart_id=k.cart_id
  join public.product_variants v on v.id=ci.variant_id where v.product_id='${productId}';
update public.stock_reservations set order_id=null where order_id in (select id from browser_order_ids);
delete from public.audit_logs where entity_type='order' and entity_id in (select id from browser_order_ids);
delete from public.order_status_history where order_id in (select id from browser_order_ids);
delete from public.order_items where order_id in (select id from browser_order_ids);
delete from public.orders where id in (select id from browser_order_ids);
delete from public.guest_checkouts where cart_id in (select ci.cart_id from public.cart_items ci join public.product_variants v on v.id=ci.variant_id where v.product_id='${productId}');
${
  sharedStock
    ? `delete from public.inventory_counts where pool_product_id='${productId}';
delete from public.inventory_movements where pool_product_id='${productId}';
${
  sharedStock
    ? `create temp table browser_hold_ids on commit drop as select reservation_id from public.stock_reservation_allocations where pool_product_id='${productId}';
delete from public.stock_reservation_events where reservation_id in (select reservation_id from browser_hold_ids);
delete from public.stock_reservation_lines where reservation_id in (select reservation_id from browser_hold_ids);
delete from public.stock_reservation_allocations where reservation_id in (select reservation_id from browser_hold_ids);
delete from public.stock_reservations where id in (select reservation_id from browser_hold_ids);`
    : ''
}
delete from public.inventory_pools where product_id='${productId}';
delete from public.audit_logs where entity_type='inventory_pool' and entity_id='${productId}';`
    : ''
}
delete from public.inventory where variant_id in (select id from public.product_variants where product_id='${productId}');
delete from public.product_images where product_id='${productId}';
delete from public.media_assets where product_id='${productId}';
delete from public.carts where guest_scope_hash is not null and id in (
  select ci.cart_id from public.cart_items ci join public.product_variants v on v.id=ci.variant_id where v.product_id='${productId}'
);
delete from public.product_variants where product_id='${productId}';
delete from public.products where id='${productId}';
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
    await shopper.close();
  }
});
