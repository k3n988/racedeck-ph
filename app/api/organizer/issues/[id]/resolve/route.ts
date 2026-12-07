import { NextResponse } from 'next/server';
import { requireIssueOrganizer } from '@/lib/issues/issue-access';

export async function POST(_request: Request, { params }: { params: { id: string } }) {
  const access = await requireIssueOrganizer();
  if ('response' in access) return access.response;
  const { data, error } = await access.admin.from('issue_reports').update({ status: 'resolved', resolved_at: new Date().toISOString() }).eq('id', params.id).eq('organizer_id', access.membership.organization_id).select('id').maybeSingle();
  if (error || !data) return NextResponse.json({ error: 'This report could not be marked resolved.' }, { status: 404 });
  return NextResponse.json({ resolved: true });
}
