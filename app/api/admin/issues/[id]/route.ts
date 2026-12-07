import { NextResponse } from 'next/server';
import { requireIssueAdmin, ticketReference } from '@/lib/issues/issue-access';
import { signedIssueAttachments } from '@/lib/issues/issue-service';

export async function GET(_request: Request, { params }: { params: { id: string } }) {
  const access = await requireIssueAdmin();
  if ('response' in access) return access.response;
  const { data: report, error } = await access.admin.from('issue_reports').select('id,ticket_no,organizer_id,event_id,event_name_snapshot,category,impact,title,description,status,admin_priority,diagnostics,contact_email,resolved_at,created_at,updated_at').eq('id', params.id).maybeSingle();
  if (error || !report) return NextResponse.json({ error: 'Ticket not found.' }, { status: 404 });
  const [{ data: messages, error: messageError }, attachments, organization, event] = await Promise.all([
    access.admin.from('issue_report_messages').select('id,author_role,author_id,body,created_at').eq('report_id', report.id).order('created_at'),
    signedIssueAttachments(report.id),
    access.admin.from('organizations').select('id,name,contact_email').eq('id', report.organizer_id).maybeSingle(),
    report.event_id ? access.admin.from('events').select('name').eq('id', report.event_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ]);
  if (messageError || attachments.error) return NextResponse.json({ error: 'Ticket conversation could not be loaded.' }, { status: 500 });
  return NextResponse.json({
    report: { ...report, ticketNo: ticketReference(report.ticket_no), event_name: report.event_id ? event.data?.name ?? 'Event no longer available' : report.event_name_snapshot ? 'Event no longer available' : null },
    organizer: organization.data ? { name: organization.data.name, email: report.contact_email || organization.data.contact_email } : { name: 'Organizer', email: report.contact_email },
    messages: messages ?? [], attachments: attachments.data ?? [],
  });
}
