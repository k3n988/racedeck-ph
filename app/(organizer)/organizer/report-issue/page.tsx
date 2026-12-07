import type { Metadata } from 'next';
import { requireOrganizationContext } from '@/lib/auth/rbac';
import { createAdminClient } from '@/lib/supabase/admin';
import { IssueWorkspace } from '@/components/issues/issue-workspace';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Report an issue | RaceDeck' };

export default async function OrganizerReportIssuePage({ searchParams }: { searchParams?: { eventId?: string } }) {
  const { context, membership } = await requireOrganizationContext();
  const db = createAdminClient();
  let query = db.from('events').select('id,name').eq('organization_id', membership.organization_id).order('name');
  if (membership.restricted_event_ids) query = query.in('id', membership.restricted_event_ids);
  const { data } = await query;
  const events = data ?? [];
  const requestedEventId = searchParams?.eventId ?? '';
  const lockedEventId = events.some((event) => event.id === requestedEventId) ? requestedEventId : null;
  return <IssueWorkspace organizationId={membership.organization_id} email={context.user.email ?? ''} events={events} lockedEventId={lockedEventId} />;
}
