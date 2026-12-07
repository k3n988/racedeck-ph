import { NextResponse } from 'next/server';
import { requireOrganizerPermission } from '@/lib/auth/organizer-access';
import { membershipHasPermission } from '@/lib/auth/permissions';

const PAGE_SIZE = 1000;
const SUCCESSFUL_PAYMENTS = new Set(['succeeded', 'partially_refunded', 'refunded']);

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

function manilaDay(value: string | Date) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(value));
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function shiftDay(day: string, amount: number) {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

function dateBoundary(day: string, end = false) {
  return new Date(`${day}T00:00:00+08:00`).getTime() + (end ? 86400000 : 0);
}

function addAmount(target: Map<string, number>, currency: string | null, amount: number | string | null) {
  const code = currency && /^[A-Z]{3}$/.test(currency) ? currency : 'PHP';
  const numeric = Number(amount ?? 0);
  target.set(code, (target.get(code) ?? 0) + (Number.isFinite(numeric) ? Math.round(numeric * 100) : 0));
}

function breakdown(amounts: Map<string, number>) {
  return Array.from(amounts, ([currency, cents]) => ({ currency, amount: cents / 100 })).sort((a, b) => a.currency.localeCompare(b.currency));
}

function dateActivity<T extends { or: (filters: string) => T }>(query: T, activity: 'paid_at' | 'processed_at' | 'collected_at', from: string | null, to: string | null) {
  let filtered = query;
  if (from) filtered = filtered.or(`${activity}.gte.${new Date(dateBoundary(from)).toISOString()},and(${activity}.is.null,created_at.gte.${new Date(dateBoundary(from)).toISOString()})`);
  if (to) filtered = filtered.or(`${activity}.lt.${new Date(dateBoundary(to, true)).toISOString()},and(${activity}.is.null,created_at.lt.${new Date(dateBoundary(to, true)).toISOString()})`);
  return filtered;
}

function bucketDay(day: string, interval: 'daily' | 'weekly' | 'monthly') {
  if (interval === 'monthly') return `${day.slice(0, 7)}-01`;
  if (interval === 'weekly') {
    const date = new Date(`${day}T00:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
    return date.toISOString().slice(0, 10);
  }
  return day;
}

function nextBucket(day: string, interval: 'daily' | 'weekly' | 'monthly') {
  if (interval === 'daily') return shiftDay(day, 1);
  if (interval === 'weekly') return shiftDay(day, 7);
  return `${shiftDay(`${day.slice(0, 7)}-01`, 32).slice(0, 7)}-01`;
}

function amountForCurrency(amounts: Map<string, number>, currency = 'PHP') {
  return (amounts.get(currency) ?? 0) / 100;
}

export async function GET(request: Request) {
  const auth = await requireOrganizerPermission('view_events');
  if ('response' in auth) return auth.response;

  try {
    const params = new URL(request.url).searchParams;
    const eventFilter = params.get('eventId')?.trim() ?? '';
    const period = params.get('period') ?? '12m';
    if (!['30d', '90d', '12m', 'all'].includes(period)) return NextResponse.json({ error: 'Choose a valid reporting period.' }, { status: 400 });
    const today = manilaDay(new Date());
    const fromDay = period === '30d' ? shiftDay(today, -29) : period === '90d' ? shiftDay(today, -89) : period === '12m' ? shiftDay(today, -364) : null;
    const from = fromDay ? new Date(dateBoundary(fromDay)).toISOString() : null;
    const to = new Date(dateBoundary(today, true)).toISOString();

    const eventResult = await fetchAllPages<{ id: string; name: string; created_at: string; lifecycle_status: string; event_date: string; venue: string | null; review_status: string; registration_availability: string; overall_capacity: number | null }>((start, end) => {
      let query = auth.admin.from('events').select('id,name,created_at,lifecycle_status,event_date,venue,review_status,registration_availability,overall_capacity').eq('organization_id', auth.membership.organization_id).is('admin_removed_at', null).order('event_date').order('id');
      if (auth.membership.restricted_event_ids) query = query.in('id', auth.membership.restricted_event_ids);
      return query.range(start, end);
    });
    if (eventResult.error) throw eventResult.error;
    const allEvents = eventResult.data ?? [];
    const events = allEvents.filter((event) => !eventFilter || event.id === eventFilter);
    if (eventFilter && !events.length) return NextResponse.json({ error: 'Event is outside your organization scope.' }, { status: 403 });
    const eventIds = events.map((event) => event.id);
    const canViewParticipants = membershipHasPermission(auth.membership, 'view_participants');
    const canViewFinancials = membershipHasPermission(auth.membership, 'view_financials');
    const registrationResult = canViewParticipants && eventIds.length ? await fetchAllPages<{ id: string; event_id: string; status: string; user_id: string | null; email: string | null; created_at: string }>((start, end) => {
      let query = auth.admin.from('registrations').select('id,event_id,status,user_id,email,created_at').in('event_id', eventIds).order('created_at').order('id');
      if (from) query = query.gte('created_at', from);
      query = query.lt('created_at', to);
      return query.range(start, end);
    }) : { data: [], error: null };
    const [paymentResult, refundResult, feeResult] = canViewFinancials && eventIds.length ? await Promise.all([
      fetchAllPages<{ id: string; event_id: string; status: string; amount_paid: number | null; currency: string | null; paid_at: string | null; created_at: string }>((start, end) => dateActivity(auth.admin.from('payments').select('id,event_id,status,amount_paid,currency,paid_at,created_at').in('event_id', eventIds), 'paid_at', fromDay, today).order('created_at').order('id').range(start, end)),
      fetchAllPages<{ id: string; event_id: string; status: string; amount: number | null; currency: string | null; processed_at: string | null; created_at: string }>((start, end) => dateActivity(auth.admin.from('refunds').select('id,event_id,status,amount,currency,processed_at,created_at').in('event_id', eventIds), 'processed_at', fromDay, today).order('created_at').order('id').range(start, end)),
      fetchAllPages<{ id: string; event_id: string; status: string; amount: number | null; currency: string | null; collected_at: string | null; created_at: string }>((start, end) => dateActivity(auth.admin.from('platform_fees').select('id,event_id,status,amount,currency,collected_at,created_at').in('event_id', eventIds), 'collected_at', fromDay, today).order('created_at').order('id').range(start, end)),
    ]) : [{ data: [], error: null }, { data: [], error: null }, { data: [], error: null }];
    if (registrationResult.error || paymentResult.error || refundResult.error || feeResult.error) throw registrationResult.error ?? paymentResult.error ?? refundResult.error ?? feeResult.error;

    const registrations = registrationResult.data ?? [];
    const payments = (paymentResult.data ?? []).filter((row) => SUCCESSFUL_PAYMENTS.has(row.status));
    const refunds = (refundResult.data ?? []).filter((row) => row.status === 'succeeded');
    const fees = (feeResult.data ?? []).filter((row) => ['accrued', 'collected'].includes(row.status));
    const gross = new Map<string, number>();
    const refundAmounts = new Map<string, number>();
    const feeAmounts = new Map<string, number>();
    const grossByEvent = new Map<string, Map<string, number>>();
    const registrationsByEvent = new Map<string, number>();
    const confirmedIdentities = new Set<string>();
    for (const registration of registrations) {
      registrationsByEvent.set(registration.event_id, (registrationsByEvent.get(registration.event_id) ?? 0) + 1);
      if (registration.status === 'confirmed') confirmedIdentities.add(registration.user_id?.trim() || registration.email?.trim().toLowerCase() || `registration:${registration.id}`);
    }
    for (const payment of payments) {
      addAmount(gross, payment.currency, payment.amount_paid);
      const eventAmount = grossByEvent.get(payment.event_id) ?? new Map<string, number>();
      addAmount(eventAmount, payment.currency, payment.amount_paid);
      grossByEvent.set(payment.event_id, eventAmount);
    }
    for (const refund of refunds) addAmount(refundAmounts, refund.currency, refund.amount);
    for (const fee of fees) addAmount(feeAmounts, fee.currency, fee.amount);
    const net = new Map<string, number>();
    const currencies = Array.from(new Set(Array.from(gross.keys()).concat(Array.from(refundAmounts.keys()), Array.from(feeAmounts.keys()))));
    for (const currency of currencies) net.set(currency, (gross.get(currency) ?? 0) - (refundAmounts.get(currency) ?? 0) - (feeAmounts.get(currency) ?? 0));
    const chartCurrency = Array.from(gross.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? refundAmounts.keys().next().value ?? feeAmounts.keys().next().value ?? 'PHP';

    const eventDay = (event: { created_at: string }) => manilaDay(event.created_at);
    const inSelectedPeriod = (date: string) => (!fromDay || date >= fromDay) && date <= today;
    const scopedEvents = events.filter((event) => inSelectedPeriod(eventDay(event)));
    const registrationsByDay = new Map<string, number>();
    for (const row of registrations) {
      const day = manilaDay(row.created_at);
      registrationsByDay.set(day, (registrationsByDay.get(day) ?? 0) + 1);
    }
    const trendStart = fromDay ?? (registrations.length ? registrations.map((row) => manilaDay(row.created_at)).sort()[0] : shiftDay(today, -364));
    const duration = Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${trendStart}T00:00:00Z`)) / 86400000) + 1;
    const interval: 'daily' | 'weekly' | 'monthly' = duration <= 45 ? 'daily' : duration <= 365 ? 'weekly' : 'monthly';
    const trendByBucket = new Map<string, number>();
    registrationsByDay.forEach((count, day) => {
      const bucket = bucketDay(day, interval);
      trendByBucket.set(bucket, (trendByBucket.get(bucket) ?? 0) + count);
    });
    const registrationTrend: Array<{ label: string; value: number }> = [];
    const bucketLabels = (day: string) => new Intl.DateTimeFormat('en-PH', interval === 'monthly' ? { timeZone: 'UTC', month: 'short', year: '2-digit' } : { timeZone: 'UTC', month: 'short', day: 'numeric' }).format(new Date(`${day}T00:00:00Z`));
    for (let cursor = bucketDay(trendStart, interval), last = bucketDay(today, interval); cursor <= last && registrationTrend.length < 2400; cursor = nextBucket(cursor, interval)) registrationTrend.push({ label: bucketLabels(cursor), value: trendByBucket.get(cursor) ?? 0 });
    const revenueByBucket = new Map<string, number>();
    for (const row of payments) if ((row.currency ?? 'PHP') === chartCurrency) { const bucket = bucketDay(manilaDay(row.paid_at ?? row.created_at), interval); revenueByBucket.set(bucket, (revenueByBucket.get(bucket) ?? 0) + Number(row.amount_paid ?? 0)); }
    for (const row of refunds) if ((row.currency ?? 'PHP') === chartCurrency) { const bucket = bucketDay(manilaDay(row.processed_at ?? row.created_at), interval); revenueByBucket.set(bucket, (revenueByBucket.get(bucket) ?? 0) - Number(row.amount ?? 0)); }
    for (const row of fees) if ((row.currency ?? 'PHP') === chartCurrency) { const bucket = bucketDay(manilaDay(row.collected_at ?? row.created_at), interval); revenueByBucket.set(bucket, (revenueByBucket.get(bucket) ?? 0) - Number(row.amount ?? 0)); }
    const trendBuckets = registrationTrend.map((_, index) => {
      let cursor = bucketDay(trendStart, interval);
      for (let step = 0; step < index; step += 1) cursor = nextBucket(cursor, interval);
      return cursor;
    });
    const netRevenueTrend = trendBuckets.map((bucket, index) => ({ label: registrationTrend[index].label, value: (revenueByBucket.get(bucket) ?? 0) }));
    const topRevenueEvents = events.map((event) => ({ id: event.id, name: event.name, value: amountForCurrency(grossByEvent.get(event.id) ?? new Map(), chartCurrency) })).filter((event) => event.value > 0).sort((a, b) => b.value - a.value).slice(0, 5);
    const topRegistrationEvents = events.map((event) => ({ id: event.id, name: event.name, value: registrationsByEvent.get(event.id) ?? 0 })).filter((event) => event.value > 0).sort((a, b) => b.value - a.value).slice(0, 5);

    return NextResponse.json({
      events: allEvents,
      summary: {
        total_events: scopedEvents.length,
        published_events: scopedEvents.filter((event) => ['published', 'ongoing'].includes(event.lifecycle_status)).length,
        registrations: registrations.length,
        confirmed_participants: confirmedIdentities.size,
        ...(canViewFinancials ? { gross_sales: breakdown(gross), refunds: breakdown(refundAmounts), fees: breakdown(feeAmounts), net_revenue: breakdown(net) } : {}),
      },
      can_view_participants: canViewParticipants,
      can_view_financials: canViewFinancials,
      registration_trend: registrationTrend,
      net_revenue_trend: netRevenueTrend,
      chart_currency: chartCurrency,
      top_revenue_events: canViewFinancials ? topRevenueEvents : [],
      top_registration_events: canViewParticipants ? topRegistrationEvents : [],
      filters: { event_id: eventFilter || 'all', period, from: fromDay, to: today, interval },
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('[Organizer dashboard] Loading dashboard data failed', error);
    return NextResponse.json({ error: 'Dashboard data could not be loaded. Check the connection and try again.' }, { status: 500, headers: { 'Cache-Control': 'private, no-store' } });
  }
}
