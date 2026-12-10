import { NextResponse } from 'next/server';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { loadAuthContext } from '@/lib/auth/permissions';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

const schema = z.object({ currentPassword: z.string().optional(), newPassword: z.string().min(12).max(128) }).strict();

export async function POST(request: Request) {
  const context = await loadAuthContext();
  if (!context?.user.email) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Use a new password with at least 12 characters.' }, { status: 400 });
  const password = parsed.data.newPassword;
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password)) return NextResponse.json({ error: 'Include at least one uppercase letter, one lowercase letter, and one number.' }, { status: 400 });
  let updateError: Error | null = null;
  if (parsed.data.currentPassword) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return NextResponse.json({ error: 'Password changes are temporarily unavailable.' }, { status: 503 });
    const auth = createSupabaseClient(url, key, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
    const { data: verified, error: verifyError } = await auth.auth.signInWithPassword({ email: context.user.email, password: parsed.data.currentPassword });
    if (verifyError || verified.user?.id !== context.user.id) return NextResponse.json({ error: 'Current password is incorrect.' }, { status: 400 });
    const { error } = await auth.auth.updateUser({ password });
    updateError = error;
  } else {
    const supabase = await createClient();
    const { error } = await supabase.auth.updateUser({ password });
    updateError = error;
  }
  if (updateError) return NextResponse.json({ error: 'code' in updateError && updateError.code === 'reauthentication_needed' ? 'Please sign in again before changing your password.' : 'Password could not be changed. Please try again.' }, { status: 400 });
  await createAdminClient().auth.admin.updateUserById(context.user.id, {
    app_metadata: { ...context.user.app_metadata, password_enabled: true },
  });
  return NextResponse.json({ success: true });
}
