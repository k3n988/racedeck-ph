import { NextResponse } from 'next/server';
import { requireIssueOrganizer } from '@/lib/issues/issue-access';
import { isReopenAllowed, organizerMessageSchema } from '@/lib/issues/issue-validation';
import { saveIssueAttachments } from '@/lib/issues/issue-service';

export async function POST(request: Request, { params }: { params: { id: string } }) {
  const access = await requireIssueOrganizer();
  if ('response' in access) return access.response;
  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: 'Check the reply and try again.' }, { status: 400 });
  const parsed = organizerMessageSchema.safeParse({ body: form.get('body'), idempotency_key: form.get('idempotency_key') });
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Enter a reply before sending.' }, { status: 400 });
  const { data: report } = await access.admin.from('issue_reports').select('id,organizer_id,status,resolved_at').eq('id', params.id).eq('organizer_id', access.membership.organization_id).maybeSingle();
  if (!report) return NextResponse.json({ error: 'This report was not found.' }, { status: 404 });
  if (report.status === 'resolved' && !isReopenAllowed(report.resolved_at)) return NextResponse.json({ error: 'This ticket is closed. Please open a new report.' }, { status: 409 });
  let { data: message } = await access.admin.from('issue_report_messages').select('id,author_role,author_id,body,created_at').eq('report_id', report.id).eq('author_role', 'organizer').eq('idempotency_key', parsed.data.idempotency_key).maybeSingle();
  if (!message) {
    const inserted = await access.admin.from('issue_report_messages').insert({ report_id: report.id, author_role: 'organizer', author_id: access.context.user.id, body: parsed.data.body, idempotency_key: parsed.data.idempotency_key }).select('id,author_role,author_id,body,created_at').single();
    message = inserted.data;
    if (inserted.error && inserted.error.code !== '23505') return NextResponse.json({ error: 'Your reply could not be sent. Please try again.' }, { status: 500 });
    if (!message) {
      const duplicate = await access.admin.from('issue_report_messages').select('id,author_role,author_id,body,created_at').eq('report_id', report.id).eq('author_role', 'organizer').eq('idempotency_key', parsed.data.idempotency_key).maybeSingle();
      message = duplicate.data;
    }
  }
  if (!message) return NextResponse.json({ error: 'Your reply could not be sent. Please try again.' }, { status: 500 });
  const nextStatus = report.status === 'waiting_on_organizer' ? 'in_review' : report.status === 'resolved' ? 'open' : report.status;
  const { error: updateError } = await access.admin.from('issue_reports').update({ status: nextStatus, resolved_at: nextStatus === 'open' ? null : report.resolved_at, organizer_last_seen_at: new Date().toISOString() }).eq('id', report.id).eq('organizer_id', access.membership.organization_id);
  if (updateError) return NextResponse.json({ error: 'The reply was sent, but the ticket status could not be updated. Refresh to check it.' }, { status: 500 });
  const files = form.getAll('files').filter((value): value is File => value instanceof File && value.size > 0);
  const uploadIds = form.getAll('upload_ids').filter((value): value is string => typeof value === 'string');
  const attachmentError = (await saveIssueAttachments(report.id, report.organizer_id, message.id, files, uploadIds)).error;
  if (attachmentError) return NextResponse.json({ error: attachmentError }, { status: 400 });
  return NextResponse.json({ message, status: nextStatus });
}
