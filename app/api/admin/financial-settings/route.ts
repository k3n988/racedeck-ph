import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireInternalApiRoles } from '@/lib/auth/rbac';
import { createAdminClient } from '@/lib/supabase/admin';
import { getActivePaymentFeeConfig } from '@/lib/payments/fee-configuration.repository';

export const dynamic = 'force-dynamic';

const methodIds = ['qrph', 'gcash', 'maya', 'grabpay', 'shopeepay', 'local_card', 'international_card', 'billease', 'qrph_instant', 'direct_online_banking'] as const;
const feeSchema = z.object({
  enabled: z.boolean(),
  percentBps: z.number().int().min(0).max(100_000),
  fixedFeeCents: z.number().int().min(0).max(10_000_000),
  vatBps: z.number().int().min(0).max(10_000),
  customerPassThroughPermitted: z.boolean().default(false),
});
const configSchema = z.object({
  version: z.number().int().positive(),
  serviceFeeCents: z.number().int().min(0).max(10_000_000),
  feeAllocation: z.enum(['merchant_absorbs', 'organizer_absorbs', 'customer_pass_through']),
  customerPassThroughEnabled: z.boolean().default(false),
  methods: z.record(z.string(), feeSchema),
}).strict().superRefine((value, context) => {
  for (const method of Object.keys(value.methods)) {
    if (!methodIds.includes(method as typeof methodIds[number])) context.addIssue({ code: 'custom', path: ['methods', method], message: 'Unsupported payment method.' });
  }
  const vatRates = Array.from(new Set(Object.values(value.methods).map((method) => method.vatBps)));
  if (vatRates.length > 1) context.addIssue({ code: 'custom', path: ['methods'], message: 'PayMongo fee VAT must use one consistent rate.' });
});
const updateSchema = z.object({ configuration: configSchema }).strict();

function responseConfiguration(config: NonNullable<Awaited<ReturnType<typeof getActivePaymentFeeConfig>>>, methods: Record<string, z.infer<typeof feeSchema>>) {
  return {
    version: Number(config.version),
    serviceFeeCents: config.serviceFeePerPaidParticipantCents,
    feeAllocation: config.allocation,
    customerPassThroughEnabled: config.customerPassThroughEnabled,
    methods,
  };
}

export async function GET() {
  const access = await requireInternalApiRoles(['super_admin']);
  if ('response' in access) return access.response;
  const db = createAdminClient();
  const config = await getActivePaymentFeeConfig();
  if (!config) return NextResponse.json({ error: 'Financial fee settings are unavailable until the local fee migration is applied.' }, { status: 503 });
  const { data: active } = await db.from('payment_fee_configuration_active').select('configuration_version').eq('singleton', true).maybeSingle();
  const methods = Object.fromEntries(methodIds.map((id) => {
    const rate = config.methods[id];
    return [id, { enabled: rate.enabled, percentBps: Math.round(rate.percentagePpm / 100), fixedFeeCents: rate.fixedFeeCents, vatBps: config.processingFeeVatBps, customerPassThroughPermitted: rate.customerPassThroughPermitted }];
  }));
  return NextResponse.json({ configuration: { ...responseConfiguration(config, methods), version: Number(active?.configuration_version ?? config.version) } }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function PUT(request: Request) {
  const access = await requireInternalApiRoles(['super_admin']);
  if ('response' in access) return access.response;
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Check the fee settings and enter valid rates.' }, { status: 400 });
  const settings = parsed.data.configuration;
  if (settings.feeAllocation === 'customer_pass_through') {
    const hasPermittedEnabledMethod = settings.customerPassThroughEnabled && Object.entries(settings.methods).some(([method, value]) => method !== 'direct_online_banking' && value.enabled && value.customerPassThroughPermitted);
    if (!hasPermittedEnabledMethod) return NextResponse.json({ error: 'Enable the merchant acknowledgment and at least one eligible payment method before selecting customer pass-through.' }, { status: 409 });
  }
  if (settings.methods.direct_online_banking?.enabled) {
    return NextResponse.json({ error: 'Direct online banking remains disabled until its applicable PayMongo rate is confirmed.' }, { status: 409 });
  }

  const db = createAdminClient();
  const { data: active, error: activeError } = await db.from('payment_fee_configuration_active').select('configuration_version').eq('singleton', true).maybeSingle();
  if (activeError || !active) return NextResponse.json({ error: 'Financial fee settings are unavailable until the local fee migration is applied.' }, { status: 503 });
  const { data: latest, error: latestError } = await db.from('payment_fee_configurations').select('version').order('version', { ascending: false }).limit(1).maybeSingle();
  if (latestError) return NextResponse.json({ error: 'The current fee configuration could not be loaded.' }, { status: 503 });
  const version = Math.max(Number(active.configuration_version), Number(latest?.version ?? 0)) + 1;
  const vatBps = Object.values(settings.methods)[0]?.vatBps ?? 1200;
  const methods = Object.fromEntries(methodIds.map((id) => {
    const value = settings.methods[id] ?? { enabled: false, percentBps: 0, fixedFeeCents: 0, vatBps, customerPassThroughPermitted: false };
    const currentRate = value.percentBps * 100;
    return [id, {
      enabled: value.enabled,
      percentagePpm: currentRate,
      fixedFeeCents: value.fixedFeeCents,
      strategy: id === 'direct_online_banking' ? 'percentage_or_fixed' : 'percentage_plus_fixed',
      customerPassThroughPermitted: value.customerPassThroughPermitted && settings.customerPassThroughEnabled && settings.feeAllocation === 'customer_pass_through',
    }];
  }));
  const { error: insertError } = await db.from('payment_fee_configurations').insert({
    version,
    service_fee_per_paid_participant_cents: settings.serviceFeeCents,
    processing_fee_vat_bps: vatBps,
    fee_allocation: settings.feeAllocation,
    customer_pass_through_enabled: settings.customerPassThroughEnabled && settings.feeAllocation === 'customer_pass_through',
    methods,
    created_by: access.context.user.id,
  });
  if (insertError) {
    console.error('[Financial settings] Fee configuration could not be inserted', insertError);
    return NextResponse.json({ error: 'A new fee configuration could not be saved.' }, { status: 500 });
  }
  const { error: activateError } = await db.from('payment_fee_configuration_active').update({ configuration_version: version, updated_by: access.context.user.id, updated_at: new Date().toISOString() }).eq('singleton', true);
  if (activateError) {
    console.error('[Financial settings] Fee configuration activation failed', activateError);
    return NextResponse.json({ error: 'The new configuration was saved but could not be activated. Retry after refreshing.' }, { status: 500 });
  }
  const config = await getActivePaymentFeeConfig();
  if (!config) return NextResponse.json({ error: 'The saved fee configuration could not be reloaded.' }, { status: 500 });
  const returnedMethods = Object.fromEntries(methodIds.map((id) => [id, {
    enabled: config.methods[id].enabled,
    percentBps: Math.round(config.methods[id].percentagePpm / 100),
    fixedFeeCents: config.methods[id].fixedFeeCents,
    vatBps: config.processingFeeVatBps,
    customerPassThroughPermitted: config.methods[id].customerPassThroughPermitted,
  }]));
  return NextResponse.json({ configuration: responseConfiguration(config, returnedMethods) }, { headers: { 'Cache-Control': 'private, no-store' } });
}
