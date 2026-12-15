'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowLeft, Monitor, Smartphone } from 'lucide-react';
import type { PublicEventDetails } from '@/lib/public/events';
import { ContentEditor } from '@/components/organizer/content-editor';
import { EventBanner, resolveAppearanceBackground } from '@/components/public/event-banner';
import { EventDetailsClient } from '@/app/(public)/events/[eventId]/event-details-client';
import type { EventTheme } from '@/lib/public/event-theme';

type Event = { id: string; name: string; description: string | null; event_date: string; start_time: string | null; venue: string | null; address: string | null; logo_url: string | null; banner_url: string | null; banner_position_x?: number | null; banner_position_y?: number | null; banner_zoom?: number | null; registration_availability: string; lifecycle_status: string; poster_fallback?: boolean; review_status: string; categories?: Array<{ id: string; name: string; distance_km: number | null }> };
type Tab = string;
type PreviewPage = { id: string; title: string; type: 'system' | 'custom'; content: string; visible: boolean; display_order?: number };
type Appearance = { version: 1; page: { mode: 'automatic'|'solid-adaptive'|'deep-adaptive'|'custom-solid'|'adaptive-gradient'|'custom-gradient'; color?: string; gradientStart?: string; gradientEnd?: string }; banner: { mode: 'automatic'|'blurred-image'|'solid-matching'|'deep-adaptive'|'adaptive-gradient'; color?: string } };
const AUTO_APPEARANCE: Appearance = { version: 1, page: { mode: 'automatic' }, banner: { mode: 'automatic' } };
function splitContent(description: string | null) {
  const source = description ?? '';
  const markers = [
    { key: 'mechanics' as const, pattern: /(?:^|\n)\s*Race Mechanics\s*\n/i },
    { key: 'faqs' as const, pattern: /(?:^|\n)\s*(?:Frequently Asked Questions(?:\s*\(FAQs\))?|FAQs)\s*:?\s*\n/i },
  ].map((marker) => ({ ...marker, match: marker.pattern.exec(source) }))
    .filter((marker): marker is typeof marker & { match: RegExpExecArray } => marker.match !== null)
    .sort((left, right) => left.match.index - right.match.index);
  const sections: Record<'description' | 'mechanics' | 'faqs', string> = { description: '', mechanics: '', faqs: '' };
  if (!markers.length) return { description: source.trim(), mechanics: '', faqs: '' };
  sections.description = source.slice(0, markers[0].match.index).trim();
  markers.forEach((marker, index) => {
    const start = marker.match.index + marker.match[0].length;
    sections[marker.key] = source.slice(start, markers[index + 1]?.match.index ?? source.length).trim();
  });
  return sections;
}
const hasRichContent = (value: string) => Boolean(value.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim() || /<(img|table)\b/i.test(value));

export default function OrganizerEventPreview({ params }: { params: { eventId: string } }) {
  const [event, setEvent] = useState<Event | null>(null); const [content, setContent] = useState<PublicEventDetails | null>(null); const [draftImages, setDraftImages] = useState<Array<{ id: string; image_url: string }>>([]); const [contentPages, setContentPages] = useState<PreviewPage[]>([]); const [contentStorageAvailable, setContentStorageAvailable] = useState(true); const [message, setMessage] = useState('Loading preview...'); const [tab, setTab] = useState<Tab>('event-details');
  const [bannerTheme, setBannerTheme] = useState<EventTheme | null>(null);
  const [savedAppearance, setSavedAppearance] = useState<Appearance>(AUTO_APPEARANCE);
  const [draftAppearance, setDraftAppearance] = useState<Appearance>(AUTO_APPEARANCE);
  const [previewSize, setPreviewSize] = useState<'desktop'|'mobile'>('desktop');
  const [appearanceMessage, setAppearanceMessage] = useState('');
  const [savingAppearance, setSavingAppearance] = useState(false);
  const [appearanceLoading, setAppearanceLoading] = useState(true);
  const [appearancePersistenceAvailable, setAppearancePersistenceAvailable] = useState(false);
  useEffect(() => {
    Promise.all([
      fetch(`/api/organizer/events/${params.eventId}`),
      fetch(`/api/public/events/${params.eventId}`).catch(() => null),
    ]).then(async ([eventResponse, contentResponse]) => {
      const eventBody = await eventResponse.json();
      if (!eventResponse.ok) throw new Error(eventBody.error ?? 'Preview could not be loaded.');
      const draftEvent = { ...eventBody.event, categories: eventBody.categories ?? [] } as Event;
      setDraftImages(eventBody.content_images ?? []);
      setContentStorageAvailable(eventBody.content_pages_available !== false);
      const draftPages = (eventBody.content_pages ?? []) as PreviewPage[];
      setContentPages(draftPages);
      const firstVisiblePage = draftPages.filter((page) => page.visible).sort((left, right) => (left.display_order ?? 0) - (right.display_order ?? 0))[0];
      setTab(firstVisiblePage?.id ?? 'event-details');
      const publicBody = contentResponse?.ok ? await contentResponse.json() : null;
      const publicEvent = publicBody?.event as PublicEventDetails | undefined;
      if (publicEvent && publicEvent.id === eventBody.event.id) {
        setContent(publicEvent);
        const publicPages = publicEvent.content_pages ?? [];
        setContentPages(publicPages);
        const firstPublicPage = publicPages[0];
        setTab(firstPublicPage?.id ?? 'event-details');
        setEvent({ ...draftEvent, ...publicEvent, lifecycle_status: publicEvent.event_status ?? draftEvent.lifecycle_status });
      } else {
        setEvent(draftEvent);
        setContent(null);
      }
      setMessage('');
    }).catch((error) => setMessage(error instanceof Error ? error.message : 'Preview could not be loaded.'));
  }, [params.eventId]);
  useEffect(() => {
    let active = true;
    setAppearanceLoading(true);
    setAppearancePersistenceAvailable(false);
    setAppearanceMessage('');
    void fetch(`/api/organizer/events/${params.eventId}/appearance`).then(async response => {
      const body = await response.json().catch(() => null) as { settings?: unknown; error?: string; code?: string } | null;
      if (!active) return;
      if (!response.ok) {
        if (body?.code === 'APPEARANCE_SCHEMA_MISSING') {
          setAppearanceMessage('Appearance settings are unavailable because this database is missing the appearance migration. Apply it to the isolated local database.');
        } else if (response.status === 401) {
          setAppearanceMessage('Your organizer session could not be verified. Sign in again to load saved appearance settings.');
        } else if (response.status === 403) {
          setAppearanceMessage('You do not have permission to view these appearance settings. Ask an organization owner for access.');
        } else if (response.status === 404) {
          setAppearanceMessage('This event could not be found.');
        } else {
          setAppearanceMessage(body?.error ?? 'Appearance settings could not be loaded because the server returned an error.');
        }
        return;
      }
      const value = body?.settings && typeof body.settings === 'object' && 'page' in body.settings && 'banner' in body.settings ? body.settings as Appearance : AUTO_APPEARANCE;
      setSavedAppearance(value);
      setDraftAppearance(value);
      setAppearancePersistenceAvailable(true);
    }).catch(() => {
      if (active) setAppearanceMessage('Could not connect to load appearance settings. Check your connection and try again.');
    }).finally(() => {
      if (active) setAppearanceLoading(false);
    });
    return () => { active = false; };
  }, [params.eventId]);
  if (!event) return <main className="p-6"><p role="status">{message}</p><Link href={`/organizer/events/${params.eventId}/setup/details`} className="mt-4 inline-block text-orange-600">Back to edit</Link></main>;
  const posterImages = content?.content_images?.length ? content.content_images : draftImages;
  // Match the main event cards and homepage hero: prefer the event banner, then
  // fall back to the first uploaded poster for events without a dedicated banner.
  const heroImage = event.banner_url ?? posterImages[0]?.image_url ?? null;
  const heroUsesPosterFallback = Boolean(event.poster_fallback || !event.banner_url);
  const text = splitContent(event.description);
  const mechanicsPage = contentPages.find((page) => page.id === 'race-mechanics')?.content ?? '';
  const mechanics = hasRichContent(mechanicsPage) ? mechanicsPage : text.mechanics || content?.description && splitContent(content.description).mechanics;
  const visiblePages = contentPages.filter((page) => page.visible).sort((left, right) => (left.display_order ?? 0) - (right.display_order ?? 0));
  const tabs = visiblePages.length ? visiblePages : [
    { id: 'event-details', title: 'Event Details', type: 'system' as const, content: '', visible: true },
    { id: 'race-mechanics', title: 'Race Mechanics', type: 'system' as const, content: '', visible: true },
    { id: 'faqs', title: 'FAQs', type: 'system' as const, content: '', visible: true },
  ];
  const activeContentPage = contentPages.find((page) => page.id === tab);
  const faqContent = activeContentPage?.content && hasRichContent(activeContentPage.content) ? activeContentPage.content : text.faqs;
  const appearanceHasUnsavedChanges = JSON.stringify(draftAppearance) !== JSON.stringify(savedAppearance);
  const bannerSwatchTarget = draftAppearance.banner.mode === 'solid-matching' ? 'banner extension' : 'page background';
  const heroLabel = ['published', 'ongoing'].includes(event.lifecycle_status) ? 'Featured Event' : event.lifecycle_status === 'completed' ? 'Featured Event' : 'Draft Event';
  return (
    <main className="fixed inset-0 z-[100] h-dvh w-screen min-h-0 overflow-hidden bg-slate-100 p-0" style={{ color: bannerTheme?.foregroundColor ?? '#071b41' }}>
      <section aria-label="Event preview workspace" className="mx-auto flex h-full w-full flex-col overflow-hidden bg-white">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-slate-200 px-3 sm:px-4">
        <Link href={`/organizer/events/${event.id}/setup/details`} className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 hover:text-orange-700"><ArrowLeft aria-hidden="true" className="h-4 w-4" />Event Preview<span className="sr-only">Back to edit</span></Link>
        <span className="hidden text-xs font-medium text-slate-500 sm:inline">{heroLabel}</span>
      </header>
      <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[auto_minmax(0,1fr)] gap-2 bg-slate-100 p-2 lg:grid-cols-[340px_minmax(0,1fr)] lg:grid-rows-1">
      <aside aria-label="Appearance controls" className="min-h-0 overflow-y-auto rounded-lg border border-slate-200 bg-white p-3">
        <h2 className="text-sm font-bold text-[#071b41]">Appearance</h2>
        <fieldset className="mt-3 space-y-2">
          <legend className="mb-2 text-xs font-medium text-slate-700">Page background</legend>
          {([
            { label: 'Automatic', mode: 'automatic' as const },
            { label: 'Solid color', mode: 'solid-adaptive' as const },
            { label: 'Adaptive Gradient', mode: 'adaptive-gradient' as const },
            { label: 'Deep adaptive', mode: 'deep-adaptive' as const },
            { label: 'Custom gradient', mode: 'custom-gradient' as const },
          ]).map(option => <label key={option.mode} className="flex cursor-pointer items-center gap-2 text-xs text-slate-700"><input type="radio" name="page-background" checked={draftAppearance.page.mode === option.mode || (option.mode === 'solid-adaptive' && draftAppearance.page.mode === 'custom-solid')} onChange={() => setDraftAppearance(value => ({ ...value, page: option.mode === 'custom-gradient' ? { ...value.page, mode: option.mode, gradientStart: value.page.gradientStart ?? bannerTheme?.palette[0] ?? '#f1f5f9', gradientEnd: value.page.gradientEnd ?? bannerTheme?.palette[1] ?? '#071b41' } : { ...value.page, mode: option.mode } }))} className="accent-orange-600" />{option.label}</label>)}
        </fieldset>
        {(draftAppearance.page.mode === 'custom-solid' || draftAppearance.page.mode === 'solid-adaptive') && <label className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-600">Choose color <span className="flex items-center gap-2"><output className="font-mono text-[11px] uppercase">{(draftAppearance.page.color ?? bannerTheme?.palette[0] ?? '#f1f5f9').toUpperCase()}</output><input type="color" aria-label="Page background color" className="h-7 w-10 cursor-pointer rounded border border-slate-200" value={draftAppearance.page.color ?? bannerTheme?.palette[0] ?? '#f1f5f9'} onChange={e => setDraftAppearance(value => ({ ...value, page: { ...value.page, mode: 'custom-solid', color: e.target.value } }))} /></span></label>}
        {draftAppearance.page.mode === 'custom-gradient' && <div className="mt-2 flex items-center gap-2 text-xs text-slate-600">Gradient stops{(['gradientStart', 'gradientEnd'] as const).map(key => <input key={key} aria-label={key === 'gradientStart' ? 'Gradient start' : 'Gradient end'} type="color" className="h-6 w-8 cursor-pointer rounded border border-slate-200" value={draftAppearance.page[key] ?? '#f1f5f9'} onChange={e => setDraftAppearance(value => ({ ...value, page: { ...value.page, [key]: e.target.value } }))} />)}</div>}
        <fieldset className="mt-4 space-y-2 border-t border-slate-200 pt-3">
          <legend className="mb-2 text-xs font-medium text-slate-700">Banner extension</legend>
          {([
            { label: 'Automatic', mode: 'automatic' as const },
            { label: 'Blurred image', mode: 'blurred-image' as const },
            { label: 'Solid matching', mode: 'solid-matching' as const },
            { label: 'Deep adaptive', mode: 'deep-adaptive' as const },
            { label: 'Adaptive gradient', mode: 'adaptive-gradient' as const },
          ]).map(option => <label key={option.mode} className="flex cursor-pointer items-center gap-2 text-xs text-slate-700"><input type="radio" name="banner-extension" checked={draftAppearance.banner.mode === option.mode} onChange={() => setDraftAppearance(value => ({ ...value, banner: { ...value.banner, mode: option.mode } }))} className="accent-orange-600" />{option.label}</label>)}
        </fieldset>
        {draftAppearance.banner.mode === 'solid-matching' && <label className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-600">Match color <span className="flex items-center gap-2"><output className="font-mono text-[11px] uppercase">{(draftAppearance.banner.color ?? bannerTheme?.accentColor ?? '#f1f5f9').toUpperCase()}</output><input type="color" aria-label="Banner extension color" className="h-7 w-10 cursor-pointer rounded border border-slate-200" value={draftAppearance.banner.color ?? bannerTheme?.accentColor ?? '#f1f5f9'} onChange={e => setDraftAppearance(value => ({ ...value, banner: { ...value.banner, color: e.target.value } }))} /></span></label>}
        {bannerTheme?.palette?.length ? <div className="mt-3"><p className="mb-1 text-xs text-slate-600">Suggested colors for {bannerSwatchTarget}</p><div className="flex items-center gap-1.5">{bannerTheme.palette.slice(0, 5).map(color => <button type="button" key={color} title={`Use ${color} for ${bannerSwatchTarget}`} aria-label={`Use suggested color ${color} for ${bannerSwatchTarget}`} style={{ backgroundColor: color }} className="h-5 w-5 rounded-full border border-slate-300" onClick={() => setDraftAppearance(value => value.banner.mode === 'solid-matching' ? { ...value, banner: { ...value.banner, color } } : { ...value, page: { ...value.page, mode: 'custom-solid', color } })} />)}</div><p className="mt-1 text-[11px] text-slate-500">Selecting a color updates the {bannerSwatchTarget} preview.</p></div> : null}
        <div className="mt-3 space-y-2"><button disabled={savingAppearance || appearanceLoading || !appearancePersistenceAvailable} title={!appearancePersistenceAvailable ? 'Appearance settings cannot be saved until persistence is available.' : undefined} className="w-full rounded-md bg-orange-600 px-3 py-2 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-60" onClick={async () => { if (!appearancePersistenceAvailable || appearanceLoading || savingAppearance) return; setSavingAppearance(true); setAppearanceMessage(''); try { const response = await fetch(`/api/organizer/events/${params.eventId}/appearance`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ settings: draftAppearance }) }); const body = await response.json(); if (!response.ok) throw new Error(body.error ?? 'Save failed'); setSavedAppearance(body.settings); setDraftAppearance(body.settings); setAppearanceMessage('Appearance saved.'); } catch (error) { setAppearanceMessage(error instanceof Error ? error.message : 'Appearance could not be saved.'); } finally { setSavingAppearance(false); } }}>{savingAppearance ? 'Saving...' : appearanceLoading ? 'Loading settings...' : 'Save Appearance'}</button><button type="button" className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50" onClick={() => { setDraftAppearance(AUTO_APPEARANCE); setAppearanceMessage('Reset to Automatic. Save to publish this change.'); }}>Reset to Automatic</button></div>
        <p role="status" className="mt-2 text-xs leading-4 text-slate-500">{appearanceMessage || (appearanceLoading ? 'Loading saved appearance settings…' : !appearancePersistenceAvailable ? 'Appearance settings are unavailable until the required local migration is applied.' : appearanceHasUnsavedChanges ? 'Unsaved changes apply to this preview only.' : 'Saved appearance')}</p>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-col rounded-lg bg-slate-200 p-2">
        <div className="mb-2 flex shrink-0 justify-end gap-1" aria-label="Preview device size">
          <button type="button" onClick={() => setPreviewSize('desktop')} aria-label="Desktop preview" aria-pressed={previewSize === 'desktop'} className={`grid h-7 w-8 place-items-center rounded ${previewSize === 'desktop' ? 'bg-white text-orange-700 shadow-sm' : 'text-slate-600 hover:bg-white/70'}`}><Monitor aria-hidden="true" className="h-4 w-4" /></button>
          <button type="button" onClick={() => setPreviewSize('mobile')} aria-label="Mobile preview" aria-pressed={previewSize === 'mobile'} className={`grid h-7 w-8 place-items-center rounded ${previewSize === 'mobile' ? 'bg-white text-orange-700 shadow-sm' : 'text-slate-600 hover:bg-white/70'}`}><Smartphone aria-hidden="true" className="h-4 w-4" /></button>
        </div>
        {!contentStorageAvailable && <p role="status" className="mb-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">Custom event content is unavailable until its Supabase migration is applied.</p>}
        <div className="min-h-0 flex-1 overflow-auto rounded-md border border-slate-300 bg-white">
        {content ? <EventDetailsClient event={content} appearanceOverride={draftAppearance} previewDevice={previewSize} onThemeChange={setBannerTheme} /> : <>
      <article className={`mx-auto min-h-full overflow-hidden bg-white shadow-sm transition-[width] duration-200 ${previewSize === 'mobile' ? 'w-[390px] max-w-full' : 'w-full'}`}>
        <EventBanner
          variant="contained"
          bannerUrl={heroImage}
          alt={`${event.name} event banner`}
          fallbackText={event.name}
          posterFallback={heroUsesPosterFallback}
          positionX={event.banner_position_x}
          positionY={event.banner_position_y}
          zoom={event.banner_zoom}
          onThemeChange={setBannerTheme}
          appearanceSettings={draftAppearance}
        />

        <div className="min-h-[420px] p-2 sm:p-3" style={{ background: resolveAppearanceBackground(draftAppearance, bannerTheme) }}>
        <div className={`mx-auto grid items-start gap-2 ${previewSize === 'mobile' ? 'grid-cols-1' : 'grid-cols-[minmax(160px,0.34fr)_minmax(0,1fr)]'}`}>
          <aside className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
            <div className="p-3">
              <div className="mx-auto mb-2 grid h-14 w-14 place-items-center overflow-hidden rounded-full bg-slate-100">{event.logo_url ? <img src={event.logo_url} alt={`${event.name} logo`} className="h-full w-full object-contain" /> : <span className="text-lg font-bold text-orange-600">R</span>}</div>
              <h2 className="text-xs font-bold leading-4 text-[#071b41]">{event.name}</h2>
              <p className="mt-1 text-[9px] text-slate-500">{new Intl.DateTimeFormat('en-PH', { month: 'long', day: 'numeric', year: 'numeric' }).format(new Date(`${event.event_date}T00:00:00`))}</p>
              <p className="mt-1 line-clamp-2 text-[9px] text-slate-500">{event.venue ?? event.address ?? 'Location to be announced'}</p>
              {!!event.categories?.length && <div className="mt-2 border-t border-slate-100 pt-2"><p className="text-[8px] font-bold uppercase text-slate-500">Race categories</p><div className="mt-1 flex flex-wrap gap-1">{event.categories.slice(0, 4).map(category => <span key={category.id} className="rounded-full border border-orange-200 px-1.5 py-0.5 text-[8px] text-orange-700">{category.distance_km == null ? category.name : `${category.distance_km}K`}</span>)}</div></div>}
            </div>
            <div className="border-t border-slate-100 p-2"><button type="button" className="w-full rounded bg-orange-600 px-2 py-1.5 text-[9px] font-bold text-white">Register Now</button></div>
          </aside>
          <section className="min-w-0 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-2.5 py-2">
        <nav className={`mx-auto flex gap-6 overflow-x-auto border-b border-slate-200 px-5 sm:px-10 ${previewSize==='mobile'?'max-w-[390px]':''}`} aria-label="Event content preview">
          {tabs.map((item) => (
            <button key={item.id} onClick={() => setTab(item.id)} className={`whitespace-nowrap border-b-2 px-1 py-4 text-sm font-bold ${tab === item.id ? 'border-orange-600 text-[#071b41]' : 'border-transparent text-slate-500 hover:text-[#071b41]'}`}>{item.title}</button>
          ))}
        </nav>
          <div className="w-[155px] shrink-0"><PreviewCountdown eventDate={event.event_date} startTime={event.start_time} /></div>
          </div>

        <div className="p-5 sm:p-8">
          {(tab === 'event-details' || (visiblePages.length === 0 && tab === 'Event Details')) && (
            <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-8">
              {hasRichContent(contentPages.find((page) => page.id === 'event-details')?.content ?? '') || text.description ? <div className="text-base leading-8 text-slate-600"><ContentEditor value={hasRichContent(contentPages.find((page) => page.id === 'event-details')?.content ?? '') ? contentPages.find((page) => page.id === 'event-details')!.content : text.description} onChange={() => undefined} editorLabel="Event description preview" editable={false} /></div> : <p className="text-base leading-8 text-slate-500">Your event description will appear here after you add it in the Event Content section.</p>}
              {posterImages.length > 0 && <div className="mt-8 space-y-5">{posterImages.map((image) => <img key={image.id} src={image.image_url} alt={`${event.name} poster`} className="h-auto w-full rounded-lg object-contain" />)}</div>}
            </section>
          )}
          {tab === 'race-mechanics' && (
            <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-8">
              {mechanics ? <div className="text-base leading-8 text-slate-600"><ContentEditor value={mechanics} onChange={() => undefined} editorLabel="Race mechanics preview" editable={false} /></div> : <p className="text-base leading-8 text-slate-500">Race mechanics will appear here after you add them in Content &amp; Media.</p>}
            </section>
          )}
          {tab === 'faqs' && (faqContent ? <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-8"><ContentEditor value={faqContent} onChange={() => undefined} editorLabel="Frequently asked questions preview" editable={false} /></section> : <PreviewEmpty text="Frequently asked questions will appear here after you add them." />)}
          {activeContentPage?.type === 'custom' && <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-8"><ContentEditor value={activeContentPage.content} onChange={() => undefined} editorLabel={`${activeContentPage.title} preview`} editable={false} /></section>}
        </div>
          </section>
        </div>
        </div>
      </article>
        </>}
        </div>
      </div>
      </div>
      </section>
    </main>
  );
}
function PreviewEmpty({ text }: { text: string }) { return <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-sm text-slate-600">{text}</div>; }

function PreviewCountdown({ eventDate, startTime }: { eventDate: string; startTime?: string | null }) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    const update = () => setNow(Date.now());
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, []);
  const time = startTime?.match(/^\d{2}:\d{2}(?::\d{2})?/)?.[0] ?? '00:00:00';
  const target = new Date(`${eventDate}T${time}+08:00`).getTime();
  const remaining = now ? Math.max(0, target - now) : null;
  const totalSeconds = remaining === null ? null : Math.floor(remaining / 1000);
  const values = totalSeconds === null ? ['--', '--', '--', '--'] : [
    String(Math.floor(totalSeconds / 86_400)).padStart(2, '0'),
    String(Math.floor((totalSeconds / 3_600) % 24)).padStart(2, '0'),
    String(Math.floor((totalSeconds / 60) % 60)).padStart(2, '0'),
    String(totalSeconds % 60).padStart(2, '0'),
  ];
  return <div className="grid grid-cols-4 gap-1.5" aria-label="Countdown until the event starts">
    {['Days', 'Hours', 'Mins.', 'Secs.'].map((label, index) => <div key={label} className="text-center"><span className="grid h-7 place-items-center rounded bg-orange-600 text-xs font-bold text-white">{values[index]}</span><span className="mt-0.5 block text-[9px] text-slate-500">{label}</span></div>)}
  </div>;
}
