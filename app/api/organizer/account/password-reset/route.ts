import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { loadAuthContext } from '@/lib/auth/permissions';

export async function POST(request: Request) {
  const context = await loadAuthContext();
  if (!context?.user.email) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  const supabase = await createClient();
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? new URL(request.url).origin).replace(/\/$/, '');
  const { error } = await supabase.auth.resetPasswordForEmail(context.user.email, { redirectTo: `${siteUrl}/auth/callback?next=%2Freset-password` });
  if (error) return NextResponse.json({ error: 'Password reset email could not be sent. Please try again.' }, { status: 400 });
  return NextResponse.json({ success: true, message: 'Password reset link sent to your email.' });
}
