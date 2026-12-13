import { requireOrganizationContext } from '@/lib/auth/rbac';
import OrganizerShell from '@/components/organizer/organizer-shell';
import { PreviousRouteTracker } from '@/components/organizer/previous-route-tracker';
import { createAdminClient } from '@/lib/supabase/admin';
import { getOrganizerOnboardingStatus } from '@/lib/auth/organizer-onboarding';

export default async function OrganizerLayout({ children }: { children: React.ReactNode }) {
  const { context, membership } = await requireOrganizationContext();
  const avatarPath = context.profile?.avatar_path;
  const { data: signedAvatar } = avatarPath?.startsWith(`${context.user.id}/`)
    ? await createAdminClient().storage.from('profile-avatars').createSignedUrl(avatarPath, 3600)
    : { data: null };
  const displayName = `${context.profile?.first_name ?? ''} ${context.profile?.last_name ?? ''}`.trim() || context.user.email || 'Organizer';
  const onboardingStatus = await getOrganizerOnboardingStatus(context);
  return <OrganizerShell email={context.user.email} organizationId={membership.organization_id} displayName={displayName} organizationRole={membership.role} avatarUrl={signedAvatar?.signedUrl ?? null} onboardingStatus={onboardingStatus}><PreviousRouteTracker />{children}</OrganizerShell>;
}
