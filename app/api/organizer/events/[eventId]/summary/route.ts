import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { requireOrganizerPermission, errorResponse } from '@/lib/auth/organizer-access';
import { effectiveCategoryAvailability, effectiveRegistrationAvailability, registrationAvailabilityReason } from '@/lib/events/registration-availability';
import { eventPlatformLinkIsValid, type EventSocialLinks } from '@/lib/events/event-social-links';
import { getRaceCategoryRows } from '@/lib/events/race-category-query';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const SUMMARY_FIELDS = 'id,organization_id,name,banner_url,description,address,event_date,start_time,venue,social_links,lifecycle_status,review_status,registration_availability,registration_opens_at,registration_closes_at,overall_capacity,review_feedback';

function manilaToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

export async function GET(_request: Request, { params }: { params: { eventId: string } }) {
  const auth = await requireOrganizerPermission('view_events', params.eventId);
  if ('response' in auth) return auth.response;

  try {
    const { data: event, error } = await auth.admin
      .from('events')
      .select(SUMMARY_FIELDS)
      .eq('id', params.eventId)
      .eq('organization_id', auth.membership.organization_id)
      .maybeSingle();
    if (error) return errorResponse(error, 'Loading organizer event summary');
    if (!event) return NextResponse.json({ error: 'Event not found' }, { status: 404 });
    const [categoriesResult, { data: organization, error: organizationError }, { data: kits, error: kitsError }] = await Promise.all([
      getRaceCategoryRows(auth.admin as unknown as SupabaseClient, params.eventId),
      auth.admin.from('organizations').select('account_status').eq('id', event.organization_id).maybeSingle(),
      auth.admin.from('race_kit_configs').select('category_id,status,race_kit_items(item_name,is_active)').eq('event_id', params.eventId),
    ]);
    const categories = categoriesResult.data;
    const categoriesError = categoriesResult.error;
    if (categoriesError) return errorResponse(categoriesError, 'Checking event setup readiness');
    if (organizationError) return errorResponse(organizationError, 'Checking organizer readiness');
    if (kitsError) return errorResponse(kitsError, 'Checking race kit inclusions');

    const plainDescription = (event.description ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim();
    const eventEnd = Date.parse(`${event.event_date}T00:00:00+08:00`) + 24 * 60 * 60 * 1000;
    const opensAt = event.registration_opens_at ? Date.parse(event.registration_opens_at) : NaN;
    const closesAt = event.registration_closes_at ? Date.parse(event.registration_closes_at) : NaN;
    const validSchedule = Number.isFinite(opensAt) && Number.isFinite(closesAt) && opensAt < closesAt && closesAt <= eventEnd;
    const completeCategories = (categories ?? []).length > 0 && (categories ?? []).every((category) => (
      Boolean(category.name?.trim()) && Number.isFinite(Number(category.distance_km)) && Number(category.distance_km) > 0
      && Number.isFinite(Number(category.registration_fee)) && Number(category.registration_fee) >= 0
      && (category.max_slots == null || (Number.isInteger(category.max_slots) && category.max_slots > 0))
    ));
    const categoryIdsWithInclusions = new Set((kits ?? []).filter((kit) => kit.status === 'active' && kit.category_id && kit.race_kit_items?.some((item) => item.is_active && item.item_name?.trim())).map((kit) => kit.category_id));
    const inclusionsReady = (categories ?? []).length > 0 && (categories ?? []).every((category) => categoryIdsWithInclusions.has(category.id));
    const organizationReady = organization?.account_status === 'active';
    const eventDetailsReady = Boolean(event.name.trim() && plainDescription && event.venue?.trim() && event.address?.trim());
    const contact = (event.social_links ?? {}) as EventSocialLinks;
    const contactReady = eventPlatformLinkIsValid('facebook', contact.facebook ?? '');
    const upcoming = Boolean(event.event_date && event.event_date >= manilaToday());
    const checklist = [
      { label: 'Event details', href: 'setup/details', complete: eventDetailsReady, detail: eventDetailsReady ? 'Name, description, venue, and address are set.' : 'Add the event name, description, venue, and complete address.' },
      { label: 'Event contact', href: 'setup/details', complete: contactReady, detail: contactReady ? 'Facebook contact is set.' : 'Add a valid Facebook URL.' },
      { label: 'Event date and registration schedule', href: 'settings', complete: upcoming && validSchedule, detail: !upcoming ? 'The event date must be today or later (Philippine time).' : !validSchedule ? 'Set opening and closing dates in order, ending by the event day.' : 'Dates are valid and use Philippine time.' },
      { label: 'At least one complete category', href: 'setup/categories-pricing', complete: completeCategories, detail: completeCategories ? `${categories?.length ?? 0} complete race ${categories?.length === 1 ? 'category' : 'categories'}.` : 'Add a category with a name, distance, fee, and valid capacity.' },
      { label: 'Inclusions for every category', href: 'setup/categories-pricing', complete: inclusionsReady, detail: inclusionsReady ? 'Every race category has a saved inclusion.' : 'Add and save at least one simple inclusion or included product for each category.' },
      { label: 'Organization account active', href: 'settings', complete: organizationReady, detail: organizationReady ? 'The organization account is active.' : 'The organization account must be active before event submission.' },
    ];
    const eventForAvailability = { ...event, registration_availability: event.registration_availability, event_date: event.event_date };
    const scheduledAvailability = effectiveRegistrationAvailability(eventForAvailability);
    const publiclyRegistrable = event.lifecycle_status === 'published' && event.review_status === 'approved';
    const categoryStates = (categories ?? []).map((category) => ({ category, availability: effectiveCategoryAvailability(category, eventForAvailability) }));
    const categoryOpen = categoryStates.some(({ category, availability }) => ['open', 'closing_soon'].includes(availability) && (category.max_slots == null || category.confirmed_count < category.max_slots));
    const categoryCapacityRemaining = categoryStates.some(({ category }) => category.max_slots == null || category.confirmed_count < category.max_slots);
    const allCategoriesWaiting = categoryStates.length > 0 && categoryStates.every(({ availability }) => availability === 'not_yet_open');
    const allCategoriesSoldOut = categoryStates.length > 0 && categoryStates.every(({ availability }) => availability === 'sold_out');
    const overallCapacityReached = event.overall_capacity != null && (categories ?? []).reduce((sum, category) => sum + (category.confirmed_count ?? 0), 0) >= event.overall_capacity;
    const effectiveAvailability = !publiclyRegistrable
      ? 'unavailable'
      : ['closed', 'not_yet_open'].includes(scheduledAvailability)
        ? scheduledAvailability
        : scheduledAvailability === 'sold_out' || overallCapacityReached || allCategoriesSoldOut
          ? 'sold_out'
          : categoryStates.length > 0 && !categoryOpen && !categoryCapacityRemaining
            ? 'sold_out'
            : !categoryOpen
              ? allCategoriesWaiting ? 'not_yet_open' : 'closed'
              : scheduledAvailability;
    const registrationReason = !publiclyRegistrable
      ? event.lifecycle_status !== 'published'
        ? 'This event is not published yet.'
        : 'RaceDeck approval is required before participants can register.'
      : ['closed', 'not_yet_open'].includes(scheduledAvailability)
        ? registrationAvailabilityReason(eventForAvailability)
      : scheduledAvailability === 'sold_out'
        ? 'Registration is marked sold out by the organizer.'
      : overallCapacityReached
        ? 'Event capacity has been reached.'
        : categoryStates.length > 0 && !categoryOpen && !categoryCapacityRemaining
          ? 'All category capacity has been used.'
          : !categoryOpen
            ? allCategoriesSoldOut
              ? 'All race categories are marked sold out.'
              : categoryCapacityRemaining
              ? 'Registration is open, but every category with remaining capacity is closed or scheduled to open later.'
              : 'No race categories are configured.'
          : registrationAvailabilityReason(eventForAvailability);
    const canSubmit = checklist.every((item) => item.complete);

    return NextResponse.json({
      event: {
        ...event,
        effective_registration_availability: effectiveAvailability,
        registration_availability_reason: registrationReason,
      },
      checklist,
      can_submit: canSubmit,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return errorResponse(error, 'Organizer event summary request');
  }
}
