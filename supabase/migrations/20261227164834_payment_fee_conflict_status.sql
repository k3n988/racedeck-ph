-- Return a normal conflict status instead of raising a Postgres ERROR when a
-- fee configuration save races with or follows a newer active version.
-- The API maps -1 to HTTP 409 and keeps optimistic concurrency enforcement.
create or replace function public.activate_payment_fee_configuration(
  p_expected_version integer,
  p_service_fee_cents integer,
  p_processing_fee_vat_bps integer,
  p_fee_allocation text,
  p_customer_pass_through_enabled boolean,
  p_methods jsonb,
  p_actor_user_id uuid
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_active_version integer;
  v_next_version integer;
  v_previous public.payment_fee_configurations%rowtype;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Service role required' using errcode = '42501';
  end if;
  if p_actor_user_id is null then
    raise exception 'Administrator identity is required' using errcode = '22004';
  end if;

  select configuration_version
    into v_active_version
    from public.payment_fee_configuration_active
   where singleton = true
   for update;

  if v_active_version is null then
    raise exception 'Active payment fee configuration is unavailable' using errcode = 'P0002';
  end if;
  if p_expected_version is null or v_active_version <> p_expected_version then
    return -1;
  end if;

  select * into v_previous
    from public.payment_fee_configurations
   where version = v_active_version;
  if not found then
    raise exception 'Current payment fee configuration is unavailable' using errcode = 'P0002';
  end if;

  select coalesce(max(version), 0) + 1
    into v_next_version
    from public.payment_fee_configurations;

  insert into public.payment_fee_configurations (
    version, service_fee_per_paid_participant_cents, processing_fee_vat_bps,
    fee_allocation, customer_pass_through_enabled, methods, created_by
  ) values (
    v_next_version, p_service_fee_cents, p_processing_fee_vat_bps,
    p_fee_allocation, p_customer_pass_through_enabled, p_methods, p_actor_user_id
  );

  update public.payment_fee_configuration_active
     set configuration_version = v_next_version,
         updated_by = p_actor_user_id,
         updated_at = now()
   where singleton = true;

  insert into public.audit_logs (
    actor_user_id, actor_role_context, action, resource_type, previous_values, new_values
  ) values (
    p_actor_user_id,
    'super_admin',
    'financial_configuration_updated',
    'platform_setting',
    jsonb_build_object(
      'version', v_previous.version,
      'service_fee_per_paid_participant_cents', v_previous.service_fee_per_paid_participant_cents,
      'processing_fee_vat_bps', v_previous.processing_fee_vat_bps,
      'fee_allocation', v_previous.fee_allocation,
      'customer_pass_through_enabled', v_previous.customer_pass_through_enabled,
      'enabled_payment_methods', coalesce((select jsonb_agg(method.key order by method.key) from jsonb_each(v_previous.methods) method where method.value ->> 'enabled' = 'true'), '[]'::jsonb)
    ),
    jsonb_build_object(
      'version', v_next_version,
      'service_fee_per_paid_participant_cents', p_service_fee_cents,
      'processing_fee_vat_bps', p_processing_fee_vat_bps,
      'fee_allocation', p_fee_allocation,
      'customer_pass_through_enabled', p_customer_pass_through_enabled,
      'enabled_payment_methods', coalesce((select jsonb_agg(method.key order by method.key) from jsonb_each(p_methods) method where method.value ->> 'enabled' = 'true'), '[]'::jsonb)
    )
  );

  return v_next_version;
end;
$$;

revoke all on function public.activate_payment_fee_configuration(integer, integer, integer, text, boolean, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.activate_payment_fee_configuration(integer, integer, integer, text, boolean, jsonb, uuid) to service_role;
