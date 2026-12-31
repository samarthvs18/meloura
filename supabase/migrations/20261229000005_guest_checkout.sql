begin;

create table public.guest_checkouts (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null unique references public.carts(id) on delete restrict,
  version integer not null default 1 check(version>0),
  cart_version integer not null check(cart_version>0),
  contact jsonb,
  address jsonb,
  quotes jsonb not null default '[]',
  selected_quote uuid,
  reservation_id uuid unique references public.stock_reservations(id) on delete restrict,
  commercial jsonb,
  hold_attempts smallint not null default 0 check(hold_attempts between 0 and 3),
  status text not null default 'draft' check(status in ('draft','reserved','expired','cancelled','reconciliation')),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null default clock_timestamp()+interval '24 hours',
  correlation_id uuid not null
);
create table public.guest_checkout_receipts (
  checkout_id uuid references public.guest_checkouts(id) on delete cascade,
  operation_id uuid,
  action text not null,
  command_digest text not null,
  primary key(checkout_id,operation_id)
);
alter table public.guest_checkouts enable row level security;
alter table public.guest_checkout_receipts enable row level security;
revoke all on public.guest_checkouts,public.guest_checkout_receipts from public,anon,authenticated,service_role;

create function public.guest_checkout_command(scope_hash text, command jsonb, correlation uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  checkout public.guest_checkouts%rowtype;
  hold public.stock_reservations%rowtype;
  cart jsonb;
  quote jsonb;
  hold_result jsonb;
  lines jsonb;
  methods jsonb;
  action text := command->>'action';
  operation uuid := (command->>'operationId')::uuid;
  digest text := encode(sha256(convert_to(command::text,'UTF8')),'hex');
  replay public.guest_checkout_receipts%rowtype;
  stamp timestamptz;
begin
  if action is null or action not in ('read','start','contact','address','quotes','select','reconcile','confirm','cancel')
    or (action<>'read' and operation is null) then
    raise exception 'Invalid checkout command' using errcode='22023';
  end if;
  if action<>'read' then perform pg_advisory_xact_lock(2491601); end if;
  stamp:=clock_timestamp();
  cart:=public.guest_cart_view(scope_hash);
  if cart is null then
    if action='read' then return null; end if;
    raise exception 'Cart unavailable' using errcode='P0002';
  end if;
  select * into checkout from public.guest_checkouts where cart_id=(cart->>'id')::uuid;
  if action='start' and not found then
    if cart->>'version'<>command->>'cartVersion' or not (cart->>'ready')::boolean then
      raise exception 'Cart requires review' using errcode='40001';
    end if;
    insert into public.guest_checkouts(cart_id,cart_version,correlation_id)
      values((cart->>'id')::uuid,(cart->>'version')::int,correlation) returning * into checkout;
  end if;
  if checkout.id is null then
    if action='read' then return null; end if;
    raise exception 'Checkout unavailable' using errcode='P0002';
  end if;
  if checkout.reservation_id is not null then
    select * into hold from public.stock_reservations where id=checkout.reservation_id;
  end if;
  if checkout.expires_at<=stamp then
    if action='read' then return null; end if;
    raise exception 'Checkout expired' using errcode='P0002';
  end if;
  if operation is not null then
    select * into replay from public.guest_checkout_receipts where checkout_id=checkout.id and operation_id=operation;
    if found and replay.command_digest<>digest then
      raise exception 'Checkout operation conflict' using errcode='40001';
    end if;
  end if;
  if replay.operation_id is null and action='start' then
    if checkout.status in ('cancelled','expired') then
      if checkout.hold_attempts>=3 or checkout.updated_at+interval '1 minute'>stamp
        or cart->>'version'<>command->>'cartVersion' or not (cart->>'ready')::boolean then
        raise exception 'Checkout restart unavailable' using errcode='40001';
      end if;
      update public.guest_checkouts set reservation_id=null,commercial=null,contact=null,address=null,
        quotes='[]',selected_quote=null,status='draft',cart_version=(cart->>'version')::int,
        version=version+1,updated_at=stamp where id=checkout.id returning * into checkout;
      hold:=null;
    end if;
    if (select count(*) from public.guest_checkout_receipts where checkout_id=checkout.id)<100 then
      insert into public.guest_checkout_receipts values(checkout.id,operation,action,digest);
    end if;
  end if;
  if replay.operation_id is null and action not in ('read','start') then
    if checkout.id is distinct from (command->>'checkoutId')::uuid or checkout.version is distinct from (command->>'version')::int then
      raise exception 'Checkout changed' using errcode='40001';
    end if;
    if action not in ('cancel','reconcile') and (select count(*) from public.guest_checkout_receipts where checkout_id=checkout.id)>=100 then
      raise exception 'Checkout operation limit' using errcode='23514';
    end if;
    if checkout.status in ('cancelled','expired','reconciliation') then
      raise exception 'Checkout is closed' using errcode='40001';
    end if;
    if checkout.status='reserved' and action not in ('reconcile','cancel') then
      raise exception 'Cancel the hold before changing checkout' using errcode='40001';
    end if;
    if action='contact' then
      checkout.contact:=command->'contact';
    elsif action='address' then
      if checkout.address is distinct from command->'address' then
        checkout.quotes:='[]';
        checkout.selected_quote:=null;
      end if;
      checkout.address:=command->'address';
    elsif action='reconcile' and checkout.status='draft' then
      if checkout.cart_version<>(cart->>'version')::int then
        checkout.quotes:='[]';
        checkout.selected_quote:=null;
        checkout.cart_version:=(cart->>'version')::int;
      else
        return public.guest_checkout_command(scope_hash,jsonb_build_object('action','read'),correlation);
      end if;
    elsif action in ('quotes','select','confirm') then
      if checkout.contact is null or checkout.address is null
        or checkout.cart_version<>(cart->>'version')::int or not (cart->>'ready')::boolean then
        raise exception 'Checkout requires review' using errcode='40001';
      end if;
      select coalesce(jsonb_agg(candidate),'[]') into methods
      from jsonb_to_recordset(coalesce(command->'options','[]')) as candidate(method text, "chargePaise" integer, "estimate" text)
      where candidate.method in ('local','domestic') and candidate."chargePaise" between 1 and 100000
        and not exists(select 1 from jsonb_array_elements(cart->'items') l
          join public.products p on p.id=(l->>'productId')::uuid
          where not coalesce(case candidate.method when 'local' then p.local_enabled else p.national_enabled end,false));
      if action='quotes' then
        select coalesce(jsonb_agg(value||jsonb_build_object('id',gen_random_uuid(),'expiresAt',stamp+interval '10 minutes','review',cart->>'review')),'[]')
          into checkout.quotes from jsonb_array_elements(methods);
        checkout.selected_quote:=null;
      else
        select value into quote from jsonb_array_elements(checkout.quotes)
          where value->>'id'=case when action='select' then command->>'quoteId' else checkout.selected_quote::text end
          and (value->>'expiresAt')::timestamptz>stamp and value->>'review'=cart->>'review';
        if quote is null or exists(select 1 from jsonb_array_elements(cart->'items') l
          join public.products p on p.id=(l->>'productId')::uuid
          where not coalesce(case quote->>'method' when 'local' then p.local_enabled else p.national_enabled end,false)) then
          raise exception 'Quote unavailable' using errcode='40001';
        end if;
        if action='select' then
          checkout.selected_quote:=(quote->>'id')::uuid;
        else
          if checkout.hold_attempts>=3 or checkout.expires_at <= stamp+interval '15 minutes'
            or (cart->>'expiresAt')::timestamptz <= stamp+interval '15 minutes' then
            raise exception 'Checkout hold limit' using errcode='23514';
          end if;
          checkout.hold_attempts:=checkout.hold_attempts+1;
          select jsonb_agg(jsonb_build_object('variant_id',l->>'variantId','quantity',l->'quantity','expected_paise',l->'pricePaise'))
            into lines from jsonb_array_elements(cart->'items') l;
          hold_result:=public.shared_stock_reservation_create(checkout.id,operation,lines,correlation,900);
          checkout.reservation_id:=(hold_result->>'id')::uuid;
          checkout.commercial:=cart;
          checkout.status:='reserved';
          select * into hold from public.stock_reservations where id=checkout.reservation_id;
        end if;
      end if;
    elsif action in ('cancel','reconcile') then
      if checkout.reservation_id is null then
        checkout.status:='cancelled';
      elsif hold.reconciliation_required or hold.order_id is not null or hold.status='committed' then
        checkout.status:='reconciliation';
      elsif hold.status='expired' then checkout.status:='expired';
      elsif hold.status='released' then checkout.status:='cancelled';
      elsif hold.expires_at<=stamp or action='cancel' then
        hold_result:=public.shared_stock_reservation_transition(checkout.id,hold.id,operation,
          case when hold.expires_at<=stamp then 'expire' else 'release' end,
          'Guest checkout lifecycle',correlation);
        checkout.status:=case hold_result->>'status' when 'expired' then 'expired' else 'cancelled' end;
        select * into hold from public.stock_reservations where id=checkout.reservation_id;
      elsif action='reconcile' then
        return public.guest_checkout_command(scope_hash,jsonb_build_object('action','read'),correlation);
      end if;
      if checkout.status in ('cancelled','expired') then checkout.contact:=null; checkout.address:=null; end if;
    end if;
    update public.guest_checkouts set contact=checkout.contact,address=checkout.address,quotes=checkout.quotes,
      selected_quote=checkout.selected_quote,cart_version=checkout.cart_version,status=checkout.status,
      reservation_id=checkout.reservation_id,commercial=checkout.commercial,version=checkout.version+1,updated_at=stamp
      where id=checkout.id returning * into checkout;
    insert into public.guest_checkout_receipts values(checkout.id,operation,action,digest);
  end if;
  return jsonb_build_object('id',checkout.id,'version',checkout.version,'cartVersion',checkout.cart_version,
    'status',checkout.status,'contact',checkout.contact,'address',checkout.address,
    'quotes',(select coalesce(jsonb_agg(value-'review'),'[]') from jsonb_array_elements(checkout.quotes)),
    'selectedQuote',checkout.selected_quote,'cart',coalesce(checkout.commercial,cart),'cartChanged',checkout.cart_version<>(cart->>'version')::int,
    'reservation',case when hold.id is not null then jsonb_build_object('id',hold.id,'status',hold.status,'expiresAt',hold.expires_at,'reconciliationRequired',hold.reconciliation_required) end,
    'payablePaise',null,'expiresAt',checkout.expires_at,'serverTime',clock_timestamp());
end;
$$;
revoke all on function public.guest_checkout_command(text,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.guest_checkout_command(text,jsonb,uuid) to service_role;
commit;
