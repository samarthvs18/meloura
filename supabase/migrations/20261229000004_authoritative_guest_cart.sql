begin;
alter table public.carts add column version integer not null default 1 check(version>0),
  add column currency text not null default 'INR' check(currency='INR'),
  add column legacy_imported boolean not null default false;
alter table public.cart_items add column acknowledged_paise bigint
  check(acknowledged_paise between 1 and 9007199254740991),
  add column created_at timestamptz not null default now();
create unique index cart_active_guest on public.carts(guest_scope_hash)
  where guest_scope_hash is not null and status='active';

create table public.cart_command_receipts (
  cart_id uuid not null references public.carts(id) on delete cascade,
  operation_id uuid not null,
  command jsonb not null,
  created_at timestamptz not null default clock_timestamp(),
  primary key(cart_id,operation_id)
);
alter table public.cart_command_receipts enable row level security;
revoke all on public.cart_command_receipts from public,anon,authenticated,service_role;

create function public.guest_cart_view(scope_hash text)
returns jsonb language sql stable security definer set search_path='' as $$
  with owned as (
    select * from public.carts where guest_scope_hash=scope_hash and profile_id is null
      and status='active' and expires_at>statement_timestamp()
  ), lines as (
    select ci.variant_id, ci.quantity, ci.acknowledged_paise,
      case when p.status='published' then p.id end as product_id,
      case when p.status='published' then p.name end as product_name,
      case when p.status='published' then p.slug end as slug,
      v.piece_count as pieces,
      case when p.status='published' then (
        select a.id from public.product_images m join public.media_assets a on a.id=m.media_asset_id
        where m.product_id=p.id and m.variant_id is null and m.published
          and m.archived_at is null and a.state='attached'
        order by m.is_primary desc,m.sort_order,m.id limit 1
      ) end as image_asset_id,
      case when p.status='published' and v.active and v.archived_at is null and v.price_paise>0
        then v.price_paise end as price,
      case when public.catalogue_variant_state(p,v,i)='available'
        and (b.product_id is not null or ci.quantity<=i.on_hand-i.reserved)
        then true else false end as eligible
    from owned c join public.cart_items ci on ci.cart_id=c.id
    join public.product_variants v on v.id=ci.variant_id
    join public.products p on p.id=v.product_id
    left join public.inventory i on i.variant_id=v.id
    left join public.inventory_pools b on b.product_id=p.id
  ), totals as (
    select coalesce(jsonb_agg(jsonb_build_object(
      'variantId',variant_id,'quantity',quantity,'acknowledgedPaise',acknowledged_paise,
      'productId',product_id,'name',product_name,'slug',slug,'pieces',pieces,
      'pricePaise',price,'available',eligible,'imageAssetId',image_asset_id
    ) order by variant_id),'[]'::jsonb) as items,
    coalesce(sum(quantity),0) as packs,
    coalesce(sum(quantity::bigint*pieces),0) as pieces_total,
    coalesce(sum(quantity::numeric*price) filter(where eligible),0) as subtotal,
    count(*) filter(where not eligible) as unavailable,
    count(*) filter(where price is not null and price is distinct from acknowledged_paise) as changed,
    coalesce(jsonb_agg(jsonb_build_object('variantId',variant_id,'quantity',quantity) order by variant_id),'[]'::jsonb) as demands,
    coalesce(jsonb_agg(jsonb_build_array(variant_id,price) order by variant_id)
      filter(where price is not null),'[]'::jsonb)::text as review
    from lines
  ), checks as (
    select *, public.catalogue_shared_stock_shortage(demands) as shortage from totals
  )
  select jsonb_build_object('id',c.id,'version',c.version,'expiresAt',c.expires_at,'currency',c.currency,
    'items',t.items,'packCount',t.packs,'pieceCount',t.pieces_total,
    'subtotalPaise',case when t.subtotal<=9007199254740991 then t.subtotal end,
    'shortage',t.shortage,'review',t.review,
    'ready',t.packs>0 and t.unavailable=0 and t.changed=0 and not t.shortage and t.subtotal<=9007199254740991)
  from owned c cross join checks t;
$$;

create function public.guest_cart_command(scope_hash text, command jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  cart public.carts%rowtype;
  saved public.cart_command_receipts%rowtype;
  action text:=command->>'action';
  event uuid:=(command->>'operationId')::uuid;
  expected integer:=(command->>'version')::integer;
  expected_cart uuid:=(command->>'cartId')::uuid;
  target uuid:=(command->>'variantId')::uuid;
  units integer:=(command->>'quantity')::int;
  old_quantity integer;
  unit_price bigint;
  result jsonb;
  import_lines jsonb;
begin
  if scope_hash is null or scope_hash !~ '^[0-9a-f]{64}$' or event is null
    or action is null or action not in ('add','set','remove','clear','acknowledge','import')
    or expected is null or expected<0 then raise exception 'Invalid cart command' using errcode='22023'; end if;
  -- Shared with catalogue, pricing and reservation writes. No pool balance or
  -- reservation is changed. Uses the same order before locking the owned cart.
  perform pg_catalog.pg_advisory_xact_lock(2491601);
  select r.* into saved from public.cart_command_receipts r join public.carts c on c.id=r.cart_id
    where c.guest_scope_hash=scope_hash and c.profile_id is null and r.operation_id=event
    order by r.created_at desc limit 1;
  if found then
    if saved.command is distinct from command then raise exception 'Cart key conflict' using errcode='40001'; end if;
    return public.guest_cart_view(scope_hash);
  end if;
  update public.carts set status='expired' where guest_scope_hash=scope_hash and status='active'
    and expires_at<=clock_timestamp();
  select * into cart from public.carts where guest_scope_hash=scope_hash and profile_id is null
    and status='active' for update;
  if coalesce(cart.version,0)<>expected or cart.id is distinct from expected_cart
    then raise exception 'Cart changed' using errcode='40001'; end if;
  if cart.id is null then
    if action not in ('add','import') then return null; end if;
    insert into public.carts(guest_scope_hash,expires_at,version)
      values(scope_hash,clock_timestamp()+interval '30 days',1) returning * into cart;
  end if;

  if action in ('add','set') then
    if target is null or units is null or units not between 1 and 99 then
      raise exception 'Invalid cart quantity' using errcode='22023'; end if;
    select ci.quantity into old_quantity from public.cart_items ci where ci.cart_id=cart.id and ci.variant_id=target;
    if action='set' and old_quantity is null then raise exception 'Cart line unavailable' using errcode='P0002'; end if;
    if action='add' or units>old_quantity then
      select v.price_paise into unit_price from public.product_variants v
        join public.products p on p.id=v.product_id
        left join public.inventory i on i.variant_id=v.id
        where v.id=target and public.catalogue_variant_state(p,v,i)='available';
      if unit_price is null then raise exception 'Product unavailable' using errcode='23514'; end if;
      if action='add' and unit_price is distinct from (command->>'pricePaise')::bigint
        then raise exception 'Price changed' using errcode='40001'; end if;
    end if;
    if action='add' then units:=units+coalesce(old_quantity,0); end if;
    if units>99 or (old_quantity is null and (select count(*) from public.cart_items ci where ci.cart_id=cart.id)>=20)
      then raise exception 'Cart limit exceeded' using errcode='23514'; end if;
    insert into public.cart_items(cart_id,variant_id,quantity,acknowledged_paise)
      values(cart.id,target,units,unit_price)
      on conflict(cart_id,variant_id) do update set quantity=excluded.quantity,updated_at=clock_timestamp();
    if action='add' or units>old_quantity then
      result:=public.guest_cart_view(scope_hash);
      if (result->>'shortage')::boolean or result->>'subtotalPaise' is null or exists(
        select 1 from jsonb_array_elements(result->'items') item
        where item->>'variantId'=target::text and not (item->>'available')::boolean
      ) then raise exception 'Cart stock limit' using errcode='23514'; end if;
    end if;
  elsif action='remove' then
    delete from public.cart_items ci where ci.cart_id=cart.id and ci.variant_id=target;
    if not found then raise exception 'Cart line unavailable' using errcode='P0002'; end if;
  elsif action='clear' then
    delete from public.cart_items ci where ci.cart_id=cart.id;
  elsif action='acknowledge' then
    result:=public.guest_cart_view(scope_hash);
    if result->>'review' is distinct from command->>'review'
      then raise exception 'Prices changed again' using errcode='40001'; end if;
    update public.cart_items ci set acknowledged_paise=(item->>'pricePaise')::bigint,updated_at=clock_timestamp()
      from jsonb_array_elements(result->'items') item
      where ci.cart_id=cart.id and ci.variant_id=(item->>'variantId')::uuid and item->>'pricePaise' is not null;
  elsif action='import' then
    if cart.legacy_imported or exists(select 1 from public.cart_items ci where ci.cart_id=cart.id)
      then raise exception 'Cart already contains selections' using errcode='40001'; end if;
    import_lines:=command->'items';
    if jsonb_typeof(import_lines) is distinct from 'array'
      then raise exception 'Invalid saved selections' using errcode='22023'; end if;
    if jsonb_array_length(import_lines) not between 1 and 20 or exists(
      select 1 from jsonb_to_recordset(import_lines) l("variantId" uuid,quantity integer)
      left join public.product_variants v on v.id=l."variantId"
      left join public.products p on p.id=v.product_id
      where v.id is null or p.status<>'published' or l.quantity is null or l.quantity not between 1 and 99
    ) then raise exception 'Invalid saved selections' using errcode='23514'; end if;
    insert into public.cart_items(cart_id,variant_id,quantity)
      select cart.id,l."variantId",l.quantity
      from jsonb_to_recordset(import_lines) l("variantId" uuid,quantity integer);
    update public.carts set legacy_imported=true where id=cart.id;
  end if;
  if (select count(*) from public.cart_command_receipts r where r.cart_id=cart.id)>=2000
    then raise exception 'Cart operation limit' using errcode='23514'; end if;
  insert into public.cart_command_receipts(cart_id,operation_id,command) values(cart.id,event,command);
  update public.carts set version=version+1,updated_at=clock_timestamp() where id=cart.id;
  return public.guest_cart_view(scope_hash);
end;
$$;
revoke all on function public.guest_cart_view(text),public.guest_cart_command(text,jsonb)
  from public,anon,authenticated;
grant execute on function public.guest_cart_view(text),public.guest_cart_command(text,jsonb) to service_role;
commit;
