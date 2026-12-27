'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Clock3, MoreHorizontal, Search, X } from 'lucide-react';
import Image from 'next/image';

type AuditRecord = {
  id: string; actorName: string; actorAvatarUrl: string | null; actorRole: string; module: string; moduleKey: string; action: string;
  entityType: string; entityLabel: string; description: string; eventId: string | null; occurredAt: string;
};
type AuditDetail = Omit<AuditRecord, 'moduleKey' | 'eventId'> & {
  eventName: string | null;
  reason: string | null;
  changes: { field: string; previous: string | number | boolean | null; next: string | number | boolean | null }[];
};

const dateTime = (value: string, timeZone: string) => new Intl.DateTimeFormat('en-PH', { timeZone, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
const titleCase = (value: string) => value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
type DateRange = 'all' | 'today' | 'yesterday' | 'last7' | 'last30' | 'custom';
const dateRangeLabels: Record<DateRange, string> = { all: 'All time', today: 'Today', yesterday: 'Yesterday', last7: 'Last 7 days', last30: 'Last 30 days', custom: 'Custom date range' };

function localDate(value: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(value);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export default function AuditHistoryClient({ organizationId, timeZone }: { organizationId: string; timeZone: string }) {
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [actorId, setActorId] = useState('all');
  const [eventId, setEventId] = useState('all');
  const [dateRange, setDateRange] = useState<DateRange>('all');
  const [customDates, setCustomDates] = useState({ from: '', to: '' });
  const [draftDates, setDraftDates] = useState({ from: '', to: '' });
  const [dateMenuOpen, setDateMenuOpen] = useState(false);
  const [datePopoverOpen, setDatePopoverOpen] = useState(false);
  const [rangeBeforeCustom, setRangeBeforeCustom] = useState<DateRange>('all');
  const [page, setPage] = useState(1);
  const [records, setRecords] = useState<AuditRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [events, setEvents] = useState<{ id: string; name: string }[]>([]);
  const [actors, setActors] = useState<{ id: string; name: string; role: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [reloadToken, setReloadToken] = useState(0);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AuditDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [openActionId, setOpenActionId] = useState<string | null>(null);
  const actionMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedSearch(search.trim()), 350);
    return () => window.clearTimeout(timeout);
  }, [search]);

  const filtered = Boolean(search.trim() || actorId !== 'all' || eventId !== 'all' || dateRange !== 'all');
  const pages = Math.max(1, Math.ceil(total / 25));
  const queryString = useMemo(() => {
    const params = new URLSearchParams({ organization_id: organizationId, page: String(page) });
    if (debouncedSearch) params.set('search', debouncedSearch);
    if (actorId !== 'all') params.set('actor', actorId);
    if (eventId !== 'all') params.set('event', eventId);
    if (dateRange !== 'all') params.set('date_range', dateRange);
    if (dateRange === 'custom' && customDates.from && customDates.to) {
      params.set('from', customDates.from);
      params.set('to', customDates.to);
    }
    return params.toString();
  }, [organizationId, page, debouncedSearch, actorId, eventId, dateRange, customDates]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    void fetch(`/api/organizer/audit-history?${queryString}`, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error ?? 'Audit history could not be loaded.');
        setRecords(body.records ?? []); setTotal(body.total ?? 0);
        setEvents(body.events ?? []); setActors(body.actors ?? []);
      })
      .catch((cause) => { if (cause instanceof Error && cause.name === 'AbortError') return; setError(cause instanceof Error ? cause.message : 'Audit history could not be loaded.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [queryString, reloadToken]);

  useEffect(() => {
    if (!selectedId) return;
    const controller = new AbortController();
    setDetail(null); setDetailError(''); setDetailLoading(true);
    const params = new URLSearchParams({ organization_id: organizationId, record: selectedId });
    void fetch(`/api/organizer/audit-history?${params}`, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error ?? 'Activity details could not be loaded.');
        setDetail(body.record);
      })
      .catch((cause) => { if (cause instanceof Error && cause.name === 'AbortError') return; setDetailError(cause instanceof Error ? cause.message : 'Activity details could not be loaded.'); })
      .finally(() => { if (!controller.signal.aborted) setDetailLoading(false); });
    return () => controller.abort();
  }, [organizationId, selectedId]);

  const closeDrawer = useCallback(() => setSelectedId(null), []);
  useEffect(() => {
    if (!openActionId) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !actionMenuRef.current?.contains(event.target)) setOpenActionId(null);
    };
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpenActionId(null); };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => { document.removeEventListener('pointerdown', onPointerDown); document.removeEventListener('keydown', onKeyDown); };
  }, [openActionId]);
  useEffect(() => {
    if (!selectedId) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') closeDrawer(); };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [selectedId, closeDrawer]);

  const clearFilters = () => {
    setSearch(''); setDebouncedSearch(''); setActorId('all'); setEventId('all'); setDateRange('all'); setCustomDates({ from: '', to: '' }); setDateMenuOpen(false); setDatePopoverOpen(false); setPage(1);
  };
  const changeFilter = (setter: (value: string) => void) => (value: string) => { setter(value); setPage(1); };
  const selectDateRange = (value: DateRange) => {
    setDateMenuOpen(false);
    if (value === 'custom') {
      setRangeBeforeCustom(dateRange);
      const today = localDate(new Date(), timeZone);
      setDraftDates(customDates.from && customDates.to ? customDates : { from: today, to: today });
      setDatePopoverOpen(true);
      return;
    }
    setDateRange(value);
    setDatePopoverOpen(false);
    setPage(1);
  };
  const cancelCustomRange = () => { setDateRange(rangeBeforeCustom); setDatePopoverOpen(false); };
  const applyCustomRange = () => {
    if (!draftDates.from || !draftDates.to || draftDates.from > draftDates.to) return;
    setCustomDates(draftDates); setDateRange('custom'); setDatePopoverOpen(false); setPage(1);
  };

  return <>
    <section aria-label="Audit history" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <header className="border-b border-slate-200 px-5 py-4 sm:px-6">
        <h2 className="text-lg font-bold text-[#0b2348]">Audit History</h2>
        <p className="mt-1 text-sm text-slate-600">Monitor team activities and changes across your organization.</p>
      </header>
      <div className="flex flex-wrap items-center gap-2.5 border-b border-slate-200 bg-slate-50/70 p-4">
        <label className="relative min-w-[220px] flex-1 basis-56"><span className="sr-only">Search activities</span><Search aria-hidden="true" size={16} className="pointer-events-none absolute left-3 top-3 text-slate-400"/><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search activities..." className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-800 placeholder:text-slate-400 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100"/></label>
        <label><span className="sr-only">Staff member</span><select aria-label="Staff member" value={actorId} onChange={(event) => changeFilter(setActorId)(event.target.value)} className="h-10 min-w-40 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100"><option value="all">All members</option><option value="owner">Organizer Owner</option>{actors.filter((actor) => actor.role !== 'owner').map((actor) => <option key={actor.id} value={actor.id}>{actor.name}</option>)}<option value="system">System</option></select></label>
        <label><span className="sr-only">Event</span><select aria-label="Event" value={eventId} onChange={(event) => changeFilter(setEventId)(event.target.value)} className="h-10 min-w-40 max-w-56 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100"><option value="all">All events</option><option value="organization">Organization activities</option>{events.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <div className="relative">
          <button type="button" aria-label="Date range" aria-expanded={dateMenuOpen || datePopoverOpen} onClick={() => { setDatePopoverOpen(false); setDateMenuOpen((open) => !open); }} className="inline-flex h-10 min-w-40 items-center justify-between gap-3 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-100">{dateRange === 'custom' && customDates.from && customDates.to ? `${customDates.from} – ${customDates.to}` : dateRangeLabels[dateRange]}<ChevronDown size={15} aria-hidden="true" className="shrink-0 text-slate-500"/></button>
          {dateMenuOpen && <div className="absolute right-0 top-12 z-30 w-48 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">{(Object.keys(dateRangeLabels) as DateRange[]).map((value) => <button key={value} type="button" onClick={() => selectDateRange(value)} className={`block w-full rounded-lg px-3 py-2 text-left text-sm ${dateRange === value ? 'bg-orange-50 font-semibold text-orange-800' : 'text-slate-700 hover:bg-slate-50'}`}>{dateRangeLabels[value]}</button>)}</div>}
          {datePopoverOpen && <div className="absolute right-0 top-12 z-40 w-[min(20rem,calc(100vw-2rem))] rounded-xl border border-slate-200 bg-white p-4 shadow-xl" role="dialog" aria-label="Custom date range">
            <div className="flex items-center gap-2 text-sm font-bold text-[#0b2348]"><CalendarDays size={16} aria-hidden="true"/>Custom date range</div>
            <p className="mt-1 text-xs text-slate-500">{draftDates.from && draftDates.to ? `${draftDates.from} – ${draftDates.to}` : 'Choose a start and end date'}</p>
            <div className="mt-3 grid grid-cols-2 gap-2"><label className="text-xs font-semibold text-slate-600">Start date<input aria-label="Custom range start date" type="date" value={draftDates.from} max={draftDates.to || undefined} onChange={(event) => setDraftDates((dates) => ({ ...dates, from: event.target.value }))} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-2 text-sm text-slate-800 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100"/></label><label className="text-xs font-semibold text-slate-600">End date<input aria-label="Custom range end date" type="date" value={draftDates.to} min={draftDates.from || undefined} onChange={(event) => setDraftDates((dates) => ({ ...dates, to: event.target.value }))} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-2 text-sm text-slate-800 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100"/></label></div>
            {draftDates.from && draftDates.to && draftDates.from > draftDates.to && <p role="alert" className="mt-2 text-xs text-red-700">Start date must be on or before end date.</p>}
            <div className="mt-4 flex justify-end gap-2 border-t border-slate-100 pt-3"><button type="button" onClick={cancelCustomRange} className="h-9 rounded-lg px-3 text-sm font-semibold text-slate-600 hover:bg-slate-50">Cancel</button><button type="button" disabled={!draftDates.from || !draftDates.to || draftDates.from > draftDates.to} onClick={applyCustomRange} className="h-9 rounded-lg bg-orange-600 px-3 text-sm font-bold text-white hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-50">Apply</button></div>
          </div>}
        </div>
        {filtered && <button type="button" onClick={clearFilters} className="h-10 px-2 text-sm font-medium text-slate-500 underline decoration-slate-300 underline-offset-2 hover:text-slate-800">Reset filters</button>}
      </div>
      {error ? <div role="alert" className="p-10 text-center text-sm text-red-700">{error}<button type="button" onClick={() => setReloadToken((value) => value + 1)} className="ml-2 font-bold underline">Retry</button></div> : <>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-sm">
            <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3.5">Performed By</th><th className="px-4 py-3.5">Activity</th><th className="px-4 py-3.5">Module</th><th className="px-4 py-3.5">Event</th><th className="w-[11rem] px-2 py-3.5">Date &amp; Time</th><th className="w-[5.5rem] px-2 py-3.5 text-right">Actions</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{loading ? Array.from({ length: 6 }, (_, index) => <tr key={index}>{Array.from({ length: 6 }, (_, cell) => <td key={cell} className="px-4 py-4"><span className="block h-4 animate-pulse rounded bg-slate-100"/></td>)}</tr>) : records.map((record) => <tr key={record.id} className="hover:bg-slate-50/70">
              <td className="px-4 py-3.5"><div className="flex items-center gap-3">{record.actorAvatarUrl ? <Image src={record.actorAvatarUrl} alt={`${record.actorName} profile`} width={36} height={36} unoptimized className="h-9 w-9 shrink-0 rounded-full border border-slate-200 object-cover" /> : <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-orange-50 text-sm font-extrabold text-orange-700">{record.actorName.slice(0, 1).toUpperCase()}</span>}<span className="min-w-0"><span className="block truncate font-semibold text-[#0b2348]">{record.actorName}</span><span className="block text-xs text-slate-500">{record.actorRole}</span></span></div></td>
              <td className="max-w-72 px-4 py-3.5"><span className="block truncate font-medium text-slate-800" title={record.description}>{record.description}</span>{record.entityLabel && <span className="mt-1 block truncate text-xs text-slate-500">{record.entityLabel}</span>}</td>
              <td className="whitespace-nowrap px-4 py-3.5 text-slate-600">{record.module}</td>
              <td className="max-w-52 px-4 py-3.5 text-sm font-medium leading-5 text-slate-700"><span title={record.eventId ? events.find((event) => event.id === record.eventId)?.name ?? 'Archived event' : 'Organization'} className="line-clamp-2 break-words">{record.eventId ? events.find((event) => event.id === record.eventId)?.name ?? 'Archived event' : 'Organization'}</span></td>
              <td className="whitespace-nowrap px-2 py-3.5 text-slate-600">{dateTime(record.occurredAt, timeZone)}</td>
              <td className="w-[5.5rem] px-2 py-3.5 text-right"><div ref={openActionId === record.id ? actionMenuRef : undefined} className="relative inline-block text-left"><button type="button" aria-label={`Actions for ${record.description}`} aria-haspopup="menu" aria-expanded={openActionId === record.id} onClick={() => setOpenActionId(current => current === record.id ? null : record.id)} className="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:border-orange-300 hover:bg-orange-50 hover:text-[#0b2348]"><MoreHorizontal size={20} aria-hidden="true"/></button>{openActionId === record.id && <div role="menu" className="absolute right-0 top-10 z-30 min-w-40 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl"><button type="button" role="menuitem" onClick={() => { setOpenActionId(null); setSelectedId(record.id); }} className="block w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-700 hover:bg-slate-50">View details</button></div>}</div></td>
            </tr>)}</tbody>
          </table>
          {!loading && records.length === 0 && <div className="px-5 py-14 text-center"><span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-orange-50 text-orange-600"><CalendarDays size={22} aria-hidden="true"/></span><h3 className="mt-3 text-sm font-semibold text-slate-800">{filtered ? 'No activities match your filters' : 'No audit activity yet'}</h3><p className="mt-1 text-sm text-slate-500">{filtered ? 'Try adjusting your search or filters.' : 'Team changes and operational activity will appear here.'}</p>{filtered && <button type="button" onClick={clearFilters} className="mt-3 text-sm font-bold text-orange-700 underline">Clear filters</button>}</div>}
        </div>
        {!loading && total > 0 && <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-sm text-slate-600"><span>Showing {(page - 1) * 25 + 1}–{Math.min(page * 25, total)} of {total.toLocaleString()} activities</span><div className="flex items-center gap-2"><button type="button" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page <= 1} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 px-3 disabled:cursor-not-allowed disabled:opacity-40"><ChevronLeft size={15} aria-hidden="true"/>Previous</button><span className="px-2">Page {page} of {pages}</span><button type="button" onClick={() => setPage((value) => Math.min(pages, value + 1))} disabled={page >= pages} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 px-3 disabled:cursor-not-allowed disabled:opacity-40">Next<ChevronRight size={15} aria-hidden="true"/></button></div></footer>}
      </>}
    </section>

    {selectedId && <div role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeDrawer(); }} className="fixed inset-0 z-[80] bg-slate-950/35">
      <aside role="dialog" aria-modal="true" aria-labelledby="audit-detail-title" className="absolute inset-y-0 right-0 flex w-full max-w-xl flex-col overflow-y-auto border-l border-slate-200 bg-white shadow-2xl">
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-6"><div><p className="text-xs font-extrabold uppercase tracking-[0.16em] text-orange-600">Activity details</p><h2 id="audit-detail-title" className="mt-1 text-xl font-bold text-[#0b2348]">{detail?.description ?? 'Loading activity'}</h2></div><button type="button" onClick={closeDrawer} aria-label="Close details" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"><X size={19}/></button></header>
        <div className="space-y-6 p-5 sm:p-6">
          {detailLoading && <div aria-label="Loading activity details" className="space-y-3">{[0, 1, 2, 3].map((item) => <div key={item} className="h-14 animate-pulse rounded-lg bg-slate-100" />)}</div>}
          {detailError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{detailError}</p>}
          {detail && <>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-4 text-sm"><div><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Performed by</dt><dd className="mt-2 flex items-center gap-2 font-semibold text-slate-800">{detail.actorAvatarUrl ? <Image src={detail.actorAvatarUrl} alt={`${detail.actorName} profile`} width={32} height={32} unoptimized className="h-8 w-8 shrink-0 rounded-full border border-slate-200 object-cover" /> : <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-orange-50 text-xs font-extrabold text-orange-700">{detail.actorName.slice(0, 1).toUpperCase()}</span>}{detail.actorName}</dd><dd className="text-xs text-slate-500">{detail.actorRole} at the time</dd></div><div><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Module</dt><dd className="mt-1 font-semibold text-slate-800">{detail.module}</dd></div><div><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Event</dt><dd className="mt-1 text-slate-700">{detail.eventName ?? '—'}</dd></div><div><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Affected record</dt><dd className="mt-1 capitalize text-slate-700">{detail.entityLabel}</dd></div><div><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Action type</dt><dd className="mt-1 text-slate-700">{titleCase(detail.action)}</dd></div><div><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Date &amp; time</dt><dd className="mt-1 inline-flex items-center gap-1.5 text-slate-700"><Clock3 size={14} aria-hidden="true"/>{dateTime(detail.occurredAt, timeZone)}</dd></div></dl>
            {detail.reason && <section><h3 className="text-sm font-bold text-[#0b2348]">Reason for change</h3><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-600">{detail.reason}</p></section>}
            <section><h3 className="border-b border-slate-200 pb-2 text-sm font-bold text-[#0b2348]">Changes</h3>{detail.changes.length ? <dl className="divide-y divide-slate-100">{detail.changes.map((change) => <div key={change.field} className="grid gap-2 py-3 sm:grid-cols-[130px_1fr_1fr]"><dt className="text-sm font-semibold text-slate-700">{change.field}</dt><dd className="min-w-0"><span className="block text-[10px] font-bold uppercase tracking-wide text-slate-400">Previous</span><span className="break-words text-sm text-slate-600">{change.previous === null ? '—' : String(change.previous)}</span></dd><dd className="min-w-0"><span className="block text-[10px] font-bold uppercase tracking-wide text-slate-400">New</span><span className="break-words text-sm text-slate-800">{change.next === null ? '—' : String(change.next)}</span></dd></div>)}</dl> : <p className="py-4 text-sm text-slate-500">No field-level changes were recorded for this activity.</p>}</section>
          </>}
        </div>
      </aside>
    </div>}
  </>;
}
