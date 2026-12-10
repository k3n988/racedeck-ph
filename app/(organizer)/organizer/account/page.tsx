import { requireOrganizationContext } from '@/lib/auth/rbac';
import { createAdminClient } from '@/lib/supabase/admin';
import MyAccountClient from './my-account-client';

export default async function MyAccountPage() {
  const { context, membership } = await requireOrganizationContext();
  const profile = context.profile;
  const avatarPath = profile?.avatar_path?.startsWith(`${context.user.id}/`) ? profile.avatar_path : null;
  const { data: signedAvatar } = avatarPath
    ? await createAdminClient().storage.from('profile-avatars').createSignedUrl(avatarPath, 3600)
    : { data: null };
  const providers = Array.isArray(context.user.app_metadata?.providers) ? context.user.app_metadata.providers : [];
  const passwordFlag = context.user.app_metadata?.password_enabled;
  return <MyAccountClient initialProfile={{
    firstName: profile?.first_name ?? '',
    lastName: profile?.last_name ?? '',
    mobile: profile?.mobile ?? '',
    email: context.user.email ?? '',
    emailVerified: Boolean(context.user.email_confirmed_at),
    pendingEmail: context.user.new_email ?? null,
    avatarPath,
    avatarUrl: signedAvatar?.signedUrl ?? null,
    organizationName: membership.organization?.name ?? 'Organization',
    role: membership.role,
    hasPassword: typeof passwordFlag === 'boolean' ? passwordFlag : providers.includes('email'),
  }} />;
}
