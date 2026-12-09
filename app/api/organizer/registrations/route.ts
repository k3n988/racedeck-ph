import { NextResponse } from 'next/server';
import { requireOrganizerPermission } from '@/lib/auth/organizer-access';
import { membershipHasPermission } from '@/lib/auth/permissions';
import { tryWriteOrganizationAudit } from '@/lib/audit/organization-audit';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database.types';

const PAGE_SIZES = [10, 20, 50] as const;
const REGISTRATION_STATUSES = ['pending_payment', 'confirmed', 'cancelled', 'transferred', 'expired', 'refunded'] as const;
const PAYMENT_STATUSES = ['succeeded', 'pending', 'processing', 'failed', 'cancelled', 'expired', 'partially_refunded', 'refunded', 'unpaid', 'free'] as const;
const DATABASE_PAGE_SIZE = 1000;
type RegistrationRow = { id: string; event_id: string; registration_number: string; category_id: string; status: string; first_name?: string; last_name?: string; email?: string; created_at: string; events: { name: string } | null; race_categories: { name: string } | null; [key: string]: unknown };
type PaymentRow = { registration_id: string; status: string; amount_due: number | null; created_at: string };
type AdminClient = SupabaseClient<Database>;

async function paymentStatusesForRows(admin: AdminClient, rows: RegistrationRow[], eventIds: string[]) {
  const statusesByRegistration = new Map<string, { status: string; amount_due: number | null }>();
  if (!rows.length) return statusesByRegistration;
  const rowIds = rows.map((row) => row.id);
  const groupsByRegistration = new Map<string, string>();
  const groupIdChunks = Array.from({ length: Math.ceil(rowIds.length / 200) }, (_, index) => rowIds.slice(index * 200, (index + 1) * 200));
  for (const ids of groupIdChunks) {
    const groupResult = await admin.from('registrations').select('id,checkout_group_id').in('id', ids).in('event_id', eventIds);
    if (!groupResult.error) for (const row of groupResult.data ?? []) if (row.checkout_group_id) groupsByRegistration.set(row.id, row.checkout_group_id);
  }
  const groupIds = Array.from(new Set(groupsByRegistration.values()));
  const siblingRows: Array<{ id: string; checkout_group_id: string | null }> = [];
  for (let start = 0; start < groupIds.length; start += 200) {
    const siblingResult = await fetchAllPages<{ id: string; checkout_group_id: string | null }>((from, to) => admin.from('registrations').select('id,checkout_group_id').in('checkout_group_id', groupIds.slice(start, start + 200)).in('event_id', eventIds).order('id').range(from, to));
    if (!siblingResult.error) siblingRows.push(...(siblingResult.data ?? []));
  }
  const groupByRegistration = new Map<string, string>(siblingRows.filter((row): row is { id: string; checkout_group_id: string } => Boolean(row.checkout_group_id)).map((row) => [row.id, row.checkout_group_id]));
  const registrationIds = Array.from(new Set([...rowIds, ...siblingRows.map((row: { id: string }) => row.id)]));
  const payments: PaymentRow[] = [];
  for (let start = 0; start < registrationIds.length; start += 200) {
    const { data, error } = await fetchAllPages<PaymentRow>((from, to) => admin.from('payments').select('registration_id,status,amount_due,created_at').in('registration_id', registrationIds.slice(start, start + 200)).order('created_at', { ascending: false }).order('id').range(from, to));
    if (error) throw error;
    payments.push(...(data ?? []));
  }
  const byRegistration = new Map<string, PaymentRow>();
  const byGroup = new Map<string, PaymentRow>();
  for (const payment of payments ?? []) {
    if (!byRegistration.has(payment.registration_id)) byRegistration.set(payment.registration_id, payment);
    const groupId = groupByRegistration.get(payment.registration_id);
    if (groupId && !byGroup.has(groupId)) byGroup.set(groupId, payment);
  }
  for (const row of rows) {
    const groupId = groupsByRegistration.get(row.id);
    const payment = byRegistration.get(row.id) ?? (groupId ? byGroup.get(groupId) : undefined);
    statusesByRegistration.set(row.id, payment ? { status: Number(payment.amount_due) === 0 ? 'free' : payment.status, amount_due: payment.amount_due } : { status: 'unpaid', amount_due: null });
  }
  return statusesByRegistration;
}

async function fetchAllPages<T>(fetchPage: (from: number, to: number) => PromiseLike<unknown>) {
  const rows: T[] = [];
  for (let from = 0; ; from += DATABASE_PAGE_SIZE) {
    const { data, error } = await fetchPage(from, from + DATABASE_PAGE_SIZE - 1) as { data: T[] | null; error: unknown };
    if (error) return { data: null, error };
    const page = data ?? [];
    rows.push(...page);
    if (page.length < DATABASE_PAGE_SIZE) return { data: rows, error: null };
  }
}

function dateBoundary(value: string, end = false) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const calendarDate = new Date(Date.UTC(year, month - 1, day));
  if (calendarDate.getUTCFullYear() !== year || calendarDate.getUTCMonth() + 1 !== month || calendarDate.getUTCDate() !== day) return null;
  const timestamp = Date.parse(`${value}T00:00:00+08:00`) + (end ? 24 * 60 * 60 * 1000 : 0);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
}

function applySearch<T extends { or: (filters: string) => T }>(query: T, rawSearch: string, canViewPii: boolean) {
  const terms = rawSearch.trim().slice(0, 120).split(/\s+/).filter(Boolean).slice(0, 5);
  for (let index = 0; index < terms.length; index += 1) {
    const term = terms[index];
    const escaped = term.replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('%', '\\%').replaceAll('_', '\\_');
    const pattern = `"%${escaped}%"`;
    const fields = index === 0
      ? [`registration_number.ilike.${pattern}`, `first_name.ilike.${pattern}`, `last_name.ilike.${pattern}`, ...(canViewPii ? [`email.ilike.${pattern}`] : [])]
      : [`first_name.ilike.${pattern}`, `last_name.ilike.${pattern}`];
    query = query.or(fields.join(','));
  }
  return query;
}

export async function GET(request: Request) {
  const auth = await requireOrganizerPermission('view_participants');
  if ('response' in auth) return auth.response;

  try {
    const params = new URL(request.url).searchParams;
    const requestedEventId = params.get('eventId')?.trim() ?? '';
    const requestedCategoryId = params.get('categoryId')?.trim() ?? '';
    const requestedRegistrationStatus = params.get('registrationStatus')?.trim() ?? '';
    const requestedPaymentStatus = params.get('paymentStatus')?.trim() ?? '';
    const search = params.get('search')?.trim() ?? '';
    const from = params.get('from')?.trim() ?? '';
    const to = params.get('to')?.trim() ?? '';
    const fromBoundary = from ? dateBoundary(from) : null;
    const toBoundary = to ? dateBoundary(to, true) : null;
    if ((from && !fromBoundary) || (to && !toBoundary) || (fromBoundary && toBoundary && fromBoundary >= toBoundary)) {
      return NextResponse.json({ error: 'Choose a valid registration date range.' }, { status: 400 });
    }

    const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1);
    const requestedPageSize = Number.parseInt(params.get('pageSize') ?? '20', 10);
    const pageSize = PAGE_SIZES.includes(requestedPageSize as typeof PAGE_SIZES[number]) ? requestedPageSize : 20;
    const exportCsv = params.get('export') === 'csv';
    if (requestedRegistrationStatus && !REGISTRATION_STATUSES.includes(requestedRegistrationStatus as typeof REGISTRATION_STATUSES[number])) return NextResponse.json({ error: 'Invalid registration status.' }, { status: 400 });
    if (requestedPaymentStatus && !PAYMENT_STATUSES.includes(requestedPaymentStatus as typeof PAYMENT_STATUSES[number])) return NextResponse.json({ error: 'Invalid payment status.' }, { status: 400 });

    const { data: allEvents, error: eventError } = await fetchAllPages<{ id: string; name: string }>((from, to) => auth.admin.from('events').select('id,name').eq('organization_id', auth.membership.organization_id).order('event_date', { ascending: false }).order('id').range(from, to));
    if (eventError) throw eventError;
    const events = (allEvents ?? []).filter((event) => !auth.membership.restricted_event_ids || auth.membership.restricted_event_ids.includes(event.id));
    const eventIds = events.filter((event) => !requestedEventId || event.id === requestedEventId).map((event) => event.id);
    if (requestedEventId && !eventIds.length) return NextResponse.json({ error: 'Event is outside your organization scope.' }, { status: 403 });

    const categoryQuery = eventIds.length
      ? fetchAllPages<{ id: string; name: string; event_id: string }>((from, to) => auth.admin.from('race_categories').select('id,name,event_id').in('event_id', eventIds).order('name').order('id').range(from, to))
      : Promise.resolve({ data: [], error: null });
    const { data: categories, error: categoryError } = await categoryQuery;
    if (categoryError) throw categoryError;
    if (requestedCategoryId && !(categories ?? []).some((category) => category.id === requestedCategoryId)) return NextResponse.json({ error: 'Category is outside the selected event scope.' }, { status: 400 });

    const canViewPii = membershipHasPermission(auth.membership, 'view_participants');
    const participantFields = canViewPii ? 'first_name,last_name,email,' : '';
    const baseQuery = (includeStatus = true) => {
      let query = auth.admin.from('registrations')
        .select(`id,event_id,registration_number,category_id,status,${participantFields}created_at,events(name),race_categories(name)`, { count: 'exact' })
        .in('event_id', eventIds);
      if (requestedEventId) query = query.eq('event_id', requestedEventId);
      if (requestedCategoryId) query = query.eq('category_id', requestedCategoryId);
      if (includeStatus && requestedRegistrationStatus) query = query.eq('status', requestedRegistrationStatus as never);
      if (fromBoundary) query = query.gte('created_at', fromBoundary);
      if (toBoundary) query = query.lt('created_at', toBoundary);
      if (search) query = applySearch(query, search, canViewPii);
      return query;
    };

    const countForStatus = async (status?: string) => {
      if (!eventIds.length) return 0;
      let query = auth.admin.from('registrations').select('id', { count: 'exact', head: true }).in('event_id', eventIds);
      if (requestedEventId) query = query.eq('event_id', requestedEventId);
      if (requestedCategoryId) query = query.eq('category_id', requestedCategoryId);
      if (status) query = query.eq('status', status as never);
      if (fromBoundary) query = query.gte('created_at', fromBoundary);
      if (toBoundary) query = query.lt('created_at', toBoundary);
      const result = await query;
      if (result.error) throw result.error;
      return result.count ?? 0;
    };

    const [totalCount, confirmedCount, awaitingPaymentCount, cancelledCount] = await Promise.all([
      countForStatus(), countForStatus('confirmed'), countForStatus('pending_payment'), countForStatus('cancelled'),
    ]);

    let matchedRows: RegistrationRow[];
    let total: number;
    let paymentStatusByRegistration = new Map<string, { status: string; amount_due: number | null }>();

    if (requestedPaymentStatus) {
      // Payment status is a property of the related payment record. Resolve it
      // against the already-scoped registration query before slicing pages.
      const { data: candidates, error: candidatesError } = eventIds.length
        ? await fetchAllPages<RegistrationRow>((rangeFrom, rangeTo) => baseQuery().order('created_at', { ascending: false }).order('id', { ascending: true }).range(rangeFrom, rangeTo))
        : { data: [], error: null };
      if (candidatesError) throw candidatesError;
      paymentStatusByRegistration = await paymentStatusesForRows(auth.admin, candidates ?? [], eventIds);
      const matching = (candidates ?? []).filter((row) => paymentStatusByRegistration.get(row.id)?.status === requestedPaymentStatus);
      total = matching.length;
      matchedRows = exportCsv ? matching : matching.slice((page - 1) * pageSize, page * pageSize);
    } else {
      if (!eventIds.length) {
        matchedRows = [];
        total = 0;
      } else {
        const query = baseQuery().order('created_at', { ascending: false }).order('id', { ascending: true });
        const result = (exportCsv ? await fetchAllPages<RegistrationRow>((rangeFrom, rangeTo) => query.range(rangeFrom, rangeTo)) : await query.range((page - 1) * pageSize, page * pageSize - 1)) as unknown as { data: RegistrationRow[] | null; error: unknown; count?: number | null };
        if (result.error) throw result.error;
        matchedRows = result.data ?? [];
        total = exportCsv ? matchedRows.length : result.count ?? 0;
        paymentStatusByRegistration = await paymentStatusesForRows(auth.admin, matchedRows, eventIds);
      }
    }

    // middle_name and checkout_group_id are optional on older installs; use
    // them only as a best-effort enhancement so legacy databases still load.
    const rowIds = matchedRows.map((row) => row.id);
    const middleNameById = new Map<string, string>();
    if (canViewPii && rowIds.length) {
      const middleResult = await auth.admin.from('registrations').select('id,middle_name').in('id', rowIds);
      if (!middleResult.error) for (const row of middleResult.data ?? []) if (row.middle_name) middleNameById.set(row.id, row.middle_name);
    }
    const registrations = matchedRows.map((row) => ({
      ...row,
      middle_name: middleNameById.get(row.id) ?? null,
      payment_status: paymentStatusByRegistration.get(row.id)?.status ?? 'unpaid',
    }));

    if (exportCsv) {
      const header = ['Participant', 'Registration number', 'Event', 'Category', 'Payment status', 'Registration status', 'Registered'];
      if (canViewPii) header.splice(1, 0, 'Email');
      const quote = (value: unknown) => {
        const raw = String(value ?? '');
        const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
        return `"${safe.replaceAll('"', '""')}"`;
      };
      const body = registrations.map((row) => {
        const participant = canViewPii ? [row.first_name, row.middle_name, row.last_name].filter(Boolean).join(' ') : 'Restricted';
        const paymentLabels: Record<string, string> = { succeeded: 'Paid', pending: 'Pending', processing: 'Processing', failed: 'Failed', cancelled: 'Cancelled', expired: 'Expired', partially_refunded: 'Partially refunded', refunded: 'Refunded', unpaid: 'Unpaid', free: 'Free' };
        const registrationLabels: Record<string, string> = { pending_payment: 'Awaiting payment', confirmed: 'Confirmed', cancelled: 'Cancelled', transferred: 'Transferred', expired: 'Expired', refunded: 'Refunded' };
        const values = [participant, ...(canViewPii ? [row.email] : []), row.registration_number, row.events?.name, row.race_categories?.name, paymentLabels[String(row.payment_status)] ?? row.payment_status, registrationLabels[row.status] ?? row.status, new Date(row.created_at).toLocaleString('en-PH', { timeZone: 'Asia/Manila' })];
        return values.map(quote).join(',');
      });
      await tryWriteOrganizationAudit({
        context: auth.context,
        organizationId: auth.membership.organization_id,
        module: 'participant_management', action: 'participants_exported', entityType: 'registration',
        entityLabel: 'Participant list', description: 'Exported participant registrations',
        newValues: { record_count: registrations.length, event_count: eventIds.length, includes_personal_fields: canViewPii },
      });
      return new Response([header.map(quote).join(','), ...body].join('\r\n'), { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="racedeck-registrations.csv"', 'Cache-Control': 'private, no-store' } });
    }

    return NextResponse.json({
      events,
      categories: categories ?? [],
      registrations,
      summary: { total: totalCount, confirmed: confirmedCount, awaiting_payment: awaitingPaymentCount, cancelled: cancelledCount },
      pagination: { page, page_size: pageSize, total, page_count: Math.max(1, Math.ceil(total / pageSize)) },
      can_view_pii: canViewPii,
      can_manage_registrations: membershipHasPermission(auth.membership, 'manage_registrations'),
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('Organizer registrations: request failed', error);
    return NextResponse.json({ error: 'Registrations could not be loaded. Check the connection and try again.' }, { status: 500 });
  }
}
