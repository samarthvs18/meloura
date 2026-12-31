begin;

alter table public.collections add column seo_title text check (length(seo_title)<=120), add column seo_description text check (length(seo_description)<=320);
grant select (seo_title,seo_description) on public.collections to anon,authenticated;

create or replace function public.catalogue_command(actor uuid, operation text, target uuid, args jsonb, correlation text)
returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  saved uuid;
  parent uuid;
  collection_key uuid;
  entity text;
  before_state jsonb;
  after_state jsonb;
  stamp timestamptz;
  food public.products%rowtype;
begin
  -- Serialize with staff revocation and other catalogue commands.
  perform pg_catalog.pg_advisory_xact_lock(2491601);
  if not exists (select 1 from public.staff_members s
    where s.user_id = actor and s.active and s.role in ('owner','manager')) then
    raise exception 'Catalogue permission denied' using errcode='42501';
  end if;
  stamp := pg_catalog.clock_timestamp();

  if operation in ('product_create','product_update') then
    food := pg_catalog.jsonb_populate_record(null::public.products, jsonb_build_object(
      'ingredients',args->'ingredients','allergens',args->'allergens',
      'shelf_life_days',args->'shelfLifeDays','storage_instructions',args->'storageInstructions',
      'composition',args->'composition','packaging',args->'packaging','alcohol_content',args->'alcoholContent'
    ));
  end if;

  case operation
  when 'product_create' then
    entity := 'product';
    insert into public.products(name,slug,description,ingredients,allergens,shelf_life_days,storage_instructions,composition,packaging,alcohol_content)
      values (args->>'name',args->>'slug',args->>'description',food.ingredients,food.allergens,food.shelf_life_days,food.storage_instructions,food.composition,food.packaging,food.alcohol_content)
      returning id, jsonb_build_object('slug',slug,'status',status) into saved,after_state;
  when 'product_update', 'product_archive' then
    entity := 'product';
    select jsonb_build_object('slug',p.slug,'status',p.status,'version',p.version)
      into before_state from public.products p where p.id=target for update;
    if not found then raise exception 'Product unavailable' using errcode='P0002'; end if;
    if before_state->>'status' = 'archived' or
      (before_state->>'status' = 'published' and args ? 'slug' and args->>'slug' <> before_state->>'slug') then
      raise exception 'Product lifecycle conflict' using errcode='40001';
    end if;
    update public.products p set
      name=coalesce(args->>'name',p.name),
      slug=coalesce(args->>'slug',p.slug),
      description=case when args ? 'description' then args->>'description' else p.description end,
      ingredients=case when args ? 'ingredients' then food.ingredients else p.ingredients end,
      allergens=case when args ? 'allergens' then food.allergens else p.allergens end,
      shelf_life_days=case when args ? 'shelfLifeDays' then food.shelf_life_days else p.shelf_life_days end,
      storage_instructions=case when args ? 'storageInstructions' then food.storage_instructions else p.storage_instructions end,
      composition=case when args ? 'composition' then food.composition else p.composition end,
      packaging=case when args ? 'packaging' then food.packaging else p.packaging end,
      alcohol_content=case when args ? 'alcoholContent' then food.alcohol_content else p.alcohol_content end,
      featured=coalesce((args->>'featured')::boolean,p.featured),
      sort_order=coalesce((args->>'position')::integer,p.sort_order),
      status=case when operation='product_archive' then 'archived' else p.status end,
      version=p.version+1,updated_at=stamp
      where p.id=target and p.version=(args->>'version')::bigint
      returning id,jsonb_build_object('slug',slug,'status',status,'version',version) into saved,after_state;
  when 'variant_create' then
    entity := 'variant';
    perform 1 from public.products p where p.id=target and p.status<>'archived' for update;
    if not found then raise exception 'Product unavailable' using errcode='P0002'; end if;
    insert into public.product_variants(product_id,name,sku,piece_count,price_paise,active)
      values(target,args->>'name',args->>'sku',(args->>'pieces')::integer,(args->>'pricePaise')::bigint,false)
      returning id,jsonb_build_object('productId',product_id,'pricePaise',price_paise,'active',active) into saved,after_state;
  when 'variant_update','variant_archive' then
    entity := 'variant';
    select v.product_id into parent from public.product_variants v where v.id=target;
    if not found then raise exception 'Variant unavailable' using errcode='P0002'; end if;
    perform 1 from public.products p where p.id=parent and p.status<>'archived' for update;
    if not found then raise exception 'Product unavailable' using errcode='P0002'; end if;
    select jsonb_build_object('productId',v.product_id,'pricePaise',v.price_paise,'active',v.active,'archivedAt',v.archived_at)
      into before_state from public.product_variants v where v.id=target for update;
    update public.product_variants v set
      name=coalesce(args->>'name',v.name),sku=coalesce(args->>'sku',v.sku),
      piece_count=coalesce((args->>'pieces')::integer,v.piece_count),
      price_paise=case when args ? 'pricePaise' then (args->>'pricePaise')::bigint else v.price_paise end,
      active=case when operation='variant_archive' or args->'active'='false'::jsonb then false else v.active end,
      archived_at=case when operation='variant_archive' then stamp else v.archived_at end,updated_at=stamp
      where v.id=target and v.archived_at is null and v.updated_at=(args->>'updatedAt')::timestamptz
      returning id,jsonb_build_object('productId',product_id,'pricePaise',price_paise,'active',active,'archivedAt',archived_at) into saved,after_state;
  when 'category_create' then
    entity := 'category';
    insert into public.categories(name,slug,description,sort_order)
      values(args->>'name',args->>'slug',args->>'description',coalesce((args->>'position')::integer,0))
      returning id,jsonb_build_object('slug',slug,'status',status,'position',sort_order) into saved,after_state;
  when 'category_update','category_archive' then
    entity := 'category';
    select jsonb_build_object('name',c.name,'slug',c.slug,'status',c.status,'position',c.sort_order)
      into before_state from public.categories c where c.id=target for update;
    if not found then raise exception 'Category unavailable' using errcode='P0002'; end if;
    if before_state->>'status'='published' and args ? 'slug' and args->>'slug' <> before_state->>'slug' then
      raise exception 'Category slug conflict' using errcode='40001';
    end if;
    update public.categories c set name=coalesce(args->>'name',c.name),
      slug=coalesce(args->>'slug',c.slug),
      description=case when args ? 'description' then args->>'description' else c.description end,
      sort_order=coalesce((args->>'position')::integer,c.sort_order),
      status=case when operation='category_archive' then 'archived' else c.status end,updated_at=stamp
      where c.id=target and c.status<>'archived' and c.updated_at=(args->>'updatedAt')::timestamptz
      returning id,jsonb_build_object('name',name,'slug',slug,'status',status,'position',sort_order) into saved,after_state;
  when 'category_membership_set','category_membership_remove' then
    entity := 'category';
    collection_key := (args->>'categoryId')::uuid;
    perform 1 from public.categories c where c.id=collection_key and c.status<>'archived'
      and (not args ? 'updatedAt' or c.updated_at=(args->>'updatedAt')::timestamptz) for update;
    if not found then raise exception 'Category changed or unavailable' using errcode='40001'; end if;
    perform 1 from public.products p where p.id=target and (operation='category_membership_remove' or p.status<>'archived') for update;
    if not found then raise exception 'Product unavailable' using errcode='P0002'; end if;
    select jsonb_build_object('productId',m.product_id) into before_state
      from public.category_products m where m.category_id=collection_key and m.product_id=target;
    if operation='category_membership_set' then
      insert into public.category_products(category_id,product_id) values(collection_key,target) on conflict do nothing;
      after_state := jsonb_build_object('productId',target);
    else
      delete from public.category_products m where m.category_id=collection_key and m.product_id=target;
    end if;
    update public.categories set updated_at=stamp where id=collection_key;
    saved := collection_key;
  when 'collection_create' then
    entity := 'collection';
    insert into public.collections(name,slug,description,informational,featured,sort_order,seo_title,seo_description)
      values(args->>'name',args->>'slug',args->>'description',coalesce((args->>'informational')::boolean,false),coalesce((args->>'featured')::boolean,false),coalesce((args->>'position')::integer,0),args->>'seoTitle',args->>'seoDescription')
      returning id,jsonb_build_object('slug',slug,'status',status) into saved,after_state;
  when 'collection_update','collection_archive' then
    entity := 'collection';
    select jsonb_build_object('slug',c.slug,'status',c.status,'informational',c.informational,'featured',c.featured,'position',c.sort_order)
      into before_state from public.collections c where c.id=target for update;
    if not found then raise exception 'Collection unavailable' using errcode='P0002'; end if;
    if args->'informational'='true'::jsonb and exists(select 1 from public.collection_products m where m.collection_id=target) then
      raise exception 'Remove memberships before marking informational' using errcode='23514';
    end if;
    if before_state->>'status'='published' and args ? 'slug' and args->>'slug' <> before_state->>'slug' then
      raise exception 'Collection lifecycle conflict' using errcode='40001';
    end if;
    update public.collections c set
      name=coalesce(args->>'name',c.name),slug=coalesce(args->>'slug',c.slug),
      description=case when args ? 'description' then args->>'description' else c.description end,
      seo_title=case when args ? 'seoTitle' then args->>'seoTitle' else c.seo_title end,
      seo_description=case when args ? 'seoDescription' then args->>'seoDescription' else c.seo_description end,
      informational=coalesce((args->>'informational')::boolean,c.informational),
      featured=coalesce((args->>'featured')::boolean,c.featured),
      sort_order=coalesce((args->>'position')::integer,c.sort_order),
      status=case when operation='collection_archive' then 'archived' else c.status end,updated_at=stamp
      where c.id=target and c.status<>'archived' and c.updated_at=(args->>'updatedAt')::timestamptz
      returning id,jsonb_build_object('slug',slug,'status',status,'informational',informational,'featured',featured,'position',sort_order) into saved,after_state;
  when 'membership_set','membership_remove' then
    entity := 'collection';
    collection_key := (args->>'collectionId')::uuid;
    perform 1 from public.collections c where c.id=collection_key and c.status<>'archived'
      and (not args ? 'updatedAt' or c.updated_at=(args->>'updatedAt')::timestamptz) for update;
    if not found then raise exception 'Collection changed or unavailable' using errcode='40001'; end if;
    perform 1 from public.products p where p.id=target
      and (operation='membership_remove' or p.status<>'archived') for update;
    if not found then raise exception 'Product unavailable' using errcode='P0002'; end if;
    select jsonb_build_object('productId',m.product_id,'position',m.sort_order)
      into before_state from public.collection_products m
      where m.collection_id=collection_key and m.product_id=target;
    if operation='membership_set' then
      insert into public.collection_products(collection_id,product_id,sort_order)
        values(collection_key,target,(args->>'position')::integer)
        on conflict (collection_id,product_id) do update set sort_order=excluded.sort_order;
      after_state := jsonb_build_object('productId',target,'position',(args->>'position')::integer);
    else
      delete from public.collection_products m where m.collection_id=collection_key and m.product_id=target;
      if not found then raise exception 'Membership unavailable' using errcode='P0002'; end if;
    end if;
    update public.collections set updated_at=stamp where id=collection_key;
    saved := collection_key;
  else raise exception 'Unknown catalogue command' using errcode='22023';
  end case;
  if saved is null then raise exception 'Catalogue write conflict' using errcode='40001'; end if;
  insert into public.audit_logs(actor_id,actor_type,action,entity_type,entity_id,before_data,after_data,request_id)
    values(actor,'staff',operation,entity,saved,before_state,after_state,correlation);
  return saved;
end;
$$;

revoke all on function public.catalogue_command(uuid,text,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.catalogue_command(uuid,text,uuid,jsonb,text) to service_role;

commit;
