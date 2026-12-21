-- Activate only the payment methods requested by the platform owner.
-- Keep the existing fee rates and allocation settings unchanged.
do $$
declare
  current_version integer;
  next_version integer;
begin
  select configuration_version
    into current_version
    from public.payment_fee_configuration_active
   where singleton = true
   for update;

  if current_version is null then
    raise exception 'Active payment fee configuration is missing';
  end if;

  select coalesce(max(version), current_version) + 1
    into next_version
    from public.payment_fee_configurations;

  insert into public.payment_fee_configurations (
    version,
    service_fee_per_paid_participant_cents,
    processing_fee_vat_bps,
    fee_allocation,
    customer_pass_through_enabled,
    methods,
    created_by
  )
  select
    next_version,
    config.service_fee_per_paid_participant_cents,
    config.processing_fee_vat_bps,
    config.fee_allocation,
    config.customer_pass_through_enabled,
    (
      select jsonb_object_agg(
        method.key,
        jsonb_set(
          method.value,
          '{enabled}',
          to_jsonb(method.key in ('qrph', 'gcash', 'maya', 'shopeepay', 'local_card', 'international_card')),
          true
        )
      )
      from jsonb_each(config.methods) as method(key, value)
    ),
    null
  from public.payment_fee_configurations as config
  where config.version = current_version;

  update public.payment_fee_configuration_active
     set configuration_version = next_version,
         updated_at = now()
   where singleton = true;
end;
$$;
