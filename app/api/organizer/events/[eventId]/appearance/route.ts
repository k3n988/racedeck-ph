import { NextResponse } from 'next/server';
import { requireOrganizerPermission } from '@/lib/auth/organizer-access';
import { membershipHasPermission } from '@/lib/auth/permissions';
import type { Database } from '@/types/database.types';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const pageModes = ['automatic', 'solid-adaptive', 'deep-adaptive', 'custom-solid', 'adaptive-gradient', 'custom-gradient'] as const;
const bannerModes = ['automatic', 'blurred-image', 'solid-matching', 'deep-adaptive', 'adaptive-gradient'] as const;
const isColor = (value: unknown): value is string => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);
function isSettings(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  const page = record.page as Record<string, unknown> | undefined;
  const banner = record.banner as Record<string, unknown> | undefined;
  const accent = record.accent as Record<string, unknown> | undefined;
  return record.version === 1 && !!page && !!banner
    && pageModes.includes(page.mode as typeof pageModes[number])
    && bannerModes.includes(banner.mode as typeof bannerModes[number])
    && (page.color === undefined || isColor(page.color))
    && (page.mode !== 'custom-solid' || isColor(page.color))
    && (page.gradientStart === undefined || isColor(page.gradientStart))
    && (page.gradientEnd === undefined || isColor(page.gradientEnd))
    && (page.mode !== 'custom-gradient' || (isColor(page.gradientStart) && isColor(page.gradientEnd)))
    && (banner.color === undefined || isColor(banner.color))
    && (accent === undefined || (
      ['automatic', 'racedeck-default', 'custom'].includes(String(accent.mode))
      && (accent.color === undefined || isColor(accent.color))
      && (accent.mode !== 'custom' || isColor(accent.color))
    ));
}

export async function GET(_request: Request, { params }: { params: { eventId: string } }) {
  const access = await requireOrganizerPermission('view_events', params.eventId);
  if ('response' in access) return access.response;
  const { data, error } = await access.admin.from('events').select('appearance_settings')
    .eq('id', params.eventId).eq('organization_id', access.membership.organization_id).maybeSingle();
  if (error) {
    // Give the preview a safe, stable signal when this database is missing the
    // feature column. Do not expose raw Postgres/PostgREST error text.
    const missingAppearanceColumn = error.code === '42703' || (error.code === 'PGRST204' && /appearance_settings/i.test(error.message));
    return NextResponse.json({
      error: missingAppearanceColumn ? 'Appearance settings are not available in this database yet.' : 'Appearance settings could not be loaded.',
      ...(missingAppearanceColumn ? { code: 'APPEARANCE_SCHEMA_MISSING' } : {}),
    }, { status: 500 });
  }
  if (!data) return NextResponse.json({ error: 'Event not found.' }, { status: 404 });
  return NextResponse.json({
    settings: data.appearance_settings ?? {},
    can_manage: membershipHasPermission(access.membership, 'manage_events', params.eventId),
  }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function PUT(request: Request, { params }: { params: { eventId: string } }) {
  const access = await requireOrganizerPermission('manage_events', params.eventId);
  if ('response' in access) return access.response;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 }); }
  const settings = (body as { settings?: unknown } | null)?.settings;
  if (!isSettings(settings)) return NextResponse.json({ error: 'Appearance settings are invalid.' }, { status: 400 });
  const db = access.admin as unknown as import('@supabase/supabase-js').SupabaseClient<Database>;
  const { data, error } = await db.from('events').update({ appearance_settings: settings as Database['public']['Tables']['events']['Update']['appearance_settings'] })
    .eq('id', params.eventId).eq('organization_id', access.membership.organization_id).select('appearance_settings').maybeSingle();
  if (error) return NextResponse.json({ error: 'Appearance settings could not be saved.' }, { status: 500 });
  if (!data) return NextResponse.json({ error: 'Event not found.' }, { status: 404 });
  return NextResponse.json({ settings: data.appearance_settings }, { headers: { 'Cache-Control': 'no-store' } });
}
