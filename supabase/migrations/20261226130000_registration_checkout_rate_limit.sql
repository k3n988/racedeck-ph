create table if not exists public.registration_checkout_rate_limits (
  bucket_key text primary key,
  window_started_at timestamptz not null,
  window_seconds integer not null check (window_seconds between 1 and 86400),
  request_count integer not null check (request_count >= 0),
  updated_at timestamptz not null default now()
);

create index if not exists registration_checkout_rate_limits_updated_at_idx
  on public.registration_checkout_rate_limits (updated_at);

alter table public.registration_checkout_rate_limits enable row level security;
revoke all on public.registration_checkout_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on public.registration_checkout_rate_limits to service_role;

drop function if exists public.consume_registration_checkout_quota(text, uuid, integer, integer, integer, integer);

create or replace function public.consume_registration_checkout_quota(
  p_client_key text,
  p_event_id uuid,
  p_event_max integer,
  p_event_window_seconds integer,
  p_client_max integer,
  p_client_window_seconds integer
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_client_bucket text;
  v_event_bucket text;
  v_client_count integer;
  v_event_count integer;
  v_client_started timestamptz;
  v_event_started timestamptz;
  v_retry_after integer;
  v_now timestamptz := now();
begin
  if p_client_key is null or p_client_key !~ '^[0-9a-f]{64}$'
     or p_event_id is null
     or p_event_max is null or p_event_max < 1 or p_event_max > 1000
     or p_event_window_seconds is null or p_event_window_seconds < 1 or p_event_window_seconds > 86400
     or p_client_max is null or p_client_max < 1 or p_client_max > 5000
     or p_client_window_seconds is null or p_client_window_seconds < 1 or p_client_window_seconds > 86400 then
    raise exception 'Invalid registration checkout quota request';
  end if;

  v_client_bucket := 'client:' || p_client_key;
  v_event_bucket := 'event:' || p_event_id::text || ':' || p_client_key;
  -- Lock in a consistent order and serialize both bucket checks for this IP.
  perform pg_advisory_xact_lock(hashtextextended(v_client_bucket, 0));
  perform pg_advisory_xact_lock(hashtextextended(v_event_bucket, 0));

  select request_count, window_started_at into v_client_count, v_client_started
    from public.registration_checkout_rate_limits where bucket_key = v_client_bucket;
  select request_count, window_started_at into v_event_count, v_event_started
    from public.registration_checkout_rate_limits where bucket_key = v_event_bucket;

  if v_client_started is null or v_client_started + make_interval(secs => p_client_window_seconds) <= v_now then
    v_client_count := 0;
    v_client_started := v_now;
  end if;
  if v_event_started is null or v_event_started + make_interval(secs => p_event_window_seconds) <= v_now then
    v_event_count := 0;
    v_event_started := v_now;
  end if;
  if v_client_count >= p_client_max or v_event_count >= p_event_max then
    v_retry_after := greatest(
      case when v_client_count >= p_client_max then ceil(extract(epoch from (v_client_started + make_interval(secs => p_client_window_seconds) - v_now)))::integer else 0 end,
      case when v_event_count >= p_event_max then ceil(extract(epoch from (v_event_started + make_interval(secs => p_event_window_seconds) - v_now)))::integer else 0 end
    );
    return greatest(v_retry_after, 1);
  end if;

  insert into public.registration_checkout_rate_limits (bucket_key, window_started_at, window_seconds, request_count, updated_at)
    values (v_client_bucket, v_client_started, p_client_window_seconds, v_client_count + 1, v_now)
  on conflict (bucket_key) do update set
    window_started_at = excluded.window_started_at,
    window_seconds = excluded.window_seconds,
    request_count = excluded.request_count,
    updated_at = excluded.updated_at;
  insert into public.registration_checkout_rate_limits (bucket_key, window_started_at, window_seconds, request_count, updated_at)
    values (v_event_bucket, v_event_started, p_event_window_seconds, v_event_count + 1, v_now)
  on conflict (bucket_key) do update set
    window_started_at = excluded.window_started_at,
    window_seconds = excluded.window_seconds,
    request_count = excluded.request_count,
    updated_at = excluded.updated_at;

  -- Keep inactive client/event counters bounded without doing work on every call.
  if mod(extract(epoch from v_now)::bigint, 100) = 0 then
    delete from public.registration_checkout_rate_limits
      where updated_at < v_now - interval '2 days';
  end if;
  return 0;
end;
$$;

revoke all on function public.consume_registration_checkout_quota(text, uuid, integer, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_registration_checkout_quota(text, uuid, integer, integer, integer, integer) to service_role;
