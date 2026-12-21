import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }));

import { getEnabledCheckoutMethods } from '@/lib/payments/fee-configuration.repository';
import { DEFAULT_PAYMENT_FEE_CONFIG, type PaymentFeeConfig } from '@/lib/payments/fee-calculation.service';

describe('enabled checkout payment methods', () => {
  it('exposes only configured supported methods, including ShopeePay and cards', () => {
    const methods = {
      ...DEFAULT_PAYMENT_FEE_CONFIG.methods,
      qrph: { ...DEFAULT_PAYMENT_FEE_CONFIG.methods.qrph, enabled: true },
      gcash: { ...DEFAULT_PAYMENT_FEE_CONFIG.methods.gcash, enabled: true },
      maya: { ...DEFAULT_PAYMENT_FEE_CONFIG.methods.maya, enabled: true },
      shopeepay: { ...DEFAULT_PAYMENT_FEE_CONFIG.methods.shopeepay, enabled: true },
      local_card: { ...DEFAULT_PAYMENT_FEE_CONFIG.methods.local_card, enabled: true },
      international_card: { ...DEFAULT_PAYMENT_FEE_CONFIG.methods.international_card, enabled: true },
    } satisfies PaymentFeeConfig['methods'];

    expect(getEnabledCheckoutMethods({ ...DEFAULT_PAYMENT_FEE_CONFIG, methods })).toEqual([
      'qrph', 'gcash', 'paymaya', 'shopeepay', 'card',
    ]);
  });
});
