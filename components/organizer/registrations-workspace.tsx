'use client';

import { ToastFeedback } from '@/components/toast-feedback';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, CircleDollarSign, CircleX, ClipboardList, Search, UsersRound } from 'lucide-react';
import { useRegistrationsHeader } from './registrations-header-context';

type EventOption = { id: string; name: string };
type CategoryOption = { id: string; name: string; event_id: string; event_name?: string };
type PaymentStatus = 'succeeded' | 'pending' | 'processing' | 'failed' | 'cancelled' | 'expired' | 'partially_refunded' | 'refunded' | 'unpaid' | 'free';
type Registration = {
  id: string;
  event_id: string;
  registration_number: string;
  category_id: string;
  status: string;
  first_name?: string;
  middle_name?: string | null;
  last_name?: string;
  email?: string;
  created_at: string;
  payment_status: PaymentStatus;
  events: { name: string } | null;
  race_categories: { name: string } | null;
};
type Payload = {
  events: EventOption[];
  categories: CategoryOption[];
  registrations: Registration[];
  summary: { total: number; confirmed: number; awaiting_payment: number; cancelled: number };
  pagination: { page: number; page_size: number; total: number; page_count: number };
  can_view_pii: boolean;
  can_manage_registrations: boolean;
};

const PAGE_SIZES = [10, 20, 50] as const;
const registrationStatusLabel: Record<string, string> = { pending_payment: 'Awaiting payment', confirmed: 'Confirmed', cancelled: 'Cancelled', transferred: 'Transferred', expired: 'Expired', refunded: 'Refunded' };
const paymentStatusLabel: Record<string, string> = { succeeded: 'Paid', pending: 'Pending', processing: 'Processing', failed: 'Failed', cancelled: 'Cancelled', expired: 'Expired', partially_refunded: 'Partially refunded', refunded: 'Refunded', unpaid: 'Unpaid', free: 'Free' };
const statusLabel = (value: string) => registrationStatusLabel[value] ?? value.replaceAll('_', ' ').replace(/\b\w/g, (character) => character.toUpperCase());
const paymentLabel = (value: string) => paymentStatusLabel[value] ?? statusLabel(value);
const date = (value: string) => new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(value));
const paymentTone = (status: string) => status === 'succeeded' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : status === 'pending' || status === 'processing' || status === 'unpaid' ? 'border-amber-200 bg-amber-50 text-amber-800' : status === 'free' ? 'border-slate-200 bg-slate-100 text-slate-700' : status === 'failed' ? 'border-red-200 bg-red-50 text-red-800' : 'border-slate-200 bg-slate-100 text-slate-700';
const registrationTone = (status: string) => status === 'confirmed' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : status === 'pending_payment' ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-slate-200 bg-slate-100 text-slate-700';

function participantName(row: Registration, canViewPii: boolean) {
  return canViewPii ? [row.first_name, row.middle_name, row.last_name].filter(Boolean).join(' ') || 'Participant name unavailable' : 'Participant details restricted';
}

export default function RegistrationsWorkspace() {
  const { fromDate, toDate, setFromDate, setToDate, setActions } = useRegistrationsHeader();
  const [payload, setPayload] = useState<Payload | null>(null);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(false);
  const [categoriesError, setCategoriesError] = useState('');
  const [categoryReload, setCategoryReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [eventId, setEventId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [registrationStatus, setRegistrationStatus] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(20);
  const [exporting, setExporting] = useState(false);
  const requestSequence = useRef(0);
  const initialFiltersApplied = useRef(false);

  useEffect(() => {
    if (initialFiltersApplied.current) return;
    initialFiltersApplied.current = true;
    const params = new URLSearchParams(window.location.search);
    const linkedEventId = params.get('eventId');
    const linkedRegistrationStatus = params.get('registrationStatus') ?? params.get('status');
    const linkedPaymentStatus = params.get('paymentStatus');
    const linkedFrom = params.get('from');
    const linkedTo = params.get('to');
    if (linkedEventId) setEventId(linkedEventId);
    if (linkedRegistrationStatus) setRegistrationStatus(linkedRegistrationStatus);
    if (linkedPaymentStatus) setPaymentStatus(linkedPaymentStatus);
    if (linkedFrom || linkedTo) {
      setFromDate(linkedFrom?.slice(0, 10) ?? '');
      setToDate(linkedTo?.slice(0, 10) ?? '');
    }
  }, [setFromDate, setToDate]);

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(timeout);
  }, [search]);

  useEffect(() => {
    const controller = new AbortController();
    setCategories([]);
    setCategoriesError('');
    setCategoriesLoading(true);
    void (async () => {
      try {
        const params = new URLSearchParams();
        if (eventId) params.set('eventId', eventId);
        const response = await fetch(`/api/organizer/registrations/categories?${params.toString()}`, { cache: 'no-store', signal: controller.signal });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error ?? 'Race categories could not be loaded.');
        if (!controller.signal.aborted) setCategories(Array.isArray(body.categories) ? body.categories as CategoryOption[] : []);
      } catch (cause) {
        if (!controller.signal.aborted) setCategoriesError(cause instanceof Error ? cause.message : 'Race categories could not be loaded.');
      } finally {
        if (!controller.signal.aborted) setCategoriesLoading(false);
      }
    })();
    return () => controller.abort();
  }, [eventId, categoryReload]);

  const buildQuery = useCallback((includePage: boolean) => {
    const params = new URLSearchParams();
    if (includePage) { params.set('page', String(page)); params.set('pageSize', String(pageSize)); }
    if (eventId) params.set('eventId', eventId);
    if (categoryId) params.set('categoryId', categoryId);
    if (registrationStatus) params.set('registrationStatus', registrationStatus);
    if (paymentStatus) params.set('paymentStatus', paymentStatus);
    if (debouncedSearch) params.set('search', debouncedSearch);
    if (fromDate) params.set('from', fromDate);
    if (toDate) params.set('to', toDate);
    return params;
  }, [categoryId, debouncedSearch, eventId, fromDate, page, pageSize, paymentStatus, registrationStatus, toDate]);

  const load = useCallback(async (signal?: AbortSignal) => {
    const sequence = ++requestSequence.current;
    setLoading(true);
    setError('');
    try {
      const response = await fetch(`/api/organizer/registrations?${buildQuery(true).toString()}`, { cache: 'no-store', signal });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? 'Registrations could not be loaded.');
      if (requestSequence.current === sequence) setPayload(body as Payload);
    } catch (cause) {
      if (signal?.aborted || requestSequence.current !== sequence) return;
      setError(cause instanceof DOMException && cause.name === 'TimeoutError' ? 'The registrations request timed out. Check the connection and try again.' : cause instanceof Error ? cause.message : 'Registrations could not be loaded.');
    } finally {
      if (requestSequence.current === sequence) setLoading(false);
    }
  }, [buildQuery]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useEffect(() => { setPage(1); }, [eventId, categoryId, registrationStatus, paymentStatus, debouncedSearch, fromDate, toDate, pageSize]);
  useEffect(() => { if (payload && page > payload.pagination.page_count) setPage(Math.max(1, payload.pagination.page_count)); }, [page, payload]);

  const exportCsv = useCallback(async () => {
    setExporting(true);
    setError('');
    try {
      const params = buildQuery(false);
      params.set('export', 'csv');
      const response = await fetch(`/api/organizer/registrations?${params.toString()}`, { cache: 'no-store' });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error ?? 'CSV export could not be prepared.');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'racedeck-registrations.csv';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'CSV export could not be prepared.');
    } finally {
      setExporting(false);
    }
  }, [buildQuery]);

  useEffect(() => {
    setActions({ onExport: () => void exportCsv(), onRefresh: () => void load(), exportDisabled: loading || exporting || (payload?.pagination.total ?? 0) === 0, refreshing: loading, exporting });
    return () => setActions(null);
  }, [exportCsv, exporting, load, loading, payload?.pagination.total, setActions]);

  const filtersActive = Boolean(eventId || categoryId || registrationStatus || paymentStatus || search.trim() || fromDate || toDate);
  const clearFilters = () => { setEventId(''); setCategoryId(''); setRegistrationStatus(''); setPaymentStatus(''); setSearch(''); setDebouncedSearch(''); setFromDate(''); setToDate(''); setPage(1); };
  const applySummaryFilter = (status: string) => { setRegistrationStatus(status); setPaymentStatus(''); setPage(1); };
  const total = payload?.pagination.total ?? 0;
  const pageCount = payload?.pagination.page_count ?? 1;
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);
  const metrics = [
    { name: 'Total registrations', value: payload?.summary.total ?? 0, icon: UsersRound, note: 'All registration statuses', status: 'all' },
    { name: 'Confirmed', value: payload?.summary.confirmed ?? 0, icon: CheckCircle2, note: 'Ready to participate', status: 'confirmed' },
    { name: 'Awaiting payment', value: payload?.summary.awaiting_payment ?? 0, icon: CircleDollarSign, note: 'Active registrations awaiting payment', status: 'pending_payment' },
    { name: 'Cancelled', value: payload?.summary.cancelled ?? 0, icon: CircleX, note: 'Cancelled registrations', status: 'cancelled' },
  ];

  return <main className="min-h-full w-full min-w-0 space-y-4 bg-[#f4f6fa] p-4 pt-3 sm:p-6 sm:pt-4 xl:p-7 xl:pt-4">
    <section aria-label="Registration summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {metrics.map(({ name, value, icon: Icon, note, status }) => <button key={name} type="button" aria-label={`Filter registrations: ${name}`} aria-pressed={status === 'all' ? !registrationStatus && !paymentStatus : registrationStatus === status && !paymentStatus} onClick={() => status === 'all' ? (setRegistrationStatus(''), setPaymentStatus(''), setPage(1)) : applySummaryFilter(status)} className="flex min-h-[124px] min-w-0 flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-orange-200 hover:shadow focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-300 sm:p-5">
        <div className="flex min-w-0 items-start justify-between gap-3"><div className="min-w-0"><p className="text-xs font-bold uppercase leading-5 tracking-[0.08em] text-slate-500">{name}</p><p className="mt-3 text-2xl font-black tracking-tight text-[#071b41] sm:text-3xl">{loading && !payload ? '—' : value.toLocaleString()}</p><p className="mt-1 line-clamp-2 text-xs leading-5 text-slate-500">{note}</p></div><span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-orange-50 text-orange-600"><Icon aria-hidden="true" size={18} /></span></div>
      </button>)}
    </section>

    {error && <ToastFeedback message={error} tone="error"><div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"><span>{error}</span><button type="button" onClick={() => void load()} className="rounded-lg border border-red-300 bg-white px-3 py-2 font-bold">Try again</button></div></ToastFeedback>}

    <section aria-label="Participant registrations" className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="space-y-3 border-b border-slate-200 px-3 py-3 sm:px-4">
        <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-5">
          <label className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Search
            <span className="relative mt-1 block"><Search aria-hidden="true" size={16} className="pointer-events-none absolute left-2.5 top-2.5 text-slate-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={payload?.can_view_pii ? 'Name, email, or registration no.' : 'Name or registration no.'} className="min-h-10 w-full rounded-lg border border-slate-300 bg-white pl-8 pr-2.5 text-[13px] font-medium normal-case tracking-normal text-slate-800 placeholder:font-normal focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100" /></span>
          </label>
          <label className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Event
            <select value={eventId} onChange={(event) => { setEventId(event.target.value); setCategoryId(''); setPage(1); }} className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] font-medium normal-case tracking-normal text-slate-800 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100"><option value="">All events</option>{(payload?.events ?? []).map((event) => <option key={event.id} value={event.id}>{event.name}</option>)}</select>
          </label>
          <label className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Race category
            <select value={categoryId} disabled={categoriesLoading || categories.length === 0} onChange={(event) => { setCategoryId(event.target.value); setPage(1); }} className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] font-medium normal-case tracking-normal text-slate-800 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100"><option value="">{categoriesLoading ? 'Loading categories…' : categoriesError ? 'Categories unavailable' : categories.length ? 'All categories' : 'No categories available'}</option>{categories.map((category) => <option key={category.id} value={category.id}>{!eventId && category.event_name ? `${category.name} · ${category.event_name}` : category.name}</option>)}</select>
            {categoriesError && <span className="mt-1 flex items-center justify-between gap-2 text-[11px] normal-case tracking-normal text-red-700"><span>{categoriesError}</span><button type="button" onClick={() => setCategoryReload((current) => current + 1)} className="shrink-0 font-bold underline underline-offset-2">Retry</button></span>}
          </label>
          <label className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Registration status
            <select value={registrationStatus} onChange={(event) => { setRegistrationStatus(event.target.value); setPage(1); }} className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] font-medium normal-case tracking-normal text-slate-800 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100"><option value="">All statuses</option><option value="pending_payment">Awaiting payment</option><option value="confirmed">Confirmed</option><option value="cancelled">Cancelled</option><option value="transferred">Transferred</option><option value="expired">Expired</option><option value="refunded">Refunded</option></select>
          </label>
          <label className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Payment status
            <select value={paymentStatus} onChange={(event) => { setPaymentStatus(event.target.value); setPage(1); }} className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] font-medium normal-case tracking-normal text-slate-800 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100"><option value="">All payments</option><option value="succeeded">Paid</option><option value="unpaid">Unpaid</option><option value="free">Free</option><option value="pending">Pending</option><option value="processing">Processing</option><option value="failed">Failed</option><option value="cancelled">Cancelled</option><option value="expired">Expired</option><option value="partially_refunded">Partially refunded</option><option value="refunded">Refunded</option></select>
          </label>
        </div>
        {filtersActive && <div className="flex justify-end"><button type="button" onClick={clearFilters} className="text-sm font-semibold text-orange-700 underline underline-offset-2">Clear filters</button></div>}
      </div>

      <div className="hidden overflow-x-auto md:block"><table className="w-full min-w-[980px] table-fixed text-left text-sm">
        <colgroup><col className="w-[22%]" /><col className="w-[15%]" /><col className="w-[21%]" /><col className="w-[10%]" /><col className="w-[8%]" /><col className="w-[8%]" /><col className="w-[8%]" /><col className="w-[8%]" /></colgroup>
        <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wide text-slate-500"><tr><th scope="col" className="px-4 py-3">Participant</th><th scope="col" className="px-4 py-3">Registration No.</th><th scope="col" className="px-4 py-3">Event</th><th scope="col" className="px-3 py-3">Category</th><th scope="col" className="px-1 py-3">Payment</th><th scope="col" className="px-1 py-3">Status</th><th scope="col" className="px-1 py-3">Registered</th><th scope="col" className="px-1 py-3 text-center">Actions</th></tr></thead>
        {loading ? <tbody className="divide-y divide-slate-100" aria-label="Loading registrations">{[0, 1, 2, 3, 4].map((row) => <tr key={row}>{Array.from({ length: 8 }).map((_, cell) => <td key={cell} className="px-4 py-4"><div className="h-4 animate-pulse rounded bg-slate-100" /></td>)}</tr>)}</tbody> : error ? <tbody><tr><td colSpan={8} className="px-4 py-12 text-center text-sm text-slate-500">Registration records are unavailable. Retry to load the table.</td></tr></tbody> : !payload?.registrations.length ? <tbody><tr><td colSpan={8} className="px-4 py-12 text-center"><div className="mx-auto flex max-w-md flex-col items-center"><span className="grid h-12 w-12 place-items-center rounded-full bg-orange-50 text-orange-600"><ClipboardList aria-hidden="true" size={23} /></span><p className="mt-3 text-sm font-semibold text-slate-700">{filtersActive ? 'No registrations match these filters' : payload?.summary.total ? 'No registrations on this page' : payload?.events.length ? 'No registrations yet' : 'No events to show'}</p><p className="mt-1 text-sm text-slate-500">{filtersActive ? 'Try changing your filters or clear them to see all registrations.' : payload?.events.length ? 'Participant sign-ups will appear here when someone registers for your events.' : 'Create an event first, then participant registrations will appear here.'}</p>{filtersActive && <button type="button" onClick={clearFilters} className="mt-3 text-sm font-bold text-orange-700 underline underline-offset-2">Clear filters</button>}{!filtersActive && !payload?.events.length && <Link href="/organizer/events" className="mt-4 rounded-lg bg-orange-600 px-4 py-2 text-sm font-bold text-white hover:bg-orange-700">Manage events</Link>}</div></td></tr></tbody> : <tbody className="divide-y divide-slate-100">{payload.registrations.map((row) => <tr key={row.id} className="align-middle transition hover:bg-slate-50/70">
          <td className="truncate px-4 py-3 font-semibold leading-5 text-[#0b2348]" title={participantName(row, payload.can_view_pii)}>{payload.can_manage_registrations || payload.can_view_pii ? <Link href={`/organizer/events/${row.event_id}/registrations/${row.id}`} className="rounded-sm hover:text-orange-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-300">{participantName(row, payload.can_view_pii)}</Link> : participantName(row, payload.can_view_pii)}</td>
          <td className="truncate px-4 py-3 text-xs font-medium text-slate-500" title={row.registration_number}>{row.registration_number}</td><td className="truncate whitespace-nowrap px-4 py-3 text-slate-700" title={row.events?.name ?? 'Event unavailable'}>{row.events?.name ?? 'Event unavailable'}</td><td className="truncate px-3 py-3 text-slate-700" title={row.race_categories?.name ?? '—'}>{row.race_categories?.name ?? '—'}</td>
          <td className="px-1 py-3"><span className={`inline-flex max-w-full whitespace-nowrap rounded-full border px-1.5 py-1 text-[10px] font-bold ${paymentTone(row.payment_status)}`}>{paymentLabel(row.payment_status)}</span></td><td className="px-1 py-3"><span className={`inline-flex max-w-full whitespace-nowrap rounded-full border px-1.5 py-1 text-[10px] font-bold ${registrationTone(row.status)}`}>{statusLabel(row.status)}</span></td><td className="whitespace-nowrap px-1 py-3 text-xs text-slate-600">{date(row.created_at)}</td>
          <td className="px-1 py-3 text-center">{payload.can_manage_registrations || payload.can_view_pii ? <Link href={`/organizer/events/${row.event_id}/registrations/${row.id}`} aria-label={`View registration details for ${row.registration_number}`} className="inline-flex min-h-9 items-center whitespace-nowrap text-xs font-bold text-orange-600 hover:text-orange-700 hover:underline focus:outline-none focus-visible:rounded focus-visible:ring-2 focus-visible:ring-orange-300">View →</Link> : <span className="text-xs text-slate-400">Restricted</span>}</td>
        </tr>)}</tbody>}
      </table></div>

      <div className="space-y-3 border-t border-slate-200 p-4 md:hidden">
        {loading && [0, 1, 2].map((row) => <div key={row} className="h-28 animate-pulse rounded-xl bg-slate-100" aria-label="Loading registrations" />)}
        {!loading && !error && !payload?.registrations.length && <div className="px-2 py-8 text-center"><span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-orange-50 text-orange-600"><ClipboardList aria-hidden="true" size={22} /></span><p className="mt-3 text-sm font-semibold text-slate-700">{filtersActive ? 'No registrations match these filters' : payload?.summary.total ? 'No registrations on this page' : payload?.events.length ? 'No registrations yet' : 'No events to show'}</p><p className="mt-1 text-sm text-slate-500">{filtersActive ? 'Try changing your filters or clear them to see all registrations.' : 'Participant sign-ups will appear here when someone registers for your events.'}</p>{filtersActive && <button type="button" onClick={clearFilters} className="mt-3 text-sm font-bold text-orange-700 underline underline-offset-2">Clear filters</button>}</div>}
        {!loading && !error && payload?.registrations.map((row) => <article key={row.id} className="rounded-xl border border-slate-200 p-3">
          <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="break-words font-semibold text-[#0b2348]">{participantName(row, payload.can_view_pii)}</p><p className="mt-1 break-all text-xs text-slate-500">{row.registration_number}</p></div>{payload.can_manage_registrations || payload.can_view_pii ? <Link href={`/organizer/events/${row.event_id}/registrations/${row.id}`} className="shrink-0 text-sm font-bold text-orange-600">View →</Link> : null}</div>
          <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-sm"><div className="col-span-2"><dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Event</dt><dd className="mt-0.5 break-words text-slate-700">{row.events?.name ?? 'Event unavailable'}</dd></div><div><dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Category</dt><dd className="mt-0.5 text-slate-700">{row.race_categories?.name ?? '—'}</dd></div><div><dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Registered</dt><dd className="mt-0.5 text-slate-700">{date(row.created_at)}</dd></div><div><dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Payment</dt><dd className="mt-1"><span className={`inline-flex rounded-full border px-2 py-1 text-[11px] font-bold ${paymentTone(row.payment_status)}`}>{paymentLabel(row.payment_status)}</span></dd></div><div><dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Registration</dt><dd className="mt-1"><span className={`inline-flex rounded-full border px-2 py-1 text-[11px] font-bold ${registrationTone(row.status)}`}>{statusLabel(row.status)}</span></dd></div></dl>
        </article>)}
      </div>

      {total > 0 && <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3"><div className="flex flex-wrap items-center gap-x-4 gap-y-2"><p className="text-xs text-slate-500">Showing {start}–{end} of {total.toLocaleString()}</p><label htmlFor="registration-page-size" className="flex items-center gap-2 text-xs text-slate-600">Rows per page<select id="registration-page-size" value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1); }} className="min-h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm font-medium text-slate-800 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100">{PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}</select></label></div><div className="flex items-center gap-2"><button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1 || loading} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-40">Previous</button><span aria-live="polite" className="px-2 text-sm text-slate-600">Page {page} of {pageCount}</span><button type="button" onClick={() => setPage((current) => Math.min(pageCount, current + 1))} disabled={page >= pageCount || loading} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-40">Next</button></div></footer>}
    </section>
  </main>;
}
