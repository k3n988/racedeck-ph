import Link from 'next/link';
import { CalendarDays, MapPin } from 'lucide-react';
import type { HomepagePublicEventsResult, PublicEventCard } from '@/lib/public/events';
import { RetryButton } from '@/components/public/retry-button';
import { EventAccentAction } from '@/components/public/event-accent-action';

function formatEventDate(value: string) {
  const date = new Date(`${value.slice(0, 10)}T00:00:00+08:00`);
  if (Number.isNaN(date.getTime())) return 'Date to be announced';
  return new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila' }).format(date);
}

function getCalendarDate(value: string) {
  const date = new Date(`${value.slice(0, 10)}T00:00:00+08:00`);
  if (Number.isNaN(date.getTime())) return null;
  return {
    month: new Intl.DateTimeFormat('en-PH', { month: 'short', timeZone: 'Asia/Manila' }).format(date).toUpperCase(),
    day: new Intl.DateTimeFormat('en-PH', { day: 'numeric', timeZone: 'Asia/Manila' }).format(date),
  };
}

function EventActions({ event }: { event: PublicEventCard }) {
  const detailsHref = `/events/${event.slug}`;
  const actionProps = { eventName: event.name, bannerUrl: event.banner_url, appearanceSettings: event.appearance_settings };
  if (event.event_period === 'past') {
    return <EventAccentAction {...actionProps} href={`/results?event=${encodeURIComponent(event.id)}`} label="View Results" />;
  }
  if (!event.registration_enabled) {
    return <EventAccentAction {...actionProps} href={detailsHref} label="View Details" />;
  }
  return <EventAccentAction {...actionProps} href={detailsHref} label="Register Now" useRaceDeckOrange />;
}

function EventCard({ event }: { event: PublicEventCard }) {
  const location = event.venue ?? event.address ?? 'Location to be announced';
  const categories = Array.from(new Set(event.category_labels
    .flatMap(({ distance_km }) => distance_km === null ? [] : [`${distance_km}K`])));
  const visibleCategories = categories.slice(0, 3);
  const calendarDate = getCalendarDate(event.event_date);

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded border border-slate-200 bg-white shadow-sm transition duration-200 hover:-translate-y-1 hover:shadow-lg">
      <div className="relative isolate aspect-[16/9] w-full overflow-hidden rounded-t bg-gradient-to-br from-[#09204a] via-[#163c70] to-orange-700">
        {calendarDate && <div aria-hidden="true" className="absolute left-3 top-3 z-20 w-12 overflow-hidden rounded-xl bg-white text-center shadow-sm ring-1 ring-black/10 sm:w-14">
          <span className="block bg-orange-600 px-1 py-1 text-[9px] font-extrabold tracking-[0.1em] text-white sm:text-[10px]">{calendarDate.month}</span>
          <span className="flex min-h-9 items-center justify-center px-1 text-xl font-black leading-none text-[#0a234b] sm:text-2xl">{calendarDate.day}</span>
        </div>}
        {event.banner_url ? <>
          <img
            src={event.banner_url}
            alt=""
            aria-hidden="true"
            loading="lazy"
            decoding="async"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover blur-[4px]"
          />
          <img
            src={event.banner_url}
            alt={`${event.name} event poster`}
            loading="lazy"
            decoding="async"
            className="relative z-10 h-full w-full object-contain object-center"
          />
        </> : <div aria-label="RaceDeck event poster placeholder" className="grid h-full place-items-center bg-[radial-gradient(circle_at_82%_18%,rgba(249,115,22,.38),transparent_28%),linear-gradient(125deg,#071b41,#173d71_72%,#a9441b)]"><span className="text-xs font-bold uppercase tracking-[0.18em] text-orange-100">RaceDeck PH</span></div>}
      </div>
      <div className="flex flex-1 flex-col p-5">
        <h3 className="break-words text-lg font-bold leading-tight text-[#0a234b]"><Link href={`/events/${event.slug}`} className="line-clamp-2 rounded-sm transition hover:text-orange-700 focus:outline-none focus:ring-2 focus:ring-orange-500">{event.name}</Link></h3>
        <p className="mt-1 flex min-h-5 items-center gap-2 text-sm text-slate-600"><CalendarDays aria-hidden="true" className="h-4 w-4 shrink-0 text-orange-600" /><time dateTime={event.event_date}>{formatEventDate(event.event_date)}</time></p>
        <p className="mt-1 flex min-h-5 items-start gap-2 text-sm leading-5 text-slate-600"><MapPin aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" /><span className="line-clamp-2">{location}</span></p>
        <div className="mt-2 flex min-h-7 flex-wrap gap-2">
          {visibleCategories.length ? <>
            {visibleCategories.map((label) => <span key={label} className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700">{label}</span>)}
            {categories.length > visibleCategories.length && <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-500">+{categories.length - visibleCategories.length} more</span>}
          </> : <span className="text-xs text-slate-500">Category details coming soon</span>}
        </div>
      <div className="mt-auto flex flex-wrap gap-2 border-t border-slate-100 pt-3"><EventActions event={event} /></div>
      </div>
    </article>
  );
}

export function HomeEventsSkeleton() {
  return (
    <div role="status" aria-label="Loading events" aria-busy="true" className="grid items-stretch gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {[0, 1, 2].map((item) => <div key={item} className="h-full overflow-hidden rounded border border-slate-200 bg-white"><div className="motion-safe:animate-pulse aspect-[16/9] bg-slate-200" /><div className="space-y-3 p-5"><div className="motion-safe:animate-pulse h-6 w-24 rounded-full bg-slate-200" /><div className="motion-safe:animate-pulse h-12 w-3/4 rounded bg-slate-200" /><div className="motion-safe:animate-pulse h-5 w-1/2 rounded bg-slate-100" /><div className="motion-safe:animate-pulse h-10 w-4/5 rounded bg-slate-100" /><div className="motion-safe:animate-pulse h-7 w-1/2 rounded bg-slate-100" /><div className="motion-safe:animate-pulse h-5 w-1/3 rounded bg-slate-100" /><div className="motion-safe:animate-pulse h-11 rounded bg-slate-100" /></div></div>)}
    </div>
  );
}

export function HomeEventsListing({ homepageData: data }: { homepageData: HomepagePublicEventsResult }) {
  if (data.error) {
    return <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-6 text-center"><p className="text-sm font-semibold text-amber-900">Events couldn’t be loaded right now.</p><p className="mt-1 text-sm text-amber-800">Please try again in a moment.</p><RetryButton /></div>;
  }

  const events = data.events;
  if (!events.length) {
    return <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-8 text-center"><p className="text-sm font-semibold text-slate-800">No events available yet</p><p className="mt-1 text-sm text-slate-500">New races are coming soon. Check back for upcoming events.</p></div>;
  }

  return <div className="grid items-stretch gap-6 sm:grid-cols-2 lg:grid-cols-3">{events.map((event) => <EventCard key={event.id} event={event} />)}</div>;
}
