import type { PaymentFeeConfig } from '@/lib/payments/fee-calculation.service';

/** Keep participant checkout closed until merchant capabilities are explicitly approved and enabled. */
export function restrictCheckoutUntilMerchantApproval(config: PaymentFeeConfig, livePaymentsEnabled: boolean): PaymentFeeConfig {
  if (livePaymentsEnabled) return config;
  const methods = { ...config.methods };
  for (const id of Object.keys(methods) as Array<keyof PaymentFeeConfig['methods']>) {
    methods[id] = { ...methods[id], enabled: false, customerPassThroughPermitted: false };
  }
  return { ...config, methods, customerPassThroughEnabled: false };
}
