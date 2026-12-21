import 'server-only';

import { createAdminClient } from '@/lib/supabase/admin';
import {
  DEFAULT_PAYMENT_FEE_CONFIG,
  type HostedPaymentMethod,
  type PaymentFeeConfig,
} from '@/lib/payments/fee-calculation.service';
import type { CheckoutPaymentMethod } from '@/lib/payments/gateway.interface';
import { PLATFORM_PAYMENT_METHOD_IDS } from '@/lib/payments/platform-payment-methods';
import { restrictCheckoutUntilMerchantApproval } from '@/lib/payments/checkout-readiness';

type StoredMethod = {
  enabled?: boolean;
  percentagePpm?: number;
  fixedFeeCents?: number;
  strategy?: 'percentage_plus_fixed' | 'percentage_or_fixed';
  customerPassThroughPermitted?: boolean;
};

type FeeConfigRow = {
  version: number;
  effective_at?: string;
  service_fee_per_paid_participant_cents: number;
  processing_fee_vat_bps: number;
  fee_allocation: PaymentFeeConfig['allocation'];
  customer_pass_through_enabled: boolean;
  methods: Record<string, StoredMethod>;
};

const methodIds: HostedPaymentMethod[] = [...PLATFORM_PAYMENT_METHOD_IDS];

export function toPaymentFeeConfig(row: FeeConfigRow): PaymentFeeConfig {
  const methods = { ...DEFAULT_PAYMENT_FEE_CONFIG.methods };
  for (const id of methodIds) {
    const stored = row.methods?.[id];
    if (!stored) continue;
    methods[id] = {
      enabled: stored.enabled === true,
      percentagePpm: Number.isSafeInteger(stored.percentagePpm) && Number(stored.percentagePpm) >= 0 ? Number(stored.percentagePpm) : 0,
      fixedFeeCents: Number.isSafeInteger(stored.fixedFeeCents) && Number(stored.fixedFeeCents) >= 0 ? Number(stored.fixedFeeCents) : 0,
      strategy: stored.strategy === 'percentage_or_fixed' ? 'percentage_or_fixed' : 'percentage_plus_fixed',
      customerPassThroughPermitted: stored.customerPassThroughPermitted === true,
    };
  }
  return {
    version: String(row.version),
    effectiveAt: row.effective_at,
    currency: 'PHP',
    serviceFeePerPaidParticipantCents: row.service_fee_per_paid_participant_cents,
    processingFeeVatBps: row.processing_fee_vat_bps,
    allocation: row.fee_allocation,
    customerPassThroughEnabled: row.customer_pass_through_enabled,
    methods,
  };
}

/** Payment choices exposed in participant checkout, filtered by active fee policy. */
export function getEnabledCheckoutMethods(config: PaymentFeeConfig): CheckoutPaymentMethod[] {
  const providerMethods: Record<string, CheckoutPaymentMethod> = {
    qrph: 'qrph',
    gcash: 'gcash',
    maya: 'paymaya',
    shopeepay: 'shopeepay',
    local_card: 'card',
    international_card: 'card',
  };
  const groups = new Set<CheckoutPaymentMethod>();

  for (const [id, method] of Object.entries(config.methods)) {
    const providerMethod = providerMethods[id];
    if (!providerMethod || !method.enabled) continue;
    groups.add(providerMethod);
  }

  // Checkout availability and fee pass-through eligibility are separate. An
  // unverified fee arrangement must not make an otherwise enabled payment
  // method unavailable; the quote simply excludes its fee from the total.
  return Array.from(groups);
}

/** Reads the active versioned fee configuration as saved, for restricted Super Admin settings only. */
export async function getSavedPaymentFeeConfig(): Promise<PaymentFeeConfig | null> {
  const db = createAdminClient();
  const { data: active, error: activeError } = await db.from('payment_fee_configuration_active')
    .select('configuration_version').eq('singleton', true).maybeSingle();
  if (activeError || !active) return null;
  const { data, error } = await db.from('payment_fee_configurations').select('*')
    .eq('version', active.configuration_version).maybeSingle();
  if (error || !data) return null;
  return toPaymentFeeConfig(data as FeeConfigRow);
}

/** Reads the active versioned configuration after applying the production payment approval gate. */
export async function getActivePaymentFeeConfig(): Promise<PaymentFeeConfig | null> {
  const config = await getSavedPaymentFeeConfig();
  if (!config) return null;
  const livePaymentsEnabled = process.env.PAYMONGO_LIVE_PAYMENTS_ENABLED === 'true' && Boolean(process.env.PAYMONGO_SECRET_KEY);
  return restrictCheckoutUntilMerchantApproval(config, livePaymentsEnabled);
}

