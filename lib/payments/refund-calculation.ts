type RefundablePaymentSnapshot = {
  amount_paid: number | string | null;
  racedeck_service_fee?: number | string | null;
  estimated_processing_fee?: number | string | null;
  actual_processing_fee?: number | string | null;
  fee_configuration_version?: number | null;
  metadata?: unknown;
};

export type RefundableRegistrationAmount = {
  amountPaidCents: number;
  administrationFeeCents: number;
  processingFeeCents: number;
  nonRefundableFeesCents: number;
  refundableRegistrationCents: number;
};

function cents(value: unknown): number {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) : 0;
}

function metadataRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

/** Refund only the paid registration/order portion; recorded platform and customer-paid PayMongo fees stay excluded. */
export function calculateRefundableRegistrationAmount(payment: RefundablePaymentSnapshot): RefundableRegistrationAmount {
  const metadata = metadataRecord(payment.metadata);
  const administrationFee = payment.fee_configuration_version == null && metadata.platform_fee !== undefined
    ? metadata.platform_fee
    : payment.racedeck_service_fee;
  const administrationFeeCents = cents(administrationFee);
  const processingFeeWasPaidByCustomer = metadata.processing_fee_included_in_total === true || metadata.pass_on_fees_requested === true;
  const processingFeeCents = processingFeeWasPaidByCustomer
    ? cents(metadata.pass_on_fees_requested === true
      ? payment.actual_processing_fee ?? metadata.processing_fee
      : payment.estimated_processing_fee ?? metadata.processing_fee)
    : 0;
  const amountPaidCents = cents(payment.amount_paid);
  const nonRefundableFeesCents = Math.min(amountPaidCents, administrationFeeCents + processingFeeCents);

  return {
    amountPaidCents,
    administrationFeeCents,
    processingFeeCents,
    nonRefundableFeesCents,
    refundableRegistrationCents: Math.max(0, amountPaidCents - nonRefundableFeesCents),
  };
}
