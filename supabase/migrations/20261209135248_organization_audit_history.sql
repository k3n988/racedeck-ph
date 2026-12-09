-- Extend the existing immutable audit store for organization team history.
alter table public.audit_logs
  add column actor_name text,
  add column actor_role text,
  add column module text not null default 'system',
  add column entity_label text,
  add column description text;

-- Audit history is immutable, so foreign-key set-null actions are not suitable
-- here: deleting an actor/event would otherwise attempt to mutate old records.
alter table public.audit_logs
  drop constraint if exists audit_logs_actor_user_id_fkey,
  drop constraint if exists audit_logs_event_id_fkey,
  drop constraint if exists audit_logs_organization_id_fkey;

alter table public.audit_logs
  drop constraint audit_logs_resource_type_allowed;

alter table public.audit_logs
  add constraint audit_logs_resource_type_allowed check (resource_type in (
    'organization', 'event', 'registration', 'payment', 'refund', 'payout',
    'bib', 'race_kit_claim', 'result', 'result_batch', 'certificate',
    'legal_document', 'event_waiver', 'role_permission', 'platform_setting',
    'communication', 'support_case', 'content_block', 'team_member',
    'payment_profile', 'race_category'
  ));

alter table public.audit_logs
  alter column module set default 'system',
  alter column module set not null;

alter table public.audit_logs
  add constraint audit_logs_module_allowed check (module in (
    'team_management', 'event_management', 'participant_management', 'payments',
    'race_kit_management', 'bib_management', 'race_results',
    'organization_settings', 'reports', 'system'
  ));

create or replace function private.prepare_organization_audit_log()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.module = 'system' then
    new.module := case new.resource_type
      when 'organization' then 'organization_settings'
      when 'event' then 'event_management'
      when 'registration' then 'participant_management'
      when 'payment' then 'payments'
      when 'refund' then 'payments'
      when 'payout' then 'payments'
      when 'bib' then 'bib_management'
      when 'race_kit_claim' then 'race_kit_management'
      when 'result' then 'race_results'
      when 'result_batch' then 'race_results'
      when 'payment_profile' then 'payments'
      when 'team_member' then 'team_management'
      when 'role_permission' then 'team_management'
      when 'race_category' then 'event_management'
      else 'system'
    end;
  end if;
  if new.description is null then
    new.description := initcap(replace(new.action, '_', ' '));
  end if;
  if new.actor_role is null then
    new.actor_role := coalesce(new.actor_role_context, (
      select om.role::text
      from public.organization_members om
      where om.organization_id = new.organization_id
        and om.user_id = new.actor_user_id
      limit 1
    ));
  end if;
  if new.actor_name is null and new.actor_user_id is not null then
    select nullif(btrim(concat_ws(' ', profile.first_name, profile.last_name)), '')
      into new.actor_name
      from public.user_profiles profile
      where profile.id = new.actor_user_id;
  end if;
  return new;
end;
$$;

create trigger audit_logs_snapshot_fields_trigger
  before insert on public.audit_logs
  for each row execute function private.prepare_organization_audit_log();

create index audit_logs_organization_module_time_idx
  on public.audit_logs (organization_id, module, occurred_at desc, id desc);
create index audit_logs_organization_action_time_idx
  on public.audit_logs (organization_id, action, occurred_at desc, id desc);
create index audit_logs_organization_actor_time_idx
  on public.audit_logs (organization_id, actor_user_id, occurred_at desc, id desc);

-- Owner-only organization access. Internal platform policies remain independent.
create policy audit_logs_organization_owner_read
  on public.audit_logs for select to authenticated
  using (
    organization_id is not null
    and exists (
      select 1
      from public.organization_members om
      where om.organization_id = audit_logs.organization_id
        and om.user_id = (select auth.uid())
        and om.role = 'owner'
        and om.is_active = true
    )
  );

grant select on public.audit_logs to authenticated;
revoke insert, update, delete, truncate, references, trigger
  on public.audit_logs from anon, authenticated;

comment on column public.audit_logs.actor_name is
  'Actor name snapshot captured at write time; historical rows remain immutable and may have no snapshot.';
comment on column public.audit_logs.actor_role is
  'Organization role snapshot captured at write time; historical rows fall back to the role context.';
comment on column public.audit_logs.module is
  'Stable organization-facing module identifier used for filtering; historical rows are classified at read time.';
comment on column public.audit_logs.entity_label is
  'Human-readable affected-record label; must not contain sensitive data.';

-- Keep sensitive staff-access updates and their audit entries in one transaction.
create or replace function public.update_organization_member_audited(
  p_member_id uuid,
  p_organization_id uuid,
  p_actor_user_id uuid,
  p_actor_name text,
  p_actor_role text,
  p_update_role boolean,
  p_role public.organization_role,
  p_update_event_access boolean,
  p_restricted_event_ids uuid[],
  p_update_active boolean,
  p_is_active boolean
)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_member public.organization_members%rowtype;
  v_role public.organization_role;
  v_event_ids uuid[];
  v_is_active boolean;
  v_old jsonb := '{}'::jsonb;
  v_new jsonb := '{}'::jsonb;
  v_role_changed boolean;
  v_events_changed boolean;
  v_active_changed boolean;
  v_action text;
  v_description text;
begin
  select * into v_member
  from public.organization_members
  where id = p_member_id and organization_id = p_organization_id
  for update;
  if not found then raise exception 'Member not found in this organization'; end if;

  v_role := case when p_update_role then p_role else v_member.role end;
  v_event_ids := case when p_update_event_access then p_restricted_event_ids else v_member.restricted_event_ids end;
  v_is_active := case when p_update_active then p_is_active else v_member.is_active end;
  v_role_changed := v_role is distinct from v_member.role;
  v_events_changed := v_event_ids is distinct from v_member.restricted_event_ids;
  v_active_changed := v_is_active is distinct from v_member.is_active;
  if not (v_role_changed or v_events_changed or v_active_changed) then return false; end if;

  update public.organization_members
  set role = v_role, restricted_event_ids = v_event_ids, is_active = v_is_active
  where id = v_member.id and organization_id = p_organization_id;

  if v_role_changed then
    v_old := v_old || jsonb_build_object('role', v_member.role::text);
    v_new := v_new || jsonb_build_object('role', v_role::text);
  end if;
  if v_events_changed then
    v_old := v_old || jsonb_build_object(
      'event_access', case when v_member.restricted_event_ids is null then 'All events' else 'Selected events' end,
      'event_count', coalesce(cardinality(v_member.restricted_event_ids), 0)
    );
    v_new := v_new || jsonb_build_object(
      'event_access', case when v_event_ids is null then 'All events' else 'Selected events' end,
      'event_count', coalesce(cardinality(v_event_ids), 0)
    );
  end if;
  if v_active_changed then
    v_old := v_old || jsonb_build_object('status', case when v_member.is_active then 'Active' else 'Inactive' end);
    v_new := v_new || jsonb_build_object('status', case when v_is_active then 'Active' else 'Inactive' end);
  end if;

  v_action := case
    when v_active_changed and not v_is_active then 'staff_deactivated'
    when v_active_changed and v_is_active then 'staff_reactivated'
    when v_role_changed then 'staff_role_updated'
    else 'staff_event_access_updated'
  end;
  v_description := case v_action
    when 'staff_deactivated' then 'Deactivated staff access'
    when 'staff_reactivated' then 'Reactivated staff access'
    when 'staff_role_updated' then 'Updated a staff role'
    else 'Updated staff event access'
  end;

  insert into public.audit_logs (
    actor_user_id, actor_name, actor_role, actor_role_context, organization_id,
    module, action, resource_type, resource_id, entity_label, description,
    previous_values, new_values
  ) values (
    p_actor_user_id, p_actor_name, p_actor_role, p_actor_role, p_organization_id,
    'team_management', v_action, 'team_member', v_member.id, 'Staff member', v_description,
    v_old, v_new
  );
  return true;
end;
$$;

revoke all on function public.update_organization_member_audited(
  uuid, uuid, uuid, text, text, boolean, public.organization_role, boolean, uuid[], boolean, boolean
) from public, anon, authenticated;
grant execute on function public.update_organization_member_audited(
  uuid, uuid, uuid, text, text, boolean, public.organization_role, boolean, uuid[], boolean, boolean
) to service_role;

create or replace function public.upsert_organization_member_audited(
  p_organization_id uuid,
  p_user_id uuid,
  p_role public.organization_role,
  p_restricted_event_ids uuid[],
  p_actor_user_id uuid,
  p_actor_name text,
  p_actor_role text
)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_member public.organization_members%rowtype;
  v_reactivated boolean := false;
  v_previous jsonb := null;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_organization_id::text || p_user_id::text, 0));
  select * into v_member
  from public.organization_members
  where organization_id = p_organization_id and user_id = p_user_id
  for update;
  if found and v_member.is_active then
    raise exception 'Staff member already has active access';
  end if;
  if found then
    v_reactivated := true;
    v_previous := jsonb_build_object(
      'role', v_member.role::text,
      'status', 'Inactive',
      'event_access', case when v_member.restricted_event_ids is null then 'All events' else 'Selected events' end,
      'event_count', coalesce(cardinality(v_member.restricted_event_ids), 0)
    );
    update public.organization_members
    set role = p_role, restricted_event_ids = p_restricted_event_ids, is_active = true
    where id = v_member.id;
  else
    insert into public.organization_members (organization_id, user_id, role, restricted_event_ids, is_active)
    values (p_organization_id, p_user_id, p_role, p_restricted_event_ids, true)
    returning * into v_member;
  end if;

  insert into public.audit_logs (
    actor_user_id, actor_name, actor_role, actor_role_context, organization_id,
    module, action, resource_type, resource_id, entity_label, description,
    previous_values, new_values
  ) values (
    p_actor_user_id, p_actor_name, p_actor_role, p_actor_role, p_organization_id,
    'team_management', case when v_reactivated then 'staff_reactivated' else 'staff_invited' end,
    'team_member', v_member.id, 'Staff member',
    case when v_reactivated then 'Reactivated staff access' else 'Sent a staff invitation' end,
    v_previous,
    jsonb_build_object(
      'role', p_role::text,
      'status', 'Active',
      'event_access', case when p_restricted_event_ids is null then 'All events' else 'Selected events' end,
      'event_count', coalesce(cardinality(p_restricted_event_ids), 0)
    )
  );
  return v_reactivated;
end;
$$;

revoke all on function public.upsert_organization_member_audited(
  uuid, uuid, public.organization_role, uuid[], uuid, text, text
) from public, anon, authenticated;
grant execute on function public.upsert_organization_member_audited(
  uuid, uuid, public.organization_role, uuid[], uuid, text, text
) to service_role;
