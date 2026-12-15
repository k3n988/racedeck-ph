import { NextResponse } from 'next/server';
import { requireOrganizerPermission, errorResponse } from '@/lib/auth/organizer-access';
import type { Database } from '@/types/database.types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { effectiveCategoryAvailability, effectiveRegistrationAvailability, registrationAvailabilityReason } from '@/lib/events/registration-availability';
import { getRaceCategoryRows } from '@/lib/events/race-category-query';
import { parseEventSocialLinks } from '@/lib/events/event-social-links';
import { MAX_RICH_CONTENT_LENGTH, richContentLength } from '@/lib/rich-text-content';
import { tryWriteOrganizationAudit } from '@/lib/audit/organization-audit';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const FIELDS = 'id,organization_id,slug,name,banner_url,banner_position_x,banner_position_y,banner_zoom,logo_url,logo_position_x,logo_position_y,logo_zoom,description,event_date,start_time,venue,address,social_links,registration_opens_at,registration_closes_at,assembly_time,gun_start_time,cutoff_time,overall_capacity,lifecycle_status,review_status,review_feedback,registration_availability,registration_personal_fields,is_featured,created_at,updated_at';
const BANNER_FIELDS = 'id,organization_id,slug,name,banner_url,banner_position_x,banner_position_y,banner_zoom,logo_url,description,event_date,start_time,venue,address,social_links,registration_opens_at,registration_closes_at,assembly_time,gun_start_time,cutoff_time,overall_capacity,lifecycle_status,review_status,review_feedback,registration_availability,registration_personal_fields,is_featured,created_at,updated_at';
const LEGACY_FIELDS = 'id,organization_id,slug,name,banner_url,logo_url,description,event_date,start_time,venue,address,social_links,registration_opens_at,registration_closes_at,assembly_time,gun_start_time,cutoff_time,overall_capacity,lifecycle_status,review_status,review_feedback,registration_availability,registration_personal_fields,is_featured,created_at,updated_at';
const BANNER_FRAME_COLUMNS = ['banner_position_x', 'banner_position_y', 'banner_zoom'] as const;
const LOGO_FRAME_COLUMNS = ['logo_position_x', 'logo_position_y', 'logo_zoom'] as const;
type OrganizerEvent = Database['public']['Tables']['events']['Row'] & {
  banner_position_x?: number | null;
  banner_position_y?: number | null;
  banner_zoom?: number | null;
  logo_position_x?: number | null;
  logo_position_y?: number | null;
  logo_zoom?: number | null;
};
const jsonNoStore = (body: unknown, init?: ResponseInit) => NextResponse.json(body, {
  ...init,
  headers: { 'Cache-Control': 'no-store, max-age=0', ...init?.headers },
});
function isMissingFrameColumns(error: { code?: string; message?: string } | null | undefined, columns: readonly string[]) {
  if (!error) return false;
  const message = error.message?.toLowerCase() ?? '';
  return (error.code === '42703' || error.code === 'PGRST204')
    && columns.some((column) => message.includes(column));
}
function withDefaultBannerFrame(event: OrganizerEvent) {
  return {
    ...event,
    banner_position_x: event.banner_position_x ?? 50,
    banner_position_y: event.banner_position_y ?? 50,
    banner_zoom: event.banner_zoom ?? 1,
    logo_position_x: event.logo_position_x ?? 50,
    logo_position_y: event.logo_position_y ?? 50,
    logo_zoom: event.logo_zoom ?? 1,
  };
}
const sameInstant = (left: unknown, right: unknown) => {
  if (left == null || left === '') return right == null || right === '';
  if (right == null || right === '') return false;
  const leftTime = Date.parse(String(left));
  const rightTime = Date.parse(String(right));
  return Number.isFinite(leftTime) && leftTime === rightTime;
};
const TIME_FIELDS = ['start_time', 'assembly_time', 'gun_start_time', 'cutoff_time'] as const;
function stableValue(value: unknown): string {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return JSON.stringify(Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, item]) => [key, stableValue(item)])));
  }
  if (Array.isArray(value)) return JSON.stringify(value.map(stableValue));
  return JSON.stringify(value) ?? String(value);
}
function isValidDateOnly(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isMissingContentPagesTable(error: { code?: string; message?: string } | null) {
  return Boolean(error && (
    error.code === 'PGRST205' || error.code === '42P01' ||
    /event_content_pages.*(schema cache|does not exist|could not find)/i.test(error.message ?? '')
  ));
}

export async function GET(_request: Request, { params }: { params: { eventId: string } }) {
  const auth = await requireOrganizerPermission('view_events', params.eventId);
  if ('response' in auth) return auth.response;
  const admin = auth.admin as unknown as SupabaseClient<Database>;
  const loadEvent = async (fields: string) => await admin.from('events').select(fields).eq('id', params.eventId).eq('organization_id', auth.membership.organization_id).maybeSingle() as unknown as { data: OrganizerEvent | null; error: { code?: string; message?: string } | null };
  let { data, error } = await loadEvent(FIELDS);
  if (isMissingFrameColumns(error, LOGO_FRAME_COLUMNS)) {
    console.warn('Organizer event logo framing columns are unavailable; using centered logo framing until the migration is applied.');
    ({ data, error } = await loadEvent(BANNER_FIELDS));
  }
  if (isMissingFrameColumns(error, BANNER_FRAME_COLUMNS)) {
    console.warn('Organizer event banner framing columns are unavailable; using centered framing until the migration is applied.');
    ({ data, error } = await loadEvent(LEGACY_FIELDS));
  }
  if (error) return errorResponse(error, 'Loading organizer event');
  if (!data) return jsonNoStore({ error: 'Event not found' }, { status: 404 });
  data = withDefaultBannerFrame(data);
  const [{ data: registrations, error: registrationsError }, { data: payments, error: paymentsError }, categoriesResult] = await Promise.all([
    auth.admin.from('registrations').select('id,status,created_at').eq('event_id', params.eventId).order('created_at', { ascending: false }).limit(1000),
    auth.admin.from('payments').select('amount_paid,status,created_at').eq('event_id', params.eventId).order('created_at', { ascending: false }).limit(1000),
    getRaceCategoryRows(auth.admin as unknown as SupabaseClient, params.eventId),
  ]);
  const categories = categoriesResult.data;
  const categoriesError = categoriesResult.error;
  if (registrationsError) return errorResponse(registrationsError, 'Loading organizer event registrations');
  if (paymentsError) return errorResponse(paymentsError, 'Loading organizer event payments');
  if (categoriesError) return errorResponse(categoriesError, 'Loading organizer event categories');
  const db = auth.admin as unknown as SupabaseClient;
  const [{ data: contentImages, error: imagesError }, { data: contentPages, error: pagesError }] = await Promise.all([
    db.from('event_content_images').select('id,image_url,display_order').eq('event_id', params.eventId).order('display_order').order('created_at'),
    db.from('event_content_pages').select('page_key,title,page_type,content,is_visible,display_order').eq('event_id', params.eventId).order('display_order').order('created_at'),
  ]);
  if (imagesError) return errorResponse(imagesError, 'Loading organizer event images');
  if (pagesError && !isMissingContentPagesTable(pagesError)) return errorResponse(pagesError, 'Loading organizer event content pages');
  if (pagesError) console.warn('Event content pages are unavailable until the Supabase migration is applied.');
  const successful = (payments ?? []).filter((row) => ['succeeded', 'partially_refunded', 'refunded'].includes(row.status));
  const registrationAvailability = effectiveRegistrationAvailability(data);
  const confirmedCategorySlots = (categories ?? []).reduce((sum, category) => sum + (category.confirmed_count ?? 0), 0);
  const overallCapacityReached = data.overall_capacity != null && confirmedCategorySlots >= data.overall_capacity;
  const categoriesWithRemainingCapacity = (categories ?? []).filter((category) => category.max_slots == null || category.confirmed_count < category.max_slots).length;
  const availableCategoryCount = data.lifecycle_status === 'published'
    && data.review_status === 'approved'
    && registrationAvailability === 'open'
    && !overallCapacityReached
    ? (categories ?? []).filter((category) => ['open', 'closing_soon'].includes(effectiveCategoryAvailability(category, data))
      && (category.max_slots == null || category.confirmed_count < category.max_slots)).length
    : 0;
  const allCategoriesExhausted = (categories ?? []).length > 0 && categoriesWithRemainingCapacity === 0;
  const allCategoriesSoldOut = (categories ?? []).length > 0 && (categories ?? []).every((category) => category.registration_availability === 'sold_out' || (category.max_slots != null && category.confirmed_count >= category.max_slots));
  const allCategoriesUnavailable = (categories ?? []).length > 0 && availableCategoryCount === 0;
  const allCategoriesWaiting = (categories ?? []).length > 0 && (categories ?? []).every((category) => effectiveCategoryAvailability(category, data) === 'not_yet_open');
  const registrationClosedByEventOrSchedule = ['closed', 'not_yet_open'].includes(registrationAvailability);
  const registrationSummary = {
    availability: data.lifecycle_status !== 'published' || data.review_status !== 'approved'
      ? 'unavailable'
      : registrationClosedByEventOrSchedule
        ? registrationAvailability
        : registrationAvailability === 'sold_out' || overallCapacityReached || allCategoriesSoldOut || allCategoriesExhausted
        ? 'sold_out'
        : allCategoriesUnavailable
          ? allCategoriesWaiting ? 'not_yet_open' : 'closed'
        : registrationAvailability,
    reason: data.lifecycle_status !== 'published'
      ? 'This event is not published yet.'
      : data.review_status !== 'approved'
        ? 'RaceDeck has not approved this event yet.'
        : registrationClosedByEventOrSchedule
          ? registrationAvailabilityReason(data)
        : registrationAvailability === 'sold_out'
          ? 'Registration is marked sold out by the organizer.'
        : overallCapacityReached
          ? 'The event-wide participant capacity has been reached.'
            : allCategoriesWaiting
              ? 'Race categories have not opened for registration yet.'
          : allCategoriesSoldOut || allCategoriesExhausted
            ? allCategoriesExhausted ? 'All category capacity has been used.' : 'All categories are marked sold out.'
            : allCategoriesUnavailable
              ? categoriesWithRemainingCapacity > 0
                ? 'Registration is open, but all categories with remaining capacity are closed.'
                : 'No race categories are available for registration.'
            : registrationAvailabilityReason(data),
    available_categories: availableCategoryCount,
    categories_with_remaining_capacity: categoriesWithRemainingCapacity,
    total_categories: categories?.length ?? 0,
    confirmed_category_slots: confirmedCategorySlots,
    overall_capacity_reached: overallCapacityReached,
  };
  return jsonNoStore({ event: data, categories: categories ?? [], registration_summary: registrationSummary, content_images: contentImages ?? [], content_pages: (contentPages ?? []).map((page) => ({ id: page.page_key, title: page.title, type: page.page_type, content: page.content, visible: page.is_visible, display_order: page.display_order })), content_pages_available: !pagesError, overview: { total_registrations: registrations?.length ?? 0, confirmed_registrations: (registrations ?? []).filter((row) => row.status === 'confirmed').length, gross_sales: successful.reduce((sum, row) => sum + Number(row.amount_paid ?? 0), 0), recent_registrations: (registrations ?? []).slice(0, 5), recent_payments: (payments ?? []).slice(0, 5) } });
}

export async function PATCH(request: Request, { params }: { params: { eventId: string } }) {
  const auth = await requireOrganizerPermission('edit_events', params.eventId);
  if ('response' in auth) return auth.response;

  try {
    const body = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) return NextResponse.json({ error: 'Invalid event details' }, { status: 400 });
    const { data: current, error: currentError } = await auth.admin.from('events').select('name,slug,lifecycle_status,review_status,event_date,venue,registration_availability,registration_opens_at,registration_closes_at,overall_capacity').eq('id', params.eventId).eq('organization_id', auth.membership.organization_id).maybeSingle();
    if (currentError) return errorResponse(currentError, 'Loading event before update');
    if (!current) return NextResponse.json({ error: 'Event not found' }, { status: 404 });
    if (current.review_status === 'pending_review') {
      return NextResponse.json({ error: 'Event details cannot be changed while RaceDeck is reviewing the event.' }, { status: 409 });
    }
    const allowed = ['name', 'slug', 'description', 'banner_url', 'banner_position_x', 'banner_position_y', 'banner_zoom', 'logo_url', 'logo_position_x', 'logo_position_y', 'logo_zoom', 'event_date', 'start_time', 'venue', 'address', 'social_links', 'registration_opens_at', 'registration_closes_at', 'assembly_time', 'gun_start_time', 'cutoff_time', 'overall_capacity', 'registration_availability', 'registration_personal_fields'];
    const keys = Object.keys(body).filter((key) => allowed.includes(key));
    if (!keys.length) return NextResponse.json({ error: 'No event changes provided' }, { status: 400 });
    if ('description' in body && body.description !== null && typeof body.description !== 'string') {
      return NextResponse.json({ error: 'Event description must be text.' }, { status: 400 });
    }
    if (typeof body.description === 'string' && richContentLength(body.description) > MAX_RICH_CONTENT_LENGTH) {
      return NextResponse.json({ error: 'Event description must be 50,000 characters or fewer.' }, { status: 400 });
    }
    if ('event_date' in body && !isValidDateOnly(body.event_date)) {
      return NextResponse.json({ error: 'Enter a valid event date.' }, { status: 400 });
    }
    for (const key of TIME_FIELDS) {
      if (!(key in body) || body[key] == null || body[key] === '') continue;
      if (typeof body[key] !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(body[key])) {
        return NextResponse.json({ error: `Enter a valid ${key.replaceAll('_', ' ')}.` }, { status: 400 });
      }
    }
    if ('overall_capacity' in body && body.overall_capacity != null && body.overall_capacity !== '') {
      const capacity = typeof body.overall_capacity === 'number' ? body.overall_capacity : Number(body.overall_capacity);
      if (!Number.isSafeInteger(capacity) || capacity <= 0) return NextResponse.json({ error: 'Overall capacity must be a positive whole number.' }, { status: 400 });
    }
    for (const key of ['registration_opens_at', 'registration_closes_at']) {
      if (key in body && body[key] != null && typeof body[key] !== 'string') {
        return NextResponse.json({ error: 'Registration dates must be valid date and time values.' }, { status: 400 });
      }
      if (typeof body[key] === 'string' && body[key].trim() !== '') {
        const timestamp = Date.parse(body[key]);
        if (!Number.isFinite(timestamp)) return NextResponse.json({ error: `Enter a valid ${key === 'registration_opens_at' ? 'opening' : 'closing'} date and time.` }, { status: 400 });
      }
    }
    if (keys.includes('registration_availability') && !['not_yet_open', 'open', 'closed', 'sold_out'].includes(body.registration_availability)) {
      return NextResponse.json({ error: 'Invalid registration availability' }, { status: 400 });
    }
    const personalFieldKeys = ['first_name', 'middle_name', 'last_name', 'birthdate', 'gender', 'email', 'contact_number', 'address', 'emergency_contact', 'emergency_contact_phone', 'emergency_contact_relationship'];
    if ('registration_personal_fields' in body && (!Array.isArray(body.registration_personal_fields) || body.registration_personal_fields.some((field: unknown) => typeof field !== 'string' || !personalFieldKeys.includes(field)))) {
      return NextResponse.json({ error: 'Choose valid personal information fields to collect.' }, { status: 400 });
    }
    for (const key of ['banner_position_x', 'banner_position_y', 'logo_position_x', 'logo_position_y'] as const) {
      if (key in body && (!Number.isInteger(body[key]) || body[key] < 0 || body[key] > 100)) {
        return NextResponse.json({ error: `${key.startsWith('logo_') ? 'Logo' : 'Banner'} framing position must be between 0 and 100.` }, { status: 400 });
      }
    }
    for (const key of ['banner_zoom', 'logo_zoom'] as const) {
      if (key in body && (typeof body[key] !== 'number' || !Number.isFinite(body[key]) || body[key] < 1 || body[key] > 2)) {
        return NextResponse.json({ error: `${key.startsWith('logo_') ? 'Logo' : 'Banner'} zoom must be between 100% and 200%.` }, { status: 400 });
      }
    }
    const update = Object.fromEntries(Object.entries(body).filter(([key]) => allowed.includes(key)).map(([key, value]) => {
      if (key === 'description' && typeof value === 'string') return [key, value.trim() ? value : ''];
      if (typeof value === 'string' && value.trim() === '') return [key, null];
      if (['registration_opens_at', 'registration_closes_at'].includes(key) && typeof value === 'string') return [key, new Date(value).toISOString()];
      if (key === 'overall_capacity' && typeof value === 'string') return [key, Number(value) || null];
      return [key, value];
    })) as Database['public']['Tables']['events']['Update'];
    if ('social_links' in update) {
      const { links, error: socialLinksError } = parseEventSocialLinks(body.social_links);
      if (socialLinksError) return NextResponse.json({ error: socialLinksError }, { status: 400 });
      update.social_links = links;
    }
    if ('name' in update && !update.name) return NextResponse.json({ error: 'Event name is required' }, { status: 400 });
    if ('slug' in update && (!update.slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(update.slug))) return NextResponse.json({ error: 'Use lowercase letters, numbers, and hyphens for the event slug' }, { status: 400 });
    if ('overall_capacity' in update && update.overall_capacity != null && (!Number.isInteger(update.overall_capacity) || update.overall_capacity <= 0)) return NextResponse.json({ error: 'Overall capacity must be a positive whole number' }, { status: 400 });
    const opening = 'registration_opens_at' in update ? update.registration_opens_at : current.registration_opens_at;
    const closing = 'registration_closes_at' in update ? update.registration_closes_at : current.registration_closes_at;
    const eventDateChanged = 'event_date' in update && update.event_date !== current.event_date;
    const scheduleChanged = ('registration_opens_at' in update && !sameInstant(update.registration_opens_at, current.registration_opens_at))
      || ('registration_closes_at' in update && !sameInstant(update.registration_closes_at, current.registration_closes_at))
      || eventDateChanged;
    // Validate the complete schedule when either endpoint or the event date changes.
    if (scheduleChanged && (opening || closing)) {
      const opensAt = opening ? Date.parse(opening) : NaN;
      const closesAt = closing ? Date.parse(closing) : NaN;
      const eventDate = typeof update.event_date === 'string' ? update.event_date : current.event_date;
      const endOfEventDay = Date.parse(`${eventDate}T00:00:00+08:00`) + 24 * 60 * 60 * 1000;
      if (!Number.isFinite(opensAt) || !Number.isFinite(closesAt) || opensAt >= closesAt || closesAt > endOfEventDay) {
        return NextResponse.json({ error: 'Set valid registration dates in order, closing no later than the event day.' }, { status: 400 });
      }
    }
    if ('overall_capacity' in update && typeof update.overall_capacity === 'number') {
      const { count, error: registrationCountError } = await auth.admin.from('registrations')
        .select('id', { count: 'exact', head: true }).eq('event_id', params.eventId).eq('status', 'confirmed');
      if (registrationCountError) return errorResponse(registrationCountError, 'Validating event capacity');
      if ((count ?? 0) > update.overall_capacity) {
        return NextResponse.json({ error: `Overall capacity cannot be lower than the ${count} confirmed participants already registered.` }, { status: 409 });
      }
    }
    const admin = auth.admin as unknown as SupabaseClient<Database>;
    const performUpdate = async (payload: Database['public']['Tables']['events']['Update'], fields: string) => await admin.from('events').update(payload).eq('id', params.eventId).eq('organization_id', auth.membership.organization_id).select(fields).single() as unknown as { data: OrganizerEvent | null; error: { code?: string; message?: string } | null };
    let { data, error } = await performUpdate(update, FIELDS);
    let bannerFrameSaved = true;
    let logoFrameSaved = true;
    if (isMissingFrameColumns(error, LOGO_FRAME_COLUMNS)) {
      const compatibleUpdate = { ...update } as Database['public']['Tables']['events']['Update'];
      for (const column of LOGO_FRAME_COLUMNS) delete compatibleUpdate[column];
      logoFrameSaved = !LOGO_FRAME_COLUMNS.some((column) => column in update);
      console.warn('Saving event details without logo framing because the database migration is not available yet.');
      ({ data, error } = await performUpdate(compatibleUpdate, BANNER_FIELDS));
    }
    if (isMissingFrameColumns(error, BANNER_FRAME_COLUMNS)) {
      const compatibleUpdate = { ...update } as Database['public']['Tables']['events']['Update'];
      for (const column of [...BANNER_FRAME_COLUMNS, ...LOGO_FRAME_COLUMNS]) delete compatibleUpdate[column];
      bannerFrameSaved = !BANNER_FRAME_COLUMNS.some((column) => column in update);
      logoFrameSaved = logoFrameSaved && !LOGO_FRAME_COLUMNS.some((column) => column in update);
      console.warn('Saving event details without image framing because the database migration is not available yet.');
      ({ data, error } = await performUpdate(compatibleUpdate, LEGACY_FIELDS));
    }
    if (!error && data) data = withDefaultBannerFrame(data);
    if (error) {
      console.error('[Updating organizer event]', error);
      return NextResponse.json({ error: error.code === '23505' ? 'Event slug already exists' : process.env.NODE_ENV === 'development' ? `Event update failed: ${error.message}` : 'Event could not be updated' }, { status: error.code === '23505' ? 409 : 500 });
    }
    if (!data) return NextResponse.json({ error: 'Event not found' }, { status: 404 });
    const expectedOpening = 'registration_opens_at' in update ? update.registration_opens_at : current.registration_opens_at;
    const expectedClosing = 'registration_closes_at' in update ? update.registration_closes_at : current.registration_closes_at;
    if (!sameInstant(data.registration_opens_at, expectedOpening)
      || !sameInstant(data.registration_closes_at, expectedClosing)
      || ('registration_availability' in update && data.registration_availability !== update.registration_availability)
      || ('overall_capacity' in update && data.overall_capacity !== update.overall_capacity)
      || ('registration_personal_fields' in update && JSON.stringify(data.registration_personal_fields) !== JSON.stringify(update.registration_personal_fields))) {
      console.error('[Updating organizer event] Database returned values different from the submitted settings', { eventId: params.eventId });
      return NextResponse.json({ error: 'The database did not save the requested registration settings. Please retry or contact RaceDeck support.' }, { status: 500 });
    }
    const unverifiedKeys = keys.filter((key) => ![...BANNER_FRAME_COLUMNS, ...LOGO_FRAME_COLUMNS, 'registration_opens_at', 'registration_closes_at'].includes(key));
    const mismatch = unverifiedKeys.find((key) => {
      const expected = update[key as keyof typeof update];
      const actual = data?.[key as keyof OrganizerEvent];
      if (TIME_FIELDS.includes(key as (typeof TIME_FIELDS)[number])) return String(actual ?? '').slice(0, 5) !== String(expected ?? '').slice(0, 5);
      if (key === 'event_date') return String(actual ?? '') !== String(expected ?? '');
      return stableValue(actual) !== stableValue(expected);
    });
    if (mismatch) {
      console.error('[Updating organizer event] Database did not persist a submitted detail field', { eventId: params.eventId, field: mismatch });
      return NextResponse.json({ error: `The event ${mismatch.replaceAll('_', ' ')} was not saved. Please retry.` }, { status: 500 });
    }
    const auditFields = ['name', 'slug', 'event_date', 'venue', 'lifecycle_status', 'registration_availability', 'registration_opens_at', 'registration_closes_at', 'overall_capacity'] as const;
    const oldValues: Record<string, string | number | null> = {};
    const newValues: Record<string, string | number | null> = {};
    for (const key of auditFields) {
      if (!(key in update)) continue;
      const oldValue = current[key];
      const newValue = data[key];
      if (stableValue(oldValue) === stableValue(newValue)) continue;
      oldValues[key] = oldValue;
      newValues[key] = newValue;
    }
    if (Object.keys(newValues).length) {
      const action = data.lifecycle_status === 'published' && current.lifecycle_status !== 'published' ? 'event_published'
        : current.lifecycle_status === 'published' && data.lifecycle_status !== 'published' ? 'event_unpublished'
          : data.lifecycle_status === 'cancelled' && current.lifecycle_status !== 'cancelled' ? 'event_cancelled' : 'event_updated';
      await tryWriteOrganizationAudit({
        context: auth.context,
        organizationId: auth.membership.organization_id,
        module: 'event_management',
        action,
        entityType: 'event',
        entityId: data.id,
        eventId: data.id,
        entityLabel: data.name,
        description: action === 'event_published' ? `Published event ${data.name}`
          : action === 'event_unpublished' ? `Unpublished event ${data.name}`
            : action === 'event_cancelled' ? `Cancelled event ${data.name}` : `Updated event ${data.name}`,
        oldValues,
        newValues,
      });
    }
    return jsonNoStore({ event: data, banner_frame_saved: bannerFrameSaved, logo_frame_saved: logoFrameSaved });
  } catch (error) {
    return errorResponse(error, 'Updating organizer event');
  }
}

export async function DELETE(_request: Request, { params }: { params: { eventId: string } }) {
  const auth = await requireOrganizerPermission('edit_events', params.eventId);
  if ('response' in auth) return auth.response;

  try {
    const { data: event, error: eventError } = await auth.admin.from('events')
      .select('name,event_date,venue,lifecycle_status,review_status')
      .eq('id', params.eventId)
      .eq('organization_id', auth.membership.organization_id)
      .maybeSingle();
    if (eventError) return errorResponse(eventError, 'Checking event before deletion');
    if (!event) return NextResponse.json({ error: 'Event not found' }, { status: 404 });
    if (event.lifecycle_status !== 'draft' || !['not_submitted', 'needs_changes', 'rejected'].includes(event.review_status)) {
      return NextResponse.json({ error: 'Only an unpublished draft outside review can be deleted.' }, { status: 409 });
    }
    const [{ count: registrationCount, error: registrationError }, { count: paymentCount, error: paymentError }] = await Promise.all([
      auth.admin.from('registrations').select('id', { count: 'exact', head: true }).eq('event_id', params.eventId),
      auth.admin.from('payments').select('id', { count: 'exact', head: true }).eq('event_id', params.eventId),
    ]);

    if (registrationError) return errorResponse(registrationError, 'Checking event registrations');
    if (paymentError) return errorResponse(paymentError, 'Checking event payments');
    if ((registrationCount ?? 0) > 0 || (paymentCount ?? 0) > 0) {
      return NextResponse.json({ error: 'This event has registrations or payments and cannot be deleted. Cancel or archive it instead.' }, { status: 409 });
    }

    const db = auth.admin as unknown as SupabaseClient<Database>;
    const deleteDraftEvent = db.rpc as unknown as (name: string, args: {
      p_event_id: string;
      p_organization_id: string;
    }) => Promise<{ error: { code?: string; message?: string } | null }>;
    const { error } = await deleteDraftEvent.call(db, 'delete_organizer_draft_event', {
      p_event_id: params.eventId,
      p_organization_id: auth.membership.organization_id,
    });
    if (error) {
      console.error('[Deleting organizer event]', error);
      return NextResponse.json({ error: error.code === 'P0001' ? error.message : error.code === 'PGRST202' ? 'Draft deletion is unavailable until the pending Supabase migration is applied.' : 'Draft event could not be deleted. Check for linked registrations or other protected records.' }, { status: error.code === 'P0001' ? 409 : 500 });
    }
    await tryWriteOrganizationAudit({
      context: auth.context,
      organizationId: auth.membership.organization_id,
      module: 'event_management', action: 'event_deleted', entityType: 'event', entityId: params.eventId,
      entityLabel: event.name, description: `Deleted event ${event.name}`,
      oldValues: { name: event.name, event_date: event.event_date, venue: event.venue, status: event.lifecycle_status },
    });
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return errorResponse(error, 'Deleting organizer event');
  }
}
