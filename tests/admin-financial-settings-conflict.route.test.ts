import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PaymentFeeConfig } from '@/lib/payments/fee-calculation.service';
import { PLATFORM_PAYMENT_METHOD_IDS } from '@/lib/payments/platform-payment-methods';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  requireInternalApiRoles: vi.fn(),
  from: vi.fn(),
  select: vi.fn(),
  eq: vi.fn(),
  maybeSingle: vi.fn(),
  rpc: vi.fn(),
  getSavedPaymentFeeConfig: vi.fn(),
}));

vi.mock('@/lib/auth/rbac', () => ({ requireInternalApiRoles: mocks.requireInternalApiRoles }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc: mocks.rpc, from: mocks.from }) }));
vi.mock('@/lib/payments/fee-configuration.repository', () => ({ getSavedPaymentFeeConfig: mocks.getSavedPaymentFeeConfig }));

import { PUT } from '@/app/api/admin/financial-settings/route';

function savedConfig(version: number): PaymentFeeConfig {
  const methods = Object.fromEntries(PLATFORM_PAYMENT_METHOD_IDS.map((id) => [id, {
    enabled: id === 'qrph',
    percentagePpm: id === 'qrph' ? 13_400 : 0,
    fixedFeeCents: 0,
    strategy: 'percentage_plus_fixed',
    customerPassThroughPermitted: id === 'qrph',
  }])) as PaymentFeeConfig['methods'];

  return {
    version: String(version),
    effectiveAt: `2026-12-${String(Math.min(version, 28)).padStart(2, '0')}T00:00:00.000Z`,
    currency: 'PHP',
    serviceFeePerPaidParticipantCents: 3_000,
    processingFeeVatBps: 1_200,
    allocation: 'customer_pass_through',
    customerPassThroughEnabled: true,
    methods,
  };
}

function updateBody(version: number) {
  return {
    configuration: {
      version,
      effectiveAt: null,
      serviceFeeCents: 3_000,
      feeAllocation: 'customer_pass_through',
      customerPassThroughEnabled: true,
      methods: Object.fromEntries(PLATFORM_PAYMENT_METHOD_IDS.map((id) => [id, {
        enabled: id === 'qrph',
        percentBps: id === 'qrph' ? 134 : 0,
        fixedFeeCents: 0,
        vatBps: 1_200,
        customerPassThroughPermitted: id === 'qrph',
      }])),
    },
  };
}

function request(version: number) {
  return new Request('http://localhost/api/admin/financial-settings', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(updateBody(version)),
  });
}

describe('admin financial settings version conflicts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireInternalApiRoles.mockResolvedValue({
      context: { user: { id: 'super-admin-1' }, internalRoles: ['super_admin'] },
    });
    mocks.from.mockReturnValue({ select: mocks.select });
    mocks.select.mockReturnValue({ eq: mocks.eq });
    mocks.eq.mockReturnValue({ maybeSingle: mocks.maybeSingle });
    mocks.maybeSingle.mockResolvedValue({ data: { configuration_version: 5 }, error: null });
    mocks.getSavedPaymentFeeConfig.mockResolvedValue(savedConfig(5));
    mocks.rpc.mockResolvedValue({ data: 6, error: null });
  });

  it('returns the latest saved configuration and skips the activation RPC when the submitted version is already stale', async () => {
    mocks.getSavedPaymentFeeConfig.mockResolvedValue(savedConfig(5));

    const response = await PUT(request(4));
    if (!response) throw new Error('Financial settings PUT did not return a response.');
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.error).toMatch(/changed|refresh/i);
    expect(body.configuration).toMatchObject({
      version: 5,
      serviceFeeCents: 3_000,
      feeAllocation: 'customer_pass_through',
      methods: { qrph: { enabled: true, percentBps: 134 } },
    });
    expect(mocks.from).toHaveBeenCalledWith('payment_fee_configuration_active');
    expect(mocks.select).toHaveBeenCalledWith('configuration_version');
    expect(mocks.eq).toHaveBeenCalledWith('singleton', true);
    expect(mocks.getSavedPaymentFeeConfig).toHaveBeenCalledTimes(1);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it.each([
    ['the RPC -1 conflict sentinel', { data: -1, error: null }],
    ['the legacy SQLSTATE 40001 conflict', { data: null, error: { code: '40001', message: 'serialization conflict' } }],
  ])('maps %s to 409 and includes the refreshed configuration', async (_description, rpcResult) => {
    mocks.getSavedPaymentFeeConfig.mockResolvedValue(savedConfig(6));
    mocks.rpc.mockResolvedValue(rpcResult);

    const response = await PUT(request(5));
    if (!response) throw new Error('Financial settings PUT did not return a response.');
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.error).toMatch(/changed|refresh/i);
    expect(body.configuration).toMatchObject({
      version: 6,
      serviceFeeCents: 3_000,
      feeAllocation: 'customer_pass_through',
      methods: { qrph: { enabled: true, percentBps: 134 } },
    });
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    expect(mocks.rpc).toHaveBeenCalledWith('activate_payment_fee_configuration', expect.objectContaining({
      p_expected_version: 5,
      p_actor_user_id: 'super-admin-1',
    }));
  });
});
