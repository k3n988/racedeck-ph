import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { requireInternalApiRoles } from '@/lib/auth/rbac';
import { createAdminClient } from '@/lib/supabase/admin';
import { organizerInviteExpiry, organizerInviteRedirect, writeOrganizerInvitationAudit, type OrganizerInvitation } from '@/lib/auth/organizer-invitations';

const actionSchema = z.object({ action: z.enum(['resend', 'revoke']) }).strict();
const uuidSchema = z.string().uuid();
const INVITATION_SELECT = 'id,email,status,invited_by,auth_user_id,organization_id,created_at,expires_at,accepted_at,revoked_at,last_sent_at,resend_count,account_setup_completed_at';
const RESEND_COOLDOWN_MS = 5 * 60 * 1000;

function invitationTable(admin: ReturnType<typeof createAdminClient>) {
  return (admin as unknown as SupabaseClient).from('organizer_invitations');
}

function createAuthEmailClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) throw new Error('Supabase Auth email configuration is missing');
  return createSupabaseClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
}

export async function PATCH(request: Request, { params }: { params: { invitationId: string } }) {
  const authorization = await requireInternalApiRoles(['super_admin']);
  if ('response' in authorization) return authorization.response;
  if (!uuidSchema.safeParse(params.invitationId).success) return NextResponse.json({ error: 'Invitation not found.' }, { status: 404 });
  const parsed = actionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Choose a valid invitation action.' }, { status: 400 });
  const admin = createAdminClient();
  const table = invitationTable(admin);
  const { data: invitation, error: lookupError } = await table.select(INVITATION_SELECT).eq('id', params.invitationId).maybeSingle();
  if (lookupError) {
    console.error('Organizer invitation could not be loaded', lookupError);
    return NextResponse.json({ error: 'Invitation could not be loaded.' }, { status: 503 });
  }
  if (!invitation) return NextResponse.json({ error: 'Invitation not found.' }, { status: 404 });
  if (invitation.status !== 'pending') return NextResponse.json({ error: `This invitation is already ${invitation.status}.` }, { status: 409 });
  const now = new Date();
  if (new Date(invitation.expires_at).getTime() <= now.getTime()) {
    await table.update({ status: 'expired' }).eq('id', invitation.id).eq('status', 'pending');
    return NextResponse.json({ error: 'This invitation has expired.' }, { status: 410 });
  }

  if (parsed.data.action === 'revoke') {
    const { data: revoked, error } = await table.update({ status: 'revoked', revoked_at: now.toISOString() })
      .eq('id', invitation.id).eq('status', 'pending').select(INVITATION_SELECT).maybeSingle();
    if (error || !revoked) {
      console.error('Organizer invitation could not be revoked', error);
      return NextResponse.json({ error: 'Invitation could not be revoked.' }, { status: error ? 503 : 409 });
    }
    try {
      await writeOrganizerInvitationAudit(authorization.context.user.id, revoked, 'organizer_invitation_revoked', { status: 'pending' });
    } catch (auditError) {
      console.error('Organizer invitation revocation audit write failed', auditError);
      await table.update({ status: 'pending', revoked_at: null }).eq('id', invitation.id).eq('status', 'revoked');
      return NextResponse.json({ error: 'Invitation was not revoked because the audit record could not be saved.' }, { status: 503 });
    }
    return NextResponse.json({ ok: true, invitation: revoked }, { headers: { 'Cache-Control': 'no-store' } });
  }

  const lastSent = invitation.last_sent_at ? new Date(invitation.last_sent_at).getTime() : 0;
  if (lastSent && now.getTime() - lastSent < RESEND_COOLDOWN_MS) {
    const retryAfterSeconds = Math.ceil((RESEND_COOLDOWN_MS - (now.getTime() - lastSent)) / 1000);
    return NextResponse.json({ error: 'Please wait before resending this invitation.', retry_after_seconds: retryAfterSeconds }, { status: 429 });
  }
  const { count, error: rateError } = await table.select('id', { count: 'exact', head: true })
    .eq('invited_by', authorization.context.user.id)
    .gte('last_sent_at', new Date(now.getTime() - 60 * 60 * 1000).toISOString());
  if (rateError) {
    console.error('Organizer invitation resend limit check failed', rateError);
    return NextResponse.json({ error: 'Invitation service is unavailable. Try again shortly.' }, { status: 503 });
  }
  if ((count ?? 0) >= 10) return NextResponse.json({ error: 'Invitation limit reached. Try again later.' }, { status: 429 });
  let redirectTo: string;
  try { redirectTo = organizerInviteRedirect(invitation.email); }
  catch (error) {
    console.error('Organizer invitation URL is not configured', error);
    return NextResponse.json({ error: 'Organizer invitation links are not configured for this environment.' }, { status: 503 });
  }

  const sentAt = now.toISOString();
  const nextResendCount = invitation.resend_count + 1;
  const nextExpiry = organizerInviteExpiry(now.getTime());
  const { data: reserved, error: reserveError } = await table.update({
    last_sent_at: sentAt,
    expires_at: nextExpiry,
    resend_count: nextResendCount,
  }).eq('id', invitation.id).eq('status', 'pending').eq('resend_count', invitation.resend_count).select(INVITATION_SELECT).maybeSingle();
  if (reserveError || !reserved) {
    console.error('Organizer invitation resend reservation failed', reserveError);
    return NextResponse.json({ error: 'Invitation status changed. Refresh and try again.' }, { status: reserveError ? 503 : 409 });
  }

  // Resend through Supabase Auth's configured SMTP provider. Existing invite
  // users receive a magic link; a not-yet-created account gets a normal invite.
  let authUserId = invitation.auth_user_id;
  let authError: { code?: string } | null = null;
  try {
    if (invitation.auth_user_id) {
      const { error } = await createAuthEmailClient().auth.signInWithOtp({
        email: invitation.email,
        options: {
          emailRedirectTo: redirectTo,
          shouldCreateUser: false,
          data: { racedeck_invite_flow: 'organizer' },
        },
      });
      authError = error;
    } else {
      const { data, error } = await admin.auth.admin.inviteUserByEmail(invitation.email, {
        redirectTo,
        data: { racedeck_invite_flow: 'organizer' },
      });
      authError = error;
      authUserId = data.user?.id ?? null;
    }
  } catch (error) {
    authError = error && typeof error === 'object' && 'code' in error ? { code: String(error.code) } : {};
  }
  if (authError || !authUserId) {
    await table.update({
      last_sent_at: invitation.last_sent_at,
      expires_at: invitation.expires_at,
      resend_count: invitation.resend_count,
    }).eq('id', invitation.id).eq('status', 'pending').eq('resend_count', nextResendCount);
    console.error('Organizer invitation resend through Supabase Auth failed', authError?.code ?? 'no_user_returned');
    return NextResponse.json({ error: 'Supabase Auth could not send the invitation email. Check its email delivery settings and try again.' }, { status: 502 });
  }
  const { data: linked, error: linkError } = await table.update({ auth_user_id: authUserId })
    .eq('id', invitation.id).eq('status', 'pending').eq('resend_count', nextResendCount)
    .select(INVITATION_SELECT).maybeSingle();
  if (linkError || !linked) {
    console.error('Organizer invitation Auth account could not be linked for resend', linkError);
    return NextResponse.json({ error: 'Invitation status changed. Refresh and try again.' }, { status: linkError ? 503 : 409 });
  }
  const updated = linked as OrganizerInvitation;
  try {
    await writeOrganizerInvitationAudit(authorization.context.user.id, updated, 'organizer_invitation_resent', { status: 'pending', resend_count: invitation.resend_count });
  } catch (auditError) {
    console.error('Organizer invitation resend audit write failed', auditError);
    return NextResponse.json({ error: 'The email was sent, but the audit record could not be saved.' }, { status: 500 });
  }
  return NextResponse.json({ ok: true, invitation: updated }, { headers: { 'Cache-Control': 'no-store' } });
}
