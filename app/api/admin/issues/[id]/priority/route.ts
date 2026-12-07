import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireIssueAdmin } from '@/lib/issues/issue-access';
import { issuePriorities } from '@/lib/issues/issue-validation';

const schema = z.object({ priority: z.enum(issuePriorities).nullable() }).strict();
export async function POST(request: Request, { params }: { params: { id: string } }) {
  const access = await requireIssueAdmin();
  if ('response' in access) return access.response;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Choose a valid ticket priority.' }, { status: 400 });
  const { data, error } = await access.admin.from('issue_reports').update({ admin_priority: parsed.data.priority }).eq('id', params.id).select('id').maybeSingle();
  if (error || !data) return NextResponse.json({ error: 'Ticket priority could not be updated.' }, { status: 404 });
  return NextResponse.json({ priority: parsed.data.priority });
}
