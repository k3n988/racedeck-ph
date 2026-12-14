import Link from 'next/link';
import Image from 'next/image';
import { redirect } from 'next/navigation';
import { CalendarDays } from 'lucide-react';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireInternalRoleManagement } from '@/lib/auth/rbac';
import { AdminPage, AdminPagination, DataTable, StatCard, StatusBadge } from '@/components/admin/admin-ui';
import EventFilters from './event-filters';

export const dynamic = 'force-dynamic';
const PAGE_SIZE = 20;
const PAGE_SIZES = [20, 50, 100] as const;

const EVENT_FILTERS = ['all', 'review:not_submitted', 'review:pending_review', 'review:needs_changes', 'review:approved', 'review:rejected', 'lifecycle:draft', 'lifecycle:published', 'lifecycle:ongoing', 'lifecycle:completed', 'lifecycle:cancelled', 'lifecycle:archived'] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SORT_OPTIONS = ['updated_desc', 'date_asc', 'date_desc', 'name_asc'] as const;
const isDateOnly = (value: string | undefined): value is string => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

export default async function AdminEventsPage({ searchParams }: { searchParams?: { review?: string; status?: string; q?: string; event?: string; from?: string; to?: string; sort?: string; page?: string; rows?: string } }) {
  await requireInternalRoleManagement();
  const db = createAdminClient();
  const statusFilter = EVENT_FILTERS.find((value) => value === searchParams?.status) ?? 'all';
  const eventId = UUID.test(searchParams?.event ?? '') ? searchParams!.event! : '';
  const pendingOnly = searchParams?.review === 'pending_review' && statusFilter === 'all';
  const search = (searchParams?.q ?? '').trim().slice(0, 100);
  const safeSearch = search.replace(/[^\w\s@&'+\-]/g, ' ').replace(/\s+/g, ' ').trim();
  const organizationSearch = search && safeSearch
    ? await db.from('organizations').select('id').ilike('name', `%${safeSearch}%`).limit(1000)
    : { data: [], error: null, count: null, status: 200, statusText: 'OK' };
  if (organizationSearch.error) {
    console.error('[Admin event listing] Organizer search failed', { code: organizationSearch.error.code, message: organizationSearch.error.message });
    return <AdminPage eyebrow="Platform / Management" title="Events" description="" compactTop compactSections><p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">Organizer search is temporarily unavailable. Clear the search or try again.</p></AdminPage>;
  }
  const matchingOrganizationIds = (organizationSearch.data ?? []).map((organization) => organization.id);
  const searchFilter = safeSearch && matchingOrganizationIds.length
    ? `name.ilike.%${safeSearch}%,organization_id.in.(${matchingOrganizationIds.join(',')})`
    : null;
  const fromDate = isDateOnly(searchParams?.from) ? searchParams.from : '';
  const toDate = isDateOnly(searchParams?.to) ? searchParams.to : '';
  const sort = SORT_OPTIONS.find((value) => value === searchParams?.sort) ?? 'updated_desc';
  const page = Math.max(1, Number.parseInt(searchParams?.page ?? '1', 10) || 1);
  const requestedPageSize = Number(searchParams?.rows);
  const pageSize = PAGE_SIZES.includes(requestedPageSize as typeof PAGE_SIZES[number]) ? requestedPageSize : PAGE_SIZE;
  let query = db.from('events')
    .select('id,name,logo_url,event_date,venue,address,lifecycle_status,review_status,registration_availability,updated_at,organizations!inner(name)', { count: 'exact' })
    .is('admin_removed_at', null);
  if (eventId) query = query.eq('id', eventId);
  if (pendingOnly) query = query.eq('review_status', 'pending_review');
  if (statusFilter.startsWith('review:')) query = query.eq('review_status', statusFilter.slice('review:'.length) as 'pending_review');
  if (statusFilter.startsWith('lifecycle:')) query = query.eq('lifecycle_status', statusFilter.slice('lifecycle:'.length) as 'draft');
  if (fromDate) query = query.gte('event_date', fromDate);
  if (toDate) query = query.lte('event_date', toDate);
  if (search) {
    if (safeSearch && searchFilter) query = query.or(searchFilter);
    else if (safeSearch) query = query.ilike('name', `%${safeSearch}%`);
    else query = query.eq('name', '');
  }
  if (sort === 'date_asc') query = query.order('event_date', { ascending: true });
  else if (sort === 'date_desc') query = query.order('event_date', { ascending: false });
  else if (sort === 'name_asc') query = query.order('name', { ascending: true });
  else query = query.order('updated_at', { ascending: false });
  const makeScopedCountQuery = () => {
    let countQuery = db.from('events')
      .select('id,organizations!inner(name)', { count: 'exact', head: true })
      .is('admin_removed_at', null);
    if (eventId) countQuery = countQuery.eq('id', eventId);
    if (fromDate) countQuery = countQuery.gte('event_date', fromDate);
    if (toDate) countQuery = countQuery.lte('event_date', toDate);
    if (search) {
      if (safeSearch && searchFilter) countQuery = countQuery.or(searchFilter);
      else if (safeSearch) countQuery = countQuery.ilike('name', `%${safeSearch}%`);
      else countQuery = countQuery.eq('name', '');
    }
    return countQuery;
  };
  const [listing, totalCount, pendingCount, publicCount, needsChangesCount, eventOptions] = await Promise.all([
    query.range((page - 1) * pageSize, page * pageSize - 1),
    makeScopedCountQuery(),
    makeScopedCountQuery().eq('review_status', 'pending_review'),
    makeScopedCountQuery().in('lifecycle_status', ['published', 'ongoing']).eq('review_status', 'approved'),
    makeScopedCountQuery().eq('review_status', 'needs_changes'),
    db.from('events').select('id,name').is('admin_removed_at', null).order('event_date', { ascending: false }),
  ]);
  const rows = listing.data ?? [];
  const total = listing.count ?? 0;
  const urlFor = (nextPage: number) => {
    const params = new URLSearchParams();
    if (pendingOnly) params.set('review', 'pending_review');
    if (eventId) params.set('event', eventId);
    if (statusFilter !== 'all') params.set('status', statusFilter);
    if (search) params.set('q', search);
    if (fromDate) params.set('from', fromDate);
    if (toDate) params.set('to', toDate);
    if (sort !== 'updated_desc') params.set('sort', sort);
    if (pageSize !== PAGE_SIZE) params.set('rows', String(pageSize));
    if (nextPage > 1) params.set('page', String(nextPage));
    const queryString = params.toString();
    return `/admin/events${queryString ? `?${queryString}` : ''}`;
  };
  if (!listing.error && total > 0 && page > Math.ceil(total / pageSize)) redirect(urlFor(Math.ceil(total / pageSize)));
  if (!listing.error && total === 0 && page > 1) redirect(urlFor(1));
  const pageSizeControl = <form method="get" className="flex items-center gap-2">{pendingOnly && <input type="hidden" name="review" value="pending_review" />}<input type="hidden" name="status" value={statusFilter} />{eventId && <input type="hidden" name="event" value={eventId} />}{search && <input type="hidden" name="q" value={search} />}{fromDate && <input type="hidden" name="from" value={fromDate} />}{toDate && <input type="hidden" name="to" value={toDate} />}{sort !== 'updated_desc' && <input type="hidden" name="sort" value={sort} />}<label htmlFor="event-page-size" className="text-slate-600">Rows</label><select id="event-page-size" name="rows" defaultValue={pageSize} className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-700 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100">{PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}</select><button type="submit" className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:border-orange-400">Apply</button></form>;
  const pagination = !listing.error ? <AdminPagination page={page} total={total} pageSize={pageSize} urlFor={urlFor} label="events" ariaLabel="Event pages" pageSizeControl={pageSizeControl} /> : null;

  return <AdminPage eyebrow="Platform / Management" title="Events" description="" compactTop compactSections>
    <EventFilters pendingOnly={pendingOnly} statusFilter={statusFilter} search={search} events={eventOptions.data ?? []} eventId={eventId} fromDate={fromDate} toDate={toDate} sort={sort} />
    <section aria-label="Event summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard label="All events" value={totalCount.error ? '—' : (totalCount.count ?? 0).toLocaleString()} detail="Event records" />
      <StatCard label="Awaiting review" value={pendingCount.error ? '—' : (pendingCount.count ?? 0).toLocaleString()} detail="Submitted by organizers" />
      <StatCard label="Published / ongoing" value={publicCount.error ? '—' : (publicCount.count ?? 0).toLocaleString()} detail="Approved and visible" />
      <StatCard label="Needs changes" value={needsChangesCount.error ? '—' : (needsChangesCount.count ?? 0).toLocaleString()} detail="Waiting for organizer updates" />
    </section>
    {listing.error ? <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">Events could not be loaded. Refresh this page to try again.</p> : <DataTable headers={['#', 'Event', 'Organizer', 'Venue / location', 'Event date', 'Review status', 'Event status', 'Action']} footer={pagination}>
      {rows.length ? rows.map((event, index) => <tr key={event.id} className="align-middle hover:bg-slate-50">
        <td className="whitespace-nowrap px-4 py-3 text-xs font-semibold text-slate-500">{(page - 1) * pageSize + index + 1}</td>
        <td className="min-w-56 max-w-72 px-4 py-3"><Link href={`/admin/events/${event.id}`} className="flex min-w-0 items-center gap-3 font-bold text-[#071b41] hover:text-orange-700"><span className="relative grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50">{event.logo_url && /^https?:\/\//i.test(event.logo_url) ? <Image src={event.logo_url} alt="" fill unoptimized sizes="48px" className="object-contain p-1" /> : <CalendarDays size={20} className="text-slate-400" aria-hidden="true" />}</span><span className="min-w-0 truncate">{event.name}</span></Link></td>
        <td className="max-w-48 px-4 py-3 text-slate-700">{event.organizations?.name ?? 'Organizer unavailable'}</td>
        <td className="max-w-56 px-4 py-3 text-slate-600">{event.venue ?? event.address ?? 'Location to be announced'}</td>
        <td className="whitespace-nowrap px-4 py-3 text-sm text-slate-600">{new Date(event.event_date).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila' })}</td>
        <td className="px-4 py-3"><StatusBadge value={event.review_status} /></td>
        <td className="px-4 py-3"><StatusBadge value={event.lifecycle_status} /></td>
        <td className="whitespace-nowrap px-4 py-3"><Link href={`/admin/events/${event.id}`} className="font-bold text-orange-600 hover:underline">{event.review_status === 'pending_review' ? 'Review' : 'View'} &rarr;</Link></td>
      </tr>) : <tr><td colSpan={8} className="px-4 py-10 text-center"><div className="mx-auto flex max-w-md flex-col items-center"><span className="grid h-12 w-12 place-items-center rounded-full bg-slate-100 text-slate-500"><CalendarDays size={23} aria-hidden="true" /></span><p className="mt-3 font-bold text-[#071b41]">{search ? 'No events match this search' : pendingOnly ? 'Review queue is clear' : statusFilter !== 'all' ? 'No events match this status' : 'No events yet'}</p><p className="mt-1 text-sm text-slate-500">{search ? 'Try another event name.' : pendingOnly ? 'New organizer submissions will appear here.' : statusFilter !== 'all' ? 'Choose another event status or clear the filters.' : 'Events will appear when organizers create them.'}</p>{(search || statusFilter !== 'all' || eventId) && <Link href={pendingOnly ? '/admin/events?review=pending_review' : '/admin/events'} className="mt-4 inline-flex rounded-lg border border-slate-300 px-4 py-2 text-sm font-bold text-slate-700 hover:border-orange-400">Clear filters</Link>}</div></td></tr>}
    </DataTable>}

  </AdminPage>;
}
