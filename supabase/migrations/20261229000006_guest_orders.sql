begin;
alter table public.orders
  add column checkout_id uuid unique references public.guest_checkouts(id) on delete restrict,
  add column simulated boolean not null default false,
  add column contact_name text,
  add column delivery_snapshot jsonb;
do $$
declare constraint_name text;
begin
  select conname into strict constraint_name from pg_constraint
    where conrelid='public.orders'::regclass and contype='c' and pg_get_constraintdef(oid) like '%num_nulls%';
  execute format('alter table public.orders drop constraint %I',constraint_name);
end;
$$;
alter table public.orders add constraint order_commercial_totals check (
  (simulated and checkout_id is not null and status in ('draft','cancelled','expired','exception')
    and total_paise is null and tax_paise is null and discount_paise is null and shipping_paise is null)
  or (not simulated and checkout_id is null and (status='draft' or (
    num_nulls(subtotal_paise,discount_paise,tax_paise,shipping_paise,total_paise,tax_inclusive,contact_email,contact_phone,address_snapshot,policy_version)=0
    and total_paise=subtotal_paise-discount_paise+shipping_paise+case when tax_inclusive then 0 else tax_paise end
    and jsonb_typeof(address_snapshot)='object')))
);
alter table public.guest_checkouts drop constraint guest_checkouts_status_check;
alter table public.guest_checkouts add constraint guest_checkouts_status_check
  check(status in ('draft','reserved','expired','cancelled','reconciliation','converted'));
alter table public.order_items alter column line_discount_paise drop not null,
  alter column line_tax_paise drop not null, alter column line_total_paise drop not null,
  alter column tax_inclusive drop not null;
alter table public.order_items add constraint order_item_subtotal_consistent
  check(line_subtotal_paise=unit_price_paise::numeric*quantity);
create unique index order_checkout_hold_unique on public.stock_reservations(order_id)
  where order_id is not null and checkout_scope is not null;

create function public.local_order_view(target uuid, private_details boolean)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',o.id,'reference',o.public_ref,'status',o.status,'version',o.version,
    'createdAt',o.created_at,'expiresAt',o.reserved_until,'subtotalPaise',o.subtotal_paise,'payablePaise',null,
    'simulated',true,'paymentStatus','unpaid','fulfilmentStatus','not_ready',
    'delivery',o.delivery_snapshot,
    'reservation',(select jsonb_build_object('id',h.id,'status',h.status,'expiresAt',h.expires_at,
      'reconciliationRequired',h.reconciliation_required)
      from public.stock_reservations h where h.order_id=o.id and h.checkout_scope=o.checkout_id),
    'contact',case when private_details then
      jsonb_build_object('name',o.contact_name,'email',o.contact_email,'mobile',o.contact_phone) end,
    'address',case when private_details then o.address_snapshot end,
    'items',coalesce((select jsonb_agg(jsonb_build_object('name',i.product_name_snapshot,'pack',i.variant_name_snapshot,
      'pieces',i.piece_count,'quantity',i.quantity,'unitPaise',i.unit_price_paise,'subtotalPaise',i.line_subtotal_paise)
      order by i.id) from public.order_items i where i.order_id=o.id),'[]'),
    'history',coalesce((select jsonb_agg(jsonb_build_object('status',h.to_status,'at',h.created_at)
      order by h.created_at,h.id) from public.order_status_history h where h.order_id=o.id),'[]'))
  from public.orders o where o.simulated and o.id=target;
$$;

create function public.guest_local_order(scope_hash text, command jsonb, correlation uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  session public.guest_checkouts%rowtype;
  allocation public.stock_reservations%rowtype;
  purchase public.orders%rowtype;
  cart public.carts%rowtype;
  quote jsonb;
  stamp timestamptz;
  subtotal numeric;
  operation uuid := (command->>'operationId')::uuid;
  fingerprint text := encode(sha256(convert_to(command::text,'UTF8')),'hex');
begin
  if command->>'action'='create' then perform pg_advisory_xact_lock(2491601); end if;
  stamp:=clock_timestamp();
  select * into cart from public.carts where guest_scope_hash=scope_hash and profile_id is null
    and expires_at>stamp and status in ('active','converted')
    and (command->>'checkoutId' is null or exists(
      select 1 from public.guest_checkouts k where k.id=(command->>'checkoutId')::uuid and k.cart_id=carts.id
    ))
    and (command->>'orderId' is null or exists(
      select 1 from public.orders o join public.guest_checkouts k on k.id=o.checkout_id
      where o.id=(command->>'orderId')::uuid and k.cart_id=carts.id
    ))
    order by case when command->>'action'='read' and status='converted' then 0 else 1 end,created_at desc limit 1;
  if cart.id is null then return null; end if;
  select * into session from public.guest_checkouts where cart_id=cart.id;
  if session.id is null then return null; end if;
  select * into purchase from public.orders where checkout_id=session.id;
  if command->>'action'='read' then return public.local_order_view(purchase.id,true); end if;
  if command->>'action'='cancel' and purchase.id=(command->>'orderId')::uuid then
    return public.local_order_cancel(purchase.id,(command->>'version')::int,operation,null,correlation);
  end if;
  if command->>'action'<>'create' or operation is null or (command->>'checkoutId')::uuid is distinct from session.id
    then raise exception 'Order request unavailable' using errcode='P0002'; end if;
  if purchase.id is not null then
    if purchase.idempotency_key=operation::text and purchase.request_hash is distinct from fingerprint then
      raise exception 'Order operation conflict' using errcode='40001';
    end if;
    if session.version<>(command->>'version')::int+1 then raise exception 'Checkout changed' using errcode='40001'; end if;
    return public.local_order_view(purchase.id,true);
  end if;
  if cart.status<>'active' or session.status<>'reserved' or session.version is distinct from (command->>'version')::int
    or session.expires_at<=stamp or session.cart_version<>cart.version
    or session.contact is null or session.address is null or session.commercial is null
    then raise exception 'Checkout unavailable' using errcode='40001'; end if;
  select * into allocation from public.stock_reservations
    where id=session.reservation_id and checkout_scope=session.id for update;
  if not found or allocation.status<>'active' or allocation.reconciliation_required or allocation.order_id is not null
    or allocation.expires_at<=stamp+interval '30 seconds'
    then raise exception 'Reservation unavailable' using errcode='40001'; end if;
  select value into quote from jsonb_array_elements(session.quotes)
    where value->>'id'=session.selected_quote::text and (value->>'expiresAt')::timestamptz>stamp
    and value->>'review'=session.commercial->>'review';
  if quote is null then raise exception 'Quote unavailable' using errcode='40001'; end if;
  select sum(l.subtotal_paise) into subtotal from public.stock_reservation_lines l where l.reservation_id=allocation.id;
  if subtotal is null or subtotal is distinct from (session.commercial->>'subtotalPaise')::numeric
    or exists(
      (select l.variant_id,l.pack_quantity,l.pack_pieces,l.unit_paise from public.stock_reservation_lines l where l.reservation_id=allocation.id)
      except
      (select (x->>'variantId')::uuid,(x->>'quantity')::int,(x->>'pieces')::int,(x->>'pricePaise')::bigint from jsonb_array_elements(session.commercial->'items') x)
    ) or (select count(*) from public.stock_reservation_lines where reservation_id=allocation.id)<>jsonb_array_length(session.commercial->'items')
    then raise exception 'Reservation does not match checkout' using errcode='23514'; end if;
  if exists(
    select 1 from (
      select product_id,sum(pack_pieces::bigint*pack_quantity) as pieces
      from public.stock_reservation_lines where reservation_id=allocation.id group by product_id
    ) demand full join (
      select pool_product_id,pieces from public.stock_reservation_allocations where reservation_id=allocation.id
    ) actual on actual.pool_product_id=demand.product_id
    where demand.pieces is distinct from actual.pieces
  ) then raise exception 'Reservation allocations do not match checkout' using errcode='23514'; end if;

  insert into public.orders(public_ref,checkout_id,simulated,contact_name,contact_email,contact_phone,address_snapshot,
    subtotal_paise,delivery_method,selected_provider,delivery_snapshot,reserved_until,idempotency_scope,idempotency_key,request_hash)
  values('ML-LOCAL-'||replace(gen_random_uuid()::text,'-',''),session.id,true,session.contact->>'name',
    session.contact->>'email',session.contact->>'mobile',session.address,subtotal,quote->>'method','simulation',
    (quote-'review')||jsonb_build_object('mode','simulation','currency','INR'),allocation.expires_at,session.id::text,operation::text,fingerprint)
  returning * into purchase;
  insert into public.order_items(order_id,variant_id,sku_snapshot,product_name_snapshot,variant_name_snapshot,
    piece_count,quantity,unit_price_paise,line_subtotal_paise)
  select purchase.id,l.variant_id,v.sku,l.product_name,v.name,l.pack_pieces,l.pack_quantity,l.unit_paise,l.subtotal_paise
    from public.stock_reservation_lines l join public.product_variants v on v.id=l.variant_id
    where l.reservation_id=allocation.id;
  update public.stock_reservations set order_id=purchase.id where id=allocation.id;
  insert into public.order_status_history(order_id,to_status,reason,event_key)
    values(purchase.id,'draft','Local simulated order created',purchase.id::text||':create');
  update public.guest_checkouts set status='converted',version=version+1,contact=null,address=null where id=session.id;
  update public.carts set status='converted' where id=cart.id;
  insert into public.audit_logs(actor_type,action,entity_type,entity_id,request_id)
    values('guest','order.create','order',purchase.id,correlation::text);
  return public.local_order_view(purchase.id,true);
end;
$$;
revoke all on function public.local_order_view(uuid,boolean),public.guest_local_order(text,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.local_order_view(uuid,boolean),public.guest_local_order(text,jsonb,uuid) to service_role;
create function public.local_order_cancel(target uuid, expected_version integer, operation uuid, actor uuid, correlation uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  purchase public.orders%rowtype;
  hold public.stock_reservations%rowtype;
  destination text;
  event_id text := target::text||':'||operation::text;
begin
  perform pg_advisory_xact_lock(2491601);
  select * into purchase from public.orders where id=target and simulated for update;
  if not found then raise exception 'Order unavailable' using errcode='P0002'; end if;
  if exists(select 1 from public.order_status_history h where h.order_id=target and h.event_key=event_id and h.to_status in ('cancelled','expired')) then
    if purchase.version<>expected_version+1 then raise exception 'Order operation conflict' using errcode='40001'; end if;
    return public.local_order_view(target,actor is null);
  end if;
  select * into hold from public.stock_reservations where order_id=target and checkout_scope=purchase.checkout_id for update;
  if not found or purchase.status<>'draft' or purchase.version<>expected_version or hold.status<>'active'
    or hold.reconciliation_required
    or exists(select 1 from public.payment_orders where order_id=target)
    or exists(select 1 from public.payments where order_id=target)
    or exists(select 1 from public.shipments where order_id=target)
    then raise exception 'Order cannot be cancelled' using errcode='40001'; end if;
  destination:=case when hold.expires_at<=clock_timestamp() then 'expired' else 'cancelled' end;
  -- Keep the original association after invoking the existing release logic.
  -- Both writes and the transition share the same lock and transaction.
  update public.stock_reservations set order_id=null where id=hold.id;
  perform public.shared_stock_reservation_transition(purchase.checkout_id,hold.id,operation,
    case when destination='expired' then 'expire' else 'release' end,'Unpaid local order closed',correlation);
  update public.stock_reservations set order_id=target where id=hold.id;
  update public.orders set status=destination,version=version+1,updated_at=clock_timestamp() where id=target;
  insert into public.order_status_history(order_id,from_status,to_status,reason,actor_id,event_key)
    values(target,'draft',destination,'Unpaid local order closed',actor,event_id);
  insert into public.audit_logs(actor_id,actor_type,action,entity_type,entity_id,request_id)
    values(actor,case when actor is null then 'guest' else 'staff' end,'order.'||destination,'order',target,correlation::text);
  return public.local_order_view(target,actor is null);
end;
$$;
revoke all on function public.local_order_cancel(uuid,integer,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.local_order_cancel(uuid,integer,uuid,uuid,uuid) to service_role;
create function public.protect_local_order_snapshot()
returns trigger language plpgsql set search_path='' as $$
begin
  if tg_table_name='orders' then
    if old.simulated and (to_jsonb(old)-array['status','version','updated_at'])
      is distinct from (to_jsonb(new)-array['status','version','updated_at'])
      then raise exception 'Order snapshot is immutable' using errcode='23514'; end if;
  elsif exists(select 1 from public.orders where id=old.order_id and simulated) then
    raise exception 'Order line snapshot is immutable' using errcode='23514';
  end if;
  return new;
end;
$$;
create trigger protect_local_order before update on public.orders
  for each row execute function public.protect_local_order_snapshot();
create trigger protect_local_order_line before update on public.order_items
  for each row execute function public.protect_local_order_snapshot();
revoke all on function public.protect_local_order_snapshot() from public,anon,authenticated;
commit;
