begin;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('meloura-media','meloura-media',false,2097152,array['image/png'])
on conflict (id) do nothing;

-- Fence this bucket even if another permissive browser policy is added later.
create policy meloura_media_backend_only on storage.objects
as restrictive for all to anon,authenticated
using (bucket_id <> 'meloura-media') with check (bucket_id <> 'meloura-media');

create table public.media_assets (
 id uuid primary key,
 product_id uuid not null references public.products(id) on delete restrict,
 object_path text not null unique,
 bytes integer not null check (bytes between 1 and 2097152),
 width integer not null check (width between 1 and 1600),
 height integer not null check (height between 1 and 1600),
 state text not null default 'staged' check (state in ('staged','attached','failed','retired')),
 actor_id uuid references auth.users(id) on delete set null,
 replace_image_id uuid,
 previous_asset_id uuid,
 created_at timestamptz not null default now(),
 unique(id,product_id),
 check (object_path = 'products/' || product_id::text || '/' || id::text || '/normalized.png')
);
create index media_assets_product on public.media_assets(product_id,created_at);
create index media_assets_actor on public.media_assets(actor_id,created_at);
alter table public.media_assets enable row level security;
revoke all on public.media_assets from public,anon,authenticated;
grant select,insert,update on public.media_assets to service_role;

alter table public.product_images add column media_asset_id uuid, add column archived_at timestamptz;
alter table public.product_images add constraint product_image_media_product
 foreign key(media_asset_id,product_id) references public.media_assets(id,product_id) on delete restrict;
alter table public.product_images add constraint archived_image_private
 check(archived_at is null or (not published and not is_primary));
grant select (archived_at) on public.product_images to anon,authenticated;
alter policy images_published on public.product_images using (
 published and archived_at is null
 and exists (select 1 from public.products p where p.id = product_id and p.status='published')
 and (variant_id is null or exists(select 1 from public.product_variants v where v.id=variant_id))
);

create function public.product_media_command(actor uuid, product uuid, operation text, args jsonb, correlation text)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
 asset uuid := (args->>'assetId')::uuid;
 target uuid := (args->>'imageId')::uuid;
 old_asset uuid;
 entry public.media_assets%rowtype;
 active_count bigint;
begin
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
    update public.product_images i set object_path=entry.object_path,bucket='meloura-media',width=entry.width,height=entry.height,media_asset_id=asset,published=false,variant_id=null,updated_at=now() where i.id=target;
    update public.media_assets m set state='retired' where m.id=old_asset;
  end if;
  update public.media_assets m set state='attached' where m.id=asset;
 when 'fail' then
  update public.media_assets m set state='failed' where m.id=asset and m.product_id=product and m.actor_id=actor and m.state='staged';
 when 'primary' then
  if target is null then raise exception 'Image required'; end if;
  update public.product_images i set is_primary=false,updated_at=now() where i.product_id=product and i.is_primary;
  update public.product_images i set is_primary=true,updated_at=now() where i.id=target;
 when 'order' then
  if jsonb_array_length(args->'ids')<>active_count or
     (select count(distinct x.value) from jsonb_array_elements_text(args->'ids') x)<>active_count or
     exists(select 1 from jsonb_array_elements_text(args->'ids') x where not exists(
       select 1 from public.product_images i where i.id=x.value::uuid and i.product_id=product and i.archived_at is null))
  then raise exception 'Invalid complete image order' using errcode='23514'; end if;
  update public.product_images i set sort_order=x.ordinality::int-1,updated_at=now()
  from jsonb_array_elements_text(args->'ids') with ordinality x where i.id=x.value::uuid and i.product_id=product;
 when 'alt' then
  if target is null or length(args->>'alt')>500 then raise exception 'Invalid alt text'; end if;
  update public.product_images i set alt_text=args->>'alt',
    published=i.published and coalesce(btrim(args->>'alt'),'')<>'',updated_at=now() where i.id=target;
 when 'publish' then
  if target is null or old_asset is null or not exists(select 1 from public.product_images i
    join public.media_assets m on m.id=i.media_asset_id where i.id=target and m.state='attached'
    and coalesce(btrim(i.alt_text),'')<>'') then raise exception 'Publish requires validated media and alt text' using errcode='23514'; end if;
  update public.product_images i set published=true,updated_at=now() where i.id=target;
 when 'archive' then
  if target is null then raise exception 'Image required'; end if;
  update public.product_images i set archived_at=now(),published=false,is_primary=false,updated_at=now() where i.id=target;
  update public.media_assets m set state='retired' where m.id=old_asset;
  if not exists(select 1 from public.product_images i where i.product_id=product and i.is_primary) then
    update public.product_images i set is_primary=true,updated_at=now() where i.id=(select j.id from public.product_images j where j.product_id=product and j.archived_at is null order by j.sort_order,j.id limit 1);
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
