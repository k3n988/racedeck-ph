import { NextResponse } from 'next/server';
import { requireIssueOrganizer, ticketReference } from '@/lib/issues/issue-access';
import { signedIssueAttachments } from '@/lib/issues/issue-service';

export async function GET(_request: Request, { params }: { params: { id: string } }) {
  const access = await requireIssueOrganizer();
  if ('response' in access) return access.response;
  const { data: report, error } = await access.admin.from('issue_reports').select('id,ticket_no,event_id,event_name_snapshot,category,impact,title,description,status,admin_priority,diagnostics,contact_email,resolved_at,created_at,updated_at').eq('id', params.id).eq('organizer_id', access.membership.organization_id).maybeSingle();
  if (error || !report) return NextResponse.json({ error: 'This report was not found.' }, { status: 404 });
  const now = new Date().toISOString();
  const [{ data: messages, error: messagesError }, attachments, eventResult] = await Promise.all([
    access.admin.from('issue_report_messages').select('id,author_role,author_id,body,created_at').eq('report_id', report.id).order('created_at'),
    signedIssueAttachments(report.id),
    report.event_id ? access.admin.from('events').select('name').eq('id', report.event_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ]);
  if (messagesError || attachments.error) return NextResponse.json({ error: 'Ticket conversation could not be loaded.' }, { status: 500 });
  const { error: seenError } = await access.admin.from('issue_reports').update({ organizer_last_seen_at: now }).eq('id', report.id).eq('organizer_id', access.membership.organization_id);
  if (seenError) console.error('[Organizer issues] Read receipt could not be updated.');
  const safeReport = { ...report, ticketNo: ticketReference(report.ticket_no), event_name: report.event_id ? eventResult.data?.name ?? 'Event no longer available' : report.event_name_snapshot ? 'Event no longer available' : null };
  return NextResponse.json({ report: safeReport, messages: messages ?? [], attachments: attachments.data ?? [] });
}
