'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Monitor, Smartphone } from 'lucide-react';
import type { PublicEventDetails, PublicRegistrationEventShell } from '@/lib/public/events';
import { parseEventSocialLinks } from '@/lib/events/event-social-links';
import { resolveAppearanceBackground, resolveAppearanceForeground } from '@/components/public/event-banner';
import { EventDetailsClient } from '@/app/(public)/events/[eventId]/event-details-client';
import RegisterClient, { type RegistrationPreviewData } from '@/app/(public)/events/[eventId]/register/register-client';
import { RACEDECK_DEFAULT_ACCENT, resolveEventAccent, type EventTheme } from '@/lib/public/event-theme';
import { DEFAULT_PERSONAL_INFORMATION_FIELDS } from '@/lib/registration-form/personal-information-fields';
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes-guard';

type PreviewCategory = { id: string; name: string; distance_km: number | null; category_group_name?: string | null; registration_fee?: number; regular_registration_fee?: number; early_bird_fee?: number | null; early_bird_deadline?: string | null; registration_opens_at?: string | null; registration_closes_at?: string | null; registration_availability?: string; availability_reason?: string; max_slots?: number | null; confirmed_count?: number; gun_start_time?: string | null; cutoff_time?: string | null };
type Event = { id: string; slug?: string; name: string; description: string | null; event_date: string; start_time: string | null; venue: string | null; address: string | null; logo_url: string | null; banner_url: string | null; banner_position_x?: number | null; banner_position_y?: number | null; banner_zoom?: number | null; registration_availability: string; registration_opens_at?: string | null; registration_closes_at?: string | null; assembly_time?: string | null; registration_personal_fields?: string[] | null; lifecycle_status: string; poster_fallback?: boolean; appearance_settings?: unknown; review_status: string; categories?: PreviewCategory[] };
type PreviewPage = { id: string; title: string; type: 'system' | 'custom'; content: string; visible: boolean; display_order?: number };
type Appearance = { version: 1; page: { mode: 'automatic'|'solid-adaptive'|'deep-adaptive'|'custom-solid'|'adaptive-gradient'|'custom-gradient'; color?: string; gradientStart?: string; gradientEnd?: string }; banner: { mode: 'automatic'|'blurred-image'|'solid-matching'|'deep-adaptive'|'adaptive-gradient'; color?: string }; accent: { mode: 'automatic'|'racedeck-default'|'custom'; color?: string } };
const AUTO_APPEARANCE: Appearance = { version: 1, page: { mode: 'automatic' }, banner: { mode: 'automatic' }, accent: { mode: 'automatic' } };
function buildDraftPublicEvent(
  source: Record<string, unknown>,
  categories: Array<Record<string, unknown>>,
  contentPages: PreviewPage[],
  contentImages: Array<{ id: string; image_url: string; display_order?: number }>,
): PublicEventDetails {
  const eventDate = typeof source.event_date === 'string' ? source.event_date : '';
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date());
  const lifecycleStatus = typeof source.lifecycle_status === 'string' ? source.lifecycle_status : null;
  const eventPeriod = lifecycleStatus === 'completed' || (eventDate && eventDate < today)
    ? 'past'
    : lifecycleStatus === 'ongoing' ? 'ongoing' : 'upcoming';
  const previewCategories = categories.map((category) => {
    const registrationFee = Number(category.registration_fee ?? 0);
    const maxSlots = category.max_slots == null ? null : Number(category.max_slots);
    const confirmedCount = Number(category.confirmed_count ?? 0);
    return {
      id: String(category.id ?? ''),
      name: String(category.name ?? ''),
      distance_km: category.distance_km == null ? null : Number(category.distance_km),
      registration_fee: registrationFee,
      regular_registration_fee: registrationFee,
      early_bird_fee: category.early_bird_fee == null ? null : Number(category.early_bird_fee),
      early_bird_deadline: typeof category.early_bird_deadline === 'string' ? category.early_bird_deadline : null,
      max_slots: maxSlots,
      confirmed_count: confirmedCount,
      available_slots: maxSlots == null ? null : Math.max(0, maxSlots - confirmedCount),
      registration_availability: String(category.registration_availability ?? source.registration_availability ?? 'open'),
      gun_start_time: typeof category.gun_start_time === 'string' ? category.gun_start_time : typeof source.gun_start_time === 'string' ? source.gun_start_time : null,
      cutoff_time: typeof category.cutoff_time === 'string' ? category.cutoff_time : typeof source.cutoff_time === 'string' ? source.cutoff_time : null,
    };
  });
  const registrationAvailability = typeof source.registration_availability === 'string' ? source.registration_availability : 'open';
  return {
    id: String(source.id ?? ''),
    slug: String(source.slug ?? ''),
    name: String(source.name ?? ''),
    banner_url: typeof source.banner_url === 'string' ? source.banner_url : null,
    banner_position_x: Number(source.banner_position_x ?? 50),
    banner_position_y: Number(source.banner_position_y ?? 50),
    banner_zoom: Number(source.banner_zoom ?? 1),
    appearance_settings: source.appearance_settings,
    event_date: eventDate,
    venue: typeof source.venue === 'string' ? source.venue : null,
    address: typeof source.address === 'string' ? source.address : null,
    organizer: null,
    social_links: parseEventSocialLinks(source.social_links).links,
    distances: previewCategories.map((category) => category.distance_km).filter((distance): distance is number => distance !== null),
    category_labels: previewCategories.map(({ name, distance_km }) => ({ name, distance_km })),
    registration_availability: registrationAvailability,
    registration_closes_at: typeof source.registration_closes_at === 'string' ? source.registration_closes_at : null,
    starting_registration_fee: previewCategories.length ? Math.min(...previewCategories.map((category) => category.registration_fee)) : null,
    registration_enabled: eventPeriod !== 'past' && !['closed', 'sold_out', 'not_yet_open'].includes(registrationAvailability),
    event_status: lifecycleStatus,
    results_available: false,
    poster_fallback: Boolean(source.poster_fallback),
    event_period: eventPeriod,
    admin_fee_per_registration_cents: 3000,
    e_certificates_available: Boolean(source.e_certificates_available),
    description: typeof source.description === 'string' ? source.description : null,
    tagline: typeof source.tagline === 'string' ? source.tagline : null,
    logo_url: typeof source.logo_url === 'string' ? source.logo_url : null,
    logo_position_x: Number(source.logo_position_x ?? 50),
    logo_position_y: Number(source.logo_position_y ?? 50),
    logo_zoom: Number(source.logo_zoom ?? 1),
    start_time: typeof source.start_time === 'string' ? source.start_time : null,
    registration_opens_at: typeof source.registration_opens_at === 'string' ? source.registration_opens_at : null,
    assembly_time: typeof source.assembly_time === 'string' ? source.assembly_time : null,
    gun_start_time: typeof source.gun_start_time === 'string' ? source.gun_start_time : null,
    cutoff_time: typeof source.cutoff_time === 'string' ? source.cutoff_time : null,
    overall_capacity: source.overall_capacity == null ? null : Number(source.overall_capacity),
    categories: previewCategories,
    schedules: [],
    routes: [],
    content_images: contentImages.map((image) => ({ id: image.id, image_url: image.image_url, display_order: image.display_order ?? 0 })),
    content_pages: contentPages.map((page, index) => ({ id: page.id, title: page.title, type: page.type, content: page.content, visible: page.visible, display_order: page.display_order ?? index })),
    kits: [],
    partners: [],
    partners_load_error: false,
    organizer_details: null,
  };
}

type RegistrationFormPreview = {
  registration_personal_fields?: string[];
  fields?: Array<{
    id: string;
    label: string;
    description?: string | null;
    field_type: RegistrationPreviewData['fields'][number]['field_type'];
    section_key?: 'additional' | 'health';
    is_required: boolean;
    is_active: boolean;
    display_order: number;
    options?: Array<{ id: string; label: string; value: string; display_order: number }>;
  }>;
};

function buildRegistrationPreviewData(event: Event, registrationForm?: RegistrationFormPreview | null): RegistrationPreviewData {
  return {
    service_fee_per_paid_participant_cents: 3000,
    available_payment_methods: [],
    payment_method_preview: [],
    payment_fee_config: null,
    event: {
      id: event.id,
      name: event.name,
      banner_url: event.banner_url,
      banner_position_x: event.banner_position_x ?? 50,
      banner_position_y: event.banner_position_y ?? 50,
      banner_zoom: event.banner_zoom ?? 1,
      appearance_settings: event.appearance_settings,
      poster_fallback: Boolean(event.poster_fallback),
      event_date: event.event_date,
      assembly_time: event.assembly_time ?? null,
      venue: event.venue,
      address: event.address,
      organizer_name: 'the event organizer',
      registration_availability: event.registration_availability,
      registration_personal_fields: registrationForm?.registration_personal_fields ?? event.registration_personal_fields ?? DEFAULT_PERSONAL_INFORMATION_FIELDS,
      registration_opens_at: event.registration_opens_at ?? null,
      registration_closes_at: event.registration_closes_at ?? null,
    },
    categories: (event.categories ?? []).map((category) => {
      const fee = Number(category.regular_registration_fee ?? category.registration_fee ?? 0);
      return {
        id: category.id,
        name: category.name,
        category_group_name: category.category_group_name ?? null,
        distance_km: category.distance_km,
        registration_fee: Number(category.registration_fee ?? fee),
        regular_registration_fee: fee,
        early_bird_fee: category.early_bird_fee ?? null,
        early_bird_deadline: category.early_bird_deadline ?? null,
        registration_opens_at: category.registration_opens_at ?? null,
        registration_closes_at: category.registration_closes_at ?? null,
        registration_availability: category.registration_availability ?? event.registration_availability,
        availability_reason: category.availability_reason ?? '',
        max_slots: category.max_slots ?? null,
        confirmed_count: category.confirmed_count ?? 0,
      };
    }),
    fields: (registrationForm?.fields ?? []).filter((field) => field.is_active).map((field) => ({
      id: field.id,
      label: field.label,
      description: field.description ?? undefined,
      field_type: field.field_type,
      section_key: field.section_key ?? 'additional',
      is_required: field.is_required,
      event_registration_field_options: (field.options ?? []).map((option) => ({ ...option })),
    })),
    kits: [],
    merchandise: [],
    waiver: null,
  };
}

function buildRegistrationPreviewShell(event: Event): PublicRegistrationEventShell {
  return {
    id: event.id,
    slug: event.slug ?? event.id,
    name: event.name,
    banner_url: event.banner_url,
    banner_position_x: event.banner_position_x ?? 50,
    banner_position_y: event.banner_position_y ?? 50,
    banner_zoom: event.banner_zoom ?? 1,
    appearance_settings: event.appearance_settings,
    event_date: event.event_date,
    venue: event.venue,
    address: event.address,
    poster_fallback: Boolean(event.poster_fallback),
    assembly_time: event.assembly_time ?? null,
    registration_opens_at: event.registration_opens_at ?? null,
    registration_closes_at: event.registration_closes_at ?? null,
  };
}

export default function OrganizerEventPreview({ params }: { params: { eventId: string } }) {
  const [event, setEvent] = useState<Event | null>(null); const [content, setContent] = useState<PublicEventDetails | null>(null); const [registrationForm, setRegistrationForm] = useState<RegistrationFormPreview | null>(null); const [contentStorageAvailable, setContentStorageAvailable] = useState(true); const [message, setMessage] = useState('Loading preview...');
  const [bannerTheme, setBannerTheme] = useState<EventTheme | null>(null);
  const [savedAppearance, setSavedAppearance] = useState<Appearance>(AUTO_APPEARANCE);
  const [draftAppearance, setDraftAppearance] = useState<Appearance>(AUTO_APPEARANCE);
  const [previewSize, setPreviewSize] = useState<'desktop'|'mobile'>('desktop');
  const [previewMode, setPreviewMode] = useState<'details'|'registration'>('details');
  const [appearanceMessage, setAppearanceMessage] = useState('');
  const [savingAppearance, setSavingAppearance] = useState(false);
  const [appearanceLoading, setAppearanceLoading] = useState(true);
  const [appearancePersistenceAvailable, setAppearancePersistenceAvailable] = useState(false);
  const [appearanceCanSave, setAppearanceCanSave] = useState(false);
  useEffect(() => {
    Promise.all([
      fetch(`/api/organizer/events/${params.eventId}`),
      fetch(`/api/public/events/${params.eventId}`).catch(() => null),
      fetch(`/api/organizer/events/${params.eventId}/registration-form`, { cache: 'no-store' }),
    ]).then(async ([eventResponse, contentResponse, registrationFormResponse]) => {
      const eventBody = await eventResponse.json();
      if (!eventResponse.ok) throw new Error(eventBody.error ?? 'Preview could not be loaded.');
      const registrationFormBody = await registrationFormResponse.json().catch(() => null) as (RegistrationFormPreview & { error?: string }) | null;
      if (!registrationFormResponse.ok || !registrationFormBody || !Array.isArray(registrationFormBody.fields)) {
        throw new Error(registrationFormBody?.error || 'Registration form settings could not be loaded for this preview.');
      }
      const draftEvent = { ...eventBody.event, categories: eventBody.categories ?? [] } as Event;
      setRegistrationForm(registrationFormBody);
      setContentStorageAvailable(eventBody.content_pages_available !== false);
      const draftPages = (eventBody.content_pages ?? []) as PreviewPage[];
      const publicBody = contentResponse?.ok ? await contentResponse.json() : null;
      const publicEvent = publicBody?.event as PublicEventDetails | undefined;
      const draftPublicEvent = buildDraftPublicEvent(
        eventBody.event as Record<string, unknown>,
        (eventBody.categories ?? []) as Array<Record<string, unknown>>,
        draftPages,
        (eventBody.content_images ?? []) as Array<{ id: string; image_url: string; display_order?: number }>,
      );
      if (publicEvent && publicEvent.id === eventBody.event.id) {
        setContent(publicEvent);
        setEvent({ ...draftEvent, ...publicEvent, lifecycle_status: publicEvent.event_status ?? draftEvent.lifecycle_status });
      } else {
        setEvent(draftEvent);
        setContent(draftPublicEvent);
      }
      setMessage('');
    }).catch((error) => setMessage(error instanceof Error ? error.message : 'Preview could not be loaded.'));
  }, [params.eventId]);
  useEffect(() => {
    let active = true;
    setAppearanceLoading(true);
    setAppearancePersistenceAvailable(false);
    setAppearanceCanSave(false);
    setAppearanceMessage('');
    void fetch(`/api/organizer/events/${params.eventId}/appearance`).then(async response => {
      const body = await response.json().catch(() => null) as { settings?: unknown; can_manage?: boolean; error?: string; code?: string } | null;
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
      setAppearanceCanSave(body?.can_manage === true);
    }).catch(() => {
      if (active) setAppearanceMessage('Could not connect to load appearance settings. Check your connection and try again.');
    }).finally(() => {
      if (active) setAppearanceLoading(false);
    });
    return () => { active = false; };
  }, [params.eventId]);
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
  const registrationPreviewData = useMemo(() => event ? buildRegistrationPreviewData(event, registrationForm) : null, [event, registrationForm]);
  const registrationPreviewEvent = useMemo(() => event ? buildRegistrationPreviewShell(event) : null, [event]);
  async function saveAppearance(): Promise<boolean> {
    if (!appearancePersistenceAvailable || !appearanceCanSave || appearanceLoading || savingAppearance || !appearanceHasUnsavedChanges || appearanceColorsInvalid) return false;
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
      <aside aria-label="Appearance controls" className="min-h-0 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2.5">
        <h2 className="text-sm font-bold text-[#071b41]">Appearance</h2>
        <fieldset disabled={appearanceLoading || savingAppearance || !appearanceCanSave} className="m-0 min-w-0 border-0 p-0">
        <fieldset className="mt-2 rounded-md border border-slate-200 p-2">
          <legend className="px-1 text-xs font-semibold text-slate-700">Page background</legend>
          <div className="grid grid-cols-2 gap-x-1 gap-y-0.5">
          {([
            { label: 'Automatic', mode: 'automatic' as const },
            { label: 'Adaptive solid', mode: 'solid-adaptive' as const },
            { label: 'Adaptive Gradient', mode: 'adaptive-gradient' as const },
            { label: 'Deep adaptive', mode: 'deep-adaptive' as const },
            { label: 'Custom color', mode: 'custom-solid' as const },
            { label: 'Custom gradient', mode: 'custom-gradient' as const },
          ]).map(option => <label key={option.mode} className="flex min-h-7 cursor-pointer items-center gap-1.5 rounded px-1 text-[11px] text-slate-700 hover:bg-slate-50"><input type="radio" name="page-background" checked={draftAppearance.page.mode === option.mode} onChange={() => setDraftAppearance(value => ({ ...value, page: option.mode === 'custom-gradient' ? { ...value.page, mode: option.mode, gradientStart: value.page.gradientStart ?? bannerTheme?.backgroundPalette[0] ?? '#f1f5f9', gradientEnd: value.page.gradientEnd ?? bannerTheme?.backgroundPalette[1] ?? '#071b41' } : option.mode === 'custom-solid' ? { mode: option.mode, color: isHexColor(value.page.color ?? '') ? value.page.color : pageColorInput } : { ...value.page, mode: option.mode } }))} className="accent-orange-600" />{option.label}</label>)}
          </div>
        </fieldset>
        <p className="mt-1 break-words px-1 text-[10px] text-slate-500">Resolved: <output aria-label="Resolved page background color" className="font-mono uppercase">{pageBackgroundValue}</output></p>
        {(draftAppearance.page.mode === 'custom-solid' || draftAppearance.page.mode === 'solid-adaptive') && <div className="mt-2">{draftAppearance.page.mode === 'custom-solid' ? <div className="flex items-center justify-between gap-2 text-xs text-slate-600"><label htmlFor="page-background-hex">Custom page color</label><div className="flex items-center gap-2"><input id="page-background-hex" type="text" aria-label="Page background HEX value" maxLength={7} spellCheck={false} value={draftAppearance.page.color ?? pageColorInput} aria-invalid={pageColorInvalid} onChange={e => setDraftAppearance(value => ({ ...value, page: { ...value.page, mode: 'custom-solid', color: e.target.value } }))} onBlur={() => setDraftAppearance(value => value.page.color === undefined ? value : ({ ...value, page: { ...value.page, color: normalizeHex(value.page.color) } }))} className="w-24 rounded border border-slate-300 px-2 py-1 font-mono uppercase text-slate-800" placeholder="#RRGGBB" /><input type="color" aria-label="Page background color picker" className="h-7 w-10 cursor-pointer rounded border border-slate-200" value={isHexColor(pageColorInput) ? pageColorInput : '#f1f5f9'} onChange={e => setDraftAppearance(value => ({ ...value, page: { ...value.page, mode: 'custom-solid', color: e.target.value } }))} /></div></div> : <div className="flex justify-between gap-2 text-xs text-slate-600">Resolved solid color <output className="font-mono text-[11px] uppercase">{pageColorInput.toUpperCase()}</output></div>}{pageColorInvalid && <p role="alert" className="mt-1 text-[11px] text-red-700">Enter a valid page color HEX such as #1A64B7.</p>}</div>}
        {draftAppearance.page.mode === 'custom-gradient' && <div className="mt-2 space-y-2 text-xs text-slate-600">{(['gradientStart', 'gradientEnd'] as const).map(key => { const color = draftAppearance.page[key] ?? '#f1f5f9'; const invalid = draftAppearance.page[key] !== undefined && !isHexColor(color); return <div key={key}><div className="flex items-center justify-between gap-2"><label htmlFor={`${key}-hex`}>{key === 'gradientStart' ? 'Gradient start' : 'Gradient end'}</label><span className="flex items-center gap-2"><input id={`${key}-hex`} type="text" aria-label={`${key === 'gradientStart' ? 'Gradient start' : 'Gradient end'} HEX value`} maxLength={7} spellCheck={false} value={color} aria-invalid={invalid} onChange={e => setDraftAppearance(value => ({ ...value, page: { ...value.page, [key]: e.target.value } }))} onBlur={() => setDraftAppearance(value => ({ ...value, page: { ...value.page, [key]: normalizeHex(value.page[key] ?? '') } }))} className="w-24 rounded border border-slate-300 px-2 py-1 font-mono uppercase text-slate-800" placeholder="#RRGGBB" /><input aria-label={`${key === 'gradientStart' ? 'Gradient start' : 'Gradient end'} color picker`} type="color" className="h-6 w-8 cursor-pointer rounded border border-slate-200" value={isHexColor(color) ? color : '#f1f5f9'} onChange={e => setDraftAppearance(value => ({ ...value, page: { ...value.page, [key]: e.target.value } }))} /></span></div>{invalid && <p role="alert" className="mt-1 text-[11px] text-red-700">Enter a valid HEX color such as #1A64B7.</p>}</div>; })}</div>}
        <fieldset className="mt-3 rounded-md border border-slate-200 p-2">
          <legend className="px-1 text-xs font-semibold text-slate-700">Banner extension</legend>
          <div className="grid grid-cols-2 gap-x-1 gap-y-0.5">
          {([
            { label: 'Automatic', mode: 'automatic' as const },
            { label: 'Blurred image', mode: 'blurred-image' as const },
            { label: 'Solid matching', mode: 'solid-matching' as const },
            { label: 'Deep adaptive', mode: 'deep-adaptive' as const },
            { label: 'Adaptive gradient', mode: 'adaptive-gradient' as const },
          ]).map(option => <label key={option.mode} className="flex min-h-7 cursor-pointer items-center gap-1.5 rounded px-1 text-[11px] text-slate-700 hover:bg-slate-50"><input type="radio" name="banner-extension" checked={draftAppearance.banner.mode === option.mode} onChange={() => setDraftAppearance(value => ({ ...value, banner: { ...value.banner, mode: option.mode } }))} className="accent-orange-600" />{option.label}</label>)}
          </div>
        </fieldset>
        {bannerTheme?.backgroundPalette.length ? <div className="mt-2 px-1"><p className="mb-1 text-[11px] text-slate-600">Suggested page colors</p><div className="flex flex-wrap items-center gap-1.5">{bannerTheme.backgroundPalette.slice(0, 8).map(color => { const selected = draftAppearance.page.mode === 'custom-solid' && draftAppearance.page.color?.toLowerCase() === color.toLowerCase(); return <button type="button" key={`page-${color}`} title={`Use ${color} as the page background`} aria-label={`Use suggested page color ${color}`} aria-pressed={selected} style={{ backgroundColor: color }} className={`h-5 w-5 rounded-full border border-slate-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 ${selected ? 'ring-2 ring-orange-600 ring-offset-1' : ''}`} onClick={() => setDraftAppearance(value => ({ ...value, page: { ...value.page, mode: 'custom-solid', color } }))} />; })}</div></div> : null}
        {draftAppearance.banner.mode === 'solid-matching' && <>
          <div className="mt-2"><div className="flex items-center justify-between gap-2 text-xs text-slate-600"><label htmlFor="banner-extension-hex">Banner extension color</label><span className="flex items-center gap-2"><input id="banner-extension-hex" type="text" aria-label="Banner extension HEX value" maxLength={7} spellCheck={false} value={draftAppearance.banner.color ?? bannerColorInput} aria-invalid={bannerColorInvalid} onChange={e => setDraftAppearance(value => ({ ...value, banner: { ...value.banner, color: e.target.value } }))} onBlur={() => setDraftAppearance(value => value.banner.color === undefined ? value : ({ ...value, banner: { ...value.banner, color: normalizeHex(value.banner.color) } }))} className="w-24 rounded border border-slate-300 px-2 py-1 font-mono uppercase text-slate-800" placeholder="#RRGGBB" /><input type="color" aria-label="Banner extension color picker" className="h-7 w-10 cursor-pointer rounded border border-slate-200" value={isHexColor(bannerColorInput) ? bannerColorInput : '#f1f5f9'} onChange={e => setDraftAppearance(value => ({ ...value, banner: { ...value.banner, color: e.target.value } }))} /></span></div>{bannerColorInvalid && <p role="alert" className="mt-1 text-[11px] text-red-700">Enter a valid banner HEX color such as #1A64B7.</p>}</div>
          {bannerTheme?.palette.length ? <div className="mt-2"><p className="mb-1 text-xs text-slate-600">Suggested banner colors</p><div className="flex flex-wrap items-center gap-1.5">{bannerTheme.palette.slice(0, 8).map(color => { const selected = bannerColorInput.toLowerCase() === color.toLowerCase(); return <button type="button" key={`banner-${color}`} title={`Use ${color} for banner extension`} aria-label={`Use suggested banner color ${color}`} aria-pressed={selected} style={{ backgroundColor: color }} className={`h-6 w-6 rounded-full border border-slate-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 ${selected ? 'ring-2 ring-orange-600 ring-offset-1' : ''}`} onClick={() => setDraftAppearance(value => ({ ...value, banner: { ...value.banner, color } }))} />; })}</div></div> : null}
        </>}
        <fieldset className="mt-3 rounded-md border border-slate-200 p-2">
          <legend className="flex w-full items-center justify-between gap-2 px-1 text-xs font-semibold text-slate-700">Accent color <output aria-label="Resolved accent HEX" className="font-mono text-[10px] uppercase">{eventAccent.color}</output></legend>
          <div className="grid grid-cols-2 gap-x-1 gap-y-0.5">
          {([
            { label: 'Automatic', mode: 'automatic' as const },
            { label: 'RaceDeck Default', mode: 'racedeck-default' as const },
            { label: 'Custom color', mode: 'custom' as const },
          ]).map(option => <label key={option.mode} className="flex min-h-7 cursor-pointer items-center gap-1.5 rounded px-1 text-[11px] text-slate-700 hover:bg-slate-50"><input type="radio" name="event-accent" checked={draftAppearance.accent.mode === option.mode} onChange={() => setDraftAppearance(value => ({ ...value, accent: option.mode === 'custom' ? { mode: 'custom', color: value.accent.color ?? eventAccent.color } : { ...value.accent, mode: option.mode } }))} className="accent-orange-600" />{option.label}</label>)}
          </div>
        </fieldset>
        {draftAppearance.accent.mode === 'custom' && <div className="mt-2 space-y-2">
          <label className="flex items-center justify-between gap-2 text-xs text-slate-600">Custom accent <input type="color" aria-label="Custom event accent color" className="h-7 w-10 cursor-pointer rounded border border-slate-200" value={/^#[\da-f]{6}$/i.test(accentColorInput) ? accentColorInput : RACEDECK_DEFAULT_ACCENT} onChange={event => setDraftAppearance(value => ({ ...value, accent: { ...value.accent, mode: 'custom', color: event.target.value } }))} /></label>
          <label className="block text-xs text-slate-600">HEX value<input type="text" aria-label="Event accent HEX value" value={accentColorInput.toUpperCase()} maxLength={7} spellCheck={false} aria-invalid={accentColorInvalid} onChange={event => setDraftAppearance(value => ({ ...value, accent: { ...value.accent, mode: 'custom', color: event.target.value } }))} onBlur={() => setDraftAppearance(value => ({ ...value, accent: { ...value.accent, color: normalizeHex(value.accent.color ?? '') } }))} className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 font-mono uppercase text-slate-800" placeholder="#EA580C" /></label>
          {accentColorInvalid && <p className="text-[11px] text-red-700">Enter a valid HEX color such as #EA580C.</p>}
        </div>}
        {bannerTheme?.accentPalette?.length ? <div className="mt-2 px-1"><p className="mb-1 text-[11px] text-slate-600">Suggested accent colors</p><div className="flex flex-wrap items-center gap-1.5">{bannerTheme.accentPalette.slice(0, 8).map(color => { const selected = draftAppearance.accent.mode === 'custom' && draftAppearance.accent.color?.toLowerCase() === color.toLowerCase(); return <button type="button" key={`accent-${color}`} title={`Use ${color} as the event accent`} aria-label={`Use suggested accent color ${color}`} aria-pressed={selected} style={{ backgroundColor: color }} className={`h-5 w-5 rounded-full border border-slate-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 ${selected ? 'ring-2 ring-orange-600 ring-offset-1' : ''}`} onClick={() => setDraftAppearance(value => ({ ...value, accent: { mode: 'custom', color } }))} />; })}</div></div> : null}
        </fieldset>
        <div className="sticky bottom-0 mt-3 grid grid-cols-[1fr_auto] gap-2 border-t border-slate-200 bg-white pt-2"><button type="button" disabled={savingAppearance || appearanceLoading || !appearancePersistenceAvailable || !appearanceCanSave || !appearanceHasUnsavedChanges || appearanceColorsInvalid} title={!appearancePersistenceAvailable ? 'Appearance settings cannot be saved until persistence is available.' : !appearanceCanSave ? 'Event management permission is required to save appearance settings.' : appearanceColorsInvalid ? 'Correct each invalid color value before saving.' : !appearanceHasUnsavedChanges ? 'There are no appearance changes to save.' : undefined} className="rounded-md bg-orange-600 px-3 py-2 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-60" onClick={() => void saveAppearance()}>{savingAppearance ? 'Saving...' : appearanceLoading ? 'Loading...' : 'Save changes'}</button><button type="button" disabled={appearanceLoading || savingAppearance || !appearanceCanSave} className="rounded-md border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60" onClick={() => { setDraftAppearance(AUTO_APPEARANCE); setAppearanceMessage('Reset to Automatic. Save to apply this change.'); }}>Reset to automatic</button></div>
        <p role="status" className="mt-2 text-xs leading-4 text-slate-500">{appearanceMessage || (appearanceLoading ? 'Loading saved appearance settings…' : !appearancePersistenceAvailable ? 'Appearance settings are unavailable until the required migration is applied.' : !appearanceCanSave ? 'You can preview appearance settings, but event management permission is required to save them.' : appearanceHasUnsavedChanges ? 'Unsaved changes apply to this preview only.' : 'Saved appearance')}</p>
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
        <div className="min-h-0 flex-1 overflow-auto bg-white">
        {previewMode === 'registration' ? registrationPreviewData && registrationPreviewEvent ? <RegisterClient params={{ eventId: event.id }} event={registrationPreviewEvent} previewData={registrationPreviewData} previewDevice={previewSize} appearanceOverride={draftAppearance} /> : <p role="status" className="grid min-h-64 place-items-center text-sm text-slate-600">Loading registration preview...</p> : content ? <EventDetailsClient event={content} appearanceOverride={draftAppearance} previewDevice={previewSize} onThemeChange={setBannerTheme} /> : <p role="status" className="grid min-h-64 place-items-center text-sm text-slate-600">Loading event details preview...</p>}
        </div>
      </div>
      </div>
      </section>
    </main>
  );
}
