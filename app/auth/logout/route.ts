import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function POST(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const host = request.headers.get('host');
  const protocol = requestUrl.protocol.slice(0, -1);
  let expectedOrigin = requestUrl.origin;
  if (host) {
    try {
      expectedOrigin = new URL(`${protocol}://${host}`).origin;
    } catch {
      return NextResponse.json({ error: 'This sign-out request is not allowed.' }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
    }
  }
  const requestOrigin = request.headers.get('origin');
  const referer = request.headers.get('referer');
  let refererOrigin: string | null = null;
  if (referer) {
    try { refererOrigin = new URL(referer).origin; } catch { refererOrigin = null; }
  }
  const sameOriginRequest = requestOrigin
    ? requestOrigin === expectedOrigin
    : refererOrigin === expectedOrigin && request.headers.get('sec-fetch-site') !== 'cross-site';
  if (!sameOriginRequest) {
    return NextResponse.json({ error: 'This sign-out request is not allowed.' }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
  }

  const supabase = await createClient();
  await supabase.auth.signOut({ scope: 'local' });
  return NextResponse.redirect(new URL('/login', expectedOrigin), { status: 303, headers: { 'Cache-Control': 'no-store' } });
}
