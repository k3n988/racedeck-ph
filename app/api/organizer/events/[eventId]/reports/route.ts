import { NextResponse } from 'next/server';
import { hasPermission, loadAuthContext } from '@/lib/auth/permissions';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

const PAGE_SIZE = 1000;
const registrationStatuses = new Set(['pending_payment', 'confirmed', 'cancelled', 'transferred', 'refunded', 'expired']);
const paymentStatuses = new Set(['pending', 'processing', 'succeeded', 'failed', 'cancelled', 'partially_refunded', 'refunded', 'expired']);
const successfulPaymentStatuses = new Set(['succeeded', 'partially_refunded', 'refunded']);
const csvCell = (value: unknown) => {
  const text = String(value ?? '');
  const safe = /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
};

type JsonRecord = Record<string, unknown>;
type ReportRegistration = { id: string; category_id: string | null; status: string; created_at: string };
type ReportPayment = { id: string; registration_id: string; amount_paid: number | string; amount_refunded: number | string; status: string; metadata: unknown; created_at: string; registration_subtotal?: number | string | null; racedeck_service_fee?: number | string | null; fee_configuration_version?: number | null; actual_processing_fee?: number | string | null; actual_net_amount?: number | string | null; gross_amount_paid?: number | string | null; organizer_payable_amount?: number | string | null; racedeck_net_revenue?: number | string | null; fee_settlement_status?: string | null };
type ReportCategory = { id: string; name: string; max_slots: number | null; confirmed_count: number };
type RefundRow = { payment_id: string; amount: number | string; status: string; created_at: string; processed_at: string | null };
type FeeRow = { payment_id: string; fee_type: string; amount: number | string; status: string; created_at: string; collected_at: string | null };
type PromoRow = { payment_id: string | null; registration_id: string; discount_amount: number | string; status: string };

async function fetchAllPages<T>(fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await fetchPage(from, from + PAGE_SIZE - 1);
    if (error) return { data: null, error };
    const page = data ?? [];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return { data: rows, error: null };
  }
}

function parseBoundary(value: string | null) {
  if (value === null) return null;
  if (!value.trim() || value.length > 64) return undefined;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : undefined;
}

function manilaDateKey(value: string | Date) {
  const date = value instanceof Date ? value : new Date(value);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function addTrendPeriod(dateKey: string, unit: 'day' | 'week' | 'month') {
  const date = new Date(`${dateKey}T00:00:00Z`);
  if (unit === 'month') date.setUTCMonth(date.getUTCMonth() + 1);
  else date.setUTCDate(date.getUTCDate() + (unit === 'week' ? 7 : 1));
  return date.toISOString().slice(0, 10);
}

function trendPeriodStart(dateKey: string, unit: 'day' | 'week' | 'month') {
  const date = new Date(`${dateKey}T00:00:00Z`);
  if (unit === 'month') date.setUTCDate(1);
  if (unit === 'week') date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

function buildRegistrationTrend(rows: ReportRegistration[], from: Date | null, to: Date | null) {
  const rowDates = rows.map((row) => manilaDateKey(row.created_at)).sort();
  if (!rowDates.length) return { unit: 'day' as const, points: [] as Array<{ period_start: string; registrations: number }> };

  const start = from ? manilaDateKey(from) : rowDates[0];
  const end = to ? manilaDateKey(to) : rowDates[rowDates.length - 1];
  const daySpan = Math.max(0, Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000));
  const unit: 'day' | 'week' | 'month' = daySpan <= 31 ? 'day' : daySpan <= 180 ? 'week' : 'month';
  const counts = new Map<string, number>();
  for (const rowDate of rowDates) {
    const period = trendPeriodStart(rowDate, unit);
    counts.set(period, (counts.get(period) ?? 0) + 1);
  }

  const points: Array<{ period_start: string; registrations: number }> = [];
  const lastPeriod = trendPeriodStart(end, unit);
  for (let period = trendPeriodStart(start, unit); period <= lastPeriod; period = addTrendPeriod(period, unit)) {
    points.push({ period_start: period, registrations: counts.get(period) ?? 0 });
  }
  return { unit, points };
}

function dateFilter<T extends { gte: (column: string, value: string) => T; lte: (column: string, value: string) => T }>(query: T, from: Date | null, to: Date | null, column = 'created_at') {
  let filtered = query;
  if (from) filtered = filtered.gte(column, from.toISOString());
  if (to) filtered = filtered.lte(column, to.toISOString());
  return filtered;
}

function inDateRange(value: string | null, from: Date | null, to: Date | null) {
  if (!value) return false;
  const time = new Date(value).getTime();
  return Number.isFinite(time) && (!from || time >= from.getTime()) && (!to || time <= to.getTime());
}

function cents(value: unknown) {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? Math.round(amount * 100) : 0;
}

function metadataRecord(value: unknown): JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as JsonRecord : {};
}

async function authorize(eventId: string) {
  const context = await loadAuthContext();
  if (!context) return { response: NextResponse.json({ error: 'Authentication required' }, { status: 401 }) } as const;
  const supabase = await createClient();
  const { data: event, error } = await supabase.from('events').select('id,organization_id,name,overall_capacity').eq('id', eventId).maybeSingle();
  if (error) return { response: NextResponse.json({ error: 'Event could not be checked.' }, { status: 500 }) } as const;
  if (!event) return { response: NextResponse.json({ error: 'Event not found.' }, { status: 404 }) } as const;
  const internalAdmin = context.internalRoles.includes('admin') || context.internalRoles.includes('super_admin');
  const membership = context.memberships.find((item) => item.organization_id === event.organization_id);
  if (!internalAdmin && (!membership || !(await hasPermission(event.organization_id, 'view_reports', eventId)))) {
    return { response: NextResponse.json({ error: 'Report access requires view_reports permission.' }, { status: 403 }) } as const;
  }
  const financialAccess = internalAdmin || Boolean(membership && await hasPermission(event.organization_id, 'view_financials', eventId));
  return { context, event, admin: createAdminClient(), financialAccess } as const;
}

export async function GET(request: Request, { params }: { params: { eventId: string } }) {
  const auth = await authorize(params.eventId);
  if ('response' in auth) return auth.response;
  const url = new URL(request.url);
  const from = parseBoundary(url.searchParams.get('from'));
  const to = parseBoundary(url.searchParams.get('to'));
  const categoryId = url.searchParams.get('category_id')?.trim() || null;
  const registrationStatus = url.searchParams.get('registration_status')?.trim() || null;
  const paymentStatus = url.searchParams.get('payment_status')?.trim() || null;
  const exportCsv = url.searchParams.get('export') === 'csv';
  if (from === undefined || to === undefined || from && to && from > to) {
    return NextResponse.json({ error: 'Enter a valid date range. The start date must be before or equal to the end date.' }, { status: 400 });
  }
  if (registrationStatus && !registrationStatuses.has(registrationStatus)) return NextResponse.json({ error: 'Choose a valid registration status.' }, { status: 400 });
  if (paymentStatus && !paymentStatuses.has(paymentStatus)) return NextResponse.json({ error: 'Choose a valid payment status.' }, { status: 400 });

  const admin = auth.admin;
  if (categoryId) {
    const { data: category, error } = await admin.from('race_categories').select('id').eq('id', categoryId)
      .eq('event_id', params.eventId).maybeSingle();
    if (error) {
      console.error('Report category could not be validated', error);
      return NextResponse.json({ error: 'The selected category could not be checked.' }, { status: 500 });
    }
    if (!category) return NextResponse.json({ error: 'The selected category does not belong to this event.' }, { status: 400 });
  }

  let registrationsQuery = admin.from('registrations').select('id,category_id,status,created_at')
    .eq('event_id', params.eventId);
  if (categoryId) registrationsQuery = registrationsQuery.eq('category_id', categoryId);
  if (registrationStatus) registrationsQuery = registrationsQuery.eq('status', registrationStatus as never);
  registrationsQuery = dateFilter(registrationsQuery, from, to).order('created_at').order('id');

  let paymentsQuery = admin.from('payments').select('id,registration_id,amount_paid,amount_refunded,status,metadata,created_at,registration_subtotal,racedeck_service_fee,fee_configuration_version,actual_processing_fee,actual_net_amount,gross_amount_paid,organizer_payable_amount,racedeck_net_revenue,fee_settlement_status')
    .eq('event_id', params.eventId).eq('organization_id', auth.event.organization_id);
  if (paymentStatus) paymentsQuery = paymentsQuery.eq('status', paymentStatus as never);
  paymentsQuery = dateFilter(paymentsQuery, from, to).order('created_at').order('id');

  const results = await Promise.all([
    fetchAllPages<ReportRegistration>((start, end) => registrationsQuery.range(start, end)),
    fetchAllPages<ReportCategory>((start, end) => admin.from('race_categories')
      .select('id,name,max_slots,confirmed_count').eq('event_id', params.eventId)
      .order('name').order('id').range(start, end)),
    auth.financialAccess ? fetchAllPages<ReportPayment>((start, end) => paymentsQuery.range(start, end)) : Promise.resolve({ data: [] as ReportPayment[], error: null }),
    auth.financialAccess ? fetchAllPages<RefundRow>((start, end) => admin.from('refunds')
      .select('payment_id,amount,status,created_at,processed_at').eq('event_id', params.eventId).eq('organization_id', auth.event.organization_id)
      .order('created_at').order('id').range(start, end)) : Promise.resolve({ data: [], error: null }),
    auth.financialAccess ? fetchAllPages<FeeRow>((start, end) => admin.from('platform_fees')
      .select('payment_id,fee_type,amount,status,created_at,collected_at').eq('event_id', params.eventId).eq('organization_id', auth.event.organization_id)
      .order('created_at').order('id').range(start, end)) : Promise.resolve({ data: [], error: null }),
    auth.financialAccess ? fetchAllPages<PromoRow>((start, end) => dateFilter(admin.from('promo_code_redemptions')
      .select('payment_id,registration_id,discount_amount,status,created_at').eq('event_id', params.eventId).eq('organization_id', auth.event.organization_id), from, to)
      .order('created_at').order('id').range(start, end)) : Promise.resolve({ data: [], error: null }),
    fetchAllPages<{ registration_id: string; claimed_at: string | null; created_at: string }>((start, end) => admin.from('race_kit_claims')
      .select('registration_id,claimed_at,created_at').eq('event_id', params.eventId)
      .order('created_at').order('id').range(start, end)),
    fetchAllPages<{ result_status: string; validation_status: string; result_batch_id: string; created_at: string }>((start, end) => dateFilter(admin.from('results')
      .select('result_status,validation_status,result_batch_id,created_at').eq('event_id', params.eventId).eq('organization_id', auth.event.organization_id), from, to)
      .order('created_at').order('id').range(start, end)),
    fetchAllPages<{ status: string; created_at: string }>((start, end) => dateFilter(admin.from('certificates')
      .select('status,created_at').eq('event_id', params.eventId).eq('organization_id', auth.event.organization_id), from, to)
      .order('created_at').order('id').range(start, end)),
    fetchAllPages<{ status: string; created_at: string }>((start, end) => dateFilter(admin.from('email_messages')
      .select('status,created_at').eq('event_id', params.eventId).eq('organization_id', auth.event.organization_id), from, to)
      .order('created_at').order('id').range(start, end)),
    fetchAllPages<{ id: string }>((start, end) => admin.from('result_batches')
      .select('id').eq('event_id', params.eventId).eq('organization_id', auth.event.organization_id)
      .eq('publication_status', 'published').order('published_at').order('id').range(start, end)),
  ]);
  const queryNames = ['registrations', 'categories', 'payments', 'refunds', 'fees', 'discounts', 'race kit claims', 'results', 'certificates', 'email delivery', 'published result groups'];
  const failedIndex = results.findIndex((result) => result.error);
  if (failedIndex >= 0) {
    const failure = results[failedIndex].error;
    console.error(`Report ${queryNames[failedIndex]} query failed`, failure);
    return NextResponse.json({ error: 'Report data could not be loaded. Refresh and try again.' }, { status: 500 });
  }

  const registrationRows = (results[0].data ?? []) as ReportRegistration[];
  const allCategories = (results[1].data ?? []) as ReportCategory[];
  const categoryRows = categoryId ? allCategories.filter((category) => category.id === categoryId) : allCategories;
  const paymentRows = (results[2].data ?? []) as ReportPayment[];
  const refunds = (results[3].data ?? []) as RefundRow[];
  const fees = (results[4].data ?? []) as FeeRow[];
  const promos = (results[5].data ?? []) as PromoRow[];
  const claims = (results[6].data ?? []) as Array<{ registration_id: string; claimed_at: string | null; created_at: string }>;
  const resultRows = (results[7].data ?? []) as Array<{ result_status: string; validation_status: string; result_batch_id: string }>;
  const certificates = (results[8].data ?? []) as Array<{ status: string; created_at: string }>;
  const emails = (results[9].data ?? []) as Array<{ status: string; created_at: string }>;

  const registrationById = new Map(registrationRows.map((row) => [row.id, row]));
  const reportRegistrationIds = new Set(registrationRows.map((row) => row.id));
  const reportPaymentRows = paymentRows.filter((payment) => {
    if (reportRegistrationIds.has(payment.registration_id)) return true;
    const groupedIds = metadataRecord(payment.metadata).registration_ids;
    return Array.isArray(groupedIds) && groupedIds.some((id) => typeof id === 'string' && reportRegistrationIds.has(id));
  });
  const confirmed = registrationRows.reduce((count, row) => count + Number(row.status === 'confirmed'), 0);
  const currentConfirmed = allCategories.reduce((sum, category) => sum + Number(category.confirmed_count ?? 0), 0);
  const categoryReport = categoryRows.map((category) => {
    const rows = registrationRows.filter((row) => row.category_id === category.id);
    const categoryPaymentRows = reportPaymentRows.filter((payment) => successfulPaymentStatuses.has(payment.status) && registrationById.get(payment.registration_id)?.category_id === category.id);
    return {
      id: category.id,
      name: category.name,
      registrations: rows.length,
      confirmed: rows.reduce((count, row) => count + Number(row.status === 'confirmed'), 0),
      capacity: category.max_slots,
      available: category.max_slots === null ? null : Math.max(category.max_slots - Number(category.confirmed_count ?? 0), 0),
      gross_sales: categoryPaymentRows.reduce((sum, payment) => {
        const metadata = metadataRecord(payment.metadata);
        const participants = Array.isArray(metadata.participants) ? metadata.participants.filter((item): item is JsonRecord => typeof item === 'object' && item !== null && !Array.isArray(item)) : [];
        const groupedSales = participants.reduce((total, participant) => {
          const participantId = typeof participant.registration_id === 'string' ? participant.registration_id : '';
          const participantRegistration = registrationById.get(participantId);
          return total + (participantRegistration?.category_id === category.id ? cents(participant.category_amount) : 0);
        }, 0);
        if (participants.length) return sum + groupedSales;
        return sum + (registrationById.get(payment.registration_id)?.category_id === category.id
          ? cents(metadata.category_amount ?? payment.registration_subtotal ?? payment.amount_paid)
          : 0);
      }, 0) / 100,
    };
  });

  const successfulPayments = reportPaymentRows.filter((payment) => successfulPaymentStatuses.has(payment.status));
  const grossSalesCents = successfulPayments.reduce((sum, payment) => {
    const metadata = metadataRecord(payment.metadata);
    const registrationSubtotal = payment.fee_configuration_version == null
      ? metadata.registration_amount ?? payment.registration_subtotal ?? payment.amount_paid
      : payment.registration_subtotal ?? payment.amount_paid;
    return sum + cents(registrationSubtotal);
  }, 0);
  const paidTotalCents = successfulPayments.reduce((sum, payment) => sum + cents(payment.gross_amount_paid ?? payment.amount_paid), 0);
  const successfulPaymentIds = new Set(successfulPayments.map((payment) => payment.id));
  const successfulRegistrationIds = new Set(successfulPayments.map((payment) => payment.registration_id));
  const refundRows = refunds.filter((refund) => successfulPaymentIds.has(refund.payment_id) && refund.status === 'succeeded' && inDateRange(refund.processed_at ?? refund.created_at, from, to));
  const refundTotalCents = refundRows.reduce((sum, refund) => sum + cents(refund.amount), 0);
  const feeRows = fees.filter((fee) => ['accrued', 'collected'].includes(fee.status) && inDateRange(fee.collected_at ?? fee.created_at, from, to));
  const feeByPaymentAndType = new Map<string, number>();
  for (const fee of feeRows) {
    const key = `${fee.payment_id}:${fee.fee_type}`;
    feeByPaymentAndType.set(key, (feeByPaymentAndType.get(key) ?? 0) + cents(fee.amount));
  }
  const platformFeeCents = successfulPayments.reduce((sum, payment) => {
    const metadata = metadataRecord(payment.metadata);
    const recordedFee = feeByPaymentAndType.get(`${payment.id}:platform`);
    const platformFee = payment.fee_configuration_version == null
      ? metadata.platform_fee ?? recordedFee ?? payment.racedeck_service_fee
      : payment.racedeck_service_fee ?? recordedFee;
    return sum + cents(platformFee);
  }, 0);
  const processingFeeCents = successfulPayments.reduce((sum, payment) => {
    const recordedFee = feeByPaymentAndType.get(`${payment.id}:processing`);
    return sum + (payment.actual_processing_fee !== null && payment.actual_processing_fee !== undefined
      ? cents(payment.actual_processing_fee)
      : recordedFee ?? cents(metadataRecord(payment.metadata).processing_fee));
  }, 0);
  const discountCents = promos.filter((promo) => promo.status === 'applied' && (promo.payment_id ? successfulPaymentIds.has(promo.payment_id) : successfulRegistrationIds.has(promo.registration_id)))
    .reduce((sum, promo) => sum + cents(promo.discount_amount), 0);
  const netRevenueCents = successfulPayments.reduce((sum, payment) => {
    if (payment.organizer_payable_amount !== null && payment.organizer_payable_amount !== undefined) {
      return sum + Math.max(0, cents(payment.organizer_payable_amount) - cents(payment.amount_refunded));
    }
    const metadata = metadataRecord(payment.metadata);
    const serviceFee = payment.fee_configuration_version == null
      ? cents(metadata.platform_fee ?? payment.racedeck_service_fee)
      : cents(payment.racedeck_service_fee);
    const processing = metadata.fee_allocation === 'organizer_absorbs'
      ? payment.actual_processing_fee !== null && payment.actual_processing_fee !== undefined ? cents(payment.actual_processing_fee) : cents(metadata.processing_fee)
      : 0;
    return sum + Math.max(0, cents(payment.amount_paid) - cents(payment.amount_refunded) - serviceFee - processing);
  }, 0);
  const racedeckNetRevenueCents = successfulPayments.reduce((sum, payment) => {
    if (payment.racedeck_net_revenue !== null && payment.racedeck_net_revenue !== undefined) return sum + cents(payment.racedeck_net_revenue);
    const metadata = metadataRecord(payment.metadata);
    const serviceFee = payment.fee_configuration_version == null
      ? cents(metadata.platform_fee ?? payment.racedeck_service_fee)
      : cents(payment.racedeck_service_fee);
    return sum + serviceFee - (metadata.fee_allocation === 'merchant_absorbs' ? cents(payment.actual_processing_fee) : 0);
  }, 0);

  const publishedBatchIds = new Set(((results[10].data ?? []) as Array<{ id: string }>).map((batch) => batch.id));
  const resultCounts = { finished: 0, dnf: 0, dns: 0, dq: 0 };
  for (const row of resultRows) {
    if (!publishedBatchIds.has(row.result_batch_id)) continue;
    if (row.validation_status !== 'valid') continue;
    if (row.result_status in resultCounts) resultCounts[row.result_status as keyof typeof resultCounts] += 1;
  }
  const emailCounts: Record<string, number> = { queued: 0, sending: 0, delivered: 0, failed: 0, bounced: 0, suppressed: 0 };
  for (const email of emails) if (email.status in emailCounts) emailCounts[email.status] += 1;
  const report = {
    event: auth.event,
    filters: { from: from?.toISOString() ?? null, to: to?.toISOString() ?? null, category_id: categoryId, registration_status: registrationStatus, payment_status: paymentStatus },
    categories: allCategories.map(({ id, name }) => ({ id, name })),
    summary: {
      total_registrations: registrationRows.length,
      confirmed_registrations: confirmed,
      pending_payment_registrations: registrationRows.filter((row) => row.status === 'pending_payment').length,
      capacity: auth.event.overall_capacity,
      available_slots: auth.event.overall_capacity === null ? null : Math.max(auth.event.overall_capacity - currentConfirmed, 0),
    },
    registration_trend: buildRegistrationTrend(registrationRows, from, to),
    category_performance: categoryReport,
    operational: {
      race_kits_claimed: new Set(claims.filter((claim) => registrationById.get(claim.registration_id)?.status === 'confirmed').map((claim) => claim.registration_id)).size,
      race_kits_unclaimed: Math.max(confirmed - new Set(claims.filter((claim) => registrationById.get(claim.registration_id)?.status === 'confirmed').map((claim) => claim.registration_id)).size, 0),
      results: resultCounts,
      published_result_batches: publishedBatchIds.size,
      certificates_issued: certificates.filter((row) => row.status === 'issued').length,
    },
    financial: auth.financialAccess ? {
      gross_registration_sales: grossSalesCents / 100,
      gross_payments_received: paidTotalCents / 100,
      discounts: discountCents / 100,
      refunds: refundTotalCents / 100,
      racedeck_fees: (platformFeeCents + processingFeeCents) / 100,
      racedeck_service_fees: platformFeeCents / 100,
      actual_processing_fees: processingFeeCents / 100,
      racedeck_net_revenue: racedeckNetRevenueCents / 100,
      fee_reconciliation: {
        reconciled: successfulPayments.filter((payment) => payment.fee_settlement_status === 'reconciled' || payment.fee_settlement_status === 'settled').length,
        pending: successfulPayments.filter((payment) => !payment.fee_settlement_status || !['reconciled', 'settled'].includes(payment.fee_settlement_status)).length,
      },
      paid_total: paidTotalCents / 100,
      net_organizer_revenue: netRevenueCents / 100,
      payments: {
        total: reportPaymentRows.length,
        successful: successfulPayments.length,
        by_status: reportPaymentRows.reduce<Record<string, number>>((map, row) => ({ ...map, [row.status]: (map[row.status] ?? 0) + 1 }), {}),
      },
    } : null,
    email_delivery: emailCounts,
    access: { financial: auth.financialAccess },
  };

  if (exportCsv) {
    const csvRows: unknown[][] = [
      ['Event', auth.event.name],
      ['From', report.filters.from ?? 'All time'],
      ['To', report.filters.to ?? 'All time'],
      ['Category', categoryRows.find((category) => category.id === categoryId)?.name ?? 'All categories'],
      ['Registration status', registrationStatus ?? 'All statuses'],
      ['Payment status', paymentStatus ?? 'All statuses'],
      [],
      ['Summary', 'Value'],
      ['Total registrations', report.summary.total_registrations],
      ['Confirmed registrations', report.summary.confirmed_registrations],
      ['Pending payment registrations', report.summary.pending_payment_registrations],
      ['Capacity', report.summary.capacity ?? 'Unlimited'],
      ['Available slots', report.summary.available_slots ?? 'Unlimited'],
      ['Race kits claimed', report.operational.race_kits_claimed],
      ['Race kits unclaimed', report.operational.race_kits_unclaimed],
      ['Finished results', resultCounts.finished],
      ['DNF results', resultCounts.dnf],
      ['DNS results', resultCounts.dns],
      ['DQ results', resultCounts.dq],
      ['Published result groups', report.operational.published_result_batches],
      ['Certificates issued', report.operational.certificates_issued],
      ...report.financial ? [
        ['Gross registration sales', report.financial.gross_registration_sales],
        ['Gross payments received', report.financial.gross_payments_received],
        ['Discounts', report.financial.discounts],
        ['Refunds', report.financial.refunds],
        ['RaceDeck and processing fees', report.financial.racedeck_fees],
        ['RaceDeck service fees', report.financial.racedeck_service_fees],
        ['Actual processing fees', report.financial.actual_processing_fees],
        ['RaceDeck net revenue', report.financial.racedeck_net_revenue],
        ['Net organizer revenue', report.financial.net_organizer_revenue],
        ['Successful payments', report.financial.payments.successful],
      ] : [],
      [],
      ['Category', 'Registrations', 'Confirmed', 'Capacity', 'Available', ...(report.financial ? ['Gross sales'] : [])],
      ...categoryReport.map((category) => [category.name, category.registrations, category.confirmed, category.capacity ?? 'Unlimited', category.available ?? 'Unlimited', ...(report.financial ? [category.gross_sales] : [])]),
    ];
    const body = csvRows.map((row) => row.map(csvCell).join(',')).join('\r\n');
    return new NextResponse(body, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${params.eventId}-report.csv"`, 'Cache-Control': 'no-store' } });
  }
  return NextResponse.json(report, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
}
