-- Run as one transaction through pnpm db:seed:catalogue.
do $seed$
begin
  -- A unique, private marker serializes initializers and survives business edits.
  insert into public.site_settings (key, value)
    values ('internal.catalogue_initialized.v1', 'true'::jsonb)
    on conflict (key) do nothing;
  if not found then
    raise notice 'Confirmed catalogue initialization already recorded';
    return;
  end if;

  insert into public.products (id, name, slug, sort_order)
  values
    ('91339ba7-8d39-4385-9701-ff21a34e2001', 'Ivory Pistachio', 'ivory-pistachio', 0),
    ('91339ba7-8d39-4385-9701-ff21a34e2002', 'Hazel Amour', 'hazel-amour', 1),
    ('91339ba7-8d39-4385-9701-ff21a34e2003', 'Midnight Biscoff', 'midnight-biscoff', 2),
    ('91339ba7-8d39-4385-9701-ff21a34e2004', 'The Rum Affair', 'the-rum-affair', 3);

  insert into public.product_variants (id, product_id, sku, name, piece_count, price_paise, currency)
  select ('3beb93f4-8f0a-4560-9068-b628' || lpad(product_no::text,4,'0') || lpad(pieces::text,4,'0'))::uuid,
         ('91339ba7-8d39-4385-9701-ff21a34e200' || product_no)::uuid,
         'ML-' || sku_prefix || '-' || pieces,
         pieces || case when pieces = 1 then ' Piece' else ' Pieces' end,
         pieces, price, 'INR'
  from (values
    (1,'IP',1,2500), (1,'IP',2,4900), (1,'IP',3,9500), (1,'IP',6,15900), (1,'IP',8,21500),
    (2,'HA',1,2500), (2,'HA',2,4500), (2,'HA',3,8500), (2,'HA',6,14500), (2,'HA',8,18900),
    (3,'MB',1,2900), (3,'MB',2,5900), (3,'MB',3,10500), (3,'MB',6,18900), (3,'MB',8,24900),
    (4,'RA',1,2500), (4,'RA',2,4500), (4,'RA',3,8900), (4,'RA',6,15500), (4,'RA',8,20500)
  ) as packs(product_no, sku_prefix, pieces, price);

  insert into public.collections (id, name, slug, description, sort_order, informational)
  values
    ('8bf88013-b512-44f1-8d33-20cd14660e01', 'The Chocolate Menu', 'the-chocolate-menu', null, 0, false),
    ('8bf88013-b512-44f1-8d33-20cd14660e02', 'The Nut & Fruit Atelier', 'nut-and-fruit-atelier',
      E'Introducing The Nut & Fruit Atelier.\n\nA delicious blend of rich chocolate, crunchy nuts, dried fruits and a whole lot of love. Made to make every bite special!', 1, true);

  insert into public.collection_products (collection_id, product_id, sort_order)
  select '8bf88013-b512-44f1-8d33-20cd14660e01', id, sort_order
  from public.products where id in (
    '91339ba7-8d39-4385-9701-ff21a34e2001', '91339ba7-8d39-4385-9701-ff21a34e2002',
    '91339ba7-8d39-4385-9701-ff21a34e2003', '91339ba7-8d39-4385-9701-ff21a34e2004'
  );

  insert into public.site_settings (key, value)
  values ('brand', '{"name":"MÉLOURA","tagline":"Somewhere between craving and poetry.","instagram":"themeloura.in"}');
end;
$seed$;
