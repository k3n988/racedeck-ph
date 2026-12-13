import 'server-only';

import type { AuthContext, OrganizationMembership } from '@/lib/auth/permissions';
import { createAdminClient } from '@/lib/supabase/admin';
import type { SupabaseClient } from '@supabase/supabase-js';

export type OrganizerOnboardingStatus = {
  invitedOrganizer: true;
  accountComplete: boolean;
  organizationComplete: boolean;
  accountMissingFields: string[];
  organizationMissingFields: string[];
  complete: boolean;
  nextPath: '/organizer/account' | '/organizer/organization' | null;
};

const adminClient = () => createAdminClient() as unknown as SupabaseClient;
const invitationSchemaMissing = (error: { code?: string; message?: string }) =>
  error.code === '42P01' || error.code === 'PGRST205' || error.message?.includes('organizer_invitations') === true;

function organizationMissingFields(organization: OrganizationMembership['organization']) {
  if (!organization) return ['organization details'];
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
  const missing: string[] = [];
  const required: Array<[string, string | null | undefined]> = [
    ['organization name', row.name], ['address', row.address], ['country', row.country_code],
    ['city', row.city], ['ZIP code', row.postal_code], ['time zone', row.timezone],
    ['contact name', row.contact_person], ['contact phone', row.contact_phone], ['contact email', row.contact_email],
  ];
  for (const [label, value] of required) {
    if (typeof value !== 'string' || !value.trim()) missing.push(label);
  }
  if (row.name?.trim() && row.name.trim().length < 2) missing.push('organization name');
  if (row.address?.trim() && row.address.trim().length < 3) missing.push('address');
  if (row.contact_phone?.trim() && !/^[+\d().\s-]{5,50}$/.test(row.contact_phone.trim())) missing.push('valid contact phone');
  if (row.contact_email?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.contact_email.trim())) missing.push('valid contact email');
  if (row.timezone?.trim()) {
    try { new Intl.DateTimeFormat('en-US', { timeZone: row.timezone }); }
    catch { missing.push('valid time zone'); }
  }
  return Array.from(new Set(missing));
}

function accountMissingFields(context: Pick<AuthContext, 'profile'>) {
  const missing: string[] = [];
  if (!context.profile?.first_name?.trim()) missing.push('first name');
  if (!context.profile?.last_name?.trim()) missing.push('last name');
  return missing;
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
  const missingAccountFields = accountMissingFields(context);
  const missingOrganizationFields = organizationMissingFields(membership?.organization ?? null);
  const profileReady = missingAccountFields.length === 0;
  const organizationReady = missingOrganizationFields.length === 0;
  return {
    invitedOrganizer: true,
    accountComplete: profileReady,
    organizationComplete: organizationReady,
    accountMissingFields: missingAccountFields,
    organizationMissingFields: missingOrganizationFields,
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
  const complete = profileReady && organizationMissingFields(organization).length === 0;
  const { error: updateError } = await admin.from('organizer_invitations').update({
    account_setup_completed_at: complete ? new Date().toISOString() : null,
  }).eq('id', invitation.id);
  if (updateError) throw updateError;
  return complete;
}
