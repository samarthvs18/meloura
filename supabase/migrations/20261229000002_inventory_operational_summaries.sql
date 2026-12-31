begin;
create unique index inventory_integrity_flag_operation on public.audit_logs ((after_data->>'operationId'))
  where action='inventory_integrity_flag';
create function public.inventory_period_summary(target uuid, from_date date default null, to_date date default null)
returns jsonb language sql stable security definer set search_path='' as $$
  with totals as (
    select coalesce(sum(delta_on_hand) filter (where delta_on_hand>0 and pool_operation<>'open'),0) as additions,
      coalesce(-sum(delta_on_hand) filter (where delta_on_hand<0),0) as reductions,
      coalesce(sum(delta_on_hand) filter (where movement_type='production'),0) as production,
      coalesce(-sum(delta_on_hand) filter (where movement_type='damage'),0) as damage,
      coalesce(-sum(delta_on_hand) filter (where movement_type='wastage'),0) as wastage,
      coalesce(-sum(delta_on_hand) filter (where movement_type='expiry'),0) as expiry,
      count(*) filter (where movement_type='reversal') as reversals
    from public.inventory_movements
    where pool_product_id=target
      and (from_date is null or created_at >= from_date::timestamp at time zone 'UTC')
      and (to_date is null or created_at < (to_date+1)::timestamp at time zone 'UTC')
  )
  select to_jsonb(totals) || jsonb_build_object('countDiscrepancies',(
    select count(*) from public.inventory_counts where pool_product_id=target and recorded<>counted
      and (from_date is null or created_at >= from_date::timestamp at time zone 'UTC')
      and (to_date is null or created_at < (to_date+1)::timestamp at time zone 'UTC')
  )) from totals;
$$;
revoke all on function public.inventory_period_summary(uuid,date,date) from public,anon,authenticated;
grant execute on function public.inventory_period_summary(uuid,date,date) to service_role;
commit;
