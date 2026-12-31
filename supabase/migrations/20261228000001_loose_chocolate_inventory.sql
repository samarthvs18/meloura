begin;

create table public.inventory_pools (
  product_id uuid primary key references public.products(id) on delete restrict,
  on_hand integer not null check (on_hand >= 0),
  low_stock_threshold integer check (low_stock_threshold >= 0),
  version integer not null default 1 check (version > 0),
  updated_at timestamptz not null default clock_timestamp()
);
alter table public.inventory_pools enable row level security;
revoke all on public.inventory_pools from public, anon, authenticated, service_role;
grant select on public.inventory_pools to service_role;

alter table public.inventory_movements
  alter column variant_id drop not null,
  add column pool_product_id uuid references public.inventory_pools(product_id) on delete restrict,
  add column pool_operation text check (pool_operation in ('open','add','reduce','threshold')),
  add column command jsonb,
  add column receipt jsonb,
  drop constraint inventory_movements_check,
  add constraint inventory_movement_kind check (
    (pool_product_id is null and variant_id is not null and (delta_on_hand <> 0 or delta_reserved <> 0))
    or
    (pool_product_id is not null and variant_id is null and pool_operation is not null
      and command is not null and receipt is not null and delta_reserved = 0)
  );
create index inventory_pool_movements on public.inventory_movements(pool_product_id, created_at desc, id desc);
revoke insert, update, delete, truncate on public.inventory_movements from service_role;

create function public.inventory_pool_command(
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
  if operation='open' then
    if found or exists(
      select 1 from public.product_variants v where v.product_id=target and (
        exists(select 1 from public.inventory i where i.variant_id=v.id)
        or exists(select 1 from public.production_capacity c where c.variant_id=v.id)
        or exists(select 1 from public.stock_reservations r where r.variant_id=v.id)
      )
    ) then raise exception 'Inventory already configured' using errcode='40001'; end if;
    insert into public.inventory_pools(product_id,on_hand,low_stock_threshold)
      values(target,quantity,threshold) returning * into next_pool;
  else
    if not found then raise exception 'Inventory unconfigured' using errcode='P0002'; end if;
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
  result:=to_jsonb(next_pool);
  insert into public.inventory_movements(pool_product_id,pool_operation,delta_on_hand,delta_reserved,reason,actor_id,event_key,command,receipt)
    values(target,operation,difference,0,btrim(reason_text),actor,event_text,request,result);
  insert into public.audit_logs(actor_id,actor_type,action,entity_type,entity_id,before_data,after_data,request_id)
    values(actor,'staff','inventory_' || operation,'inventory_pool',target,to_jsonb(pool),result,correlation);
  return result;
end;
$$;
revoke all on function public.inventory_pool_command(uuid,uuid,text,integer,integer,integer,text,uuid,text) from public,anon,authenticated;
grant execute on function public.inventory_pool_command(uuid,uuid,text,integer,integer,integer,text,uuid,text) to service_role;

create trigger catalogue_mark_loose_stock after insert or update on public.inventory_pools
  for each row execute function public.mark_catalogue_change('availability');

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
      case when pool.product_id is not null then pool.on_hand>=v.piece_count else i.on_hand>i.reserved end)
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

create or replace function public.catalogue_variant_state(p public.products,v public.product_variants,i public.inventory)
returns text language sql stable security invoker set search_path='' as $$
  select case
    when p.status<>'published' or not v.active or v.archived_at is not null or coalesce(v.price_paise,0)<=0 then 'unavailable'
    when p.sales_suspended or v.sales_suspended then 'paused'
    when not (coalesce(p.local_enabled,false) or coalesce(p.national_enabled,false))
      or jsonb_array_length(public.catalogue_readiness('products',p.id)->'blockers')>0
      or v.fulfilment_type is distinct from 'ready_stock' then 'unavailable'
    when exists(select 1 from public.inventory_pools pool where pool.product_id=p.id)
      then case when exists(select 1 from public.inventory_pools pool where pool.product_id=p.id and pool.on_hand>=v.piece_count)
        then 'available' else 'out_of_stock' end
    when i.variant_id is null then 'unavailable'
    when i.on_hand<=i.reserved then 'out_of_stock'
    else 'available'
  end;
$$;

commit;
