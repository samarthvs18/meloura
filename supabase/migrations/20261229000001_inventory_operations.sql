begin;
alter table public.inventory_pools add column reconciliation_required boolean not null default false;
alter table public.inventory_movements
  add column movement_type text check (movement_type in ('production','restock','positive_adjustment','negative_adjustment','damage','wastage','expiry','count_correction','reversal')),
  add column operation_notes text check (length(operation_notes)<=500),
  add column correlation_id text,
  add column structured_request jsonb,
  add column corrects_movement_id uuid references public.inventory_movements(id) on delete restrict;
create unique index inventory_one_reversal on public.inventory_movements(corrects_movement_id)
  where corrects_movement_id is not null;
create table public.inventory_counts (
  id uuid primary key,
  pool_product_id uuid not null references public.inventory_pools(product_id) on delete restrict,
  actor_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  recorded integer not null check (recorded>=0),
  counted integer not null check (counted>=0),
  balance_version integer not null check (balance_version>0),
  notes text not null check (length(btrim(notes)) between 1 and 500),
  movement_id uuid unique references public.inventory_movements(id) on delete restrict,
  correlation_id text not null,
  receipt jsonb not null,
  check ((recorded=counted) = (movement_id is null))
);
alter table public.inventory_counts enable row level security;
revoke all on public.inventory_counts from public,anon,authenticated,service_role;
grant select on public.inventory_counts to service_role;
create index inventory_counts_pool on public.inventory_counts(pool_product_id,created_at desc);

create function public.inventory_integrity(target uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  with sequence as (
    select pool_operation, delta_on_hand, corrects_movement_id, movement_type,
      (receipt->>'version')::integer as version,
      (receipt->>'on_hand')::integer as resulting,
      lag((receipt->>'on_hand')::integer,1,0) over(order by (receipt->>'version')::integer,id) as prior
    from public.inventory_movements where pool_product_id=target
  ), checks as (
    select count(*) as movements, coalesce(sum(delta_on_hand),0) as ledger,
      count(distinct version) as versions, max(version) as last_version,
      count(*) filter (where resulting is distinct from prior+delta_on_hand
        or (version=1) is distinct from (pool_operation='open')
        or (corrects_movement_id is not null and not exists(
          select 1 from public.inventory_movements origin
          where origin.id=sequence.corrects_movement_id and origin.pool_product_id=target
            and origin.delta_on_hand=-sequence.delta_on_hand and origin.corrects_movement_id is null
            and (origin.receipt->>'version')::integer<sequence.version
        ))) as invalid
    from sequence
  )
  select jsonb_build_object('balance',b.on_hand,'ledger',c.ledger,'version',b.version,
    'movementCount',c.movements,'flagged',b.reconciliation_required,
    'consistent',c.ledger=b.on_hand and c.invalid=0 and c.movements=b.version
      and c.versions=b.version and c.last_version=b.version)
  from public.inventory_pools b cross join checks c where b.product_id=target;
$$;
revoke all on function public.inventory_integrity(uuid) from public,anon,authenticated;
grant execute on function public.inventory_integrity(uuid) to service_role;

create function public.inventory_operational_command(actor uuid,target uuid,command jsonb,correlation text)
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
    return jsonb_build_object('balance',previous.receipt - 'reconciliation_required','movementId',previous.id,'countId',null);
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
    result := jsonb_build_object('balance',to_jsonb(pool) - 'reconciliation_required','movementId',null,'countId',null);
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
      or origin.corrects_movement_id is not null or origin.movement_type='count_correction'
      or notes='' or exists(select 1 from public.inventory_movements where corrects_movement_id=origin.id) then
      raise exception 'Movement cannot be reversed' using errcode='23514';
    end if;
    delta := -origin.delta_on_hand::bigint;
  else
    raise exception 'Unsupported stock operation' using errcode='22023';
  end if;
  if pool.on_hand+delta<0 or pool.on_hand+delta>2147483647 then raise exception 'Invalid resulting stock' using errcode='23514'; end if;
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
  result := jsonb_build_object('balance',snapshot - 'reconciliation_required','movementId',movement,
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
revoke all on function public.inventory_operational_command(uuid,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.inventory_operational_command(uuid,uuid,jsonb,text) to service_role;

-- Preserve the old RPC and its public JSON shape. Flagged balances cannot be
-- adjusted through M4.2 routes or used by the customer availability projection.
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
    if operation='reduce' and quantity>pool.on_hand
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
  result:=to_jsonb(next_pool) - 'reconciliation_required';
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
      then case when exists(select 1 from public.inventory_pools pool where pool.product_id=p.id and pool.on_hand>=v.piece_count)
        then 'available' else 'out_of_stock' end
    when i.variant_id is null then 'unavailable'
    when i.on_hand<=i.reserved then 'out_of_stock'
    else 'available'
  end;
$$;


create function public.catalogue_shared_stock_shortage(demands jsonb)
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
    group by pool.product_id,pool.on_hand,pool.reconciliation_required
    having sum(line.quantity::bigint*v.piece_count)>pool.on_hand or pool.reconciliation_required
  );
$$;
revoke all on function public.catalogue_shared_stock_shortage(jsonb) from public;
grant execute on function public.catalogue_shared_stock_shortage(jsonb) to anon,authenticated,service_role;
commit;
