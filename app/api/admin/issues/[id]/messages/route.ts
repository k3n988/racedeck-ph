import { NextResponse } from 'next/server';
import { requireIssueAdmin, ticketReference } from '@/lib/issues/issue-access';
import { adminMessageSchema } from '@/lib/issues/issue-validation';
import { queueIssueEmail } from '@/lib/issues/issue-service';

export async function POST(request: Request, { params }: { params: { id: string } }) {
  const access = await requireIssueAdmin();
  if ('response' in access) return access.response;
  const parsed = adminMessageSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Check the reply.' }, { status: 400 });
  const { data: report } = await access.admin.from('issue_reports').select('id,organizer_id,created_by,contact_email,ticket_no,title').eq('id', params.id).maybeSingle();
  if (!report) return NextResponse.json({ error: 'Ticket not found.' }, { status: 404 });
  let { data: message } = await access.admin.from('issue_report_messages').select('id,author_role,author_id,body,created_at').eq('report_id', report.id).eq('author_role', 'admin').eq('idempotency_key', parsed.data.idempotency_key).maybeSingle();
  if (!message) {
    const inserted = await access.admin.from('issue_report_messages').insert({ report_id: report.id, author_role: 'admin', author_id: access.context.user.id, body: parsed.data.body, idempotency_key: parsed.data.idempotency_key }).select('id,author_role,author_id,body,created_at').single();
    message = inserted.data;
    if (inserted.error && inserted.error.code !== '23505') return NextResponse.json({ error: 'The reply could not be sent.' }, { status: 500 });
    if (!message) {
      const duplicate = await access.admin.from('issue_report_messages').select('id,author_role,author_id,body,created_at').eq('report_id', report.id).eq('author_role', 'admin').eq('idempotency_key', parsed.data.idempotency_key).maybeSingle();
      message = duplicate.data;
    }
  }
  if (!message) return NextResponse.json({ error: 'The reply could not be sent.' }, { status: 500 });
  const now = new Date().toISOString();
  const { error } = await access.admin.from('issue_reports').update({ status: parsed.data.status, resolved_at: null, last_admin_reply_at: now }).eq('id', report.id);
  if (error) return NextResponse.json({ error: 'The reply was saved, but ticket status could not be updated. Refresh to check it.' }, { status: 500 });
  await queueIssueEmail({ recipientEmail: report.contact_email, recipientUserId: report.created_by, organizationId: report.organizer_id, subject: `RaceDeck support replied to ${ticketReference(report.ticket_no)}`, body: `RaceDeck support replied to your ticket “${report.title}”. Sign in to RaceDeck to view the response.`, idempotencyKey: `issue:${report.id}:admin-reply:${message.id}` });
  return NextResponse.json({ message, status: parsed.data.status });
}
