import { describe, expect, it } from 'vitest';
import { calculateRefundableRegistrationAmount } from '@/lib/payments/refund-calculation';

describe('refundable registration amount', () => {
  it('excludes the PHP 30 RaceDeck fee and customer-paid PayMongo fee from a new checkout', () => {
    expect(calculateRefundableRegistrationAmount({
      amount_paid: '538.25',
      racedeck_service_fee: '30.00',
      estimated_processing_fee: '8.25',
      actual_processing_fee: '8.10',
      fee_configuration_version: 20,
      metadata: { processing_fee_included_in_total: true, processing_fee: 8.25 },
    })).toEqual({
      amountPaidCents: 53_825,
      administrationFeeCents: 3_000,
      processingFeeCents: 825,
      nonRefundableFeesCents: 3_825,
      refundableRegistrationCents: 50_000,
    });
  });

  it('does not subtract a processing cost the customer did not pay as a separate checkout fee', () => {
    const refundable = calculateRefundableRegistrationAmount({
      amount_paid: 530,
      racedeck_service_fee: 30,
      actual_processing_fee: 8.25,
      fee_configuration_version: 20,
      metadata: { processing_fee_included_in_total: false, processing_fee: 0 },
    });

    expect(refundable.refundableRegistrationCents).toBe(50_000);
    expect(refundable.processingFeeCents).toBe(0);
  });

  it('uses the actual PayMongo charge for legacy provider pass-on fees', () => {
    const refundable = calculateRefundableRegistrationAmount({
      amount_paid: 538.1,
      actual_processing_fee: 8.1,
      fee_configuration_version: null,
      metadata: { platform_fee: 30, pass_on_fees_requested: true, processing_fee: 8.1 },
    });

    expect(refundable.refundableRegistrationCents).toBe(50_000);
    expect(refundable.processingFeeCents).toBe(810);
  });

  it('clamps non-refundable fees to the amount actually paid', () => {
    const refundable = calculateRefundableRegistrationAmount({ amount_paid: 10, racedeck_service_fee: 30 });

    expect(refundable.nonRefundableFeesCents).toBe(1_000);
    expect(refundable.refundableRegistrationCents).toBe(0);
  });
});
