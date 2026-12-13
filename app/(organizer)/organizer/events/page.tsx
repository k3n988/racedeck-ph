'use client';

import { ToastFeedback } from '@/components/toast-feedback';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { MoreHorizontal } from 'lucide-react';
import { createPortal } from 'react-dom';

type EventRow = {
  id: string;
  name: string;
  logo_url: string | null;
  banner_url: string | null;
  event_date: string;
  venue: string | null;
  address: string | null;
  lifecycle_status: string;
  review_status: string;
  registration_availability: string;
  registration_opens_at: string | null;
  registration_closes_at: string | null;
  registrations_count: number;
  confirmed_count: number;
  capacity: number | null;
  gross_sales: number;
};

const PAGE_SIZES = [10, 20, 50] as const;
const columns = ['Event', 'Date & Location', 'Status', 'Registration', 'Participants', 'Gross Sales', 'Actions'];
const money = (value: number) => new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value) || 0);
const label = (value: string) => value.replaceAll('_', ' ');
const manilaDate = (value: string) => new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(value));

function availabilityNote(event: EventRow) {
  if (event.registration_availability === 'not_yet_open' && event.registration_opens_at) return `Opens ${manilaDate(event.registration_opens_at)}`;
  if (event.registration_availability === 'closed' && event.registration_closes_at && Date.now() >= Date.parse(event.registration_closes_at)) return `Closed ${manilaDate(event.registration_closes_at)}`;
  if (event.registration_availability === 'open' && event.registration_closes_at) return `Closes ${manilaDate(event.registration_closes_at)}`;
  return null;
}

function mergedStatus(event: EventRow) {
  if (event.review_status === 'pending_review') return 'pending_review';
  if (event.review_status === 'needs_changes') return 'needs changes';
  if (event.review_status === 'rejected') return 'rejected';
  if (event.review_status === 'approved' && event.lifecycle_status === 'draft') return 'approved';
  return event.lifecycle_status;
}

function Badge({ value }: { value: string }) {
  const normalized = value.toLocaleLowerCase().replaceAll(' ', '_');
  const tone = ['published', 'ongoing', 'open'].includes(normalized)
    ? 'bg-emerald-100 text-emerald-800'
    : ['approved'].includes(normalized)
      ? 'bg-blue-100 text-blue-700'
      : ['cancelled', 'rejected'].includes(normalized)
        ? 'bg-red-100 text-red-700'
        : ['pending_review', 'needs_changes', 'paused', 'sold_out', 'closing_soon'].includes(normalized)
          ? 'bg-orange-100 text-orange-800'
          : 'bg-slate-100 text-slate-800';
  const text = normalized === 'pending_review' ? 'Pending Review'
    : normalized === 'needs_changes' ? 'Needs Changes'
      : normalized === 'sold_out' ? 'Sold Out'
        : normalized === 'closing_soon' ? 'Closing Soon'
          : label(value);
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold capitalize ${tone}`}>{text}</span>;
}

function EmptyRow({ filtered }: { filtered: boolean }) {
  return <tr><td colSpan={columns.length} className="p-14 text-center"><div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-orange-50 text-2xl text-orange-600" aria-hidden="true">🏁</div><h2 className="mt-4 font-bold text-[#071b41]">{filtered ? 'No matching events' : 'No events yet'}</h2><p className="mt-1 text-sm text-slate-500">{filtered ? 'Try changing or clearing the event filters.' : 'Create your first race event to start building your event workspace.'}</p></td></tr>;
}

export default function OrganizerEventsPage() {
  const searchParams = useSearchParams();
  const [events, setEvents] = useState<EventRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(PAGE_SIZES[0]);
  const [openMenuEvent, setOpenMenuEvent] = useState<EventRow | null>(null);
  const [menuPosition, setMenuPosition] = useState<{ top: number; left: number } | null>(null);
  const menuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const deletedEventIds = useRef(new Set<string>());
  const loadSequence = useRef(0);
  const search = searchParams.get('search') ?? '';
  const lifecycleStatus = searchParams.get('lifecycle_status') ?? '';
  const eventId = searchParams.get('eventId') ?? '';
  const from = searchParams.get('from') ?? '';
  const to = searchParams.get('to') ?? '';
  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current;
    setLoading(true);
    setLoadError('');
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    try {
      const query = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
      if (search) query.set('search', search);
      if (lifecycleStatus) query.set('lifecycle_status', lifecycleStatus);
      if (eventId) query.set('eventId', eventId);
      if (from) query.set('from', from);
      if (to) query.set('to', to);
      const response = await fetch(`/api/organizer/events?${query.toString()}`, { cache: 'no-store', signal: controller.signal });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? 'Events could not be loaded.');
      if (loadSequence.current !== sequence) return;
      setEvents(Array.isArray(body.events) ? (body.events as EventRow[]).filter((event) => !deletedEventIds.current.has(event.id)) : []);
      setTotal(Number(body.total ?? 0));
    } catch (error) {
      if (loadSequence.current === sequence) {
        setEvents([]);
        setTotal(0);
        setLoadError(error instanceof DOMException && error.name === 'AbortError' ? 'Events request timed out. Check the dev server and Supabase connection, then retry.' : error instanceof Error ? error.message : 'Events could not be loaded.');
      }
    } finally {
      window.clearTimeout(timeout);
      if (loadSequence.current === sequence) setLoading(false);
    }
  }, [eventId, from, lifecycleStatus, page, pageSize, search, to]);

  useEffect(() => { setPage(1); }, [search, lifecycleStatus, eventId, from, to, pageSize]);
  useEffect(() => { void load(); return () => { loadSequence.current += 1; }; }, [load]);
  useEffect(() => { if (page > pageCount) setPage(pageCount); }, [page, pageCount]);

  const updateMenuPosition = useCallback(() => {
    const trigger = menuTriggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const menuHeight = 116;
    const menuWidth = 144;
    const top = rect.bottom + menuHeight + 8 <= window.innerHeight
      ? rect.bottom + 4
      : Math.max(8, rect.top - menuHeight - 4);
    const left = Math.max(8, Math.min(window.innerWidth - menuWidth - 8, rect.right - menuWidth));
    setMenuPosition({ top, left });
  }, []);

  useEffect(() => {
    if (!openMenuEvent) return;
    updateMenuPosition();
    const closeOnOutsideClick = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && !menuRef.current?.contains(target) && !menuTriggerRef.current?.contains(target)) setOpenMenuEvent(null);
    };
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpenMenuEvent(null); };
    window.addEventListener('resize', updateMenuPosition);
    window.addEventListener('scroll', updateMenuPosition, true);
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('resize', updateMenuPosition);
      window.removeEventListener('scroll', updateMenuPosition, true);
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [openMenuEvent, updateMenuPosition]);

  async function deleteEvent(id: string, eventName: string) {
    if (!window.confirm(`Delete "${eventName}"? This cannot be undone.`)) return;
    setBusy(true);
    setDeleteError('');
    setNotice('');
    try {
      const response = await fetch(`/api/organizer/events/${id}`, { method: 'DELETE' });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        setDeleteError(body.error ?? 'Event could not be deleted.');
        return;
      }
      deletedEventIds.current.add(id);
      setNotice(`${eventName} was deleted.`);
      await load();
    } catch {
      setDeleteError('Event could not be deleted. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  const hasError = Boolean(loadError && events.length === 0);
  const feedback = deleteError || loadError || notice;
  const retryLoad = loadError && !deleteError;
  const firstRow = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const lastRow = Math.min(page * pageSize, total);

  return <main className="w-full max-w-none space-y-6 bg-[#f5f7fa] p-5 sm:p-7">
    {feedback && <ToastFeedback message={feedback} tone="auto">{retryLoad ? <div className="flex flex-wrap items-center justify-between gap-3"><span>{feedback}</span><button type="button" onClick={() => void load()} className="shrink-0 font-semibold underline underline-offset-2">Retry loading events</button></div> : undefined}</ToastFeedback>}
    <div className="w-full overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
      <table className="w-full min-w-[1060px] text-left text-sm">
        <thead className="border-b border-slate-200 bg-slate-50"><tr>{columns.map((column) => <th key={column} className="p-3 text-xs font-bold uppercase tracking-wide text-slate-500">{column}</th>)}</tr></thead>
        {loading && events.length === 0 ? <tbody>{[0, 1].map((row) => <tr key={row}>{columns.map((column) => <td key={column} className="p-4"><div className="h-4 animate-pulse rounded bg-slate-200" /></td>)}</tr>)}</tbody> : hasError ? <tbody /> : events.length === 0 ? <tbody><EmptyRow filtered={Boolean(search || lifecycleStatus || eventId || from || to)} /></tbody> : <tbody className="divide-y divide-slate-100">
          {events.map((event) => {
            const participants = event.confirmed_count.toLocaleString();
            const capacityLabel = event.capacity == null ? 'Unlimited' : event.capacity.toLocaleString();
            const fill = event.capacity != null && event.capacity > 0 ? Math.min(100, Math.round((event.confirmed_count / event.capacity) * 100)) : 0;
            return <tr key={event.id}>
              <td className="p-3">
                <div className="flex min-w-0 items-center gap-3">
                  {event.logo_url ? <img src={event.logo_url} alt="" className="h-10 w-10 shrink-0 rounded-lg border border-slate-200 bg-white object-contain" /> : <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-orange-50 text-sm font-black text-orange-600">{event.name.trim().charAt(0).toLocaleUpperCase() || 'E'}</span>}
                  <span className="min-w-0 font-bold text-[#071b41]">{event.name}</span>
                </div>
              </td>
              <td className="p-3"><p>{manilaDate(event.event_date)}</p><p className="max-w-40 truncate text-xs text-slate-500">{event.venue ?? event.address ?? 'Location to be announced'}</p></td>
              <td className="p-3"><Badge value={mergedStatus(event)} /></td>
              <td className="p-3"><Badge value={event.registration_availability} />{availabilityNote(event) && <p className="mt-1 text-[11px] text-slate-500">{availabilityNote(event)}</p>}</td>
              <td className="p-3"><p className="whitespace-nowrap font-semibold tabular-nums text-slate-800">{event.capacity == null ? `${participants} registered` : `${participants} / ${capacityLabel}`}</p>{event.capacity != null && <div className="mt-1 h-1.5 w-20 rounded-full bg-slate-200"><div className="h-1.5 rounded-full bg-orange-500" style={{ width: `${fill}%` }} /></div>}{event.registrations_count > 0 && <p className="mt-1 text-[11px] text-slate-500">{event.registrations_count.toLocaleString()} registrations</p>}</td>
              <td className="p-3 font-bold text-[#071b41]">{money(event.gross_sales)}</td>
              <td className="p-3 text-right"><button ref={openMenuEvent?.id === event.id ? menuTriggerRef : undefined} type="button" aria-label={`Actions for ${event.name}`} aria-haspopup="menu" aria-expanded={openMenuEvent?.id === event.id} onClick={(clickEvent) => { if (openMenuEvent?.id === event.id) { setOpenMenuEvent(null); return; } menuTriggerRef.current = clickEvent.currentTarget; setOpenMenuEvent(event); updateMenuPosition(); }} className="grid h-9 w-9 place-items-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:border-orange-300 hover:bg-orange-50 focus:outline-none focus:ring-2 focus:ring-orange-200"><MoreHorizontal size={18} aria-hidden="true" /></button></td>
            </tr>;
          })}
        </tbody>}
      </table>
      {total > 0 && <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-4"><p>Showing {firstRow}–{lastRow} of {total.toLocaleString()} events</p><label className="flex items-center gap-2">Rows<select aria-label="Rows per page" value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1); }} className="min-h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-700">{PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}</select></label></div>
        <div className="flex items-center gap-2"><button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1 || loading} className="min-h-9 rounded-lg border border-slate-300 px-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-40">Previous</button><span aria-live="polite" className="px-2 text-sm">Page {page} of {pageCount}</span><button type="button" onClick={() => setPage((current) => Math.min(pageCount, current + 1))} disabled={page >= pageCount || loading} className="min-h-9 rounded-lg border border-slate-300 px-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-40">Next</button></div>
      </footer>}
    </div>
    {openMenuEvent && menuPosition && typeof document !== 'undefined' && createPortal(<div ref={menuRef} role="menu" aria-label={`Actions for ${openMenuEvent.name}`} style={{ top: menuPosition.top, left: menuPosition.left, width: 144 }} className="fixed z-[100] overflow-hidden rounded-lg border border-slate-200 bg-white py-1 text-left shadow-xl">
      <Link role="menuitem" href={`/organizer/events/${openMenuEvent.id}/preview`} onClick={() => setOpenMenuEvent(null)} className="block px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus:bg-slate-50 focus:outline-none">Preview</Link>
      <Link role="menuitem" href={`/organizer/events/${openMenuEvent.id}`} onClick={() => setOpenMenuEvent(null)} className="block px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus:bg-slate-50 focus:outline-none">Manage</Link>
      <button role="menuitem" type="button" disabled={busy} onClick={() => { const event = openMenuEvent; setOpenMenuEvent(null); void deleteEvent(event.id, event.name); }} className="block w-full px-3 py-2 text-left text-sm font-medium text-red-700 hover:bg-red-50 focus:bg-red-50 focus:outline-none disabled:opacity-50">Delete</button>
    </div>, document.body)}
  </main>;
}
