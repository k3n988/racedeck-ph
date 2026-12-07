import { NextResponse } from 'next/server';
import { requireIssueOrganizer, ticketReference } from '@/lib/issues/issue-access';
import { createIssueSchema, sanitizeDiagnostics } from '@/lib/issues/issue-validation';
import { queueIssueEmail } from '@/lib/issues/issue-service';

export async function GET() {
  const access = await requireIssueOrganizer();
  if ('response' in access) return access.response;
  const { data, error } = await access.admin.from('issue_reports')
    .select('id,ticket_no,event_id,category,impact,title,status,admin_priority,last_admin_reply_at,organizer_last_seen_at,resolved_at,created_at,updated_at')
    .eq('organizer_id', access.membership.organization_id).order('updated_at', { ascending: false }).limit(1000);
  if (error) {
    console.error('[Organizer issues] List query failed.');
    return NextResponse.json({ error: 'Your reports could not be loaded.' }, { status: 500 });
  }
  const reports = (data ?? []).map((row) => ({ ...row, ticketNo: ticketReference(row.ticket_no), hasUnread: Boolean(row.last_admin_reply_at && Date.parse(row.last_admin_reply_at) > Date.parse(row.organizer_last_seen_at)) }));
  reports.sort((left, right) => Number(right.hasUnread) - Number(left.hasUnread) || Date.parse(right.updated_at) - Date.parse(left.updated_at));
  return NextResponse.json({ reports, unreadCount: reports.filter((row) => row.hasUnread).length });
}

export async function POST(request: Request) {
  const access = await requireIssueOrganizer();
  if ('response' in access) return access.response;
  const parsed = createIssueSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Check the report details.' }, { status: 400 });
  const input = parsed.data;
  const contactEmail = access.context.user.email?.trim();
  if (!contactEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
    return NextResponse.json({ error: 'Add an email address to your organizer account before submitting a report.' }, { status: 400 });
  }
  const organizationId = access.membership.organization_id;
  const allowedEvents = access.membership.restricted_event_ids;
  let eventName: string | null = null;
  if (input.event_id) {
    if (allowedEvents && !allowedEvents.includes(input.event_id)) return NextResponse.json({ error: 'That event is outside your access.' }, { status: 403 });
    const { data: event } = await access.admin.from('events').select('id,name').eq('id', input.event_id).eq('organization_id', organizationId).maybeSingle();
    if (!event) return NextResponse.json({ error: 'Choose an event from your organization.' }, { status: 400 });
    eventName = event.name;
  }
  const existing = await access.admin.from('issue_reports').select('id,ticket_no').eq('organizer_id', organizationId).eq('idempotency_key', input.idempotency_key).maybeSingle();
  if (existing.data) return NextResponse.json({ id: existing.data.id, ticketNo: ticketReference(existing.data.ticket_no) }, { status: 200 });

  const { data: report, error } = await access.admin.from('issue_reports').insert({
    organizer_id: organizationId,
    created_by: access.context.user.id,
    event_id: input.event_id ?? null,
    event_name_snapshot: eventName,
    category: input.category,
    impact: input.impact,
    title: input.title,
    description: input.description,
    contact_email: contactEmail,
    diagnostics: input.diagnostics ? sanitizeDiagnostics(input.diagnostics) : null,
    idempotency_key: input.idempotency_key,
  }).select('id,ticket_no').single();
  if (error || !report) {
    if (error?.message.includes('ISSUE_REPORT_RATE_LIMIT')) return NextResponse.json({ error: 'You’ve sent several reports recently. Please try again later.' }, { status: 429 });
    if (error?.code === '23505') {
      const duplicate = await access.admin.from('issue_reports').select('id,ticket_no').eq('organizer_id', organizationId).eq('idempotency_key', input.idempotency_key).maybeSingle();
      if (duplicate.data) return NextResponse.json({ id: duplicate.data.id, ticketNo: ticketReference(duplicate.data.ticket_no) }, { status: 200 });
    }
    console.error('[Organizer issues] Ticket creation failed.');
    return NextResponse.json({ error: 'Your report could not be sent. Please try again.' }, { status: 500 });
  }
  const ticketNo = ticketReference(report.ticket_no);
  const adminEmail = process.env.ISSUE_ADMIN_EMAIL?.trim();
  if (adminEmail) await queueIssueEmail({ recipientEmail: adminEmail, organizationId, subject: `${input.impact === 'urgent' ? '[Urgent] ' : ''}New organizer issue ${ticketNo}`, body: `A new organizer support ticket has been submitted.\n\n${ticketNo}: ${input.title}\nImpact: ${input.impact}\nOpen the admin issue inbox to review and reply.`, idempotencyKey: `issue:${report.id}:created:admin` });
  return NextResponse.json({ id: report.id, ticketNo }, { status: 201 });
}
