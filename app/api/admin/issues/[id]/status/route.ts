import { NextResponse } from 'next/server';
import { requireIssueAdmin, ticketReference } from '@/lib/issues/issue-access';
import { queueIssueEmail } from '@/lib/issues/issue-service';
import { issueStatuses } from '@/lib/issues/issue-validation';
import { z } from 'zod';

const schema = z.object({ status: z.enum(issueStatuses) }).strict();
export async function POST(request: Request, { params }: { params: { id: string } }) {
  const access = await requireIssueAdmin();
  if ('response' in access) return access.response;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Choose a valid ticket status.' }, { status: 400 });
  const { data: report } = await access.admin.from('issue_reports').select('id,organizer_id,created_by,contact_email,ticket_no,title,status').eq('id', params.id).maybeSingle();
  if (!report) return NextResponse.json({ error: 'Ticket not found.' }, { status: 404 });
  const status = parsed.data.status;
  const now = new Date().toISOString();
  const { error } = await access.admin.from('issue_reports').update({ status, resolved_at: status === 'resolved' ? now : null }).eq('id', report.id);
  if (error) return NextResponse.json({ error: 'Ticket status could not be updated.' }, { status: 500 });
  if (status !== report.status) await queueIssueEmail({ recipientEmail: report.contact_email, recipientUserId: report.created_by, organizationId: report.organizer_id, subject: `RaceDeck support updated ${ticketReference(report.ticket_no)}`, body: `The status of your ticket “${report.title}” is now ${status.replaceAll('_', ' ')}. Sign in to RaceDeck to view the ticket.`, idempotencyKey: `issue:${report.id}:status:${status}:${now}` });
  return NextResponse.json({ status });
}
