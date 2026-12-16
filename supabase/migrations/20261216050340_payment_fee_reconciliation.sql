-- Versioned, server-managed payment fee configuration.
create table public.payment_fee_configurations (
  version integer primary key check (version > 0),
  service_fee_per_paid_participant_cents integer not null default 3000 check (service_fee_per_paid_participant_cents >= 0),
  processing_fee_vat_bps integer not null default 1200 check (processing_fee_vat_bps between 0 and 10000),
  fee_allocation text not null default 'merchant_absorbs'
    check (fee_allocation in ('merchant_absorbs', 'organizer_absorbs', 'customer_pass_through')),
  customer_pass_through_enabled boolean not null default false,
  methods jsonb not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  effective_at timestamptz not null default now(),
  constraint payment_fee_configurations_methods_object check (jsonb_typeof(methods) = 'object')
);

create table public.payment_fee_configuration_active (
  singleton boolean primary key default true check (singleton),
  configuration_version integer not null references public.payment_fee_configurations(version),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- Standard published PayMongo rates (VAT exclusive). Merchant enablement must
-- be confirmed by a Super Admin before a method is sent to Hosted Checkout.
insert into public.payment_fee_configurations (
  version, service_fee_per_paid_participant_cents, processing_fee_vat_bps,
  fee_allocation, customer_pass_through_enabled, methods
) values (
  1, 3000, 1200, 'merchant_absorbs', false,
  '{
    "qrph":{"enabled":false,"percentagePpm":13400,"fixedFeeCents":0,"strategy":"percentage_plus_fixed","customerPassThroughPermitted":false},
    "gcash":{"enabled":false,"percentagePpm":22300,"fixedFeeCents":0,"strategy":"percentage_plus_fixed","customerPassThroughPermitted":false},
    "maya":{"enabled":false,"percentagePpm":17900,"fixedFeeCents":0,"strategy":"percentage_plus_fixed","customerPassThroughPermitted":false},
    "grabpay":{"enabled":false,"percentagePpm":19600,"fixedFeeCents":0,"strategy":"percentage_plus_fixed","customerPassThroughPermitted":false},
    "shopeepay":{"enabled":false,"percentagePpm":17000,"fixedFeeCents":0,"strategy":"percentage_plus_fixed","customerPassThroughPermitted":false},
    "local_card":{"enabled":false,"percentagePpm":31250,"fixedFeeCents":1339,"strategy":"percentage_plus_fixed","customerPassThroughPermitted":false},
    "international_card":{"enabled":false,"percentagePpm":40200,"fixedFeeCents":1339,"strategy":"percentage_plus_fixed","customerPassThroughPermitted":false},
    "billease":{"enabled":false,"percentagePpm":13400,"fixedFeeCents":0,"strategy":"percentage_plus_fixed","customerPassThroughPermitted":false},
    "qrph_instant":{"enabled":false,"percentagePpm":22300,"fixedFeeCents":0,"strategy":"percentage_plus_fixed","customerPassThroughPermitted":false},
    "direct_online_banking":{"enabled":false,"percentagePpm":7100,"fixedFeeCents":1339,"strategy":"percentage_or_fixed","customerPassThroughPermitted":false}
  }'::jsonb
);
insert into public.payment_fee_configuration_active (singleton, configuration_version)
values (true, 1);

alter table public.payment_fee_configurations enable row level security;
alter table public.payment_fee_configuration_active enable row level security;
revoke all on public.payment_fee_configurations, public.payment_fee_configuration_active from anon, authenticated;
grant select, insert on public.payment_fee_configurations to authenticated;
grant select, insert, update on public.payment_fee_configuration_active to authenticated;
grant all on public.payment_fee_configurations, public.payment_fee_configuration_active to service_role;
create policy payment_fee_configurations_super_admin_read
  on public.payment_fee_configurations for select to authenticated
  using (private.has_internal_role('super_admin'));
create policy payment_fee_configurations_super_admin_insert
  on public.payment_fee_configurations for insert to authenticated
  with check (private.has_internal_role('super_admin') and created_by = (select auth.uid()));
create policy payment_fee_configuration_active_super_admin_read
  on public.payment_fee_configuration_active for select to authenticated
  using (private.has_internal_role('super_admin'));
create policy payment_fee_configuration_active_super_admin_insert
  on public.payment_fee_configuration_active for insert to authenticated
  with check (private.has_internal_role('super_admin') and updated_by = (select auth.uid()));
create policy payment_fee_configuration_active_super_admin_update
  on public.payment_fee_configuration_active for update to authenticated
  using (private.has_internal_role('super_admin'))
  with check (private.has_internal_role('super_admin') and updated_by = (select auth.uid()));

-- Historical payment snapshots keep each transaction interpretable after a
-- future configuration version changes.
alter table public.payments
  add column registration_subtotal numeric(12,2) not null default 0 check (registration_subtotal >= 0),
  add column discount_amount numeric(12,2) not null default 0 check (discount_amount >= 0),
  add column participant_count integer not null default 1 check (participant_count >= 0),
  add column racedeck_service_fee numeric(12,2) not null default 0 check (racedeck_service_fee >= 0),
  add column fee_configuration_version integer references public.payment_fee_configurations(version),
  add column estimated_processing_fee numeric(12,2) check (estimated_processing_fee is null or estimated_processing_fee >= 0),
  add column actual_processing_fee numeric(12,2) check (actual_processing_fee is null or actual_processing_fee >= 0),
  add column actual_net_amount numeric(12,2) check (actual_net_amount is null or actual_net_amount >= 0),
  add column gross_amount_paid numeric(12,2) check (gross_amount_paid is null or gross_amount_paid >= 0),
  add column payment_method text,
  add column organizer_payable_amount numeric(12,2) check (organizer_payable_amount is null or organizer_payable_amount >= 0),
  add column racedeck_gross_revenue numeric(12,2) check (racedeck_gross_revenue is null or racedeck_gross_revenue >= 0),
  add column racedeck_net_revenue numeric(12,2),
  add column payout_fee numeric(12,2) check (payout_fee is null or payout_fee >= 0),
  add column fee_settlement_status text not null default 'pending'
    check (fee_settlement_status in ('pending', 'reconciled', 'settled', 'disputed', 'refunded'));

create index payments_fee_version_idx on public.payments (fee_configuration_version) where fee_configuration_version is not null;
create index payments_fee_reconciliation_idx on public.payments (fee_settlement_status, paid_at desc);
