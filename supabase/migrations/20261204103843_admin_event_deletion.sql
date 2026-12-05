-- Allow RaceDeck admins to remove events in any lifecycle state when no
-- participant, payment, legal acceptance, result, or support history depends
-- on the event. All event setup and the deletion audit entry are handled in
-- one transaction; existing restrictive foreign keys remain the final guard.

create or replace function private.allow_waiver_delete_with_draft_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if current_setting('racedeck.deleting_admin_event_id', true) = old.event_id::text
     and not exists (
       select 1 from public.event_waiver_acceptances a
       where a.event_waiver_id = old.id
     ) then
    return old;
  end if;

  if current_setting('racedeck.deleting_draft_event_id', true) is distinct from old.event_id::text
     or not exists (
       select 1 from public.events e
       where e.id = old.event_id and e.lifecycle_status = 'draft'
         and e.review_status in ('not_submitted', 'needs_changes', 'rejected')
     )
     or exists (select 1 from public.event_waiver_acceptances a where a.event_waiver_id = old.id) then
    raise exception 'Event waiver versions cannot be deleted';
  end if;
  return old;
end;
$$;

create or replace function public.guard_event_review_snapshot()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event_id uuid;
  v_event public.events%rowtype;
begin
  if tg_op = 'DELETE' then
    v_event_id := old.event_id;
  elsif tg_op = 'UPDATE' then
    if old.event_id <> new.event_id then
      raise exception 'Moving event configuration between events is not allowed';
    end if;
    v_event_id := new.event_id;
  else
    v_event_id := new.event_id;
  end if;

  select * into v_event from public.events where id = v_event_id for update;
  if tg_op = 'DELETE'
     and current_setting('racedeck.deleting_admin_event_id', true) = v_event_id::text then
    return old;
  end if;
  if v_event.lifecycle_status = 'draft' and v_event.review_status in ('pending_review', 'approved') then
    raise exception 'Event configuration is locked during review and after approval';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create or replace function public.guard_nested_event_review_snapshot()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event_id uuid;
  v_status public.event_review_status;
  v_lifecycle public.event_lifecycle_status;
begin
  if tg_table_name = 'event_registration_field_options' then
    if tg_op = 'DELETE' then
      select event_id into v_event_id from public.event_registration_fields where id = old.field_id;
    else
      select event_id into v_event_id from public.event_registration_fields where id = new.field_id;
    end if;
  else
    if tg_op = 'DELETE' then
      select event_id into v_event_id from public.race_kit_configs where id = old.config_id;
    else
      select event_id into v_event_id from public.race_kit_configs where id = new.config_id;
    end if;
  end if;

  select review_status, lifecycle_status into v_status, v_lifecycle
    from public.events where id = v_event_id for update;
  if tg_op = 'DELETE'
     and current_setting('racedeck.deleting_admin_event_id', true) = v_event_id::text then
    return old;
  end if;
  if v_lifecycle = 'draft' and v_status in ('pending_review', 'approved') then
    raise exception 'Event configuration is locked during review and after approval';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

revoke all on function private.allow_waiver_delete_with_draft_event() from public, anon, authenticated;

-- Keep audit rows immutable except for the event FK's required ON DELETE SET
-- NULL. The event UUID is still retained in resource_id and snapshots.
create or replace function private.prevent_immutable_platform_record_mutation()
returns trigger
language plpgsql
set search_path = public, private
as $$
begin
  if tg_op = 'UPDATE'
     and old.event_id is not null
     and new.event_id is null
     and (to_jsonb(new) - 'event_id') = (to_jsonb(old) - 'event_id') then
    return new;
  end if;
  raise exception 'Platform audit records are immutable';
end;
$$;

create or replace function public.delete_admin_event(p_event_id uuid, p_actor_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event public.events%rowtype;
  v_actor_role text;
begin
  select r.role::text into v_actor_role
  from public.racedeck_internal_user_roles r
  where r.user_id = p_actor_user_id
    and r.is_active
    and r.role in ('admin'::public.racedeck_internal_role, 'super_admin'::public.racedeck_internal_role)
  order by case r.role when 'super_admin'::public.racedeck_internal_role then 0 else 1 end
  limit 1;

  if v_actor_role is null then
    raise exception using errcode = '42501', message = 'RaceDeck admin permission required';
  end if;

  select * into v_event from public.events where id = p_event_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Event not found'; end if;

  if exists (select 1 from public.registrations where event_id = p_event_id)
     or exists (select 1 from public.payments where event_id = p_event_id)
     or exists (select 1 from public.event_waiver_acceptances where event_id = p_event_id)
     or exists (select 1 from public.result_batches where event_id = p_event_id)
     or exists (select 1 from public.event_result_audit_logs where event_id = p_event_id)
     or exists (select 1 from public.support_cases where event_id = p_event_id)
     or exists (select 1 from public.platform_fees where event_id = p_event_id)
     or exists (select 1 from public.payment_receipts where event_id = p_event_id)
     or exists (select 1 from public.invoices where event_id = p_event_id)
     or exists (select 1 from public.certificates where event_id = p_event_id) then
    raise exception using
      errcode = 'P0001',
      message = 'This event has participant, payment, legal, result, certificate, or support history and cannot be permanently deleted. Cancel or archive it to preserve those records.';
  end if;

  -- Event-scoped guard triggers allow deletion only while this transaction is
  -- removing this event. Any other protected reference aborts the transaction.
  perform pg_catalog.set_config('racedeck.deleting_admin_event_id', p_event_id::text, true);
  delete from public.bibs where event_id = p_event_id;
  delete from public.race_kit_configs where event_id = p_event_id;
  delete from public.promo_codes where event_id = p_event_id;
  delete from public.announcements where event_id = p_event_id;
  delete from public.event_reminder_settings where event_id = p_event_id;
  delete from public.event_certificate_settings where event_id = p_event_id;

  delete from public.event_waivers where event_id = p_event_id;
  delete from public.events where id = p_event_id;
  if not found then raise exception using errcode = 'P0001', message = 'Event could not be deleted'; end if;
  perform pg_catalog.set_config('racedeck.deleting_admin_event_id', '', true);

  insert into public.audit_logs (
    actor_user_id, actor_role_context, organization_id,
    action, resource_type, resource_id, previous_values
  ) values (
    p_actor_user_id, v_actor_role, v_event.organization_id,
    'admin_event_deleted', 'event', v_event.id,
    jsonb_build_object(
      'name', v_event.name,
      'lifecycle_status', v_event.lifecycle_status,
      'review_status', v_event.review_status
    )
  );
end;
$$;

revoke all on function public.delete_admin_event(uuid, uuid) from public, anon, authenticated;
grant execute on function public.delete_admin_event(uuid, uuid) to service_role;

notify pgrst, 'reload schema';
