-- Keep the existing per-event switch and certificate configuration, while
-- adding explicit certificate type and participant selection settings.
alter table public.event_certificate_settings
  add column certificate_type text not null default 'participation'
    check (certificate_type in ('participation', 'completion')),
  add column participant_eligibility text not null default 'race_kit_claimed'
    check (participant_eligibility in ('confirmed_participants', 'race_kit_claimed', 'verified_finishers', 'manually_selected'));

update public.event_certificate_settings
set participant_eligibility = case
  when eligibility_mode = 'organizer_defined' then 'confirmed_participants'
  else 'verified_finishers'
end;

alter table public.event_certificate_settings
  alter column participant_eligibility set default 'race_kit_claimed';

create table public.event_certificate_selected_participants (
  settings_id uuid not null references public.event_certificate_settings(id) on delete cascade,
  registration_id uuid not null references public.registrations(id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (settings_id, registration_id)
);
create index event_certificate_selected_participants_registration_idx
  on public.event_certificate_selected_participants (registration_id);
alter table public.event_certificate_selected_participants enable row level security;
revoke all on public.event_certificate_selected_participants from public, anon, authenticated;
grant select on public.event_certificate_selected_participants to authenticated;
grant all on public.event_certificate_selected_participants to service_role;
create policy "Certificate managers can view selected participants"
  on public.event_certificate_selected_participants for select to authenticated
  using (exists (
    select 1 from public.event_certificate_settings s
    join public.organization_members om on om.organization_id = s.organization_id
    join public.role_permissions rp on rp.role = om.role
    join public.permissions p on p.id = rp.permission_id
    where s.id = event_certificate_selected_participants.settings_id
      and om.user_id = (select auth.uid())
      and om.is_active = true and p.key = 'manage_certificates'
  ));

create or replace function public.save_event_certificate_settings(
  p_event_id uuid,
  p_organization_id uuid,
  p_settings jsonb,
  p_category_ids uuid[],
  p_registration_ids uuid[] default array[]::uuid[]
)
returns uuid
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_settings_id uuid;
  v_registration_ids uuid[] := coalesce(p_registration_ids, array[]::uuid[]);
begin
  if not exists (select 1 from public.events e where e.id = p_event_id and e.organization_id = p_organization_id) then
    raise exception 'Event does not belong to this organization';
  end if;
  if exists (
    select 1 from unnest(coalesce(p_category_ids, array[]::uuid[])) selected(category_id)
    left join public.race_categories c on c.id = selected.category_id and c.event_id = p_event_id
    where c.id is null
  ) then raise exception 'One or more categories do not belong to this event'; end if;
  if exists (
    select 1 from unnest(v_registration_ids) selected(registration_id)
    left join public.registrations r on r.id = selected.registration_id and r.event_id = p_event_id and r.status = 'confirmed'
    left join public.payments pay on pay.registration_id = r.id
    where r.id is null or pay.status = 'refunded' or (pay.amount_paid > 0 and pay.amount_refunded >= pay.amount_paid)
  ) then raise exception 'Selected participants must have confirmed, non-refunded registrations for this event'; end if;
  if coalesce((p_settings ->> 'enabled')::boolean, false)
    and p_settings ->> 'participant_eligibility' = 'manually_selected'
    and coalesce(array_length(v_registration_ids, 1), 0) = 0 then
    raise exception 'Select at least one eligible participant';
  end if;

  insert into public.event_certificate_settings (
    event_id, organization_id, enabled, template_id, certificate_title,
    event_logo_reference, organizer_logo_reference, sponsor_logo_config,
    signature_image_reference, signatory_name, signatory_position,
    certificate_message, eligibility_mode, certificate_type, participant_eligibility
  ) values (
    p_event_id, p_organization_id, coalesce((p_settings ->> 'enabled')::boolean, false),
    nullif(p_settings ->> 'template_id', '')::uuid,
    nullif(p_settings ->> 'certificate_title', ''),
    nullif(p_settings ->> 'event_logo_reference', ''),
    nullif(p_settings ->> 'organizer_logo_reference', ''),
    case when p_settings ? 'sponsor_logo_config' and p_settings -> 'sponsor_logo_config' <> 'null'::jsonb then p_settings -> 'sponsor_logo_config' else '[]'::jsonb end,
    nullif(p_settings ->> 'signature_image_reference', ''),
    nullif(p_settings ->> 'signatory_name', ''),
    nullif(p_settings ->> 'signatory_position', ''),
    nullif(p_settings ->> 'certificate_message', ''),
    coalesce(nullif(p_settings ->> 'eligibility_mode', '')::public.certificate_eligibility_mode, 'organizer_defined'),
    coalesce(nullif(p_settings ->> 'certificate_type', ''), 'participation'),
    coalesce(nullif(p_settings ->> 'participant_eligibility', ''), 'race_kit_claimed')
  ) on conflict (event_id) do update set
    organization_id = excluded.organization_id,
    enabled = excluded.enabled,
    template_id = excluded.template_id,
    certificate_title = excluded.certificate_title,
    event_logo_reference = excluded.event_logo_reference,
    organizer_logo_reference = excluded.organizer_logo_reference,
    sponsor_logo_config = excluded.sponsor_logo_config,
    signature_image_reference = excluded.signature_image_reference,
    signatory_name = excluded.signatory_name,
    signatory_position = excluded.signatory_position,
    certificate_message = excluded.certificate_message,
    eligibility_mode = excluded.eligibility_mode,
    certificate_type = excluded.certificate_type,
    participant_eligibility = excluded.participant_eligibility
  returning id into v_settings_id;

  delete from public.event_certificate_categories where settings_id = v_settings_id;
  insert into public.event_certificate_categories (settings_id, race_category_id)
  select v_settings_id, selected.category_id from unnest(coalesce(p_category_ids, array[]::uuid[])) selected(category_id);

  delete from public.event_certificate_selected_participants where settings_id = v_settings_id;
  insert into public.event_certificate_selected_participants (settings_id, registration_id)
  select v_settings_id, selected.registration_id from unnest(v_registration_ids) selected(registration_id);
  return v_settings_id;
end;
$$;

revoke all on function public.save_event_certificate_settings(uuid, uuid, jsonb, uuid[], uuid[]) from public, anon, authenticated;
grant execute on function public.save_event_certificate_settings(uuid, uuid, jsonb, uuid[], uuid[]) to service_role;

-- This guard supplements the existing result-snapshot trigger. It keeps
-- participation eligibility separate from proof of race completion.
create or replace function private.validate_certificate_type_eligibility()
returns trigger
language plpgsql
set search_path = public, private
as $$
declare
  v_settings public.event_certificate_settings%rowtype;
  v_event public.events%rowtype;
  v_registration public.registrations%rowtype;
begin
  if tg_op <> 'INSERT' then return new; end if;
  select * into v_settings from public.event_certificate_settings where event_id = new.event_id;
  if not found or not v_settings.enabled then raise exception 'Certificates are disabled for this event'; end if;
  select * into v_event from public.events where id = new.event_id;
  if not found or ((v_event.event_date + 1)::timestamp at time zone 'Asia/Manila') > now() then
    raise exception 'Certificates can only be issued after the event has ended';
  end if;
  select * into v_registration from public.registrations where id = new.registration_id;
  if not found or v_registration.status <> 'confirmed' then raise exception 'Certificate participant registration is not confirmed'; end if;
  if exists (select 1 from public.payments pay where pay.registration_id = new.registration_id
    and (pay.status = 'refunded' or (pay.amount_paid > 0 and pay.amount_refunded >= pay.amount_paid))) then
    raise exception 'Fully refunded registrations are not eligible for certificates';
  end if;
  if (v_settings.certificate_type = 'completion' or v_settings.participant_eligibility = 'verified_finishers') and new.result_id is null then
    raise exception 'Completion certificates require verified race results';
  end if;
  if v_settings.participant_eligibility = 'race_kit_claimed'
    and not exists (select 1 from public.race_kit_claims claim where claim.registration_id = new.registration_id and claim.event_id = new.event_id) then
    raise exception 'Race kit must be claimed to be eligible for this certificate';
  end if;
  if v_settings.participant_eligibility = 'manually_selected'
    and not exists (select 1 from public.event_certificate_selected_participants selected where selected.settings_id = v_settings.id and selected.registration_id = new.registration_id) then
    raise exception 'Participant was not selected for this certificate';
  end if;
  return new;
end;
$$;

create trigger certificates_type_eligibility_guard
  before insert on public.certificates
  for each row execute function private.validate_certificate_type_eligibility();
