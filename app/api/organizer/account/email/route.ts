import { NextResponse } from 'next/server';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { loadAuthContext } from '@/lib/auth/permissions';

const schema = z.object({ email: z.string().trim().email().max(254), currentPassword: z.string().optional() }).strict();

export async function POST(request: Request) {
  const context = await loadAuthContext();
  if (!context?.user.email) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 });
  const newEmail = parsed.data.email.toLowerCase();
  if (newEmail === context.user.email.toLowerCase()) return NextResponse.json({ error: 'That is already your current email.' }, { status: 400 });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return NextResponse.json({ error: 'Email changes are temporarily unavailable.' }, { status: 503 });
  const auth = createSupabaseClient(url, key, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
  const { data: verified, error: verifyError } = await auth.auth.signInWithPassword({ email: context.user.email, password: parsed.data.currentPassword ?? '' });
  if (verifyError || verified.user?.id !== context.user.id) return NextResponse.json({ error: 'Current password is incorrect.' }, { status: 400 });
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? new URL(request.url).origin).replace(/\/$/, '');
  const { error } = await auth.auth.updateUser({ email: newEmail }, { emailRedirectTo: `${siteUrl}/auth/callback?next=%2Forganizer%2Faccount` });
  if (error) return NextResponse.json({ error: 'A verification email could not be sent. Check the address and try again.' }, { status: 400 });
  return NextResponse.json({ success: true, message: 'Check your inbox to verify the new email. Your email changes after verification.' });
}
