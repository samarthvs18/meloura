begin;
alter table public.products add column sales_suspended boolean not null default false;
alter table public.product_variants add column sales_suspended boolean not null default false;

-- The same visibility requirements are called by the editor and command.
create function public.catalogue_readiness(kind text, target uuid)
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
    if not exists(select 1 from public.product_variants v join public.inventory i on i.variant_id=v.id
      where v.product_id=p.id and v.active and v.archived_at is null and v.fulfilment_type='ready_stock' and i.on_hand>i.reserved)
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
revoke all on function public.catalogue_readiness(text,uuid) from public,anon,authenticated;
grant execute on function public.catalogue_readiness(text,uuid) to service_role;

create function public.catalogue_variant_state(p public.products,v public.product_variants,i public.inventory)
returns text language sql stable security invoker set search_path='' as $$
  select case
    when p.status<>'published' or not v.active or v.archived_at is not null or coalesce(v.price_paise,0)<=0 then 'unavailable'
    when p.sales_suspended or v.sales_suspended then 'paused'
    when not (coalesce(p.local_enabled,false) or coalesce(p.national_enabled,false))
      or jsonb_array_length(public.catalogue_readiness('products',p.id)->'blockers')>0
      or v.fulfilment_type is distinct from 'ready_stock' or i.variant_id is null then 'unavailable'
    when i.on_hand<=i.reserved then 'out_of_stock'
    else 'available'
  end;
$$;
revoke all on function public.catalogue_variant_state(public.products,public.product_variants,public.inventory) from public,anon,authenticated;
grant execute on function public.catalogue_variant_state(public.products,public.product_variants,public.inventory) to service_role;

-- Bounded public projection. Only already-public packs and safe labels leave
-- this definer; neither quantities nor protected product fields are returned.
create function public.catalogue_public_availability(product_ids uuid[])
returns table(variant_id uuid, state text)
language sql stable security definer set search_path='' as $$
  select v.id,public.catalogue_variant_state(p,v,i)
  from public.products p join public.product_variants v on v.product_id=p.id
  left join public.inventory i on i.variant_id=v.id
  where cardinality(product_ids) between 1 and 100 and p.id=any(product_ids)
    and p.status='published' and v.active and v.archived_at is null and v.price_paise>0;
$$;
revoke all on function public.catalogue_public_availability(uuid[]) from public;
grant execute on function public.catalogue_public_availability(uuid[]) to anon,authenticated,service_role;

create function public.catalogue_lifecycle_command(actor uuid,kind text,target uuid,operation text,args jsonb,correlation text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  p public.products%rowtype;
  v public.product_variants%rowtype;
  before_state jsonb;
  after_state jsonb;
  wanted text;
  stamp timestamptz;
begin
  perform pg_catalog.pg_advisory_xact_lock(2491601);
  if not exists(select 1 from public.staff_members s where s.user_id=actor and s.active and s.role in ('owner','manager')) then
    raise exception 'Lifecycle permission denied' using errcode='42501';
  end if;
  stamp:=pg_catalog.clock_timestamp();
  if kind='variants' then
    select * into v from public.product_variants where id=target;
    if not found then raise exception 'Variant unavailable' using errcode='P0002'; end if;
    perform 1 from public.products where id=v.product_id and status<>'archived' for update;
    if not found then raise exception 'Parent unavailable' using errcode='P0002'; end if;
    select * into v from public.product_variants where id=target for update;
    if v.archived_at is not null or v.updated_at is distinct from (args->>'updatedAt')::timestamptz then
      raise exception 'Variant changed' using errcode='40001';
    end if;
    before_state:=jsonb_build_object('active',v.active,'suspended',v.sales_suspended,'fulfilment',v.fulfilment_type);
    if operation='activate' and (v.active or coalesce(v.price_paise,0)<=0) then
      raise exception 'Activation requires a valid independently priced pack' using errcode='23514';
    elsif operation not in ('activate','deactivate','suspend','resume','configure') then
      raise exception 'Invalid variant transition' using errcode='22023';
    end if;
    update public.product_variants set
      active=case operation when 'activate' then true when 'deactivate' then false else active end,
      sales_suspended=case operation when 'suspend' then true when 'resume' then false else sales_suspended end,
      fulfilment_type=case when operation='configure' then args->>'fulfilment' else fulfilment_type end,
      net_weight_g=case when operation='configure' then (args->>'netWeight')::int else net_weight_g end,
      packaged_weight_g=case when operation='configure' then (args->>'packagedWeight')::int else packaged_weight_g end,
      width_mm=case when operation='configure' then (args->>'width')::int else width_mm end,
      height_mm=case when operation='configure' then (args->>'height')::int else height_mm end,
      length_mm=case when operation='configure' then (args->>'length')::int else length_mm end,
      prep_minutes=case when operation='configure' then (args->>'prepMinutes')::int else prep_minutes end,
      updated_at=stamp where id=target
      returning jsonb_build_object('id',id,'active',active,'suspended',sales_suspended,'updatedAt',updated_at,'fulfilment',fulfilment_type) into after_state;
  else
    if kind='products' then
      select * into p from public.products where id=target for update;
      if not found then raise exception 'Product unavailable' using errcode='P0002'; end if;
    elsif kind='collections' then
      perform 1 from public.collections where id=target for update;
      if not found then raise exception 'Collection unavailable' using errcode='P0002'; end if;
    elsif kind='categories' then
      perform 1 from public.categories where id=target for update;
      if not found then raise exception 'Category unavailable' using errcode='P0002'; end if;
    else raise exception 'Invalid lifecycle target' using errcode='22023';
    end if;
    before_state:=public.catalogue_readiness(kind,target);
    if (kind='products' and p.version is distinct from (args->>'version')::bigint)
      or (kind<>'products' and (before_state->>'updatedAt')::timestamptz is distinct from (args->>'updatedAt')::timestamptz) then
      raise exception 'Record changed' using errcode='40001';
    end if;
    case operation
      when 'publish' then
        if before_state->>'status'<>'draft' or args->'confirmed' is distinct from 'true'::jsonb
          or jsonb_array_length(before_state->'blockers')>0 then
          raise exception 'Publication requirements unresolved' using errcode='23514';
        end if;
        wanted:='published';
      when 'unpublish' then
        if before_state->>'status'<>'published' then raise exception 'Invalid transition' using errcode='23514'; end if;
        wanted:='draft';
      when 'restore' then
        if before_state->>'status'<>'archived' then raise exception 'Invalid transition' using errcode='23514'; end if;
        wanted:='draft';
      when 'suspend','resume','channels' then
        if kind<>'products' or p.status='archived' then raise exception 'Invalid transition' using errcode='23514'; end if;
      else raise exception 'Invalid transition' using errcode='22023';
    end case;
    if kind='products' then
      update public.products set status=coalesce(wanted,status),version=version+1,updated_at=stamp,
        sales_suspended=case operation when 'suspend' then true when 'restore' then true when 'resume' then false else sales_suspended end,
        local_enabled=case when operation='channels' then (args->>'localEnabled')::boolean else local_enabled end,
        national_enabled=case when operation='channels' then (args->>'nationalEnabled')::boolean else national_enabled end
        where id=target;
    elsif kind='collections' then
      update public.collections set status=wanted,updated_at=stamp where id=target;
    else
      update public.categories set status=wanted,updated_at=stamp where id=target;
    end if;
    after_state:=public.catalogue_readiness(kind,target)||jsonb_build_object('id',target);
  end if;
  insert into public.audit_logs(actor_id,actor_type,action,entity_type,entity_id,before_data,after_data,request_id)
    values(actor,'staff','lifecycle_'||operation,case kind when 'categories' then 'category' else left(kind,-1) end,target,before_state,after_state,correlation);
  return after_state;
end;
$$;
revoke all on function public.catalogue_lifecycle_command(uuid,text,uuid,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.catalogue_lifecycle_command(uuid,text,uuid,text,jsonb,text) to service_role;
-- Bounded, filtered ID query for the availability facet. Explicit public
-- predicates mirror RLS because exact stock stays behind a definer.
create function public.catalogue_available_ids(required_state text,
  collection_key uuid default null, category_key uuid default null, term text default null,
  pack_size int default null, min_price bigint default null, max_price bigint default null,
  sort_mode text default 'display', featured_only boolean default false,
  skip_count int default 0, take_count int default 20)
returns table(product_id uuid) language sql stable security definer set search_path='' as $$
  select p.id from public.products p
  left join public.collection_products l on l.product_id=p.id and l.collection_id=collection_key
  where required_state in ('available','unavailable') and p.status='published'
    and (not featured_only or p.featured)
    and (term is null or p.name ilike '%'||left(term,80)||'%')
    and (collection_key is null or (l.product_id is not null and exists(
      select 1 from public.collections c where c.id=collection_key and c.status='published' and not c.informational)))
    and (category_key is null or exists(select 1 from public.category_products cm
      join public.categories c on c.id=cm.category_id where cm.category_id=category_key and cm.product_id=p.id and c.status='published'))
    and ((pack_size is null and min_price is null and max_price is null) or exists(
      select 1 from public.product_variants v where v.product_id=p.id and v.active and v.archived_at is null
        and v.price_paise>0 and (pack_size is null or v.piece_count=pack_size)
        and (min_price is null or v.price_paise>=min_price) and (max_price is null or v.price_paise<=max_price)))
    and (required_state='available')=exists(
      select 1 from public.product_variants v left join public.inventory i on i.variant_id=v.id
        where v.product_id=p.id and (pack_size is null or v.piece_count=pack_size)
        and (min_price is null or v.price_paise>=min_price) and (max_price is null or v.price_paise<=max_price)
        and public.catalogue_variant_state(p,v,i)='available')
  order by case when sort_mode='name' then p.name end,
    case when sort_mode='recent' then p.created_at end desc,
    case when sort_mode='display' then coalesce(l.sort_order,p.sort_order) end,p.id
  offset least(greatest(skip_count,0),10000) limit least(greatest(take_count,1),100);
$$;
revoke all on function public.catalogue_available_ids(text,uuid,uuid,text,int,bigint,bigint,text,boolean,int,int) from public;
grant execute on function public.catalogue_available_ids(text,uuid,uuid,text,int,bigint,bigint,text,boolean,int,int) to anon,authenticated;
create function public.catalogue_is_available(p public.products)
returns boolean language sql stable security invoker set search_path='' as $$
  select p.status='published' and exists(
    select 1 from public.product_variants v left join public.inventory i on i.variant_id=v.id
    where v.product_id=p.id and public.catalogue_variant_state(p,v,i)='available');
$$;
revoke all on function public.catalogue_is_available(public.products) from public,anon,authenticated;
grant execute on function public.catalogue_is_available(public.products) to service_role;

create function public.catalogue_lifecycle_counts()
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object(
    'publishedUnavailable',(select count(*) from public.products p where p.status='published' and not public.catalogue_is_available(p)),
    'missingReadiness',(select count(*) from public.products p where p.status<>'archived' and jsonb_array_length(public.catalogue_readiness('products',p.id)->'blockers')>0),
    'activeVariants',(select count(*) from public.product_variants where active and archived_at is null),
    'inactiveVariants',(select count(*) from public.product_variants where not active and archived_at is null),
    'draftCollections',(select count(*) from public.collections where status='draft'),
    'publishedCollections',(select count(*) from public.collections where status='published')
  );
$$;
revoke all on function public.catalogue_lifecycle_counts() from public,anon,authenticated;
grant execute on function public.catalogue_lifecycle_counts() to service_role;
alter policy variants_published on public.product_variants using (
  active and archived_at is null and price_paise>0
  and exists(select 1 from public.products p where p.id=product_id and p.status='published')
);

commit;
