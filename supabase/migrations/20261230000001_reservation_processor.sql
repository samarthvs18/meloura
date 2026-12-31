begin;

create table public.reservation_processor_runs (
  id uuid primary key,
  started_at timestamptz not null default clock_timestamp(),
  finished_at timestamptz,
  busy boolean not null default false,
  examined integer not null default 0,
  released integer not null default 0,
  flagged integer not null default 0,
  failed integer not null default 0
);

create table public.reservation_processor_issues (
  id uuid primary key default gen_random_uuid(),
  reservation_id uuid not null unique references public.stock_reservations(id) on delete restrict,
  category text not null,
  state text not null check (state in ('retry','review','resolved')),
  attempts integer not null default 1,
  detected_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  retry_at timestamptz,
  last_run_id uuid not null references public.reservation_processor_runs(id)
);
create index shared_stock_expiry_candidates on public.stock_reservations(expires_at,id)
  where checkout_scope is not null and status='active' and not reconciliation_required;
create index reservation_processor_recent_runs on public.reservation_processor_runs(started_at desc);
create index reservation_processor_open_issues on public.reservation_processor_issues(updated_at desc) where state<>'resolved';

alter table public.reservation_processor_runs enable row level security;
alter table public.reservation_processor_issues enable row level security;
revoke all on public.reservation_processor_runs,public.reservation_processor_issues from public,anon,authenticated,service_role;
grant select on public.reservation_processor_runs,public.reservation_processor_issues to service_role;

create function public.process_reservation_expiry(run_id uuid, batch_size integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  run public.reservation_processor_runs%rowtype;
  hold public.stock_reservations%rowtype;
  checkout public.guest_checkouts%rowtype;
  purchase public.orders%rowtype;
  issue text;
  attempts_done integer;
begin
  if run_id is null or batch_size is null or batch_size not between 1 and 25 then
    raise exception 'Invalid processor invocation' using errcode='22023';
  end if;
  insert into public.reservation_processor_runs(id) values(run_id) on conflict do nothing returning * into run;
  if not found then
    return (select to_jsonb(r) from public.reservation_processor_runs r where r.id=run_id);
  end if;
  if not pg_try_advisory_xact_lock(2491601) then
    update public.reservation_processor_runs set busy=true,finished_at=clock_timestamp() where id=run_id returning * into run;
    return to_jsonb(run);
  end if;
  for hold in
    select r.* from public.stock_reservations r
    where r.checkout_scope is not null and r.status='active' and not r.reconciliation_required
      and r.expires_at<=statement_timestamp()
      and not exists(select 1 from public.reservation_processor_issues i where i.reservation_id=r.id
        and (i.state='review' or (i.state='retry' and i.retry_at>clock_timestamp())))
    order by r.expires_at,r.id limit batch_size for update
  loop
    run.examined:=run.examined+1;
    begin
    issue:=null;
    select * into checkout from public.guest_checkouts where id=hold.checkout_scope and reservation_id=hold.id;
    if checkout.id is null then
      issue:='missing_checkout';
    elsif hold.order_id is not null then
      select * into purchase from public.orders where id=hold.order_id for update;
      if purchase.id is null or purchase.checkout_id is distinct from checkout.id or checkout.status<>'converted' then
        issue:='order_association';
      elsif exists(select 1 from public.payment_orders where order_id=purchase.id)
        or exists(select 1 from public.payments where order_id=purchase.id)
        or exists(select 1 from public.shipments where order_id=purchase.id)
        or not purchase.simulated or purchase.status<>'draft' then
        issue:='commercial_or_payment_review';
      end if;
    elsif checkout.status<>'reserved' then
      issue:='checkout_state';
    end if;
    if issue is null and (
      not exists(select 1 from public.stock_reservation_allocations where reservation_id=hold.id)
      or exists(
        select 1 from (
          select product_id,sum(pack_pieces::bigint*pack_quantity) as pieces
            from public.stock_reservation_lines where reservation_id=hold.id group by product_id
        ) demand full join (
          select pool_product_id,pieces from public.stock_reservation_allocations where reservation_id=hold.id
        ) allocation on allocation.pool_product_id=demand.product_id
        where demand.pieces is distinct from allocation.pieces
          or not coalesce((public.inventory_integrity(allocation.pool_product_id)->>'consistent')::boolean,false)
          or (select b.held_pieces from public.inventory_pools b where b.product_id=allocation.pool_product_id)
            is distinct from (select coalesce(sum(a.pieces),0) from public.stock_reservation_allocations a
              join public.stock_reservations r on r.id=a.reservation_id and r.status='active'
              where a.pool_product_id=allocation.pool_product_id)
      )
    ) then issue:='allocation_integrity'; end if;
    if issue is not null then
      perform public.shared_stock_reservation_transition(hold.checkout_scope,hold.id,run_id,'flag','Expiry processor review',run_id);
      insert into public.reservation_processor_issues(reservation_id,category,state,last_run_id)
        values(hold.id,issue,'review',run_id)
        on conflict(reservation_id) do update set category=excluded.category,state='review',
          updated_at=clock_timestamp(),retry_at=null,last_run_id=run_id;
      run.flagged:=run.flagged+1;
      continue;
    end if;
      if hold.order_id is null then
        perform public.shared_stock_reservation_transition(checkout.id,hold.id,run_id,'expire','Expiry processor deadline',run_id);
      else
        perform public.local_order_cancel(purchase.id,purchase.version::integer,run_id,null,run_id);
      end if;
      update public.guest_checkouts set status='expired',version=version+1,updated_at=clock_timestamp()
        where id=checkout.id and hold.order_id is null;
      update public.reservation_processor_issues set state='resolved',updated_at=clock_timestamp(),retry_at=null,last_run_id=run_id
        where reservation_id=hold.id;
      run.released:=run.released+1;
    exception when others then
      insert into public.reservation_processor_issues(reservation_id,category,state,retry_at,last_run_id)
        values(hold.id,case when SQLSTATE in ('40001','40P01','55P03') then 'retryable_contention' else 'transition_failed' end,
          'retry',clock_timestamp()+interval '1 minute',run_id)
        on conflict(reservation_id) do update set attempts=reservation_processor_issues.attempts+1,
          updated_at=clock_timestamp(),last_run_id=run_id,
          retry_at=clock_timestamp()+make_interval(secs => 60*(2^least(reservation_processor_issues.attempts,2))::integer)
        returning attempts into attempts_done;
      if attempts_done>=3 then
        perform public.shared_stock_reservation_transition(hold.checkout_scope,hold.id,run_id,'flag','Expiry retry budget exhausted',run_id);
        update public.reservation_processor_issues set state='review',retry_at=null,updated_at=clock_timestamp()
          where reservation_id=hold.id;
        run.flagged:=run.flagged+1;
      end if;
      run.failed:=run.failed+1;
    end;
  end loop;
  update public.reservation_processor_runs set finished_at=clock_timestamp(),examined=run.examined,
    released=run.released,flagged=run.flagged,failed=run.failed where id=run_id returning * into run;
  return to_jsonb(run);
end;
$$;

create function public.reservation_processor_backlog()
returns integer language sql stable security definer set search_path='' as $$
  select count(*)::integer from (
    select 1 from public.stock_reservations where checkout_scope is not null and status='active'
      and not reconciliation_required and expires_at<=statement_timestamp() limit 1001
  ) overdue;
$$;
revoke all on function public.process_reservation_expiry(uuid,integer),public.reservation_processor_backlog() from public,anon,authenticated;
grant execute on function public.process_reservation_expiry(uuid,integer),public.reservation_processor_backlog() to service_role;
create function public.check_shared_terminal_allocations()
returns trigger language plpgsql set search_path='' as $$
begin
  if not exists(select 1 from public.stock_reservation_allocations where reservation_id=old.id)
    or exists(
      select 1 from (
        select product_id,sum(pack_pieces::bigint*pack_quantity) as pieces
        from public.stock_reservation_lines where reservation_id=old.id group by product_id
      ) demand full join (
        select pool_product_id,pieces from public.stock_reservation_allocations where reservation_id=old.id
      ) actual on actual.pool_product_id=demand.product_id
      where demand.pieces is distinct from actual.pieces
    ) then raise exception 'Reservation allocations require review' using errcode='23514'; end if;
  return new;
end;
$$;
create trigger check_shared_terminal_allocations before update of status on public.stock_reservations
  for each row when (old.checkout_scope is not null and old.status='active'
    and new.status in ('committed','expired','released')) execute function public.check_shared_terminal_allocations();
revoke all on function public.check_shared_terminal_allocations() from public,anon,authenticated;
create or replace function public.local_order_cancel(target uuid, expected_version integer, operation uuid, actor uuid, correlation uuid)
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
  update public.guest_checkouts set status=destination,version=version+1,contact=null,address=null,updated_at=clock_timestamp()
    where id=purchase.checkout_id and reservation_id=hold.id and status='converted';
  if not found then raise exception 'Order checkout association changed' using errcode='40001'; end if;
  insert into public.order_status_history(order_id,from_status,to_status,reason,actor_id,event_key)
    values(target,'draft',destination,'Unpaid local order closed',actor,event_id);
  insert into public.audit_logs(actor_id,actor_type,action,entity_type,entity_id,request_id)
    values(actor,case when actor is null then 'guest' else 'staff' end,'order.'||destination,'order',target,correlation::text);
  return public.local_order_view(target,actor is null);
end;
$$;

create or replace function public.guest_local_order(scope_hash text, command jsonb, correlation uuid)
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
    if session.version<>(command->>'version')::int+(case when purchase.status in ('cancelled','expired') then 2 else 1 end) then raise exception 'Checkout changed' using errcode='40001'; end if;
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
commit;
