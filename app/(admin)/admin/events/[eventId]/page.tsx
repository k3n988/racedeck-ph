import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CalendarDays, MapPin } from 'lucide-react';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireInternalRoleManagement } from '@/lib/auth/rbac';
import { AdminPage, StatusBadge, Money } from '@/components/admin/admin-ui';
import EventReviewActions from './review-actions';
import EventReviewSummary from './review-summary';
import ArchiveEventButton from './archive-event-button';
import DeleteEventButton from './delete-event-button';
import { eventPlatformLinkIsValid, type EventSocialLinks } from '@/lib/events/event-social-links';

export const dynamic = 'force-dynamic';

export default async function AdminEventDetails({ params }: { params: { eventId: string } }) {
  await requireInternalRoleManagement();
  const db = createAdminClient();
  const [eventResult, categoryResult, historyResult] = await Promise.all([
    db.from('events').select('id,name,slug,description,social_links,registration_personal_fields,created_at,updated_at,event_date,start_time,assembly_time,gun_start_time,cutoff_time,venue,address,lifecycle_status,review_status,review_feedback,registration_availability,registration_opens_at,registration_closes_at,overall_capacity,organizations(id,name,contact_email,verification_status,account_status,created_at)').eq('id', params.eventId).is('admin_removed_at', null).maybeSingle(),
    db.from('race_categories').select('id,name,category_group_name,distance_km,registration_fee,early_bird_fee,early_bird_deadline,registration_opens_at,registration_closes_at,max_slots,confirmed_count,gun_start_time,cutoff_time,registration_availability').eq('event_id', params.eventId).order('category_group_name').order('distance_km'),
    db.from('event_review_history').select('id,from_status,to_status,feedback,reviewed_by,reviewed_at').eq('event_id', params.eventId).order('reviewed_at', { ascending: true }).limit(50),
  ]);
  if (eventResult.error) return <AdminPage showHeading title="Event review" description="The event could not be loaded."><p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">Event details could not be loaded. Refresh to try again.</p></AdminPage>;
  const event = eventResult.data;
  if (!event) notFound();
  const categories = categoryResult.data ?? [];
  if (historyResult.error) console.error('[Admin event review history] Query failed', { code: historyResult.error.code, message: historyResult.error.message, eventId: params.eventId });
  const registrationCountResults = await Promise.all(categories.map((category) => db.from('registrations').select('id', { count: 'exact', head: true }).eq('event_id', params.eventId).eq('category_id', category.id).eq('status', 'confirmed')));
  const registrationCounts = new Map(categories.map((category, index) => [category.id, registrationCountResults[index].error ? null : registrationCountResults[index].count ?? 0]));
  const history = historyResult.data ?? [];
  const reviewerIds = Array.from(new Set(history.flatMap((item) => item.reviewed_by ? [item.reviewed_by] : [])));
  const reviewersResult = reviewerIds.length ? await db.from('user_profiles').select('id,first_name,last_name').in('id', reviewerIds) : { data: [], error: null };
  if (reviewersResult.error) console.error('[Admin event review history] Reviewer profiles failed to load', { code: reviewersResult.error.code, message: reviewersResult.error.message, eventId: params.eventId });
  const reviewerNames = new Map((reviewersResult.data ?? []).map((profile) => [profile.id, [profile.first_name, profile.last_name].filter(Boolean).join(' ')]));
  const queryClient = db as unknown as import('@supabase/supabase-js').SupabaseClient;
  const [postersResult, kitConfigsResult] = await Promise.all([
    queryClient.from('event_content_images').select('id', { count: 'exact', head: true }).eq('event_id', params.eventId),
    queryClient.from('race_kit_configs').select('category_id,status,race_kit_items(item_name,is_active)').eq('event_id', params.eventId),
  ]);
  const organizer = event.organizations;
  const formatDate = (value: string) => new Date(value).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' });
  const socialLinks = (event.social_links ?? {}) as EventSocialLinks;
  const eventDetailsValid = Boolean(event.name.trim() && event.description?.replace(/<[^>]*>|&nbsp;|&#160;/gi, '').trim() && event.venue?.trim() && event.address?.trim());
  const manilaToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const registrationCloseLimit = new Date(`${event.event_date}T23:59:59.999+08:00`).getTime();
  const registrationValid = Boolean(event.registration_opens_at && event.registration_closes_at && event.registration_opens_at < event.registration_closes_at && event.event_date >= manilaToday && new Date(event.registration_closes_at).getTime() <= registrationCloseLimit);
  const categoryConfigurationValid = categories.length > 0 && categories.every((category) => Number(category.distance_km) > 0 && Number(category.registration_fee) >= 0 && (category.max_slots == null || category.max_slots > 0) && (category.early_bird_fee == null || (Number(category.early_bird_fee) >= 0 && Number(category.early_bird_fee) < Number(category.registration_fee) && Boolean(category.early_bird_deadline))));
  const categoriesWithInclusions = new Set((kitConfigsResult.data ?? []).filter((config) => config.status === 'active' && config.category_id && config.race_kit_items?.some((item) => item.is_active && item.item_name?.trim())).map((config) => config.category_id));
  const inclusionsValid = !categoryResult.error && !kitConfigsResult.error && categories.length > 0 && categories.every((category) => categoriesWithInclusions.has(category.id));
  const reviewChecks = [
    { label: 'Event details', valid: eventDetailsValid, reason: eventDetailsValid ? 'Name, description, venue, and address are saved.' : 'Name, description, venue, and complete address are required.' },
    { label: 'Event date and registration schedule', valid: registrationValid, reason: registrationValid ? 'Dates are upcoming and use the Philippines event day.' : 'Set a future event date and valid registration opening/closing dates.' },
    { label: 'Event contact', valid: eventPlatformLinkIsValid('facebook', socialLinks.facebook ?? ''), reason: eventPlatformLinkIsValid('facebook', socialLinks.facebook ?? '') ? 'Facebook contact link is valid.' : 'Add a valid Facebook page link.' },
    { label: 'Race categories and prices', valid: !categoryResult.error && categoryConfigurationValid, reason: categoryResult.error ? 'Category settings could not be loaded.' : categoryConfigurationValid ? 'At least one category has valid distance, fee, capacity, and early-bird settings.' : 'Add a complete category with valid distance and pricing.' },
    { label: 'Event poster', valid: !postersResult.error && (postersResult.count ?? 0) > 0, reason: postersResult.error ? 'Poster records could not be loaded.' : (postersResult.count ?? 0) > 0 ? `${postersResult.count} poster${postersResult.count === 1 ? '' : 's'} saved.` : 'Upload at least one event poster.' },
    { label: 'Category inclusions', valid: inclusionsValid, reason: kitConfigsResult.error ? 'Race kit inclusions could not be loaded.' : inclusionsValid ? 'Every category has at least one saved active inclusion or product.' : 'Add and save an inclusion or included product for each category.' },
    { label: 'Organizer eligibility', valid: organizer?.account_status === 'active' && organizer?.verification_status === 'approved', reason: organizer?.account_status === 'active' && organizer?.verification_status === 'approved' ? 'Organization is approved and active.' : 'Organization must be approved and active for event approval.' },
  ];
  const reviewBlocked = reviewChecks.some((check) => !check.valid);

  return <AdminPage showHeading eyebrow="" title={event.name} description={organizer?.name ?? 'Organizer unavailable'} action={<div className="flex flex-wrap items-start justify-end gap-2"><Link href="/admin/events?review=pending_review" className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-[#071b41]">← Review queue</Link>{event.lifecycle_status === 'archived' ? <DeleteEventButton eventId={event.id} eventName={event.name} /> : <ArchiveEventButton eventId={event.id} eventName={event.name} />}</div>}>
    <div className="flex flex-wrap items-center gap-2"><StatusBadge value={event.review_status} /><StatusBadge value={event.lifecycle_status} />{['published', 'ongoing', 'completed'].includes(event.lifecycle_status) && event.review_status === 'approved' && <Link href={`/events/${event.id}`} className="ml-auto text-sm font-bold text-orange-600">Open public page →</Link>}</div>
    {event.review_status === 'approved' && event.lifecycle_status === 'draft' && <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">Approved. The organizer can now publish this event; approval alone does not make it public.</p>}
    {event.review_feedback && event.review_status !== 'pending_review' && <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"><strong>Latest review feedback:</strong> {event.review_feedback}</p>}
    <div className="flex flex-wrap gap-x-5 gap-y-2 rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600"><span><strong className="text-[#071b41]">Submitted:</strong> {formatDate(event.created_at)}</span><span><strong className="text-[#071b41]">Last updated:</strong> {formatDate(event.updated_at)}</span><span><strong className="text-[#071b41]">Event slug:</strong> {event.slug}</span></div>
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(320px,1fr)]">
      <div className="min-w-0 space-y-5">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-extrabold text-[#071b41]">Event information</h2>
          <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
            <p className="flex items-start gap-2 text-slate-700"><CalendarDays size={18} className="mt-0.5 shrink-0 text-orange-600" aria-hidden="true" /><span><strong className="block text-[#071b41]">Event date & start</strong>{new Date(event.event_date).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'long' })}{event.start_time ? ` · ${event.start_time}` : ''}</span></p>
            <p className="flex items-start gap-2 text-slate-700"><MapPin size={18} className="mt-0.5 shrink-0 text-orange-600" aria-hidden="true" /><span><strong className="block text-[#071b41]">Venue</strong>{event.venue ?? event.address ?? 'Not provided'}</span></p>
            <div><p className="font-bold text-[#071b41]">Registration opens</p><p className="text-slate-600">{event.registration_opens_at ? formatDate(event.registration_opens_at) : 'Not set'}</p></div>
            <div><p className="font-bold text-[#071b41]">Registration closes</p><p className="text-slate-600">{event.registration_closes_at ? formatDate(event.registration_closes_at) : 'Not set'}</p></div>
          </div>
          {event.address && event.address !== event.venue && <p className="mt-3 text-sm text-slate-600"><strong className="text-[#071b41]">Address:</strong> {event.address}</p>}
          <div className="mt-4 border-t border-slate-100 pt-3"><p className="font-bold text-[#071b41]">Social / contact links</p><p className="mt-1 break-words text-sm text-slate-600">{event.social_links && typeof event.social_links === 'object' ? Object.entries(event.social_links as Record<string, unknown>).filter(([, value]) => typeof value === 'string' && value.trim()).map(([key, value]) => `${key}: ${value}`).join(' · ') || 'No links configured' : 'No links configured'}</p><p className="mt-2 text-sm text-slate-600"><strong className="text-[#071b41]">Collected participant fields:</strong> {event.registration_personal_fields?.length ? event.registration_personal_fields.join(', ') : 'System defaults'}</p></div>
        </section>
        <EventReviewSummary eventId={event.id} description={event.description} />
      </div>
      <div className="min-w-0 space-y-5">
        {event.review_status === 'pending_review' && <section aria-label="Automatic approval validation" className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-start justify-between gap-3"><div><h2 className="font-extrabold text-[#071b41]">Approval checks</h2><p className="mt-1 text-xs text-slate-500">Automatic checks use saved event configuration. Artwork still requires your manual review.</p></div><span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${reviewBlocked ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-900'}`}>{reviewChecks.filter((check) => check.valid).length}/{reviewChecks.length} complete</span></div><ul className="mt-3 space-y-2">{reviewChecks.map((check) => <li key={check.label} className="flex gap-2 text-sm"><span aria-hidden="true" className={check.valid ? 'font-bold text-emerald-700' : 'font-bold text-amber-700'}>{check.valid ? '✓' : '!'}</span><span><strong className="text-[#071b41]">{check.label}:</strong> <span className="text-slate-600">{check.reason}</span></span></li>)}</ul></section>}
        <EventReviewActions eventId={event.id} reviewStatus={event.review_status} reviewBlocked={reviewBlocked} />
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-extrabold text-[#071b41]">Organizer & capacity</h2>
          <dl className="mt-3 space-y-2 text-sm"><div className="flex justify-between gap-4"><dt className="text-slate-500">Organizer</dt><dd className="text-right font-semibold">{organizer?.id ? <Link href={`/admin/organizers/${organizer.id}`} className="text-orange-600 hover:underline">{organizer.name}</Link> : 'Unavailable'}</dd></div><div className="flex justify-between gap-4"><dt className="text-slate-500">Account</dt><dd>{organizer?.account_status ?? 'Unknown'}</dd></div><div className="flex justify-between gap-4"><dt className="text-slate-500">Verification</dt><dd>{organizer?.verification_status ?? 'Unknown'}</dd></div><div className="flex justify-between gap-4"><dt className="text-slate-500">Capacity</dt><dd>{event.overall_capacity?.toLocaleString() ?? 'Unlimited'}</dd></div></dl>
          {organizer?.contact_email && <p className="mt-4 break-all border-t border-slate-100 pt-3 text-sm text-slate-600">{organizer.contact_email}</p>}
        </section>
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-extrabold text-[#071b41]">Race categories</h2>
          {categoryResult.error ? <p className="mt-3 text-sm text-red-700">Categories could not be loaded. Review cannot be completed until they are visible.</p> : categories.length ? <ul className="mt-3 divide-y divide-slate-100">{categories.map((category) => <li key={category.id} className="flex items-center justify-between gap-3 py-3 text-sm"><span><strong className="block text-[#071b41]">{category.category_group_name ? `${category.category_group_name} / ` : ""}{category.name}</strong><span className="text-slate-500">{category.distance_km != null ? `${category.distance_km} km` : 'Distance not set'} · {category.max_slots?.toLocaleString() ?? 'Unlimited'} slots | {(() => { const count = registrationCounts.get(category.id); return count == null ? 'Registration count unavailable' : String(count) + ' confirmed' + (category.max_slots == null ? '' : ' | ' + Math.max(0, category.max_slots - count) + ' remaining'); })()}</span></span><span className="font-semibold"><Money value={Number(category.registration_fee)} />{category.early_bird_fee != null && <small className="block font-normal">Early bird <Money value={Number(category.early_bird_fee)} /> by {category.early_bird_deadline ? formatDate(category.early_bird_deadline) : "date missing"}</small>}<small className="block font-normal">Gun {category.gun_start_time ?? event.gun_start_time ?? "Not configured"} | Cut-off {category.cutoff_time ?? event.cutoff_time ?? "Not configured"}</small></span></li>)}</ul> : <p className="mt-3 text-sm text-slate-500">No categories configured.</p>}
        </section>
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-extrabold text-[#071b41]">Review history</h2>
          {historyResult.error ? <div role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"><p>Review history could not be loaded. The database error has been logged for diagnosis.</p><Link href={`/admin/events/${event.id}?retry=1`} className="mt-2 inline-flex font-bold underline">Try again</Link></div> : history.length ? <ol className="mt-3 space-y-3">{history.map((item) => <li key={item.id} className="border-l-2 border-orange-200 pl-3 text-sm"><p className="font-semibold capitalize text-[#071b41]">{item.from_status ? `${item.from_status.replaceAll('_', ' ')} -> ` : ""}{item.to_status.replaceAll('_', ' ')}</p><p className="text-xs text-slate-500">{formatDate(item.reviewed_at)}{item.reviewed_by ? ` by ${reviewerNames.get(item.reviewed_by) || "RaceDeck reviewer"}` : ""}</p>{item.feedback && <p className="mt-1 whitespace-pre-wrap text-slate-700">{item.feedback}</p>}</li>)}</ol> : <p className="mt-3 text-sm text-slate-500">No review activity yet.</p>}
        </section>
      </div>
    </div>
  </AdminPage>;
}
