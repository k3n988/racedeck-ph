import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { requireOrganizerPermission } from '@/lib/auth/organizer-access';
import { createClient } from '@/lib/supabase/server';
import { eventPlatformLinkIsValid, type EventSocialLinks } from '@/lib/events/event-social-links';

const schema = z.object({ action: z.enum(['submit', 'publish']) });

export async function POST(request: Request, { params }: { params: { eventId: string } }) {
  const access = await requireOrganizerPermission('submit_events', params.eventId);
  if ('response' in access) return access.response;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid event action' }, { status: 400 });

  if (parsed.data.action === 'submit') {
    const { data: event, error: eventError } = await access.admin.from('events').select('social_links').eq('id', params.eventId).eq('organization_id', access.membership.organization_id).maybeSingle();
    if (eventError) return NextResponse.json({ error: 'Event contact details could not be checked.' }, { status: 500 });
    if (!event) return NextResponse.json({ error: 'Event not found.' }, { status: 404 });
    const contact = (event.social_links ?? {}) as EventSocialLinks;
    if (!eventPlatformLinkIsValid('facebook', contact.facebook ?? '')) {
      return NextResponse.json({ error: 'Add a valid Facebook link in Event Details before submitting for review.' }, { status: 409 });
    }
    const db = access.admin as unknown as SupabaseClient;
    const [categoriesResult, kitsResult, postersResult] = await Promise.all([
      access.admin.from('race_categories').select('id,distance_km').eq('event_id', params.eventId),
      access.admin.from('race_kit_configs').select('category_id,status,race_kit_items(item_name,is_active)').eq('event_id', params.eventId),
      db.from('event_content_images').select('id', { count: 'exact', head: true }).eq('event_id', params.eventId),
    ]);
    const { data: categories, error: categoriesError } = categoriesResult;
    const { data: kits, error: kitsError } = kitsResult;
    const { count: posterCount, error: postersError } = postersResult;
    if (categoriesError || kitsError || postersError) return NextResponse.json({ error: 'Event setup could not be checked. Please try again.' }, { status: 500 });
    if ((posterCount ?? 0) < 1) return NextResponse.json({ error: 'Upload at least one event poster before submitting for review.' }, { status: 409 });
    const configuredCategories = new Set((kits ?? []).filter((kit) => kit.status === 'active' && kit.category_id && kit.race_kit_items?.some((item) => item.is_active && item.item_name?.trim())).map((kit) => kit.category_id));
    if (!(categories ?? []).length || (categories ?? []).some((category) => category.distance_km !== null && !configuredCategories.has(category.id))) {
      return NextResponse.json({ error: 'Add and save at least one inclusion for every race category before submitting for review.' }, { status: 409 });
    }
  }

  const supabase = await createClient();
  const { data, error } = parsed.data.action === 'submit'
    ? await supabase.rpc('submit_event_for_review', { p_event_id: params.eventId })
    : await supabase.rpc('publish_event', { p_event_id: params.eventId });
  if (error) {
    console.error('[Organizer event workflow]', error);
    return NextResponse.json({ error: error.code === 'P0001' ? error.message : 'Event action could not be completed' }, { status: error.code === 'P0001' ? 409 : 500 });
  }
  return NextResponse.json({ status: data });
}
