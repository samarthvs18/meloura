-- Use a verified disposable seeded database. All fixture writes roll back.
begin;
create temporary table catalogue_timings (
  dataset integer, query text, elapsed_ms double precision
);

do $benchmark$
declare
  dataset integer;
  existing integer;
  collection uuid;
  started timestamptz;
  sample integer;
begin

  select count(*) into existing from public.products;
  if existing <> 4 then raise exception 'Expected four seeded products'; end if;
  select id into collection from public.collections where slug='the-chocolate-menu';
  update public.products set status='published';
  update public.product_variants set active=true;
  update public.collections set status='published';
  foreach dataset in array array[4,25,100] loop
    with added as (
      insert into public.products (name,slug,status)
      select 'Synthetic QA Chocolate '||n, 'm28-perf-'||n, 'published'
      from generate_series(existing+1,dataset) n returning id,slug
    ), packs as (
      insert into public.product_variants (product_id,sku,name,piece_count,price_paise,active)
      select a.id,a.slug||'-'||n,'Synthetic pack',n,1000+n*137,true
      from added a cross join unnest(array[1,3,6,12,17]) n
    ), images as (
      insert into public.product_images(product_id,bucket,object_path,published)
      select id,'synthetic',slug||'/placeholder.png',true from added
    )
    insert into public.collection_products(collection_id,product_id)
    select collection,id from added;
    existing := dataset;
    for sample in 1..50 loop
      started := clock_timestamp();
      perform p.id, (select min(v.price_paise) from public.product_variants v
       where v.product_id=p.id and v.active and v.archived_at is null)
      from public.products p where p.status='published'
      order by p.name,p.id limit 20 offset case when dataset>20 then 10 else 0 end;
      insert into catalogue_timings values(dataset,'browse with pack price',1000*extract(epoch from clock_timestamp()-started));

      started := clock_timestamp();
      perform p.id, (select array_agg(v.price_paise order by v.piece_count)
       from public.product_variants v where v.product_id=p.id and v.active),
       (select array_agg(i.id order by i.sort_order,i.id) from public.product_images i where i.product_id=p.id and i.published)
      from public.products p where p.slug='ivory-pistachio' and p.status='published';
      insert into catalogue_timings values(dataset,'product detail',1000*extract(epoch from clock_timestamp()-started));

      started := clock_timestamp();
      perform p.id from public.collection_products m join public.products p on p.id=m.product_id
      where m.collection_id=collection and p.status='published' order by m.sort_order,p.id limit 20;
      insert into catalogue_timings values(dataset,'collection membership page',1000*extract(epoch from clock_timestamp()-started));

      started := clock_timestamp();
      perform id from public.products where name ilike '%Chocolate%' and status='published' order by name,id limit 20;
      insert into catalogue_timings values(dataset,'substring search',1000*extract(epoch from clock_timestamp()-started));
    end loop;
  end loop;
end;
$benchmark$;
select dataset,query,count(*) as samples,
 round(percentile_cont(0.50) within group(order by elapsed_ms)::numeric,3) as median_ms,
 round(percentile_cont(0.95) within group(order by elapsed_ms)::numeric,3) as p95_ms
from catalogue_timings group by dataset,query order by dataset,query;
explain (analyze,buffers) select id from public.products where slug='ivory-pistachio';
explain (analyze,buffers)
select p.id from public.collection_products m
join public.collections c on c.id=m.collection_id
join public.products p on p.id=m.product_id
where c.slug='the-chocolate-menu' and p.status='published'
order by m.sort_order,p.id limit 20;
rollback;
