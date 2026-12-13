import 'server-only';

import type { User } from '@supabase/supabase-js';
import { provisionUser } from '@/lib/auth/provisioning';
import { createAdminClient } from '@/lib/supabase/admin';

export type InvitationStatus = 'pending' | 'accepted' | 'revoked' | 'expired';
export type OrganizerInvitation = {
  id: string;
  email: string;
  status: InvitationStatus;
  invited_by: string | null;
  auth_user_id: string | null;
  organization_id: string | null;
  created_at: string;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
  last_sent_at: string | null;
  resend_count: number;
  account_setup_completed_at: string | null;
};

export function organizerInviteRedirect(email: string) {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (!siteUrl) throw new Error('Organizer invitation redirect is not configured');
  const site = new URL(siteUrl);
  const localHost = ['localhost', '127.0.0.1', '::1'].includes(site.hostname);
  if (process.env.NODE_ENV === 'production' ? site.protocol !== 'https:' : (!localHost && site.protocol !== 'https:')) {
    throw new Error('Organizer invitation redirect must use the configured secure site URL');
  }
  const redirect = new URL('/organizer-invite/accept', site);
  redirect.searchParams.set('email', email);
  return redirect.toString();
}

export function organizerInviteExpiry(now = Date.now()) {
  const requestedSeconds = Number.parseInt(process.env.ORGANIZER_INVITATION_TTL_SECONDS ?? '3600', 10);
  const seconds = Number.isFinite(requestedSeconds) ? Math.min(86400, Math.max(600, requestedSeconds)) : 3600;
  return new Date(now + seconds * 1000).toISOString();
}

export async function findAuthUserByEmail(email: string) {
  const admin = createAdminClient();
  const perPage = 1000;
  for (let page = 1; page <= 50; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) return { user: null, error };
    const user = data.users.find((candidate) => candidate.email?.trim().toLowerCase() === email) ?? null;
    if (user || data.users.length < perPage) return { user, error: null };
  }
  return { user: null, error: new Error('Account lookup reached its safe page limit') };
}

export async function provisionInvitedOrganizer(user: User, email: string) {
  const admin = createAdminClient();
  await provisionUser(user, { invitedOrganizer: true });

  let organizationId: string | null = null;
  const { data: existingOrganization, error: organizationLookupError } = await admin.from('organizations')
    .select('id')
    .eq('created_by', user.id)
    .maybeSingle();
  if (organizationLookupError) throw new Error('Organizer setup workspace could not be loaded');
  organizationId = existingOrganization?.id ?? null;

  if (!organizationId) {
    const slug = `organization-setup-required-${user.id.replaceAll('-', '').slice(0, 12)}`;
    const { data: organization, error } = await admin.from('organizations').insert({
      name: 'Organization setup required',
      slug,
      created_by: user.id,
      contact_email: email,
    }).select('id').single();
    if (error || !organization) throw new Error('Organizer setup workspace could not be created');
    organizationId = organization.id;
  }

  const { error: membershipError } = await admin.from('organization_members').upsert({
    organization_id: organizationId,
    user_id: user.id,
    role: 'owner',
    is_active: true,
  }, { onConflict: 'organization_id,user_id' });
  if (membershipError) throw new Error('Organizer access could not be initialized');
  return organizationId;
}

export async function writeOrganizerInvitationAudit(
  actorUserId: string,
  invitation: Pick<OrganizerInvitation, 'id' | 'email' | 'status' | 'auth_user_id'>,
  action: 'organizer_invitation_sent' | 'organizer_invitation_resent' | 'organizer_invitation_revoked' | 'organizer_invitation_accepted',
  previousValues?: Record<string, string | number | null> | null,
  actorRoleContext: 'super_admin' | 'organizer' = 'super_admin',
) {
  const admin = createAdminClient();
  const { error } = await admin.from('audit_logs').insert({
    actor_user_id: actorUserId,
    actor_role_context: actorRoleContext,
    action,
    resource_type: 'communication',
    resource_id: invitation.id,
    previous_values: previousValues ?? null,
    new_values: { email: invitation.email, status: invitation.status, auth_user_id: invitation.auth_user_id },
  });
  if (error) throw new Error('Invitation audit record could not be saved');
}
