import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  requireInternalRoleManagement: vi.fn(),
  requireInternalRoles: vi.fn(),
  createAdminClient: vi.fn(),
}));

vi.mock('@/lib/auth/rbac', () => ({
  requireInternalRoleManagement: mocks.requireInternalRoleManagement,
  requireInternalRoles: mocks.requireInternalRoles,
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: mocks.createAdminClient }));

import AdminDashboardPage from '@/app/(admin)/admin/dashboard/page';
import AdminOrganizersPage from '@/app/(admin)/admin/organizers/page';
import AdminOrganizerDetails from '@/app/(admin)/admin/organizers/[organizerId]/page';
import AdminEventsPage from '@/app/(admin)/admin/events/page';
import AdminEventDetails from '@/app/(admin)/admin/events/[eventId]/page';
import AdminParticipantsPage from '@/app/(admin)/admin/participants/page';
import AdminParticipantDetails from '@/app/(admin)/admin/participants/[participantId]/page';
import AdminTransactionsPage from '@/app/(admin)/admin/finance/transactions/page';
import AdminTransactionDetails from '@/app/(admin)/admin/finance/transactions/[transactionId]/page';
import AdminRefundsPage from '@/app/(admin)/admin/finance/refunds/page';
import AdminPlatformFeesPage from '@/app/(admin)/admin/finance/platform-fees/page';
import AdminReconciliationPage from '@/app/(admin)/admin/finance/reconciliation/page';
import ReconciliationDetails from '@/app/(admin)/admin/finance/reconciliation/[reconciliationId]/page';
import AdminAuditLogsPage from '@/app/(admin)/admin/audit-logs/page';
import AuditLogDetailPage from '@/app/(admin)/admin/audit-logs/[logId]/page';
import AdminEmailPage from '@/app/(admin)/admin/email-delivery/page';
import EmailMessageDetailPage from '@/app/(admin)/admin/email-delivery/[messageId]/page';
import AdminSupportPage from '@/app/(admin)/admin/support/page';
import SupportCasePage from '@/app/(admin)/admin/support/[caseId]/page';
import AdminIssuesPage from '@/app/(admin)/admin/issues/page';
import AdminIssueDetailPage from '@/app/(admin)/admin/issues/[ticketId]/page';
import AdminRolesPage from '@/app/(admin)/admin/roles-permissions/page';
import GeneralSettingsPage from '@/app/(admin)/admin/platform-settings/general/page';
import PaymentsSettingsPage from '@/app/(admin)/admin/platform-settings/payments/page';
import EmailSettingsPage from '@/app/(admin)/admin/platform-settings/email/page';
import SecuritySettingsPage from '@/app/(admin)/admin/platform-settings/security/page';
import SystemHealthPage from '@/app/(admin)/admin/platform-settings/health/page';
import MaintenanceSettingsPage from '@/app/(admin)/admin/platform-settings/maintenance/page';

const forbidden = () => Promise.reject(new Error('forbidden'));
const cases: Array<[string, (props: never) => Promise<unknown>, unknown]> = [
  ['dashboard', AdminDashboardPage, { searchParams: {} }],
  ['organizer list', AdminOrganizersPage, { searchParams: {} }],
  ['organizer detail', AdminOrganizerDetails, { params: { organizerId: 'org-1' } }],
  ['event list', AdminEventsPage, { searchParams: {} }],
  ['event detail', AdminEventDetails, { params: { eventId: 'event-1' } }],
  ['participant list', AdminParticipantsPage, { searchParams: {} }],
  ['participant detail', AdminParticipantDetails, { params: { participantId: 'not-a-uuid' } }],
  ['transaction list', AdminTransactionsPage, { searchParams: {} }],
  ['transaction detail', AdminTransactionDetails, { params: { transactionId: 'not-a-uuid' } }],
  ['refund list', AdminRefundsPage, { searchParams: {} }],
  ['platform fees', AdminPlatformFeesPage, { searchParams: {} }],
  ['reconciliation list', AdminReconciliationPage, { searchParams: {} }],
  ['reconciliation detail', ReconciliationDetails, { params: { reconciliationId: 'not-a-uuid' } }],
  ['audit log list', AdminAuditLogsPage, { searchParams: {} }],
  ['audit log detail', AuditLogDetailPage, { params: { logId: 'log-1' } }],
  ['email list', AdminEmailPage, { searchParams: {} }],
  ['email detail', EmailMessageDetailPage, { params: { messageId: 'message-1' } }],
  ['support list', AdminSupportPage, { searchParams: {} }],
  ['support detail', SupportCasePage, { params: { caseId: 'case-1' } }],
  ['issues list', AdminIssuesPage, { searchParams: {} }],
  ['issue detail', AdminIssueDetailPage, { params: { ticketId: 'ticket-1' } }],
  ['roles and permissions', AdminRolesPage, { searchParams: {} }],
  ['platform settings general', GeneralSettingsPage, {}],
  ['platform settings fees and payments', PaymentsSettingsPage, {}],
  ['platform settings email', EmailSettingsPage, {}],
  ['platform settings access and security', SecuritySettingsPage, {}],
  ['platform settings system health', SystemHealthPage, {}],
  ['platform settings maintenance', MaintenanceSettingsPage, {}],
];

describe('Super Admin page authorization boundaries', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireInternalRoleManagement.mockImplementation(forbidden);
    mocks.requireInternalRoles.mockImplementation(forbidden);
  });

  it.each(cases)('rejects unauthorized access to the %s page before a service-role query', async (_name, page, props) => {
    await expect(page(props as never)).rejects.toThrow('forbidden');
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });
});
