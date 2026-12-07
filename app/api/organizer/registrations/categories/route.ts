import { NextResponse } from 'next/server';
import { requireOrganizerPermission } from '@/lib/auth/organizer-access';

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

export async function GET(request: Request) {
  const auth = await requireOrganizerPermission('view_participants');
  if ('response' in auth) return auth.response;

  const eventId = new URL(request.url).searchParams.get('eventId')?.trim() ?? '';
  const { data: events, error: eventError } = await fetchAllPages<{ id: string; name: string }>((from, to) => auth.admin.from('events').select('id,name').eq('organization_id', auth.membership.organization_id).order('event_date', { ascending: false }).order('id').range(from, to));
  if (eventError) {
    console.error('Organizer registration categories: event query failed', eventError);
    return NextResponse.json({ error: 'Race categories could not be loaded.' }, { status: 500 });
  }
  const allowedEvents = (events ?? []).filter((event) => !auth.membership.restricted_event_ids || auth.membership.restricted_event_ids.includes(event.id));
  if (eventId && !allowedEvents.some((event) => event.id === eventId)) return NextResponse.json({ error: 'Event is outside your organization scope.' }, { status: 403 });
  const targetEvents = allowedEvents.filter((event) => !eventId || event.id === eventId);
  const eventIds = targetEvents.map((event) => event.id);
  if (!eventIds.length) return NextResponse.json({ categories: [] }, { headers: { 'Cache-Control': 'private, no-store' } });

  const { data: categories, error } = await fetchAllPages<{ id: string; name: string; event_id: string }>((from, to) => auth.admin.from('race_categories').select('id,name,event_id').in('event_id', eventIds).order('name').order('id').range(from, to));
  if (error) {
    console.error('Organizer registration categories: category query failed', error);
    return NextResponse.json({ error: 'Race categories could not be loaded.' }, { status: 500 });
  }
  const eventNames = new Map(targetEvents.map((event) => [event.id, event.name]));
  return NextResponse.json({ categories: (categories ?? []).map((category) => ({ ...category, event_name: eventNames.get(category.event_id) ?? '' })) }, { headers: { 'Cache-Control': 'private, no-store' } });
}
