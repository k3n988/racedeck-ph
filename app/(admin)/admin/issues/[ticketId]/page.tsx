import { notFound } from 'next/navigation';
import { IssueTicketDetail } from '@/components/issues/issue-ticket-detail';
import { loadAuthContext } from '@/lib/auth/permissions';

export default async function AdminIssueDetailPage({ params }: { params: { ticketId: string } }) {
  const context = await loadAuthContext();
  if (!context?.internalRoles.some((role) => ['support', 'admin', 'super_admin'].includes(role))) notFound();
  return <IssueTicketDetail ticketId={params.ticketId} adminMode />;
}
