-- Archive events without removing their participant, payment, or legal history.
-- Removing an archived event from admin listings is a soft removal: the event
-- row remains as the relational anchor for historical records.

alter table public.events
  add column admin_removed_at timestamptz,
  add column admin_removed_by uuid references auth.users(id) on delete set null;

create index events_admin_visible_updated_idx
  on public.events (updated_at desc)
  where admin_removed_at is null;

create or replace function public.archive_admin_event(p_event_id uuid, p_actor_user_id uuid)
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
  if v_event.admin_removed_at is not null then
    raise exception using errcode = 'P0001', message = 'This event has already been removed from admin listings';
  end if;

  if v_event.lifecycle_status <> 'archived' then
    update public.events
      set lifecycle_status = 'archived',
          registration_availability = 'closed',
          updated_at = now()
      where id = p_event_id;

    insert into public.event_status_history (event_id, from_status, to_status, changed_by)
    values (p_event_id, v_event.lifecycle_status, 'archived', p_actor_user_id);

    insert into public.audit_logs (
      actor_user_id, actor_role_context, organization_id, event_id,
      action, resource_type, resource_id, previous_values, new_values
    ) values (
      p_actor_user_id, v_actor_role, v_event.organization_id, p_event_id,
      'admin_event_archived', 'event', p_event_id,
      jsonb_build_object('lifecycle_status', v_event.lifecycle_status, 'registration_availability', v_event.registration_availability),
      jsonb_build_object('lifecycle_status', 'archived', 'registration_availability', 'closed')
    );
  end if;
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
  if v_event.lifecycle_status <> 'archived' then
    raise exception using errcode = 'P0001', message = 'Archive this event before removing it from admin listings';
  end if;
  if v_event.admin_removed_at is not null then
    raise exception using errcode = 'P0001', message = 'This event has already been removed from admin listings';
  end if;

  update public.events
    set admin_removed_at = now(), admin_removed_by = p_actor_user_id, updated_at = now()
    where id = p_event_id;

  insert into public.audit_logs (
    actor_user_id, actor_role_context, organization_id, event_id,
    action, resource_type, resource_id, previous_values, new_values
  ) values (
    p_actor_user_id, v_actor_role, v_event.organization_id, p_event_id,
    'admin_event_removed_from_listings', 'event', p_event_id,
    jsonb_build_object('name', v_event.name, 'lifecycle_status', v_event.lifecycle_status, 'admin_removed_at', v_event.admin_removed_at),
    jsonb_build_object('name', v_event.name, 'lifecycle_status', v_event.lifecycle_status, 'admin_removed_at', now(), 'history_preserved', true)
  );
end;
$$;

revoke all on function public.archive_admin_event(uuid, uuid) from public, anon, authenticated;
grant execute on function public.archive_admin_event(uuid, uuid) to service_role;
revoke all on function public.delete_admin_event(uuid, uuid) from public, anon, authenticated;
grant execute on function public.delete_admin_event(uuid, uuid) to service_role;

notify pgrst, 'reload schema';
