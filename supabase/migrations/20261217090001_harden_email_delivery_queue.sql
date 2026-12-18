alter table public.email_messages
  add column if not exists next_attempt_at timestamptz;

alter table public.email_messages
  drop constraint if exists email_messages_delivery_timestamps;

alter table public.email_messages
  add constraint email_messages_delivery_timestamps check (
    (status = 'queued' and sent_at is null and delivered_at is null)
    or (status in ('sending', 'uncertain', 'failed') and delivered_at is null)
    or (status = 'accepted' and sent_at is not null and delivered_at is null)
    or (status in ('bounced', 'suppressed', 'complained') and delivered_at is null)
    or (status = 'delivered' and sent_at is not null and delivered_at is not null)
  );

drop index if exists public.email_messages_status_queued_idx;
create index email_messages_status_queued_idx
  on public.email_messages (status, next_attempt_at, queued_at)
  where status in ('queued', 'failed');

create table if not exists public.email_suppressions (
  id uuid primary key default gen_random_uuid(),
  normalized_email text not null unique,
  reason text not null check (reason in ('permanent_bounce', 'complaint')),
  provider_event_id text not null,
  created_at timestamptz not null default now(),
  constraint email_suppressions_normalized_email check (normalized_email = lower(btrim(normalized_email)))
);
alter table public.email_suppressions enable row level security;
revoke all on public.email_suppressions from anon, authenticated;
grant select, insert, update on public.email_suppressions to service_role;

-- A shared database reservation enforces SES sandbox rate limits even when
-- multiple cron or admin workers run at the same time.
create table if not exists public.email_delivery_throttle (
  provider text primary key,
  next_allowed_at timestamptz not null
);
alter table public.email_delivery_throttle enable row level security;
revoke all on public.email_delivery_throttle from anon, authenticated;
grant select, insert, update on public.email_delivery_throttle to service_role;

create or replace function public.reserve_email_delivery_slot(
  p_provider text,
  p_interval_ms integer
) returns timestamptz
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_slot timestamptz;
  v_interval interval;
begin
  if p_provider <> 'amazon_ses_v2' or p_interval_ms < 100 or p_interval_ms > 60000 then
    raise exception 'Invalid email delivery throttle request';
  end if;
  v_interval := make_interval(secs => p_interval_ms::numeric / 1000);
  insert into public.email_delivery_throttle (provider, next_allowed_at)
  values (p_provider, now() + v_interval)
  on conflict (provider) do update
    set next_allowed_at = greatest(public.email_delivery_throttle.next_allowed_at, now()) + v_interval
  returning next_allowed_at - v_interval into v_slot;
  return v_slot;
end;
$$;
revoke all on function public.reserve_email_delivery_slot(text, integer) from public, anon, authenticated;
grant execute on function public.reserve_email_delivery_slot(text, integer) to service_role;

create or replace function public.is_email_suppressed(p_email text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1 from public.email_suppressions
    where normalized_email = lower(btrim(p_email))
  );
$$;
revoke all on function public.is_email_suppressed(text) from public, anon, authenticated;
grant execute on function public.is_email_suppressed(text) to service_role;

create or replace function public.suppress_email_address(
  p_email text,
  p_reason text,
  p_provider_event_id text
) returns void
language sql
security invoker
set search_path = ''
as $$
  insert into public.email_suppressions (normalized_email, reason, provider_event_id)
  values (lower(btrim(p_email)), p_reason, p_provider_event_id)
  on conflict (normalized_email) do update
    set reason = excluded.reason, provider_event_id = excluded.provider_event_id;
$$;
revoke all on function public.suppress_email_address(text, text, text) from public, anon, authenticated;
grant execute on function public.suppress_email_address(text, text, text) to service_role;
