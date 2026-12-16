/** Integer-centavo payment fee estimates. Estimates are not settlement records. */

export type HostedPaymentMethod =
  | 'qrph'
  | 'gcash'
  | 'maya'
  | 'grabpay'
  | 'shopeepay'
  | 'local_card'
  | 'international_card'
  | 'billease'
  | 'qrph_instant'
  | 'direct_online_banking';

export type FeeRateStrategy = 'percentage_plus_fixed' | 'percentage_or_fixed';
export type ProcessingFeeAllocation = 'merchant_absorbs' | 'organizer_absorbs' | 'customer_pass_through';

export type PaymentMethodFeeRate = {
  enabled: boolean;
  /** Integer parts per million: 10,000 ppm = 1%. */
  percentagePpm: number;
  fixedFeeCents: number;
  strategy: FeeRateStrategy;
  /** Must be expressly enabled for both configuration and payment method. */
  customerPassThroughPermitted: boolean;
};

export type PaymentFeeConfig = {
  version: string;
  currency: 'PHP';
  serviceFeePerPaidParticipantCents: number;
  processingFeeVatBps: number;
  allocation: ProcessingFeeAllocation;
  customerPassThroughEnabled: boolean;
  methods: Record<HostedPaymentMethod, PaymentMethodFeeRate>;
};

export type PaymentFeeInput = {
  registrationSubtotalCents: number;
  discountCents?: number;
  participantCount: number;
  /** Required to add a permitted pass-through estimate to total payable. */
  paymentMethod?: HostedPaymentMethod;
};

export type ProcessingFeeEstimate = {
  method: HostedPaymentMethod;
  percentageFeeCents: number;
  fixedFeeCents: number;
  feeBeforeVatCents: number;
  vatCents: number;
  totalProcessingFeeCents: number;
  includedInParticipantTotal: boolean;
  isEstimate: true;
};

export type PaymentFeeQuote = {
  currency: 'PHP';
  feeConfigurationVersion: string;
  registrationSubtotalCents: number;
  discountCents: number;
  discountedSubtotalCents: number;
  paidParticipantCount: number;
  serviceFeeCents: number;
  totalPayableCents: number;
  feeAllocation: ProcessingFeeAllocation;
  processingFeeEstimates: ProcessingFeeEstimate[];
  totalPayableIncludesEstimatedProcessingFee: boolean;
};

const disabledRate = (percentagePpm: number, fixedFeeCents = 0, strategy: FeeRateStrategy = 'percentage_plus_fixed'): PaymentMethodFeeRate => ({
  enabled: false,
  percentagePpm,
  fixedFeeCents,
  strategy,
  customerPassThroughPermitted: false,
});

/**
 * Rates from the supplied RaceDeck fee brief. Methods start disabled because
 * merchant activation must be verified and saved in Super Admin settings.
 * The direct-bank value is intentionally disabled and requires confirmation.
 */
export const DEFAULT_PAYMENT_FEE_CONFIG: PaymentFeeConfig = {
  version: '2026-12-16-v1',
  currency: 'PHP',
  serviceFeePerPaidParticipantCents: 3_000,
  processingFeeVatBps: 1_200,
  allocation: 'merchant_absorbs',
  customerPassThroughEnabled: false,
  methods: {
    qrph: disabledRate(13_400),
    gcash: disabledRate(22_300),
    maya: disabledRate(17_900),
    grabpay: disabledRate(19_600),
    shopeepay: disabledRate(17_000),
    local_card: disabledRate(31_250, 1_339),
    international_card: disabledRate(40_200, 1_339),
    billease: disabledRate(13_400),
    qrph_instant: disabledRate(22_300),
    direct_online_banking: disabledRate(7_100, 1_339, 'percentage_or_fixed'),
  },
};

const RATE_DENOMINATOR = BigInt(1_000_000);
const BPS_DENOMINATOR = BigInt(10_000);

function requireSafeNonNegativeInteger(value: number, name: string): bigint {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(`${name} must be a non-negative safe integer`);
  return BigInt(value);
}

function divideRounded(numerator: bigint, denominator: bigint): bigint {
  return (numerator + denominator / BigInt(2)) / denominator;
}

function asSafeNumber(value: bigint, name: string): number {
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error(`${name} exceeds the supported amount`);
  return Number(value);
}

/** A fully discounted or free checkout has no paid participants for fee purposes. */
export function feeBearingParticipantCount(subtotalCents: number, discountCents: number, paidParticipantCount: number): number {
  const subtotal = requireSafeNonNegativeInteger(subtotalCents, 'Registration subtotal');
  const discount = requireSafeNonNegativeInteger(discountCents, 'Discount');
  const participants = requireSafeNonNegativeInteger(paidParticipantCount, 'Paid participant count');
  return subtotal - (discount > subtotal ? subtotal : discount) > 0 ? asSafeNumber(participants, 'Paid participant count') : 0;
}

function estimateProcessingFee(chargeCents: bigint, rate: PaymentMethodFeeRate, vatBps: bigint): Omit<ProcessingFeeEstimate, 'method' | 'includedInParticipantTotal' | 'isEstimate'> {
  const percentageFee = divideRounded(chargeCents * BigInt(rate.percentagePpm), RATE_DENOMINATOR);
  const fixedFee = BigInt(rate.fixedFeeCents);
  const feeBeforeVat = rate.strategy === 'percentage_or_fixed'
    ? (percentageFee > fixedFee ? percentageFee : fixedFee)
    : percentageFee + fixedFee;
  const vat = divideRounded(feeBeforeVat * vatBps, BPS_DENOMINATOR);
  return {
    percentageFeeCents: asSafeNumber(percentageFee, 'Percentage fee'),
    fixedFeeCents: asSafeNumber(fixedFee, 'Fixed fee'),
    feeBeforeVatCents: asSafeNumber(feeBeforeVat, 'Processing fee'),
    vatCents: asSafeNumber(vat, 'Processing fee VAT'),
    totalProcessingFeeCents: asSafeNumber(feeBeforeVat + vat, 'Processing fee total'),
  };
}

export function calculatePaymentFeeQuote(input: PaymentFeeInput, config: PaymentFeeConfig = DEFAULT_PAYMENT_FEE_CONFIG): PaymentFeeQuote {
  const subtotal = requireSafeNonNegativeInteger(input.registrationSubtotalCents, 'Registration subtotal');
  const requestedDiscount = requireSafeNonNegativeInteger(input.discountCents ?? 0, 'Discount');
  const participants = requireSafeNonNegativeInteger(input.participantCount, 'Participant count');
  const vatBps = requireSafeNonNegativeInteger(config.processingFeeVatBps, 'Processing fee VAT rate');
  const serviceFeePerParticipant = requireSafeNonNegativeInteger(config.serviceFeePerPaidParticipantCents, 'Service fee');
  if (vatBps > BPS_DENOMINATOR) throw new Error('Processing fee VAT rate cannot exceed 100%');
  if (!config.version.trim()) throw new Error('Fee configuration version is required');

  const discount = requestedDiscount > subtotal ? subtotal : requestedDiscount;
  const discountedSubtotal = subtotal - discount;
  const serviceFee = serviceFeePerParticipant * participants;
  const basePayable = discountedSubtotal + serviceFee;
  let totalPayable = basePayable;
  const hasPassThroughEstimate = config.allocation === 'customer_pass_through' && Boolean(input.paymentMethod);
  if (hasPassThroughEstimate) {
    const method = input.paymentMethod!;
    const rate = config.methods[method];
    if (!config.customerPassThroughEnabled || !rate?.enabled || !rate.customerPassThroughPermitted) {
      throw new Error(`Customer processing-fee pass-through is not permitted for ${method}`);
    }
    totalPayable += BigInt(estimateProcessingFee(basePayable, rate, vatBps).totalProcessingFeeCents);
  }

  const processingFeeEstimates = (Object.entries(config.methods) as Array<[HostedPaymentMethod, PaymentMethodFeeRate]>)
    .filter(([, rate]) => rate.enabled)
    .map(([method, rate]) => {
      if (!Number.isSafeInteger(rate.percentagePpm) || rate.percentagePpm < 0) throw new Error(`Invalid percentage rate for ${method}`);
      requireSafeNonNegativeInteger(rate.fixedFeeCents, `${method} fixed fee`);
      const estimate = estimateProcessingFee(basePayable, rate, vatBps);
      return {
        method,
        ...estimate,
        includedInParticipantTotal: hasPassThroughEstimate && input.paymentMethod === method,
        isEstimate: true as const,
      };
    });

  return {
    currency: config.currency,
    feeConfigurationVersion: config.version,
    registrationSubtotalCents: asSafeNumber(subtotal, 'Registration subtotal'),
    discountCents: asSafeNumber(discount, 'Discount'),
    discountedSubtotalCents: asSafeNumber(discountedSubtotal, 'Discounted subtotal'),
    paidParticipantCount: asSafeNumber(participants, 'Participant count'),
    serviceFeeCents: asSafeNumber(serviceFee, 'RaceDeck service fee'),
    totalPayableCents: asSafeNumber(totalPayable, 'Total payable'),
    feeAllocation: config.allocation,
    processingFeeEstimates,
    totalPayableIncludesEstimatedProcessingFee: hasPassThroughEstimate,
  };
}
