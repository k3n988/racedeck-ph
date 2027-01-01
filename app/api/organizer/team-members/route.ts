import { NextResponse } from 'next/server';
import { z } from 'zod';
import { loadAuthContext, type OrganizationMembership } from '@/lib/auth/permissions';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient as createAuthClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database.types';
import { auditActorName, writeLegacyTeamAudit } from '@/lib/audit/organization-audit';

const inviteSchema = z.object({ email: z.string().trim().email().max(320), role: z.string().trim().min(1), restricted_event_ids: z.array(z.string().uuid()).max(500).nullable() }).strict();

function missingAuditRpc(error: { code?: string; message?: string } | null) {
  return Boolean(error && (error.code === 'PGRST202' || error.code === '42883' || error.message?.toLowerCase().includes('could not find the function')));
}

async function manager() {
  const context = await loadAuthContext();
  if (!context) return { response: NextResponse.json({ error: 'Authentication required' }, { status: 401 }) } as const;
  const membership = context.memberships[0];
  if (!membership) return { response: NextResponse.json({ error: 'Organization access required' }, { status: 403 }) } as const;
  if (membership.role !== 'owner' && !membership.permissions.includes('manage_team')) return { response: NextResponse.json({ error: 'Team management permission required' }, { status: 403 }) } as const;
  return { context, membership } as const;
}

async function findUserByEmail(admin: ReturnType<typeof createAdminClient>, email: string) {
  const perPage = 1000;
  for (let page = 1; page <= 50; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) return { user: null, error };
    const user = data.users.find((candidate) => candidate.email?.trim().toLowerCase() === email);
    if (user) return { user, error: null };
    if (data.users.length < perPage) return { user: null, error: null };
  }
  return { user: null, error: new Error('User search exceeded its safe page limit') };
}

async function validateScope(role: string, eventIds: string[] | null, membership: OrganizationMembership) {
  const organizationId = membership.organization_id;
  if (membership.role !== 'owner' && membership.restricted_event_ids !== null) {
    if (eventIds === null || eventIds.some((eventId) => !membership.restricted_event_ids?.includes(eventId))) {
      return 'You can only assign staff to events within your own access.';
    }
  }
  const admin = createAdminClient();
  const { data: roleRow, error: roleError } = await admin.from('organization_roles').select('role').eq('role', role as never).maybeSingle();
  if (roleError) return 'Staff roles could not be verified. Try again.';
  if (!roleRow) return 'Invalid organization role';
  if (eventIds?.length) {
    const { data: events, error } = await admin.from('events').select('id').eq('organization_id', organizationId).in('id', eventIds);
    if (error || (events?.length ?? 0) !== new Set(eventIds).size) return 'One or more selected events are not part of this organization';
  }
  return null;
}

export async function POST(request: Request) {
  const access = await manager(); if ('response' in access) return access.response;
  const parsed = inviteSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Enter a valid email, role, and event selection' }, { status: 400 });
  if (parsed.data.role === 'owner') return NextResponse.json({ error: 'Owner access cannot be assigned through staff invitations' }, { status: 400 });
  const { membership } = access; const scopeError = await validateScope(parsed.data.role, parsed.data.restricted_event_ids, membership);
  if (scopeError) return NextResponse.json({ error: scopeError }, { status: 400 });
  const admin = createAdminClient();
  const email = parsed.data.email.toLowerCase();
  const userLookup = await findUserByEmail(admin, email);
  if (userLookup.error) {
    console.error('Organizer staff account lookup failed', userLookup.error);
    return NextResponse.json({ error: 'The staff account could not be checked. Try again.' }, { status: 502 });
  }
  let user = userLookup.user;

  const { data: existing, error: memberLookupError } = user
    ? await admin.from('organization_members').select('id,is_active,role,restricted_event_ids').eq('organization_id', membership.organization_id).eq('user_id', user.id).maybeSingle()
    : { data: null, error: null };
  if (memberLookupError) return NextResponse.json({ error: 'Existing staff access could not be checked' }, { status: 500 });
  if (existing?.is_active) return NextResponse.json({ error: 'This email already has active access to the organization' }, { status: 409 });

  const requiresPasswordSetup = !user || user.app_metadata?.password_enabled === false;
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? new URL(request.url).origin;
  const nextPath = requiresPasswordSetup ? '/organizer/staff-invite/accept' : '/organizer/dashboard';
  const redirectTo = new URL(`/auth/callback?next=${encodeURIComponent(nextPath)}`, siteUrl).toString();
  let signInLinkSent = false;

  if (!user) {
    const invited = await admin.auth.admin.inviteUserByEmail(email, {
      redirectTo,
      data: { racedeck_invite_flow: 'staff' },
    });
    if (invited.error || !invited.data.user) {
      console.error('Staff invite email failed', invited.error);
      return NextResponse.json({ error: 'Invitation email could not be sent. Check the auth email configuration and try again.' }, { status: 502 });
    }
    user = invited.data.user;
    const { error: setupMarkerError } = await admin.auth.admin.updateUserById(user.id, {
      app_metadata: { ...user.app_metadata, password_enabled: false },
    });
    if (setupMarkerError) {
      console.error('Staff account setup state could not be saved', setupMarkerError.code);
      const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
      if (deleteError) console.error('Incomplete staff invite account cleanup failed', deleteError.code);
      return NextResponse.json({ error: 'The invitation could not be prepared. Ask the staff member to ignore that email and resend the invitation.' }, { status: 503 });
    }
  } else {
    const authUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!authUrl || !anonKey) return NextResponse.json({ error: 'Invitation email service is not configured' }, { status: 503 });
    const mailer = createAuthClient<Database>(authUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    signInLinkSent = Boolean(user.email_confirmed_at);
    const mailResult = signInLinkSent
      ? await mailer.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: redirectTo } })
      : await mailer.auth.resend({ type: 'signup', email, options: { emailRedirectTo: redirectTo } });
    if (mailResult.error) {
      console.error('Existing staff invitation link failed', mailResult.error);
      return NextResponse.json({ error: 'Invitation link could not be emailed. Try again or ask the staff member to verify their email first.' }, { status: 502 });
    }
  }

  const auditedUpsert = admin.rpc as unknown as (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { code?: string; message: string } | null }>;
  const { data: reactivatedResult, error } = await auditedUpsert.call(admin, 'upsert_organization_member_audited', {
    p_organization_id: membership.organization_id,
    p_user_id: user.id,
    p_role: parsed.data.role,
    p_restricted_event_ids: parsed.data.restricted_event_ids,
    p_actor_user_id: access.context.user.id,
    p_actor_name: auditActorName(access.context),
    p_actor_role: membership.role,
  });
  if (error) {
    if (!missingAuditRpc(error)) {
      console.error('Staff membership could not be created after invite', error);
      return NextResponse.json({ error: 'The invitation was emailed, but staff access could not be saved. Try inviting them again.' }, { status: 500 });
    }
    const { data: member, error: upsertError } = await admin.from('organization_members').upsert({
      organization_id: membership.organization_id,
      user_id: user.id,
      role: parsed.data.role as never,
      restricted_event_ids: parsed.data.restricted_event_ids,
      is_active: true,
    }, { onConflict: 'organization_id,user_id' }).select('id').single();
    if (upsertError || !member) {
      console.error('Staff membership compatibility upsert failed', upsertError);
      return NextResponse.json({ error: 'The invitation was emailed, but staff access could not be saved. Try inviting them again.' }, { status: 500 });
    }
    try {
      await writeLegacyTeamAudit({
        context: access.context,
        organizationId: membership.organization_id,
        action: existing ? 'staff_reactivated' : 'staff_invited',
        memberId: member.id,
        oldValues: existing ? {
          role: existing.role,
          status: existing.is_active ? 'Active' : 'Inactive',
          event_access: existing.restricted_event_ids === null ? 'All events' : 'Selected events',
          event_count: existing.restricted_event_ids?.length ?? 0,
        } : null,
        newValues: {
          role: parsed.data.role,
          status: 'Active',
          event_access: parsed.data.restricted_event_ids === null ? 'All events' : 'Selected events',
          event_count: parsed.data.restricted_event_ids?.length ?? 0,
        },
      });
    } catch (auditError) {
      console.error('Staff invitation audit record could not be saved', auditError);
      const rollback = existing
        ? await admin.from('organization_members').update({ role: existing.role as never, restricted_event_ids: existing.restricted_event_ids, is_active: existing.is_active }).eq('id', existing.id).eq('organization_id', membership.organization_id)
        : await admin.from('organization_members').delete().eq('id', member.id).eq('organization_id', membership.organization_id);
      if (rollback.error) console.error('Staff invitation rollback failed after an audit write error', rollback.error);
      return NextResponse.json({ error: rollback.error ? 'Staff access was saved, but its audit record could not be written.' : 'Staff access could not be saved with its audit record. Please retry.' }, { status: 500 });
    }
    return NextResponse.json({ ok: true, invitationSent: !signInLinkSent, signInLinkSent, accountSetupRequired: requiresPasswordSetup, reactivated: Boolean(existing) }, { status: 201 });
  }
  const reactivated = Boolean(reactivatedResult);
  return NextResponse.json({ ok: true, invitationSent: !signInLinkSent, signInLinkSent, accountSetupRequired: requiresPasswordSetup, reactivated }, { status: 201 });
}
