import { IssueTicketDetail } from '@/components/issues/issue-ticket-detail';

export default function OrganizerIssueDetailPage({ params }: { params: { ticketId: string } }) {
  return <IssueTicketDetail ticketId={params.ticketId} />;
}
