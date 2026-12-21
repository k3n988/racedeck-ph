-- Customer-paid processing is the platform policy. Existing enabled methods
-- have been verified by the Super Admin; keep disabled methods ineligible.
-- Keep all older configuration versions unchanged.
do $$
declare
  v_active_version integer;
  v_next_version integer;
  v_previous public.payment_fee_configurations%rowtype;
  v_methods jsonb;
begin
  select configuration_version
    into v_active_version
    from public.payment_fee_configuration_active
   where singleton = true
   for update;

  if v_active_version is null then
    raise exception 'Active payment fee configuration is unavailable';
  end if;

  select * into v_previous
    from public.payment_fee_configurations
   where version = v_active_version;

  if not found then
    raise exception 'Current payment fee configuration is unavailable';
  end if;

  select coalesce(jsonb_object_agg(method.key,
    jsonb_set(
      method.value,
      '{customerPassThroughPermitted}',
      to_jsonb(method.value ->> 'enabled' = 'true'),
      true
    )
  ), '{}'::jsonb)
    into v_methods
    from jsonb_each(v_previous.methods) method;

  select coalesce(max(version), 0) + 1
    into v_next_version
    from public.payment_fee_configurations;

  insert into public.payment_fee_configurations (
    version,
    service_fee_per_paid_participant_cents,
    processing_fee_vat_bps,
    fee_allocation,
    customer_pass_through_enabled,
    methods
  ) values (
    v_next_version,
    3000,
    v_previous.processing_fee_vat_bps,
    'customer_pass_through',
    true,
    v_methods
  );

  update public.payment_fee_configuration_active
     set configuration_version = v_next_version,
         updated_by = null,
         updated_at = now()
   where singleton = true;
end;
$$;
