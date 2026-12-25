'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { ArrowLeft, Monitor, Smartphone } from 'lucide-react';
import type { PublicEventDetails } from '@/lib/public/events';
import { ContentEditor } from '@/components/organizer/content-editor';
import { EventBanner, resolveAppearanceBackground, resolveAppearanceForeground } from '@/components/public/event-banner';
import { EventDetailsClient } from '@/app/(public)/events/[eventId]/event-details-client';
import { eventAccentCssVariables, RACEDECK_DEFAULT_ACCENT, resolveEventAccent, type EventTheme } from '@/lib/public/event-theme';
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes-guard';

type Event = { id: string; name: string; description: string | null; event_date: string; start_time: string | null; venue: string | null; address: string | null; logo_url: string | null; banner_url: string | null; banner_position_x?: number | null; banner_position_y?: number | null; banner_zoom?: number | null; registration_availability: string; lifecycle_status: string; poster_fallback?: boolean; review_status: string; categories?: Array<{ id: string; name: string; distance_km: number | null }> };
type Tab = string;
type PreviewPage = { id: string; title: string; type: 'system' | 'custom'; content: string; visible: boolean; display_order?: number };
type Appearance = { version: 1; page: { mode: 'automatic'|'solid-adaptive'|'deep-adaptive'|'custom-solid'|'adaptive-gradient'|'custom-gradient'; color?: string; gradientStart?: string; gradientEnd?: string }; banner: { mode: 'automatic'|'blurred-image'|'solid-matching'|'deep-adaptive'|'adaptive-gradient'; color?: string }; accent: { mode: 'automatic'|'racedeck-default'|'custom'; color?: string } };
const AUTO_APPEARANCE: Appearance = { version: 1, page: { mode: 'automatic' }, banner: { mode: 'automatic' }, accent: { mode: 'automatic' } };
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
  const [previewMode, setPreviewMode] = useState<'details'|'registration'>('details');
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
      const stored = body?.settings && typeof body.settings === 'object' && 'page' in body.settings && 'banner' in body.settings ? body.settings as Partial<Appearance> : AUTO_APPEARANCE;
      const value: Appearance = { ...AUTO_APPEARANCE, ...stored, accent: stored.accent ?? { mode: 'automatic' } };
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
  const posterImages = content?.content_images?.length ? content.content_images : draftImages;
  // Match the main event cards and homepage hero: prefer the event banner, then
  // fall back to the first uploaded poster for events without a dedicated banner.
  const heroImage = event?.banner_url ?? posterImages[0]?.image_url ?? null;
  const heroUsesPosterFallback = Boolean(event?.poster_fallback || !event?.banner_url);
  const text = splitContent(event?.description ?? null);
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
  const eventAccent = resolveEventAccent(draftAppearance, bannerTheme);
  const accentColorInput = draftAppearance.accent.color ?? eventAccent.color;
  const accentColorInvalid = draftAppearance.accent.mode === 'custom' && !/^#[\da-f]{6}$/i.test(draftAppearance.accent.color ?? '');
  const pageColorInput = draftAppearance.page.mode === 'custom-solid'
    ? draftAppearance.page.color ?? bannerTheme?.backgroundPalette[0] ?? '#f1f5f9'
    : bannerTheme?.solidBackground ?? '#f1f5f9';
  const resolvedPageBackground = resolveAppearanceBackground(draftAppearance, bannerTheme);
  const pageBackgroundHexes = Array.from(new Set(resolvedPageBackground.match(/#[\da-f]{6}/gi) ?? []), color => color.toUpperCase());
  const pageBackgroundValue = pageBackgroundHexes.length > 1
    ? `Stops ${pageBackgroundHexes.join(' → ')}`
    : pageBackgroundHexes[0] ?? pageColorInput.toUpperCase();
  const bannerColorInput = draftAppearance.banner.color ?? bannerTheme?.accentColor ?? '#f1f5f9';
  const isHexColor = (value: string) => /^#[\da-f]{6}$/i.test(value);
  const normalizeHex = (value: string) => /^[\da-f]{6}$/i.test(value) ? `#${value}` : value;
  const pageColorInvalid = draftAppearance.page.mode === 'custom-solid' && draftAppearance.page.color !== undefined && !isHexColor(draftAppearance.page.color);
  const gradientColorInvalid = draftAppearance.page.mode === 'custom-gradient'
    && (['gradientStart', 'gradientEnd'] as const).some(key => draftAppearance.page[key] !== undefined && !isHexColor(draftAppearance.page[key] ?? ''));
  const bannerColorInvalid = draftAppearance.banner.mode === 'solid-matching' && draftAppearance.banner.color !== undefined && !isHexColor(draftAppearance.banner.color);
  const appearanceColorsInvalid = accentColorInvalid || pageColorInvalid || gradientColorInvalid || bannerColorInvalid;
  async function saveAppearance(): Promise<boolean> {
    if (!appearancePersistenceAvailable || appearanceLoading || savingAppearance || !appearanceHasUnsavedChanges || appearanceColorsInvalid) return false;
    setSavingAppearance(true);
    setAppearanceMessage('');
    try {
      const response = await fetch(`/api/organizer/events/${params.eventId}/appearance`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ settings: draftAppearance }),
      });
      const body = await response.json().catch(() => ({})) as { settings?: Appearance; error?: string };
      if (!response.ok || !body.settings) throw new Error(body.error ?? 'Appearance could not be saved.');
      setSavedAppearance(body.settings);
      setDraftAppearance(body.settings);
      setAppearanceMessage('Appearance saved.');
      return true;
    } catch (error) {
      setAppearanceMessage(error instanceof Error ? error.message : 'Appearance could not be saved.');
      return false;
    } finally {
      setSavingAppearance(false);
    }
  }
  const unsavedGuard = useUnsavedChangesGuard({
    isDirty: appearanceHasUnsavedChanges,
    isSaving: savingAppearance,
    saveChanges: saveAppearance,
    discardChanges: () => {
      setDraftAppearance(savedAppearance);
      setAppearanceMessage('');
    },
  });
  const heroLabel = event && ['published', 'ongoing', 'completed'].includes(event.lifecycle_status) ? 'Featured Event' : 'Draft Event';
  if (!event) return <main className="p-6"><p role="status">{message}</p><Link href={`/organizer/events/${params.eventId}/setup/details`} className="mt-4 inline-block text-orange-600">Back to edit</Link>{unsavedGuard.dialog}</main>;
  return (
    <main className="fixed inset-0 z-[100] h-dvh w-screen min-h-0 overflow-hidden bg-slate-100 p-0" style={{ color: resolveAppearanceForeground(draftAppearance, bannerTheme) }}>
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
          ]).map(option => <label key={option.mode} className="flex cursor-pointer items-center gap-2 text-xs text-slate-700"><input type="radio" name="page-background" checked={draftAppearance.page.mode === option.mode || (option.mode === 'solid-adaptive' && draftAppearance.page.mode === 'custom-solid')} onChange={() => setDraftAppearance(value => ({ ...value, page: option.mode === 'custom-gradient' ? { ...value.page, mode: option.mode, gradientStart: value.page.gradientStart ?? bannerTheme?.backgroundPalette[0] ?? '#f1f5f9', gradientEnd: value.page.gradientEnd ?? bannerTheme?.backgroundPalette[1] ?? '#071b41' } : { ...value.page, mode: option.mode } }))} className="accent-orange-600" />{option.label}</label>)}
        </fieldset>
        <p className="mt-1 break-words text-[10px] text-slate-500">Resolved: <output aria-label="Resolved page background color" className="font-mono uppercase">{pageBackgroundValue}</output></p>
        {(draftAppearance.page.mode === 'custom-solid' || draftAppearance.page.mode === 'solid-adaptive') && <div className="mt-2">{draftAppearance.page.mode === 'custom-solid' ? <div className="flex items-center justify-between gap-2 text-xs text-slate-600"><label htmlFor="page-background-hex">Custom page color</label><div className="flex items-center gap-2"><input id="page-background-hex" type="text" aria-label="Page background HEX value" maxLength={7} spellCheck={false} value={draftAppearance.page.color ?? pageColorInput} aria-invalid={pageColorInvalid} onChange={e => setDraftAppearance(value => ({ ...value, page: { ...value.page, mode: 'custom-solid', color: e.target.value } }))} onBlur={() => setDraftAppearance(value => value.page.color === undefined ? value : ({ ...value, page: { ...value.page, color: normalizeHex(value.page.color) } }))} className="w-24 rounded border border-slate-300 px-2 py-1 font-mono uppercase text-slate-800" placeholder="#RRGGBB" /><input type="color" aria-label="Page background color picker" className="h-7 w-10 cursor-pointer rounded border border-slate-200" value={isHexColor(pageColorInput) ? pageColorInput : '#f1f5f9'} onChange={e => setDraftAppearance(value => ({ ...value, page: { ...value.page, mode: 'custom-solid', color: e.target.value } }))} /></div></div> : <div className="flex justify-between gap-2 text-xs text-slate-600">Resolved solid color <output className="font-mono text-[11px] uppercase">{pageColorInput.toUpperCase()}</output></div>}{pageColorInvalid && <p role="alert" className="mt-1 text-[11px] text-red-700">Enter a valid page color HEX such as #1A64B7.</p>}</div>}
        {draftAppearance.page.mode === 'custom-gradient' && <div className="mt-2 space-y-2 text-xs text-slate-600">{(['gradientStart', 'gradientEnd'] as const).map(key => { const color = draftAppearance.page[key] ?? '#f1f5f9'; const invalid = draftAppearance.page[key] !== undefined && !isHexColor(color); return <div key={key}><div className="flex items-center justify-between gap-2"><label htmlFor={`${key}-hex`}>{key === 'gradientStart' ? 'Gradient start' : 'Gradient end'}</label><span className="flex items-center gap-2"><input id={`${key}-hex`} type="text" aria-label={`${key === 'gradientStart' ? 'Gradient start' : 'Gradient end'} HEX value`} maxLength={7} spellCheck={false} value={color} aria-invalid={invalid} onChange={e => setDraftAppearance(value => ({ ...value, page: { ...value.page, [key]: e.target.value } }))} onBlur={() => setDraftAppearance(value => ({ ...value, page: { ...value.page, [key]: normalizeHex(value.page[key] ?? '') } }))} className="w-24 rounded border border-slate-300 px-2 py-1 font-mono uppercase text-slate-800" placeholder="#RRGGBB" /><input aria-label={`${key === 'gradientStart' ? 'Gradient start' : 'Gradient end'} color picker`} type="color" className="h-6 w-8 cursor-pointer rounded border border-slate-200" value={isHexColor(color) ? color : '#f1f5f9'} onChange={e => setDraftAppearance(value => ({ ...value, page: { ...value.page, [key]: e.target.value } }))} /></span></div>{invalid && <p role="alert" className="mt-1 text-[11px] text-red-700">Enter a valid HEX color such as #1A64B7.</p>}</div>; })}</div>}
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
        {bannerTheme?.backgroundPalette.length ? <div className="mt-3"><p className="mb-1 text-xs text-slate-600">Suggested page colors</p><div className="flex flex-wrap items-center gap-1.5">{bannerTheme.backgroundPalette.slice(0, 8).map(color => { const selected = draftAppearance.page.mode === 'custom-solid' && draftAppearance.page.color?.toLowerCase() === color.toLowerCase(); return <button type="button" key={`page-${color}`} title={`Use ${color} as the page background`} aria-label={`Use suggested page color ${color}`} aria-pressed={selected} style={{ backgroundColor: color }} className={`h-6 w-6 rounded-full border border-slate-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 ${selected ? 'ring-2 ring-orange-600 ring-offset-1' : ''}`} onClick={() => setDraftAppearance(value => ({ ...value, page: { ...value.page, mode: 'custom-solid', color } }))} />; })}</div></div> : null}
        {draftAppearance.banner.mode === 'solid-matching' && <>
          <div className="mt-2"><div className="flex items-center justify-between gap-2 text-xs text-slate-600"><label htmlFor="banner-extension-hex">Banner extension color</label><span className="flex items-center gap-2"><input id="banner-extension-hex" type="text" aria-label="Banner extension HEX value" maxLength={7} spellCheck={false} value={draftAppearance.banner.color ?? bannerColorInput} aria-invalid={bannerColorInvalid} onChange={e => setDraftAppearance(value => ({ ...value, banner: { ...value.banner, color: e.target.value } }))} onBlur={() => setDraftAppearance(value => value.banner.color === undefined ? value : ({ ...value, banner: { ...value.banner, color: normalizeHex(value.banner.color) } }))} className="w-24 rounded border border-slate-300 px-2 py-1 font-mono uppercase text-slate-800" placeholder="#RRGGBB" /><input type="color" aria-label="Banner extension color picker" className="h-7 w-10 cursor-pointer rounded border border-slate-200" value={isHexColor(bannerColorInput) ? bannerColorInput : '#f1f5f9'} onChange={e => setDraftAppearance(value => ({ ...value, banner: { ...value.banner, color: e.target.value } }))} /></span></div>{bannerColorInvalid && <p role="alert" className="mt-1 text-[11px] text-red-700">Enter a valid banner HEX color such as #1A64B7.</p>}</div>
          {bannerTheme?.palette.length ? <div className="mt-2"><p className="mb-1 text-xs text-slate-600">Suggested banner colors</p><div className="flex flex-wrap items-center gap-1.5">{bannerTheme.palette.slice(0, 8).map(color => { const selected = bannerColorInput.toLowerCase() === color.toLowerCase(); return <button type="button" key={`banner-${color}`} title={`Use ${color} for banner extension`} aria-label={`Use suggested banner color ${color}`} aria-pressed={selected} style={{ backgroundColor: color }} className={`h-6 w-6 rounded-full border border-slate-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 ${selected ? 'ring-2 ring-orange-600 ring-offset-1' : ''}`} onClick={() => setDraftAppearance(value => ({ ...value, banner: { ...value.banner, color } }))} />; })}</div></div> : null}
        </>}
        <fieldset className="mt-4 space-y-2 border-t border-slate-200 pt-3">
          <legend className="mb-2 flex w-full items-center justify-between gap-2 text-xs font-medium text-slate-700">Accent color <output aria-label="Resolved accent HEX" className="font-mono text-[11px] uppercase">{eventAccent.color}</output></legend>
          {([
            { label: 'Automatic', mode: 'automatic' as const },
            { label: 'RaceDeck Default', mode: 'racedeck-default' as const },
            { label: 'Custom color', mode: 'custom' as const },
          ]).map(option => <label key={option.mode} className="flex cursor-pointer items-center gap-2 text-xs text-slate-700"><input type="radio" name="event-accent" checked={draftAppearance.accent.mode === option.mode} onChange={() => setDraftAppearance(value => ({ ...value, accent: option.mode === 'custom' ? { mode: 'custom', color: value.accent.color ?? eventAccent.color } : { ...value.accent, mode: option.mode } }))} className="accent-orange-600" />{option.label}</label>)}
        </fieldset>
        {draftAppearance.accent.mode === 'custom' && <div className="mt-2 space-y-2">
          <label className="flex items-center justify-between gap-2 text-xs text-slate-600">Custom accent <input type="color" aria-label="Custom event accent color" className="h-7 w-10 cursor-pointer rounded border border-slate-200" value={/^#[\da-f]{6}$/i.test(accentColorInput) ? accentColorInput : RACEDECK_DEFAULT_ACCENT} onChange={event => setDraftAppearance(value => ({ ...value, accent: { ...value.accent, mode: 'custom', color: event.target.value } }))} /></label>
          <label className="block text-xs text-slate-600">HEX value<input type="text" aria-label="Event accent HEX value" value={accentColorInput.toUpperCase()} maxLength={7} spellCheck={false} aria-invalid={accentColorInvalid} onChange={event => setDraftAppearance(value => ({ ...value, accent: { ...value.accent, mode: 'custom', color: event.target.value } }))} onBlur={() => setDraftAppearance(value => ({ ...value, accent: { ...value.accent, color: normalizeHex(value.accent.color ?? '') } }))} className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 font-mono uppercase text-slate-800" placeholder="#EA580C" /></label>
          {accentColorInvalid && <p className="text-[11px] text-red-700">Enter a valid HEX color such as #EA580C.</p>}
        </div>}
        {bannerTheme?.accentPalette?.length ? <div className="mt-2"><p className="mb-1 text-xs text-slate-600">Suggested accent colors</p><div className="flex flex-wrap items-center gap-1.5">{bannerTheme.accentPalette.slice(0, 8).map(color => { const selected = draftAppearance.accent.mode === 'custom' && draftAppearance.accent.color?.toLowerCase() === color.toLowerCase(); return <button type="button" key={`accent-${color}`} title={`Use ${color} as the event accent`} aria-label={`Use suggested accent color ${color}`} aria-pressed={selected} style={{ backgroundColor: color }} className={`h-6 w-6 rounded-full border border-slate-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 ${selected ? 'ring-2 ring-orange-600 ring-offset-1' : ''}`} onClick={() => setDraftAppearance(value => ({ ...value, accent: { mode: 'custom', color } }))} />; })}</div></div> : null}
        <div className="mt-3 space-y-2"><button disabled={savingAppearance || appearanceLoading || !appearancePersistenceAvailable || !appearanceHasUnsavedChanges || appearanceColorsInvalid} title={!appearancePersistenceAvailable ? 'Appearance settings cannot be saved until persistence is available.' : appearanceColorsInvalid ? 'Correct each invalid color value before saving.' : !appearanceHasUnsavedChanges ? 'There are no appearance changes to save.' : undefined} className="w-full rounded-md bg-orange-600 px-3 py-2 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-60" onClick={() => void saveAppearance()}>{savingAppearance ? 'Saving...' : appearanceLoading ? 'Loading settings...' : 'Save Appearance'}</button><button type="button" className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50" onClick={() => { setDraftAppearance(AUTO_APPEARANCE); setAppearanceMessage('Reset to Automatic. Save to publish this change.'); }}>Reset to Automatic</button></div>
        <p role="status" className="mt-2 text-xs leading-4 text-slate-500">{appearanceMessage || (appearanceLoading ? 'Loading saved appearance settings…' : !appearancePersistenceAvailable ? 'Appearance settings are unavailable until the required local migration is applied.' : appearanceHasUnsavedChanges ? 'Unsaved changes apply to this preview only.' : 'Saved appearance')}</p>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-col rounded-lg bg-slate-200 p-2">
        <div className="mb-2 flex shrink-0 items-center justify-between gap-2">
        <div className="flex gap-1" aria-label="Preview page">
          <button type="button" onClick={() => setPreviewMode('details')} aria-pressed={previewMode === 'details'} className={`rounded px-2 py-1 text-xs font-semibold ${previewMode === 'details' ? 'bg-white text-orange-700 shadow-sm' : 'text-slate-600 hover:bg-white/70'}`}>Event Details</button>
          <button type="button" onClick={() => setPreviewMode('registration')} aria-pressed={previewMode === 'registration'} className={`rounded px-2 py-1 text-xs font-semibold ${previewMode === 'registration' ? 'bg-white text-orange-700 shadow-sm' : 'text-slate-600 hover:bg-white/70'}`}>Registration</button>
        </div>
        <div className="flex gap-1" aria-label="Preview device size">
          <button type="button" onClick={() => setPreviewSize('desktop')} aria-label="Desktop preview" aria-pressed={previewSize === 'desktop'} className={`grid h-7 w-8 place-items-center rounded ${previewSize === 'desktop' ? 'bg-white text-orange-700 shadow-sm' : 'text-slate-600 hover:bg-white/70'}`}><Monitor aria-hidden="true" className="h-4 w-4" /></button>
          <button type="button" onClick={() => setPreviewSize('mobile')} aria-label="Mobile preview" aria-pressed={previewSize === 'mobile'} className={`grid h-7 w-8 place-items-center rounded ${previewSize === 'mobile' ? 'bg-white text-orange-700 shadow-sm' : 'text-slate-600 hover:bg-white/70'}`}><Smartphone aria-hidden="true" className="h-4 w-4" /></button>
        </div>
        </div>
        {!contentStorageAvailable && <p role="status" className="mb-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">Custom event content is unavailable until its Supabase migration is applied.</p>}
        <div className="min-h-0 flex-1 overflow-auto rounded-md border border-slate-300 bg-white">
        {previewMode === 'registration' ? <RegistrationAppearancePreview event={event} appearance={draftAppearance} theme={bannerTheme} previewSize={previewSize} /> : content ? <EventDetailsClient event={content} appearanceOverride={draftAppearance} previewDevice={previewSize} onThemeChange={setBannerTheme} /> : <>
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
      {unsavedGuard.dialog}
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

function RegistrationAppearancePreview({ event, appearance, theme, previewSize }: { event: Event; appearance: Appearance; theme: EventTheme | null; previewSize: 'desktop'|'mobile' }) {
  const accent = resolveEventAccent(appearance, theme);
  const accentStyle = eventAccentCssVariables(accent) as CSSProperties;
  const eventDate = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', month: 'long', day: 'numeric', year: 'numeric' }).format(new Date(`${event.event_date.slice(0, 10)}T12:00:00+08:00`));
  return <article className={`mx-auto min-h-full overflow-hidden bg-white shadow-sm ${previewSize === 'mobile' ? 'w-[390px] max-w-full' : 'w-full'}`} style={{ ...accentStyle, color: resolveAppearanceForeground(appearance, theme) }}>
    <EventBanner variant="contained" bannerUrl={event.banner_url} alt={`${event.name} banner`} fallbackText={event.name} posterFallback={event.poster_fallback} positionX={event.banner_position_x} positionY={event.banner_position_y} zoom={event.banner_zoom} appearanceSettings={appearance} />
    <div className="min-h-full px-4 py-6 sm:px-6" style={{ background: resolveAppearanceBackground(appearance, theme) }}>
      <header className="text-center">
        <h1 style={{ color: 'var(--event-accent-text)' }} className="text-xl font-extrabold sm:text-2xl">{event.name}</h1>
        <p className="mt-1 text-xs text-slate-500">{event.venue ?? event.address ?? 'Location to be announced'}</p>
        <p className="text-xs text-slate-500">{eventDate}</p>
      </header>
      <div className="mx-auto mt-5 max-w-5xl">
        <ol aria-label="Registration progress preview" className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs sm:gap-x-4 sm:text-sm">
          {['Personal Information', 'Waiver Agreement', 'Review', 'Checkout'].map((label, index) => <li key={label} className="flex items-center gap-2">
            <span className={`grid h-5 w-5 place-items-center rounded-full text-[11px] font-bold ${index === 0 ? 'bg-[var(--event-accent)] text-[var(--event-accent-foreground)]' : 'bg-slate-500 text-white'}`}>{index + 1}</span>
            <span className={index === 0 ? 'font-semibold text-slate-700' : 'text-slate-500'}>{label}</span>
            {index < 3 && <span aria-hidden="true" className="text-slate-400">›</span>}
          </li>)}
        </ol>
        <div className="relative mt-2 h-3 overflow-hidden rounded-full bg-slate-200"><div className="h-full w-1/4 bg-[var(--event-accent)]" /><span className="absolute inset-0 flex items-center justify-center text-[10px] text-slate-900">Step 1 of 4</span></div>
        <section className="mt-4 space-y-5 bg-white p-4 sm:p-6">
          <div className="flex items-center justify-between gap-3 border-l-4 bg-[var(--event-accent)] px-4 py-3 text-sm font-bold text-[var(--event-accent-foreground)]" style={{ borderColor: 'var(--event-accent-active)' }}><span>Registrant No. 1</span><span className="text-xs font-medium">Choose a category to begin</span></div>
          <div className="rounded border border-[var(--event-accent)] bg-[var(--event-accent-muted)] p-4">
            <p className="font-bold text-slate-800">{event.categories?.[0]?.distance_km ? `${event.categories[0].distance_km}K` : event.categories?.[0]?.name ?? 'Race category'}</p>
            <p className="mt-1 text-sm text-slate-600">Select a category and enter participant information.</p>
          </div>
          <button type="button" className="rounded px-5 py-2.5 text-sm font-bold" style={{ backgroundColor: 'var(--event-accent)', color: 'var(--event-accent-foreground)' }}>Continue</button>
        </section>
      </div>
    </div>
  </article>;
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
