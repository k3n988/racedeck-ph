import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient as createAuthClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database.types';
import { loadAuthContext } from '@/lib/auth/permissions';
import { createAdminClient } from '@/lib/supabase/admin';
import { tryWriteOrganizationAudit } from '@/lib/audit/organization-audit';

export async function POST(request: Request, { params }: { params: { memberId: string } }) {
  const context = await loadAuthContext();
  if (!context) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  const membership = context.memberships[0];
  if (!membership || membership.role !== 'owner') {
    return NextResponse.json({ error: 'Only the organizer owner can resend staff invitations.' }, { status: 403 });
  }
  if (!z.string().uuid().safeParse(params.memberId).success) {
    return NextResponse.json({ error: 'Staff invitation not found.' }, { status: 404 });
  }

  const admin = createAdminClient();
  const { data: member, error: memberError } = await admin.from('organization_members')
    .select('id,user_id,role,is_active')
    .eq('id', params.memberId)
    .eq('organization_id', membership.organization_id)
    .maybeSingle();
  if (memberError) {
    console.error('Staff invitation resend membership lookup failed', memberError.code);
    return NextResponse.json({ error: 'Staff invitation could not be checked. Try again.' }, { status: 503 });
  }
  if (!member) return NextResponse.json({ error: 'Staff invitation not found.' }, { status: 404 });
  if (!member.is_active || member.role === 'owner') {
    return NextResponse.json({ error: 'Only active staff invitations can be resent.' }, { status: 409 });
  }

  const { data: authResult, error: authLookupError } = await admin.auth.admin.getUserById(member.user_id);
  const invitedUser = authResult?.user;
  if (authLookupError || !invitedUser) {
    console.error('Staff invitation resend account lookup failed', authLookupError?.code ?? 'user_not_found');
    return NextResponse.json({ error: 'Staff account could not be checked. Try again.' }, { status: 503 });
  }
  if (!invitedUser.email || !invitedUser.invited_at || invitedUser.last_sign_in_at) {
    return NextResponse.json({ error: 'This staff member has already accepted the invitation.' }, { status: 409 });
  }

  const authUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!authUrl || !anonKey) return NextResponse.json({ error: 'Invitation email service is not configured.' }, { status: 503 });
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? new URL(request.url).origin;
  const redirectTo = new URL('/auth/callback?next=%2Forganizer%2Fstaff-invite%2Faccept', siteUrl).toString();
  const mailer = createAuthClient<Database>(authUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { error: emailError } = await mailer.auth.signInWithOtp({
    email: invitedUser.email,
    options: {
      shouldCreateUser: false,
      emailRedirectTo: redirectTo,
      data: { racedeck_invite_flow: 'staff' },
    },
  });
  if (emailError) {
    console.error('Staff invitation resend through Supabase Auth failed', emailError.code);
    const rateLimited = emailError.code === 'over_email_send_rate_limit' || emailError.code === 'over_request_rate_limit';
    return NextResponse.json({ error: rateLimited ? 'Please wait before sending another invitation email.' : 'Invitation email could not be sent. Try again shortly.' }, { status: rateLimited ? 429 : 502 });
  }

  await tryWriteOrganizationAudit({
    context,
    organizationId: membership.organization_id,
    module: 'team_management',
    action: 'staff_invitation_resent',
    entityType: 'team_member',
    entityId: member.id,
    description: 'Resent a pending staff invitation email',
  });
  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
}
