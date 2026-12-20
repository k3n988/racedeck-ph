-- Keep registration capacity reserved while a PayMongo Checkout Session is
-- still active. The hold-expiry job expires the provider session first; this
-- migration prevents the SQL slot functions from releasing its holds early.

create or replace function public.registration_hold_has_active_payment(p_hold_id uuid)
returns boolean
language sql
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.registrations r
    join public.payments p
      on p.registration_id = r.id
      or (
        jsonb_typeof(p.metadata -> 'registration_ids') = 'array'
        and (p.metadata -> 'registration_ids') ? r.id::text
      )
    where r.hold_id = p_hold_id
      and p.gateway = 'paymongo'
      and (
        p.status in ('pending', 'processing')
        or (p.status = 'succeeded' and r.status = 'pending_payment')
      )
  );
$$;

revoke execute on function public.registration_hold_has_active_payment(uuid) from public, anon, authenticated;
grant execute on function public.registration_hold_has_active_payment(uuid) to service_role;

create or replace function public.reserve_registration_slot(
  p_event_id uuid,
  p_category_id uuid,
  p_user_id uuid,
  p_session_id text,
  p_expires_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event_capacity integer;
  v_max_slots integer;
  v_confirmed_count integer;
  v_event_confirmed_count integer;
  v_event_active_holds integer;
  v_category_active_holds integer;
  v_hold_id uuid;
begin
  if p_expires_at <= now() then
    raise exception 'Slot hold expiry must be in the future';
  end if;

  select overall_capacity into v_event_capacity
  from public.events where id = p_event_id for update;
  if not found then raise exception 'Event does not exist'; end if;

  select max_slots, confirmed_count into v_max_slots, v_confirmed_count
  from public.race_categories
  where id = p_category_id and event_id = p_event_id
  for update;
  if not found then raise exception 'Category does not belong to event'; end if;

  update public.registration_holds h
  set status = 'expired'
  where h.event_id = p_event_id
    and h.status = 'active'
    and h.expires_at <= now()
    and not public.registration_hold_has_active_payment(h.id);

  select count(*) into v_event_confirmed_count
  from public.registrations
  where event_id = p_event_id and status = 'confirmed';

  select count(*) into v_event_active_holds
  from public.registration_holds h
  where h.event_id = p_event_id and h.status = 'active'
    and (h.expires_at > now() or public.registration_hold_has_active_payment(h.id));

  if v_event_capacity is not null and v_event_confirmed_count + v_event_active_holds >= v_event_capacity then
    return null;
  end if;

  select count(*) into v_category_active_holds
  from public.registration_holds h
  where h.category_id = p_category_id and h.status = 'active'
    and (h.expires_at > now() or public.registration_hold_has_active_payment(h.id));

  if v_max_slots is not null and v_confirmed_count + v_category_active_holds >= v_max_slots then
    return null;
  end if;

  insert into public.registration_holds (event_id, category_id, user_id, session_id, status, expires_at)
  values (p_event_id, p_category_id, p_user_id, p_session_id, 'active', p_expires_at)
  returning id into v_hold_id;
  return v_hold_id;
end;
$$;

revoke execute on function public.reserve_registration_slot(uuid, uuid, uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.reserve_registration_slot(uuid, uuid, uuid, text, timestamptz) to service_role;

create or replace function public.expire_stale_holds()
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_count integer;
begin
  update public.registration_holds h
  set status = 'expired'
  where h.status = 'active'
    and h.expires_at < now()
    and not public.registration_hold_has_active_payment(h.id);

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke execute on function public.expire_stale_holds() from public, anon, authenticated;
grant execute on function public.expire_stale_holds() to service_role;
