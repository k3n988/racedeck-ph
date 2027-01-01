'use client';

import { type KeyboardEvent as ReactKeyboardEvent, useCallback, useEffect, useMemo, useState } from 'react';
import type { PublicEventDetails } from '@/lib/public/events';
import Link from 'next/link';
import Image from 'next/image';
import { CalendarDays, Globe, MapPin, Phone } from 'lucide-react';
import { ContentEditor } from '@/components/organizer/content-editor';
import { bannerFrameStyle } from '@/lib/events/banner-frame';
import { splitEventDescription } from '@/lib/events/event-description';
import { EventBanner, resolveAppearanceBackground, resolveAppearanceForeground } from '@/components/public/event-banner';
import { PublicSiteHeader } from '@/components/public/public-site-header';
import { prefetchPublicRegistrationInfo } from '@/lib/public/registration-info-cache';
import { eventAccentCssVariables, resolveEventAccent, type EventTheme } from '@/lib/public/event-theme';

type Tab = string;
const unavailable = new Set(['closed', 'sold_out', 'not_yet_open']);
const label = (value: string) => value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
const dateFormat = (value: string) => { const date = new Date(value.includes('T') ? value : `${value}T00:00:00`); return Number.isNaN(date.getTime()) ? 'Date to be announced' : new Intl.DateTimeFormat('en-PH', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }).format(date); };
const dateTimeFormat = (value: string) => { const date = new Date(value); return Number.isNaN(date.getTime()) ? 'Date to be announced' : new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(date); };
function registrationMessage(event: PublicEventDetails) {
  if (event.registration_availability === 'not_yet_open') return event.registration_opens_at ? `Registration opens ${dateTimeFormat(event.registration_opens_at)} (Manila time).` : 'Registration has not opened yet.';
  if (event.registration_availability === 'sold_out') return 'All registration slots are currently sold out.';
  if (event.registration_closes_at && Date.now() >= new Date(event.registration_closes_at).getTime()) return `Registration closed ${dateTimeFormat(event.registration_closes_at)} (Manila time). Contact the organizer if you think the deadline should be extended.`;
  return 'The organizer has closed registration for this event.';
}
const peso = (value: number) => `PHP ${value.toLocaleString('en-PH', { minimumFractionDigits: 2 })}`;
const hasRichContent = (value: string) => Boolean(value.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim() || /<(img|table)\b/i.test(value));

function Countdown({ eventDate, startTime }: { eventDate: string; startTime?: string | null }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const updateNow = () => setNow(Date.now());
    updateNow();
    const timer = window.setInterval(updateNow, 1000);
    return () => window.clearInterval(timer);
  }, []);
  const targetDate = new Date(`${eventDate}T${startTime?.slice(0, 8) || '00:00:00'}`);
  const target = targetDate.getTime();
  const remaining = now === null ? null : Number.isNaN(target) ? 0 : Math.max(0, target - now);
  const totalSeconds = remaining === null ? null : Math.floor(remaining / 1000);
  const currentDate = now === null ? null : new Date(now);
  let months = currentDate ? Math.max(0, (targetDate.getFullYear() - currentDate.getFullYear()) * 12 + targetDate.getMonth() - currentDate.getMonth()) : 0;
  const monthStart = currentDate ? new Date(currentDate) : null;
  if (monthStart) {
    monthStart.setMonth(monthStart.getMonth() + months);
    if (monthStart.getTime() > target) {
      months = Math.max(0, months - 1);
      monthStart.setTime(currentDate!.getTime());
      monthStart.setMonth(monthStart.getMonth() + months);
    }
  }
  const remainder = monthStart ? Math.max(0, target - monthStart.getTime()) : null;
  const values = totalSeconds === null || remainder === null ? null : [months, Math.floor(remainder / 86_400_000), Math.floor((totalSeconds / 3_600) % 24), Math.floor((totalSeconds / 60) % 60), totalSeconds % 60];
  const labels = ['Months', 'Days', 'Hours', 'Mins.', 'Secs.'];
  return <div className="mx-auto w-full max-w-[288px]">
    <p className="text-center text-[10px] font-bold uppercase tracking-[0.12em] text-[#071b41]">Countdown until event starts</p>
    <div className="mt-2 grid grid-cols-5 gap-2" role="timer" aria-label="Time remaining until the event starts">
      {labels.map((unit, index) => <div key={unit} className="min-w-0 text-center">
        <div className="grid h-9 place-items-center rounded-lg bg-[var(--event-accent)] text-base font-extrabold tabular-nums text-[var(--event-accent-foreground)]">{values ? String(values[index]).padStart(2, '0') : '--'}</div>
        <p className="mt-1 text-[9px] font-medium leading-3 text-slate-600">{unit}</p>
      </div>)}
    </div>
  </div>;
}

function splitContent(description: string | null) {
  const source = splitEventDescription(description).description;
  const markers = [
    { key: 'mechanics' as const, pattern: /(?:^|\n)\s*Race Mechanics\s*\n/i },
    { key: 'faqs' as const, pattern: /(?:^|\n)\s*(?:Frequently Asked Questions(?:\s*\(FAQs\))?|FAQs)\s*:?\s*\n/i },
  ].map((marker) => ({ ...marker, match: marker.pattern.exec(source) }))
    .filter((marker): marker is typeof marker & { match: RegExpExecArray } => marker.match !== null)
    .sort((a, b) => a.match.index - b.match.index);
  const sections: Record<'description' | 'mechanics' | 'faqs', string> = { description: '', mechanics: '', faqs: '' };
  if (!markers.length) return { description: source.trim().replace(/^Event Details\s*(?:\r?\n|$)/i, '').trim(), mechanics: '', faqs: '' };
  sections.description = source.slice(0, markers[0].match.index).trim().replace(/^Event Details\s*(?:\r?\n|$)/i, '').trim();
  markers.forEach((marker, index) => {
    const start = marker.match.index + marker.match[0].length;
    const end = markers[index + 1]?.match.index ?? source.length;
    sections[marker.key] = source.slice(start, end).trim();
  });
  return sections;
}

function parseFaqItems(content: string) {
  const items: Array<{ question: string; answer: string }> = [];
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim().replace(/^(?:[-*•]|\d+[.)])\s*/, '');
    if (!line) continue;
    const question = line.match(/^(?:Q:\s*)?(.+\?)$/i);
    if (question) {
      items.push({ question: question[1].trim(), answer: '' });
    } else if (items.length) {
      const answer = line.replace(/^A:\s*/i, '');
      items[items.length - 1].answer += `${items[items.length - 1].answer ? '\n' : ''}${answer}`;
    }
  }
  return items.length ? items : null;
}

function EventLogo({ event }: { event: PublicEventDetails }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const logoUrl = event.logo_url && event.logo_url !== failedUrl ? event.logo_url : null;
  const bannerUrl = event.banner_url && event.banner_url !== failedUrl ? event.banner_url : null;

  if (logoUrl) {
    return <Image
      src={logoUrl}
      alt={`${event.name} logo`}
      fill
      sizes="96px"
      unoptimized
      onError={() => setFailedUrl(logoUrl)}
      className="rounded-full object-cover"
      style={bannerFrameStyle({ x: event.logo_position_x, y: event.logo_position_y, zoom: event.logo_zoom })}
    />;
  }
  if (bannerUrl) {
    return <Image
      src={bannerUrl}
      alt={`${event.name} thumbnail`}
      fill
      sizes="112px"
      unoptimized
      onError={() => setFailedUrl(bannerUrl)}
      className="object-cover"
      style={bannerFrameStyle({ x: event.banner_position_x, y: event.banner_position_y, zoom: event.banner_zoom })}
    />;
  }
  return <div className="grid h-full place-items-center bg-orange-50 text-4xl text-orange-500">Race</div>;
}
function FacebookIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5 fill-current"><path d="M13.4 21v-8h2.7l.4-3h-3.1V8.1c0-.9.3-1.5 1.6-1.5h1.7V3.9c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3V10H7.2v3h2.8v8h3.4Z" /></svg>; }
function InstagramIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5 fill-none stroke-current stroke-2"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r="1" className="fill-current stroke-none" /></svg>; }
function YoutubeIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5 fill-current"><path d="M21.6 7.2a2.8 2.8 0 0 0-2-2C17.8 4.7 12 4.7 12 4.7s-5.8 0-7.6.5a2.8 2.8 0 0 0-2 2A29 29 0 0 0 2 12a29 29 0 0 0 .4 4.8 2.8 2.8 0 0 0 2 2c1.8.5 7.6.5 7.6.5s5.8 0 7.6-.5a2.8 2.8 0 0 0 2-2A29 29 0 0 0 22 12a29 29 0 0 0-.4-4.8ZM10 15.5v-7l6 3.5-6 3.5Z" /></svg>; }
function TikTokIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5 fill-current"><path d="M19.6 7.1a6.1 6.1 0 0 1-3.8-1.3v8.1a5.9 5.9 0 1 1-5.1-5.8v3.2a2.8 2.8 0 1 0 1.9 2.6V2.5h3.2c.2 2 1.5 3.6 3.8 4.1v.5Z" /></svg>; }
function XIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 fill-current"><path d="M18.9 2H22l-6.8 7.8L23.2 22h-6.3L12 14.8 5.7 22H2.5l7.3-8.4L1.8 2h6.5l4.5 6.7L18.9 2Zm-1.1 18h1.7L7.2 3.9H5.4L17.8 20Z" /></svg>; }
function safeSocialUrl(value: string | undefined) { if (!value) return null; try { const url = new URL(value); return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null; } catch { return null; } }
function safePhoneHref(value: string | undefined) { const phone = value?.trim(); return phone && /^\+?[\d\s().-]{7,20}$/.test(phone) ? `tel:${phone.replace(/[^\d+]/g, '')}` : null; }

export function EventDetailsClient({ event, appearanceOverride, previewDevice, showPublicHeader = false, onThemeChange }: { event: PublicEventDetails; appearanceOverride?: unknown; previewDevice?: 'desktop' | 'mobile'; showPublicHeader?: boolean; onThemeChange?: (theme: EventTheme | null) => void }) {
  const [bannerTheme, setBannerTheme] = useState<EventTheme | null>(null);
  const handleBannerThemeChange = useCallback((theme: EventTheme | null) => {
    setBannerTheme(theme);
    onThemeChange?.(theme);
  }, [onThemeChange]);
  const [tab, setTab] = useState<Tab>('details');
  const tabs = useMemo(() => {
    const pages = event.content_pages ?? [];
    const pageById = new Map(pages.map((page) => [page.id, page]));
    const legacySections = splitContent(event.description);
    const system = [
      { id: 'details', name: 'Event Details', pageId: 'event-details', legacyContent: '' },
      { id: 'mechanics', name: 'Race Mechanics', pageId: 'race-mechanics', legacyContent: legacySections.mechanics },
      { id: 'faqs', name: 'FAQs', pageId: 'faqs', legacyContent: legacySections.faqs },
    ].filter((item) => {
      if (item.id === 'details') return pageById.get(item.pageId)?.visible !== false;
      const page = pageById.get(item.pageId);
      return page
        ? page.visible && hasRichContent(page.content)
        : hasRichContent(item.legacyContent ?? '');
    });
    const custom = pages.filter((page) => page.type === 'custom' && page.visible).map((page) => ({ id: page.id, name: page.title }));
    return [...system, ...custom];
  }, [event.content_pages, event.description]);
  useEffect(() => {
    if (!tabs.some((item) => item.id === tab)) setTab(tabs[0]?.id ?? 'details');
  }, [tab, tabs]);
  function handleTabKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>, currentIndex: number) {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabs.length;
    if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = tabs.length - 1;
    if (nextIndex === null || !tabs[nextIndex]) return;
    event.preventDefault();
    const nextTab = tabs[nextIndex];
    setTab(nextTab.id);
    document.getElementById(`event-tab-${nextTab.id}`)?.focus();
  }
  const pageById = new Map((event.content_pages ?? []).map((page) => [page.id, page]));
  const eventIsPast = event.event_period === 'past'; const canRegister = !eventIsPast && !unavailable.has(event.registration_availability); const registerHref = `/events/${encodeURIComponent(event.slug)}/register`; const resultsHref = `/results?event=${encodeURIComponent(event.id)}`;
  // Build the public contact strip from saved, usable values only. Empty or
  // malformed legacy fields stay hidden instead of producing dead icon links.
  const socialLinks = [
    { key: 'facebook', href: safeSocialUrl(event.social_links?.facebook), label: 'Open Facebook page', className: 'bg-[#1877f2]', icon: <FacebookIcon /> },
    { key: 'phone', href: safePhoneHref(event.social_links?.phone), label: 'Call event organizer', className: 'bg-[#0a2957]', icon: <Phone aria-hidden="true" className="h-4 w-4" /> },
    { key: 'website', href: safeSocialUrl(event.social_links?.website), label: 'Visit event website', className: 'bg-orange-600', icon: <Globe aria-hidden="true" className="h-4 w-4" /> },
    { key: 'instagram', href: safeSocialUrl(event.social_links?.instagram), label: 'Open Instagram page', className: 'bg-[#c13584]', icon: <InstagramIcon /> },
    { key: 'tiktok', href: safeSocialUrl(event.social_links?.tiktok), label: 'Open TikTok page', className: 'bg-slate-950', icon: <TikTokIcon /> },
    { key: 'youtube', href: safeSocialUrl(event.social_links?.youtube), label: 'Open YouTube channel', className: 'bg-red-600', icon: <YoutubeIcon /> },
    { key: 'x', href: safeSocialUrl(event.social_links?.x), label: 'Open X profile', className: 'bg-slate-950', icon: <XIcon /> },
  ].filter((item): item is typeof item & { href: string } => Boolean(item.href));
  const activeAppearance = appearanceOverride ?? event.appearance_settings;
  const accent = resolveEventAccent(activeAppearance, bannerTheme);
  const previewColumns = previewDevice === 'mobile' ? 'grid-cols-1' : previewDevice === 'desktop' ? 'grid-cols-[330px_minmax(0,1fr)]' : 'lg:grid-cols-[330px_minmax(0,1fr)]';
  return <main className={`${previewDevice ? 'min-h-full' : 'min-h-screen'} px-0 py-0 transition-colors`} style={{ ...eventAccentCssVariables(accent), background: resolveAppearanceBackground(activeAppearance, bannerTheme), color: resolveAppearanceForeground(activeAppearance, bannerTheme) }}>
    {showPublicHeader && <PublicSiteHeader />}
    <EventBanner variant={previewDevice ? 'contained' : 'full'} bannerUrl={event.banner_url} alt={`${event.name} banner`} fallbackText={event.name} posterFallback={event.poster_fallback} positionX={event.banner_position_x} positionY={event.banner_position_y} zoom={event.banner_zoom} appearanceSettings={activeAppearance} onThemeChange={handleBannerThemeChange} coverOnMobile={!previewDevice} forceCover={previewDevice === 'mobile' || Boolean(event.banner_url)} />
    <div className="mx-auto w-full max-w-screen-xl px-4 py-3 sm:px-6 sm:py-4 lg:px-8"><div className={`grid items-start gap-3 xl:gap-5 ${previewColumns}`}>
    <aside className="contents lg:sticky lg:top-6 lg:block lg:space-y-3"><div className="order-1 overflow-hidden rounded border border-slate-200 bg-white shadow-sm">
      <section className="overflow-hidden bg-white"><div className="relative mx-auto mt-3 h-24 w-24 overflow-hidden rounded-full bg-slate-50"><EventLogo event={event} /></div><div className="space-y-2 p-4"><h1 style={{ color: 'var(--event-accent-text)' }} className="text-xl font-bold leading-tight">{event.name}</h1>{event.tagline && event.tagline !== event.name && <p className="line-clamp-3 text-sm leading-5 italic text-slate-600">{event.tagline}</p>}<p className="flex items-start gap-2 text-[13px] leading-5 text-slate-600"><CalendarDays aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" /><span>{dateFormat(event.event_date)}</span></p><p className="flex items-start gap-2 text-[13px] leading-5 text-slate-600"><MapPin aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" /><span className="line-clamp-2 min-w-0 break-words">{event.venue ?? event.address ?? 'Location to be announced'}</span></p><div className="border-t border-slate-100 pt-3"><p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Race Categories</p><div className="mt-2 flex flex-wrap gap-1.5">{event.categories.map((category) => <span key={category.id} style={{ borderColor: 'var(--event-accent)', backgroundColor: 'var(--event-accent-muted)' }} className="rounded-full border px-2.5 py-1 text-xs font-bold text-[#071b41]">{category.distance_km !== null ? `${category.distance_km}K` : category.name}</span>)}</div></div>{socialLinks.length > 0 && <div className="border-t border-slate-100 pt-3"><p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Contact &amp; Follow</p><div className="mt-2 flex flex-wrap items-center gap-2">{socialLinks.map((item) => <a key={item.key} href={item.href} target={item.key === 'phone' ? undefined : '_blank'} rel={item.key === 'phone' ? undefined : 'noopener noreferrer'} className={`grid h-9 w-9 place-items-center rounded-full text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 ${item.className}`} aria-label={item.label}>{item.icon}</a>)}</div></div>}</div></section>
      <section className="border-t border-slate-100 bg-white p-2">{eventIsPast ? (previewDevice ? <span className="block rounded-lg bg-[var(--event-accent)] px-4 py-2.5 text-center text-sm font-bold text-[var(--event-accent-foreground)]">View Results</span> : <Link href={resultsHref} className="block rounded-lg bg-[var(--event-accent)] px-4 py-2.5 text-center text-sm font-bold text-[var(--event-accent-foreground)] transition hover:bg-[var(--event-accent-hover)]">View Results</Link>) : canRegister ? (previewDevice ? <span className="block rounded-lg bg-[var(--event-accent)] px-4 py-2.5 text-center text-sm font-bold text-[var(--event-accent-foreground)]">Register Now</span> : <Link href={registerHref} prefetch onPointerEnter={() => prefetchPublicRegistrationInfo(event.slug)} onFocus={() => prefetchPublicRegistrationInfo(event.slug)} onTouchStart={() => prefetchPublicRegistrationInfo(event.slug)} className="block rounded-lg bg-[var(--event-accent)] px-4 py-2.5 text-center text-sm font-bold text-[var(--event-accent-foreground)] transition hover:bg-[var(--event-accent-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--event-accent-focus)]">Register Now</Link>) : <><span className="block rounded-lg bg-slate-200 px-4 py-2.5 text-center text-sm font-bold text-slate-500">Registration unavailable</span><p className="mt-2 text-center text-xs leading-5 text-slate-600">{registrationMessage(event)}</p></>}</section>
      </div>
      {event.e_certificates_available && <section className="order-2 rounded-xl border border-orange-100 bg-white p-4 shadow-sm"><h2 className="text-xs font-bold uppercase tracking-wider text-[#071b41]">E-certificates</h2><p className="mt-1 text-xs leading-5 text-slate-600">Eligible participants may receive a digital certificate after the event. Certificates are not guaranteed for every registration.</p></section>}
      <section aria-labelledby="event-partners-title" className="order-4 rounded border border-slate-200 bg-white p-4 shadow-sm sm:p-5 lg:order-none">
        <div className="border-b border-slate-100 pb-3">
          <h2 id="event-partners-title" className="text-xs font-bold uppercase tracking-wider text-[#071b41]">Sponsors &amp; Partners</h2>
          <p className="mt-1 text-xs leading-5 text-slate-500">Supporting this event</p>
        </div>
        {event.partners.length === 0 ? <p role={event.partners_load_error ? 'alert' : undefined} className={`mt-3 rounded-lg px-3 py-4 text-center text-xs ${event.partners_load_error ? 'border border-amber-200 bg-amber-50 text-amber-800' : 'bg-slate-50 text-slate-500'}`}>{event.partners_load_error ? 'Sponsor information is temporarily unavailable. Please refresh the page later.' : 'Sponsor information will be announced soon.'}</p> : <div className="mt-3 space-y-4">
          {(['Presented By', 'Official Partners', 'Supported By'] as const).map((tier) => {
            const partners = event.partners.filter((partner) => partner.partner_type === tier);
            if (!partners.length) return null;
            return <div key={tier}>
              <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">{tier}</h3>
              <ul className="grid grid-cols-1 gap-4">
                {partners.map((partner) => <li key={partner.id} className="flex min-w-0 flex-col items-center justify-center gap-2 text-center">
                  {partner.logo_url && <img src={partner.logo_url} alt={`${partner.name} sponsor logo`} loading="lazy" className="block h-16 w-full max-w-[180px] object-contain sm:h-20 sm:max-w-[220px]" />}
                  <span className="max-w-full break-words text-xs font-semibold leading-5 text-slate-700">{partner.name}</span>
                </li>)}
              </ul>
            </div>;
          })}
          {event.partners.some((partner) => !partner.partner_type || !['Presented By', 'Official Partners', 'Supported By'].includes(partner.partner_type)) && <ul className="grid grid-cols-1 gap-4">
            {event.partners.filter((partner) => !partner.partner_type || !['Presented By', 'Official Partners', 'Supported By'].includes(partner.partner_type)).map((partner) => <li key={partner.id} className="flex min-w-0 flex-col items-center justify-center gap-2 text-center">
              {partner.logo_url && <img src={partner.logo_url} alt={`${partner.name} sponsor logo`} loading="lazy" className="block h-16 w-full max-w-[180px] object-contain sm:h-20 sm:max-w-[220px]" />}
              <span className="max-w-full break-words text-xs font-semibold leading-5 text-slate-700">{partner.name}</span>
            </li>)}
          </ul>}
        </div>}
      </section>
    </aside>
    <section className="order-3 min-w-0 overflow-hidden rounded border border-slate-200 bg-white shadow-sm lg:order-none">
      <div className="flex flex-col border-b border-slate-200 xl:flex-row xl:items-center xl:justify-between">
        {!eventIsPast && <div className={`order-1 border-b border-slate-100 px-3 py-3 ${previewDevice === 'mobile' ? '' : 'xl:order-2 xl:w-[320px] xl:shrink-0 xl:border-b-0 xl:px-4'}`}><Countdown eventDate={event.event_date} startTime={event.start_time} /></div>}
        <nav className={`order-2 flex min-w-0 flex-wrap px-2 sm:px-4 ${previewDevice === 'mobile' ? '' : 'xl:order-1 xl:flex-1'}`} aria-label="Event sections" role="tablist">
          {tabs.map((item, index) => <button key={item.id} id={`event-tab-${item.id}`} type="button" role="tab" aria-selected={tab === item.id} aria-controls="event-panel" tabIndex={tab === item.id ? 0 : -1} onKeyDown={(event) => handleTabKeyDown(event, index)} onClick={() => setTab(item.id)} className={`whitespace-nowrap border-b-2 px-3 py-3 text-sm font-semibold ${tab === item.id ? 'border-[var(--event-accent)] text-[#071b41]' : 'border-transparent text-slate-500 hover:text-[#071b41]'}`}>{item.name}</button>)}
        </nav>
      </div>
      <div id="event-panel" role={tabs.length ? 'tabpanel' : undefined} aria-labelledby={tabs.length ? `event-tab-${tab}` : undefined} tabIndex={tabs.length ? 0 : undefined} className="p-2 sm:p-4">{tab === 'details' && <DetailsTab event={event} pageContent={pageById.get('event-details')?.content} />}{tab === 'mechanics' && <MechanicsTab event={event} pageContent={pageById.get('race-mechanics')?.content} />}{tab === 'faqs' && <FaqsTab event={event} pageContent={pageById.get('faqs')?.content} />}{pageById.get(tab)?.type === 'custom' && <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-7"><ContentEditor value={pageById.get(tab)?.content ?? ''} onChange={() => undefined} editorLabel={`${pageById.get(tab)?.title ?? 'Event section'}`} editable={false} /></section>}</div>
    </section>
  </div></div></main>;
}

function DetailsTab({ event, pageContent }: { event: PublicEventDetails; pageContent?: string }) { const content = splitContent(event.description); const description = content.description || (pageContent && hasRichContent(pageContent) ? pageContent : ''); return <section><div className="bg-white p-5 sm:p-7"><div className="max-w-4xl">{description ? <ContentEditor value={description} onChange={() => undefined} editorLabel="Event description" editable={false} /> : <p className="text-lg leading-8 text-slate-600">Event details will be announced soon.</p>}</div>{event.content_images.length > 0 ? <div className="mt-6 grid grid-cols-1 gap-4">{event.content_images.map((image) => <img key={image.id} src={image.image_url} alt={`${event.name} poster`} className="block w-full rounded-none object-contain" />)}</div> : <p className="mt-6 rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">No event posters available yet.</p>}</div></section>; }

function MechanicsTab({ event, pageContent }: { event: PublicEventDetails; pageContent?: string }) { const legacy = splitContent(event.description).mechanics; const mechanics = pageContent && hasRichContent(pageContent) ? pageContent : legacy; return <section className="space-y-7">{mechanics && <section><h2 className="text-2xl font-bold text-[#071b41]">Race Mechanics</h2><div className="mt-3 text-sm leading-6 text-slate-600"><ContentEditor value={mechanics} onChange={() => undefined} editorLabel="Race mechanics" editable={false} /></div></section>}<div><h2 className="text-2xl font-bold text-[#071b41]">Race Categories &amp; Registration</h2><div className="mt-4 overflow-x-auto rounded-xl border border-slate-200"><table className="min-w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3">Category</th><th className="px-4 py-3">Fee</th><th className="px-4 py-3">Availability</th><th className="px-4 py-3">Start / Cut-off</th></tr></thead><tbody>{event.categories.map((category) => <tr key={category.id} className="border-t border-slate-100"><td className="px-4 py-4 font-semibold text-[#071b41]">{category.name}<span className="mt-1 block text-xs font-normal text-slate-500">{category.distance_km !== null ? `${category.distance_km} km` : category.name.toLowerCase() === 'general registration' ? 'No distance required' : 'Distance TBA'}</span></td><td className="px-4 py-4 font-semibold">{peso(category.registration_fee)}{category.registration_fee > 0 && <span className="mt-1 block text-xs font-medium text-slate-600">(+ Php {Math.round(event.admin_fee_per_registration_cents / 100)})</span>}</td><td className="px-4 py-4 text-xs text-slate-600">{label(category.registration_availability)}</td><td className="px-4 py-4 text-xs text-slate-600">{category.gun_start_time ?? event.gun_start_time ?? 'TBA'} / {category.cutoff_time ?? event.cutoff_time ?? 'TBA'}</td></tr>)}</tbody></table></div></div>{event.routes.length > 0 && <div><h3 className="text-xl font-bold text-[#071b41]">Route Information</h3><div className="mt-4 grid gap-4 md:grid-cols-2">{event.routes.map((route) => <article key={route.id} className="rounded-xl border border-slate-200 p-4"><p className="font-semibold">{route.category_label ?? 'Event route'}</p>{route.description && <p className="mt-2 text-sm text-slate-600">{route.description}</p>}{route.route_map_url && <a href={route.route_map_url} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm font-semibold text-orange-600">View route map</a>}</article>)}</div></div>}</section>; }

function FaqsTab({ event, pageContent }: { event: PublicEventDetails; pageContent?: string }) {
  const legacy = splitContent(event.description).faqs;
  const content = pageContent && hasRichContent(pageContent) ? pageContent : legacy;
  const items = content ? parseFaqItems(content) : null;
  const hasRichMarkup = Boolean(content && /<[a-z][^>]*>/i.test(content));
  return <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
    <h2 className="text-xl font-bold text-[#071b41]">Frequently Asked Questions</h2>
    {hasRichMarkup ? <div className="mt-4 text-sm leading-6 text-slate-600"><ContentEditor value={content ?? ''} onChange={() => undefined} editorLabel="Frequently asked questions" editable={false} /></div> : items ? <div className="mt-4 divide-y divide-slate-200">
      {items.map((item, index) => <details key={`${item.question}-${index}`} className="group py-3" open={index === 0}>
        <summary className="cursor-pointer list-none pr-8 font-semibold text-[#071b41] marker:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 [&::-webkit-details-marker]:hidden">{item.question}<span aria-hidden="true" className="float-right text-orange-600 transition-transform group-open:rotate-45">+</span></summary>
        {item.answer && <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">{item.answer}</p>}
      </details>)}
    </div> : content ? <div className="mt-4 space-y-3 text-sm leading-6 text-slate-600">{content.split(/\n\s*\n/).map((paragraph, index) => <p key={index} className="whitespace-pre-wrap">{paragraph.trim()}</p>)}</div> : <p className="mt-2 text-sm leading-6 text-slate-600">Frequently asked questions will appear here when the organizer adds them to the event description under a &quot;FAQs&quot; heading.</p>}
  </section>;
}
