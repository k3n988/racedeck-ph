create table if not exists public.registration_upload_rate_limits (
  client_key text primary key check (client_key ~ '^[a-f0-9]{64}$'),
  window_started_at timestamptz not null,
  upload_count integer not null check (upload_count between 1 and 1000)
);

create index if not exists registration_upload_rate_limits_window_idx
  on public.registration_upload_rate_limits (window_started_at);

alter table public.registration_upload_rate_limits enable row level security;
revoke all on public.registration_upload_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on public.registration_upload_rate_limits to service_role;

create or replace function public.consume_registration_upload_quota(
  p_client_key text,
  p_max_uploads integer,
  p_window_seconds integer
) returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_allowed boolean := false;
  v_window interval;
begin
  if p_client_key is null or p_client_key !~ '^[a-f0-9]{64}$'
    or p_max_uploads is null or p_max_uploads < 1 or p_max_uploads > 100
    or p_window_seconds is null or p_window_seconds < 60 or p_window_seconds > 86400 then
    raise exception 'Invalid registration upload quota request';
  end if;

  delete from public.registration_upload_rate_limits
  where window_started_at < now() - interval '24 hours';

  v_window := pg_catalog.make_interval(secs => p_window_seconds);
  insert into public.registration_upload_rate_limits (client_key, window_started_at, upload_count)
  values (p_client_key, now(), 1)
  on conflict (client_key) do update
    set window_started_at = case
          when public.registration_upload_rate_limits.window_started_at + v_window <= now() then now()
          else public.registration_upload_rate_limits.window_started_at
        end,
        upload_count = case
          when public.registration_upload_rate_limits.window_started_at + v_window <= now() then 1
          else public.registration_upload_rate_limits.upload_count + 1
        end
    where public.registration_upload_rate_limits.window_started_at + v_window <= now()
       or public.registration_upload_rate_limits.upload_count < p_max_uploads
  returning true into v_allowed;

  return coalesce(v_allowed, false);
end;
$$;

revoke all on function public.consume_registration_upload_quota(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_registration_upload_quota(text, integer, integer) to service_role;
