import { describe, expect, it } from 'vitest';
import {
  calculatePaymentFeeQuote,
  DEFAULT_PAYMENT_FEE_CONFIG,
  feeBearingParticipantCount,
  type PaymentFeeConfig,
} from '@/lib/payments/fee-calculation.service';

function config(overrides: Partial<PaymentFeeConfig> = {}): PaymentFeeConfig {
  return {
    ...structuredClone(DEFAULT_PAYMENT_FEE_CONFIG),
    ...overrides,
  };
}

describe('payment fee calculation service', () => {
  it('does not charge the RaceDeck service fee when a promo makes the checkout free', () => {
    const participants = feeBearingParticipantCount(30_000, 30_000, 1);
    const quote = calculatePaymentFeeQuote({ registrationSubtotalCents: 30_000, discountCents: 30_000, participantCount: participants });
    expect(participants).toBe(0);
    expect(quote.serviceFeeCents).toBe(0);
    expect(quote.totalPayableCents).toBe(0);
  });

  it.each([
    [1, 3_000],
    [2, 6_000],
    [5, 15_000],
  ])('calculates the RaceDeck service fee for %i paid participants', (participantCount, expectedFeeCents) => {
    const quote = calculatePaymentFeeQuote({ registrationSubtotalCents: 140_000, participantCount });

    expect(quote.serviceFeeCents).toBe(expectedFeeCents);
    expect(quote.totalPayableCents).toBe(140_000 + expectedFeeCents);
  });

  it('applies VAT to the processing fee and calculates that fee from the full payable amount', () => {
    const paymentConfig = config({
      methods: {
        ...structuredClone(DEFAULT_PAYMENT_FEE_CONFIG.methods),
        local_card: {
          enabled: true,
          percentagePpm: 10_000,
          fixedFeeCents: 100,
          strategy: 'percentage_plus_fixed',
          customerPassThroughPermitted: false,
        },
      },
    });

    const quote = calculatePaymentFeeQuote(
      { registrationSubtotalCents: 10_000, participantCount: 1 },
      paymentConfig,
    );
    const estimate = quote.processingFeeEstimates.find((fee) => fee.method === 'local_card');

    // Charge basis is PHP 130.00: PHP 100.00 registration + PHP 30 service fee.
    expect(estimate).toMatchObject({
      percentageFeeCents: 130,
      fixedFeeCents: 100,
      feeBeforeVatCents: 230,
      vatCents: 28,
      totalProcessingFeeCents: 258,
      isEstimate: true,
    });
    expect(quote.totalPayableCents).toBe(13_000); // VAT is not charged on the registration amount.
  });

  it('supports a percentage-or-fixed rate and rounds fee values to whole centavos', () => {
    const paymentConfig = config({
      serviceFeePerPaidParticipantCents: 0,
      methods: {
        ...structuredClone(DEFAULT_PAYMENT_FEE_CONFIG.methods),
        direct_online_banking: {
          enabled: true,
          percentagePpm: 50_000,
          fixedFeeCents: 1,
          strategy: 'percentage_or_fixed',
          customerPassThroughPermitted: false,
        },
      },
    });

    const quote = calculatePaymentFeeQuote(
      { registrationSubtotalCents: 10, participantCount: 0 },
      paymentConfig,
    );
    const estimate = quote.processingFeeEstimates.find((fee) => fee.method === 'direct_online_banking');

    // 5% of PHP 0.10 is half a centavo, rounded to PHP 0.01; max(percentage, fixed) is used.
    expect(estimate).toMatchObject({
      percentageFeeCents: 1,
      fixedFeeCents: 1,
      feeBeforeVatCents: 1,
      vatCents: 0,
      totalProcessingFeeCents: 1,
    });
  });

  it('applies discounts to the combined registration and merchandise subtotal before the per-person fee', () => {
    const quote = calculatePaymentFeeQuote({
      // PHP 100 registration + PHP 25 merchandise.
      registrationSubtotalCents: 12_500,
      discountCents: 500,
      participantCount: 2,
    });

    expect(quote).toMatchObject({
      registrationSubtotalCents: 12_500,
      discountCents: 500,
      discountedSubtotalCents: 12_000,
      serviceFeeCents: 6_000,
      totalPayableCents: 18_000,
    });
  });

  it('clamps a discount to the subtotal and keeps the per-paid-participant fee', () => {
    const quote = calculatePaymentFeeQuote({
      registrationSubtotalCents: 5_000,
      discountCents: 8_000,
      participantCount: 2,
    });

    expect(quote).toMatchObject({
      discountCents: 5_000,
      discountedSubtotalCents: 0,
      serviceFeeCents: 6_000,
      totalPayableCents: 6_000,
    });
  });

  it('does not add a service fee when there are no paid participants', () => {
    const quote = calculatePaymentFeeQuote({
      registrationSubtotalCents: 0,
      participantCount: 0,
    });

    expect(quote.serviceFeeCents).toBe(0);
    expect(quote.totalPayableCents).toBe(0);
  });

  it('includes the card fixed fee in the processing estimate before VAT', () => {
    const paymentConfig = config({
      serviceFeePerPaidParticipantCents: 0,
      methods: {
        ...structuredClone(DEFAULT_PAYMENT_FEE_CONFIG.methods),
        local_card: {
          enabled: true,
          percentagePpm: 0,
          fixedFeeCents: 1_339,
          strategy: 'percentage_plus_fixed',
          customerPassThroughPermitted: false,
        },
      },
    });

    const quote = calculatePaymentFeeQuote({ registrationSubtotalCents: 1_000, participantCount: 1 }, paymentConfig);
    expect(quote.processingFeeEstimates[0]).toMatchObject({
      method: 'local_card',
      percentageFeeCents: 0,
      fixedFeeCents: 1_339,
      feeBeforeVatCents: 1_339,
      vatCents: 161,
      totalProcessingFeeCents: 1_500,
    });
  });

  it('adds only an explicitly permitted method estimate for customer pass-through', () => {
    const paymentConfig = config({
      allocation: 'customer_pass_through',
      customerPassThroughEnabled: true,
      methods: {
        ...structuredClone(DEFAULT_PAYMENT_FEE_CONFIG.methods),
        qrph: {
          enabled: true,
          percentagePpm: 10_000,
          fixedFeeCents: 0,
          strategy: 'percentage_plus_fixed',
          customerPassThroughPermitted: true,
        },
      },
    });

    const quote = calculatePaymentFeeQuote({
      registrationSubtotalCents: 10_000,
      participantCount: 1,
      paymentMethod: 'qrph',
    }, paymentConfig);

    // 1% of the PHP 130 base plus 12% VAT on that fee.
    expect(quote.processingFeeEstimates[0]).toMatchObject({
      feeBeforeVatCents: 130,
      vatCents: 16,
      totalProcessingFeeCents: 146,
      includedInParticipantTotal: true,
    });
    expect(quote.totalPayableCents).toBe(13_146);
    expect(quote.totalPayableIncludesEstimatedProcessingFee).toBe(true);
  });

  it('rejects invalid amounts, counts, VAT, and malformed rate values', () => {
    expect(() => calculatePaymentFeeQuote({ registrationSubtotalCents: -1, participantCount: 1 })).toThrow();
    expect(() => calculatePaymentFeeQuote({ registrationSubtotalCents: 1, participantCount: 1.5 })).toThrow();
    expect(() => calculatePaymentFeeQuote({ registrationSubtotalCents: 1, participantCount: 1 }, config({ processingFeeVatBps: 10_001 }))).toThrow();

    const invalidRate = config({
      methods: {
        ...structuredClone(DEFAULT_PAYMENT_FEE_CONFIG.methods),
        qrph: { ...DEFAULT_PAYMENT_FEE_CONFIG.methods.qrph, enabled: true, percentagePpm: -1 },
      },
    });
    expect(() => calculatePaymentFeeQuote({ registrationSubtotalCents: 1_000, participantCount: 1 }, invalidRate)).toThrow('Invalid percentage rate for qrph');
  });

  it('does not expose fee estimates for methods that are not enabled', () => {
    const quote = calculatePaymentFeeQuote({
      registrationSubtotalCents: 10_000,
      participantCount: 1,
      paymentMethod: 'qrph',
    });

    expect(quote.processingFeeEstimates).toEqual([]);
    expect(quote.totalPayableIncludesEstimatedProcessingFee).toBe(false);
  });

  it('rejects customer pass-through when a configured method is disabled', () => {
    const paymentConfig = config({
      allocation: 'customer_pass_through',
      customerPassThroughEnabled: true,
    });

    expect(() => calculatePaymentFeeQuote(
      { registrationSubtotalCents: 10_000, participantCount: 1, paymentMethod: 'qrph' },
      paymentConfig,
    )).toThrow('Customer processing-fee pass-through is not permitted for qrph');
  });

  it('estimates merchant-side processing costs without adding them to participant checkout', () => {
    const paymentConfig = config({
      methods: {
        ...structuredClone(DEFAULT_PAYMENT_FEE_CONFIG.methods),
        qrph: {
          enabled: true,
          percentagePpm: 13_400,
          fixedFeeCents: 0,
          strategy: 'percentage_plus_fixed',
          customerPassThroughPermitted: false,
        },
      },
    });

    const quote = calculatePaymentFeeQuote({
      registrationSubtotalCents: 10_000,
      participantCount: 1,
      paymentMethod: 'qrph',
    }, paymentConfig);

    expect(quote.processingFeeEstimates).toHaveLength(1);
    expect(quote.processingFeeEstimates[0].totalProcessingFeeCents).toBeGreaterThan(0);
    expect(quote.processingFeeEstimates[0].includedInParticipantTotal).toBe(false);
    expect(quote.totalPayableCents).toBe(13_000);
    expect(quote.totalPayableIncludesEstimatedProcessingFee).toBe(false);
  });
});
