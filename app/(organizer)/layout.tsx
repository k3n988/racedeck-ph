import { requireOrganizationContext } from '@/lib/auth/rbac';
import OrganizerShell from '@/components/organizer/organizer-shell';
import { PreviousRouteTracker } from '@/components/organizer/previous-route-tracker';

export default async function OrganizerLayout({ children }: { children: React.ReactNode }) {
  const { context, membership } = await requireOrganizationContext();
  return <OrganizerShell email={context.user.email} organizationId={membership.organization_id}><PreviousRouteTracker />{children}</OrganizerShell>;
}
