import { NextResponse } from 'next/server';
import { requireInternalApiRoles } from '@/lib/auth/rbac';
import { loadAdminEventReminderPreview } from '@/lib/email/admin-event-reminder-preview';
import type { EventReminderDaysBefore } from '@/lib/email/event-reminder-template';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const access = await requireInternalApiRoles(['admin', 'super_admin']);
  if ('response' in access) return access.response;

  const url = new URL(request.url);
  const eventId = url.searchParams.get('event_id') ?? '';
  const rawDays = Number(url.searchParams.get('days_before'));
  const daysBefore = ([1, 3, 7] as const).find((days) => days === rawDays);
  const participantName = (url.searchParams.get('participant_name') ?? '').trim();
  if (!/^[0-9a-f-]{36}$/i.test(eventId) || !daysBefore || !participantName || participantName.length > 100) {
    return NextResponse.json({ error: 'Choose an event, reminder timing, and sample participant.' }, { status: 400 });
  }

  try {
    const preview = await loadAdminEventReminderPreview({ eventId, daysBefore: daysBefore as EventReminderDaysBefore, participantName });
    return NextResponse.json(preview, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'The reminder preview could not be rendered.' }, { status: 404 });
  }
}
