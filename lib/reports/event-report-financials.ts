type JsonRecord = Record<string, unknown>;

export type EventReportPayment = {
  id: string;
  registration_id: string;
  status: string;
  amount_paid: number | string;
  amount_refunded: number | string;
  metadata: unknown;
  registration_subtotal?: number | string | null;
  discount_amount?: number | string | null;
  racedeck_service_fee?: number | string | null;
  fee_configuration_version?: number | null;
  actual_processing_fee?: number | string | null;
  organizer_payable_amount?: number | string | null;
};

type EventReportDiscount = {
  payment_id: string | null;
  registration_id: string;
  discount_amount: number | string;
  status: string;
};

type EventReportRefund = {
  payment_id: string;
  amount: number | string;
  status: string;
};

export const SUCCESSFUL_EVENT_REPORT_PAYMENT_STATUSES = new Set(['succeeded', 'partially_refunded', 'refunded']);
const cents = (value: unknown) => {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? Math.round(amount * 100) : 0;
};

function metadataRecord(value: unknown): JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as JsonRecord : {};
}

function paymentRegistrationSalesBasis(payment: EventReportPayment) {
  const metadata = metadataRecord(payment.metadata);
  const storedSubtotal = payment.fee_configuration_version == null
    ? metadata.registration_amount ?? payment.registration_subtotal
    : payment.registration_subtotal;
  if (storedSubtotal !== null && storedSubtotal !== undefined) {
    return { cents: Math.max(0, cents(storedSubtotal)), discountAlreadyApplied: false };
  }

  const platformFee = payment.fee_configuration_version == null
    ? metadata.platform_fee ?? payment.racedeck_service_fee
    : payment.racedeck_service_fee;
  const processingFeeIncludedInPaidAmount = metadata.processing_fee_included_in_total === true || metadata.pass_on_fees_requested === true;
  const processingFee = processingFeeIncludedInPaidAmount
    ? payment.actual_processing_fee ?? metadata.processing_fee ?? metadata.estimated_processing_fee
    : 0;
  return {
    cents: Math.max(0, cents(payment.amount_paid) - cents(platformFee) - cents(processingFee)),
    discountAlreadyApplied: true,
  };
}

function getOrganizerRevenueBeforeRefundCents(payment: EventReportPayment, grossRegistrationSalesCents: number) {
  const storedPayable = payment.organizer_payable_amount;
  const isFullyRefunded = payment.status === 'refunded'
    || (cents(payment.amount_paid) > 0 && cents(payment.amount_refunded) >= cents(payment.amount_paid));

  // A fully refunded payment's reconciliation sets organizer_payable_amount to 0.
  // Recover its pre-refund basis from sales and organizer-borne processing fees.
  if (storedPayable !== null && storedPayable !== undefined && (!isFullyRefunded || cents(storedPayable) > 0)) {
    return Math.max(0, cents(storedPayable));
  }

  const metadata = metadataRecord(payment.metadata);
  const organizerProcessingFee = metadata.fee_allocation === 'organizer_absorbs'
    ? payment.actual_processing_fee ?? metadata.processing_fee ?? metadata.estimated_processing_fee
    : 0;
  return Math.max(0, grossRegistrationSalesCents - cents(organizerProcessingFee));
}

export function calculateEventReportFinancials(
  paymentRows: EventReportPayment[],
  discountRows: EventReportDiscount[],
  refundRows: EventReportRefund[],
) {
  const successfulPayments = paymentRows.filter((payment) => SUCCESSFUL_EVENT_REPORT_PAYMENT_STATUSES.has(payment.status));
  const successfulPaymentById = new Map(successfulPayments.map((payment) => [payment.id, payment]));
  const successfulPaymentByRegistration = new Map(successfulPayments.map((payment) => [payment.registration_id, payment]));
  const discountByPayment = new Map<string, number>();

  for (const discount of discountRows) {
    if (discount.status !== 'applied') continue;
    const payment = discount.payment_id
      ? successfulPaymentById.get(discount.payment_id)
      : successfulPaymentByRegistration.get(discount.registration_id);
    if (!payment) continue;
    discountByPayment.set(payment.id, (discountByPayment.get(payment.id) ?? 0) + cents(discount.discount_amount));
  }

  const refundsByPayment = new Map<string, number>();
  for (const refund of refundRows) {
    if (refund.status !== 'succeeded' || !successfulPaymentById.has(refund.payment_id)) continue;
    refundsByPayment.set(refund.payment_id, (refundsByPayment.get(refund.payment_id) ?? 0) + cents(refund.amount));
  }

  let grossRegistrationSalesCents = 0;
  let discountTotalCents = 0;
  let refundTotalCents = 0;
  let netRevenueCents = 0;

  for (const payment of successfulPayments) {
    const paymentDiscountCents = Math.max(cents(payment.discount_amount), discountByPayment.get(payment.id) ?? 0);
    const salesBasis = paymentRegistrationSalesBasis(payment);
    const paymentGrossCents = salesBasis.discountAlreadyApplied
      ? salesBasis.cents
      : Math.max(0, salesBasis.cents - paymentDiscountCents);
    const paymentOrganizerRevenueCents = getOrganizerRevenueBeforeRefundCents(payment, paymentGrossCents);
    const organizerRefundCents = Math.min(refundsByPayment.get(payment.id) ?? 0, paymentOrganizerRevenueCents);

    grossRegistrationSalesCents += paymentGrossCents;
    discountTotalCents += paymentDiscountCents;
    refundTotalCents += organizerRefundCents;
    netRevenueCents += Math.max(0, paymentOrganizerRevenueCents - organizerRefundCents);
  }

  return {
    gross_registration_sales: grossRegistrationSalesCents / 100,
    discounts: discountTotalCents / 100,
    refunds: refundTotalCents / 100,
    net_organizer_revenue: netRevenueCents / 100,
  };
}
