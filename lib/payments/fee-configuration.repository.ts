import 'server-only';

import { createAdminClient } from '@/lib/supabase/admin';
import {
  DEFAULT_PAYMENT_FEE_CONFIG,
  type HostedPaymentMethod,
  type PaymentFeeConfig,
} from '@/lib/payments/fee-calculation.service';

type StoredMethod = {
  enabled?: boolean;
  percentagePpm?: number;
  fixedFeeCents?: number;
  strategy?: 'percentage_plus_fixed' | 'percentage_or_fixed';
  customerPassThroughPermitted?: boolean;
};

type FeeConfigRow = {
  version: number;
  service_fee_per_paid_participant_cents: number;
  processing_fee_vat_bps: number;
  fee_allocation: PaymentFeeConfig['allocation'];
  customer_pass_through_enabled: boolean;
  methods: Record<string, StoredMethod>;
};

const methodIds: HostedPaymentMethod[] = [
  'qrph', 'gcash', 'maya', 'grabpay', 'shopeepay', 'local_card',
  'international_card', 'billease', 'qrph_instant', 'direct_online_banking',
];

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
    currency: 'PHP',
    serviceFeePerPaidParticipantCents: row.service_fee_per_paid_participant_cents,
    processingFeeVatBps: row.processing_fee_vat_bps,
    allocation: row.fee_allocation,
    customerPassThroughEnabled: row.customer_pass_through_enabled,
    methods,
  };
}

/** Reads the active versioned fee configuration. Returns null until the local schema is migrated. */
export async function getActivePaymentFeeConfig(): Promise<PaymentFeeConfig | null> {
  const db = createAdminClient();
  const { data: active, error: activeError } = await db.from('payment_fee_configuration_active')
    .select('configuration_version').eq('singleton', true).maybeSingle();
  if (activeError || !active) return null;
  const { data, error } = await db.from('payment_fee_configurations').select('*')
    .eq('version', active.configuration_version).maybeSingle();
  if (error || !data) return null;
  return toPaymentFeeConfig(data as FeeConfigRow);
}

