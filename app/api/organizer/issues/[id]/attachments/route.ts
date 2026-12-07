import { NextResponse } from 'next/server';
import { requireIssueOrganizer } from '@/lib/issues/issue-access';
import { saveIssueAttachments } from '@/lib/issues/issue-service';

export async function POST(request: Request, { params }: { params: { id: string } }) {
  const access = await requireIssueOrganizer();
  if ('response' in access) return access.response;
  const { data: report } = await access.admin.from('issue_reports').select('id,organizer_id').eq('id', params.id).eq('organizer_id', access.membership.organization_id).maybeSingle();
  if (!report) return NextResponse.json({ error: 'This report was not found.' }, { status: 404 });
  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: 'Select valid screenshots.' }, { status: 400 });
  const messageId = typeof form.get('message_id') === 'string' ? String(form.get('message_id')) || null : null;
  if (messageId) {
    const { data: message } = await access.admin.from('issue_report_messages').select('id').eq('id', messageId).eq('report_id', report.id).eq('author_role', 'organizer').maybeSingle();
    if (!message) return NextResponse.json({ error: 'Reply not found.' }, { status: 404 });
  }
  const files = form.getAll('files').filter((value): value is File => value instanceof File && value.size > 0);
  const uploadIds = form.getAll('upload_ids').filter((value): value is string => typeof value === 'string');
  const result = await saveIssueAttachments(report.id, report.organizer_id, messageId, files, uploadIds);
  return result.error ? NextResponse.json({ error: result.error }, { status: 400 }) : NextResponse.json({ uploaded: files.length });
}
