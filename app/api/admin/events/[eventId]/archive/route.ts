import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { loadAuthContext } from '@/lib/auth/permissions';
import { createAdminClient } from '@/lib/supabase/admin';

const eventIdSchema = z.string().uuid();

export async function POST(_request: Request, { params }: { params: { eventId: string } }) {
  const context = await loadAuthContext();
  if (!context) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  if (!context.internalRoles.some((role) => role === 'admin' || role === 'super_admin')) {
    return NextResponse.json({ error: 'RaceDeck admin permission required' }, { status: 403 });
  }
  if (!eventIdSchema.safeParse(params.eventId).success) {
    return NextResponse.json({ error: 'Invalid event ID' }, { status: 400 });
  }

  const db = createAdminClient();
  const archiveAdminEvent = db.rpc as unknown as (name: string, args: {
    p_event_id: string;
    p_actor_user_id: string;
  }) => Promise<{ error: { code?: string; message?: string } | null }>;
  const { error } = await archiveAdminEvent.call(db, 'archive_admin_event', {
    p_event_id: params.eventId,
    p_actor_user_id: context.user.id,
  });
  if (error) {
    console.error('[Admin event archive] Archive failed', error);
    if (error.code === '42501') return NextResponse.json({ error: 'RaceDeck admin permission required.' }, { status: 403 });
    if (error.code === 'P0002') return NextResponse.json({ error: 'Event not found.' }, { status: 404 });
    if (error.code === 'P0001') return NextResponse.json({ error: error.message ?? 'Event could not be archived.' }, { status: 409 });
    if (error.code === 'PGRST202') return NextResponse.json({ error: 'Event archiving is unavailable until the pending Supabase migration is applied.' }, { status: 503 });
    return NextResponse.json({ error: 'Event could not be archived. Please try again.' }, { status: 500 });
  }

  revalidatePath('/admin/dashboard');
  revalidatePath('/admin/events');
  revalidatePath(`/admin/events/${params.eventId}`);
  revalidatePath(`/organizer/events/${params.eventId}`);
  revalidatePath('/');
  revalidatePath('/events');
  return NextResponse.json({ ok: true, auditRecorded: true }, { headers: { 'Cache-Control': 'no-store' } });
}
