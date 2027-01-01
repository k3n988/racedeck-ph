import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { loadAuthContext } from '@/lib/auth/permissions';
import { createAdminClient } from '@/lib/supabase/admin';

const onlineWindowMs = 120_000;

async function authorizedOrganization(request: Request) {
  const context = await loadAuthContext();
  if (!context) return { response: NextResponse.json({ error: 'Authentication required.' }, { status: 401 }) };
  const organizationId = new URL(request.url).searchParams.get('organization_id');
  const membership = organizationId ? context.memberships.find((item) => item.organization_id === organizationId && item.is_active) : null;
  if (!membership) return { response: NextResponse.json({ error: 'Organization access required.' }, { status: 403 }) };
  return { context, membership, admin: createAdminClient() as unknown as SupabaseClient };
}

export async function POST(request: Request) {
  const access = await authorizedOrganization(request);
  if ('response' in access) return access.response ?? NextResponse.json({ error: 'Organization access required.' }, { status: 403 });
  const { error } = await access.admin.rpc('heartbeat_organization_member_presence', {
    p_organization_id: access.membership.organization_id,
    p_user_id: access.context.user.id,
  });
  if (error) {
    console.error('Organizer team presence heartbeat failed.');
    return NextResponse.json({ error: 'Online status could not be updated.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(request: Request) {
  const access = await authorizedOrganization(request);
  if ('response' in access) return access.response ?? NextResponse.json({ error: 'Organization access required.' }, { status: 403 });
  const cutoff = new Date(Date.now() - onlineWindowMs).toISOString();
  const { data, error } = await access.admin.from('organization_member_presence')
    .select('user_id')
    .eq('organization_id', access.membership.organization_id)
    .gte('last_seen_at', cutoff);
  if (error) {
    console.error('Organizer team presence could not be loaded.');
    return NextResponse.json({ error: 'Online status could not be loaded.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  return NextResponse.json({ onlineUserIds: (data ?? []).map((row) => row.user_id) }, { headers: { 'Cache-Control': 'no-store' } });
}
