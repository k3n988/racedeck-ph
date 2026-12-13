import 'server-only';

import type { AuthContext, OrganizationMembership } from '@/lib/auth/permissions';
import { createAdminClient } from '@/lib/supabase/admin';
import type { SupabaseClient } from '@supabase/supabase-js';

export type OrganizerOnboardingStatus = {
  invitedOrganizer: true;
  accountComplete: boolean;
  organizationComplete: boolean;
  complete: boolean;
  nextPath: '/organizer/account' | '/organizer/organization' | null;
};

const adminClient = () => createAdminClient() as unknown as SupabaseClient;
const invitationSchemaMissing = (error: { code?: string; message?: string }) =>
  error.code === '42P01' || error.code === 'PGRST205' || error.message?.includes('organizer_invitations') === true;

function isOrganizationComplete(organization: OrganizationMembership['organization']) {
  if (!organization) return false;
  const row = organization as NonNullable<OrganizationMembership['organization']> & {
    address?: string | null;
    country_code?: string | null;
    city?: string | null;
    postal_code?: string | null;
    timezone?: string | null;
    contact_person?: string | null;
    contact_phone?: string | null;
    contact_email?: string | null;
  };
  const required = [row.name, row.address, row.country_code, row.city, row.postal_code, row.timezone, row.contact_person, row.contact_phone, row.contact_email];
  if (required.some((value) => typeof value !== 'string' || !value.trim())) return false;
  if (row.name.trim().length < 2 || row.address!.trim().length < 3 || row.city!.trim().length < 1 || row.postal_code!.trim().length < 1) return false;
  if (!/^[+\d().\s-]{5,50}$/.test(row.contact_phone!.trim())) return false;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.contact_email!.trim())) return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: row.timezone! }); } catch { return false; }
  return true;
}

function accountComplete(context: Pick<AuthContext, 'profile'>) {
  return Boolean(context.profile?.first_name?.trim() && context.profile?.last_name?.trim());
}

/**
 * Only invitation-backed organizers get first-time setup gating. Existing
 * organizer and staff accounts retain their established portal behavior.
 */
export async function getOrganizerOnboardingStatus(
  context: Pick<AuthContext, 'user' | 'profile' | 'memberships'>,
): Promise<OrganizerOnboardingStatus | null> {
  const admin = adminClient();
  const { data: invitation, error } = await admin
    .from('organizer_invitations')
    .select('organization_id')
    .eq('auth_user_id', context.user.id)
    .eq('status', 'accepted')
    .maybeSingle();
  if (error && invitationSchemaMissing(error)) return null;
  if (error) throw error;
  if (!invitation) return null;

  const membership = context.memberships.find((item) => item.is_active && item.organization_id === invitation.organization_id);
  const profileReady = accountComplete(context);
  const organizationReady = isOrganizationComplete(membership?.organization ?? null);
  return {
    invitedOrganizer: true,
    accountComplete: profileReady,
    organizationComplete: organizationReady,
    complete: profileReady && organizationReady,
    nextPath: !profileReady ? '/organizer/account' : !organizationReady ? '/organizer/organization' : null,
  };
}

/** Persist the separate account-setup lifecycle marker from saved field data. */
export async function syncOrganizerOnboardingStatus(userId: string): Promise<boolean | null> {
  const admin = adminClient();
  const { data: invitation, error: invitationError } = await admin
    .from('organizer_invitations')
    .select('id,organization_id')
    .eq('auth_user_id', userId)
    .eq('status', 'accepted')
    .maybeSingle();
  if (invitationError && invitationSchemaMissing(invitationError)) return null;
  if (invitationError) throw invitationError;
  if (!invitation) return null;

  const [profileResult, membershipResult] = await Promise.all([
    admin.from('user_profiles').select('first_name,last_name').eq('id', userId).maybeSingle(),
    invitation.organization_id
      ? admin.from('organization_members').select('organization_id,organizations(*)').eq('user_id', userId).eq('organization_id', invitation.organization_id).eq('is_active', true).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (profileResult.error) throw profileResult.error;
  if (membershipResult.error) throw membershipResult.error;
  const profileReady = Boolean(profileResult.data?.first_name?.trim() && profileResult.data?.last_name?.trim());
  const relation = membershipResult.data?.organizations;
  const organization = (Array.isArray(relation) ? relation[0] : relation ?? null) as OrganizationMembership['organization'];
  const complete = profileReady && isOrganizationComplete(organization);
  const { error: updateError } = await admin.from('organizer_invitations').update({
    account_setup_completed_at: complete ? new Date().toISOString() : null,
  }).eq('id', invitation.id);
  if (updateError) throw updateError;
  return complete;
}
