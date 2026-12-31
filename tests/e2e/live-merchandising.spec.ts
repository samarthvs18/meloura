import { expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { test } from './admin-auth-fixture';
import { localAuth } from '../../apps/api/test-support/local-staff';

test.skip(
  process.env.MELOURA_E2E_LIVE_ADMIN !== '1' ||
    process.env.MELOURA_E2E_LIVE !== '1',
  'Requires live local admin and storefront',
);

test('manages classification, curated memberships and private collection covers', async ({
  page,
  signIn,
}) => {
  test.setTimeout(75000);
  page.setDefaultTimeout(12000);
  const { db } = localAuth();
  const tag = 'm36-' + crypto.randomUUID().slice(0, 8);
  const admin = 'http://localhost:5173';
  const publicSite =
    process.env.MELOURA_E2E_MERCH_PREVIEW === '1'
      ? 'http://localhost:8772'
      : 'http://localhost:3000';
  const worker = 'http://127.0.0.1:8787';
  const productIds: string[] = [];
  const groupIds: string[] = [];
  let categoryId: string | undefined;
  async function group(
    kind: 'categories' | 'collections',
    suffix: string,
    info = false,
  ) {
    await page.goto(admin + '/' + kind + '/new');
    await page.getByLabel('Name', { exact: true }).fill(tag + ' ' + suffix);
    await page
      .getByLabel('Description', { exact: true })
      .fill('Synthetic local test description.');
    if (info) await page.getByLabel('Informational collection').check();
    if (kind === 'collections' && !info) {
      await page.getByLabel('Featured collection').check();
      await page.getByLabel('SEO page title').fill('Synthetic SEO ' + tag);
    }
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(page).toHaveURL(new RegExp('/' + kind + '/[0-9a-f-]{36}$'));
    const id = page.url().split('/').at(-1)!;
    if (kind === 'collections') groupIds.push(id);
    else categoryId = id;
    return id;
  }
  try {
    expect(
      (
        await page.request.post(worker + '/v1/admin/merchandising/categories', {
          data: { name: 'Synthetic', slug: tag },
        })
      ).status(),
    ).toBe(401);
    await signIn('manager');
    const fixtures = await db
      .from('products')
      .insert([
        { name: tag + ' First', slug: tag + '-first' },
        { name: tag + ' Second', slug: tag + '-second' },
      ])
      .select('id,slug,price:product_variants(price_paise)');
    expect(fixtures.error).toBeNull();
    productIds.push(...fixtures.data!.map(({ id }) => id));

    const category = await group('categories', 'Classification');
    const collection = await group('collections', 'Selection');
    const informational = await group('collections', 'Information', true);
    expect(
      (
        await page.request.get(
          publicSite + '/collections/' + tag + '-selection',
        )
      ).status(),
    ).toBe(404);
    await expect(
      page.getByText('Informational collections have no product assignments.'),
    ).toBeVisible();
    await page.goto(admin + '/collections/' + collection);
    const memberships = page.getByRole('region', {
      name: 'Product memberships',
    });
    await memberships.getByLabel('Find a product to assign').fill(tag);
    await memberships.getByRole('button', { name: 'Apply filters' }).click();
    await memberships.getByLabel('Select ' + tag + ' First').check();
    await memberships.getByLabel('Select ' + tag + ' Second').check();
    await memberships
      .getByRole('button', { name: 'Assign selected products (2)' })
      .click();
    await expect(
      memberships.getByRole('link', { name: tag + ' First' }),
    ).toBeVisible();
    const secondRow = memberships
      .getByRole('row')
      .filter({ hasText: tag + ' Second' })
      .filter({ has: page.getByRole('button', { name: 'Save position' }) });
    await secondRow.getByLabel('Position for ' + tag + ' Second').fill('0');
    // Pause the real gallery reload so stale revision writes can be tested deterministically.
    const galleryUrl = worker + '/v1/media/manage/collections/' + collection;
    let resume!: () => void;
    const gate = new Promise<void>((resolve) => {
      resume = resolve;
    });
    const requested = page.waitForRequest(
      (r) => r.method() === 'GET' && r.url() === galleryUrl,
    );
    await page.route(galleryUrl, async (route) => {
      if (route.request().method() === 'GET') await gate;
      await route.continue();
    });
    await secondRow.getByRole('button', { name: 'Save position' }).click();
    await expect(
      memberships.getByText('Product membership saved.'),
    ).toBeVisible();
    await expect(memberships.getByRole('row').nth(1)).toContainText(
      tag + ' Second',
    );

    const covers = page.getByRole('region', { name: 'Collection cover' });
    try {
      await requested;
      await expect(
        covers.getByLabel('Select a cover photograph'),
      ).toBeDisabled();
    } finally {
      resume();
    }
    await expect(covers.getByLabel('Select a cover photograph')).toBeEnabled();
    await page.unroute(galleryUrl);
    await covers
      .getByLabel('Select a cover photograph')
      .setInputFiles(
        'assets/test-fixtures/meloura-staging-private-media-test.png',
      );
    await covers.getByRole('button', { name: 'Upload cover' }).click();
    await expect(covers.getByText('Private draft')).toBeVisible();
    await covers
      .getByLabel('Cover alternative text')
      .fill('Synthetic collection colour sample');
    await covers.getByRole('button', { name: 'Save cover alt text' }).click();
    await expect(
      covers.getByRole('img', { name: 'Synthetic collection colour sample' }),
    ).toBeVisible();
    await covers.getByRole('button', { name: 'Approve cover' }).click();
    await expect(covers.getByText('Approved cover')).toBeVisible();
    const assets = await db
      .from('collection_cover_assets')
      .select('id,state,object_path')
      .eq('collection_id', collection);
    expect(assets.error).toBeNull();
    expect(assets.data).toHaveLength(1);
    const asset = assets.data![0];
    expect(asset.state).toBe('published');
    expect(
      (await page.request.get(worker + '/v1/media/cover/' + asset.id)).status(),
    ).toBe(404);

    if (process.env.MELOURA_CAPTURE_M36 === '1') {
      for (const [label, width] of [
        ['mobile', 390],
        ['tablet', 768],
        ['small-desktop', 1024],
        ['desktop', 1440],
        ['wide', 1920],
      ] as const) {
        await page.setViewportSize({ width, height: 1000 });
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(width);
        if (![390, 768, 1440].includes(width)) continue;
        await page.screenshot({
          path: 'docs/frontend/screens/m36-' + label + '.png',
          fullPage: true,
          animations: 'disabled',
        });
      }
    }

    const firstProduct = fixtures.data!.find(({ slug }) =>
      slug.endsWith('-first'),
    )!;
    await page.goto(admin + '/products/' + firstProduct.id + '/edit');
    const assignments = page.getByRole('region', {
      name: 'Product classifications and collections',
    });
    await assignments.getByLabel('Find categories').fill(tag);
    await assignments
      .getByRole('button', { name: 'Search', exact: true })
      .click();
    await assignments
      .getByRole('button', { name: 'Assign ' + tag + ' Classification' })
      .click();
    await expect(
      assignments.getByRole('button', {
        name: 'Remove from ' + tag + ' Classification',
      }),
    ).toBeVisible();
    await assignments.getByLabel('Relationship').selectOption('collections');
    await expect(
      assignments.getByRole('link', { name: tag + ' Selection' }),
    ).toBeVisible();

    // Establish public eligibility only for synthetic local records.
    expect(
      (
        await db
          .from('products')
          .update({ status: 'published' })
          .in('id', productIds)
      ).error,
    ).toBeNull();
    expect(
      (
        await db
          .from('categories')
          .update({ status: 'published' })
          .eq('id', category)
      ).error,
    ).toBeNull();
    expect(
      (
        await db
          .from('collections')
          .update({ status: 'published' })
          .in('id', groupIds)
      ).error,
    ).toBeNull();
    const collectionUrl = publicSite + '/collections/' + tag + '-selection';
    let storefront = await page.context().newPage();
    await storefront.goto(collectionUrl);
    await expect(
      storefront
        .getByRole('img', { name: 'Synthetic collection colour sample' })
        .first(),
    ).toBeVisible();
    await expect(storefront).toHaveTitle(/Synthetic SEO/);
    const listing = await page.request.get(
      worker + '/v1/catalogue/collections/' + tag + '-selection/products',
    );
    expect(listing.status()).toBe(200);
    expect(
      (await listing.json()).items.map((row: { name: string }) => row.name),
    ).toEqual([tag + ' Second', tag + ' First']);
    await storefront.close();
    storefront = await page.context().newPage();
    await storefront.goto(publicSite + '/shop?category=' + category);
    await expect(
      storefront.getByRole('heading', { name: tag + ' First' }),
    ).toBeVisible();
    await expect(
      storefront.getByRole('heading', { name: tag + ' Second' }),
    ).toHaveCount(0);
    await storefront.close();
    storefront = await page.context().newPage();
    await storefront.goto(publicSite + '/collections/' + tag + '-information');
    await expect(
      storefront.getByText('Catalogue details pending.'),
    ).toBeVisible();
    await expect(
      storefront.getByRole('button', { name: 'Add to bag' }),
    ).toHaveCount(0);

    await page.goto(admin + '/collections/' + collection);
    const replacement = page.getByRole('region', { name: 'Collection cover' });
    await replacement
      .getByLabel('Select a cover photograph')
      .setInputFiles(
        'assets/test-fixtures/meloura-staging-private-media-test.png',
      );
    await replacement.getByRole('button', { name: 'Upload cover' }).click();
    await expect(replacement.getByText('Private draft')).toBeVisible();
    expect(
      (await page.request.get(worker + '/v1/media/cover/' + asset.id)).status(),
    ).toBe(200);
    const pending = replacement
      .getByRole('article')
      .filter({ hasText: 'Private draft' });
    await pending
      .getByLabel('Cover alternative text')
      .fill('Synthetic replacement cover');
    await pending.getByRole('button', { name: 'Save cover alt text' }).click();
    await expect(
      pending.getByRole('img', { name: 'Synthetic replacement cover' }),
    ).toBeVisible();
    await pending.getByRole('button', { name: 'Approve cover' }).click();
    await expect(pending).toHaveCount(0);
    expect(
      (await page.request.get(worker + '/v1/media/cover/' + asset.id)).status(),
    ).toBe(404);
    await storefront.close();
    storefront = await page.context().newPage();
    await storefront.goto(collectionUrl);
    await expect(
      storefront
        .getByRole('img', { name: 'Synthetic replacement cover' })
        .first(),
    ).toBeVisible();

    await storefront.close();

    await page.goto(admin + '/collections/' + collection);
    await page.getByRole('button', { name: 'Archive collection' }).click();
    await page.getByRole('button', { name: 'Confirm archive' }).click();
    await expect(
      page.getByText('archived', { exact: true }).first(),
    ).toBeVisible();
    expect((await page.request.get(collectionUrl)).status()).toBe(404);
    expect(
      (await page.request.get(worker + '/v1/media/cover/' + asset.id)).status(),
    ).toBe(404);
    expect(
      (
        await db
          .from('collection_products')
          .select('product_id')
          .eq('collection_id', collection)
      ).data,
    ).toHaveLength(2);
    expect(
      (await db.from('products').select('id').in('id', productIds)).data,
    ).toHaveLength(2);
    expect(
      (
        await db.from('audit_logs').select('action').eq('entity_id', collection)
      ).data?.map(({ action }) => action),
    ).toEqual(
      expect.arrayContaining([
        'membership_set',
        'cover_stage',
        'cover_attach',
        'cover_publish',
        'collection_archive',
      ]),
    );
    await page.goto(admin + '/categories/' + category);
    await page.getByRole('button', { name: 'Archive category' }).click();
    await page.getByRole('button', { name: 'Confirm archive' }).click();
    await expect(
      page.getByText('archived', { exact: true }).first(),
    ).toBeVisible();
    expect(
      (
        await db
          .from('category_products')
          .select('product_id')
          .eq('category_id', category)
      ).data,
    ).toHaveLength(1);
    const publicCategories = await (
      await page.request.get(worker + '/v1/catalogue/categories')
    ).json();
    expect(
      publicCategories.items.map((row: { id: string }) => row.id),
    ).not.toContain(category);
    expect(informational).toBeTruthy();
  } finally {
    if (groupIds.length) {
      const assets = await db
        .from('collection_cover_assets')
        .select('object_path')
        .in('collection_id', groupIds);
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
      const connection = new URL(DB_URL);
      expect(['127.0.0.1', 'localhost', '[::1]']).toContain(
        connection.hostname,
      );
      execFileSync('psql', ['-X', '-w', '-v', 'ON_ERROR_STOP=1'], {
        input: groupIds
          .map(
            (id) =>
              "begin; delete from public.collection_cover_assets where collection_id='" +
              id +
              "'; delete from public.collections where id='" +
              id +
              "'; commit;",
          )
          .join('\n'),
        env: {
          ...process.env,
          PGHOST: connection.hostname,
          PGPORT: connection.port,
          PGUSER: decodeURIComponent(connection.username),
          PGPASSWORD: decodeURIComponent(connection.password),
          PGDATABASE: connection.pathname.slice(1),
        },
      });
    }
    if (categoryId)
      expect(
        (await db.from('categories').delete().eq('id', categoryId)).error,
      ).toBeNull();
    if (productIds.length)
      expect(
        (await db.from('products').delete().in('id', productIds)).error,
      ).toBeNull();
  }
});
