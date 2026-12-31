begin;
create table public.staff_invitations (
 id uuid primary key default gen_random_uuid(),
 email text not null check(email=lower(email)),
 user_id uuid references auth.users(id) on delete set null,
 invited_by uuid references auth.users(id) on delete set null,
 role text not null check(role in ('manager','fulfilment')),
 status text not null default 'sending' check(status in ('sending','pending','failed','cancelled','accepted')),
 expires_at timestamptz not null default (now()+interval '24 hours'),
 created_at timestamptz not null default now()
);
create unique index staff_invitation_open_email on public.staff_invitations(email) where status in ('sending','pending');
alter table public.staff_invitations enable row level security;
revoke all on public.staff_invitations from public, anon, authenticated;
grant select,insert,update,delete on public.staff_invitations to service_role;

-- Service callers must verify AAL2 and identity first. Lock and recheck the actor
-- alongside target changes; staff management and audit are one transaction.
create function public.staff_change(actor uuid,target uuid,new_role text,action text,request_id text) returns void
language plpgsql security invoker set search_path = '' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(2491601);
 if actor=target or not exists(select 1 from public.staff_members s where s.user_id=actor and s.active and s.role='owner') then
  raise exception 'Staff management denied' using errcode='42501';
 end if;
 if not exists(select 1 from public.staff_members s where s.user_id=target and s.active and s.role<>'owner') then
  raise exception 'Protected or missing membership' using errcode='42501';
 end if;
 if action='revoke' then
  update public.staff_members s set active=false,updated_at=now() where s.user_id=target;
 elsif action='change_role' and new_role in ('manager','fulfilment') then
  update public.staff_members s set role=new_role, refund_allowed=false,finance_allowed=false,updated_at=now() where s.user_id=target;
 else raise exception 'Invalid action' using errcode='22023';
 end if;
 insert into public.audit_logs(actor_id,actor_type,action,entity_type,entity_id,request_id)
 values(actor,'staff',action,'staff_members',target,request_id);
end; $$;

create function public.staff_accept_invitation(actor uuid, verified_email text, correlation_id text) returns void
language plpgsql security invoker set search_path = '' as $$
declare invitation public.staff_invitations%rowtype;
begin
 select * into invitation from public.staff_invitations
 where user_id=actor and email=lower(verified_email) and status='pending' and expires_at>now() for update;
 if not found then raise exception 'No pending invitation' using errcode='42501'; end if;
 if not exists(select 1 from public.staff_members s where s.user_id=invitation.invited_by and s.active and s.role='owner') then
  raise exception 'Invitation no longer authorized' using errcode='42501';
 end if;
 insert into public.staff_members(user_id,role,active,invited_by) values(actor,invitation.role,true,invitation.invited_by);
 update public.staff_invitations set status='accepted' where id=invitation.id;
 insert into public.audit_logs(actor_id,actor_type,action,entity_type,entity_id,request_id)
 values(actor,'staff','accept_invitation','staff_invitations',invitation.id,correlation_id);
end; $$;
revoke all on function public.staff_change(uuid,uuid,text,text,text), public.staff_accept_invitation(uuid,text,text) from public,anon,authenticated;
grant execute on function public.staff_change(uuid,uuid,text,text,text), public.staff_accept_invitation(uuid,text,text) to service_role;
commit;
