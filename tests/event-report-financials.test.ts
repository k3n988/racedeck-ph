import { describe, expect, it } from 'vitest';
import { calculateEventReportFinancials, type EventReportPayment } from '@/lib/reports/event-report-financials';

const paidPayment = (overrides: Partial<EventReportPayment> = {}): EventReportPayment => ({
  id: 'payment-1',
  registration_id: 'registration-1',
  status: 'succeeded',
  amount_paid: 930,
  amount_refunded: 0,
  registration_subtotal: 1000,
  discount_amount: 100,
  racedeck_service_fee: 30,
  fee_configuration_version: 1,
  organizer_payable_amount: 900,
  metadata: { fee_allocation: 'participant_absorbs' },
  ...overrides,
});

describe('event report financial KPI calculations', () => {
  it('excludes the RaceDeck fee and applies a successful discount once', () => {
    const result = calculateEventReportFinancials(
      [paidPayment()],
      [{ payment_id: 'payment-1', registration_id: 'registration-1', discount_amount: 100, status: 'applied' }],
      [],
    );

    expect(result).toEqual({
      gross_registration_sales: 900,
      discounts: 100,
      refunds: 0,
      net_organizer_revenue: 900,
    });
  });

  it('caps a completed full refund at the organizer-attributable amount', () => {
    const result = calculateEventReportFinancials(
      [paidPayment({ status: 'refunded', amount_refunded: 930, organizer_payable_amount: 0 })],
      [{ payment_id: 'payment-1', registration_id: 'registration-1', discount_amount: 100, status: 'applied' }],
      [{ payment_id: 'payment-1', amount: 930, status: 'succeeded' }],
    );

    expect(result).toEqual({
      gross_registration_sales: 900,
      discounts: 100,
      refunds: 900,
      net_organizer_revenue: 0,
    });
  });

  it('deducts only an organizer-borne processing fee from net revenue', () => {
    const result = calculateEventReportFinancials(
      [paidPayment({ organizer_payable_amount: 880, actual_processing_fee: 20, metadata: { fee_allocation: 'organizer_absorbs' } })],
      [],
      [],
    );

    expect(result.net_organizer_revenue).toBe(880);
    expect(result.gross_registration_sales).toBe(900);
  });

  it('excludes pending, failed, cancelled, and expired payments from financial totals', () => {
    const unpaidStatuses = ['pending', 'processing', 'failed', 'cancelled', 'expired'];
    const result = calculateEventReportFinancials(
      unpaidStatuses.map((status, index) => paidPayment({ id: `payment-${index}`, status })),
      [],
      [{ payment_id: 'payment-0', amount: 100, status: 'succeeded' }],
    );

    expect(result).toEqual({
      gross_registration_sales: 0,
      discounts: 0,
      refunds: 0,
      net_organizer_revenue: 0,
    });
  });

  it('removes admin and processing fees from legacy amounts without stored subtotals', () => {
    const result = calculateEventReportFinancials([
      paidPayment({
        registration_subtotal: null,
        discount_amount: 0,
        amount_paid: 1030,
        organizer_payable_amount: null,
        fee_configuration_version: null,
        racedeck_service_fee: 30,
        actual_processing_fee: 20,
        metadata: { platform_fee: 30, processing_fee: 20, fee_allocation: 'organizer_absorbs' },
      }),
    ], [], []);

    expect(result.gross_registration_sales).toBe(1000);
    expect(result.net_organizer_revenue).toBe(980);
  });

  it('excludes pass-through processing fees from gross sales without deducting them from organizer revenue', () => {
    const result = calculateEventReportFinancials([
      paidPayment({
        registration_subtotal: null,
        discount_amount: 0,
        amount_paid: 1050,
        organizer_payable_amount: 1000,
        fee_configuration_version: null,
        racedeck_service_fee: 30,
        actual_processing_fee: 20,
        metadata: { platform_fee: 30, processing_fee: 20, processing_fee_included_in_total: true, fee_allocation: 'customer_pass_through' },
      }),
    ], [], []);

    expect(result.gross_registration_sales).toBe(1000);
    expect(result.net_organizer_revenue).toBe(1000);
  });

  it('does not subtract a discount twice when only the actual paid amount is available', () => {
    const result = calculateEventReportFinancials([
      paidPayment({
        registration_subtotal: null,
        amount_paid: 930,
        discount_amount: 100,
        fee_configuration_version: null,
        racedeck_service_fee: 30,
        metadata: { platform_fee: 30, discount_amount: 100 },
      }),
    ], [], []);

    expect(result.gross_registration_sales).toBe(900);
    expect(result.discounts).toBe(100);
  });
});
