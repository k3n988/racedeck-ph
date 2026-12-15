'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { PublicEventDetails } from '@/lib/public/events';
import { ContentEditor } from '@/components/organizer/content-editor';
import { EventBanner, resolveAppearanceBackground } from '@/components/public/event-banner';
import type { EventTheme } from '@/lib/public/event-theme';

type Event = { id: string; name: string; description: string | null; event_date: string; start_time: string | null; venue: string | null; address: string | null; logo_url: string | null; banner_url: string | null; banner_position_x?: number | null; banner_position_y?: number | null; banner_zoom?: number | null; registration_availability: string; lifecycle_status: string; poster_fallback?: boolean; review_status: string };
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
  useEffect(() => {
    Promise.all([
      fetch(`/api/organizer/events/${params.eventId}`),
      fetch(`/api/public/events/${params.eventId}`).catch(() => null),
    ]).then(async ([eventResponse, contentResponse]) => {
      const eventBody = await eventResponse.json();
      if (!eventResponse.ok) throw new Error(eventBody.error ?? 'Preview could not be loaded.');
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
        setEvent({ ...eventBody.event, ...publicEvent, lifecycle_status: publicEvent.event_status ?? eventBody.event.lifecycle_status });
      } else {
        setEvent(eventBody.event);
        setContent(null);
      }
      setMessage('');
    }).catch((error) => setMessage(error instanceof Error ? error.message : 'Preview could not be loaded.'));
  }, [params.eventId]);
  useEffect(() => { fetch(`/api/organizer/events/${params.eventId}/appearance`).then(async response => { if (!response.ok) throw new Error('Appearance settings could not be loaded.'); const body = await response.json(); const value = body.settings && typeof body.settings === 'object' && 'page' in body.settings && 'banner' in body.settings ? body.settings as Appearance : AUTO_APPEARANCE; setSavedAppearance(value); setDraftAppearance(value); }).catch(() => setAppearanceMessage('Appearance settings are unavailable until the local migration is applied.')); }, [params.eventId]);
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
  const heroLabel = ['published', 'ongoing'].includes(event.lifecycle_status) ? 'Featured Event' : event.lifecycle_status === 'completed' ? 'Featured Event' : 'Draft Event';
  return (
    <main className="min-h-screen" style={{ background: resolveAppearanceBackground(draftAppearance, bannerTheme), color: bannerTheme?.foregroundColor ?? '#071b41' }}>
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-orange-600">{heroLabel}</p>
          <p className="text-sm font-semibold text-[#071b41]">Previewing your event page</p>
        </div>
        <Link href={`/organizer/events/${event.id}/setup/details`} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50">Back to edit</Link>
      </div>

      <section aria-label="Event appearance" className="mx-auto my-4 max-w-6xl rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-bold text-[#071b41]">Appearance</h2><div className="flex gap-2"><button type="button" onClick={() => setPreviewSize('desktop')} aria-pressed={previewSize==='desktop'} className={`rounded-md border px-3 py-1.5 text-sm ${previewSize==='desktop'?'border-orange-500 text-orange-700':'border-slate-300'}`}>Desktop</button><button type="button" onClick={() => setPreviewSize('mobile')} aria-pressed={previewSize==='mobile'} className={`rounded-md border px-3 py-1.5 text-sm ${previewSize==='mobile'?'border-orange-500 text-orange-700':'border-slate-300'}`}>Mobile</button></div></div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2"><label className="text-sm font-semibold">Page background<select className="mt-1 block w-full rounded-md border border-slate-300 p-2" value={draftAppearance.page.mode} onChange={e=>setDraftAppearance(v=>({...v,page:{...v.page,mode:e.target.value as Appearance['page']['mode']}}))}><option value="automatic">Automatic</option><option value="solid-adaptive">Solid adaptive</option><option value="deep-adaptive">Deep adaptive</option><option value="custom-solid">Custom solid color</option><option value="adaptive-gradient">Adaptive gradient</option><option value="custom-gradient">Custom gradient</option></select></label><label className="text-sm font-semibold">Banner extension<select className="mt-1 block w-full rounded-md border border-slate-300 p-2" value={draftAppearance.banner.mode} onChange={e=>setDraftAppearance(v=>({...v,banner:{...v.banner,mode:e.target.value as Appearance['banner']['mode']}}))}><option value="automatic">Automatic</option><option value="blurred-image">Blurred image</option><option value="solid-matching">Solid matching color</option><option value="deep-adaptive">Deep adaptive color</option><option value="adaptive-gradient">Adaptive gradient</option></select></label></div>
        {draftAppearance.page.mode==='custom-solid' && <label className="mt-3 block text-sm font-semibold">Page color <input type="color" className="ml-2 h-9 w-14" value={draftAppearance.page.color??bannerTheme?.palette[0]??'#f1f5f9'} onChange={e=>setDraftAppearance(v=>({...v,page:{...v.page,color:e.target.value}}))}/></label>}
        {draftAppearance.page.mode==='custom-gradient' && <div className="mt-3 flex gap-4 text-sm font-semibold">Gradient colors{(['gradientStart','gradientEnd'] as const).map(key=><input key={key} aria-label={key==='gradientStart'?'Gradient start':'Gradient end'} type="color" className="h-9 w-14" value={draftAppearance.page[key]??bannerTheme?.palette[key==='gradientStart'?0:1]??'#f1f5f9'} onChange={e=>setDraftAppearance(v=>({...v,page:{...v.page,[key]:e.target.value}}))}/>)}</div>}
        {draftAppearance.banner.mode==='solid-matching' && <label className="mt-3 block text-sm font-semibold">Banner extension color <input type="color" className="ml-2 h-9 w-14" value={draftAppearance.banner.color??bannerTheme?.accentColor??'#f1f5f9'} onChange={e=>setDraftAppearance(v=>({...v,banner:{...v.banner,color:e.target.value}}))}/></label>}
        {bannerTheme?.palette?.length ? <div className="mt-3 flex items-center gap-2 text-xs text-slate-600">Suggested banner colors{bannerTheme.palette.slice(0,5).map(color=><button type="button" key={color} title={`Use ${color}`} aria-label={`Use suggested color ${color}`} style={{backgroundColor:color}} className="h-6 w-6 rounded-full border border-slate-300" onClick={()=>setDraftAppearance(v=>({...v,page:{...v.page,mode:'custom-solid',color}}))}/>)}</div>:null}
        <div className="mt-4 flex flex-wrap items-center gap-2"><button disabled={savingAppearance} className="rounded-md bg-orange-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-60" onClick={async()=>{setSavingAppearance(true);setAppearanceMessage('');try{const response=await fetch(`/api/organizer/events/${params.eventId}/appearance`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({settings:draftAppearance})});const body=await response.json();if(!response.ok)throw new Error(body.error??'Save failed');setSavedAppearance(body.settings);setDraftAppearance(body.settings);setAppearanceMessage('Appearance saved.');}catch(error){setAppearanceMessage(error instanceof Error?error.message:'Appearance could not be saved.');}finally{setSavingAppearance(false);}}}>{savingAppearance?'Saving...':'Save Appearance'}</button><button className="rounded-md border border-slate-300 px-4 py-2 text-sm font-semibold" onClick={()=>{setDraftAppearance(AUTO_APPEARANCE);setAppearanceMessage('Reset to Automatic. Save to publish this change.');}}>Reset to Automatic</button><span role="status" className="text-sm text-slate-600">{appearanceHasUnsavedChanges?'Unsaved changes apply to this preview only.':'Saved appearance'}</span>{appearanceMessage&&<span role="status" className="text-sm text-slate-600">{appearanceMessage}</span>}</div>
      </section>

      {!contentStorageAvailable && <p role="status" className="mx-auto mt-4 max-w-6xl rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Preview is showing the saved event details, but FAQ and custom-tab content is unavailable until the pending Supabase event-content migration is applied.</p>}

      <article className={`mx-auto overflow-hidden bg-white shadow-sm ${previewSize === 'mobile' ? 'max-w-[390px]' : 'max-w-6xl'}`}>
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

        <nav className={`mx-auto flex gap-6 overflow-x-auto border-b border-slate-200 px-5 sm:px-10 ${previewSize==='mobile'?'max-w-[390px]':''}`} aria-label="Event content preview">
          {tabs.map((item) => (
            <button key={item.id} onClick={() => setTab(item.id)} className={`whitespace-nowrap border-b-2 px-1 py-4 text-sm font-bold ${tab === item.id ? 'border-orange-600 text-[#071b41]' : 'border-transparent text-slate-500 hover:text-[#071b41]'}`}>{item.title}</button>
          ))}
        </nav>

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
      </article>
    </main>
  );
}
function PreviewEmpty({ text }: { text: string }) { return <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-sm text-slate-600">{text}</div>; }
