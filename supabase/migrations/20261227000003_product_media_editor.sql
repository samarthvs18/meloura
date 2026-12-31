begin;

create or replace function public.product_media_command(actor uuid, product uuid, operation text, args jsonb, correlation text)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
 asset uuid := (args->>'assetId')::uuid;
 target uuid := (args->>'imageId')::uuid;
 old_asset uuid;
 entry public.media_assets%rowtype;
 active_count bigint;
begin
 perform pg_catalog.pg_advisory_xact_lock(2491601);
 if not exists(select 1 from public.staff_members s where s.user_id=actor and s.active and s.role in ('owner','manager')) then
  raise exception 'Media permission denied' using errcode='42501';
 end if;
 perform 1 from public.products p where p.id=product and p.status<>'archived' for update;
 if not found then raise exception 'Product unavailable' using errcode='P0002'; end if;
 if target is not null then
  select i.media_asset_id into old_asset from public.product_images i
  where i.id=target and i.product_id=product and i.archived_at is null;
  if not found then raise exception 'Image unavailable' using errcode='P0002'; end if;
 end if;
 select count(*) into active_count from public.product_images i where i.product_id=product and i.archived_at is null;

 if args ? 'revision' and (
   jsonb_array_length(args->'revision') <> active_count
   or (select count(distinct x.value->>0) from jsonb_array_elements(args->'revision') x) <> active_count
   or exists (
     select 1 from jsonb_array_elements(args->'revision') x
     where not exists (
       select 1 from public.product_images i
       where i.product_id=product and i.archived_at is null
         and i.id=(x.value->>0)::uuid and i.updated_at=(x.value->>1)::timestamptz
     )
   )
 ) then raise exception 'Gallery changed' using errcode='40001'; end if;

 case operation
 when 'stage' then
  perform pg_catalog.pg_advisory_xact_lock(2491602);
  if (select count(*) from public.media_assets m where m.actor_id=actor and m.created_at>now()-interval '1 day')>=30
   or (select coalesce(sum(m.bytes),0) from public.media_assets m)>=104857600 then
    raise exception 'Local media quota reached' using errcode='23514';
  end if;
  if target is null and active_count+(select count(*) from public.media_assets m where m.product_id=product and m.state='staged' and m.replace_image_id is null and m.created_at>now()-interval '15 minutes')>=10 then
    raise exception 'Product image limit reached' using errcode='23514';
  end if;
  insert into public.media_assets(id,product_id,object_path,bytes,width,height,actor_id,replace_image_id,previous_asset_id)
  values(asset,product,'products/'||product||'/'||asset||'/normalized.png',(args->>'bytes')::int,(args->>'width')::int,(args->>'height')::int,actor,target,old_asset);
 when 'attach' then
  select * into entry from public.media_assets m where m.id=asset and m.product_id=product and m.actor_id=actor for update;
  if not found or entry.replace_image_id is distinct from target then raise exception 'Asset unavailable' using errcode='P0002'; end if;
  if entry.state='attached' then return asset; end if;
  if entry.state<>'staged' or entry.previous_asset_id is distinct from old_asset then
    raise exception 'Asset changed' using errcode='23514';
  end if;
  if target is null then
    if active_count>=10 then raise exception 'Product image limit reached' using errcode='23514'; end if;
    insert into public.product_images(product_id,bucket,object_path,width,height,sort_order,is_primary,media_asset_id)
    values(product,'meloura-media',entry.object_path,entry.width,entry.height,
      coalesce((select max(i.sort_order)+1 from public.product_images i where i.product_id=product and i.archived_at is null),0),
      active_count=0,asset);
  else
    update public.product_images i set object_path=entry.object_path,bucket='meloura-media',width=entry.width,height=entry.height,media_asset_id=asset,alt_text=null,published=false,variant_id=null,updated_at=clock_timestamp() where i.id=target;
    update public.media_assets m set state='retired' where m.id=old_asset;
  end if;
  update public.media_assets m set state='attached' where m.id=asset;
 when 'fail' then
  update public.media_assets m set state='failed' where m.id=asset and m.product_id=product and m.actor_id=actor and m.state='staged';
 when 'primary' then
  if target is null then raise exception 'Image required'; end if;
  update public.product_images i set is_primary=false,updated_at=clock_timestamp() where i.product_id=product and i.is_primary;
  update public.product_images i set is_primary=true,updated_at=clock_timestamp() where i.id=target;
 when 'order' then
  if jsonb_array_length(args->'ids')<>active_count or
     (select count(distinct x.value) from jsonb_array_elements_text(args->'ids') x)<>active_count or
     exists(select 1 from jsonb_array_elements_text(args->'ids') x where not exists(
       select 1 from public.product_images i where i.id=x.value::uuid and i.product_id=product and i.archived_at is null))
  then raise exception 'Invalid complete image order' using errcode='23514'; end if;
  update public.product_images i set sort_order=x.ordinality::int-1,updated_at=clock_timestamp()
  from jsonb_array_elements_text(args->'ids') with ordinality x where i.id=x.value::uuid and i.product_id=product;
 when 'alt' then
  if target is null or length(args->>'alt')>500 then raise exception 'Invalid alt text'; end if;
  update public.product_images i set alt_text=args->>'alt',
    published=i.published and coalesce(btrim(args->>'alt'),'')<>'',updated_at=clock_timestamp() where i.id=target;
 when 'publish' then
  if target is null or old_asset is null or not exists(select 1 from public.product_images i
    join public.media_assets m on m.id=i.media_asset_id where i.id=target and m.state='attached'
    and coalesce(btrim(i.alt_text),'')<>'') then raise exception 'Publish requires validated media and alt text' using errcode='23514'; end if;
  update public.product_images i set published=true,updated_at=clock_timestamp() where i.id=target;
 when 'unpublish' then
  if target is null then raise exception 'Image required'; end if;
  update public.product_images i set published=false,updated_at=clock_timestamp() where i.id=target;
 when 'archive' then
  if target is null then raise exception 'Image required'; end if;
  update public.product_images i set archived_at=now(),published=false,is_primary=false,updated_at=clock_timestamp() where i.id=target;
  update public.media_assets m set state='retired' where m.id=old_asset;
  if not exists(select 1 from public.product_images i where i.product_id=product and i.is_primary) then
    update public.product_images i set is_primary=true,updated_at=clock_timestamp() where i.id=(select j.id from public.product_images j where j.product_id=product and j.archived_at is null order by j.published desc,j.sort_order,j.id limit 1);
  end if;
 else raise exception 'Unknown media command' using errcode='22023';
 end case;
 insert into public.audit_logs(actor_id,actor_type,action,entity_type,entity_id,request_id)
 values(actor,'staff','media_'||operation,'product_media',coalesce(asset,target,product),correlation);
 return coalesce(asset,target,product);
end;
$$;
revoke all on function public.product_media_command(uuid,uuid,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.product_media_command(uuid,uuid,text,jsonb,text) to service_role;

commit;
