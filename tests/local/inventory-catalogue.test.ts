import { execFileSync } from 'node:child_process';
import { requestClient } from '../../apps/api/src/database';
import { expect, it } from 'vitest';
import app from '../../apps/api/src/index';
import {
  elevate,
  localAuth,
  syntheticStaff,
} from '../../apps/api/test-support/local-staff';
import { inventoryCataloguePage } from '../../packages/contracts/src/catalogue-api';

function inventoryFixtureSql(productId: string, sql: string) {
  const status = JSON.parse(
    execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'json'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }),
  );
  const url = new URL(status.DB_URL);
  expect(['localhost', '127.0.0.1', '[::1]']).toContain(url.hostname);
  execFileSync(
    'psql',
    ['-X', '-w', '-v', 'ON_ERROR_STOP=1', '-v', 'target=' + productId],
    {
      input: sql,
      env: {
        ...process.env,
        PGHOST: url.hostname,
        PGPORT: url.port,
        PGDATABASE: url.pathname.slice(1),
        PGUSER: decodeURIComponent(url.username),
        PGPASSWORD: decodeURIComponent(url.password),
      },
    },
  );
}

it('lets MFA-verified fulfilment staff review unconfigured catalogue stock', async () => {
  const { env } = localAuth();
  const url = 'http://127.0.0.1:8787/v1/admin/inventory/catalogue';
  const request = (query: string, token?: string) =>
    app.request(
      url + query,
      { headers: token ? { Authorization: 'Bearer ' + token } : {} },
      env,
    );
  expect((await request('')).status).toBe(401);
  const staff = await syntheticStaff('fulfilment');
  try {
    const { session, first } = await elevate(env, staff.email, staff.password);
    expect((await request('', first.access_token)).status).toBe(403);
    expect(
      (await request('?inventory=invalid', session.access_token)).status,
    ).toBe(400);
    const response = await request(
      '?inventory=unconfigured&search=Ivory&limit=1&sort=name',
      session.access_token,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const result = inventoryCataloguePage.parse(await response.json());
    expect(result.items).toMatchObject([
      { slug: 'ivory-pistachio', variantCount: 5 },
    ]);
    expect(result.items[0].looseStock).toBeNull();
    expect(
      (
        await app.request(
          'http://127.0.0.1:8787/v1/admin/inventory/pools/' +
            result.items[0].id,
          {
            method: 'POST',
            headers: { Authorization: 'Bearer ' + session.access_token },
          },
          env,
        )
      ).status,
    ).toBe(403);
  } finally {
    await staff.cleanup();
  }
});

it('records an explicit zero, atomically adjusts shared stock and rejects stale writes', async () => {
  const manager = await syntheticStaff('manager');
  const owner = await syntheticStaff('owner');
  const { env, db } = manager;
  let productId: string | undefined;
  try {
    const { session } = await elevate(env, manager.email, manager.password);
    const tag = 'm42-' + crypto.randomUUID();
    const product = await db
      .from('products')
      .insert({ name: tag, slug: tag })
      .select('id')
      .single();
    expect(product.error).toBeNull();
    productId = product.data!.id;
    const url = 'http://127.0.0.1:8787/v1/admin/inventory/pools/' + productId;
    const invoke = (command: object, accessToken = session.access_token) =>
      app.request(
        url,
        {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + accessToken,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(command),
        },
        env,
      );
    const opening = {
      operation: 'open',
      operationId: crypto.randomUUID(),
      quantity: 0,
      threshold: 2,
      reason: 'Synthetic opening count',
    };
    const openingStarted = performance.now();
    const original = await invoke(opening);
    const openingMs = Math.round(performance.now() - openingStarted);
    expect(original.status).toBe(200);
    expect(await original.json()).toMatchObject({ on_hand: 0, version: 1 });
    expect((await invoke(opening)).status).toBe(200);
    expect((await invoke({ ...opening, quantity: 1 })).status).toBe(409);
    const adjustment = {
      operation: 'add',
      quantity: 10,
      version: 1,
      reason: 'Synthetic addition',
    };
    const race = await Promise.all([
      invoke({ ...adjustment, operationId: crypto.randomUUID() }),
      invoke({ ...adjustment, operationId: crypto.randomUUID() }),
    ]);
    expect(race.map((response) => response.status).sort()).toEqual([200, 409]);
    expect(
      (
        await invoke({
          operation: 'reduce',
          operationId: crypto.randomUUID(),
          quantity: 11,
          version: 2,
          reason: 'Synthetic failed reduction',
        })
      ).status,
    ).toBe(422);
    const detail = await app.request(
      url,
      { headers: { Authorization: 'Bearer ' + session.access_token } },
      env,
    );
    expect(detail.status).toBe(200);
    expect(await detail.json()).toMatchObject({
      balance: { on_hand: 10, version: 2 },
      movements: [
        { pool_operation: 'add', delta_on_hand: 10 },
        { pool_operation: 'open', delta_on_hand: 0 },
      ],
    });
    const variant = await db
      .from('product_variants')
      .insert({
        product_id: productId,
        sku: tag,
        name: 'Synthetic seven-piece pack',
        piece_count: 7,
      })
      .select('id')
      .single();
    expect(variant.error).toBeNull();
    expect(
      (
        await db
          .from('inventory')
          .insert({ variant_id: variant.data!.id, on_hand: 2 })
      ).error?.code,
    ).toBe('23514');
    expect(
      (
        await db
          .from('product_variants')
          .update({ fulfilment_type: 'made_to_order' })
          .eq('id', variant.data!.id)
      ).error?.code,
    ).toBe('23514');
    const listed = await app.request(
      'http://127.0.0.1:8787/v1/admin/inventory/catalogue?inventory=configured&exactSlug=' +
        tag,
      { headers: { Authorization: 'Bearer ' + session.access_token } },
      env,
    );
    expect(listed.status).toBe(200);
    expect(
      inventoryCataloguePage.parse(await listed.json()).items,
    ).toMatchObject([{ slug: tag, looseStock: { on_hand: 10, version: 2 } }]);
    const started = performance.now();
    const added = await invoke({
      ...adjustment,
      version: 2,
      quantity: 1,
      operationId: crypto.randomUUID(),
    });
    expect(added.status).toBe(200);
    expect(await added.json()).toMatchObject({ on_hand: 11, version: 3 });
    if (process.env.MELOURA_M42_TIMING === '1')
      process.stdout.write(
        `M4.2 local in-process Hono opening/addition ${openingMs}/${Math.round(performance.now() - started)} ms\n`,
      );
    const ownerSession = (await elevate(env, owner.email, owner.password))
      .session;
    const perform = (
      path: string,
      data?: object,
      token = session.access_token,
    ) =>
      app.request(
        url + path,
        {
          method: data ? 'POST' : 'GET',
          headers: {
            Authorization: 'Bearer ' + token,
            'Content-Type': 'application/json',
          },
          ...(data ? { body: JSON.stringify(data) } : {}),
        },
        env,
      );
    const physicalCount = {
      operation: 'count',
      operationId: crypto.randomUUID(),
      quantity: 11,
      version: 3,
      notes: 'Synthetic confirmation count',
    };
    const unchanged = await perform('/operations', physicalCount);
    expect(unchanged.status).toBe(200);
    expect(await unchanged.json()).toMatchObject({
      countId: physicalCount.operationId,
      movementId: null,
    });
    const production = {
      operation: 'production',
      operationId: crypto.randomUUID(),
      quantity: 5,
      version: 3,
      notes: '=synthetic spreadsheet guard',
    };
    const produced = await perform('/operations', production);
    expect(produced.status).toBe(200);
    const result = await produced.json();
    expect(result.balance).toMatchObject({ on_hand: 16, version: 4 });
    expect(await (await perform('/operations', production)).json()).toEqual(
      result,
    );
    expect(
      await (await perform('/operations', physicalCount)).json(),
    ).toMatchObject({ countId: physicalCount.operationId });
    expect(
      (
        await perform('/operations', {
          ...physicalCount,
          operationId: crypto.randomUUID(),
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await perform('/operations', {
          ...physicalCount,
          version: 4,
          quantity: 14,
          operationId: crypto.randomUUID(),
        })
      ).status,
    ).toBe(200);
    const reversal = {
      operation: 'reverse',
      operationId: crypto.randomUUID(),
      movementId: result.movementId,
      version: 5,
      notes: 'Synthetic reversal of the original addition',
    };
    expect((await perform('/operations', reversal)).status).toBe(403);
    expect(
      (await perform('/operations', reversal, ownerSession.access_token))
        .status,
    ).toBe(200);
    expect(
      (
        await perform(
          '/operations',
          { ...reversal, version: 6, operationId: crypto.randomUUID() },
          ownerSession.access_token,
        )
      ).status,
    ).toBe(422);
    expect(await (await perform('/integrity')).json()).toMatchObject({
      balance: 9,
      ledger: 9,
      consistent: true,
      movementCount: 6,
    });
    const history = await perform(
      '/movements?sort=newest&limit=1&type=production',
    );
    expect(history.status).toBe(200);
    expect(await history.json()).toMatchObject({
      items: [
        { id: result.movementId, actor_id: null, previous: 11, resulting: 16 },
      ],
    });
    expect((await perform('/export')).status).toBe(403);
    const csv = await perform(
      '/export?type=production',
      undefined,
      ownerSession.access_token,
    );
    expect(csv.status).toBe(200);
    expect(await csv.text()).toContain(`"'=synthetic spreadsheet guard"`);
    expect(await (await perform('/summary')).json()).toMatchObject({
      additions: 16,
      reductions: 7,
      production: 5,
      countDiscrepancies: 1,
      reversals: 1,
    });
    inventoryFixtureSql(
      productId,
      "update public.inventory_pools set on_hand=10 where product_id=:'target';",
    );
    expect(await (await perform('/integrity')).json()).toMatchObject({
      balance: 10,
      ledger: 9,
      consistent: false,
      flagged: false,
    });
    expect(
      (
        await invoke({
          ...adjustment,
          operationId: crypto.randomUUID(),
          version: 6,
        })
      ).status,
    ).toBe(422);
    const flag = {
      operation: 'flag',
      operationId: crypto.randomUUID(),
      version: 6,
      notes: 'Synthetic ledger discrepancy',
    };
    expect((await perform('/operations', flag)).status).toBe(403);
    const flagged = await perform(
      '/operations',
      flag,
      ownerSession.access_token,
    );
    expect(flagged.status).toBe(200);
    expect(
      await (
        await perform('/operations', flag, ownerSession.access_token)
      ).json(),
    ).toEqual(await flagged.json());
    expect(await (await perform('/integrity')).json()).toMatchObject({
      consistent: false,
      flagged: true,
    });
    const protectedClient = requestClient(env, session.access_token);
    expect(
      (await protectedClient.from('inventory_pools').select('*')).error?.code,
    ).toBe('42501');
    expect(
      (
        await protectedClient.rpc('inventory_pool_command', {
          actor: manager.id,
          target: productId,
          operation: 'open',
          quantity: 5,
          threshold: -1,
          expected: -1,
          reason_text: 'Forbidden direct attempt',
          event: crypto.randomUUID(),
          correlation: 'synthetic',
        })
      ).error,
    ).toBeTruthy();
  } finally {
    if (productId) {
      inventoryFixtureSql(
        productId,
        "begin;\ndelete from public.inventory_counts where pool_product_id=:'target';\ndelete from public.inventory_movements where pool_product_id=:'target';\ndelete from public.inventory_pools where product_id=:'target';\ndelete from public.audit_logs where entity_id=:'target' and entity_type='inventory_pool';\ndelete from public.product_variants where product_id=:'target';\ndelete from public.products where id=:'target';\ncommit;",
      );
    }
    await owner.cleanup();
    await manager.cleanup();
  }
}, 30000);
