import { NextResponse } from 'next/server';
import { requireInternalApiRoles } from '@/lib/auth/rbac';
import { createAdminClient } from '@/lib/supabase/admin';
import { getPlatformHealth } from '@/lib/admin/platform-health';

export const dynamic = 'force-dynamic';

export async function GET() {
  const access = await requireInternalApiRoles(['super_admin']);
  if ('response' in access) return access.response;
  const admin = createAdminClient();
  const cutoff = new Date(Date.now() - 30_000).toISOString();
  const { count, error: limitError } = await admin.from('audit_logs').select('id', { head: true, count: 'exact' })
    .eq('actor_user_id', access.context.user.id).eq('action', 'system_health_refreshed').gte('occurred_at', cutoff);
  if (limitError) return NextResponse.json({ error: 'System status could not be refreshed.' }, { status: 503 });
  if ((count ?? 0) > 0) return NextResponse.json({ error: 'Please wait 30 seconds before refreshing system status again.' }, { status: 429, headers: { 'Retry-After': '30', 'Cache-Control': 'no-store' } });

  const health = await getPlatformHealth();
  const { error } = await admin.from('audit_logs').insert({ actor_user_id: access.context.user.id, actor_role_context: 'super_admin', action: 'system_health_refreshed', resource_type: 'platform_setting', new_values: { result: 'completed' } });
  if (error) return NextResponse.json({ error: 'System status could not be refreshed.' }, { status: 503 });
  return NextResponse.json(health, { headers: { 'Cache-Control': 'private, no-store' } });
}
