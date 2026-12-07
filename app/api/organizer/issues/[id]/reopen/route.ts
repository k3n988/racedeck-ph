import { NextResponse } from 'next/server';
import { requireIssueOrganizer } from '@/lib/issues/issue-access';
import { isReopenAllowed } from '@/lib/issues/issue-validation';

export async function POST(_request: Request, { params }: { params: { id: string } }) {
  const access = await requireIssueOrganizer();
  if ('response' in access) return access.response;
  const { data: report } = await access.admin.from('issue_reports').select('id,status,resolved_at').eq('id', params.id).eq('organizer_id', access.membership.organization_id).maybeSingle();
  if (!report) return NextResponse.json({ error: 'This report was not found.' }, { status: 404 });
  if (report.status !== 'resolved' || !isReopenAllowed(report.resolved_at)) return NextResponse.json({ error: 'This ticket is closed. Please open a new report.' }, { status: 409 });
  const { error } = await access.admin.from('issue_reports').update({ status: 'open', resolved_at: null }).eq('id', report.id).eq('organizer_id', access.membership.organization_id);
  return error ? NextResponse.json({ error: 'This ticket could not be reopened.' }, { status: 500 }) : NextResponse.json({ status: 'open' });
}
