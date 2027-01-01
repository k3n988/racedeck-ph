create table if not exists public.organization_member_presence (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  last_seen_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);

create index if not exists organization_member_presence_last_seen_idx
  on public.organization_member_presence (organization_id, last_seen_at desc);

alter table public.organization_member_presence enable row level security;
revoke all on public.organization_member_presence from anon, authenticated;
grant all on public.organization_member_presence to service_role;

create or replace function public.heartbeat_organization_member_presence(p_organization_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.organization_member_presence (organization_id, user_id, last_seen_at)
  values (p_organization_id, p_user_id, now())
  on conflict (organization_id, user_id) do update
    set last_seen_at = excluded.last_seen_at
    where public.organization_member_presence.last_seen_at < now() - interval '30 seconds';
end;
$$;

revoke all on function public.heartbeat_organization_member_presence(uuid, uuid) from public, anon, authenticated;
grant execute on function public.heartbeat_organization_member_presence(uuid, uuid) to service_role;

create or replace function public.get_organization_member_auth_profiles(p_organization_id uuid, p_user_ids uuid[])
returns table (id uuid, email text, invited_at timestamptz, last_sign_in_at timestamptz)
language sql
security definer
set search_path = ''
as $$
  select users.id, users.email::text, users.invited_at, users.last_sign_in_at
  from auth.users as users
  where cardinality(coalesce(p_user_ids, '{}'::uuid[])) <= 500
    and users.id = any(coalesce(p_user_ids, '{}'::uuid[]))
    and exists (
      select 1
      from public.organization_members as members
      where members.organization_id = p_organization_id
        and members.user_id = users.id
    );
$$;

revoke all on function public.get_organization_member_auth_profiles(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.get_organization_member_auth_profiles(uuid, uuid[]) to service_role;

create or replace function public.lookup_internal_user_id_by_email(p_email text)
returns uuid
language sql
security definer
set search_path = ''
as $$
  select users.id
  from auth.users as users
  where p_email is not null
    and length(p_email) <= 320
    and lower(btrim(users.email)) = lower(btrim(p_email))
  limit 1;
$$;

revoke all on function public.lookup_internal_user_id_by_email(text) from public, anon, authenticated;
grant execute on function public.lookup_internal_user_id_by_email(text) to service_role;
