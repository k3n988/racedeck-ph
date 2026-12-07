import { NextResponse } from 'next/server';
import { requireOrganizerPermission, errorResponse } from '@/lib/auth/organizer-access';
import type { SupabaseClient } from '@supabase/supabase-js';

export async function DELETE(_request: Request, { params }: { params: { eventId: string; imageId: string } }) {
  const auth = await requireOrganizerPermission('edit_events', params.eventId);
  if ('response' in auth) return auth.response;

  const { data: event, error: eventError } = await auth.admin.from('events')
    .select('review_status,lifecycle_status')
    .eq('id', params.eventId)
    .eq('organization_id', auth.membership.organization_id)
    .maybeSingle();
  if (eventError) return errorResponse(eventError, 'Checking event before removing poster');
  if (!event) return NextResponse.json({ error: 'Event not found' }, { status: 404 });
  if (event.review_status === 'pending_review') {
    return NextResponse.json({ error: 'Event posters cannot be changed while the event is locked for review.' }, { status: 409 });
  }

  const db = auth.admin as unknown as SupabaseClient;
  const { data: poster, error: posterError } = await db.from('event_content_images')
    .select('id,storage_path')
    .eq('id', params.imageId)
    .eq('event_id', params.eventId)
    .eq('organization_id', auth.membership.organization_id)
    .maybeSingle();
  if (posterError) return errorResponse(posterError, 'Loading event poster before removal');
  if (!poster) return NextResponse.json({ error: 'Event poster not found' }, { status: 404 });

  const { error: deleteError } = await db.from('event_content_images').delete()
    .eq('id', poster.id)
    .eq('event_id', params.eventId)
    .eq('organization_id', auth.membership.organization_id);
  if (deleteError) return errorResponse(deleteError, 'Removing event poster');

  const { error: storageError } = await auth.admin.storage.from('event-assets').remove([poster.storage_path]);
  if (storageError) console.error('[Removing organizer event poster from storage]', storageError);
  return NextResponse.json({ removed: true, storage_cleanup_pending: Boolean(storageError) });
}
