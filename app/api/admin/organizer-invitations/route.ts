import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { requireInternalApiRoles } from '@/lib/auth/rbac';
import { createAdminClient } from '@/lib/supabase/admin';
import { findAuthUserByEmail, organizerInviteExpiry, organizerInviteRedirect, writeOrganizerInvitationAudit, type OrganizerInvitation } from '@/lib/auth/organizer-invitations';

const emailSchema = z.object({ email: z.string().trim().email().max(320) }).strict();
const INVITATION_SELECT = 'id,email,status,invited_by,auth_user_id,organization_id,created_at,expires_at,accepted_at,revoked_at,last_sent_at,resend_count,account_setup_completed_at';

function invitationTable(admin: ReturnType<typeof createAdminClient>) {
  return (admin as unknown as SupabaseClient).from('organizer_invitations');
}

export async function GET() {
  const authorization = await requireInternalApiRoles(['super_admin']);
  if ('response' in authorization) return authorization.response;
  const admin = createAdminClient();
  const table = invitationTable(admin);
  const now = new Date().toISOString();
  const { data: expired, error: expireError } = await table.update({ status: 'expired' }).eq('status', 'pending').lte('expires_at', now).select('id,email,status,invited_by,auth_user_id,organization_id,created_at,expires_at,accepted_at,revoked_at,last_sent_at,resend_count,account_setup_completed_at');
  if (expireError) {
    console.error('Organizer invitation expiry check failed', expireError);
    return NextResponse.json({ error: 'Invitations could not be loaded' }, { status: 503 });
  }
  const { data, error } = await table.select(INVITATION_SELECT).order('created_at', { ascending: false }).limit(200);
  if (error) {
    console.error('Organizer invitations could not be loaded', error);
    return NextResponse.json({ error: 'Invitations could not be loaded' }, { status: 503 });
  }
  const expiredIds = new Set((expired ?? []).map((row: OrganizerInvitation) => row.id));
  const rows = (data ?? []).map((row: OrganizerInvitation) => expiredIds.has(row.id) ? { ...row, status: 'expired' } : row);
  return NextResponse.json(rows, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  const authorization = await requireInternalApiRoles(['super_admin']);
  if ('response' in authorization) return authorization.response;
  const parsed = emailSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 });
  const email = parsed.data.email.toLowerCase();
  const admin = createAdminClient();
  const table = invitationTable(admin);
  const now = new Date();

  const { count, error: rateError } = await table.select('id', { count: 'exact', head: true })
    .eq('invited_by', authorization.context.user.id)
    .gte('last_sent_at', new Date(now.getTime() - 60 * 60 * 1000).toISOString());
  if (rateError) {
    console.error('Organizer invitation rate check failed', rateError);
    return NextResponse.json({ error: 'Invitation service is unavailable. Try again shortly.' }, { status: 503 });
  }
  if ((count ?? 0) >= 10) return NextResponse.json({ error: 'Invitation limit reached. Try again later.' }, { status: 429 });

  const { data: previous, error: previousError } = await table.select(INVITATION_SELECT)
    .eq('email', email).order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (previousError) {
    console.error('Organizer invitation duplicate check failed', previousError);
    return NextResponse.json({ error: 'Invitation status could not be checked.' }, { status: 503 });
  }
  if (previous?.status === 'pending' && new Date(previous.expires_at).getTime() > now.getTime()) {
    return NextResponse.json({ error: 'An invitation is already pending for this email. Use Resend invitation.' }, { status: 409 });
  }
  if (previous?.status === 'accepted') return NextResponse.json({ error: 'This email has already activated an organizer account.' }, { status: 409 });

  const existingAuth = await findAuthUserByEmail(email);
  if (existingAuth.error) {
    console.error('Organizer account lookup failed', existingAuth.error);
    return NextResponse.json({ error: 'The email could not be checked. Try again shortly.' }, { status: 503 });
  }
  if (existingAuth.user) return NextResponse.json({ error: 'An account already exists for this email. Existing accounts cannot be changed through an invitation.' }, { status: 409 });

  let redirectTo: string;
  try { redirectTo = organizerInviteRedirect(email); }
  catch (error) {
    console.error('Organizer invitation URL is not configured', error);
    return NextResponse.json({ error: 'Organizer invitation links are not configured for this environment.' }, { status: 503 });
  }

  const expiresAt = organizerInviteExpiry(now.getTime());
  const { data: invitation, error: reserveError } = await table.insert({
    email,
    status: 'pending',
    invited_by: authorization.context.user.id,
    expires_at: expiresAt,
    resend_count: 0,
  }).select(INVITATION_SELECT).single();
  if (reserveError || !invitation) {
    if (reserveError?.code === '23505') return NextResponse.json({ error: 'An invitation is already pending for this email.' }, { status: 409 });
    console.error('Organizer invitation reservation failed', reserveError);
    return NextResponse.json({ error: 'The invitation could not be prepared.' }, { status: 503 });
  }

  const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo,
    data: { racedeck_invite_flow: 'organizer' },
  });
  if (inviteError || !invited.user) {
    // Auth can create the unconfirmed user before its SMTP delivery fails.
    // Keep the invitation pending and attach that user so the admin can use
    // the resend flow, which delivers through the configured RaceDeck mailer.
    const recovered = invited.user
      ? { user: invited.user, error: null }
      : await findAuthUserByEmail(email);
    if (recovered.error) {
      console.error('Organizer invitation Auth recovery lookup failed', recovered.error);
    } else if (recovered.user) {
      const recoverableInviteUser = !recovered.user.email_confirmed_at && !recovered.user.last_sign_in_at;
      if (recoverableInviteUser) {
        const { error: attachError } = await table.update({ auth_user_id: recovered.user.id })
          .eq('id', invitation.id).eq('status', 'pending');
        if (attachError) console.error('Organizer invitation Auth account could not be linked for resend', attachError);
      } else {
        // A confirmed/used account must never be activated by this invitation.
        await table.update({ status: 'revoked', revoked_at: new Date().toISOString() })
          .eq('id', invitation.id).eq('status', 'pending');
      }
    }
    console.error('Organizer invitation email could not be sent', inviteError?.code ?? 'no_user_returned');
    return NextResponse.json({ error: 'Invitation email could not be sent. Check Auth email delivery settings and try again.' }, { status: 502 });
  }

  const sentAt = new Date().toISOString();
  const { data: updated, error: updateError } = await table.update({ auth_user_id: invited.user.id, last_sent_at: sentAt })
    .eq('id', invitation.id).eq('status', 'pending').select(INVITATION_SELECT).single();
  if (updateError || !updated) {
    console.error('Organizer invitation record could not be synchronized after email delivery', updateError);
    return NextResponse.json({ error: 'The invitation was emailed, but its status could not be saved. Contact support before sending another invite.' }, { status: 500 });
  }

  try {
    await writeOrganizerInvitationAudit(authorization.context.user.id, updated, 'organizer_invitation_sent');
  } catch (auditError) {
    console.error('Organizer invitation audit write failed after email delivery', auditError);
    return NextResponse.json({ error: 'The invitation was sent, but its audit record could not be saved. Contact support.' }, { status: 500 });
  }
  return NextResponse.json({ ok: true, invitation: updated }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
}
