import { describe, expect, it } from 'vitest';
import { onlyPlatformPaymentMethods, setPaymentMethodEnabled } from '@/lib/payments/platform-payment-methods';

describe('platform payment method allowlist', () => {
  it('removes unsupported fee methods from configurations submitted by the settings form', () => {
    const methods = onlyPlatformPaymentMethods({
      qrph: { enabled: true },
      gcash: { enabled: true },
      grabpay: { enabled: true },
      billease: { enabled: true },
      direct_online_banking: { enabled: true },
    });

    expect(Object.keys(methods)).toEqual(['qrph', 'gcash']);
  });

  it('automatically selects pass-through when a Super Admin enables a method', () => {
    expect(setPaymentMethodEnabled({ enabled: false, customerPassThroughPermitted: false }, true)).toEqual({
      enabled: true,
      customerPassThroughPermitted: true,
    });
  });

  it('clears pass-through eligibility when a method is disabled', () => {
    expect(setPaymentMethodEnabled({ enabled: true, customerPassThroughPermitted: true }, false)).toEqual({
      enabled: false,
      customerPassThroughPermitted: false,
    });
  });
});
