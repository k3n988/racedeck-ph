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

  it('defaults to customer-paid policy without enabling pass-through for any unverified method', () => {
    expect(DEFAULT_PAYMENT_FEE_CONFIG.allocation).toBe('customer_pass_through');
    expect(DEFAULT_PAYMENT_FEE_CONFIG.customerPassThroughEnabled).toBe(true);
    expect(DEFAULT_PAYMENT_FEE_CONFIG.serviceFeePerPaidParticipantCents).toBe(3_000);
    expect(Object.values(DEFAULT_PAYMENT_FEE_CONFIG.methods).every((method) => !method.customerPassThroughPermitted)).toBe(true);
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

    // The processing fee is grossed up from the full charged amount, then 12% VAT is applied once.
    expect(quote.processingFeeEstimates[0]).toMatchObject({
      feeBeforeVatCents: 131,
      vatCents: 16,
      totalProcessingFeeCents: 147,
      includedInParticipantTotal: true,
    });
    expect(quote.totalPayableCents).toBe(13_147);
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

  it('keeps an enabled payment method usable without adding a fee when pass-through is unverified', () => {
    const paymentConfig = config({
      allocation: 'customer_pass_through',
      customerPassThroughEnabled: true,
      methods: {
        ...structuredClone(DEFAULT_PAYMENT_FEE_CONFIG.methods),
        qrph: { ...DEFAULT_PAYMENT_FEE_CONFIG.methods.qrph, enabled: true, percentagePpm: 10_000 },
      },
    });

    const quote = calculatePaymentFeeQuote(
      { registrationSubtotalCents: 10_000, participantCount: 1, paymentMethod: 'qrph' },
      paymentConfig,
    );

    expect(quote.totalPayableCents).toBe(13_000);
    expect(quote.totalPayableIncludesEstimatedProcessingFee).toBe(false);
    expect(quote.processingFeeEstimates[0]).toMatchObject({ totalProcessingFeeCents: 146, includedInParticipantTotal: false });
  });

  it('does not pass a card fee through unless local and international card eligibility and pricing match', () => {
    const paymentConfig = config({
      allocation: 'customer_pass_through',
      customerPassThroughEnabled: true,
      methods: {
        ...structuredClone(DEFAULT_PAYMENT_FEE_CONFIG.methods),
        local_card: { enabled: true, percentagePpm: 10_000, fixedFeeCents: 0, strategy: 'percentage_plus_fixed', customerPassThroughPermitted: true },
        international_card: { enabled: true, percentagePpm: 20_000, fixedFeeCents: 0, strategy: 'percentage_plus_fixed', customerPassThroughPermitted: true },
      },
    });

    const quote = calculatePaymentFeeQuote({ registrationSubtotalCents: 10_000, participantCount: 1, paymentMethod: 'local_card' }, paymentConfig);

    expect(quote.totalPayableCents).toBe(13_000);
    expect(quote.totalPayableIncludesEstimatedProcessingFee).toBe(false);
  });

  it('grosses up card fees when both card ranges are verified with matching rates', () => {
    const cardRate = { enabled: true, percentagePpm: 10_000, fixedFeeCents: 100, strategy: 'percentage_plus_fixed' as const, customerPassThroughPermitted: true };
    const paymentConfig = config({
      allocation: 'customer_pass_through',
      customerPassThroughEnabled: true,
      methods: {
        ...structuredClone(DEFAULT_PAYMENT_FEE_CONFIG.methods),
        local_card: cardRate,
        international_card: { ...cardRate },
      },
    });

    const quote = calculatePaymentFeeQuote({ registrationSubtotalCents: 10_000, participantCount: 1, paymentMethod: 'local_card' }, paymentConfig);

    expect(quote.totalPayableIncludesEstimatedProcessingFee).toBe(true);
    expect(quote.totalPayableCents).toBeGreaterThan(13_000);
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

  it('grosses up percentage-plus-fixed pass-through fees from the final gross amount and applies VAT once', () => {
    const paymentConfig = config({
      allocation: 'customer_pass_through',
      customerPassThroughEnabled: true,
      processingFeeVatBps: 1_200,
      methods: {
        ...structuredClone(DEFAULT_PAYMENT_FEE_CONFIG.methods),
        qrph: {
          enabled: true,
          percentagePpm: 10_000,
          fixedFeeCents: 100,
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
    const estimate = quote.processingFeeEstimates.find((fee) => fee.method === 'qrph');

    // PHP 130.00 base + a PHP 2.61 processing fee (1% + PHP 1, then 12% VAT).
    expect(quote.totalPayableCents).toBe(13_261);
    expect(estimate).toMatchObject({
      percentageFeeCents: 133,
      fixedFeeCents: 100,
      feeBeforeVatCents: 233,
      vatCents: 28,
      totalProcessingFeeCents: 261,
      includedInParticipantTotal: true,
    });
    expect(quote.totalPayableCents - quote.serviceFeeCents - quote.registrationSubtotalCents)
      .toBe(estimate?.totalProcessingFeeCents);
  });

  it('uses the larger fixed or percentage amount for percentage-or-fixed gross-up', () => {
    const fixedWinsConfig = config({
      serviceFeePerPaidParticipantCents: 0,
      allocation: 'customer_pass_through',
      customerPassThroughEnabled: true,
      processingFeeVatBps: 0,
      methods: {
        ...structuredClone(DEFAULT_PAYMENT_FEE_CONFIG.methods),
        direct_online_banking: {
          enabled: true,
          percentagePpm: 10_000,
          fixedFeeCents: 300,
          strategy: 'percentage_or_fixed',
          customerPassThroughPermitted: true,
        },
      },
    });
    const fixedWins = calculatePaymentFeeQuote({
      registrationSubtotalCents: 10_000,
      participantCount: 0,
      paymentMethod: 'direct_online_banking',
    }, fixedWinsConfig);
    expect(fixedWins.totalPayableCents).toBe(10_300);
    expect(fixedWins.processingFeeEstimates[0]).toMatchObject({
      percentageFeeCents: 103,
      fixedFeeCents: 300,
      feeBeforeVatCents: 300,
      totalProcessingFeeCents: 300,
    });

    const percentageWinsConfig = config({
      serviceFeePerPaidParticipantCents: 0,
      processingFeeVatBps: 0,
      allocation: 'customer_pass_through',
      customerPassThroughEnabled: true,
      methods: {
        ...structuredClone(DEFAULT_PAYMENT_FEE_CONFIG.methods),
        direct_online_banking: {
          enabled: true,
          percentagePpm: 500_000,
          fixedFeeCents: 100,
          strategy: 'percentage_or_fixed',
          customerPassThroughPermitted: true,
        },
      },
    });
    const percentageWins = calculatePaymentFeeQuote({
      registrationSubtotalCents: 10_000,
      participantCount: 0,
      paymentMethod: 'direct_online_banking',
    }, percentageWinsConfig);
    expect(percentageWins.totalPayableCents).toBe(20_000);
    expect(percentageWins.processingFeeEstimates[0]).toMatchObject({
      percentageFeeCents: 10_000,
      fixedFeeCents: 100,
      feeBeforeVatCents: 10_000,
      totalProcessingFeeCents: 10_000,
    });
  });

  it('treats a VAT-inclusive configured rate as the whole fee and does not add VAT twice', () => {
    const paymentConfig = config({
      allocation: 'customer_pass_through',
      customerPassThroughEnabled: true,
      processingFeeVatBps: 0,
      methods: {
        ...structuredClone(DEFAULT_PAYMENT_FEE_CONFIG.methods),
        qrph: {
          enabled: true,
          percentagePpm: 15_000,
          fixedFeeCents: 0,
          strategy: 'percentage_plus_fixed',
          customerPassThroughPermitted: true,
        },
      },
    });

    const quote = calculatePaymentFeeQuote({
      registrationSubtotalCents: 105_000,
      participantCount: 1,
      paymentMethod: 'qrph',
    }, paymentConfig);
    const estimate = quote.processingFeeEstimates[0];

    // PHP 1,050 registration + PHP 30 administration fee = PHP 1,080 base.
    expect(quote.serviceFeeCents).toBe(3_000);
    expect(quote.totalPayableCents).toBe(109_645);
    expect(estimate).toMatchObject({
      feeBeforeVatCents: 1_645,
      vatCents: 0,
      totalProcessingFeeCents: 1_645,
      includedInParticipantTotal: true,
    });
  });

  it('adds configured VAT once to a VAT-exclusive rate', () => {
    const paymentConfig = config({
      allocation: 'customer_pass_through',
      customerPassThroughEnabled: true,
      processingFeeVatBps: 1_200,
      methods: {
        ...structuredClone(DEFAULT_PAYMENT_FEE_CONFIG.methods),
        qrph: {
          enabled: true,
          percentagePpm: 15_000,
          fixedFeeCents: 0,
          strategy: 'percentage_plus_fixed',
          customerPassThroughPermitted: true,
        },
      },
    });

    const quote = calculatePaymentFeeQuote({
      registrationSubtotalCents: 105_000,
      participantCount: 1,
      paymentMethod: 'qrph',
    }, paymentConfig);
    const estimate = quote.processingFeeEstimates[0];

    expect(quote.totalPayableCents).toBe(109_846);
    expect(estimate).toMatchObject({
      feeBeforeVatCents: 1_648,
      vatCents: 198,
      totalProcessingFeeCents: 1_846,
      includedInParticipantTotal: true,
    });
  });

  it('matches the requested PHP 1,050 + PHP 30 + VAT-inclusive 1.50% example', () => {
    const paymentConfig = config({
      allocation: 'customer_pass_through',
      customerPassThroughEnabled: true,
      processingFeeVatBps: 0,
      methods: {
        ...structuredClone(DEFAULT_PAYMENT_FEE_CONFIG.methods),
        qrph: {
          enabled: true,
          percentagePpm: 15_000,
          fixedFeeCents: 0,
          strategy: 'percentage_plus_fixed',
          customerPassThroughPermitted: true,
        },
      },
    });

    const quote = calculatePaymentFeeQuote({
      registrationSubtotalCents: 105_000,
      participantCount: 1,
      paymentMethod: 'qrph',
    }, paymentConfig);
    const estimate = quote.processingFeeEstimates[0];

    expect(quote).toMatchObject({
      registrationSubtotalCents: 105_000,
      serviceFeeCents: 3_000,
      totalPayableCents: 109_645,
      totalPayableIncludesEstimatedProcessingFee: true,
    });
    expect(quote.registrationSubtotalCents + quote.serviceFeeCents).toBe(108_000);
    expect(estimate?.totalProcessingFeeCents).toBe(1_645);
  });

  it('leaves the participant total unchanged when the merchant absorbs the processing fee', () => {
    const paymentConfig = config({
      allocation: 'merchant_absorbs',
      customerPassThroughEnabled: true,
      methods: {
        ...structuredClone(DEFAULT_PAYMENT_FEE_CONFIG.methods),
        qrph: {
          enabled: true,
          percentagePpm: 15_000,
          fixedFeeCents: 100,
          strategy: 'percentage_plus_fixed',
          customerPassThroughPermitted: true,
        },
      },
    });

    const quote = calculatePaymentFeeQuote({
      registrationSubtotalCents: 105_000,
      participantCount: 1,
      paymentMethod: 'qrph',
    }, paymentConfig);

    expect(quote.totalPayableCents).toBe(108_000);
    expect(quote.totalPayableIncludesEstimatedProcessingFee).toBe(false);
    expect(quote.processingFeeEstimates[0]).toMatchObject({
      totalProcessingFeeCents: 1_926,
      includedInParticipantTotal: false,
    });
  });
});
