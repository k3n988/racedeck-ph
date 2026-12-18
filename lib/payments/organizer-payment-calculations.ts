type PaymentRow = {
  status: string;
  amount_paid: number | string | null;
  amount_refunded?: number | string | null;
  organizer_payable_amount?: number | string | null;
  fee_configuration_version?: number | null;
  actual_processing_fee?: number | string | null;
  racedeck_service_fee?: number | string | null;
  fee_allocation?: string | null;
  metadata?: unknown;
};

export type OrganizerPaymentSummary = {
  total_collected: number;
  organizer_revenue: number;
  successful_payments: number;
  pending_payments: number;
  refunded_amount: number;
};

const successfulStatuses = new Set(['succeeded', 'partially_refunded', 'refunded']);
const toCents = (value: unknown) => {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? Math.round(amount * 100) : 0;
};

function organizerAllocationCents(payment: PaymentRow) {
  const metadata = payment.metadata && typeof payment.metadata === 'object' && !Array.isArray(payment.metadata)
    ? payment.metadata as Record<string, unknown>
    : {};
  const refundedCents = toCents(payment.amount_refunded);
  if (payment.organizer_payable_amount !== null && payment.organizer_payable_amount !== undefined) {
    return Math.max(0, toCents(payment.organizer_payable_amount) - refundedCents);
  }
  // The reconciliation migration adds a NOT NULL zero default to old rows.
  // For legacy rows (no fee configuration version), that zero is not a real
  // snapshot and must not hide the fee retained in the original metadata.
  const platformFee = payment.fee_configuration_version == null
    ? metadata.platform_fee ?? payment.racedeck_service_fee
    : payment.racedeck_service_fee;
  const allocation = payment.fee_allocation ?? metadata.fee_allocation;
  const organizerProcessing = allocation === 'organizer_absorbs'
    ? payment.actual_processing_fee ?? metadata.processing_fee
    : 0;
  return Math.max(0, toCents(payment.amount_paid) - refundedCents - toCents(platformFee) - toCents(organizerProcessing));
}

export function organizerAllocation(payment: PaymentRow) {
  return organizerAllocationCents(payment) / 100;
}

export function summarizeOrganizerPayments(payments: PaymentRow[]): OrganizerPaymentSummary {
  const successful = payments.filter((payment) => successfulStatuses.has(payment.status));
  return {
    total_collected: successful.reduce((sum, payment) => sum + toCents(payment.amount_paid), 0) / 100,
    organizer_revenue: successful.reduce((sum, payment) => sum + organizerAllocationCents(payment), 0) / 100,
    successful_payments: successful.length,
    pending_payments: payments.filter((payment) => payment.status === 'pending' || payment.status === 'processing').length,
    refunded_amount: payments.reduce((sum, payment) => sum + toCents(payment.amount_refunded), 0) / 100,
  };
}
