-- Atomically claim an accepted invite and create its initial owner records.
-- Called only after the verified invite session has successfully changed its
-- password. The function is exposed only to the server's service role.
create or replace function public.accept_organizer_invitation(
  p_invitation_id uuid,
  p_auth_user_id uuid,
  p_email text
)
returns uuid
language plpgsql
security definer
set search_path = private, public, auth, pg_temp
as $$
declare
  v_invitation public.organizer_invitations%rowtype;
  v_auth_email text;
  v_organization_id uuid;
  v_now timestamptz := now();
begin
  if current_setting('request.jwt.claim.role', true) is distinct from 'service_role' then
    raise exception 'Service role required' using errcode = '42501';
  end if;
  if p_invitation_id is null or p_auth_user_id is null or p_email is null
    or lower(btrim(p_email)) !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Invalid organizer invitation acceptance' using errcode = '22023';
  end if;

  select lower(u.email) into v_auth_email
  from auth.users u
  where u.id = p_auth_user_id and u.email_confirmed_at is not null;
  if v_auth_email is null or v_auth_email <> lower(btrim(p_email)) then
    raise exception 'Verified invitation email does not match the Auth account' using errcode = '42501';
  end if;

  select * into v_invitation
  from public.organizer_invitations
  where id = p_invitation_id
  for update;
  if not found then
    raise exception 'Organizer invitation not found' using errcode = 'P0002';
  end if;

  if v_invitation.status = 'accepted'
    and v_invitation.auth_user_id = p_auth_user_id
    and v_invitation.email = lower(btrim(p_email))
    and v_invitation.organization_id is not null then
    return v_invitation.organization_id;
  end if;

  if v_invitation.status <> 'pending'
    or v_invitation.expires_at <= v_now
    or v_invitation.email <> lower(btrim(p_email))
    or v_invitation.auth_user_id is distinct from p_auth_user_id then
    raise exception 'Organizer invitation is not pending or has expired' using errcode = '42501';
  end if;

  insert into public.user_profiles (id, first_name, last_name)
  values (p_auth_user_id, '', '')
  on conflict (id) do nothing;

  insert into public.organizations (name, slug, created_by, contact_person, contact_email)
  values (
    'Organization setup required',
    'organizer-' || replace(p_auth_user_id::text, '-', ''),
    p_auth_user_id,
    '',
    v_invitation.email
  )
  returning id into v_organization_id;

  insert into public.organization_members (organization_id, user_id, role, is_active)
  values (v_organization_id, p_auth_user_id, 'owner', true)
  on conflict (organization_id, user_id) do update set role = 'owner', is_active = true;

  update public.organizer_invitations
  set status = 'accepted',
      auth_user_id = p_auth_user_id,
      organization_id = v_organization_id,
      accepted_at = v_now,
      account_setup_completed_at = null
  where id = p_invitation_id
    and status = 'pending'
    and expires_at > v_now
    and email = lower(btrim(p_email))
    and auth_user_id = p_auth_user_id;

  if not found then
    raise exception 'Organizer invitation changed during acceptance' using errcode = '40001';
  end if;

  insert into public.audit_logs (
    actor_user_id, actor_role_context, organization_id, action, resource_type,
    resource_id, new_values, metadata
  ) values (
    p_auth_user_id, 'organizer', v_organization_id,
    'organizer_invitation_accepted', 'communication', p_invitation_id,
    jsonb_build_object('email', v_invitation.email, 'organization_id', v_organization_id),
    jsonb_build_object('invitation_id', p_invitation_id)
  );

  return v_organization_id;
end;
$$;

revoke all on function public.accept_organizer_invitation(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.accept_organizer_invitation(uuid, uuid, text) to service_role;
