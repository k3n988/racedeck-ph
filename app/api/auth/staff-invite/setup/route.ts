import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const passwordSchema = z.object({
  password: z.string().min(8, 'Use at least 8 characters.').max(128),
  confirm_password: z.string().min(1, 'Confirm your password.'),
}).strict().superRefine((value, context) => {
  if (value.password !== value.confirm_password) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['confirm_password'], message: 'Passwords do not match.' });
  }
  if (!/[a-z]/i.test(value.password) || !/[0-9]/.test(value.password) || !/[^A-Za-z0-9\s]/.test(value.password)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['password'], message: 'Use a mix of letters, numbers, and a special character.' });
  }
});

async function getSetupUser() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { ok: false as const, response: NextResponse.json({ error: 'Open the latest staff invitation link to continue.' }, { status: 401 }) };
  if (user.app_metadata?.password_enabled !== false) {
    return { ok: false as const, response: NextResponse.json({ error: 'Password setup is not required for this account.' }, { status: 409 }) };
  }

  const admin = createAdminClient();
  const { data: membership, error: membershipError } = await admin.from('organization_members')
    .select('id').eq('user_id', user.id).eq('is_active', true).neq('role', 'owner').limit(1).maybeSingle();
  if (membershipError) {
    console.error('Staff account setup membership check failed', membershipError.code);
    return { ok: false as const, response: NextResponse.json({ error: 'Staff access could not be verified. Try again shortly.' }, { status: 503 }) };
  }
  if (!membership) return { ok: false as const, response: NextResponse.json({ error: 'This account does not have an active staff invitation.' }, { status: 403 }) };

  return { ok: true as const, supabase, admin, user };
}

export async function GET() {
  const result = await getSetupUser();
  if (!result.ok) return result.response;
  return NextResponse.json({ email: result.user.email ?? '', accountSetupRequired: true }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  if (!origin || new URL(origin).origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: 'Refresh this page and try again.' }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
  }

  const parsed = passwordSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json({ error: issue?.message ?? 'Check your password details.', field: issue?.path[0] ?? null }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }

  const result = await getSetupUser();
  if (!result.ok) return result.response;
  const { data: updated, error: passwordError } = await result.supabase.auth.updateUser({ password: parsed.data.password });
  if (passwordError || !updated.user || updated.user.id !== result.user.id) {
    console.warn('Staff account password setup failed', passwordError?.code ?? 'no_user_returned');
    return NextResponse.json({ error: passwordError?.message.toLowerCase().includes('weak') ? 'Choose a stronger password and try again.' : 'Your password could not be saved. Try again.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }

  const metadata = updated.user.app_metadata ?? result.user.app_metadata ?? {};
  const { error: metadataError } = await result.admin.auth.admin.updateUserById(result.user.id, {
    app_metadata: { ...metadata, password_enabled: true },
  });
  if (metadataError) {
    console.error('Staff account password setup state could not be saved', metadataError.code);
    return NextResponse.json({ error: 'Your password was saved, but account setup could not be finalized. Try again shortly.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }

  const { error: signOutError } = await result.supabase.auth.signOut();
  if (signOutError) {
    console.warn('Staff account setup session could not be cleared', signOutError.code);
    return NextResponse.json({ error: 'Your password is ready. Open the login page and sign in with your new password.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
}
