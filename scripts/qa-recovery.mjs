import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import process from 'node:process';
const [order, staff] = process.argv.slice(2);
if (![order, staff].every((id) => /^[a-f0-9-]{36}$/.test(id)))
  throw Error('Synthetic IDs required');
const clone = 'm412_' + randomUUID().replaceAll('-', '');
const start = globalThis.performance.now();
function run(args, input) {
  const r = spawnSync(
    'docker',
    ['exec', '-i', 'supabase_db_meloura', ...args],
    { input, maxBuffer: 20 * 1024 * 1024 },
  );
  if (r.status !== 0) {
    const diagnostic = r.stderr
      .toString()
      .split('\n')
      .find((line) => line.includes('ERROR:'))
      ?.split('DETAIL')[0]
      ?.slice(0, 140);
    throw Error(args[0] + ' failed ' + (diagnostic ?? ''));
  }
  return r.stdout;
}
function sql(database, source) {
  return run(
    [
      'psql',
      '-X',
      '-qAt',
      '-U',
      'supabase_admin',
      '-d',
      database,
      '-v',
      'ON_ERROR_STOP=1',
    ],
    source,
  );
}
const target = "'" + order + "'";
const actor = "'" + staff + "'";
const hold =
  'select id from public.stock_reservations where order_id=' + target;
const draft = process.argv[4] === 'draft';
const products = draft
  ? 'select product_id from public.product_variants where id in (select variant_id from public.cart_items where cart_id in (select cart_id from public.guest_checkouts where id=' +
    target +
    '))'
  : 'select pool_product_id from public.stock_reservation_allocations where reservation_id in (' +
    hold +
    ')';
const checkout = draft
  ? 'select ' + target + '::uuid'
  : 'select checkout_id from public.orders where id=' + target;
const cart =
  'select cart_id from public.guest_checkouts where id in (' + checkout + ')';
const guard = sql(
  'postgres',
  `select count(*) from ${draft ? "public.guest_checkouts where status='draft'" : 'public.orders where simulated and subtotal_paise=49800'} and id=${target} and (select count(*) from public.products where id in (${products}) and slug like 'm44-%')=3 and exists(select from auth.users where id=${actor} and email like 'm25-%@example.test')`,
)
  .toString()
  .trim();
if (guard !== '1') throw Error('Only the synthetic mixed order is supported');
const data = {
  staff_members: 'user_id=' + actor,
  products: 'id in (' + products + ')',
  product_variants: 'product_id in (' + products + ')',
  media_assets: 'product_id in (' + products + ')',
  product_images: 'product_id in (' + products + ')',
  inventory_pools: 'product_id in (' + products + ')',
  inventory_movements: 'pool_product_id in (' + products + ')',
  carts: 'id in (' + cart + ')',
  cart_items: 'cart_id in (' + cart + ')',
  cart_command_receipts: 'cart_id in (' + cart + ')',
  guest_checkouts: 'id in (' + checkout + ')',
  guest_checkout_receipts: 'checkout_id in (' + checkout + ')',
  ...(draft
    ? {}
    : {
        orders: 'id=' + target,
        order_items: 'order_id=' + target,
        order_status_history: 'order_id=' + target,
        stock_reservations: 'order_id=' + target,
        stock_reservation_lines: 'reservation_id in (' + hold + ')',
        stock_reservation_allocations: 'reservation_id in (' + hold + ')',
        stock_reservation_events: 'reservation_id in (' + hold + ')',
        audit_logs: "entity_type='order' and entity_id=" + target,
      }),
};
run(['createdb', '-U', 'supabase_admin', '-T', 'template0', clone]);
try {
  const schema = (section) =>
    run([
      'pg_dump',
      '-U',
      'supabase_admin',
      '-d',
      'postgres',
      '-s',
      '-n',
      'public',
      '-n',
      'auth',
      '-n',
      'storage',
      '--section=' + section,
    ]);
  sql(
    clone,
    'create schema extensions; create extension if not exists pgcrypto with schema extensions; create extension if not exists "uuid-ossp" with schema extensions; drop schema public;',
  );
  sql(clone, schema('pre-data'));
  sql(
    clone,
    `insert into auth.users(id,email) values (${actor},'recovered@example.test');`,
  );
  const counts = {};
  const columns = JSON.parse(
    sql(
      'postgres',
      `select json_object_agg(relname,cols) from (select c.relname,string_agg(quote_ident(a.attname),',' order by a.attnum) cols from pg_attribute a join pg_class c on c.oid=a.attrelid where c.relnamespace='public'::regnamespace and a.attnum>0 and not a.attisdropped and a.attgenerated='' group by c.relname) t`,
    ),
  );
  const imports = [];
  for (const [table, where] of Object.entries(data)) {
    const cols = columns[table];
    const bytes = sql(
      'postgres',
      `copy (select ${cols} from public.${table} where ${where}) to stdout`,
    );
    counts[table] = bytes.toString().split('\n').length - 1;
    if (!counts[table]) throw Error('Empty recovery scope ' + table);
    imports.push(
      `copy public.${table}(${cols}) from stdin;\n${bytes.toString()}\\.\n`,
    );
  }
  sql(clone, imports.join(''));
  sql(clone, schema('post-data'));
  function interrupt(statement) {
    const result = spawnSync(
      'docker',
      [
        'exec',
        '-i',
        'supabase_db_meloura',
        'psql',
        '-X',
        '-qAt',
        '-U',
        'supabase_admin',
        '-d',
        clone,
        '-v',
        'ON_ERROR_STOP=1',
      ],
      {
        input:
          'begin;' +
          statement +
          ';select pg_terminate_backend(pg_backend_pid());',
      },
    );
    if (
      result.status === 0 ||
      !result.stderr
        .toString()
        .includes('terminating connection due to administrator command')
    )
      throw Error(
        'Unexpected interruption ' + result.stderr.toString().split('\n')[0],
      );
  }
  function check(condition) {
    if (
      sql(clone, 'select ' + condition)
        .toString()
        .trim() !== 't'
    )
      throw Error('Recovery invariant failed ' + condition);
  }
  if (draft) {
    const operation = randomUUID();
    const confirm = `select public.guest_checkout_command(c.guest_scope_hash,jsonb_build_object('action','confirm','checkoutId',k.id,'version',${Number(sql(clone, 'select version from public.guest_checkouts'))},'operationId','${operation}','acknowledgeSimulation',true),gen_random_uuid()) from public.guest_checkouts k join public.carts c on c.id=k.cart_id`;
    interrupt(confirm);
    check(
      '(select count(*)=0 from public.stock_reservations) and (select count(*)=0 from public.stock_reservation_allocations) and (select sum(held_pieces)=0 from public.inventory_pools)',
    );
    interrupt(confirm + ';commit');
    sql(clone, confirm);
    check(
      '(select count(*)=1 from public.stock_reservations) and (select sum(held_pieces)=18 from public.inventory_pools)',
    );
    const create = `select public.guest_local_order(c.guest_scope_hash,jsonb_build_object('action','create','checkoutId',k.id,'version',${Number(sql(clone, 'select version from public.guest_checkouts'))},'operationId','${randomUUID()}'),gen_random_uuid()) from public.guest_checkouts k join public.carts c on c.id=k.cart_id`;
    interrupt(create);
    check(
      "(select count(*)=0 from public.orders) and (select count(*)=0 from public.order_items) and (select status='reserved' from public.guest_checkouts)",
    );
    interrupt(create + ';commit');
    sql(clone, create);
    check(
      "(select count(*)=1 from public.orders) and (select count(*)=3 from public.order_items) and (select status='converted' from public.guest_checkouts)",
    );
    if (process.env.MELOURA_M412_HANDLER === '1') {
      // Kill only this child. A dispatched SQL request can survive its caller.
      async function launch(phase) {
        const child = spawn(
          process.execPath,
          ['scripts/qa-scheduled-child.mjs', clone, phase],
          { stdio: 'ignore', timeout: 12000 },
        );
        const ended = new Promise((resolve) =>
          child.once('exit', (code, signal) => resolve(signal ?? code)),
        );
        if (phase === 'during') {
          const until = Date.now() + 8000;
          while (
            sql(
              clone,
              "select exists(select from pg_stat_activity where datname=current_database() and wait_event='PgSleep' and query like 'select public.process_reservation_expiry%')",
            )
              .toString()
              .trim() !== 't'
          ) {
            if (Date.now() > until) throw Error('Claim not observed');
            await new Promise((resolve) => globalThis.setTimeout(resolve, 50));
          }
          child.kill('SIGKILL');
        }
        if ((await ended) !== (phase === 'restart' ? 0 : 'SIGKILL'))
          throw Error('Unexpected scheduled exit ' + phase);
      }
      sql(
        clone,
        "update public.stock_reservations set created_at=now()-interval '16 minutes',expires_at=now()-interval '1 minute';",
      );
      await launch('before');
      check('(select count(*)=0 from public.reservation_processor_runs)');
      sql(
        clone,
        `create function public.pause_claim() returns trigger language plpgsql as $$ begin perform pg_sleep(1);return new;end $$;
      create trigger pause_claim before update on public.stock_reservations for each row execute function public.pause_claim();`,
      );
      await launch('during');
      // DDL waits for the interrupted caller's database transaction to finish.
      sql(clone, 'drop trigger pause_claim on public.stock_reservations;');
      await launch('after');
      await launch('restart');
      check(
        "(select count(*)=3 and sum(released)=1 from public.reservation_processor_runs) and (select sum(held_pieces)=0 from public.inventory_pools) and (select status='expired' from public.orders) and (select count(*)=1 from public.stock_reservation_events where operation='expire')",
      );
      process.stdout.write(
        'Scheduled child termination and restart verified\n',
      );
    }
    process.stdout.write('Interrupted checkout and order verified\n');
  } else {
    const verified = sql(
      clone,
      `select (public.local_order_view(${target},false)->>'subtotalPaise')::int=49800 and
 (select sum(pieces) from public.stock_reservation_allocations)=18 and
 (select sum(held_pieces) from public.inventory_pools)=18 and
 (select bool_and((public.inventory_integrity(product_id)->>'consistent')::boolean) from public.inventory_pools)
 and not has_function_privilege('anon','public.local_order_cancel(uuid,integer,uuid,uuid,uuid)','execute')
 and (select relrowsecurity from pg_class where oid='public.orders'::regclass);`,
    )
      .toString()
      .trim();
    if (verified !== 't') throw Error('Restored state mismatch');
    process.stdout.write(
      'Disposable recovery ' +
        JSON.stringify(counts) +
        ' ' +
        Math.round(globalThis.performance.now() - start) +
        ' ms\n',
    );
    const cancel = `public.local_order_cancel(${target},${Number(sql(clone, 'select version from public.orders'))},'${randomUUID()}',${actor},gen_random_uuid())`;
    const add = `public.inventory_pool_command(${actor},(select product_id from public.inventory_pools order by product_id limit 1),'add',1,-1,${Number(sql(clone, 'select version from public.inventory_pools order by product_id limit 1'))},'Synthetic count','${randomUUID()}','m412')`;
    // Serialize real requests behind the same lock used in the business RPC.
    for (const cmd of [cancel, add]) {
      const revoker = spawn(
        'docker',
        [
          'exec',
          '-i',
          'supabase_db_meloura',
          'psql',
          '-X',
          '-qAt',
          '-U',
          'supabase_admin',
          '-d',
          clone,
          '-v',
          'ON_ERROR_STOP=1',
        ],
        { stdio: ['pipe', 'pipe', 'ignore'] },
      );
      const done = new Promise((resolve) => revoker.once('close', resolve));
      revoker.stdin.end(`begin;
      set local statement_timeout='10s';
      select pg_advisory_xact_lock(2491601);
      select 'locked';
      do $$ begin
      while not exists(select from pg_locks where locktype='advisory' and objid=2491601 and not granted and database=(select oid from pg_database where datname=current_database())) loop
        perform pg_sleep(0.02);
      end loop;
      update public.staff_members set active=false;
      end $$;
      commit;`);
      let output = '';
      for await (const bytes of revoker.stdout) {
        output += bytes.toString();
        if (output.includes('locked')) {
          sql(
            clone,
            `do $$ begin perform ${cmd};raise exception 'Revocation failed'; exception when insufficient_privilege then null; end $$;`,
          );
          break;
        }
      }
      if ((await done) !== 0 || !output.includes('locked'))
        throw Error('Revocation did not observe blocked command');
      check('(select not active from public.staff_members)');
      sql(clone, 'update public.staff_members set active=true');
    }
    interrupt('select ' + add);
    check('(select count(*)=3 from public.inventory_movements)');
    interrupt('select ' + add + ';commit');
    sql(clone, 'select ' + add);
    check('(select count(*)=4 from public.inventory_movements)');
    const expire =
      "update public.stock_reservations set created_at=now()-interval '16 minutes',expires_at=now()-interval '1 minute';";
    const processBatch =
      'public.process_reservation_expiry(gen_random_uuid(),1)';
    interrupt(
      expire +
        `create function public.stop_claim() returns trigger language plpgsql security definer set search_path=pg_catalog as $$ begin perform pg_terminate_backend(pg_backend_pid()); perform pg_sleep(1); return new; end $$;
 create trigger stop_claim before update on public.stock_reservations for each row execute function public.stop_claim();
 do $$ declare r jsonb; begin r:=${processBatch}; raise exception 'expected interruption examined % released % failed %',r->>'examined',r->>'released',r->>'failed';end $$`,
    );
    check(
      "(select status='active' from public.stock_reservations) and (select sum(held_pieces)=18 from public.inventory_pools)",
    );
    sql(
      clone,
      `begin;${expire}select 1/((${processBatch}->>'released')::int);rollback;`,
    );
    // Drain a bounded mixed backlog without releasing an orphan's stock.
    sql(
      clone,
      `begin;
      do $$ declare
        pack public.product_variants%rowtype;
        outcome jsonb;
      begin
        select * into strict pack from public.product_variants where piece_count=2;
        perform public.inventory_pool_command(${actor},pack.product_id,'add',8,-1,
          (select version from public.inventory_pools where product_id=pack.product_id),'Synthetic backlog',gen_random_uuid(),'m412');
        for i in 1..4 loop
          perform public.shared_stock_reservation_create(gen_random_uuid(),gen_random_uuid(),
            jsonb_build_array(jsonb_build_object('variant_id',pack.id,'quantity',1,'expected_paise',pack.price_paise)),gen_random_uuid());
        end loop;
        update public.stock_reservations set created_at=now()-interval '16 minutes',
          expires_at=now()-case when order_id is null then interval '1 minute' else interval '2 minutes' end;
        for i in 1..4 loop
          outcome:=public.process_reservation_expiry(gen_random_uuid(),2);
          if (outcome->>'examined')::int<>greatest(0,least(2,7-2*i)) or
             (outcome->>'failed')::int<>0 or
             (outcome->>'released')::int<>(case when i=1 then 1 else 0 end)
          then raise exception 'Unexpected mixed expiry outcome'; end if;
        end loop;
        if (select count(*) from public.reservation_processor_issues where state='review')<>4
         or (select count(*) from public.stock_reservations where status='active' and reconciliation_required)<>4
         or (select sum(held_pieces) from public.inventory_pools)<>8
         or (select status from public.orders)<>'expired'
         or (select status from public.guest_checkouts)<>'expired'
        then raise exception 'Backlog conservation failed'; end if;
      end $$;rollback;`,
    );
    interrupt('select ' + cancel);
    check(
      "(select status='draft' from public.orders) and (select sum(held_pieces)=18 from public.inventory_pools)",
    );
    interrupt('select ' + cancel + ';commit');
    sql(clone, 'select ' + cancel);
    check(
      "(select count(*)=1 from public.order_status_history where to_status='cancelled') and (select sum(held_pieces)=0 from public.inventory_pools)",
    );
    process.stdout.write(
      'Interrupted inventory, processor, cancellation and revocation verified\n',
    );
  }
} finally {
  run(['dropdb', '-U', 'supabase_admin', clone]);
}
