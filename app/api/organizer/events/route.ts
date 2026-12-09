import { NextResponse } from 'next/server';
import { requireOrganizerPermission, errorResponse } from '@/lib/auth/organizer-access';
import { effectiveAvailability } from '@/lib/public/events';
import { parseEventSocialLinks } from '@/lib/events/event-social-links';
import { encodeReminderContent } from '@/lib/email/reminder-content';
import { tryWriteOrganizationAudit } from '@/lib/audit/organization-audit';
const EVENT_FIELDS = 'id,organization_id,slug,name,logo_url,banner_url,event_date,venue,address,lifecycle_status,review_status,registration_availability,registration_opens_at,registration_closes_at,overall_capacity,is_featured,created_at,updated_at';
const EVENT_PAGE_SIZES = [10, 20, 50] as const;
const DATABASE_PAGE_SIZE = 1000;

async function fetchAllPages<T>(fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const rows: T[] = [];
  for (let from = 0; ; from += DATABASE_PAGE_SIZE) {
    const { data, error } = await fetchPage(from, from + DATABASE_PAGE_SIZE - 1);
    if (error) return { data: null, error };
    const page = data ?? [];
    rows.push(...page);
    if (page.length < DATABASE_PAGE_SIZE) return { data: rows, error: null };
  }
}

function dateBoundary(value: string | null, end = false) {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const [year, month, day] = value.split('-').map(Number);
  const calendarDate = new Date(Date.UTC(year, month - 1, day));
  if (calendarDate.getUTCFullYear() !== year || calendarDate.getUTCMonth() + 1 !== month || calendarDate.getUTCDate() !== day) return undefined;
  const timestamp = Date.parse(`${value}T00:00:00+08:00`) + (end ? 86400000 : 0);
  return new Date(timestamp).toISOString();
}

export async function GET(request: Request) {
  const auth = await requireOrganizerPermission('view_events');
  if ('response' in auth) return auth.response;

  try {
    const params = new URL(request.url).searchParams;
    const search = params.get('search')?.trim();
    const lifecycleStatus = params.get('lifecycle_status')?.trim();
    const eventId = params.get('eventId')?.trim();
    const from = params.get('from');
    const to = params.get('to');
    const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1);
    const requestedPageSize = Number.parseInt(params.get('page_size') ?? '10', 10);
    const pageSize = EVENT_PAGE_SIZES.includes(requestedPageSize as typeof EVENT_PAGE_SIZES[number]) ? requestedPageSize : EVENT_PAGE_SIZES[0];
    let query = auth.admin
      .from('events')
      .select(EVENT_FIELDS, { count: 'exact' })
      .eq('organization_id', auth.membership.organization_id)
      .is('admin_removed_at', null)
      .order('event_date', { ascending: true })
      .order('id', { ascending: true });

    if (auth.membership.restricted_event_ids) query = query.in('id', auth.membership.restricted_event_ids);
    if (search) query = query.ilike('name', `%${search.replace(/[%_]/g, '\\$&')}%`);
    if (eventId) query = query.eq('id', eventId);
    const allowedStatuses = ['draft', 'published', 'ongoing', 'completed', 'cancelled', 'archived'];
    const lifecycleStatuses = lifecycleStatus?.split(',').map((status) => status.trim()).filter(Boolean);
    if (lifecycleStatuses?.some((status) => !allowedStatuses.includes(status))) return NextResponse.json({ error: 'Choose a valid event status.' }, { status: 400 });
    if (lifecycleStatuses?.length === 1) query = query.eq('lifecycle_status', lifecycleStatuses[0] as never);
    else if (lifecycleStatuses && lifecycleStatuses.length > 1) query = query.in('lifecycle_status', lifecycleStatuses as never);
    const fromBoundary = dateBoundary(from);
    const toBoundary = dateBoundary(to, true);
    if ((from && !fromBoundary) || (to && !toBoundary) || (fromBoundary && toBoundary && fromBoundary >= toBoundary)) return NextResponse.json({ error: 'Choose a valid event date range.' }, { status: 400 });
    if (fromBoundary) query = query.gte('created_at', fromBoundary);
    if (toBoundary) query = query.lt('created_at', toBoundary);
    const { data: events, count, error } = await query.range((page - 1) * pageSize, page * pageSize - 1);
    if (error) return errorResponse(error, 'Organizer events query');

    const ids = (events ?? []).map((event) => event.id);
    const [registrationsResult, paymentsResult, categoriesResult] = await Promise.all([
      ids.length
        ? fetchAllPages((from, to) => auth.admin.from('registrations').select('event_id,status').in('event_id', ids).order('event_id').order('id').range(from, to))
        : Promise.resolve({ data: [], error: null }),
      ids.length
        ? fetchAllPages((from, to) => auth.admin.from('payments').select('event_id,amount_paid,amount_refunded,status').in('event_id', ids).order('event_id').order('id').range(from, to))
        : Promise.resolve({ data: [], error: null }),
      ids.length
        ? fetchAllPages((from, to) => auth.admin.from('race_categories').select('event_id,max_slots,confirmed_count').in('event_id', ids).order('event_id').order('id').range(from, to))
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (registrationsResult.error) return errorResponse(registrationsResult.error, 'Event registrations query');
    if (paymentsResult.error) return errorResponse(paymentsResult.error, 'Event payments query');
    if (categoriesResult.error) return errorResponse(categoriesResult.error, 'Event categories query');

    const registrations = registrationsResult.data ?? [];
    const payments = paymentsResult.data ?? [];
    const categories = categoriesResult.data ?? [];

    return NextResponse.json({
      events: (events ?? []).map((event) => {
        const eventCategories = categories.filter((row) => row.event_id === event.id);
        const categoryCapacity = eventCategories.some((row) => row.max_slots === null)
          ? null
          : eventCategories.reduce((sum, row) => sum + Number(row.max_slots ?? 0), 0);
        return {
        ...event,
        registration_availability: effectiveAvailability(event),
        registrations_count: registrations.filter((row) => row.event_id === event.id).length,
        confirmed_count: registrations.filter((row) => row.event_id === event.id && row.status === 'confirmed').length,
        gross_sales: payments
          .filter((row) => row.event_id === event.id && ['succeeded', 'partially_refunded', 'refunded'].includes(row.status))
          .reduce((sum, row) => sum + Number(row.amount_paid ?? 0), 0),
        capacity: eventCategories.length ? categoryCapacity : event.overall_capacity,
      }; }),
      total: count ?? 0,
      pagination: { page, page_size: pageSize, page_count: Math.max(1, Math.ceil((count ?? 0) / pageSize)) },
    });
  } catch (error) {
    return errorResponse(error, 'Organizer events request');
  }
}
export async function POST(request: Request) {
  const auth = await requireOrganizerPermission('create_events');
  if ('response' in auth) return auth.response;

  try {
    const body = await request.json();
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const slug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : '';
    const eventDate = typeof body.event_date === 'string' ? body.event_date : '';
    const { links: socialLinks, error: socialLinksError } = parseEventSocialLinks(body.social_links);
    if (socialLinksError) return NextResponse.json({ error: socialLinksError }, { status: 400 });

    const parsedDay = /^\d{4}-\d{2}-\d{2}$/.test(eventDate) ? new Date(`${eventDate}T00:00:00Z`) : null;
    if (!name || name.length > 160 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 180 ||
      !parsedDay || Number.isNaN(parsedDay.getTime()) || parsedDay.toISOString().slice(0, 10) !== eventDate) {
      return NextResponse.json({ error: 'Name, slug, and event date are required' }, { status: 400 });
    }

    const opensAt = typeof body.registration_opens_at === 'string' ? Date.parse(body.registration_opens_at) : null;
    const closesAt = typeof body.registration_closes_at === 'string' ? Date.parse(body.registration_closes_at) : null;
    const eventDayEnd = Date.parse(`${eventDate}T00:00:00+08:00`) + 24 * 60 * 60 * 1000;
    if ((opensAt !== null || closesAt !== null) &&
      (opensAt === null || closesAt === null || !Number.isFinite(opensAt) || !Number.isFinite(closesAt) || opensAt >= closesAt || closesAt > eventDayEnd)) {
      return NextResponse.json({ error: 'Registration must have valid opening and closing dates, in order, closing no later than the event day.' }, { status: 400 });
    }
    if (body.overall_capacity != null && (!Number.isInteger(body.overall_capacity) || body.overall_capacity <= 0 || body.overall_capacity > 2147483647)) {
      return NextResponse.json({ error: 'Overall capacity must be a positive whole number within the supported limit.' }, { status: 400 });
    }
    const timeFields = ['start_time', 'assembly_time', 'gun_start_time', 'cutoff_time'] as const;
    for (const field of timeFields) {
      const value = body[field];
      if (value !== undefined && value !== null && value !== '' &&
        (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value))) {
        return NextResponse.json({ error: `${field.replaceAll('_', ' ')} must be a valid time` }, { status: 400 });
      }
    }

    // The wizard saves related setup only after the event row exists. Check
    // feature columns first so an older hosted schema cannot create a draft
    // that immediately fails during category, question, or banner saving.
    const featureChecks = [
      { label: 'race category pricing and groups', query: () => auth.admin.from('race_categories').select('category_group_name,registration_opens_at,registration_closes_at,early_bird_fee,early_bird_deadline').limit(0) },
      { label: 'registration question sections', query: () => auth.admin.from('event_registration_fields').select('section_key').limit(0) },
      { label: 'banner positioning', query: () => auth.admin.from('events').select('banner_position_x,banner_position_y,banner_zoom').limit(0) },
      { label: 'email reminder settings', query: () => auth.admin.from('event_reminder_settings').select('id').limit(0) },
    ];
    const featureResults = await Promise.all(featureChecks.map(async (check) => ({ label: check.label, error: (await check.query()).error })));
    const unavailable = featureResults.filter((result) => result.error);
    if (unavailable.length) {
      console.error('[Creating organizer event] Supabase schema is incomplete', unavailable);
      return NextResponse.json({ error: `Event setup is unavailable until pending Supabase migrations are applied: ${unavailable.map((result) => result.label).join(', ')}.` }, { status: 503 });
    }

    const { data, error } = await auth.admin.from('events').insert({
      organization_id: auth.membership.organization_id,
      name,
      slug,
      event_date: eventDate,
      lifecycle_status: 'draft',
      review_status: 'not_submitted',
      venue: typeof body.venue === 'string' ? body.venue.trim() || null : null,
      address: typeof body.address === 'string' ? body.address.trim() || null : null,
      description: typeof body.description === 'string' ? body.description.trim() || null : null,
      start_time: typeof body.start_time === 'string' ? body.start_time || null : null,
      social_links: socialLinks as never,
      registration_opens_at: typeof body.registration_opens_at === 'string' ? body.registration_opens_at : null,
      registration_closes_at: typeof body.registration_closes_at === 'string' ? body.registration_closes_at : null,
      assembly_time: typeof body.assembly_time === 'string' ? body.assembly_time || null : null,
      gun_start_time: typeof body.gun_start_time === 'string' ? body.gun_start_time || null : null,
      cutoff_time: typeof body.cutoff_time === 'string' ? body.cutoff_time || null : null,
      overall_capacity: Number.isFinite(body.overall_capacity) ? body.overall_capacity : null,
      created_by: auth.context.user.id,
    }).select(EVENT_FIELDS).single();

    if (error) {
      console.error('[Creating organizer event]', error);
      return NextResponse.json(
        { error: error.code === '23505'
          ? 'Event slug already exists'
          : process.env.NODE_ENV === 'development'
            ? `Event creation failed: ${error.message}`
            : 'Event could not be created' },
        { status: error.code === '23505' ? 409 : 500 },
      );
    }

    const { error: reminderError } = await auth.admin.from('event_reminder_settings').insert({
      reminder_key: 'organizer_event_reminder',
      reminder_type: 'race_reminder',
      lead_time_minutes: 10080,
      event_id: data.id,
      organization_id: auth.membership.organization_id,
      enabled: false,
      instructions: encodeReminderContent({
        subject: `Reminder: ${data.name}`,
        body: `This is a reminder that ${data.name} is coming up. Please review your registration for event details.`,
        body_format: 'text',
        dispatched_at: null,
      }),
      custom_schedule_at: null,
    });
    if (reminderError) {
      console.error('[Creating organizer event] Default reminder settings could not be saved', reminderError);
      const { error: rollbackError } = await auth.admin.from('events').delete().eq('id', data.id);
      if (rollbackError) console.error('[Creating organizer event] Draft rollback failed', rollbackError);
      return NextResponse.json({ error: 'Event defaults could not be prepared because reminder settings are unavailable. Apply the pending Supabase migrations and try again.' }, { status: 503 });
    }

    await tryWriteOrganizationAudit({
      context: auth.context,
      organizationId: auth.membership.organization_id,
      module: 'event_management',
      action: 'event_created',
      entityType: 'event',
      entityId: data.id,
      eventId: data.id,
      entityLabel: data.name,
      description: `Created event ${data.name}`,
      newValues: { name: data.name, event_date: data.event_date, venue: data.venue, status: 'Draft', registration_availability: data.registration_availability, capacity: data.overall_capacity },
    });

    return NextResponse.json({ event: data }, { status: 201 });
  } catch (error) {
    return errorResponse(error, 'Creating organizer event');
  }
}
