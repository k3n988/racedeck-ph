import { describe, expect, it } from 'vitest';
import { DEFAULT_PAYMENT_FEE_CONFIG, type PaymentFeeConfig } from '@/lib/payments/fee-calculation.service';
import { restrictCheckoutUntilMerchantApproval } from '@/lib/payments/checkout-readiness';
import { getEnabledCheckoutMethods } from '@/lib/payments/fee-configuration.repository';

describe('merchant approval checkout gate', () => {
  it('keeps all saved payment methods unavailable until live payments are explicitly enabled', () => {
    const enabledConfig = {
      ...DEFAULT_PAYMENT_FEE_CONFIG,
      customerPassThroughEnabled: true,
      allocation: 'customer_pass_through' as const,
      methods: Object.fromEntries(Object.entries(DEFAULT_PAYMENT_FEE_CONFIG.methods).map(([key, method]) => [key, { ...method, enabled: true, customerPassThroughPermitted: true }])) as PaymentFeeConfig['methods'],
    };

    const gated = restrictCheckoutUntilMerchantApproval(enabledConfig, false);
    expect(gated.customerPassThroughEnabled).toBe(false);
    expect(Object.values(gated.methods).every((method) => !method.enabled && !method.customerPassThroughPermitted)).toBe(true);
  });

  it('returns the saved configuration after the explicit live payment gate is opened', () => {
    const enabledConfig = {
      ...DEFAULT_PAYMENT_FEE_CONFIG,
      methods: { ...DEFAULT_PAYMENT_FEE_CONFIG.methods, gcash: { ...DEFAULT_PAYMENT_FEE_CONFIG.methods.gcash, enabled: true } },
    };

    expect(restrictCheckoutUntilMerchantApproval(enabledConfig, true)).toBe(enabledConfig);
    expect(enabledConfig.methods.gcash.enabled).toBe(true);
  });
});

describe('enabled checkout methods and fee eligibility', () => {
  it('keeps methods available when customer fee pass-through is not approved', () => {
    const config: PaymentFeeConfig = {
      ...DEFAULT_PAYMENT_FEE_CONFIG,
      allocation: 'customer_pass_through',
      customerPassThroughEnabled: true,
      methods: {
        ...DEFAULT_PAYMENT_FEE_CONFIG.methods,
        qrph: { ...DEFAULT_PAYMENT_FEE_CONFIG.methods.qrph, enabled: true, customerPassThroughPermitted: false },
        gcash: { ...DEFAULT_PAYMENT_FEE_CONFIG.methods.gcash, enabled: true, customerPassThroughPermitted: false },
      },
    };

    expect(getEnabledCheckoutMethods(config)).toEqual(['qrph', 'gcash']);
  });
});
