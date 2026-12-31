import { expect } from '@playwright/test';
import { test } from './admin-auth-fixture';
import { localAuth } from '../../apps/api/test-support/local-staff';

test.skip(
  process.env.MELOURA_E2E_LIVE_ADMIN !== '1',
  'Explicit live admin catalogue suite',
);
const admin = 'http://localhost:5173';
const shop = 'http://localhost:3000';

test('edits the real catalogue through the admin and withdraws the product from storefront', async ({
  page,
  signIn,
}) => {
  test.setTimeout(75_000);
  page.setDefaultTimeout(10_000);
  const { db } = localAuth();
  const slug = 'm33-' + crypto.randomUUID().slice(0, 8);
  let id: string | undefined;
  try {
    await page.goto(admin + '/products');
    await expect(
      page.getByRole('heading', { name: 'Staff sign in' }),
    ).toBeVisible();
    await signIn('manager');
    await page.goto(admin + '/products');
    await expect(
      page.locator('[aria-label="Catalogue summary"]'),
    ).toBeVisible();
    await page
      .getByRole('link', { name: 'Create product', exact: true })
      .click();
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(page.locator('#catalogue-error-name')).toBeVisible();
    await page
      .getByLabel('Product name')
      .fill(slug + ' Botanical chocolate with a long test name');
    await page.getByLabel('Slug').fill(slug);
    await page
      .getByRole('textbox', { name: 'Description', exact: true })
      .fill('Confirmed synthetic description.');
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(
      page.getByRole('heading', { name: /Botanical chocolate/ }),
    ).toBeVisible();
    const saved = await db
      .from('products')
      .select('id,status,description')
      .eq('slug', slug)
      .single();
    expect(saved.error).toBeNull();
    id = saved.data?.id;
    expect(saved.data).toMatchObject({
      status: 'draft',
      description: 'Confirmed synthetic description.',
    });
    if (!id) throw Error('Fixture missing');
    await page.reload();
    await expect(
      page.getByRole('heading', { name: /Botanical chocolate/ }),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Protected preview' }).click();
    await expect(
      page.getByText('Staff preview. Purchase actions are disabled.'),
    ).toBeVisible();
    expect((await page.request.get(shop + '/products/' + slug)).status()).toBe(
      404,
    );
    await page.goto(admin + '/products/' + id + '/edit');
    await page.getByLabel('Product name').fill(slug + ' Renamed chocolate');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Product changes saved.')).toBeVisible();
    expect(
      (await db.from('products').select('name').eq('id', id).single()).data
        ?.name,
    ).toBe(slug + ' Renamed chocolate');
    await page.goto(admin + '/products');
    await page.getByLabel('Search products').fill(slug);
    await page
      .getByRole('combobox', { name: 'Status', exact: true })
      .selectOption('draft');
    await expect(
      page.getByRole('link', { name: slug + ' Renamed chocolate' }),
    ).toBeVisible();

    await page.goto(admin + '/products/' + id + '/edit');
    const desc = page.getByRole('textbox', {
      name: 'Description',
      exact: true,
    });
    await desc.fill('Unsaved concurrent edit.');
    const prior = await db
      .from('products')
      .select('version')
      .eq('id', id)
      .single();
    expect(prior.error).toBeNull();
    expect(
      (
        await db
          .from('products')
          .update({
            version: prior.data!.version + 1,
            description: 'Newer database description.',
          })
          .eq('id', id)
      ).error,
    ).toBeNull();
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(
      page.getByText(/Product changed or the slug is already used/),
    ).toBeVisible();
    await expect(desc).toHaveValue('Unsaved concurrent edit.');
    const accept = (dialog: import('@playwright/test').Dialog) =>
      dialog.accept();
    page.on('dialog', accept);
    await page.getByRole('button', { name: 'Reload current product' }).click();
    await expect(desc).toHaveValue('Newer database description.');
    page.off('dialog', accept);

    // Publish only the synthetic local row, since publication UI belongs to M3.7.
    expect(
      (await db.from('products').update({ status: 'published' }).eq('id', id))
        .error,
    ).toBeNull();
    await page.goto(admin + '/products/' + id + '/edit');
    await expect(page.getByLabel('Slug')).not.toBeEditable();
    await page
      .getByRole('textbox', { name: 'Description', exact: true })
      .fill('Published synthetic edit from the real editor.');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Product changes saved.')).toBeVisible();
    const publicHtml = await (
      await page.request.get(shop + '/products/' + slug)
    ).text();
    expect(publicHtml).toContain(
      'Published synthetic edit from the real editor.',
    );
    if (process.env.MELOURA_CAPTURE_M33 === '1') {
      for (const [label, width, height] of [
        ['mobile', 390, 844],
        ['tablet', 768, 1024],
        ['desktop', 1440, 1000],
      ] as const) {
        await page.setViewportSize({ width, height });
        await page.screenshot({
          path: 'docs/frontend/screens/m33-' + label + '.png',
          fullPage: true,
          animations: 'disabled',
        });
      }
    }
    for (const width of [390, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    }
    await page.goto(admin + '/products/' + id);
    await page.getByRole('button', { name: 'Archive product' }).click();
    await expect(
      page.getByRole('dialog', { name: 'Archive product?' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Confirm archive' }).click();
    await expect(page.getByText('Product archived.')).toBeVisible();
    expect((await page.request.get(shop + '/products/' + slug)).status()).toBe(
      404,
    );
    await page.goto(admin + '/products?status=archived&q=' + slug);
    await expect(
      page.getByRole('link', { name: slug + ' Renamed chocolate' }),
    ).toBeVisible();
    const audit = await db
      .from('audit_logs')
      .select('action')
      .eq('entity_id', id);
    expect(audit.data?.map((x) => x.action)).toEqual(
      expect.arrayContaining([
        'product_create',
        'product_update',
        'product_archive',
      ]),
    );
    await page.goto(admin + '/products/' + id);
    await page.getByRole('link', { name: 'Duplicate as draft' }).click();
    await expect(page.getByLabel('Slug')).toHaveValue(slug + '-copy');
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(
      page.getByRole('heading', { name: slug + ' Renamed chocolate copy' }),
    ).toBeVisible();
    const duplicate = await db
      .from('products')
      .select('id,status')
      .eq('slug', slug + '-copy')
      .single();
    expect(duplicate.error).toBeNull();
    expect(duplicate.data).toMatchObject({ status: 'draft' });
    expect(duplicate.data?.id).not.toBe(id);

    await signIn('fulfilment');
    await page.goto(admin + '/products/' + id);
    await expect(
      page.getByRole('heading', { name: slug + ' Renamed chocolate' }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Duplicate as draft' }),
    ).toHaveCount(0);
  } finally {
    const removed = await db
      .from('products')
      .delete()
      .in('slug', [slug, slug + '-copy']);
    expect(removed.error).toBeNull();
  }
});

test('paginates expanded records and reads the twenty confirmed variant prices', async ({
  page,
  signIn,
}) => {
  test.setTimeout(65_000);
  const { db } = localAuth();
  const prefix = 'm33-page-' + crypto.randomUUID().slice(0, 8);
  const fixtures = Array.from({ length: 21 }, (_, i) => {
    const slug = prefix + '-' + String(i + 1).padStart(2, '0');
    return { name: slug, slug };
  });
  const prices = [
    ['ivory-pistachio', [2500, 4900, 9500, 15900, 21500]],
    ['hazel-amour', [2500, 4500, 8500, 14500, 18900]],
    ['midnight-biscoff', [2900, 5900, 10500, 18900, 24900]],
    ['the-rum-affair', [2500, 4500, 8900, 15500, 20500]],
  ] as const;
  try {
    expect((await db.from('products').insert(fixtures)).error).toBeNull();
    await signIn('owner');
    await page.goto(admin + '/products?q=' + prefix + '&sort=name');
    await expect(page.locator('tbody tr')).toHaveCount(20);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.locator('tbody tr')).toHaveCount(1);
    await expect(
      page.getByRole('link', { name: prefix + '-21' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Previous', exact: true }).click();
    await expect(page.locator('tbody tr')).toHaveCount(20);
    for (const [slug, packPrices] of prices) {
      const row = await db
        .from('products')
        .select('id')
        .eq('slug', slug)
        .single();
      expect(row.error).toBeNull();
      await page.goto(admin + '/products/' + row.data!.id);
      await expect(page.locator('tbody tr')).toHaveCount(5);
      for (const [index, value] of packPrices.entries()) {
        const amount = new Intl.NumberFormat('en-IN', {
          style: 'currency',
          currency: 'INR',
          maximumFractionDigits: 2,
        }).format(value / 100);
        await expect(page.locator('tbody tr').nth(index)).toContainText(amount);
        await expect(page.locator('tbody tr').nth(index)).toContainText(
          'inactive',
        );
      }
    }
  } finally {
    expect(
      (
        await db
          .from('products')
          .delete()
          .in(
            'slug',
            fixtures.map((row) => row.slug),
          )
      ).error,
    ).toBeNull();
  }
});
