import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { AlertCircle, LifeBuoy } from 'lucide-react';
import { AdminPage, AdminPagination, DataTable, StatusBadge } from '@/components/admin/admin-ui';
import { loadAuthContext } from '@/lib/auth/permissions';
import { createAdminClient } from '@/lib/supabase/admin';
import { adminPageNumber, adminSearch } from '@/lib/admin/list-query';
import { ticketReference } from '@/lib/issues/issue-access';

export const dynamic = 'force-dynamic';
const pageSize = 25;
const statuses = ['open', 'in_review', 'waiting_on_organizer', 'resolved'] as const;
const impacts = ['urgent', 'blocking', 'minor'] as const;
const categories = ['registration', 'payments', 'event_setup', 'reports_data', 'account', 'other'] as const;
const dateTime = (value: string) => new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));

export default async function AdminIssuesPage({ searchParams }: { searchParams?: { q?: string; status?: string; impact?: string; category?: string; page?: string } }) {
  const context = await loadAuthContext();
  if (!context?.internalRoles.some((role) => ['support', 'admin', 'super_admin'].includes(role))) notFound();
  const db = createAdminClient();
  const search = adminSearch(searchParams?.q);
  const status = statuses.find((item) => item === searchParams?.status) ?? '';
  const impact = impacts.find((item) => item === searchParams?.impact) ?? '';
  const category = categories.find((item) => item === searchParams?.category) ?? '';
  const page = adminPageNumber(searchParams?.page);
  let query = db.from('issue_reports').select('id,ticket_no,organizer_id,title,category,impact,status,contact_email,updated_at', { count: 'exact' }).order('updated_at', { ascending: false });
  if (status) query = query.eq('status', status);
  if (impact) query = query.eq('impact', impact);
  if (category) query = query.eq('category', category);
  if (search) {
    if (/^RD-?\d+$/i.test(search)) query = query.eq('ticket_no', Number(search.replace(/\D/g, '')));
    else query = query.ilike('title', `%${search.replace(/[,%()]/g, ' ')}%`);
  }
  const { data, error, count } = await query.range((page - 1) * pageSize, page * pageSize - 1);
  const rows = [...(data ?? [])].sort((a, b) => impacts.indexOf(a.impact as (typeof impacts)[number]) - impacts.indexOf(b.impact as (typeof impacts)[number]) || Date.parse(b.updated_at) - Date.parse(a.updated_at));
  const organizationIds = Array.from(new Set(rows.map((row) => row.organizer_id)));
  const { data: organizations } = organizationIds.length ? await db.from('organizations').select('id,name,contact_email').in('id', organizationIds) : { data: [] };
  const orgById = new Map((organizations ?? []).map((organization) => [organization.id, organization]));
  const total = count ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const pageUrl = (target: number) => {
    const params = new URLSearchParams();
    if (search) params.set('q', search);
    if (status) params.set('status', status);
    if (impact) params.set('impact', impact);
    if (category) params.set('category', category);
    params.set('page', String(target));
    return `/admin/issues?${params}`;
  };
  if (!error && total && page > pageCount) redirect(pageUrl(pageCount));
  const footer = <AdminPagination page={page} total={total} pageSize={pageSize} urlFor={pageUrl} label="organizer tickets" ariaLabel="Organizer ticket pages" />;

  return <AdminPage title="Organizer issue inbox" description="Review and reply to organizer support tickets." compactTop compactSections>
    <form method="get" action="/admin/issues" className="grid gap-2 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-2 xl:grid-cols-[minmax(240px,1fr)_170px_150px_190px_auto]">
      <label className="sr-only" htmlFor="issue-search">Search ticket</label><input id="issue-search" name="q" defaultValue={search} maxLength={100} placeholder="Search ticket number or title" className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100" />
      <label className="sr-only" htmlFor="issue-status">Status</label><select id="issue-status" name="status" defaultValue={status} className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"><option value="">All statuses</option>{statuses.map((value) => <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>)}</select>
      <label className="sr-only" htmlFor="issue-impact">Impact</label><select id="issue-impact" name="impact" defaultValue={impact} className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"><option value="">All impacts</option>{impacts.map((value) => <option key={value} value={value}>{value}</option>)}</select>
      <label className="sr-only" htmlFor="issue-category">Category</label><select id="issue-category" name="category" defaultValue={category} className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"><option value="">All categories</option>{categories.map((value) => <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>)}</select>
      <button type="submit" className="min-h-10 rounded-lg bg-[#071b41] px-4 text-sm font-bold text-white hover:bg-[#102b58]">Search</button>
    </form>
    {error && <p role="alert" className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><AlertCircle size={18} />Ticket inbox could not be loaded. Refresh after checking the connection.</p>}
    <DataTable footer={!error && total > 0 ? footer : null} headers={['Ticket', 'Organizer', 'Category', 'Impact', 'Status', 'Updated']}>
      {error ? <tr><td colSpan={6} className="px-4 py-12 text-center text-sm text-slate-600">Issue tickets are unavailable.</td></tr> : rows.length ? rows.map((row) => <tr key={row.id} className="hover:bg-slate-50"><td className="px-4 py-3"><Link href={`/admin/issues/${row.id}`} className="block"><p className="font-bold text-[#071b41]">{ticketReference(row.ticket_no)}</p><p className="mt-1 max-w-sm truncate text-sm text-slate-700">{row.title}</p></Link></td><td className="px-4 py-3"><p>{orgById.get(row.organizer_id)?.name ?? 'Organizer'}</p><p className="max-w-[240px] truncate text-xs text-slate-500">{row.contact_email || orgById.get(row.organizer_id)?.contact_email || 'No contact email'}</p></td><td className="px-4 py-3 capitalize">{row.category.replaceAll('_', ' ')}</td><td className="px-4 py-3"><StatusBadge value={row.impact} tone={row.impact === 'urgent' ? 'red' : undefined} /></td><td className="px-4 py-3"><StatusBadge value={row.status} /></td><td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">{dateTime(row.updated_at)}</td></tr>) : <tr><td colSpan={6} className="px-6 py-14 text-center"><span className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-orange-50 text-orange-600"><LifeBuoy aria-hidden="true" size={22} /></span><p className="mt-3 font-bold text-[#071b41]">{search || status || impact || category ? 'No tickets match these filters.' : 'No organizer tickets yet'}</p><p className="mt-1 text-sm text-slate-500">New reports from organizers will appear here.</p></td></tr>}
    </DataTable>
  </AdminPage>;
}
