'use client';

import { ToastFeedback } from '@/components/toast-feedback';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BadgeCheck, CalendarDays, ChartNoAxesCombined, CircleDollarSign, ClipboardList, Wallet, ChevronLeft, ChevronRight } from 'lucide-react';
import { useRegistrationsHeader } from './registrations-header-context';
import { RegistrationTrendChart } from './reports/registration-trend-chart';
import type { RegistrationTrendData } from './reports/use-registration-trend';

type CurrencyAmount = { currency: string; amount: number };
type EventReport = {
  id: string;
  name: string;
  logo_url: string | null;
  capacity: number | null;
  registrations: number;
  confirmed: number;
  capacity_confirmed: number;
  payments?: number;
  pending_payments?: number;
  refund_count?: number;
  fee_count?: number;
  financials?: { gross_sales: CurrencyAmount[]; refunds: CurrencyAmount[]; fees: CurrencyAmount[]; net_revenue: CurrencyAmount[] };
};
type ReportPayload = {
  events: Array<{ id: string; name: string; logo_url: string | null }>;
  event_reports: EventReport[];
  summary: {
    registrations: number;
    confirmed: number;
    payments?: number;
    pending_payments?: number;
    refund_count?: number;
    fee_count?: number;
    gross_sales?: CurrencyAmount[];
    refunds?: CurrencyAmount[];
    fees?: CurrencyAmount[];
    net_revenue?: CurrencyAmount[];
  };
  registration_trend: RegistrationTrendData;
  financial_access: boolean;
  generated_at: string;
};

const currencyList = (items: CurrencyAmount[] | undefined, showZero = false) => {
  if (!items?.length) return showZero ? new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(0) : '—';
  return items.map(({ currency, amount }) => {
    try { return new Intl.NumberFormat('en-PH', { style: 'currency', currency }).format(amount); }
    catch { return `${currency} ${amount.toFixed(2)}`; }
  }).join(' · ');
};

function formatCurrencyAmount(amount: number, currency: string) {
  try { return new Intl.NumberFormat('en-PH', { style: 'currency', currency }).format(amount); }
  catch { return `${currency} ${amount.toFixed(2)}`; }
}

function negativeCurrencyList(items: CurrencyAmount[] | undefined) {
  const values = items?.length ? items : [{ currency: 'PHP', amount: 0 }];
  return values.map(({ currency, amount }) => {
    const value = Math.abs(Number(amount) || 0);
    return formatCurrencyAmount(value > 0 ? -value : 0, currency);
  }).join(' · ');
}

function hasPositiveAmount(items: CurrencyAmount[] | undefined) {
  return (items ?? []).some(({ amount }) => Number(amount) > 0);
}

function netRevenueTone(items: CurrencyAmount[] | undefined) {
  const amounts = (items ?? []).map(({ amount }) => Number(amount) || 0);
  if (!amounts.some((amount) => amount !== 0)) return 'text-slate-700';
  return amounts.some((amount) => amount < 0) ? 'text-red-700' : 'text-emerald-700';
}

type ReportsDashboardProps = { initialEventId: string; initialFrom: string; initialTo: string; initialPeriod: '30d' | 'custom' };
type SortKey = 'name' | 'registrations' | 'confirmed';

function manilaDateString(date: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${value('year')}-${value('month')}-${value('day')}`;
}

type ReportingPeriod = 'today' | '7d' | '30d' | 'month' | '3m' | '12m' | 'all' | 'custom';

function dateRangeFor(preset: Exclude<ReportingPeriod, 'custom'>) {
  if (preset === 'all') return { from: '', to: '' };
  const [year, month, day] = manilaDateString(new Date()).split('-').map(Number);
  const today = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  if (preset === 'today') return { from: today, to: today };
  if (preset === 'month') return { from: `${year}-${String(month).padStart(2, '0')}-01`, to: today };
  const end = new Date(Date.UTC(year, month - 1, day));
  if (preset === '7d' || preset === '30d') end.setUTCDate(end.getUTCDate() - (preset === '7d' ? 6 : 29));
  else {
    const months = preset === '3m' ? 3 : 12;
    const targetDay = end.getUTCDate();
    end.setUTCDate(1);
    end.setUTCMonth(end.getUTCMonth() - months);
    end.setUTCDate(Math.min(targetDay, new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate()));
  }
  const from = `${end.getUTCFullYear()}-${String(end.getUTCMonth() + 1).padStart(2, '0')}-${String(end.getUTCDate()).padStart(2, '0')}`;
  return { from, to: today };
}

export default function ReportsDashboard({ initialEventId, initialFrom, initialTo, initialPeriod }: ReportsDashboardProps) {
  const { setActions, setReportsControls } = useRegistrationsHeader();
  const [eventId, setEventId] = useState(initialEventId);
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(initialTo);
  const [period, setPeriod] = useState<ReportingPeriod>(initialPeriod);
  const [sort, setSort] = useState<{ key: SortKey; direction: 'asc' | 'desc' }>({ key: 'name', direction: 'asc' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [reloadKey, setReloadKey] = useState(0);
  const [payload, setPayload] = useState<ReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState('');

  const query = useMemo(() => {
    const params = new URLSearchParams();
    if (eventId) params.set('eventId', eventId);
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    params.set('period', period);
    return params.toString();
  }, [eventId, from, to, period]);

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(''), 2800);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setError('');
    let timeout = 0;
    const debounce = window.setTimeout(() => {
      timeout = window.setTimeout(() => controller.abort(), 20_000);
      void fetch(`/api/organizer/reports${query ? `?${query}` : ''}`, { cache: 'no-store', signal: controller.signal })
        .then(async (response) => {
          const body = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(body.error ?? 'Report data could not be loaded.');
          return body as ReportPayload;
        })
        .then((body) => { if (active) setPayload(body); })
        .catch((cause: unknown) => {
          if (!active) return;
          setError(cause instanceof DOMException && cause.name === 'AbortError'
            ? 'The report request timed out. Check your connection and try again.'
            : cause instanceof Error ? cause.message : 'Report data could not be loaded.');
        })
        .finally(() => { window.clearTimeout(timeout); if (active) setLoading(false); });
    }, 220);
    return () => { active = false; window.clearTimeout(debounce); window.clearTimeout(timeout); controller.abort(); };
  }, [query, reloadKey]);

  const clearEventFilter = useCallback(() => setEventId(''), []);
  useEffect(() => { setPage(1); }, [query]);
  const summary = payload?.summary;
  const cards = [
    { label: 'Total Registrations', value: summary?.registrations.toLocaleString() ?? '0', note: 'Includes all registration statuses', Icon: ClipboardList, financial: false },
    { label: 'Confirmed Participants', value: summary?.confirmed.toLocaleString() ?? '0', note: 'Valid confirmed registrations', Icon: BadgeCheck, financial: false },
    { label: 'Gross Sales', value: payload?.financial_access ? currencyList(summary?.gross_sales, true) : 'Restricted', note: 'Successful payments before deductions', Icon: CircleDollarSign, financial: true },
    { label: 'Net Revenue', value: payload?.financial_access ? currencyList(summary?.net_revenue, true) : 'Restricted', note: 'After completed refunds and organizer fees', Icon: Wallet, financial: true },
  ];

  const sortedEvents = useMemo(() => {
    const rows = [...(payload?.event_reports ?? [])];
    rows.sort((left, right) => {
      const a = left[sort.key];
      const b = right[sort.key];
      const comparison = typeof a === 'string' && typeof b === 'string' ? a.localeCompare(b) : Number(a) - Number(b);
      return sort.direction === 'asc' ? comparison : -comparison;
    });
    return rows;
  }, [payload?.event_reports, sort]);

  const pageCount = Math.max(1, Math.ceil(sortedEvents.length / pageSize));
  const pagedEvents = sortedEvents.slice((page - 1) * pageSize, page * pageSize);
  const firstEvent = sortedEvents.length ? (page - 1) * pageSize + 1 : 0;
  const lastEvent = Math.min(page * pageSize, sortedEvents.length);
  useEffect(() => { if (page > pageCount) setPage(pageCount); }, [page, pageCount]);

  const toggleSort = (key: SortKey) => { setSort((current) => ({ key, direction: current.key === key && current.direction === 'asc' ? 'desc' : 'asc' })); setPage(1); };
  const selectPeriod = useCallback((value: string) => {
    const preset = value as ReportingPeriod;
    setPeriod(preset);
    if (preset !== 'custom') {
      const range = dateRangeFor(preset);
      setFrom(range.from);
      setTo(range.to);
    }
  }, []);
  const sortHeader = (key: SortKey, label: string) => <th scope="col" aria-sort={sort.key === key ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'} className="px-4 py-3.5"><button type="button" onClick={() => toggleSort(key)} className="inline-flex min-h-8 items-center gap-1.5 text-left hover:text-[#0b2348] focus:outline-none focus:ring-2 focus:ring-orange-300">{label}<span aria-hidden="true">{sort.key === key ? (sort.direction === 'asc' ? '↑' : '↓') : '↕'}</span></button></th>;

  const exportCsv = useCallback(async () => {
    setExporting(true);
    const params = new URLSearchParams(query);
    params.set('export', 'csv');
    try {
      const response = await fetch(`/api/organizer/reports?${params}`, { cache: 'no-store' });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error ?? 'Report export failed.');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'racedeck-organization-report.csv';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify('Report exported as CSV.');
    } catch (cause) { notify(cause instanceof Error ? cause.message : 'Report export failed.'); }
    finally { setExporting(false); }
  }, [query, notify]);

  const refreshReports = useCallback(() => {
    setReloadKey((value) => value + 1);
    notify('Refreshing reports…');
  }, [notify]);

  useEffect(() => {
    setActions({
      onExport: () => { void exportCsv(); },
      onRefresh: refreshReports,
      exportDisabled: loading || exporting || !payload?.event_reports.length,
      refreshing: loading,
    });
    return () => setActions(null);
  }, [exportCsv, exporting, loading, payload, refreshReports, setActions]);

  useEffect(() => {
    const fieldClass = 'block h-16 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium normal-case tracking-normal text-slate-800 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100';
    setReportsControls(<div className="flex min-w-0 flex-wrap items-center justify-end gap-2" aria-label="Report filters">
      <select aria-label="Event filter" value={eventId} onChange={(event) => setEventId(event.target.value)} className={`h-16 w-[220px] max-w-full ${fieldClass}`}><option value="">All events</option>{(payload?.events ?? []).map((event) => <option key={event.id} value={event.id}>{event.name}</option>)}</select>
      <div className="flex h-16 w-[220px] min-w-0 max-w-full flex-wrap items-center gap-2 rounded-lg border border-slate-300 bg-white p-1">
        <CalendarDays aria-hidden="true" size={16} className="ml-2 shrink-0 text-slate-500" />
        <select aria-label="Reporting period" value={period} onChange={(event) => selectPeriod(event.target.value)} className="h-full min-w-[142px] bg-transparent px-2 text-sm font-medium text-slate-800 outline-none focus-visible:ring-2 focus-visible:ring-orange-200">
          <option value="today">Today</option><option value="7d">Last 7 days</option><option value="30d">Last 30 days</option><option value="month">This month</option><option value="3m">Last 3 months</option><option value="12m">Last 12 months</option><option value="all">All time</option><option value="custom">Custom range</option>
        </select>
        {period === 'custom' && <div className="flex items-center gap-1 border-l border-slate-200 pl-2 pr-1">
          <label className="sr-only" htmlFor="reports-date-from">Start date</label><input id="reports-date-from" aria-label="Report start date" type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} className="min-h-9 w-[132px] bg-transparent px-1 text-sm text-slate-800 outline-none" />
          <span aria-hidden="true" className="text-slate-400">–</span>
          <label className="sr-only" htmlFor="reports-date-to">End date</label><input id="reports-date-to" aria-label="Report end date" type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} className="min-h-9 w-[132px] bg-transparent px-1 text-sm text-slate-800 outline-none" />
        </div>}
      </div>
      {eventId && <button type="button" onClick={clearEventFilter} className="min-h-10 shrink-0 whitespace-nowrap px-2 text-xs font-bold text-orange-700 underline underline-offset-2">Clear event</button>}
    </div>);
    return () => setReportsControls(null);
  }, [clearEventFilter, eventId, from, payload?.events, period, selectPeriod, setReportsControls, to]);

  return <main className="mx-auto w-full min-w-0 max-w-[1600px] space-y-5 p-4 sm:p-6">
    {error && <ToastFeedback message={String(error)} tone="error"><div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"><span>{error}</span><button type="button" onClick={() => setReloadKey((value) => value + 1)} className="min-h-10 rounded-lg border border-red-300 bg-white px-3.5 font-bold text-red-800 hover:bg-red-50">Try again</button></div></ToastFeedback>}

    <section aria-label="Report summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map(({ label, value, note, Icon }) => <article key={label} className="flex min-h-[132px] min-w-0 flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"><div className="flex min-w-0 items-start justify-between gap-3"><div className="min-w-0"><h2 className="text-sm font-semibold leading-5 text-slate-600">{label}</h2><p className="mt-2 truncate text-2xl font-extrabold text-[#0b2348] sm:text-[28px]" title={loading || error ? undefined : value}>{loading ? <span className="inline-block h-8 w-28 animate-pulse rounded bg-slate-100" /> : error ? '—' : value}</p></div><span className="shrink-0 rounded-xl bg-orange-50 p-2.5 text-orange-600"><Icon aria-hidden="true" size={19} /></span></div><p className="mt-2 line-clamp-2 text-xs leading-5 text-slate-500">{note}</p></article>)}
    </section>

    <section aria-label="Registration and revenue analytics" className="grid w-full min-w-0 max-w-full gap-4 xl:grid-cols-[minmax(0,7fr)_minmax(0,3fr)] xl:items-stretch">
    <RegistrationTrendChart trend={payload?.registration_trend} loading={loading} error={error} from={from} to={to} onRetry={() => setReloadKey((value) => value + 1)} />
      <section aria-label="Revenue breakdown" className="flex min-h-[350px] min-w-0 max-w-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div><h2 className="text-base font-bold text-[#0b2348]">Revenue Breakdown</h2><p className="mt-1 text-sm text-slate-500">Financial summary for the selected period</p></div>
        {loading ? <div aria-label="Loading revenue breakdown" className="mt-6 space-y-5">{[0, 1, 2, 3].map((item) => <div key={item} className="h-5 animate-pulse rounded bg-slate-100" />)}</div> : error ? <div role="status" className="flex flex-1 items-center justify-center py-8 text-center text-sm text-slate-500">Revenue data is unavailable.</div> : !payload?.financial_access ? <div className="flex flex-1 flex-col items-center justify-center py-8 text-center"><span className="grid h-11 w-11 place-items-center rounded-full bg-slate-100 text-slate-500"><Wallet aria-hidden="true" size={20} /></span><p className="mt-3 text-sm font-semibold text-slate-700">Financial totals are restricted</p><p className="mt-1 max-w-xs text-xs leading-5 text-slate-500">Ask an organization owner to grant financial reporting access.</p></div> : <>
          <dl className="mt-5 space-y-3 text-sm">
            <div className="flex items-center justify-between gap-4"><dt className="text-slate-600">Gross Sales</dt><dd className="truncate text-right font-semibold tabular-nums text-slate-800" title={currencyList(summary?.gross_sales, true)}>{currencyList(summary?.gross_sales, true)}</dd></div>
            <div className="flex items-center justify-between gap-4"><dt className="text-slate-600">Refunds</dt><dd className={`truncate text-right font-medium tabular-nums ${hasPositiveAmount(summary?.refunds) ? 'text-red-600' : 'text-slate-700'}`} title={negativeCurrencyList(summary?.refunds)}>{negativeCurrencyList(summary?.refunds)}</dd></div>
            <div className="flex items-center justify-between gap-4"><dt className="text-slate-600">Organizer Fees</dt><dd className="truncate text-right font-medium tabular-nums text-slate-700" title={negativeCurrencyList(summary?.fees)}>{negativeCurrencyList(summary?.fees)}</dd></div>
          </dl>
          <div className="mt-4 border-t border-slate-200 pt-4"><dl><div className="flex items-center justify-between gap-4"><dt className="text-base font-bold text-[#0b2348]">Net Revenue</dt><dd className={`truncate text-right text-lg font-bold tabular-nums ${netRevenueTone(summary?.net_revenue)}`} title={currencyList(summary?.net_revenue, true)}>{currencyList(summary?.net_revenue, true)}</dd></div></dl><p className="mt-2 text-[11px] leading-4 text-slate-500">Reported revenue summary; this is not your available payout balance.</p></div>
        </>}
      </section>
    </section>
    <section aria-labelledby="event-performance-title" className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <header className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 px-4 py-4 sm:px-5">
        <div><h2 id="event-performance-title" className="text-base font-bold text-[#0b2348]">Event Performance</h2></div>
        <p className="text-sm text-slate-500">{loading ? 'Loading events…' : `${sortedEvents.length.toLocaleString()} ${sortedEvents.length === 1 ? 'event' : 'events'}`}</p>
      </header>
      <div className="overflow-x-auto"><table className="w-full min-w-[980px] table-fixed text-left text-sm"><colgroup><col className="w-[30%]" /><col className="w-[13%]" /><col className="w-[12%]" /><col className="w-[17%]" /><col className="w-[14%]" /><col className="w-[14%]" /></colgroup>
        <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wide text-slate-500"><tr>{sortHeader('name', 'Event')}{sortHeader('registrations', 'Registrations')}{sortHeader('confirmed', 'Confirmed')}<th scope="col" className="px-4 py-3.5">Capacity</th><th scope="col" className="px-4 py-3.5 text-right">Gross Sales</th><th scope="col" className="px-4 py-3.5 text-right">Net Revenue</th></tr></thead>
        <tbody className="divide-y divide-slate-100">
          {loading ? <tr><td colSpan={6} className="px-4 py-8"><div aria-label="Loading event reports" className="space-y-3">{[1, 2, 3].map((item) => <div key={item} className="h-10 animate-pulse rounded-lg bg-slate-100" />)}</div></td></tr>
            : error ? <tr><td colSpan={6} className="px-4 py-12 text-center text-sm text-slate-600">Report data is unavailable. Use Try again above to reload.</td></tr>
              : !sortedEvents.length ? <tr><td colSpan={6} className="px-6 py-14 text-center"><div className="mx-auto flex max-w-md flex-col items-center"><span className="grid h-11 w-11 place-items-center rounded-full bg-orange-50 text-orange-600"><ChartNoAxesCombined aria-hidden="true" size={21} /></span><p className="mt-3 text-sm font-semibold text-slate-700">No events found</p><p className="mt-1 text-sm text-slate-500">Events will appear here when they are available in your organizer workspace.</p></div></td></tr>
                : pagedEvents.map((event) => {
                  const occupancy = event.capacity != null && event.capacity > 0 ? Math.min(100, (event.capacity_confirmed / event.capacity) * 100) : 0;
                  return <tr key={event.id} className="transition hover:bg-slate-50/70">
                    <td className="px-4 py-3.5 align-middle"><div className="flex min-w-0 items-center gap-3"><span className="relative grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-lg border border-slate-200 bg-orange-50 text-orange-600"><CalendarDays aria-hidden="true" size={18} />{event.logo_url && <img src={event.logo_url} alt={`${event.name} profile`} loading="lazy" className="absolute inset-0 h-full w-full bg-white object-cover" onError={(error) => { error.currentTarget.style.visibility = 'hidden'; }} />}</span><p className="line-clamp-2 min-w-0 font-semibold leading-5 text-[#0b2348]" title={event.name}>{event.name}</p></div></td>
                    <td className="px-4 py-3.5 align-middle font-semibold tabular-nums text-[#0b2348]">{event.registrations.toLocaleString()}</td>
                    <td className="px-4 py-3.5 align-middle font-semibold tabular-nums text-[#0b2348]">{event.confirmed.toLocaleString()}</td>
                    <td className="px-4 py-3.5 align-middle"><p className="font-semibold tabular-nums text-[#0b2348]">{event.capacity == null ? 'Unlimited' : `${event.capacity_confirmed.toLocaleString()} / ${event.capacity.toLocaleString()}`}</p>{event.capacity != null && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label={`${event.name} current capacity occupancy`} aria-valuemin={0} aria-valuemax={Math.max(1, event.capacity)} aria-valuenow={Math.min(event.capacity_confirmed, Math.max(1, event.capacity))}><div className="h-full rounded-full bg-orange-500" style={{ width: `${occupancy}%` }} /></div>}</td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right align-middle font-medium tabular-nums text-slate-800">{payload?.financial_access ? currencyList(event.financials?.gross_sales, true) : 'Restricted'}</td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right align-middle font-semibold tabular-nums text-[#0b2348]">{payload?.financial_access ? currencyList(event.financials?.net_revenue, true) : 'Restricted'}</td>
                  </tr>;
                })}
        </tbody>
      </table></div>
      {!loading && !error && sortedEvents.length > 0 && <footer className="flex flex-col gap-3 border-t border-slate-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2"><p className="text-xs text-slate-500">Showing {firstEvent}–{lastEvent} of {sortedEvents.length.toLocaleString()} events</p><label htmlFor="reports-page-size" className="flex items-center gap-2 text-xs text-slate-600">Rows per page<select id="reports-page-size" value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1); }} className="min-h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm font-medium text-slate-800 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100"><option value={10}>10</option><option value={20}>20</option><option value={50}>50</option></select></label></div>
        <nav aria-label="Event performance pagination" className="flex items-center gap-2"><button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"><ChevronLeft aria-hidden="true" size={16} />Previous</button><span aria-live="polite" className="min-w-20 text-center text-sm tabular-nums text-slate-600">Page {page} of {pageCount}</span><button type="button" onClick={() => setPage((current) => Math.min(pageCount, current + 1))} disabled={page >= pageCount} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45">Next<ChevronRight aria-hidden="true" size={16} /></button></nav>
      </footer>}
      {!loading && !error && payload?.generated_at && <div className="border-t border-slate-100 px-4 py-2 text-right text-xs text-slate-500 sm:px-5">Last updated {new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' }).format(new Date(payload.generated_at))}</div>}
    </section>

    <div aria-live="polite" aria-atomic="true" className="fixed bottom-5 right-5 z-[120]">{toast && <ToastFeedback message={String(toast)} tone="info"><p role="status" className="rounded-lg bg-[#0b2348] px-4 py-3 text-sm font-semibold text-white shadow-lg">{toast}</p></ToastFeedback>}</div>
  </main>;
}
