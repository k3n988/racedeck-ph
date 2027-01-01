import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireInternalApiRoles } from '@/lib/auth/rbac';
import { createAdminClient } from '@/lib/supabase/admin';
import { getSavedPaymentFeeConfig } from '@/lib/payments/fee-configuration.repository';
import { PLATFORM_PAYMENT_METHOD_IDS } from '@/lib/payments/platform-payment-methods';

export const dynamic = 'force-dynamic';

const methodIds = PLATFORM_PAYMENT_METHOD_IDS;
const feeSchema = z.object({
  enabled: z.boolean(),
  percentBps: z.number().int().min(0).max(100_000),
  fixedFeeCents: z.number().int().min(0).max(10_000_000),
  vatBps: z.number().int().min(0).max(10_000),
  customerPassThroughPermitted: z.boolean().default(false),
});
const configSchema = z.object({
  version: z.number().int().positive(),
  effectiveAt: z.string().nullable().optional(),
  serviceFeeCents: z.literal(3000),
  feeAllocation: z.literal('customer_pass_through'),
  customerPassThroughEnabled: z.boolean().default(true),
  methods: z.record(z.string(), feeSchema),
}).strict().superRefine((value, context) => {
  for (const method of Object.keys(value.methods)) {
    if (!methodIds.includes(method as typeof methodIds[number])) context.addIssue({ code: 'custom', path: ['methods', method], message: 'Unsupported payment method.' });
  }
  const vatRates = Array.from(new Set(Object.values(value.methods).map((method) => method.vatBps)));
  if (vatRates.length > 1) context.addIssue({ code: 'custom', path: ['methods'], message: 'PayMongo fee VAT must use one consistent rate.' });
});
const updateSchema = z.object({ configuration: configSchema }).strict();

function responseConfiguration(config: NonNullable<Awaited<ReturnType<typeof getSavedPaymentFeeConfig>>>, methods: Record<string, z.infer<typeof feeSchema>>) {
  return {
    version: Number(config.version),
    effectiveAt: config.effectiveAt ?? null,
    serviceFeeCents: 3000,
    feeAllocation: 'customer_pass_through' as const,
    customerPassThroughEnabled: true,
    methods,
  };
}

function methodConfiguration(config: NonNullable<Awaited<ReturnType<typeof getSavedPaymentFeeConfig>>>) {
  return Object.fromEntries(methodIds.map((id) => {
    const rate = config.methods[id];
    return [id, {
      enabled: rate.enabled,
      percentBps: Math.round(rate.percentagePpm / 100),
      fixedFeeCents: rate.fixedFeeCents,
      vatBps: config.processingFeeVatBps,
      customerPassThroughPermitted: rate.customerPassThroughPermitted,
    }];
  }));
}

export async function GET() {
  const access = await requireInternalApiRoles(['super_admin']);
  if ('response' in access) return access.response;
  const db = createAdminClient();
  const config = await getSavedPaymentFeeConfig();
  if (!config) return NextResponse.json({ error: 'Financial fee settings are unavailable until the local fee migration is applied.' }, { status: 503 });
  const { data: active } = await db.from('payment_fee_configuration_active').select('configuration_version').eq('singleton', true).maybeSingle();
  const methods = methodConfiguration(config);
  return NextResponse.json({ configuration: { ...responseConfiguration(config, methods), version: Number(active?.configuration_version ?? config.version) } }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function PUT(request: Request) {
  const access = await requireInternalApiRoles(['super_admin']);
  if ('response' in access) return access.response;
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Check the fee settings and enter valid rates.' }, { status: 400 });
  const settings = parsed.data.configuration;
  const db = createAdminClient();
  const { data: activeConfiguration, error: activeConfigurationError } = await db.from('payment_fee_configuration_active')
    .select('configuration_version').eq('singleton', true).maybeSingle();
  if (activeConfigurationError || !activeConfiguration) {
    return NextResponse.json({ error: 'The active fee configuration could not be checked. Refresh and try again.' }, { status: 503 });
  }
  if (Number(activeConfiguration.configuration_version) !== settings.version) {
    const currentConfig = await getSavedPaymentFeeConfig();
    return NextResponse.json({
      error: 'Fee settings changed in another session. Review the refreshed configuration before saving again.',
      ...(currentConfig ? { configuration: responseConfiguration(currentConfig, methodConfiguration(currentConfig)) } : {}),
    }, { status: 409, headers: { 'Cache-Control': 'private, no-store' } });
  }
  const vatBps = Object.values(settings.methods)[0]?.vatBps ?? 1200;
  const methods = Object.fromEntries(methodIds.map((id) => {
    const value = settings.methods[id] ?? { enabled: false, percentBps: 0, fixedFeeCents: 0, vatBps, customerPassThroughPermitted: false };
    const currentRate = value.percentBps * 100;
    return [id, {
      enabled: value.enabled,
      percentagePpm: currentRate,
      fixedFeeCents: value.fixedFeeCents,
      strategy: 'percentage_plus_fixed',
      customerPassThroughPermitted: value.enabled && value.customerPassThroughPermitted,
    }];
  }));
  const { data: version, error: activationError } = await db.rpc('activate_payment_fee_configuration', {
    p_expected_version: settings.version,
    p_service_fee_cents: 3000,
    p_processing_fee_vat_bps: vatBps,
    p_fee_allocation: 'customer_pass_through',
    p_customer_pass_through_enabled: true,
    p_methods: methods,
    p_actor_user_id: access.context.user.id,
  });
  if (activationError?.code === '40001' || Number(version) === -1) {
    const currentConfig = await getSavedPaymentFeeConfig();
    return NextResponse.json({
      error: 'Fee settings changed in another session. Review the refreshed configuration before saving again.',
      ...(currentConfig ? { configuration: responseConfiguration(currentConfig, methodConfiguration(currentConfig)) } : {}),
    }, { status: 409, headers: { 'Cache-Control': 'private, no-store' } });
  }
  if (activationError || version == null) {
    // Keep the payload and credentials out of logs, but retain Supabase's
    // diagnostic fields so RPC or production schema failures are actionable.
    console.error('[Financial settings] Fee configuration activation failed', {
      code: activationError?.code ?? 'unknown',
      message: activationError?.message ?? 'RPC returned no active version',
      details: activationError?.details ?? null,
      hint: activationError?.hint ?? null,
    });
    return NextResponse.json({ error: 'Fee configuration could not be saved and activated.' }, { status: activationError?.code === '42501' ? 403 : 503 });
  }
  const config = await getSavedPaymentFeeConfig();
  if (!config) return NextResponse.json({ error: 'The saved fee configuration could not be reloaded.' }, { status: 500 });
  return NextResponse.json({ configuration: responseConfiguration(config, methodConfiguration(config)) }, { headers: { 'Cache-Control': 'private, no-store' } });
}
