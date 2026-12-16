import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { hasPermission, loadAuthContext } from '@/lib/auth/permissions';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

const PAGE_SIZE = 1000;

async function fetchAllPages<T>(fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await fetchPage(from, from + PAGE_SIZE - 1);
    if (error) return { data: null, error };
    const page = data ?? [];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return { data: rows, error: null };
  }
}

export async function GET(_request: Request, { params }: { params: { eventId: string } }) {
  const context = await loadAuthContext();
  if (!context) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  const supabase = await createClient();
  const { data: event, error: eventError } = await supabase.from('events').select('id,organization_id').eq('id', params.eventId).maybeSingle();
  if (eventError) return NextResponse.json({ error: 'Event access could not be checked.' }, { status: 500 });
  if (!event) return NextResponse.json({ error: 'Event not found' }, { status: 404 });
  const internal = context.internalRoles.includes('admin') || context.internalRoles.includes('super_admin');
  const [canEdit, canPublish] = internal ? [true, true] : await Promise.all([
    hasPermission(event.organization_id, 'upload_results', event.id),
    hasPermission(event.organization_id, 'publish_results', event.id),
  ]);
  if (!canEdit && !canPublish) return NextResponse.json({ error: 'Viewing race results requires upload_results or publish_results permission.' }, { status: 403 });
  const admin = createAdminClient();
  const [categoriesResult, batchesResult, maleCount, femaleCount, auditResult] = await Promise.all([
    fetchAllPages((from, to) => admin.from('race_categories').select('id,name,category_group_name,distance_km')
      .eq('event_id', event.id)
      .order('distance_km', { ascending: true, nullsFirst: false }).order('name').order('id').range(from, to)),
    fetchAllPages((from, to) => admin.from('result_batches').select('id,race_category_id,division,winner_limit,publication_status,row_count,valid_row_count,published_at,updated_at')
      .eq('event_id', event.id).eq('organization_id', event.organization_id).eq('entry_mode', 'manual')
      .order('updated_at', { ascending: false }).order('id').range(from, to)),
    admin.from('registrations').select('id', { count: 'exact', head: true }).eq('event_id', event.id).neq('status', 'cancelled').in('gender', ['male', 'm', 'man']),
    admin.from('registrations').select('id', { count: 'exact', head: true }).eq('event_id', event.id).neq('status', 'cancelled').in('gender', ['female', 'f', 'woman']),
    admin.from('event_result_audit_logs').select('id,result_batch_id,action,created_at,before_snapshot,after_snapshot')
      .eq('event_id', event.id).eq('organization_id', event.organization_id).order('created_at', { ascending: false }).limit(100),
  ]);
  if (categoriesResult.error || batchesResult.error || maleCount.error || femaleCount.error || auditResult.error) {
    console.error('Result group lookup failed', categoriesResult.error ?? batchesResult.error ?? maleCount.error ?? femaleCount.error ?? auditResult.error);
    return NextResponse.json({ error: 'Result groups could not be loaded. Refresh and try again.' }, { status: 500 });
  }
  const categories = categoriesResult.data ?? [];
  const batches = batchesResult.data ?? [];
  const divisions = ['overall', ...(maleCount.count ? ['male'] : []), ...(femaleCount.count ? ['female'] : [])];
  const auditLogs = auditResult.data ?? [];
  const groupIds = batches.map((batch) => batch.id);
  const rowsResult = groupIds.length
    ? await fetchAllPages((from, to) => admin.from('results').select('result_batch_id,registration_id,participant_display_name,bib_code,bib_number,gun_time,category_rank')
      .eq('event_id', event.id).eq('organization_id', event.organization_id).in('result_batch_id', groupIds)
      .order('category_rank').order('id').range(from, to))
    : { data: [], error: null };
  if (rowsResult.error) {
    console.error('Result entries could not be loaded', rowsResult.error);
    return NextResponse.json({ error: 'Result entries could not be loaded. Refresh and try again.' }, { status: 500 });
  }
  const rows = rowsResult.data ?? [];
  const categoryById = new Map((categories ?? []).map((category) => [category.id, category]));
  const entriesByGroup = new Map<string, typeof rows>();
  for (const row of rows ?? []) entriesByGroup.set(row.result_batch_id, [...(entriesByGroup.get(row.result_batch_id) ?? []), row]);
  return NextResponse.json({ categories: categories ?? [], divisions, groups: (batches ?? []).map((batch) => ({ ...batch, category: categoryById.get(batch.race_category_id ?? '') ?? null, entries: entriesByGroup.get(batch.id) ?? [] })), auditLogs: auditLogs ?? [], canEdit, canPublish }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
}

export async function POST(request: Request, { params }: { params: { eventId: string } }) {
  const context = await loadAuthContext();
  if (!context) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  const body = await request.json().catch(() => null) as { group_id?: string | null; race_category_id?: string; division?: string; winner_limit?: number; entries?: Array<{ rank: number; registration_id: string; finish_time?: string }> } | null;
  if (!body || !body.race_category_id || !['male', 'female', 'overall'].includes(body.division ?? '') || !Number.isInteger(body.winner_limit) || !Array.isArray(body.entries)) return NextResponse.json({ error: 'Complete the result group details before saving' }, { status: 400 });
  const supabase = await createClient();
  const { data: event, error: eventError } = await supabase.from('events').select('id,organization_id').eq('id', params.eventId).maybeSingle();
  if (eventError) return NextResponse.json({ error: 'Event access could not be checked.' }, { status: 500 });
  if (!event) return NextResponse.json({ error: 'Event not found' }, { status: 404 });
  const internal = context.internalRoles.includes('admin') || context.internalRoles.includes('super_admin');
  if (!internal && !(await hasPermission(event.organization_id, 'upload_results', event.id))) return NextResponse.json({ error: 'Saving results requires upload_results permission' }, { status: 403 });
  const { data, error } = await supabase.rpc('save_manual_result_group', { p_event_id: event.id, p_group_id: body.group_id ?? crypto.randomUUID(), p_race_category_id: body.race_category_id, p_division: body.division!, p_winner_limit: body.winner_limit!, p_entries: body.entries });
  if (error) {
    console.error('Manual result group save failed', error);
    return NextResponse.json({ error: 'Results could not be saved. Check the category, participant assignments, and rankings, then try again.' }, { status: 409 });
  }
  return NextResponse.json({ group_id: data, saved: true }, { status: body.group_id ? 200 : 201 });
}
