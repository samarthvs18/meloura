begin;

create function pg_temp.assert_true(ok boolean, label text) returns void
language plpgsql as $$ begin
  if ok is distinct from true then raise exception 'Security assertion failed: %', label; end if;
end $$;

create function pg_temp.denied(statement text) returns void
language plpgsql as $$ begin
  execute statement;
  raise exception 'Expected insufficient_privilege';
exception when insufficient_privilege then null;
end $$;

insert into auth.users(id) values
 ('a0000000-0000-4000-8000-000000000001'),
 ('a0000000-0000-4000-8000-000000000002'),
 ('a0000000-0000-4000-8000-000000000003'),
 ('a0000000-0000-4000-8000-000000000004'),
 ('a0000000-0000-4000-8000-000000000005'),
 ('a0000000-0000-4000-8000-000000000006');
insert into public.profiles(id,name) values
 ('a0000000-0000-4000-8000-000000000001','Synthetic A'),
 ('a0000000-0000-4000-8000-000000000002','Synthetic B');
insert into public.staff_members(user_id,role,active,refund_allowed) values
 ('a0000000-0000-4000-8000-000000000003','owner',true,false),
 ('a0000000-0000-4000-8000-000000000004','manager',true,true),
 ('a0000000-0000-4000-8000-000000000005','fulfilment',true,false),
 ('a0000000-0000-4000-8000-000000000006','owner',false,false);

insert into public.products(id,name,slug,status,ingredients) values
 ('b0000000-0000-4000-8000-000000000001','Synthetic public','m24-visible','published',array['private test']),
 ('b0000000-0000-4000-8000-000000000002','Synthetic draft','m24-draft','draft',null),
 ('b0000000-0000-4000-8000-000000000003','Synthetic archive','m24-archived','archived',null);
insert into public.product_variants(id,product_id,sku,name,piece_count,price_paise,active) values
 ('c0000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000001','m24-v1','Synthetic',17,4321,true),
 ('c0000000-0000-4000-8000-000000000002','b0000000-0000-4000-8000-000000000002','m24-v2','Synthetic',17,4321,true),
 ('c0000000-0000-4000-8000-000000000003','b0000000-0000-4000-8000-000000000001','m24-v3','Synthetic',23,5432,false);
insert into public.product_images(product_id,variant_id,bucket,object_path,published) values
 ('b0000000-0000-4000-8000-000000000001',null,'synthetic','m24-public',true),
 ('b0000000-0000-4000-8000-000000000002',null,'synthetic','m24-draft',true),
 ('b0000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000003','synthetic','m24-inactive-variant',true);
insert into public.collections(id,name,slug,status) values
 ('d0000000-0000-4000-8000-000000000001','Synthetic public','m24-public','published'),
 ('d0000000-0000-4000-8000-000000000002','Synthetic draft','m24-hidden','draft');
insert into public.collection_products(collection_id,product_id) values
 ('d0000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000001'),
 ('d0000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000002'),
 ('d0000000-0000-4000-8000-000000000002','b0000000-0000-4000-8000-000000000001');
insert into public.carts(id,profile_id,guest_scope_hash) values
 ('e0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001',null),
 ('e0000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-000000000002',null),
 ('e0000000-0000-4000-8000-000000000003',null,'m24-guest');
update public.carts set expires_at=now()+interval '1 day' where id='e0000000-0000-4000-8000-000000000003';
insert into public.cart_items(cart_id,variant_id,quantity)
 select id,'c0000000-0000-4000-8000-000000000001',1 from public.carts where id::text like 'e0000000-%';
insert into public.addresses(profile_id,recipient,phone,line1,city,state,postal_code) values
 ('a0000000-0000-4000-8000-000000000001','Synthetic','test','A','Test','Test','111111'),
 ('a0000000-0000-4000-8000-000000000002','Synthetic','test','B','Test','Test','111111');
insert into public.orders(public_ref,profile_id,status,contact_email,contact_phone,address_snapshot,policy_version,subtotal_paise,discount_paise,tax_paise,shipping_paise,total_paise,tax_inclusive,idempotency_scope,idempotency_key,request_hash) values
 ('m24-A','a0000000-0000-4000-8000-000000000001','confirmed','a@example.test','test','{}','test',4321,0,0,0,4321,false,'test','m24-a','test'),
 ('m24-B','a0000000-0000-4000-8000-000000000002','confirmed','b@example.test','test','{}','test',4321,0,0,0,4321,false,'test','m24-b','test');

set local role anon;
select pg_temp.assert_true((select count(id) from public.products where slug like 'm24-%')=1,'public product visibility');
select pg_temp.assert_true((select count(id) from public.product_variants where id::text like 'c0000000-%')=1,'parent and active variant checks');
select pg_temp.assert_true((select count(id) from public.product_images where product_id::text like 'b0000000-%')=1,'draft parent and disabled variant media');
select pg_temp.denied('select bucket, object_path from public.product_images');
select pg_temp.denied('select image_bucket, image_path from public.collections');
select pg_temp.assert_true((select count(collection_id) from public.collection_products where collection_id::text like 'd0000000-%')=1,'hidden membership');
select pg_temp.denied('select ingredients from public.products');
select pg_temp.denied('select id from public.carts');
select pg_temp.denied($q$select public.guest_cart_view('m24-guest')$q$);
select pg_temp.denied('select * from public.cart_command_receipts');
select pg_temp.denied('select * from public.guest_checkouts');
select pg_temp.denied('select * from public.reservation_processor_runs');
select pg_temp.denied('select public.process_reservation_expiry(gen_random_uuid(),1)');
select pg_temp.denied($q$select public.guest_checkout_command('m24-guest','{"action":"read"}',gen_random_uuid())$q$);
select pg_temp.denied($q$select public.guest_local_order('m24-guest','{"action":"read"}',gen_random_uuid())$q$);
select pg_temp.denied('select public.staff_has_permission(''staff.manage'')');
select pg_temp.denied('update public.product_variants set price_paise=0');
reset role;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"a0000000-0000-4000-8000-000000000001","aal":"aal2","user_metadata":{"role":"owner"}}',true);
select pg_temp.assert_true((select count(id) from public.profiles)=1,'own profile');
select pg_temp.assert_true((select count(id) from public.addresses)=1,'own address');
select pg_temp.assert_true((select count(id) from public.carts)=1,'own cart');
select pg_temp.assert_true((select count(cart_id) from public.cart_items)=1,'own items');
select pg_temp.denied('select * from public.guest_checkout_receipts');
select pg_temp.denied('update public.guest_checkouts set status=''reserved''');
select pg_temp.denied($q$select public.guest_cart_command('m24-guest','{}')$q$);
select pg_temp.denied('select * from public.cart_command_receipts');
select pg_temp.assert_true((select count(id) from public.orders)=1,'own order');
select pg_temp.assert_true(not public.staff_has_permission('staff.manage'),'ignore user metadata');
select pg_temp.denied('select contact_email from public.orders');
select pg_temp.denied('select delivery_snapshot from public.orders');
select pg_temp.denied('select * from public.reservation_processor_issues');
select pg_temp.denied('select public.reservation_processor_backlog()');
select pg_temp.denied('select public.local_order_view(gen_random_uuid(),true)');
select pg_temp.denied('select public.local_order_cancel(gen_random_uuid(),1,gen_random_uuid(),null,gen_random_uuid())');
select pg_temp.denied('update public.addresses set profile_id=gen_random_uuid()');
select pg_temp.denied('update public.profiles set status=''disabled''');
select pg_temp.denied('update public.orders set total_paise=0');
select pg_temp.denied('update public.payments set status=''captured''');
select pg_temp.denied('update public.shipments set status=''delivered''');
select pg_temp.denied('update public.staff_members set role=''owner''');
select pg_temp.denied('update public.inventory set on_hand=1');
select pg_temp.denied('delete from public.audit_logs');
select pg_temp.denied($q$insert into public.addresses(profile_id,recipient,phone,line1,city,state,postal_code)
 values ('a0000000-0000-4000-8000-000000000002','Synthetic','test','forged','Test','Test','111111')$q$);
update public.profiles set name='Synthetic self edit' where id='a0000000-0000-4000-8000-000000000001';
update public.profiles set name='Forbidden edit' where id='a0000000-0000-4000-8000-000000000002';
select set_config('request.jwt.claims','{"sub":"a0000000-0000-4000-8000-000000000002","aal":"aal1"}',true);
select pg_temp.assert_true((select name from public.profiles)='Synthetic B','other row unchanged');
select pg_temp.assert_true((select public_ref from public.orders)='m24-B','customer B owns its order');
select set_config('request.jwt.claims','{"sub":"a0000000-0000-4000-8000-000000000003","aal":"aal2"}',true);
select pg_temp.assert_true(public.staff_has_permission('staff.manage') and public.staff_has_permission('catalogue.publish'),'owner AAL2');
select pg_temp.denied('update public.staff_members set active=false');
select set_config('request.jwt.claims','{"sub":"a0000000-0000-4000-8000-000000000003","aal":"aal1"}',true);
select pg_temp.assert_true(not public.staff_has_permission('staff.manage'),'require AAL2');
select set_config('request.jwt.claims','{"sub":"a0000000-0000-4000-8000-000000000004","aal":"aal2"}',true);
select pg_temp.assert_true(public.staff_has_permission('pricing.manage') and public.staff_has_permission('refund.initiate') and not public.staff_has_permission('finance.read'),'manager limits');
select set_config('request.jwt.claims','{"sub":"a0000000-0000-4000-8000-000000000005","aal":"aal2"}',true);
select pg_temp.assert_true(public.staff_has_permission('order.fulfil') and not public.staff_has_permission('inventory.adjust') and not public.staff_has_permission('pricing.manage'),'fulfilment limits');
select set_config('request.jwt.claims','{"sub":"a0000000-0000-4000-8000-000000000006","aal":"aal2"}',true);
select pg_temp.assert_true(not public.staff_has_permission('staff.manage'),'revoked membership');
reset role;
set local role service_role;
select pg_temp.denied('delete from public.audit_logs');
select pg_temp.denied('select * from public.cart_command_receipts');
select pg_temp.assert_true(public.guest_cart_view('m24-guest')->>'id'='e0000000-0000-4000-8000-000000000003','trusted cart scope');
reset role;
select pg_temp.assert_true((select price_paise from public.product_variants where sku='m24-v1')=4321,'price remains unchanged');
select pg_temp.assert_true((select count(*) from public.addresses where line1='forged')=0,'forged address absent');
select pg_temp.assert_true(not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public'),'no application realtime registration');
rollback;
