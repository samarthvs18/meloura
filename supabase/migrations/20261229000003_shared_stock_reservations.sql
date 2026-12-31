begin;

alter table public.inventory_pools
  add column held_pieces integer not null default 0 check (held_pieces between 0 and on_hand);

alter table public.stock_reservations
  alter column variant_id drop not null,
  alter column order_id drop not null,
  alter column qty drop not null,
  add column checkout_scope uuid,
  add column request_key uuid,
  add column request_lines jsonb,
  add column version integer not null default 1 check (version > 0),
  add column updated_at timestamptz not null default clock_timestamp(),
  add column reconciliation_required boolean not null default false,
  add constraint stock_reservation_shape check (
    (checkout_scope is null and request_key is null and request_lines is null
     and variant_id is not null and order_id is not null and qty is not null)
    or
    (checkout_scope is not null and request_key is not null and request_lines is not null
     and variant_id is null and qty is null and capacity_id is null)
  );
create unique index shared_stock_request_key on public.stock_reservations(checkout_scope,request_key);
create unique index shared_stock_active_checkout on public.stock_reservations(checkout_scope)
  where checkout_scope is not null and status='active';
create index shared_stock_admin_order on public.stock_reservations(created_at desc,id desc)
  where checkout_scope is not null;
revoke insert, update, delete, truncate on public.stock_reservations from service_role;

create table public.stock_reservation_lines (
  reservation_id uuid not null references public.stock_reservations(id) on delete restrict,
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  product_id uuid not null references public.products(id) on delete restrict,
  product_name text not null,
  pack_pieces integer not null check(pack_pieces>0),
  pack_quantity integer not null check(pack_quantity between 1 and 99),
  unit_paise bigint not null check(unit_paise between 1 and 9007199254740991),
  subtotal_paise bigint not null check(subtotal_paise between 1 and 9007199254740991
    and subtotal_paise=unit_paise::numeric*pack_quantity),
  variant_version timestamptz not null,
  currency text not null default 'INR' check(currency='INR'),
  primary key(reservation_id,variant_id)
);
create table public.stock_reservation_allocations (
  reservation_id uuid not null references public.stock_reservations(id) on delete restrict,
  pool_product_id uuid not null references public.inventory_pools(product_id) on delete restrict,
  pieces integer not null check(pieces>0),
  primary key(reservation_id,pool_product_id)
);
create index stock_reservation_allocations_pool on public.stock_reservation_allocations(pool_product_id,reservation_id);

create table public.stock_reservation_events (
  id uuid primary key default gen_random_uuid(),
  reservation_id uuid not null references public.stock_reservations(id) on delete restrict,
  operation_key uuid not null,
  operation text not null check(operation in ('create','release','expire','commit','flag')),
  reason text not null check(length(reason) between 1 and 240),
  correlation_id uuid not null,
  created_at timestamptz not null default clock_timestamp(),
  receipt jsonb not null,
  unique(reservation_id,operation_key)
);
create index stock_reservation_events_history on public.stock_reservation_events(reservation_id,created_at,id);
alter table public.inventory_movements add column reservation_id uuid
  references public.stock_reservations(id) on delete restrict;
alter table public.inventory_movements drop constraint inventory_movements_movement_type_check,
  add constraint inventory_movements_movement_type_check check (movement_type in
    ('production','restock','positive_adjustment','negative_adjustment','damage','wastage','expiry','count_correction','reversal','reservation_commit'));

alter table public.stock_reservation_lines enable row level security;
alter table public.stock_reservation_allocations enable row level security;
alter table public.stock_reservation_events enable row level security;
revoke all on public.stock_reservation_lines,public.stock_reservation_allocations,public.stock_reservation_events
  from public,anon,authenticated,service_role;
grant select on public.stock_reservation_lines,public.stock_reservation_allocations,public.stock_reservation_events to service_role;

create function public.shared_stock_reservation_create(
  trusted_checkout uuid, operation_key uuid, lines jsonb, correlation uuid, ttl_seconds integer default 900
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  normalized jsonb;
  item record;
  demand record;
  pool public.inventory_pools%rowtype;
  reservation public.stock_reservations%rowtype;
  receipt jsonb;
  stamp timestamptz;
begin
  if trusted_checkout is null or operation_key is null or correlation is null or ttl_seconds is null or ttl_seconds not between 60 and 1800
    or jsonb_typeof(lines) is distinct from 'array' then
    raise exception 'Invalid reservation request' using errcode='22023';
  end if;
  if jsonb_array_length(lines) not between 1 and 20 then
    raise exception 'Invalid reservation size' using errcode='22023';
  end if;
  select jsonb_agg(to_jsonb(line) order by line.variant_id) into normalized
  from jsonb_to_recordset(lines) line(variant_id uuid,quantity int,expected_paise bigint);
  if exists(select 1 from jsonb_to_recordset(normalized) l(variant_id uuid,quantity int,expected_paise bigint)
    where l.variant_id is null or l.quantity is null or l.quantity not between 1 and 99
    or l.expected_paise is null or l.expected_paise not between 1 and 9007199254740991)
    or (select count(distinct value->>'variant_id') from jsonb_array_elements(normalized))<>jsonb_array_length(normalized)
  then raise exception 'Invalid reservation lines' using errcode='22023'; end if;

  perform pg_catalog.pg_advisory_xact_lock(2491601);
  select * into reservation from public.stock_reservations
    where checkout_scope=trusted_checkout and request_key=operation_key for update;
  if found then
    if reservation.request_lines is distinct from normalized then
      raise exception 'Reservation key conflict' using errcode='40001';
    end if;
    return (select e.receipt from public.stock_reservation_events e
      where e.reservation_id=reservation.id and e.operation='create');
  end if;
  if exists(select 1 from public.stock_reservations where checkout_scope=trusted_checkout and status='active')
    then raise exception 'Checkout already has a hold' using errcode='40001'; end if;

  perform 1 from public.products p where p.id in (
    select v.product_id from public.product_variants v
    join jsonb_to_recordset(normalized) l(variant_id uuid) on l.variant_id=v.id
  ) order by p.id for update;
  perform 1 from public.product_variants v
    join jsonb_to_recordset(normalized) l(variant_id uuid) on l.variant_id=v.id
    order by v.id for update of v;
  if (select sum(l.quantity::numeric*l.expected_paise)
      from jsonb_to_recordset(normalized) l(quantity integer,expected_paise bigint))>9007199254740991
    then raise exception 'Reservation subtotal out of range' using errcode='23514'; end if;
  for item in
    select l.variant_id,l.quantity,l.expected_paise,v.price_paise,v.piece_count,p.id as product,
      (select public.catalogue_variant_state(p,v,null::public.inventory)) as eligibility
    from jsonb_to_recordset(normalized) l(variant_id uuid,quantity int,expected_paise bigint)
    left join public.product_variants v on v.id=l.variant_id
    left join public.products p on p.id=v.product_id
    order by l.variant_id
  loop
    if item.product is null then raise exception 'Variant unavailable' using errcode='P0002'; end if;
    if item.price_paise is distinct from item.expected_paise then raise exception 'Price changed' using errcode='40001'; end if;
    if item.eligibility is distinct from 'available' or item.price_paise::numeric*item.quantity>9007199254740991
      then raise exception 'Stock or catalogue unavailable' using errcode='23514'; end if;
  end loop;

  for demand in
    select v.product_id, sum(l.quantity::bigint*v.piece_count) as pieces
    from jsonb_to_recordset(normalized) l(variant_id uuid,quantity int)
    join public.product_variants v on v.id=l.variant_id group by v.product_id order by v.product_id
  loop
    select * into pool from public.inventory_pools where product_id=demand.product_id for update;
    if not found or pool.reconciliation_required or demand.pieces>pool.on_hand-pool.held_pieces
      or not coalesce((public.inventory_integrity(demand.product_id)->>'consistent')::boolean,false)
    then raise exception 'Insufficient shared stock' using errcode='23514'; end if;
  end loop;
  stamp:=clock_timestamp();
  insert into public.stock_reservations(checkout_scope,request_key,request_lines,created_at,expires_at,updated_at)
    values(trusted_checkout,operation_key,normalized,stamp,stamp+make_interval(secs=>ttl_seconds),stamp)
    returning * into reservation;

  insert into public.stock_reservation_lines(reservation_id,variant_id,product_id,product_name,pack_pieces,
    pack_quantity,unit_paise,subtotal_paise,variant_version)
    select reservation.id,v.id,p.id,p.name,v.piece_count,l.quantity,v.price_paise,v.price_paise*l.quantity,v.updated_at
    from jsonb_to_recordset(normalized) l(variant_id uuid,quantity int)
    join public.product_variants v on v.id=l.variant_id join public.products p on p.id=v.product_id;
  insert into public.stock_reservation_allocations(reservation_id,pool_product_id,pieces)
    select reservation.id,product_id,sum(pack_quantity::bigint*pack_pieces)::integer
    from public.stock_reservation_lines where reservation_id=reservation.id group by product_id;

  update public.inventory_pools b set held_pieces=b.held_pieces+a.pieces
    from public.stock_reservation_allocations a where a.reservation_id=reservation.id and a.pool_product_id=b.product_id;
  receipt:=jsonb_build_object('id',reservation.id,'status',reservation.status,'expiresAt',reservation.expires_at,'version',reservation.version);
  insert into public.stock_reservation_events(reservation_id,operation_key,operation,reason,correlation_id,receipt)
    values(reservation.id,operation_key,'create','Trusted checkout hold',correlation,receipt);
  return receipt;
end;
$$;
revoke all on function public.shared_stock_reservation_create(uuid,uuid,jsonb,uuid,integer) from public,anon,authenticated;
grant execute on function public.shared_stock_reservation_create(uuid,uuid,jsonb,uuid,integer) to service_role;

create function public.shared_stock_reservation_transition(
  trusted_checkout uuid, target uuid, event_key uuid, action text, evidence text, correlation uuid
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  reservation public.stock_reservations%rowtype;
  entry public.stock_reservation_events%rowtype;
  allocation record;
  saved public.inventory_pools%rowtype;
  snapshot jsonb;
  receipt jsonb;
  stamp timestamptz;
begin
  if trusted_checkout is null or target is null or event_key is null or correlation is null or evidence is null
    or length(btrim(evidence)) not between 1 and 240 or action is null or action not in ('release','expire','commit','flag')
    then raise exception 'Invalid reservation transition' using errcode='22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(2491601);
  select * into reservation from public.stock_reservations
    where id=target and checkout_scope=trusted_checkout for update;
  if not found then raise exception 'Reservation unavailable' using errcode='P0002'; end if;
  select * into entry from public.stock_reservation_events e where e.reservation_id=target and e.operation_key=event_key;
  if found then
    if entry.operation<>action or entry.reason<>btrim(evidence)
      then raise exception 'Transition key conflict' using errcode='40001'; end if;
    return entry.receipt;
  end if;
  if action<>'flag' then
    perform 1 from public.inventory_pools p join public.stock_reservation_allocations a
      on a.pool_product_id=p.product_id where a.reservation_id=target order by p.product_id for update of p;
  end if;
  stamp:=clock_timestamp();
  if action='flag' then
    update public.stock_reservations set reconciliation_required=true,version=version+1,updated_at=stamp
      where id=target returning * into reservation;
  else
    if reservation.status<>'active' or reservation.reconciliation_required or reservation.order_id is not null
      or (action='expire' and reservation.expires_at>stamp)
      or (action='commit' and reservation.expires_at<=stamp)
      then raise exception 'Transition unavailable' using errcode='40001'; end if;
    for allocation in select a.pool_product_id,a.pieces from public.stock_reservation_allocations a
      where a.reservation_id=target order by a.pool_product_id
    loop
      if action='commit' and not coalesce((public.inventory_integrity(allocation.pool_product_id)->>'consistent')::boolean,false)
        then raise exception 'Stock requires reconciliation' using errcode='23514'; end if;
      update public.inventory_pools set
        held_pieces=held_pieces-allocation.pieces,
        on_hand=on_hand-case when action='commit' then allocation.pieces else 0 end,
        version=version+case when action='commit' then 1 else 0 end,
        updated_at=stamp
        where product_id=allocation.pool_product_id and held_pieces>=allocation.pieces
          and (action<>'commit' or not reconciliation_required)
        returning * into saved;
      if not found then raise exception 'Allocation inconsistent' using errcode='23514'; end if;
      if action='commit' then
        snapshot:=to_jsonb(saved)-'reconciliation_required'-'held_pieces';
        insert into public.inventory_movements(pool_product_id,pool_operation,movement_type,delta_on_hand,
          delta_reserved,reason,event_key,command,receipt,correlation_id,reservation_id)
          values(saved.product_id,'reduce','reservation_commit',-allocation.pieces,0,'Trusted reservation commitment',
            'reservation:'||target||':'||saved.product_id,jsonb_build_object('reservation',target),snapshot,correlation::text,target);
      end if;
    end loop;
    update public.stock_reservations set status=case action when 'release' then 'released'
      when 'expire' then 'expired' else 'committed' end,version=version+1,updated_at=stamp
      where id=target returning * into reservation;
  end if;
  receipt:=jsonb_build_object('id',reservation.id,'status',reservation.status,'expiresAt',reservation.expires_at,
    'version',reservation.version,'reconciliationRequired',reservation.reconciliation_required);
  insert into public.stock_reservation_events(reservation_id,operation_key,operation,reason,correlation_id,receipt)
    values(target,event_key,action,btrim(evidence),correlation,receipt);
  return receipt;
end;
$$;
revoke all on function public.shared_stock_reservation_transition(uuid,uuid,uuid,text,text,uuid) from public,anon,authenticated;
grant execute on function public.shared_stock_reservation_transition(uuid,uuid,uuid,text,text,uuid) to service_role;

create or replace function public.catalogue_readiness(kind text, target uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  p public.products%rowtype;
  c public.collections%rowtype;
  blockers text[] := array[]::text[];
  warnings text[] := array[]::text[];
begin
  if kind='products' then
    select * into p from public.products where id=target;
    if not found then raise exception 'Product unavailable' using errcode='P0002'; end if;
    if coalesce(btrim(p.description),'')='' then blockers:=array_append(blockers,'description'); end if;
    if not exists(select 1 from unnest(p.ingredients) value where btrim(value)<>'') then blockers:=array_append(blockers,'ingredients'); end if;
    if not exists(select 1 from unnest(p.allergens) value where btrim(value)<>'') then blockers:=array_append(blockers,'allergens'); end if;
    if p.shelf_life_days is null or coalesce(btrim(p.storage_instructions),'')='' then blockers:=array_append(blockers,'storage'); end if;
    if coalesce(btrim(p.packaging),'')='' then blockers:=array_append(blockers,'packaging'); end if;
    if coalesce(btrim(p.alcohol_content),'')='' then blockers:=array_append(blockers,'alcohol'); end if;
    if not exists(select 1 from public.product_variants v where v.product_id=p.id and v.active and v.archived_at is null and v.price_paise>0) then blockers:=array_append(blockers,'active_pack'); end if;
    if exists(select 1 from public.product_variants v where v.product_id=p.id and v.active and v.archived_at is null
        and (v.net_weight_g is null or v.packaged_weight_g is null or v.width_mm is null or v.height_mm is null or v.length_mm is null))
      then blockers:=array_append(blockers,'pack_dimensions'); end if;
    if not exists(select 1 from public.product_images i join public.media_assets a on a.id=i.media_asset_id
      where i.product_id=p.id and i.variant_id is null and i.published and i.archived_at is null and a.state='attached' and coalesce(btrim(i.alt_text),'')<>'')
      then blockers:=array_append(blockers,'approved_photo'); end if;
    if coalesce(p.local_enabled,false)=false and coalesce(p.national_enabled,false)=false then warnings:=array_append(warnings,'delivery_channel'); end if;
    if p.sales_suspended then warnings:=array_append(warnings,'sales_paused'); end if;
    if not exists(select 1 from public.product_variants v
      left join public.inventory i on i.variant_id=v.id
      left join public.inventory_pools pool on pool.product_id=v.product_id
      where v.product_id=p.id and v.active and v.archived_at is null
      and v.fulfilment_type='ready_stock' and
      case when pool.product_id is not null then not pool.reconciliation_required and pool.on_hand-pool.held_pieces>=v.piece_count else i.on_hand>i.reserved end)
      then warnings:=array_append(warnings,'no_confirmed_stock'); end if;
    return jsonb_build_object('status',p.status,'updatedAt',p.updated_at,'version',p.version,'suspended',p.sales_suspended,'blockers',blockers,'warnings',warnings);
  elsif kind='collections' then
    select * into c from public.collections where id=target;
    if not found then raise exception 'Collection unavailable' using errcode='P0002'; end if;
    if coalesce(btrim(c.description),'')='' then blockers:=array_append(blockers,'description'); end if;
    if not exists(select 1 from public.collection_cover_assets a where a.collection_id=c.id and a.state='published')
      then warnings:=array_append(warnings,'collection_cover'); end if;
    if not c.informational and not exists(select 1 from public.collection_products m join public.products member_product on member_product.id=m.product_id where m.collection_id=c.id and member_product.status='published')
      then warnings:=array_append(warnings,'empty_collection'); end if;
    return jsonb_build_object('status',c.status,'updatedAt',c.updated_at,'version',null,'suspended',false,'blockers',blockers,'warnings',warnings);
  elsif kind='categories' then
    return (select jsonb_build_object('status',status,'updatedAt',updated_at,'version',null,'suspended',false,'blockers',blockers,'warnings',warnings)
      from public.categories where id=target);
  end if;
  raise exception 'Invalid readiness target' using errcode='22023';
end;
$$;


create or replace function public.inventory_pool_command(
  actor uuid, target uuid, operation text, quantity integer, threshold integer,
  expected integer, reason_text text, event uuid, correlation text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  pool public.inventory_pools%rowtype;
  next_pool public.inventory_pools%rowtype;
  previous public.inventory_movements%rowtype;
  event_text text := 'pool:' || event::text;
  request jsonb;
  result jsonb;
  difference integer;
begin
  quantity := nullif(quantity,-1);
  threshold := nullif(threshold,-1);
  expected := nullif(expected,-1);
  request := jsonb_build_array(actor,target,operation,quantity,threshold,expected,btrim(reason_text));
  perform pg_catalog.pg_advisory_xact_lock(2491601);
  if not exists(select 1 from public.staff_members s where s.user_id=actor and s.active and s.role in ('owner','manager')) then
    raise exception 'Inventory permission denied' using errcode='42501';
  end if;
  if event is null or reason_text is null or length(btrim(reason_text)) not between 1 and 240
    or operation is null or operation not in ('open','add','reduce','threshold')
    or (operation='open' and (quantity is null or quantity<0 or expected is not null))
    or (operation in ('add','reduce') and (quantity is null or quantity<=0 or threshold is not null))
    or (operation='threshold' and quantity is not null) or threshold<0 then
      raise exception 'Invalid inventory operation' using errcode='22023';
  end if;
  perform 1 from public.products where id=target and status<>'archived' for update;
  if not found then raise exception 'Product unavailable' using errcode='P0002'; end if;
  select * into previous from public.inventory_movements where event_key=event_text;
  if found then
    if previous.command is distinct from request then raise exception 'Command conflict' using errcode='40001'; end if;
    return previous.receipt;
  end if;
  select * into pool from public.inventory_pools where product_id=target for update;
  if pool.reconciliation_required or (pool.product_id is not null and
    not coalesce((public.inventory_integrity(target)->>'consistent')::boolean,false))
    then raise exception 'Inventory requires investigation' using errcode='23514'; end if;
  if operation='open' then
    if pool.product_id is not null or exists(
      select 1 from public.product_variants v where v.product_id=target and (
        exists(select 1 from public.inventory i where i.variant_id=v.id)
        or exists(select 1 from public.production_capacity c where c.variant_id=v.id)
        or exists(select 1 from public.stock_reservations r where r.variant_id=v.id)
      )
    ) then raise exception 'Inventory already configured' using errcode='40001'; end if;
    insert into public.inventory_pools(product_id,on_hand,low_stock_threshold)
      values(target,quantity,threshold) returning * into next_pool;
  else
    if pool.product_id is null then raise exception 'Inventory unconfigured' using errcode='P0002'; end if;
    if pool.version is distinct from expected then raise exception 'Stock version conflict' using errcode='40001'; end if;
    if operation='reduce' and quantity>pool.on_hand-pool.held_pieces
      or operation='add' and pool.on_hand::bigint+quantity>2147483647 then
      raise exception 'Invalid resulting stock count' using errcode='23514';
    end if;
    update public.inventory_pools set
      on_hand=on_hand + case operation when 'add' then quantity when 'reduce' then -quantity else 0 end,
      low_stock_threshold=case when operation='threshold' then threshold else low_stock_threshold end,
      version=version+1, updated_at=clock_timestamp()
      where product_id=target returning * into next_pool;
  end if;
  difference:=next_pool.on_hand-coalesce(pool.on_hand,0);
  result:=to_jsonb(next_pool) - 'reconciliation_required' - 'held_pieces';
  insert into public.inventory_movements(pool_product_id,pool_operation,delta_on_hand,delta_reserved,reason,actor_id,event_key,command,receipt)
    values(target,operation,difference,0,btrim(reason_text),actor,event_text,request,result);
  insert into public.audit_logs(actor_id,actor_type,action,entity_type,entity_id,before_data,after_data,request_id)
    values(actor,'staff','inventory_' || operation,'inventory_pool',target,to_jsonb(pool),result,correlation);
  return result;
end;
$$;

create or replace function public.catalogue_variant_state(p public.products,v public.product_variants,i public.inventory)
returns text language sql stable security invoker set search_path='' as $$
  select case
    when p.status<>'published' or not v.active or v.archived_at is not null or coalesce(v.price_paise,0)<=0 then 'unavailable'
    when p.sales_suspended or v.sales_suspended then 'paused'
    when not (coalesce(p.local_enabled,false) or coalesce(p.national_enabled,false))
      or jsonb_array_length(public.catalogue_readiness('products',p.id)->'blockers')>0
      or v.fulfilment_type is distinct from 'ready_stock' then 'unavailable'
    when exists(select 1 from public.inventory_pools pool where pool.product_id=p.id and pool.reconciliation_required) then 'unavailable'
    when exists(select 1 from public.inventory_pools pool where pool.product_id=p.id)
      then case when exists(select 1 from public.inventory_pools pool where pool.product_id=p.id and pool.on_hand-pool.held_pieces>=v.piece_count)
        then 'available' else 'out_of_stock' end
    when i.variant_id is null then 'unavailable'
    when i.on_hand<=i.reserved then 'out_of_stock'
    else 'available'
  end;
$$;



create or replace function public.catalogue_shared_stock_shortage(demands jsonb)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from jsonb_to_recordset(case when jsonb_typeof(demands)='array' then
      case when jsonb_array_length(demands) between 1 and 20 then demands else '[]'::jsonb end
      else '[]'::jsonb end)
      as line("variantId" uuid,quantity integer)
    join public.product_variants v on v.id=line."variantId"
    join public.products p on p.id=v.product_id
    join public.inventory_pools pool on pool.product_id=p.id
    where line.quantity between 1 and 99
      and p.status='published' and v.active and v.archived_at is null
      and v.fulfilment_type='ready_stock'
    group by pool.product_id,pool.on_hand,pool.held_pieces,pool.reconciliation_required
    having sum(line.quantity::bigint*v.piece_count)>pool.on_hand-pool.held_pieces or pool.reconciliation_required
  );
$$;

create or replace function public.inventory_operational_command(actor uuid,target uuid,command jsonb,correlation text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  mode text := command->>'operation';
  event uuid := (command->>'operationId')::uuid;
  version_expected integer := (command->>'version')::integer;
  units integer := (command->>'quantity')::integer;
  notes text := coalesce(btrim(command->>'notes'),'');
  pool public.inventory_pools%rowtype;
  previous public.inventory_movements%rowtype;
  origin public.inventory_movements%rowtype;
  count_record public.inventory_counts%rowtype;
  action text;
  delta bigint;
  snapshot jsonb;
  result jsonb;
  movement uuid;
  flag_event public.audit_logs%rowtype;
begin
  perform pg_catalog.pg_advisory_xact_lock(2491601);
  if not exists(select 1 from public.staff_members s where s.user_id=actor and s.active
      and (s.role='owner' or (s.role='manager' and mode not in ('reverse','flag')))) then
    raise exception 'Inventory permission denied' using errcode='42501';
  end if;
  if event is null or version_expected is null or length(notes)>500 or mode is null then
    raise exception 'Invalid inventory command' using errcode='22023';
  end if;
  perform 1 from public.products where id=target and status<>'archived' for update;
  if not found then raise exception 'Product unavailable' using errcode='P0002'; end if;
  select * into pool from public.inventory_pools where product_id=target for update;
  if not found then raise exception 'Stock unconfigured' using errcode='P0002'; end if;
  select * into count_record from public.inventory_counts where id=event;
  if found then
    if mode<>'count' or count_record.actor_id is distinct from actor or count_record.pool_product_id<>target
      or count_record.counted is distinct from units or count_record.balance_version<>version_expected or count_record.notes<>notes
    then raise exception 'Command key conflict' using errcode='40001'; end if;
    return count_record.receipt;
  end if;
  select * into previous from public.inventory_movements where event_key='pool:' || event::text;
  if found then
    if previous.actor_id is distinct from actor or previous.pool_product_id is distinct from target
      or previous.structured_request is distinct from command
    then raise exception 'Command key conflict' using errcode='40001'; end if;
    return jsonb_build_object('balance',previous.receipt - 'reconciliation_required' - 'held_pieces','movementId',previous.id,'countId',null);
  end if;
  select a.* into flag_event from public.audit_logs a
    where a.action='inventory_integrity_flag' and a.after_data->>'operationId'=event::text;
  if found then
    if flag_event.actor_id is distinct from actor or flag_event.entity_id is distinct from target
      or flag_event.after_data->'command' is distinct from command
    then raise exception 'Command key conflict' using errcode='40001'; end if;
    return flag_event.after_data->'receipt';
  end if;
  if pool.version<>version_expected then raise exception 'Stock changed' using errcode='40001'; end if;
  snapshot := public.inventory_integrity(target);
  if mode='flag' then
    if notes='' or (snapshot->>'consistent')::boolean then
      raise exception 'No discrepancy to flag' using errcode='23514';
    end if;
    result := jsonb_build_object('balance',to_jsonb(pool) - 'reconciliation_required' - 'held_pieces','movementId',null,'countId',null);
    if not pool.reconciliation_required then
      update public.inventory_pools set reconciliation_required=true where product_id=target;
    end if;
    insert into public.audit_logs(actor_id,actor_type,action,entity_type,entity_id,before_data,after_data,request_id)
      values(actor,'staff','inventory_integrity_flag','inventory_pool',target,snapshot,
        jsonb_build_object('operationId',event,'command',command,'receipt',result),correlation);
    return result;
  end if;
  if pool.reconciliation_required or not coalesce((snapshot->>'consistent')::boolean,false) then
    raise exception 'Inventory requires investigation' using errcode='23514';
  end if;
  if mode in ('production','restock','positive_adjustment','negative_adjustment','damage','wastage','expiry') then
    if units is null or units<=0 or (mode in ('positive_adjustment','negative_adjustment','expiry') and notes='') then
      raise exception 'Invalid stock adjustment' using errcode='22023';
    end if;
    delta := case when mode in ('production','restock','positive_adjustment') then units else -units end;
  elsif mode='count' then
    if units is null or units<0 or notes='' then raise exception 'Count evidence required' using errcode='22023'; end if;
    delta := units::bigint-pool.on_hand;
  elsif mode='reverse' then
    select * into origin from public.inventory_movements where id=(inventory_operational_command.command->>'movementId')::uuid and pool_product_id=target;
    if not found or origin.delta_on_hand=0 or origin.pool_operation='open'
      or origin.corrects_movement_id is not null or origin.movement_type in ('count_correction','reservation_commit')
      or notes='' or exists(select 1 from public.inventory_movements where corrects_movement_id=origin.id) then
      raise exception 'Movement cannot be reversed' using errcode='23514';
    end if;
    delta := -origin.delta_on_hand::bigint;
  else
    raise exception 'Unsupported stock operation' using errcode='22023';
  end if;
  if pool.on_hand+delta<pool.held_pieces or pool.on_hand+delta>2147483647 then raise exception 'Invalid resulting stock' using errcode='23514'; end if;
  if delta<>0 then
    action := case when delta>0 then 'add' else 'reduce' end;
    snapshot := public.inventory_pool_command(actor,target,action,abs(delta)::integer,null,version_expected,mode,event,correlation);
    update public.inventory_movements set
      movement_type=case mode when 'count' then 'count_correction' when 'reverse' then 'reversal' else mode end,
      operation_notes=nullif(notes,''), correlation_id=correlation, structured_request=inventory_operational_command.command,
      corrects_movement_id=origin.id
      where event_key='pool:' || event::text returning id into movement;
  else
    snapshot := to_jsonb(pool);
  end if;
  result := jsonb_build_object('balance',snapshot - 'reconciliation_required' - 'held_pieces','movementId',movement,
    'countId',case when mode='count' then event end);
  if mode='count' then
    insert into public.inventory_counts(id,pool_product_id,actor_id,recorded,counted,balance_version,notes,movement_id,correlation_id,receipt)
      values(event,target,actor,pool.on_hand,units,version_expected,notes,movement,correlation,result);
  end if;
  insert into public.audit_logs(actor_id,actor_type,action,entity_type,entity_id,before_data,after_data,request_id)
    values(actor,'staff','inventory_' || mode,'inventory_pool',target,
      jsonb_build_object('on_hand',pool.on_hand,'version',pool.version),result,correlation);
  return result;
end;
$$;

commit;
