import { NextResponse } from 'next/server';
import { requireIssueAdmin, ticketReference } from '@/lib/issues/issue-access';
import { issueCategories, issueImpacts, issueStatuses } from '@/lib/issues/issue-validation';

export async function GET(request: Request) {
  const access = await requireIssueAdmin();
  if ('response' in access) return access.response;
  const params = new URL(request.url).searchParams;
  const status = params.get('status') ?? '';
  const category = params.get('category') ?? '';
  const impact = params.get('impact') ?? '';
  const search = (params.get('q') ?? '').trim().slice(0, 100).replace(/[,%()]/g, ' ');
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1);
  const pageSize = 25;
  let query = access.admin.from('issue_reports').select('id,ticket_no,organizer_id,event_id,category,impact,title,status,admin_priority,contact_email,last_admin_reply_at,created_at,updated_at', { count: 'exact' }).order('updated_at', { ascending: false });
  if (issueStatuses.includes(status as (typeof issueStatuses)[number])) query = query.eq('status', status);
  if (issueCategories.includes(category as (typeof issueCategories)[number])) query = query.eq('category', category);
  if (issueImpacts.includes(impact as (typeof issueImpacts)[number])) query = query.eq('impact', impact);
  if (search) {
    if (/^RD-?\d+$/i.test(search)) query = query.eq('ticket_no', Number(search.replace(/\D/g, '')));
    else query = query.ilike('title', `%${search}%`);
  }
  const { data, error, count } = await query.range((page - 1) * pageSize, page * pageSize - 1);
  if (error) {
    console.error('[Admin issues] Inbox query failed.');
    return NextResponse.json({ error: 'Issue inbox could not be loaded.' }, { status: 500 });
  }
  const organizerIds = Array.from(new Set((data ?? []).map((row) => row.organizer_id)));
  const { data: organizations } = organizerIds.length ? await access.admin.from('organizations').select('id,name,contact_email').in('id', organizerIds) : { data: [] };
  const organizationById = new Map((organizations ?? []).map((organization) => [organization.id, organization]));
  const rows = (data ?? []).map((row) => ({ ...row, ticketNo: ticketReference(row.ticket_no), organizer_name: organizationById.get(row.organizer_id)?.name ?? 'Organizer', organizer_email: row.contact_email || organizationById.get(row.organizer_id)?.contact_email || 'No contact email' }));
  return NextResponse.json({ rows, total: count ?? 0, page, pageSize, pageCount: Math.max(1, Math.ceil((count ?? 0) / pageSize)) });
}
