import { IssueTicketDetail } from '@/components/issues/issue-ticket-detail';
import { requireInternalRoles } from '@/lib/auth/rbac';

export default async function AdminIssueDetailPage({ params }: { params: { ticketId: string } }) {
  await requireInternalRoles(['support', 'admin', 'super_admin']);
  return <IssueTicketDetail ticketId={params.ticketId} adminMode />;
}
