import { createAdminClient } from '@/lib/supabase/admin';
import Image from 'next/image';
import type { SupabaseClient } from '@supabase/supabase-js';
import EventContentPreview from './event-content-preview';

type ContentPage = { id: string; page_key: string; title: string; content: string; is_visible: boolean };
const hasRichContent = (value: string) => Boolean(value.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim() || /<(img|table)\b/i.test(value));

function safeUrl(value: string | null | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

export default async function EventReviewSummary({ eventId, description }: { eventId: string; description: string | null }) {
  const db = createAdminClient();
  const mediaDb = db as unknown as SupabaseClient;
  const [eventResult, imagesResult, routesResult, fieldsResult, waiversResult, partnersResult, contentResult, kitsResult, schedulesResult] = await Promise.all([
    db.from('events').select('banner_url,logo_url,assembly_time,gun_start_time,cutoff_time').eq('id', eventId).maybeSingle(),
    mediaDb.from('event_content_images').select('id,image_url').eq('event_id', eventId).order('display_order').order('created_at'),
    db.from('event_routes').select('id,route_map_url,description').eq('event_id', eventId),
    db.from('event_registration_fields').select('id,label,field_type,is_required').eq('event_id', eventId).order('display_order'),
    db.from('event_waivers').select('id,title,version,status,content,effective_at').eq('event_id', eventId).order('version', { ascending: false }).limit(1),
    db.from('event_partners').select('id,name,logo_url,partner_type').eq('event_id', eventId).order('display_order'),
    mediaDb.from('event_content_pages').select('id,page_key,title,content,is_visible').eq('event_id', eventId).order('display_order'),
    mediaDb.from('race_kit_configs').select('id,category_id,name,description,status').eq('event_id', eventId).order('created_at'),
    db.from('event_schedules').select('id,label,scheduled_at,notes').eq('event_id', eventId).order('scheduled_at'),
  ]);
  const kitConfigIds = (kitsResult.data ?? []).map((config) => config.id);
  const [kitItemsResult, categoryNamesResult] = await Promise.all([
    kitConfigIds.length ? mediaDb.from('race_kit_items').select('id,config_id,item_name,quantity,details,is_active,display_order').in('config_id', kitConfigIds).order('display_order') : Promise.resolve({ data: [], error: kitsResult.error }),
    mediaDb.from('race_categories').select('id,name,category_group_name,distance_km').eq('event_id', eventId),
  ]);
  const { data: event } = eventResult;
  const { data: images } = imagesResult;
  const { data: routes } = routesResult;
  const { data: fields } = fieldsResult;
  const { data: waivers } = waiversResult;
  const { data: partners } = partnersResult;
  const { data: contentPages } = contentResult;
  const setupLoadFailed = [eventResult, imagesResult, routesResult, fieldsResult, waiversResult, partnersResult, contentResult, kitsResult, kitItemsResult, categoryNamesResult, schedulesResult].some((result) => result.error);
  const posters = (images ?? []) as Array<{ id: string; image_url: string }>;
  const pages = (contentPages ?? []) as ContentPage[];
  const kitConfigs = kitsResult.data ?? [];
  const kitItems = kitItemsResult.data ?? [];
  const categoryNames = new Map((categoryNamesResult.data ?? []).map((category) => [category.id, [category.category_group_name, category.name, category.distance_km != null ? `${category.distance_km} km` : null].filter(Boolean).join(' · ')]));
  const schedules = schedulesResult.data ?? [];
  const detailsPage = pages.find((page) => page.page_key === 'event-details' && page.is_visible);
  const eventDescription = detailsPage && hasRichContent(detailsPage.content) ? detailsPage.content : description ?? '';
  const otherPages = pages.filter((page) => page.is_visible && page.page_key !== 'event-details' && hasRichContent(page.content));
  const bannerUrl = safeUrl(event?.banner_url);
  const logoUrl = safeUrl(event?.logo_url);
  return <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
    <div><h2 className="text-lg font-extrabold text-[#071b41]">Artwork & setup</h2><p className="mt-1 text-sm text-slate-500">Review the same uploaded assets used by the event.</p></div>
    {setupLoadFailed && <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Some saved event setup could not be loaded. Refresh and check the full submission before completing this review.</p>}
    {(bannerUrl || logoUrl || posters.length > 0) ? <div className="grid gap-4 sm:grid-cols-2">{bannerUrl && <figure className="min-w-0"><figcaption className="mb-2 text-sm font-semibold text-[#071b41]">Event banner</figcaption><a href={bannerUrl} target="_blank" rel="noreferrer" aria-label="Open event banner"><div className="relative aspect-[16/7] overflow-hidden rounded-lg border border-slate-200 bg-slate-50"><Image src={bannerUrl} alt="Event banner" fill unoptimized sizes="(max-width: 640px) 100vw, 50vw" className="object-contain" /></div></a></figure>}{logoUrl && <figure className="min-w-0"><figcaption className="mb-2 text-sm font-semibold text-[#071b41]">Event logo</figcaption><a href={logoUrl} target="_blank" rel="noreferrer" aria-label="Open event logo"><div className="relative aspect-square max-h-56 overflow-hidden rounded-lg border border-slate-200 bg-slate-50"><Image src={logoUrl} alt="Event logo" fill unoptimized sizes="224px" className="object-contain p-2" /></div></a></figure>}{posters.map((image, index) => { const url = safeUrl(image.image_url); return url ? <figure key={image.id} className="min-w-0"><figcaption className="mb-2 text-sm font-semibold text-[#071b41]">Event poster {index + 1}</figcaption><a href={url} target="_blank" rel="noreferrer" aria-label={`Open event poster ${index + 1}`}><div className="relative aspect-[3/4] max-h-96 overflow-hidden rounded-lg border border-slate-200 bg-slate-50"><Image src={url} alt={`Event poster ${index + 1}`} fill unoptimized sizes="(max-width: 640px) 100vw, 50vw" className="object-contain" /></div></a></figure> : null; })}</div> : !eventResult.error && !imagesResult.error ? <p className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">No event artwork or poster uploaded.</p> : null}
    <div className="border-t border-slate-100 pt-4"><h3 className="font-bold text-[#071b41]">Participant-facing event details</h3>{eventDescription.trim() ? <EventContentPreview content={eventDescription} label="Event details review preview" /> : <p className="mt-2 text-sm text-slate-500">No event description provided.</p>}</div>
    {otherPages.length > 0 && <div className="space-y-2"><h3 className="font-bold text-[#071b41]">Other visible event sections</h3>{otherPages.map((page) => <details key={page.id} className="rounded-lg border border-slate-200"><summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-[#071b41]">{page.title}</summary><div className="border-t border-slate-100 px-4 pb-4"><EventContentPreview content={page.content} label={`${page.title} review preview`} /></div></details>)}</div>}
    <h3 className="font-bold text-[#071b41]">Submission checklist</h3>
    <dl className="grid gap-3 text-sm sm:grid-cols-2">
      <div><dt className="text-slate-500">Assembly / gun start</dt><dd>{event?.assembly_time ?? '—'} / {event?.gun_start_time ?? '—'}</dd></div>
      <div><dt className="text-slate-500">Cutoff</dt><dd>{event?.cutoff_time ?? '—'}</dd></div>
      <div><dt className="text-slate-500">Registration fields</dt><dd>{fields?.length ? fields.map((field) => `${field.label}${field.is_required ? ' *' : ''}`).join(', ') : 'Default fields only'}</dd></div>
      <div><dt className="text-slate-500">Waiver</dt><dd>{waivers?.[0] ? `${waivers[0].title} v${waivers[0].version} (${waivers[0].status})` : 'Not configured'}</dd></div>
      <div><dt className="text-slate-500">Partners</dt><dd>{partners?.length ? partners.map((partner) => partner.name).join(', ') : 'None'}</dd></div>
    </dl>
    {schedules.length > 0 && <div className="border-t border-slate-100 pt-4"><h3 className="font-bold text-[#071b41]">Saved event schedule</h3><ul className="mt-2 grid gap-2 sm:grid-cols-2">{schedules.map((schedule) => <li key={schedule.id} className="rounded-lg border border-slate-200 p-3 text-sm"><p className="font-semibold text-[#071b41]">{schedule.label}</p><p className="text-slate-600">{new Date(schedule.scheduled_at).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' })}</p>{schedule.notes && <p className="mt-1 text-slate-600">{schedule.notes}</p>}</li>)}</ul></div>}
    {waivers?.[0]?.content && <div className="border-t border-slate-100 pt-4"><h3 className="font-bold text-[#071b41]">Waiver content</h3><p className="mt-1 text-xs text-slate-500">{waivers[0].title} · v{waivers[0].version} · {waivers[0].status} · Effective {new Date(waivers[0].effective_at).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila' })}</p><div className="mt-2 max-h-72 overflow-auto rounded-lg border border-slate-200 p-3"><EventContentPreview content={waivers[0].content} label="Saved event waiver preview" /></div></div>}
    {partners && partners.some((partner) => safeUrl(partner.logo_url)) && <div className="border-t border-slate-100 pt-4"><h3 className="font-bold text-[#071b41]">Sponsor and partner artwork</h3><div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">{partners.map((partner) => { const url = safeUrl(partner.logo_url); return url ? <figure key={partner.id} className="rounded-lg border border-slate-200 p-3"><div className="relative h-24"><Image src={url} alt={`${partner.name} logo`} fill unoptimized sizes="160px" className="object-contain" /></div><figcaption className="mt-2 text-center text-sm font-semibold text-[#071b41]">{partner.name}</figcaption></figure> : null; })}</div></div>}
    <div className="border-t border-slate-100 pt-4"><h3 className="font-bold text-[#071b41]">Race kit inclusions and selectable products</h3>{kitsResult.error || kitItemsResult.error || categoryNamesResult.error ? <p role="alert" className="mt-2 text-sm text-red-700">Race kit configuration could not be loaded.</p> : kitConfigs.length ? <ul className="mt-2 space-y-3">{kitConfigs.map((config) => <li key={config.id} className="rounded-lg border border-slate-200 p-3"><p className="font-semibold text-[#071b41]">{config.category_id ? `Category: ${categoryNames.get(config.category_id) || 'Unknown category'}` : 'Event-wide'} · {config.name} <span className="font-normal text-slate-500">({config.status})</span></p>{config.description && <p className="mt-1 text-sm text-slate-600">{config.description}</p>}<ul className="mt-2 space-y-1 text-sm text-slate-700">{kitItems.filter((item) => item.config_id === config.id).map((item) => <li key={item.id}>{item.item_name}{item.quantity > 1 ? ` x ${item.quantity}` : ''}{!item.is_active ? ' (inactive)' : ''}{typeof item.details === 'object' && item.details && 'description' in item.details && typeof item.details.description === 'string' ? ` - ${item.details.description}` : ''}{typeof item.details === 'object' && item.details && 'variants' in item.details && Array.isArray(item.details.variants) && item.details.variants.length ? ` | Options: ${item.details.variants.map((variant: unknown) => typeof variant === 'string' ? variant : typeof variant === 'object' && variant && 'label' in variant && typeof variant.label === 'string' ? variant.label : '').filter(Boolean).join(', ')}` : ''}</li>)}{!kitItems.some((item) => item.config_id === config.id) && <li className="text-slate-500">No saved inclusions.</li>}</ul></li>)}</ul> : <p className="mt-2 text-sm text-slate-500">No race kit inclusions configured.</p>}</div>
    <div className="flex flex-wrap gap-2 text-sm">
      {safeUrl(event?.banner_url) && <a href={safeUrl(event?.banner_url)!} target="_blank" rel="noreferrer" className="rounded border px-3 py-2 font-semibold text-orange-700">View banner</a>}
      {safeUrl(event?.logo_url) && <a href={safeUrl(event?.logo_url)!} target="_blank" rel="noreferrer" className="rounded border px-3 py-2 font-semibold text-orange-700">View logo</a>}
      {posters.map((image, index) => safeUrl(image.image_url) && <a key={image.id} href={safeUrl(image.image_url)!} target="_blank" rel="noreferrer" className="rounded border px-3 py-2 font-semibold text-orange-700">View poster {index + 1}</a>)}
      {(routes ?? []).map((route, index) => safeUrl(route.route_map_url) && <a key={route.id} href={safeUrl(route.route_map_url)!} target="_blank" rel="noreferrer" className="rounded border px-3 py-2 font-semibold text-orange-700">View route {index + 1}</a>)}
    </div>
  </section>;
}
