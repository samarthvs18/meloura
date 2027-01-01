import { execFileSync } from 'node:child_process';
import { expect, it } from 'vitest';
import app from '../../apps/api/src/index';
import { guestCart } from '../../packages/contracts/src/cart';
import { localOrder } from '../../packages/contracts/src/order';
import { processorRun } from '../../packages/contracts/src/reservation-processor';
import { runReservationProcessor } from '../../apps/api/src/reservation-processor';
import { checkoutSnapshot } from '../../packages/contracts/src/checkout-session';
import { requestClient } from '../../apps/api/src/database';
import {
  elevate,
  syntheticStaff,
} from '../../apps/api/test-support/local-staff';

it('allocates shared stock atomically across real database sessions and preserves lifecycle evidence', async () => {
  const staff = await syntheticStaff('owner');
  const { db, env } = staff;
  const products: string[] = [];
  const guestCartIds: string[] = [];
  const processorIds: string[] = [];
  const connection = new URL(
    JSON.parse(
      execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'json'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }),
    ).DB_URL,
  );
  expect(['localhost', '127.0.0.1', '[::1]']).toContain(connection.hostname);
  function sql(statement: string, target: string) {
    execFileSync(
      'psql',
      ['-X', '-q', '-w', '-v', 'ON_ERROR_STOP=1', '-v', 'target=' + target],
      {
        input: statement,
        env: {
          ...process.env,
          PGHOST: connection.hostname,
          PGPORT: connection.port,
          PGDATABASE: connection.pathname.slice(1),
          PGUSER: decodeURIComponent(connection.username),
          PGPASSWORD: decodeURIComponent(connection.password),
        },
      },
    );
  }
  async function makeProduct(
    onHand: number,
    sizes: number[],
    prices?: Readonly<Record<number, number>>,
  ) {
    const name = 'm44-' + crypto.randomUUID();
    const product = await db
      .from('products')
      .insert({
        name,
        slug: name,
        status: 'published',
        description: 'Synthetic fixture',
        ingredients: ['Synthetic'],
        allergens: ['Synthetic'],
        shelf_life_days: 1,
        storage_instructions: 'Synthetic',
        packaging: 'Synthetic',
        alcohol_content: 'Synthetic',
        local_enabled: true,
      })
      .select('id')
      .single();
    expect(product.error).toBeNull();
    const productId = product.data!.id;
    products.push(productId);
    const versions = await db
      .from('product_variants')
      .insert(
        sizes.map((size) => ({
          product_id: productId,
          name: 'Synthetic ' + size,
          sku: name + '-' + size,
          piece_count: size,
          price_paise: prices?.[size] ?? 101 * size,
          active: true,
          fulfilment_type: 'ready_stock',
          net_weight_g: 1,
          packaged_weight_g: 1,
          width_mm: 1,
          height_mm: 1,
          length_mm: 1,
        })),
      )
      .select('id,piece_count,price_paise');
    expect(versions.error).toBeNull();
    const asset = crypto.randomUUID();
    const object_path =
      'products/' + productId + '/' + asset + '/normalized.png';
    expect(
      (
        await db.from('media_assets').insert({
          id: asset,
          product_id: productId,
          object_path,
          bytes: 1,
          width: 1,
          height: 1,
          state: 'attached',
        })
      ).error,
    ).toBeNull();
    expect(
      (
        await db.from('product_images').insert({
          product_id: productId,
          object_path,
          bucket: 'meloura-media',
          published: true,
          alt_text: 'Synthetic metadata',
          media_asset_id: asset,
        })
      ).error,
    ).toBeNull();
    expect(
      (
        await db.rpc('inventory_pool_command', {
          actor: staff.id,
          target: productId,
          operation: 'open',
          quantity: onHand,
          threshold: -1,
          expected: -1,
          reason_text: 'Synthetic opening count',
          event: crypto.randomUUID(),
          correlation: 'm44-fixture',
        })
      ).error,
    ).toBeNull();
    return { productId, variants: versions.data! };
  }
  const line = (
    variant: { id: string; price_paise: number | null },
    quantity = 1,
  ) => ({
    variant_id: variant.id,
    quantity,
    expected_paise: variant.price_paise!,
  });
  const context = () => ({
    trusted_checkout: crypto.randomUUID(),
    operation_key: crypto.randomUUID(),
    correlation: crypto.randomUUID(),
  });
  const hold = (lines: ReturnType<typeof line>[], args = context()) =>
    db.rpc('shared_stock_reservation_create', { ...args, lines });
  const move = (
    scope: string,
    target: string,
    action: string,
    event_key = crypto.randomUUID(),
  ) =>
    db.rpc('shared_stock_reservation_transition', {
      trusted_checkout: scope,
      target,
      event_key,
      action,
      evidence: 'Trusted synthetic test',
      correlation: crypto.randomUUID(),
    });
  const balance = async (product: string) => {
    const result = await db
      .from('inventory_pools')
      .select('on_hand,held_pieces')
      .eq('product_id', product)
      .single();
    expect(result.error).toBeNull();
    return result.data;
  };

  try {
    const first = await makeProduct(10, [6, 8]);
    const second = await makeProduct(1, [1]);
    const [a, b] = first.variants;
    const [one] = second.variants;
    const guest =
      crypto.randomUUID().replaceAll('-', '') +
      crypto.randomUUID().replaceAll('-', '');
    const cartRequest = (
      body?: object,
      token = guest,
      path = body ? '/commands' : '',
    ) =>
      app.request(
        'http://localhost:8787/v1/cart' + path,
        {
          method: body || path === '/validate' ? 'POST' : 'GET',
          headers: {
            Authorization: 'Bearer ' + token,
            'Content-Type': 'application/json',
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        },
        env,
      );
    const emptyCart = await cartRequest();
    expect(emptyCart.status).toBe(200);
    expect(emptyCart.headers.get('cache-control')).toBe('private, no-store');
    expect(await emptyCart.json()).toBeNull();
    const add = {
      action: 'add',
      operationId: crypto.randomUUID(),
      version: 0,
      cartId: null,
      variantId: a.id,
      quantity: 1,
      pricePaise: a.price_paise!,
    };
    const persisted = await cartRequest(add);
    expect(persisted.status).toBe(200);
    const current = guestCart.parse(await persisted.json())!;
    guestCartIds.push(current.id);
    expect(current).toMatchObject({
      version: 2,
      packCount: 1,
      pieceCount: a.piece_count,
      subtotalPaise: a.price_paise,
      ready: true,
    });
    const checkoutProduct = await makeProduct(20, [1, 6, 8]);
    const checkoutGuest = crypto.randomUUID().replaceAll('-', '').repeat(2);
    const checkoutRequest = (payload?: object, scope = checkoutGuest) =>
      cartRequest(payload, scope, '/checkout');
    let checkoutBag: NonNullable<ReturnType<typeof guestCart.parse>> | null =
      null;
    for (const [pieces, quantity] of [
      [6, 2],
      [8, 1],
    ]) {
      const pack = checkoutProduct.variants.find(
        (variant) => variant.piece_count === pieces,
      )!;
      const result = await cartRequest(
        {
          action: 'add',
          operationId: crypto.randomUUID(),
          variantId: pack.id,
          quantity,
          pricePaise: pack.price_paise,
          cartId: checkoutBag?.id ?? null,
          version: checkoutBag?.version ?? 0,
        },
        checkoutGuest,
      );
      expect(result.status).toBe(200);
      checkoutBag = guestCart.parse(await result.json())!;
      if (pieces === 6) guestCartIds.push(checkoutBag.id);
    }
    const twenty = checkoutBag!;
    expect(twenty).toMatchObject({
      packCount: 3,
      pieceCount: 20,
      ready: true,
    });
    const single = checkoutProduct.variants.find(
      (variant) => variant.piece_count === 1,
    )!;
    expect(
      (
        await cartRequest(
          {
            action: 'add',
            operationId: crypto.randomUUID(),
            cartId: twenty.id,
            version: twenty.version,
            variantId: single.id,
            quantity: 1,
            pricePaise: single.price_paise,
          },
          checkoutGuest,
        )
      ).status,
    ).toBe(422);

    expect(await (await checkoutRequest()).json()).toBeNull();
    const startCheckout = await checkoutRequest({
      action: 'start',
      cartVersion: twenty.version,
      operationId: crypto.randomUUID(),
    });
    expect(startCheckout.status).toBe(200);
    let checkout = checkoutSnapshot.parse(await startCheckout.json())!;
    const action = () => ({
      checkoutId: checkout.id,
      version: checkout.version,
      operationId: crypto.randomUUID(),
    });
    const updateCheckout = async (payload: object) => {
      const result = await checkoutRequest({ ...action(), ...payload });
      expect(result.status).toBe(200);
      checkout = checkoutSnapshot.parse(await result.json())!;
    };
    expect(
      await (await checkoutRequest(undefined, 'f'.repeat(64))).json(),
    ).toBeNull();
    expect(
      (
        await checkoutRequest({
          ...action(),
          action: 'contact',
          contact: { name: 'A', email: 'invalid', mobile: '123' },
        })
      ).status,
    ).toBe(400);
    await updateCheckout({
      action: 'contact',
      contact: {
        name: 'सिंथेटिक ग्राहक',
        email: 'sample@example.test',
        mobile: '9876543210',
      },
    });
    await updateCheckout({
      action: 'address',
      address: {
        recipient: 'Synthetic Recipient',
        mobile: '9876543211',
        building: 'Test Flat 1',
        street: 'Fixture Road',
        city: 'Fixture City',
        region: 'Karnataka',
        pin: '560001',
        country: 'IN',
      },
    });
    await updateCheckout({ action: 'quotes' });
    expect(checkout.quotes.map((option) => option.method)).toEqual(['local']);
    let quoteId = checkout.quotes[0].id;
    expect(
      (
        await checkoutRequest({
          ...action(),
          action: 'select',
          quoteId,
          chargePaise: 1,
        })
      ).status,
    ).toBe(400);
    sql(
      "update public.guest_checkouts set quotes=jsonb_build_array(quotes->0||jsonb_build_object('expiresAt',clock_timestamp()-interval '1 second')) where id=:'target';",
      checkout.id,
    );
    expect(
      (await checkoutRequest({ ...action(), action: 'select', quoteId }))
        .status,
    ).toBe(409);
    await updateCheckout({ action: 'quotes' });
    quoteId = checkout.quotes[0].id;
    await updateCheckout({ action: 'select', quoteId });
    expect(await balance(checkoutProduct.productId)).toEqual({
      on_hand: 20,
      held_pieces: 0,
    });
    sql(
      `begin;
      select set_config('m46.fixture_checkout', :'target', true);
      create function pg_temp.m46_fail_association() returns trigger language plpgsql as $body$
      begin
        raise exception 'Synthetic checkout association failure';
      end;
      $body$;
      create trigger m46_fail_association before update on public.guest_checkouts
        for each row when (new.status='reserved')
        execute function pg_temp.m46_fail_association();
      do $test$
      declare
        target uuid:=current_setting('m46.fixture_checkout')::uuid;
        current_version integer;
        guest_scope text;
      begin
        select checkout.version, cart.guest_scope_hash into current_version, guest_scope
          from public.guest_checkouts checkout join public.carts cart on cart.id=checkout.cart_id
          where checkout.id=target;
        begin
          perform public.guest_checkout_command(guest_scope,
            jsonb_build_object('action','confirm','checkoutId',target,'version',current_version,
              'operationId',gen_random_uuid(),'acknowledgeSimulation',true),gen_random_uuid());
          raise exception 'Checkout unexpectedly succeeded';
        exception when raise_exception then
          if sqlerrm<>'Synthetic checkout association failure' then raise; end if;
        end;
        if exists(select 1 from public.stock_reservations where checkout_scope=target)
          or not exists(select 1 from public.guest_checkouts where id=target and status='draft')
          or exists(select 1 from public.guest_checkout_receipts where checkout_id=target and action='confirm')
        then raise exception 'Checkout rollback left transaction evidence'; end if;
      end;
      $test$;
      rollback;`,
      checkout.id,
    );
    expect(await balance(checkoutProduct.productId)).toEqual({
      on_hand: 20,
      held_pieces: 0,
    });
    const confirmation = {
      ...action(),
      action: 'confirm',
      acknowledgeSimulation: true,
    };
    // Confirm against a changed catalogue, then restore only our synthetic records.
    const selectedPack = checkoutProduct.variants.find(
      (v) => v.piece_count === 6,
    )!;
    for (const change of ['price', 'withdraw'] as const) {
      const setChange = async (apply: boolean) => {
        const result =
          change === 'price'
            ? await db
                .from('product_variants')
                .update({
                  price_paise: selectedPack.price_paise! + (apply ? 1 : 0),
                })
                .eq('id', selectedPack.id)
            : await db
                .from('products')
                .update({ status: apply ? 'draft' : 'published' })
                .eq('id', checkoutProduct.productId);
        expect(result.error).toBeNull();
      };
      await setChange(true);
      try {
        expect(
          (
            await checkoutRequest({
              ...confirmation,
              operationId: crypto.randomUUID(),
            })
          ).status,
        ).toBe(409);
        expect(await balance(checkoutProduct.productId)).toEqual({
          on_hand: 20,
          held_pieces: 0,
        });
      } finally {
        await setChange(false);
      }
    }
    const [confirmed, replayed, conflicting] = await Promise.all([
      checkoutRequest(confirmation),
      checkoutRequest(confirmation),
      checkoutRequest({ ...confirmation, operationId: crypto.randomUUID() }),
    ]);
    // A distinct key can win the race. Exactly one distinct command establishes the hold.
    const outcomes = [confirmed.status, replayed.status, conflicting.status];
    expect(outcomes.includes(200)).toBe(true);
    expect(outcomes.includes(409)).toBe(true);
    expect(replayed.status).toBe(confirmed.status);
    checkout = checkoutSnapshot.parse(await (await checkoutRequest()).json())!;
    expect(checkout).toMatchObject({
      status: 'reserved',
      payablePaise: null,
      cart: { subtotalPaise: twenty.subtotalPaise },
    });
    expect(await balance(checkoutProduct.productId)).toEqual({
      on_hand: 20,
      held_pieces: 20,
    });
    const held = checkout.reservation!;
    const savedContact = checkout.contact!;
    const savedAddress = checkout.address!;
    expect(
      (
        await checkoutRequest({
          ...action(),
          action: 'address',
          address: checkout.address,
        })
      ).status,
    ).toBe(409);
    await updateCheckout({ action: 'cancel' });
    expect(checkout).toMatchObject({
      status: 'cancelled',
      reservation: { id: held.id, status: 'released' },
      contact: null,
      address: null,
    });
    expect(await balance(checkoutProduct.productId)).toEqual({
      on_hand: 20,
      held_pieces: 0,
    });
    sql(
      "update public.guest_checkouts set updated_at=clock_timestamp()-interval '2 minutes' where id=:'target';",
      checkout.id,
    );
    await updateCheckout({
      action: 'start',
      cartVersion: twenty.version,
      checkoutId: undefined,
      version: undefined,
    });
    await updateCheckout({ action: 'contact', contact: savedContact });
    await updateCheckout({ action: 'address', address: savedAddress });
    await updateCheckout({ action: 'quotes' });
    await updateCheckout({
      action: 'select',
      quoteId: checkout.quotes[0].id,
    });
    await updateCheckout({ action: 'confirm', acknowledgeSimulation: true });
    sql(
      "update public.stock_reservations set created_at=clock_timestamp()-interval '3 minutes', expires_at=clock_timestamp()-interval '1 minute' where id=:'target';",
      checkout.reservation!.id,
    );
    const processExpiry = async (id: string = crypto.randomUUID()) => {
      if (!processorIds.includes(id)) processorIds.push(id);
      return processorRun.parse(
        await runReservationProcessor(
          {
            ...env,
            RESERVATION_PROCESSOR_MODE: 'local',
            RESERVATION_PROCESSOR_BATCH: '1',
          },
          id,
        ),
      );
    };
    sql(
      `begin;
      select set_config('m48.fixture_hold', :'target', true);
      create function pg_temp.m48_fail_checkout() returns trigger language plpgsql as $body$
      begin
        raise check_violation using message='Synthetic forced checkout-state failure';
      end;
      $body$;
      create trigger m48_fail_checkout before update on public.guest_checkouts
      for each row when (new.status='expired') execute function pg_temp.m48_fail_checkout();
      do $test$ declare
        target uuid:=current_setting('m48.fixture_hold')::uuid;
        result jsonb;
      begin
        result:=public.process_reservation_expiry(gen_random_uuid(),1);
        if (result->>'failed')::int<>1 or (result->>'released')::int<>0
          or not exists(select 1 from public.reservation_processor_issues where reservation_id=target and state='retry')
          or not exists(select 1 from public.stock_reservations where id=target and status='active')
          or exists(select 1 from public.stock_reservation_events where reservation_id=target and operation='expire')
        then raise exception 'Synthetic batch failure left inconsistent state'; end if;
        for n in 2..3 loop
          update public.reservation_processor_issues set retry_at=now() where reservation_id=target;
          result:=public.process_reservation_expiry(gen_random_uuid(),1);
        end loop;
        if not exists(select from public.reservation_processor_issues where reservation_id=target and attempts=3 and state='review')
          or not exists(select from public.stock_reservations where id=target and reconciliation_required and status='active')
        then raise exception 'Retry exhaustion must retain stock for review'; end if;
      end;
      $test$;
      rollback;`,
      checkout.reservation!.id,
    );
    const processorStart = performance.now();
    const expiryKey = crypto.randomUUID();
    const [primary, repeatedRun, competitor, expiredCreate] = await Promise.all(
      [
        processExpiry(expiryKey),
        processExpiry(expiryKey),
        processExpiry(),
        cartRequest(
          {
            action: 'create',
            checkoutId: checkout.id,
            version: checkout.version,
            operationId: crypto.randomUUID(),
          },
          checkoutGuest,
          '/order',
        ),
      ],
    );
    expect(expiredCreate.status).toBe(409);
    expect(repeatedRun).toEqual(primary);
    expect(primary.released + competitor.released).toBe(1);
    expect(primary.failed + competitor.failed).toBe(0);
    expect(await processExpiry(primary.id)).toEqual(primary);
    const scopedAfter = await checkoutRequest();
    expect(scopedAfter.status).toBe(200);
    checkout = checkoutSnapshot.parse(await scopedAfter.json())!;
    process.stdout.write(
      'M4.8 checkout expiry RPC and recovery ' +
        Math.round(performance.now() - processorStart) +
        ' ms\n',
    );
    expect(checkout).toMatchObject({
      status: 'expired',
      contact: savedContact,
      reservation: { status: 'expired' },
    });
    expect(await balance(checkoutProduct.productId)).toEqual({
      on_hand: 20,
      held_pieces: 0,
    });
    const orphan = await hold([line(single)]);
    expect(orphan.error).toBeNull();
    const orphanId = (orphan.data as { id: string }).id;
    sql(
      "update public.stock_reservations set created_at=clock_timestamp()-interval '3 minutes', expires_at=clock_timestamp()-interval '1 minute' where id=:'target';",
      orphanId,
    );
    expect(await processExpiry()).toMatchObject({
      examined: 1,
      flagged: 1,
      released: 0,
    });
    expect(
      (
        await db
          .from('reservation_processor_issues')
          .select('category,state')
          .eq('reservation_id', orphanId)
          .single()
      ).data,
    ).toEqual({ category: 'missing_checkout', state: 'review' });
    expect(await balance(checkoutProduct.productId)).toEqual({
      on_hand: 20,
      held_pieces: 1,
    });

    const pricingScope = crypto.randomUUID().replaceAll('-', '').repeat(2);
    let pricingCart: NonNullable<ReturnType<typeof guestCart.parse>> | null =
      null;
    for (const [size, price, quantity] of [
      [6, 15900, 1],
      [2, 4500, 2],
      [8, 24900, 1],
    ]) {
      const fixture = await makeProduct(size * quantity, [size], {
        [size]: price,
      });
      const response = await cartRequest(
        {
          action: 'add',
          operationId: crypto.randomUUID(),
          variantId: fixture.variants[0].id,
          quantity,
          pricePaise: price,
          cartId: pricingCart?.id ?? null,
          version: pricingCart?.version ?? 0,
        },
        pricingScope,
      );
      expect(response.status).toBe(200);
      pricingCart = guestCart.parse(await response.json())!;
      if (size === 6) guestCartIds.push(pricingCart.id);
    }
    expect(pricingCart).toMatchObject({
      subtotalPaise: 49800,
      packCount: 4,
      pieceCount: 18,
    });
    const pricedStart = await checkoutRequest(
      {
        action: 'start',
        cartVersion: pricingCart!.version,
        operationId: crypto.randomUUID(),
      },
      pricingScope,
    );
    expect(pricedStart.status).toBe(200);
    let priced = checkoutSnapshot.parse(await pricedStart.json())!;
    for (const payload of [
      { action: 'contact', contact: savedContact },
      { action: 'address', address: savedAddress },
      { action: 'quotes' },
      { action: 'select' },
      { action: 'confirm', acknowledgeSimulation: true },
    ]) {
      if (
        payload.action === 'confirm' &&
        process.env.MELOURA_M412_RECOVERY === '1'
      )
        process.stdout.write(
          execFileSync(
            process.execPath,
            ['scripts/qa-recovery.mjs', priced.id, staff.id, 'draft'],
            { encoding: 'utf8' },
          ),
        );
      const selection =
        payload.action === 'select' ? { quoteId: priced.quotes[0].id } : {};
      const response = await checkoutRequest(
        {
          ...payload,
          ...selection,
          checkoutId: priced.id,
          version: priced.version,
          operationId: crypto.randomUUID(),
        },
        pricingScope,
      );
      expect(response.status).toBe(200);
      priced = checkoutSnapshot.parse(await response.json())!;
      expect(priced.cart.subtotalPaise).toBe(49800);
    }
    const reservationLines = await db
      .from('stock_reservation_lines')
      .select('subtotal_paise')
      .eq('reservation_id', priced.reservation!.id);
    expect(reservationLines.error).toBeNull();
    expect(
      reservationLines.data
        ?.map((line) => line.subtotal_paise)
        .sort((left, right) => left - right),
    ).toEqual([9000, 15900, 24900]);
    const checkoutSamples: number[] = [];
    for (let sample = 0; sample < 30; sample++) {
      const started = performance.now();
      const response = await checkoutRequest(undefined, pricingScope);
      expect(response.status).toBe(200);
      expect(
        checkoutSnapshot.parse(await response.json())?.reservation?.id,
      ).toBe(priced.reservation!.id);
      checkoutSamples.push(performance.now() - started);
    }
    checkoutSamples.sort((left, right) => left - right);
    process.stdout.write(
      'M4.6 populated checkout read median/P95 ' +
        ((checkoutSamples[14] + checkoutSamples[15]) / 2).toFixed(1) +
        '/' +
        checkoutSamples[28].toFixed(1) +
        ' ms\n',
    );
    const createOrder = {
      action: 'create',
      checkoutId: priced.id,
      version: priced.version,
      operationId: crypto.randomUUID(),
    };
    sql(
      `begin;
      select set_config('m47.fixture_checkout', :'target', true);
      create function pg_temp.m47_fail_order_line() returns trigger language plpgsql as $body$
      begin
        raise exception 'Synthetic order line insert failure';
      end;
      $body$;
      create trigger m47_fail_order_line before insert on public.order_items
        for each row execute function pg_temp.m47_fail_order_line();
      do $test$
      declare
        target uuid:=current_setting('m47.fixture_checkout')::uuid;
        current_version integer;
        guest_scope text;
      begin
        select k.version,c.guest_scope_hash into current_version,guest_scope
          from public.guest_checkouts k join public.carts c on c.id=k.cart_id where k.id=target;
        begin
          perform public.guest_local_order(guest_scope,jsonb_build_object('action','create','checkoutId',target,
            'version',current_version,'operationId',gen_random_uuid()),gen_random_uuid());
          raise exception 'Conversion unexpectedly succeeded';
        exception when raise_exception then
          if sqlerrm<>'Synthetic order line insert failure' then raise; end if;
        end;
        if exists(select 1 from public.orders where checkout_id=target)
          or not exists(select 1 from public.guest_checkouts k join public.carts c on c.id=k.cart_id
            join public.stock_reservations h on h.id=k.reservation_id
            where k.id=target and k.status='reserved' and c.status='active' and h.order_id is null and h.status='active')
        then raise exception 'Conversion rollback left inconsistent state'; end if;
      end;
      $test$;
      rollback;`,
      priced.id,
    );
    const orders = await Promise.all([
      cartRequest(createOrder, pricingScope, '/order'),
      cartRequest(createOrder, pricingScope, '/order'),
      cartRequest(
        { ...createOrder, operationId: crypto.randomUUID() },
        pricingScope,
        '/order',
      ),
    ]);
    expect(orders.map((response) => response.status)).toEqual([200, 200, 200]);
    // Discard one successful response before decoding it, as a disconnected client would.
    await orders[0].body?.cancel();
    orders[0] = await cartRequest(createOrder, pricingScope, '/order');
    expect(orders[0].status).toBe(200);
    const records = await Promise.all(
      orders.map(async (response) => localOrder.parse(await response.json())),
    );
    const order = records[0];
    expect(records.map((record) => record.id)).toEqual([
      order.id,
      order.id,
      order.id,
    ]);
    expect(order).toMatchObject({
      subtotalPaise: 49800,
      payablePaise: null,
      paymentStatus: 'unpaid',
      simulated: true,
      status: 'draft',
    });
    const heldOrder = await db
      .from('stock_reservations')
      .select('id,status')
      .eq('order_id', order.id)
      .single();
    expect(heldOrder.data).toEqual({
      id: priced.reservation!.id,
      status: 'active',
    });
    if (process.env.MELOURA_M412_RECOVERY === '1')
      process.stdout.write(
        execFileSync(
          process.execPath,
          ['scripts/qa-recovery.mjs', order.id, staff.id],
          { encoding: 'utf8' },
        ),
      );
    if (process.env.MELOURA_M49_RESTORE === '1') {
      const allocations = await db
        .from('stock_reservation_allocations')
        .select('pool_product_id,pieces')
        .eq('reservation_id', priced.reservation!.id);
      expect(allocations.error).toBeNull();
      // Export synthetic commercial data only. Guest proof and contact stay out.
      const exported = Buffer.from(
        JSON.stringify({
          order: {
            id: order.id,
            subtotal: order.subtotalPaise,
            status: order.status,
          },
          lines: order.items,
          hold: heldOrder.data,
          allocations: allocations.data,
        }),
      ).toString('base64');
      sql(
        `begin;
        create temp table recovered_order(id uuid primary key, subtotal bigint not null, status text not null);
        create temp table recovered_line(order_id uuid references recovered_order, unit_paise bigint not null,
          pieces integer not null, quantity integer not null, subtotal bigint not null, check(unit_paise*quantity=subtotal));
        create temp table recovered_hold(id uuid primary key,order_id uuid unique references recovered_order,status text not null);
        create temp table recovered_allocation(hold_id uuid references recovered_hold,pool_id uuid,pieces integer not null,
          primary key(hold_id,pool_id),check(pieces>0));
        do $restore$
        declare snapshot jsonb:=convert_from(decode('${exported}','base64'),'UTF8')::jsonb;
          source_order uuid:=(snapshot->'order'->>'id')::uuid;
          source_hold uuid:=(snapshot->'hold'->>'id')::uuid;
        begin
          insert into recovered_order values(source_order,(snapshot->'order'->>'subtotal')::bigint,snapshot->'order'->>'status');
          insert into recovered_line
            select source_order,(x->>'unitPaise')::bigint,(x->>'pieces')::int,(x->>'quantity')::int,(x->>'subtotalPaise')::bigint
            from jsonb_array_elements(snapshot->'lines') x;
          insert into recovered_hold values(source_hold,source_order,snapshot->'hold'->>'status');
          insert into recovered_allocation
            select source_hold,(x->>'pool_product_id')::uuid,(x->>'pieces')::int from jsonb_array_elements(snapshot->'allocations') x;
          if (select subtotal from recovered_order)<>49800
            or (select sum(subtotal) from recovered_line)<>49800
            or (select sum(pieces*quantity) from recovered_line)<>18
            or (select sum(pieces) from recovered_allocation)<>18
            or not exists(select 1 from recovered_hold where status='active' and order_id=source_order)
          then raise exception 'Synthetic logical restore verification failed'; end if;
        end;
        $restore$;
        rollback;`,
        order.id,
      );
      process.stdout.write('M4.9 scoped logical snapshot restore verified\n');
    }
    expect(
      await (await cartRequest(undefined, guest, '/order/' + order.id)).json(),
    ).toBeNull();
    const original = priced.cart.items[0];
    const renamed = await db
      .from('products')
      .update({ name: 'Synthetic renamed after order' })
      .eq('id', original.productId!);
    expect(renamed.error).toBeNull();
    const newPrice = await db
      .from('product_variants')
      .update({ price_paise: 777 })
      .eq('id', original.variantId);
    expect(newPrice.error).toBeNull();
    const reread = localOrder.parse(
      await (
        await cartRequest(undefined, pricingScope, '/order/' + order.id)
      ).json(),
    );
    expect(reread.items).toEqual(order.items);
    const staffSession = (await elevate(env, staff.email, staff.password))
      .session;
    const staffOrder = (path: string, body?: object) =>
      app.request(
        'http://localhost:8787/v1/admin/orders' + path,
        {
          method: body ? 'POST' : 'GET',
          headers: {
            Authorization: 'Bearer ' + staffSession.access_token,
            'Content-Type': 'application/json',
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        },
        env,
      );
    const summary = await staffOrder('/summary');
    expect(summary.status).toBe(200);
    expect((await summary.json()).draft).toBeGreaterThan(0);
    expect((await staffOrder('/' + crypto.randomUUID())).status).toBe(404);
    expect((await staffOrder('/not-a-uuid')).status).toBe(400);
    expect(
      (
        await staffOrder('/' + order.id + '/cancel', {
          orderId: crypto.randomUUID(),
          version: order.version,
          operationId: crypto.randomUUID(),
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await staffOrder('/' + order.id + '/cancel', {
          oversize: 'x'.repeat(1025),
        })
      ).status,
    ).toBe(400);
    const listed = await staffOrder('?reference=' + order.reference);
    expect(listed.status).toBe(200);
    expect(await listed.json()).toMatchObject([{ id: order.id }]);
    const adminDetail = localOrder.parse(
      await (await staffOrder('/' + order.id)).json(),
    );
    expect(adminDetail).toMatchObject({ contact: null, address: null });
    sql(
      "update public.stock_reservations set created_at=clock_timestamp()-interval '3 minutes', expires_at=clock_timestamp()-interval '1 minute' where id=:'target';",
      priced.reservation!.id,
    );
    sql(
      "insert into public.payment_orders(order_id,provider,operation_key,amount_paise,status) values (:'target','synthetic',gen_random_uuid()::text,49800,'unknown');",
      order.id,
    );
    const pendingPayment = await db
      .from('payment_orders')
      .select('id')
      .eq('order_id', order.id)
      .eq('provider', 'synthetic')
      .single();
    expect(pendingPayment.error).toBeNull();
    const [guarded, syntheticAuthorization] = await Promise.all([
      processExpiry(),
      db.from('payments').insert({
        order_id: order.id,
        payment_order_id: pendingPayment.data!.id,
        provider: 'synthetic',
        provider_payment_id: crypto.randomUUID(),
        amount_paise: 49800,
        status: 'authorized',
      }),
    ]);
    expect(syntheticAuthorization.error).toBeNull();
    expect(guarded).toMatchObject({ examined: 1, released: 0, flagged: 1 });
    const processorIssue = await db
      .from('reservation_processor_issues')
      .select('category,state')
      .eq('reservation_id', priced.reservation!.id)
      .single();
    expect(processorIssue.data).toEqual({
      category: 'commercial_or_payment_review',
      state: 'review',
    });
    expect(
      (
        await db
          .from('stock_reservations')
          .select('status,reconciliation_required')
          .eq('id', priced.reservation!.id)
          .single()
      ).data,
    ).toEqual({ status: 'active', reconciliation_required: true });
    const adminHealth = await app.request(
      'http://localhost:8787/v1/admin/reservation-processor',
      {
        headers: { Authorization: 'Bearer ' + staffSession.access_token },
      },
      env,
    );
    expect(adminHealth.status).toBe(200);
    expect(await adminHealth.json()).toMatchObject({
      issues: expect.arrayContaining([
        expect.objectContaining({ reservation_id: priced.reservation!.id }),
      ]),
    });
    const deniedAdmin = await app.request(
      'http://localhost:8787/v1/admin/reservation-processor',
      {},
      env,
    );
    expect(deniedAdmin.status).toBe(401);

    // Reset only this synthetic payment fixture to exercise the eligible unpaid branch.
    sql(
      `delete from public.payments where provider='synthetic' and order_id=:'target'; delete from public.payment_orders where order_id=:'target' and provider='synthetic';
      delete from public.reservation_processor_issues where reservation_id in (select id from public.stock_reservations where order_id=:'target');
      update public.stock_reservations set reconciliation_required=false where order_id=:'target';`,
      order.id,
    );
    const cancelled = {
      orderId: order.id,
      version: order.version,
      operationId: crypto.randomUUID(),
    };
    const [closed, attemptedCancel] = await Promise.all([
      processExpiry(),
      staffOrder('/' + order.id + '/cancel', cancelled),
    ]);
    expect([200, 409]).toContain(attemptedCancel.status);
    expect(closed.released).toBeLessThanOrEqual(1);
    const releasedOrder = localOrder.parse(
      await (await cartRequest(undefined, pricingScope, '/order')).json(),
    );
    expect(releasedOrder).toMatchObject({
      status: 'expired',
      reservation: { id: priced.reservation!.id, status: 'expired' },
    });
    expect(releasedOrder.history.map((event) => event.status)).toEqual([
      'draft',
      'expired',
    ]);

    // A late synthetic authorization must never resurrect an expired hold.
    sql(
      `begin;
      with fixture as (insert into public.payment_orders(order_id,provider,operation_key,amount_paise,status)
        values (:'target','synthetic',gen_random_uuid()::text,49800,'created') returning id,order_id)
      insert into public.payments(order_id,payment_order_id,provider,provider_payment_id,amount_paise,status)
      select order_id,id,'synthetic',gen_random_uuid()::text,49800,'authorized' from fixture;
      select public.process_reservation_expiry(gen_random_uuid(),1);
      select 1 / (count(*)=1)::int from public.stock_reservations where order_id=:'target' and status='expired';
      select 1 / (count(*)=1)::int from public.orders where id=:'target' and status='expired';
      rollback;`,
      order.id,
    );
    for (const table of ['payments', 'shipments'] as const) {
      const result = await db
        .from(table)
        .select('id', { count: 'exact', head: true })
        .eq('order_id', order.id);
      expect(result.error).toBeNull();
      expect(result.count).toBe(0);
    }
    expect(guestCart.parse(await (await cartRequest(add)).json())).toEqual(
      current,
    );
    expect((await cartRequest({ ...add, quantity: 2 })).status).toBe(409);
    const denied = await cartRequest(
      {
        ...add,
        cartId: current.id,
        version: current.version,
        action: 'clear',
        operationId: crypto.randomUUID(),
        variantId: undefined,
        quantity: undefined,
        pricePaise: undefined,
      },
      'f'.repeat(64),
    );
    expect(denied.status).toBe(409);
    expect((await cartRequest(undefined, 'f'.repeat(64))).status).toBe(200);
    expect(
      await (await cartRequest(undefined, 'f'.repeat(64))).json(),
    ).toBeNull();
    expect(
      (
        await cartRequest({
          ...add,
          cartId: current.id,
          version: current.version,
          variantId: b.id,
          pricePaise: b.price_paise!,
          operationId: crypto.randomUUID(),
        })
      ).status,
    ).toBe(422);
    expect(
      (
        await cartRequest({
          ...add,
          cartId: current.id,
          version: current.version,
          variantId: one.id,
          pricePaise: 2,
          operationId: crypto.randomUUID(),
        })
      ).status,
    ).toBe(409);
    const set = {
      action: 'set',
      cartId: current.id,
      version: current.version,
      variantId: a.id,
      quantity: 1,
    };
    const writes = await Promise.all([
      cartRequest({ ...set, operationId: crypto.randomUUID() }),
      cartRequest({ ...set, operationId: crypto.randomUUID() }),
    ]);
    expect(writes.map((result) => result.status).sort()).toEqual([200, 409]);
    const beforePrice = guestCart.parse(await (await cartRequest()).json())!;
    expect(
      (
        await db
          .from('product_variants')
          .update({ price_paise: a.price_paise! + 1 })
          .eq('id', a.id)
      ).error,
    ).toBeNull();
    const review = guestCart.parse(
      await (await cartRequest(undefined, guest, '/validate')).json(),
    )!;
    expect(review.ready).toBe(false);
    expect(review.items[0]).toMatchObject({
      pricePaise: a.price_paise! + 1,
      acknowledgedPaise: a.price_paise,
    });
    const acknowledge = {
      action: 'acknowledge',
      cartId: review.id,
      version: review.version,
      operationId: crypto.randomUUID(),
    };
    expect(
      (await cartRequest({ ...acknowledge, review: beforePrice.review }))
        .status,
    ).toBe(409);
    expect(
      guestCart.parse(
        await (
          await cartRequest({ ...acknowledge, review: review.review })
        ).json(),
      )?.ready,
    ).toBe(true);
    expect(await balance(first.productId)).toEqual({
      on_hand: 10,
      held_pieces: 0,
    });
    expect(
      (
        await db
          .from('product_variants')
          .update({ price_paise: a.price_paise })
          .eq('id', a.id)
      ).error,
    ).toBeNull();

    expect((await hold([line(a), line(b)])).error?.code).toBe('23514');
    expect(await balance(first.productId)).toEqual({
      on_hand: 10,
      held_pieces: 0,
    });
    sql(
      "update public.carts set expires_at=clock_timestamp()-interval '1 minute' where id=:'target';",
      current.id,
    );
    expect(await (await cartRequest()).json()).toBeNull();
    const competing = await makeProduct(2, [2]);
    const competingScope = context();
    const [allocation, reduction] = await Promise.all([
      hold([line(competing.variants[0])], competingScope),
      db.rpc('inventory_pool_command', {
        actor: staff.id,
        target: competing.productId,
        operation: 'reduce',
        quantity: 1,
        threshold: -1,
        expected: 1,
        reason_text: 'Synthetic concurrent reduction',
        event: crypto.randomUUID(),
        correlation: 'm411-test',
      }),
    ]);
    expect([allocation, reduction].filter((r) => !r.error)).toHaveLength(1);
    expect((allocation.error ?? reduction.error)?.code).toBe('23514');
    expect(await balance(competing.productId)).toEqual(
      allocation.error
        ? { on_hand: 1, held_pieces: 0 }
        : { on_hand: 2, held_pieces: 2 },
    );
    if (!allocation.error)
      expect(
        (
          await move(
            competingScope.trusted_checkout,
            (allocation.data as { id: string }).id,
            'release',
          )
        ).error,
      ).toBeNull();
    const scopes = [context(), context()];
    const race = await Promise.all([
      hold([line(a)], scopes[0]),
      hold([line(b)], scopes[1]),
    ]);
    const winner = race.findIndex((result) => !result.error);
    expect(winner).toBeGreaterThanOrEqual(0);
    expect(race[1 - winner].error?.code).toBe('23514');
    const scope = scopes[winner];
    const chosen = winner === 0 ? a : b;
    const receipt = race[winner].data as { id: string };
    expect((await hold([line(chosen)], scope)).data).toEqual(receipt);
    expect((await hold([line(chosen, 2)], scope)).error?.code).toBe('40001');
    expect(
      (await move(crypto.randomUUID(), receipt.id, 'release')).error?.code,
    ).toBe('P0002');
    expect(await balance(first.productId)).toMatchObject({
      held_pieces: chosen.piece_count,
    });

    const volume = Array.from({ length: 20 }, () => context());
    const started = performance.now();
    const contenders = await Promise.all(
      volume.map((candidate) => hold([line(one)], candidate)),
    );
    const elapsed = Math.round(performance.now() - started);
    expect(contenders.filter((result) => !result.error)).toHaveLength(1);
    expect(
      contenders.filter((result) => result.error?.code === '23514'),
    ).toHaveLength(19);
    const oneWinner = contenders.findIndex((result) => !result.error);
    const oneHold = contenders[oneWinner].data as { id: string };
    expect((await hold([line(a), line(one)])).error?.code).toBe('23514');
    expect(await balance(first.productId)).toEqual({
      on_hand: 10,
      held_pieces: chosen.piece_count,
    });
    expect(
      (await move(volume[oneWinner].trusted_checkout, oneHold.id, 'expire'))
        .error?.code,
    ).toBe('40001');
    sql(
      "update public.stock_reservations set created_at=clock_timestamp()-interval '3 minutes', expires_at=clock_timestamp()-interval '1 minute' where id=:'target';",
      oneHold.id,
    );
    expect(
      (await move(volume[oneWinner].trusted_checkout, oneHold.id, 'commit'))
        .error?.code,
    ).toBe('40001');
    expect(await balance(second.productId)).toEqual({
      on_hand: 1,
      held_pieces: 1,
    });
    expect(
      (await move(volume[oneWinner].trusted_checkout, oneHold.id, 'expire'))
        .error,
    ).toBeNull();

    const session = staffSession;
    const read = await app.request(
      'http://localhost:8787/v1/admin/inventory/pools/' +
        first.productId +
        '/reservations?status=active',
      { headers: { Authorization: 'Bearer ' + session.access_token } },
      env,
    );
    expect(read.status).toBe(200);
    expect(await read.json()).toMatchObject({
      heldPieces: chosen.piece_count,
      items: [{ id: receipt.id, status: 'active' }],
    });
    const detail = await app.request(
      'http://localhost:8787/v1/admin/inventory/reservations/' + receipt.id,
      { headers: { Authorization: 'Bearer ' + session.access_token } },
      env,
    );
    expect(detail.status).toBe(200);
    expect(await detail.json()).toMatchObject({
      lines: [{ unit_paise: chosen.price_paise }],
      events: [{ operation: 'create' }],
    });
    expect(
      (
        await requestClient(env, session.access_token).rpc(
          'shared_stock_reservation_create',
          {
            ...context(),
            lines: [line(one)],
          },
        )
      ).error,
    ).toBeTruthy();

    // A price edit cannot mutate the immutable reservation snapshot.
    expect(
      (
        await db
          .from('product_variants')
          .update({ price_paise: 9999 })
          .eq('id', chosen.id)
      ).error,
    ).toBeNull();
    expect(
      (
        await db
          .from('stock_reservation_lines')
          .select('unit_paise')
          .eq('reservation_id', receipt.id)
          .single()
      ).data?.unit_paise,
    ).toBe(chosen.price_paise);
    const event = crypto.randomUUID();
    const committed = await move(
      scope.trusted_checkout,
      receipt.id,
      'commit',
      event,
    );
    expect(committed.error).toBeNull();
    expect(
      (await move(scope.trusted_checkout, receipt.id, 'commit', event)).data,
    ).toEqual(committed.data);
    expect(
      (await move(scope.trusted_checkout, receipt.id, 'release')).error?.code,
    ).toBe('40001');
    expect(await balance(first.productId)).toEqual({
      on_hand: 10 - chosen.piece_count,
      held_pieces: 0,
    });
    expect(
      (await db.rpc('inventory_integrity', { target: first.productId })).data,
    ).toMatchObject({ consistent: true, movementCount: 2 });
    const third = await makeProduct(2, [1]);
    const other = third.variants[0];
    const bundleScope = context();
    const bundle = await hold([line(one), line(other, 2)], bundleScope);
    expect(bundle.error).toBeNull();
    const bundleId = (bundle.data as { id: string }).id;
    expect(await balance(third.productId)).toEqual({
      on_hand: 2,
      held_pieces: 2,
    });
    const deniedReduction = await db.rpc('inventory_pool_command', {
      actor: staff.id,
      target: third.productId,
      operation: 'reduce',
      quantity: 1,
      threshold: -1,
      expected: 1,
      reason_text: 'Synthetic over-allocation test',
      event: crypto.randomUUID(),
      correlation: 'm44-validation',
    });
    expect(deniedReduction.error?.code).toBe('23514');
    expect(
      (
        await db.rpc('catalogue_shared_stock_shortage', {
          demands: [{ variantId: other.id, quantity: 1 }],
        })
      ).data,
    ).toBe(true);
    const releaseEvent = crypto.randomUUID();
    const releases = await Promise.all([
      move(bundleScope.trusted_checkout, bundleId, 'release', releaseEvent),
      move(bundleScope.trusted_checkout, bundleId, 'release', releaseEvent),
    ]);
    expect(releases[0].error).toBeNull();
    expect(releases[1].data).toEqual(releases[0].data);
    expect(await balance(third.productId)).toEqual({
      on_hand: 2,
      held_pieces: 0,
    });
    expect(await balance(second.productId)).toEqual({
      on_hand: 1,
      held_pieces: 0,
    });
    expect(
      (
        await db.rpc('catalogue_shared_stock_shortage', {
          demands: [{ variantId: other.id, quantity: 1 }],
        })
      ).data,
    ).toBe(false);
    const raceScope = context();
    const raceHold = (await hold([line(other)], raceScope)).data as {
      id: string;
    };
    const transitions = await Promise.all([
      move(raceScope.trusted_checkout, raceHold.id, 'release'),
      move(raceScope.trusted_checkout, raceHold.id, 'commit'),
    ]);
    expect(transitions.filter((result) => !result.error)).toHaveLength(1);
    expect(
      transitions.filter((result) => result.error?.code === '40001'),
    ).toHaveLength(1);
    expect(await balance(third.productId)).toEqual({
      on_hand: transitions[1].error ? 2 : 1,
      held_pieces: 0,
    });
    const uncertainScope = context();
    const uncertain = (await hold([line(one)], uncertainScope)).data as {
      id: string;
    };
    expect(
      (await move(uncertainScope.trusted_checkout, uncertain.id, 'flag')).error,
    ).toBeNull();
    expect(
      (await move(uncertainScope.trusted_checkout, uncertain.id, 'release'))
        .error?.code,
    ).toBe('40001');
    expect(await balance(second.productId)).toEqual({
      on_hand: 1,
      held_pieces: 1,
    });
    process.stdout.write(
      'M4.4 20 real DB contenders completed in ' + elapsed + ' ms\n',
    );
  } finally {
    for (const id of guestCartIds)
      sql(
        `begin;
        create temp table cleanup_orders on commit drop as select o.id from public.orders o
          join public.guest_checkouts k on k.id=o.checkout_id where k.cart_id=:'target';
        delete from public.payments where provider='synthetic' and order_id in (select id from cleanup_orders); delete from public.payment_orders where order_id in (select id from cleanup_orders) and provider='synthetic';
        update public.stock_reservations set order_id=null where order_id in (select id from cleanup_orders);
        delete from public.audit_logs where entity_type='order' and entity_id in (select id from cleanup_orders);
        delete from public.order_status_history where order_id in (select id from cleanup_orders);
        delete from public.order_items where order_id in (select id from cleanup_orders);
        delete from public.orders where id in (select id from cleanup_orders);
        delete from public.guest_checkouts where cart_id=:'target';
        delete from public.carts where id=:'target';
        commit;`,
        id,
      );
    // Both synthetic products are isolated to this test. Discover exact linked IDs before deletion.
    for (const target of products)
      sql(
        `
      begin;
      create temp table cleanup_reservations on commit drop as
        select reservation_id from public.stock_reservation_allocations where pool_product_id=:'target';
      delete from public.inventory_movements where pool_product_id=:'target' or reservation_id in (select reservation_id from cleanup_reservations);
      delete from public.reservation_processor_issues where reservation_id in (select reservation_id from cleanup_reservations);
      delete from public.stock_reservation_events where reservation_id in (select reservation_id from cleanup_reservations);
      delete from public.stock_reservation_lines where reservation_id in (select reservation_id from cleanup_reservations);
      delete from public.stock_reservation_allocations where reservation_id in (select reservation_id from cleanup_reservations);
      delete from public.stock_reservations where id in (select reservation_id from cleanup_reservations);
      delete from public.inventory_pools where product_id=:'target';
      delete from public.audit_logs where entity_type='inventory_pool' and entity_id=:'target';
      delete from public.product_images where product_id=:'target';
      delete from public.media_assets where product_id=:'target';
      delete from public.product_variants where product_id=:'target';
      delete from public.products where id=:'target';
      commit;
    `,
        target,
      );
    for (const id of processorIds)
      sql(
        "delete from public.reservation_processor_runs where id=:'target';",
        id,
      );
    await staff.cleanup();
  }
}, 120000);
