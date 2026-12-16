import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { RACEDECK_TERMS_VERSION } from '@/lib/legal/document-versions';

const acceptanceSchema = z.object({
  email: z.string().trim().email().max(320),
  token_hash: z.string().trim().min(20).max(512).optional(),
  access_token: z.string().trim().min(32).max(4096).optional(),
  type: z.enum(['invite', 'magiclink']),
  password: z.string().min(8, 'Use at least 8 characters.').max(128),
  confirm_password: z.string().min(1, 'Confirm your password.'),
  accept_terms_of_service: z.literal(true),
}).strict().superRefine((value, context) => {
  if (Boolean(value.token_hash) === Boolean(value.access_token)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['token_hash'], message: 'Use exactly one valid invitation credential.' });
  }
  if (value.password !== value.confirm_password) context.addIssue({ code: z.ZodIssueCode.custom, path: ['confirm_password'], message: 'Passwords do not match.' });
  if (!/[a-z]/i.test(value.password) || !/[0-9]/.test(value.password) || !/[^A-Za-z0-9\s]/.test(value.password)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['password'], message: 'Use a mix of letters, numbers, and a special character.' });
  }
});

function invitationTable(admin: ReturnType<typeof createAdminClient>) {
  return (admin as unknown as SupabaseClient).from('organizer_invitations');
}

const INVITATION_SELECT = 'id,email,status,invited_by,auth_user_id,organization_id,created_at,expires_at,accepted_at,revoked_at,last_sent_at,resend_count,account_setup_completed_at';
const activationMessage = 'Your account has been activated successfully. Log in to complete your organizer profile.';

async function recordTermsAcceptance(admin: ReturnType<typeof createAdminClient>, userId: string, invitationId: string) {
  const { data: existingUser, error: lookupError } = await admin.auth.admin.getUserById(userId);
  if (lookupError || !existingUser.user) return false;
  const metadata = existingUser.user.app_metadata ?? {};
  const prior = Array.isArray(metadata.racedeck_legal_acceptances) ? metadata.racedeck_legal_acceptances : [];
  const acceptance = {
    document: 'terms_of_service',
    version: RACEDECK_TERMS_VERSION,
    accepted_at: new Date().toISOString(),
    source: 'organizer_invitation_setup',
    invitation_id: invitationId,
  };
  const alreadyRecorded = prior.some((entry) => entry && typeof entry === 'object'
    && 'document' in entry && entry.document === acceptance.document
    && 'version' in entry && entry.version === acceptance.version
    && 'source' in entry && entry.source === acceptance.source
    && 'invitation_id' in entry && entry.invitation_id === acceptance.invitation_id);
  if (alreadyRecorded) return true;
  const updated = await admin.auth.admin.updateUserById(userId, {
    app_metadata: { ...metadata, racedeck_legal_acceptances: [...prior, acceptance] },
  });
  return !updated.error && updated.data.user?.id === userId;
}

export async function POST(request: Request) {
  const parsed = acceptanceSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json({ error: issue?.message ?? 'Check the invitation and password details.', field: issue?.path[0] ?? null }, { status: 400 });
  }
  const email = parsed.data.email.toLowerCase();
  const admin = createAdminClient();
  const table = invitationTable(admin);
  const { data: invitation, error: invitationError } = await table.select(INVITATION_SELECT)
    .eq('email', email).order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (invitationError) {
    console.error('Organizer invitation acceptance lookup failed', invitationError);
    return NextResponse.json({ error: 'This invitation could not be checked. Contact the person who invited you.' }, { status: 503 });
  }
  if (!invitation) return NextResponse.json({ error: 'This invitation is invalid, already used, or no longer active.' }, { status: 410 });
  if (invitation.status === 'pending' && new Date(invitation.expires_at).getTime() <= Date.now()) {
    await table.update({ status: 'expired' }).eq('id', invitation.id).eq('status', 'pending');
    return NextResponse.json({ error: 'This invitation has expired. Ask a RaceDeck administrator to send a new one.' }, { status: 410 });
  }
  if (!['pending', 'accepted'].includes(invitation.status)) {
    return NextResponse.json({ error: 'This invitation is invalid, expired, or revoked. Ask a RaceDeck administrator for help.' }, { status: 410 });
  }

  const supabase = await createClient();
  const { data: currentSession } = await supabase.auth.getUser();
  let user = currentSession.user;
  let shouldSignOutOnMismatch = Boolean(user);
  let usedAccessToken = false;
  if (invitation.status === 'accepted') {
    if (!user || user.id !== invitation.auth_user_id || user.email?.trim().toLowerCase() !== email) {
      return NextResponse.json({ error: 'This invitation has already been used. Log in with your new password.' }, { status: 410 });
    }
    if (!await recordTermsAcceptance(admin, user.id, invitation.id)) {
      return NextResponse.json({ error: 'Your agreement could not be recorded. Try again shortly.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) return NextResponse.json({ error: 'Your account is active. Sign out, then log in with your new password.' }, { status: 503 });
    return NextResponse.json({ ok: true, message: activationMessage }, { headers: { 'Cache-Control': 'no-store' } });
  }

  if (parsed.data.access_token) {
    const { data: verifiedAccess, error: accessError } = await admin.auth.getUser(parsed.data.access_token);
    if (accessError || !verifiedAccess.user) {
      console.warn('Organizer invite access token verification failed', accessError?.code ?? 'no_user');
      return NextResponse.json({ error: 'This invitation link is invalid, expired, or already used. Ask a RaceDeck administrator to resend it.' }, { status: 410 });
    }
    if (user && user.id !== verifiedAccess.user.id) {
      return NextResponse.json({ error: 'Sign out of the other account, then reopen this invitation link.' }, { status: 403 });
    }
    user = verifiedAccess.user;
    usedAccessToken = true;
  } else if (!user && parsed.data.token_hash) {
    const { data: verified, error: verifyError } = await supabase.auth.verifyOtp({ token_hash: parsed.data.token_hash, type: parsed.data.type });
    if (verifyError || !verified.user || !verified.session) {
      console.warn('Organizer invite verification failed', verifyError?.code ?? 'no_user_or_session');
      return NextResponse.json({ error: 'This invitation link is invalid, expired, or already used. Ask a RaceDeck administrator to resend it.' }, { status: 410 });
    }
    user = verified.user;
    shouldSignOutOnMismatch = true;
  }
  if (!user) {
    return NextResponse.json({ error: 'This invitation link is invalid, expired, or already used. Ask a RaceDeck administrator to resend it.' }, { status: 410 });
  }
  if (user.email?.trim().toLowerCase() !== email || (invitation.auth_user_id && invitation.auth_user_id !== user.id)) {
    if (shouldSignOutOnMismatch) await supabase.auth.signOut();
    return NextResponse.json({ error: 'This invitation belongs to a different email address.' }, { status: 403 });
  }

  const passwordUpdate = usedAccessToken
    ? await admin.auth.admin.updateUserById(user.id, { password: parsed.data.password })
    : await supabase.auth.updateUser({ password: parsed.data.password });
  if (passwordUpdate.error || !passwordUpdate.data.user || passwordUpdate.data.user.id !== user.id) {
    const passwordError = passwordUpdate.error;
    console.warn('Organizer invite password update failed', passwordError?.code ?? 'no_user_returned');
    return NextResponse.json({ error: passwordError?.message.toLowerCase().includes('weak') ? 'Choose a stronger password and try again.' : 'The password could not be saved. Try again.' }, { status: 400 });
  }

  const service = admin as unknown as SupabaseClient;
  // An Auth invite can be created even if the API's follow-up invitation row
  // update failed. Bind that verified identity while still pending so the
  // atomic RPC can enforce the same user id. This grants no access by itself.
  if (!invitation.auth_user_id) {
    const { error: bindError } = await table.update({ auth_user_id: user.id })
      .eq('id', invitation.id).eq('status', 'pending').is('auth_user_id', null).gt('expires_at', new Date().toISOString());
    if (bindError) {
      console.error('Organizer invite identity could not be bound', bindError.code);
      return NextResponse.json({ error: 'Your account could not be activated yet. Try again shortly.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
  }
  // Persist the affirmative agreement before the acceptance RPC grants organization access.
  // If the RPC fails, the user can retry; the accepted version remains recorded and this
  // operation is idempotent for the invitation/version pair.
  if (!await recordTermsAcceptance(admin, user.id, invitation.id)) {
    console.error('Organizer Terms acceptance could not be recorded');
    return NextResponse.json({ error: 'Your agreement could not be recorded. Try again shortly.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  const { data: organizationId, error: acceptanceError } = await service.rpc('accept_organizer_invitation', {
    p_invitation_id: invitation.id,
    p_auth_user_id: user.id,
    p_email: email,
  });
  if (acceptanceError || typeof organizationId !== 'string') {
    const errorCode = acceptanceError && 'code' in acceptanceError ? String(acceptanceError.code) : '';
    console.error('Organizer invite transaction failed', errorCode || 'no_organization_returned');
    // Keep the verified session so the invitee can retry after a transient DB
    // failure. The RPC is atomic and grants no membership unless it commits.
    return NextResponse.json({ error: errorCode === 'P0001' ? 'This invitation expired or was revoked. Ask a RaceDeck administrator to send a new one.' : 'Your account could not be activated yet. Your verified session is safe; try again shortly.' }, { status: errorCode === 'P0001' ? 410 : 503, headers: { 'Cache-Control': 'no-store' } });
  }

  if (shouldSignOutOnMismatch) {
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) {
      console.warn('Temporary organizer invite session could not be cleared', signOutError.code);
      return NextResponse.json({ error: 'Your account is active. Sign out, then log in with your new password.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
  }
  return NextResponse.json({ ok: true, message: activationMessage, organizationId }, { headers: { 'Cache-Control': 'no-store' } });
}
