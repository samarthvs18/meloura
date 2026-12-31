begin;

create function pg_temp.expect_error(statement text, expected text) returns void
language plpgsql as $$
begin
  execute statement;
  raise exception 'Expected SQLSTATE %', expected;
exception when others then
  if sqlstate <> expected then raise; end if;
end;
$$;

do $$
declare
  product uuid;
  variant uuid;
  collection uuid;
  guest_cart uuid;
  placed_order uuid;
  provider_order uuid;
  historical bigint;
begin
  insert into public.products(name,slug) values ('Synthetic test','m22-test') returning id into product;
  perform pg_temp.expect_error('insert into public.products(name,slug) values (''Duplicate'',''m22-test'')','23505');
  insert into public.product_variants(product_id,sku,name,piece_count,price_paise)
    values(product,'m22-test','Synthetic pack',17,4900) returning id into variant;
  insert into public.product_variants(product_id,sku,name,piece_count)
    values(product,'m22-unpriced','Draft pack',19);
  perform pg_temp.expect_error(format('insert into public.product_variants(product_id,sku,name,piece_count,price_paise) values (%L,''bad'',''Bad'',1,-1)',product),'23514');
  perform pg_temp.expect_error(format('insert into public.product_variants(product_id,sku,name,piece_count) values (%L,''bad'',''Bad'',0)',product),'23514');
  perform pg_temp.expect_error(format('insert into public.product_variants(product_id,sku,name,piece_count,active) values (%L,''bad'',''Bad'',1,true)',product),'23514');
  perform pg_temp.expect_error('insert into public.product_variants(product_id,sku,name,piece_count) values (gen_random_uuid(),''bad'',''Bad'',1)','23503');
  insert into public.collections(name,slug,informational) values ('Synthetic collection','m22-test',true) returning id into collection;
  insert into public.collection_products(collection_id,product_id) values(collection,product);
  perform pg_temp.expect_error(format('insert into public.collection_products values (%L,%L,0)',collection,product),'23505');
  insert into public.product_images(product_id,bucket,object_path,is_primary) values(product,'synthetic','one',true);
  perform pg_temp.expect_error(format('insert into public.product_images(product_id,bucket,object_path,is_primary) values(%L,''synthetic'',''two'',true)',product),'23505');
  insert into public.carts(guest_scope_hash) values('m22-synthetic') returning id into guest_cart;
  perform pg_temp.expect_error(format('insert into public.cart_items(cart_id,variant_id,quantity) values(%L,%L,0)',guest_cart,variant),'23514');
  insert into public.cart_items(cart_id,variant_id,quantity) values(guest_cart,variant,2);
  perform pg_temp.expect_error(format('insert into public.cart_items(cart_id,variant_id,quantity) values(%L,%L,1)',guest_cart,variant),'23505');
  perform pg_temp.expect_error(format('insert into public.inventory(variant_id,on_hand,reserved) values(%L,2,3)',variant),'23514');
  perform pg_temp.expect_error('insert into public.orders(public_ref,idempotency_scope,idempotency_key,request_hash,status) values(''invalid'',''test'',''invalid'',''hash'',''confirmed'')','23514');
  insert into public.orders(public_ref,idempotency_scope,idempotency_key,request_hash,status,contact_email,contact_phone,address_snapshot,policy_version,subtotal_paise,discount_paise,tax_paise,shipping_paise,total_paise,tax_inclusive)
  values('m22-test','test','test','hash','confirmed','guest@example.test','synthetic','{}','test',9800,0,0,0,9800,false) returning id into placed_order;
  insert into public.order_items(order_id,variant_id,sku_snapshot,product_name_snapshot,variant_name_snapshot,piece_count,quantity,unit_price_paise,line_subtotal_paise,line_discount_paise,line_tax_paise,line_total_paise,tax_inclusive)
  values(placed_order,variant,'m22-test','Synthetic','Pack',17,2,4900,9800,0,0,9800,false);
  perform pg_temp.expect_error(format('update public.product_variants set sku=''replacement'' where id=%L',variant),'23514');
  perform pg_temp.expect_error(format('update public.product_variants set piece_count=27 where id=%L',variant),'23514');
  update public.product_variants set price_paise=5300,archived_at=now() where id=variant;
  select unit_price_paise into strict historical from public.order_items where order_id=placed_order;
  if historical <> 4900 then raise exception 'Historical snapshot changed'; end if;
  perform pg_temp.expect_error(format('delete from public.product_variants where id=%L',variant),'23503');
  insert into public.payment_orders(order_id,provider,provider_order_id,operation_key,amount_paise)
  values(placed_order,'synthetic','provider-order','m22-test',9800) returning id into provider_order;
  insert into public.payments(order_id,payment_order_id,provider,provider_payment_id,amount_paise,status)
  values(placed_order,provider_order,'synthetic','provider-payment',9800,'authorized');
  perform pg_temp.expect_error(format('insert into public.payments(order_id,payment_order_id,provider,provider_payment_id,amount_paise,status) values(%L,%L,''synthetic'',''provider-payment'',9800,''authorized'')',placed_order,provider_order),'23505');
  insert into public.webhook_events(provider,external_event_key,payload_hash) values('synthetic','event','hash');
  perform pg_temp.expect_error('insert into public.webhook_events(provider,external_event_key,payload_hash) values(''synthetic'',''event'',''hash'')','23505');
end;
$$;

do $$
declare
  relation record;
begin
  for relation in select oid, relname, relrowsecurity from pg_class where relnamespace='public'::regnamespace and relkind='r'
  loop
    if not relation.relrowsecurity
      or has_table_privilege('anon',relation.oid,'insert,update,delete')
      or has_table_privilege('authenticated',relation.oid,'insert,update')
      or (relation.relname <> 'addresses' and has_table_privilege('authenticated',relation.oid,'delete'))
    then
      raise exception 'Browser-accessible relation: %',relation.relname;
    end if;
  end loop;
end;
$$;

do $$
declare
  before_public jsonb;
  before_staff jsonb;
begin
  before_public := public.catalogue_public_revision();
  before_staff := public.catalogue_staff_revision();
  begin
    insert into public.products(name,slug,status)
      values('Synthetic rollback fixture','m38-rollback','published');
    if public.catalogue_public_revision() = before_public
       or public.catalogue_staff_revision() = before_staff then
      raise exception 'Mutation did not advance catalogue revision inside transaction';
    end if;
    raise exception 'Synthetic rollback' using errcode='P3388';
  exception when sqlstate 'P3388' then null;
  end;
  if public.catalogue_public_revision() <> before_public
     or public.catalogue_staff_revision() <> before_staff then
    raise exception 'Rolled back mutation advanced a catalogue revision';
  end if;
end;
$$;

set local role anon;
select pg_temp.expect_error('select * from public.products','42501');
reset role;
set local role authenticated;
select pg_temp.expect_error('select * from public.orders','42501');
select pg_temp.expect_error('update public.staff_members set active=true','42501');
reset role;
rollback;
