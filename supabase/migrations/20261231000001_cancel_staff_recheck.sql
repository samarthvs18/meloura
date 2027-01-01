begin;
create or replace function public.local_order_cancel(target uuid, expected_version integer, operation uuid, actor uuid, correlation uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  purchase public.orders%rowtype;
  hold public.stock_reservations%rowtype;
  destination text;
  event_id text := target::text||':'||operation::text;
begin
  perform pg_advisory_xact_lock(2491601);
  -- Serialize the staff decision with membership revocation after the queue lock.
  -- Null actors are existing trusted guest and expiry paths.
  if actor is not null then
    perform 1 from public.staff_members s where s.user_id=actor and s.active
      and (s.role='owner' or (s.role='manager' and s.refund_allowed)) for share;
    if not found then raise exception 'Order permission denied' using errcode='42501'; end if;
  end if;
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
commit;
