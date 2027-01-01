import { execFileSync } from 'node:child_process';
import { deflateSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { chromium } from '@playwright/test';
import { mediaGallery, mediaSaved } from '../../packages/contracts/src/media';
import app from '../../apps/api/src/index';
import { requestClient } from '../../apps/api/src/database';
import {
  catalogueAdmin,
  catalogueReads,
} from '../../apps/api/src/repositories/catalogue';
import {
  elevate,
  syntheticStaff,
} from '../../apps/api/test-support/local-staff';

function chunk(type: string, data: Buffer) {
  const payload = Buffer.concat([Buffer.from(type), data]);
  const result = Buffer.alloc(payload.length + 8);
  result.writeUInt32BE(data.length);
  payload.copy(result, 4);
  let crc = 0xffffffff;
  for (const byte of payload) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++)
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  result.writeUInt32BE(~crc >>> 0, result.length - 4);
  return result;
}

function syntheticPng(width = 1) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(1, 4);
  header[8] = 8;
  header[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('tEXt', Buffer.from('Comment\0Synthetic fixture')),
    chunk('IDAT', deflateSync(Buffer.from([0, 89, 44, 21]))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function clearProducts(ids: string[]) {
  const { DB_URL } = JSON.parse(
    execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'json'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }),
  );
  const db = new URL(DB_URL);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(db.hostname))
    throw Error('Local database required');
  execFileSync('psql', ['-X', '-w', '-v', 'ON_ERROR_STOP=1'], {
    input: ids
      .map(
        (id) => `begin;
delete from product_images where product_id = '${id}';
delete from media_assets where product_id = '${id}';
delete from products where id = '${id}';
commit;`,
      )
      .join('\n'),
    env: {
      ...process.env,
      PGHOST: db.hostname,
      PGPORT: db.port,
      PGUSER: decodeURIComponent(db.username),
      PGPASSWORD: decodeURIComponent(db.password),
      PGDATABASE: db.pathname.slice(1),
    },
  });
}

it('stores validated images privately and manages published product galleries', async () => {
  const owner = await syntheticStaff('owner');
  const products: string[] = [];
  const objects: string[] = [];
  const cleanupUsers = [owner.cleanup];
  const bucket = owner.db.storage.from('meloura-media');
  try {
    const admin = catalogueAdmin(owner.db);
    const tag = 'm26-' + crypto.randomUUID();
    const product = await admin.create({
      name: 'Synthetic media fixture',
      slug: tag,
    });
    products.push(product.id);
    const other = await admin.create({
      name: 'Synthetic cross-product fixture',
      slug: tag + '-other',
    });
    products.push(other.id);
    const { session, first } = await elevate(
      owner.env,
      owner.email,
      owner.password,
    );
    const fixture = syntheticPng();
    const request = (path: string, init?: RequestInit) =>
      process.env.MELOURA_TEST_MEDIA_WORKER === '1'
        ? fetch('http://127.0.0.1:8787/v1/media' + path, init)
        : app.request('http://127.0.0.1:8787/v1/media' + path, init, owner.env);
    const base = '/manage/products/' + product.id;
    const auth = { Authorization: 'Bearer ' + session.access_token };
    const upload = (
      bytes: Buffer = fixture,
      token = session.access_token,
      query = '',
      mime = 'image/png',
    ) =>
      request(base + '/upload' + query, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': mime },
        body: Uint8Array.from(bytes),
      });
    const attach = async (query = '') => {
      const response = await upload(fixture, session.access_token, query);
      expect(response.status).toBe(201);
      const { id } = mediaSaved.parse(await response.json());
      objects.push(`products/${product.id}/${id}/normalized.png`);
      return id;
    };
    const gallery = async () =>
      mediaGallery.parse(await (await request(base, { headers: auth })).json());
    const action = (body: object, url = base) =>
      request(
        url.replace(/\?.*$/, '') +
          '/actions' +
          (url.includes('?') ? url.slice(url.indexOf('?')) : ''),
        {
          method: 'POST',
          headers: { ...auth, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
      );
    const image = (id: string) => request('/public/' + id);
    expect(await gallery()).toEqual([]);
    expect((await upload(fixture, '')).status).toBe(401);
    expect((await upload(fixture, first.access_token)).status).toBe(403);
    for (const role of [null, 'fulfilment'] as const) {
      const user = await syntheticStaff(role);
      cleanupUsers.push(user.cleanup);
      const elevated = await elevate(user.env, user.email, user.password);
      expect(
        (await upload(fixture, elevated.session.access_token)).status,
      ).toBe(403);
    }
    expect(
      (await upload(fixture, session.access_token, '', 'image/svg+xml')).status,
    ).toBe(415);
    expect([413, 422]).toContain(
      (await upload(Buffer.alloc(2 * 1024 * 1024 + 1))).status,
    );
    expect((await upload(syntheticPng(1601))).status).toBe(422);
    const firstAsset = await attach();
    const secondAsset = await attach();
    const [firstImage, secondImage] = await gallery();
    expect(firstImage).toMatchObject({
      media_asset_id: firstAsset,
      width: 1,
      height: 1,
      published: false,
      is_primary: true,
    });
    expect(secondImage.media_asset_id).toBe(secondAsset);
    expect((await image(firstAsset)).status).toBe(404);
    const preview = '/manage/preview/' + firstAsset;
    expect((await request(preview)).status).toBe(401);
    expect(
      (
        await request(preview, {
          headers: { Authorization: 'Bearer ' + first.access_token },
        })
      ).status,
    ).toBe(403);
    const privatePreview = await request(preview, { headers: auth });
    expect(privatePreview.status).toBe(200);
    expect(privatePreview.headers.get('cache-control')).toBe('no-store');
    expect(privatePreview.headers.get('x-content-type-options')).toBe(
      'nosniff',
    );
    const encrypted = await bucket.download(objects[0]);
    expect(encrypted.error).toBeNull();
    const stored = Buffer.from(await encrypted.data!.arrayBuffer());
    expect(stored.includes(Buffer.from('Synthetic fixture'))).toBe(false);
    const anonymous = requestClient(owner.env).storage.from('meloura-media');
    expect((await anonymous.download(objects[0])).error).toBeTruthy();
    const restored = objects[0].replace(firstAsset, crypto.randomUUID());
    expect(restored).not.toBe(objects[0]);
    const began = performance.now();
    expect(
      (
        await bucket.upload(restored, stored, {
          contentType: encrypted.data!.type,
          upsert: false,
        })
      ).error,
    ).toBeNull();
    try {
      const copy = await bucket.download(restored);
      expect(copy.data?.type).toBe(encrypted.data!.type);
      expect(Buffer.from(await copy.data!.arrayBuffer()).equals(stored)).toBe(
        true,
      );
      expect((await anonymous.download(restored)).error).toBeTruthy();
      process.stdout.write(
        'Private restore ' +
          stored.length +
          ' bytes ' +
          Math.round(performance.now() - began) +
          ' ms\n',
      );
    } finally {
      expect((await bucket.remove([restored])).error).toBeNull();
    }
    expect(
      (
        await anonymous.upload(objects[0], fixture, {
          upsert: true,
          contentType: 'image/png',
        })
      ).error,
    ).toBeTruthy();
    await anonymous.remove([objects[0]]);
    expect((await bucket.download(objects[0])).error).toBeNull();
    expect(
      (await action({ operation: 'publish', imageId: firstImage.id })).status,
    ).toBe(409);
    expect(
      (
        await action({
          operation: 'alt',
          imageId: firstImage.id,
          alt: 'Synthetic brown pixel',
        })
      ).status,
    ).toBe(200);
    expect(
      (await action({ operation: 'publish', imageId: firstImage.id })).status,
    ).toBe(200);
    expect((await image(firstAsset)).status).toBe(404);
    const updated = await owner.db
      .from('products')
      .update({ name: 'Renamed synthetic fixture', status: 'published' })
      .eq('id', product.id);
    expect(updated.error).toBeNull();
    const response = await image(firstAsset);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(Buffer.from(await response.arrayBuffer())).toEqual(stored);
    const publicDb = requestClient(owner.env);
    const projected = await catalogueReads(publicDb).bySlug(tag);
    const catalogue = await app.request(
      'http://127.0.0.1:8787/v1/catalogue/products/' + tag,
      {},
      owner.env,
    );
    expect(catalogue.status).toBe(200);
    expect(await catalogue.json()).toMatchObject({
      images: [
        {
          id: firstImage.id,
          assetId: firstAsset,
          alt: 'Synthetic brown pixel',
          width: 1,
          height: 1,
        },
      ],
    });

    expect(projected?.images).toEqual([
      {
        id: firstImage.id,
        assetId: firstAsset,
        alt: 'Synthetic brown pixel',
        width: 1,
        height: 1,
        primary: true,
        position: 0,
      },
    ]);
    for (const db of [
      publicDb,
      requestClient(owner.env, session.access_token),
    ]) {
      const paths = await db
        .from('product_images')
        .select('bucket,object_path')
        .eq('id', firstImage.id);
      expect(paths.error?.code).toBe('42501');
      expect(
        (await db.storage.from('meloura-media').download(objects[0])).error,
      ).toBeTruthy();
    }
    const concurrent = await Promise.all(
      [firstImage.id, secondImage.id].map((imageId) =>
        action({ operation: 'primary', imageId }),
      ),
    );
    expect(concurrent.map((r) => r.status)).toEqual([200, 200]);
    expect((await gallery()).filter((row) => row.is_primary)).toHaveLength(1);

    if (process.env.MELOURA_TEST_MEDIA_SCREENSHOT === '1') {
      await action({ operation: 'primary', imageId: firstImage.id });
      const browser = await chromium.launch();
      try {
        const page = await browser.newPage({
          viewport: { width: 1440, height: 1080 },
        });
        await page.goto('http://localhost:5173/login');
        await page.evaluate((value) => {
          localStorage.setItem('meloura-admin-auth', JSON.stringify(value));
        }, session);
        await page.goto('http://localhost:5173/media');
        const select = page.getByRole('combobox', { name: 'Database product' });
        await select.selectOption(product.id);
        await page
          .getByRole('img', { name: 'Synthetic brown pixel' })
          .waitFor();
        await page.reload();
        await select.selectOption(product.id);
        await page
          .getByRole('img', { name: 'Synthetic brown pixel' })
          .waitFor();
        const gallery = page
          .locator('section')
          .filter({
            has: page.getByRole('heading', { name: 'Media library' }),
          })
          .last();
        await gallery.screenshot({
          path: 'docs/backend/media-screens/local-gallery.png',
        });
      } finally {
        await browser.close();
      }
    }
    expect(
      (
        await action(
          { operation: 'primary', imageId: secondImage.id },
          '/manage/products/' + other.id,
        )
      ).status,
    ).toBe(409);
    expect(
      (
        await action({
          operation: 'order',
          ids: [secondImage.id, firstImage.id],
        })
      ).status,
    ).toBe(200);
    expect(
      (await action({ operation: 'primary', imageId: secondImage.id })).status,
    ).toBe(200);
    expect(
      (await gallery()).map(({ id, is_primary }) => [id, is_primary]),
    ).toEqual([
      [secondImage.id, true],
      [firstImage.id, false],
    ]);
    const beforeEdit = await gallery();
    const revision =
      '?revision=' +
      encodeURIComponent(
        JSON.stringify(beforeEdit.map((row) => [row.id, row.updated_at])),
      );
    expect(
      (
        await action(
          {
            operation: 'alt',
            imageId: secondImage.id,
            alt: 'A second synthetic colour swatch',
          },
          base + revision,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await action(
          { operation: 'alt', imageId: secondImage.id, alt: 'Stale edit' },
          base + revision,
        )
      ).status,
    ).toBe(409);
    expect((await gallery())[0].alt_text).toBe(
      'A second synthetic colour swatch',
    );
    expect(
      (await action({ operation: 'unpublish', imageId: firstImage.id })).status,
    ).toBe(200);
    expect((await image(firstAsset)).status).toBe(404);
    expect(
      (await action({ operation: 'publish', imageId: firstImage.id })).status,
    ).toBe(200);
    const replace = '?replace=' + firstImage.id;
    expect(
      (
        await upload(
          Buffer.from('invalid bytes'),
          session.access_token,
          replace,
        )
      ).status,
    ).toBe(422);
    expect((await image(firstAsset)).status).toBe(200);
    const replacement = await attach(replace);
    expect((await image(firstAsset)).status).toBe(404);
    expect((await gallery())[1]).toMatchObject({
      id: firstImage.id,
      media_asset_id: replacement,
    });
    expect(
      (await action({ operation: 'archive', imageId: secondImage.id })).status,
    ).toBe(200);
    expect(await gallery()).toMatchObject([
      { id: firstImage.id, is_primary: true },
    ]);
    expect((await bucket.download(objects[1])).error).toBeNull();
    const report = await (
      await request(base + '/report', { headers: auth })
    ).json();
    expect(report).toMatchObject({
      assets: 3,
      recordedBytes: stored.length * 3,
      missingPrefixes: [],
      untrackedPrefixes: [],
      truncated: false,
    });
    if (process.env.MELOURA_TEST_MEDIA_BROWSER === '1') {
      const browser = await chromium.launch();
      try {
        const page = await browser.newPage({
          viewport: { width: 390, height: 844 },
          reducedMotion: 'reduce',
        });
        await page.goto('http://localhost:5173/login');
        await page.evaluate((value) => {
          localStorage.setItem('meloura-admin-auth', JSON.stringify(value));
        }, session);
        await page.goto('http://localhost:5173/products/' + other.id + '/edit');
        const source = page.getByLabel('Select or drop gallery images', {
          exact: true,
        });
        await source.focus();
        expect(
          await source.evaluate((input) => document.activeElement === input),
        ).toBe(true);
        const mediaTypes = ['image/jpeg', 'image/png', 'image/webp'];
        const data = await page.evaluate((types) => {
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = 2;
          const ctx = canvas.getContext('2d');
          if (!ctx) throw Error('Canvas unavailable');
          ctx.fillStyle = '#56382b';
          ctx.fillRect(0, 0, 2, 2);
          return types.map((mime) => canvas.toDataURL(mime));
        }, mediaTypes);
        await source.setInputFiles(
          data.map((url, i) => {
            const mimeType = mediaTypes[i];
            if (!url.startsWith('data:' + mimeType + ';base64,'))
              throw Error('Browser encoder unavailable');
            return {
              mimeType,
              name: 'synthetic.' + mimeType.split('/')[1],
              buffer: Buffer.from(url.split(',')[1], 'base64'),
            };
          }),
        );
        await page
          .getByRole('button', { name: 'Upload selected images' })
          .press('Enter');
        await page.getByText('3 image(s) stored.', { exact: true }).waitFor();
        const storedGallery = await request('/manage/products/' + other.id, {
          headers: auth,
        });
        const storedRows = mediaGallery.parse(await storedGallery.json());
        expect(storedRows).toHaveLength(3);
        for (const row of storedRows) {
          expect(row).toMatchObject({ width: 2, height: 2, published: false });
          objects.push(
            `products/${other.id}/${row.media_asset_id}/normalized.png`,
          );
        }
        const gallerySection = page.getByRole('region', {
          name: 'Product photographs',
        });
        const cards = gallerySection.getByRole('article');
        const third = cards.nth(2);
        await third
          .getByLabel('Image alternative text')
          .fill('Third synthetic colour swatch');
        await third.getByRole('button', { name: 'Save alt text' }).click();
        await gallerySection
          .getByText('Gallery saved.', { exact: true })
          .waitFor();
        await third.getByRole('button', { name: 'Set primary image' }).click();
        await third.getByText('Primary · Draft', { exact: true }).waitFor();
        await third
          .getByRole('button', { name: 'Move image earlier' })
          .press('Enter');
        await cards
          .nth(1)
          .getByRole('img', { name: 'Third synthetic colour swatch' })
          .waitFor();
        await page.reload();
        await cards
          .nth(1)
          .getByRole('img', { name: 'Third synthetic colour swatch' })
          .waitFor();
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
          if (
            process.env.MELOURA_CAPTURE_M35 === '1' &&
            ['mobile', 'tablet', 'desktop'].includes(label)
          )
            await page.screenshot({
              path: 'docs/frontend/screens/m35-' + label + '.png',
              fullPage: true,
              animations: 'disabled',
            });
        }
        const archive = page
          .getByRole('button', { name: 'Archive stored image' })
          .first();
        await archive.press('Enter');
        const dialog = page.getByRole('dialog', {
          name: 'Archive this stored image?',
        });
        await dialog.waitFor();
        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'hidden' });
        if (process.env.MELOURA_TEST_MEDIA_STOREFRONT === '1') {
          const customer = await browser.newPage();
          customer.setDefaultTimeout(12000);
          const origin =
            process.env.MELOURA_TEST_MEDIA_PREVIEW === '1'
              ? 'http://localhost:8772'
              : 'http://localhost:3000';
          const detail = origin + '/products/' + tag + '-other';
          const firstCard = cards.first();
          const secondCard = cards.nth(1);
          const eligibility = await owner.db
            .from('products')
            .update({
              status: 'published',
              name: 'Synthetic photo fixture ' + tag,
            })
            .eq('id', other.id);
          expect(eligibility.error).toBeNull();
          await customer.goto(detail);
          await customer
            .getByText('Photograph pending', { exact: true })
            .first()
            .waitFor();
          await firstCard
            .getByLabel('Image alternative text')
            .fill('First synthetic colour swatch');
          await firstCard
            .getByRole('button', { name: 'Save alt text' })
            .click();
          const publishImage = async (card: typeof firstCard) => {
            await card.getByRole('button', { name: 'Publish image' }).click();
            await card
              .getByText(/Published/, { exact: false })
              .first()
              .waitFor();
          };
          await publishImage(firstCard);
          await publishImage(secondCard);
          await customer.reload();
          const currentImage = customer
            .getByRole('img', { name: 'Third synthetic colour swatch' })
            .first();
          await currentImage.waitFor();
          expect(
            await currentImage.evaluate(
              (img) => (img as HTMLImageElement).naturalWidth,
            ),
          ).toBeGreaterThan(0);
          await customer
            .getByRole('button', { name: 'View image 1', exact: true })
            .click();
          await customer
            .getByRole('img', { name: 'First synthetic colour swatch' })
            .first()
            .waitFor();
          await customer.goto(origin + '/shop?q=' + tag);
          await customer
            .getByRole('img', { name: 'Third synthetic colour swatch' })
            .first()
            .waitFor();
          await firstCard
            .getByRole('button', { name: 'Move image later' })
            .press('Enter');
          await cards
            .nth(1)
            .getByRole('img', { name: 'First synthetic colour swatch' })
            .waitFor();
          await customer.goto(detail);
          await customer
            .getByRole('button', { name: 'View image 1', exact: true })
            .click();
          await customer
            .getByRole('img', { name: 'Third synthetic colour swatch' })
            .first()
            .waitFor();

          // Archive the primary, then revoke the remaining published image.
          await cards
            .first()
            .getByRole('button', { name: 'Archive stored image' })
            .click();
          await dialog
            .getByRole('button', { name: 'Confirm image archive' })
            .click();
          await cards.nth(2).waitFor({ state: 'detached' });
          await cards
            .first()
            .getByRole('img', { name: 'First synthetic colour swatch' })
            .waitFor();
          await cards
            .first()
            .getByText('Primary · Published', { exact: true })
            .waitFor();
          await customer.reload();
          await customer
            .getByRole('img', { name: 'First synthetic colour swatch' })
            .first()
            .waitFor();
          await cards
            .first()
            .getByRole('button', { name: 'Make image private' })
            .click();
          await cards
            .first()
            .getByText('Primary · Draft', { exact: true })
            .waitFor();
          await customer.reload();
          await customer
            .getByText('Photograph pending', { exact: true })
            .first()
            .waitFor();
          await customer.close();
        }
      } finally {
        // Capture any partially uploaded synthetic files before fixture teardown.
        const rows = await owner.db
          .from('media_assets')
          .select('object_path')
          .eq('product_id', other.id);
        for (const row of rows.data ?? [])
          if (!objects.includes(row.object_path)) objects.push(row.object_path);
        await browser.close();
      }
    }
    const audit = await owner.db
      .from('audit_logs')
      .select('action,request_id')
      .eq('actor_id', owner.id)
      .eq('entity_type', 'product_media');
    expect(audit.error).toBeNull();
    expect(audit.data?.map((row) => row.action)).toEqual(
      expect.arrayContaining([
        'media_stage',
        'media_attach',
        'media_alt',
        'media_order',
        'media_primary',
        'media_publish',
        'media_unpublish',
        'media_archive',
      ]),
    );
    expect(audit.data?.every((row) => Boolean(row.request_id))).toBe(true);
    const revoked = await owner.db
      .from('staff_members')
      .update({ active: false })
      .eq('user_id', owner.id);
    expect(revoked.error).toBeNull();
    expect((await upload()).status).toBe(403);
  } finally {
    if (objects.length) expect((await bucket.remove(objects)).error).toBeNull();
    if (products.length) clearProducts(products);
    for (const cleanup of cleanupUsers) await cleanup();
  }
}, 60000);
