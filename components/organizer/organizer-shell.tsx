'use client';

import Link from 'next/link';
import Image from 'next/image';
import { ProfileAvatar } from '@/components/profile-avatar';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Building2,
  CalendarDays,
  CheckCircle2,
  ArrowUpRight,
  ChevronRight,
  CreditCard,
  Download,
  LayoutDashboard,
  Menu,
  RefreshCw,
  Settings,
  UsersRound,
  LifeBuoy,
  UserRound,
  X,
  type LucideIcon,
} from 'lucide-react';
import { RegistrationsHeaderContext, type RegistrationHeaderActions, useRegistrationsHeader } from './registrations-header-context';
import type { OrganizerOnboardingStatus } from '@/lib/auth/organizer-onboarding';

const navigationGroups: { label?: string; items: { label: string; href: string; icon: LucideIcon }[] }[] = [
  { items: [{ label: 'Dashboard', href: '/organizer/dashboard', icon: LayoutDashboard }] },
  { items: [{ label: 'Events', href: '/organizer/events', icon: CalendarDays }, { label: 'Registrations', href: '/organizer/registrations', icon: UsersRound }] },
  { label: 'Finance', items: [{ label: 'Payments', href: '/organizer/payments', icon: CreditCard }] },
  { label: 'Analytics', items: [{ label: 'Reports', href: '/organizer/reports', icon: BarChart3 }] },
  { label: 'Help', items: [{ label: 'Report an issue', href: '/organizer/report-issue', icon: LifeBuoy }] },
];

const settingsItems: { label: string; href: string; icon: LucideIcon }[] = [
  { label: 'Organization details', href: '/organizer/organization', icon: Building2 },
  { label: 'Payment profiles', href: '/organizer/payments/profile', icon: CreditCard },
  { label: 'Team Management', href: '/organizer/team-members', icon: UsersRound },
];

const routeLabels: Record<string, string> = {
  dashboard: 'Dashboard', events: 'Events', registrations: 'Registrations', payments: 'Payments',
  reports: 'Reports', 'team-members': 'Team Management', organization: 'Organization details', profile: 'Payment profiles',
  settings: 'Settings', create: 'Create Event', preview: 'Preview', results: 'Results',
  account: 'My Account',
  'promo-codes': 'Promo Codes', 'race-kit-claiming': 'Race Kit Claiming', 'bib-management': 'Bib Management',
  'registration-form': 'Registration Form', waiver: 'Waiver', 'categories-pricing': 'Categories & Pricing',
  'race-kit-config': 'Race Kit Configuration', details: 'Event Details', 'email-reminders': 'Email & Reminders',
  'certificate-settings': 'Certificate Settings', 'support': 'Report an issue',
};

function pageTitle(pathname: string) {
  const segments = pathname.split('/').filter(Boolean);
  const organizerIndex = segments.indexOf('organizer');
  const routeSegments = organizerIndex >= 0 ? segments.slice(organizerIndex + 1) : segments;
  if (routeSegments[0] === 'report-issue') return 'Report an issue';
  if (routeSegments[0] === 'events' && routeSegments[1] && routeSegments[1] !== 'create') {
    if (routeSegments[2] === 'preview') return 'Preview';
    if (routeSegments[2] === 'registrations') return 'Registrations';
    return 'Event Workspace';
  }
  const segment = routeSegments.at(-1) ?? 'dashboard';
  return routeLabels[segment] ?? segment.replaceAll('-', ' ');
}

function OrganizerShellContent({ children, email, organizationId, displayName, organizationRole, avatarUrl, onboardingStatus }: { children: React.ReactNode; email?: string; organizationId: string; displayName: string; organizationRole: string; avatarUrl?: string | null; onboardingStatus?: OrganizerOnboardingStatus | null }) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { fromDate, toDate, setFromDate, setToDate, actions, dashboardControls, reportsControls, headerAction } = useRegistrationsHeader();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [drawerDisplayName, setDrawerDisplayName] = useState(displayName);
  const [drawerAvatarUrl, setDrawerAvatarUrl] = useState(avatarUrl ?? null);
  const [unreadIssueCount, setUnreadIssueCount] = useState(0);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const eventList = pathname === '/organizer/events';
  const eventIdForPreview = pathname.match(/^\/organizer\/events\/([^/]+)/)?.[1];
  const previewHref = eventIdForPreview && eventIdForPreview !== 'create' && !pathname.endsWith('/preview')
    ? `/organizer/events/${eventIdForPreview}/preview`
    : null;
  const settingsActive = settingsItems.some(({ href }) => pathname === href || pathname.startsWith(`${href}/`));
  const setupIncomplete = Boolean(onboardingStatus && !onboardingStatus.complete);
  const visibleNavigationGroups = setupIncomplete
    ? [
        { label: 'First-time setup', items: [
          { label: 'My Account', href: '/organizer/account', icon: UserRound },
          { label: 'Organization details', href: '/organizer/organization', icon: Building2 },
        ] },
        { label: 'Help', items: [{ label: 'Report an issue', href: '/organizer/report-issue', icon: LifeBuoy }] },
      ]
    : navigationGroups;
  const visibleSettingsItems = settingsItems;
  const setupStepLabel = onboardingStatus && !onboardingStatus.accountComplete
    ? 'Step 1 of 2 · Complete your account'
    : 'Step 2 of 2 · Complete your organization';

  const closeMobileNav = useCallback(() => setMobileNavOpen(false), []);
  const updateEventFilters = useCallback((key: string, value: string) => {
    const next = new URLSearchParams(searchParams.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    router.replace(`/organizer/events${next.toString() ? `?${next.toString()}` : ''}`);
  }, [router, searchParams]);

  useEffect(() => { closeMobileNav(); }, [pathname, closeMobileNav]);
  useEffect(() => { setDrawerDisplayName(displayName); }, [displayName]);
  useEffect(() => { setDrawerAvatarUrl(avatarUrl ?? null); }, [avatarUrl]);
  useEffect(() => {
    const onAccountProfileUpdated = (event: Event) => {
      const detail = (event as CustomEvent<{ displayName?: string; avatarUrl?: string | null }>).detail;
      if (typeof detail?.displayName === 'string') setDrawerDisplayName(detail.displayName);
      if (detail && Object.prototype.hasOwnProperty.call(detail, 'avatarUrl')) setDrawerAvatarUrl(detail.avatarUrl ?? null);
    };
    window.addEventListener('racedeck:account-profile-updated', onAccountProfileUpdated);
    return () => window.removeEventListener('racedeck:account-profile-updated', onAccountProfileUpdated);
  }, []);
  useEffect(() => { if (settingsActive) setSettingsOpen(true); }, [settingsActive]);
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => { if (!accountMenuRef.current?.contains(event.target as Node)) setAccountMenuOpen(false); };
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') setAccountMenuOpen(false); };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => { document.removeEventListener('pointerdown', onPointerDown); document.removeEventListener('keydown', onKeyDown); };
  }, []);
  useEffect(() => {
    let active = true;
    const refreshUnreadCount = async () => {
      try {
        const response = await fetch('/api/organizer/issues', { cache: 'no-store' });
        const result = await response.json().catch(() => ({})) as { unreadCount?: number };
        if (active && response.ok) setUnreadIssueCount(Math.max(0, Number(result.unreadCount) || 0));
      } catch { /* The sidebar badge is best-effort while offline. */ }
    };
    void refreshUnreadCount();
    const timer = window.setInterval(() => void refreshUnreadCount(), 60000);
    window.addEventListener('racedeck:issue-read', refreshUnreadCount);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('racedeck:issue-read', refreshUnreadCount); };
  }, [organizationId]);
  useEffect(() => {
    let active = true;
    let inFlight = false;
    let consecutiveFailures = 0;
    let timer: number | undefined;
    const schedule = (delay: number) => {
      if (!active) return;
      timer = window.setTimeout(() => void heartbeat(), delay);
    };
    const heartbeat = async () => {
      if (!active || inFlight) return;
      if (timer !== undefined) window.clearTimeout(timer);
      if (document.visibilityState !== 'visible') {
        schedule(45_000);
        return;
      }
      inFlight = true;
      try {
        const response = await fetch(`/api/organizer/team-presence?organization_id=${encodeURIComponent(organizationId)}`, { method: 'POST', cache: 'no-store', keepalive: true });
        consecutiveFailures = response.ok ? 0 : consecutiveFailures + 1;
      } catch { consecutiveFailures += 1; /* Presence is best-effort while offline. */ }
      finally {
        inFlight = false;
        const delay = consecutiveFailures === 0 ? 45_000 : Math.min(45_000 * 2 ** Math.min(consecutiveFailures, 3), 300_000);
        schedule(delay);
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        if (timer !== undefined) window.clearTimeout(timer);
        void heartbeat();
      }
    };
    void heartbeat();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => { active = false; if (timer !== undefined) window.clearTimeout(timer); document.removeEventListener('visibilitychange', onVisibilityChange); };
  }, [organizationId]);
  useEffect(() => {
    const desktopLayout = window.matchMedia('(min-width: 1024px)');
    const closeDrawerOnDesktop = () => { if (desktopLayout.matches) closeMobileNav(); };
    desktopLayout.addEventListener('change', closeDrawerOnDesktop);
    return () => desktopLayout.removeEventListener('change', closeDrawerOnDesktop);
  }, [closeMobileNav]);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const menuButton = menuButtonRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeMobileNav();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = sidebarRef.current?.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable?.length) {
        event.preventDefault();
        closeButtonRef.current?.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
      if (!window.matchMedia('(min-width: 1024px)').matches) menuButton?.focus();
    };
  }, [closeMobileNav, mobileNavOpen]);

  return (
    <div className="min-h-screen bg-[#f5f7fa] lg:flex">
      <button
        type="button"
        tabIndex={mobileNavOpen ? 0 : -1}
        aria-label="Close organizer navigation"
        onClick={closeMobileNav}
        className={`fixed inset-0 z-40 bg-slate-950/55 transition-opacity duration-200 lg:hidden ${mobileNavOpen ? 'visible opacity-100' : 'invisible opacity-0'}`}
      />

      <aside
        id="organizer-sidebar"
        ref={sidebarRef}
        role={mobileNavOpen ? 'dialog' : undefined}
        aria-modal={mobileNavOpen ? true : undefined}
        aria-label="Organizer navigation"
        className={`fixed inset-y-0 left-0 z-50 flex h-dvh w-64 shrink-0 flex-col bg-[#101827] text-white shadow-xl transition-transform duration-200 ease-out lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 lg:shadow-none ${mobileNavOpen ? 'visible translate-x-0' : 'invisible -translate-x-full lg:visible'}`}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-6 py-5">
          <Link href="/organizer/dashboard" onClick={closeMobileNav} className="flex items-center gap-3 rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-orange-400">
            <span className="relative block h-9 w-40 shrink-0">
              <Image src="/racedecklogo.png" alt="RaceDeck PH" fill priority sizes="160px" className="object-contain object-center brightness-0 invert" />
            </span>
          </Link>
          <button ref={closeButtonRef} type="button" onClick={closeMobileNav} className="rounded-lg p-2 text-white/70 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-400 lg:hidden" aria-label="Close menu">
            <X aria-hidden="true" size={20} />
          </button>
        </div>

        <nav className="scrollbar-hidden min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 pb-5 pt-4" aria-label="Main menu">
          {visibleNavigationGroups.map((group, index) => (
            <div key={`${group.label ?? 'main'}-${index}`}>
              {group.label && <>
                <p className="px-3 pb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-white/45">{group.label}</p>
                {setupIncomplete && group.label === 'First-time setup' && <p className="mb-2 px-3 text-[11px] leading-4 text-white/55">{setupStepLabel}<br />Finish both steps to create your first event.</p>}
              </>}
              <div className="space-y-1">
                {group.items.map(({ label, href, icon: Icon }) => {
                  const active = pathname === href || (href !== '/organizer/payments' && pathname.startsWith(`${href}/`));
                  return (
                    <Link
                      key={href}
                      href={href}
                      onClick={closeMobileNav}
                      aria-current={active ? 'page' : undefined}
                      className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-400 ${active ? 'bg-white/12 text-white' : 'text-white/70 hover:bg-white/10 hover:text-white'}`}
                    >
                      <Icon aria-hidden="true" size={18} className={active ? 'text-orange-300' : 'text-white/60'} />
                      <span className="min-w-0 flex-1">{label}</span>
                      {setupIncomplete && onboardingStatus && (href === '/organizer/account' || href === '/organizer/organization') && (() => {
                        const complete = href === '/organizer/account' ? onboardingStatus.accountComplete : onboardingStatus.organizationComplete;
                        const current = href === (onboardingStatus.accountComplete ? '/organizer/organization' : '/organizer/account');
                        return complete
                          ? <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300"><CheckCircle2 aria-hidden="true" size={13} />Done</span>
                          : current ? <span className="text-[10px] font-semibold text-orange-200">Next</span> : null;
                      })()}
                      {href === '/organizer/report-issue' && unreadIssueCount > 0 && <span aria-label={`${unreadIssueCount} unread support replies`} className="rounded-full bg-orange-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">{unreadIssueCount > 9 ? '9+' : unreadIssueCount}</span>}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}

          {!setupIncomplete && <div>
            <button
              type="button"
              aria-expanded={settingsOpen}
              aria-controls="organizer-settings-links"
              onClick={() => setSettingsOpen((value) => !value)}
              className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-400 ${settingsActive ? 'bg-white/12 text-white' : 'text-white/70 hover:bg-white/10 hover:text-white'}`}
            >
              <Settings aria-hidden="true" size={18} className="text-white/60" />
              <span className="flex-1">Settings</span>
              <ChevronRight aria-hidden="true" size={16} className={`transition-transform ${settingsOpen ? 'rotate-90' : ''}`} />
            </button>
            {settingsOpen && (
              <div id="organizer-settings-links" className="ml-4 mt-1 space-y-1 border-l border-white/15 pl-3">
                {visibleSettingsItems.map(({ label, href, icon: Icon }) => {
                  const active = pathname === href || pathname.startsWith(`${href}/`);
                  return (
                    <Link key={href} href={href} onClick={closeMobileNav} aria-current={active ? 'page' : undefined} className={`flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-400 ${active ? 'bg-orange-500/15 font-semibold text-orange-200' : 'text-white/65 hover:bg-white/10 hover:text-white'}`}>
                      <Icon aria-hidden="true" size={16} className="shrink-0" />{label}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>}
        </nav>

        <div ref={accountMenuRef} className="relative shrink-0 border-t border-white/10 p-4 sm:p-5">
          {accountMenuOpen && <div id="organizer-account-menu" role="menu" className="absolute inset-x-4 bottom-[calc(100%-0.25rem)] z-20 overflow-hidden rounded-xl border border-white/10 bg-[#192537] p-1.5 shadow-xl">
            {!setupIncomplete && <Link role="menuitem" href="/organizer/account" onClick={() => { setAccountMenuOpen(false); closeMobileNav(); }} className="flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-white/85 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-400"><UserRound aria-hidden="true" size={16} />My Account</Link>}
            <form action="/auth/logout" method="post">
              <button role="menuitem" type="submit" onClick={closeMobileNav} className="flex min-h-10 w-full items-center rounded-lg px-3 text-left text-sm font-semibold text-white/65 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-400">Sign out</button>
            </form>
          </div>}
          <button type="button" aria-expanded={accountMenuOpen} aria-haspopup="menu" aria-controls="organizer-account-menu" onClick={() => setAccountMenuOpen((value) => !value)} className="flex w-full min-w-0 items-center gap-3 rounded-lg text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-400">
            <ProfileAvatar src={drawerAvatarUrl} name={drawerDisplayName} alt="Account profile" size={36} className="h-9 w-9 shrink-0 rounded-full border border-white/20 bg-white p-1 object-contain" fallbackClassName="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-orange-100 text-xs font-black text-orange-700" />
            <span className="min-w-0 flex-1"><span className="block truncate text-xs font-bold text-white">{drawerDisplayName || email || 'Organizer'}</span><span className="block truncate text-[11px] capitalize text-white/50">{organizationRole.replaceAll('_', ' ')}</span></span>
            <ChevronRight aria-hidden="true" size={15} className={`shrink-0 text-white/50 transition-transform ${accountMenuOpen ? '-rotate-90' : 'rotate-90'}`} />
          </button>
        </div>
      </aside>

      <div className="min-h-screen min-w-0 flex-1">
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/90">
          <div className="flex min-h-16 flex-wrap items-center gap-3 px-4 py-2 sm:px-6">
            <button
              ref={menuButtonRef}
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open organizer navigation"
              aria-controls="organizer-sidebar"
              aria-expanded={mobileNavOpen}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 lg:hidden"
            >
              <Menu aria-hidden="true" size={19} />
            </button>
            {pathname !== '/organizer/organization' && <h1 className="shrink-0 text-lg font-bold capitalize text-slate-800">{pageTitle(pathname)}</h1>}

            {previewHref && <Link href={previewHref} className="ml-auto inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:border-slate-400 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500">Preview <ArrowUpRight aria-hidden="true" size={15} /></Link>}

            {pathname === '/organizer/dashboard' && dashboardControls}
            {pathname === '/organizer/reports' && <div className="ml-auto flex min-w-0 max-w-full flex-wrap items-center justify-end gap-2" aria-label="Reports toolbar">
              {reportsControls}
              <button type="button" onClick={() => actions?.onExport()} disabled={!actions || actions.exportDisabled} className="inline-flex min-h-10 max-w-full shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#0b2b5b] px-3.5 py-2 text-sm font-bold text-white hover:bg-[#123b78] disabled:cursor-not-allowed disabled:opacity-50"><Download aria-hidden="true" size={16} />Export CSV</button>
            </div>}
            {headerAction && <div className={`${pathname === '/organizer/organization' ? 'mr-auto min-w-0 flex-1' : 'ml-auto'} flex items-center`}>{headerAction}</div>}

            {eventList && <>
              <input defaultValue={searchParams.get('search') ?? ''} onChange={(event) => updateEventFilters('search', event.target.value)} placeholder="Search event name..." aria-label="Search event name" className="ml-auto min-w-40 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100 md:max-w-md" />
              <select value={searchParams.get('lifecycle_status') ?? ''} onChange={(event) => updateEventFilters('lifecycle_status', event.target.value)} aria-label="Lifecycle status" className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100">
                <option value="">All lifecycle statuses</option><option value="draft">Draft</option><option value="published">Published</option><option value="ongoing">Ongoing</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option>
              </select>
              <Link href="/organizer/events/create" className="rounded-lg bg-orange-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-orange-700">+ Create event</Link>
            </>}

            {pathname === '/organizer/registrations' && <div className="ml-auto flex w-full flex-wrap items-center justify-end gap-2 xl:w-auto">
              <fieldset className="flex min-h-10 flex-wrap items-center gap-2 rounded-lg border border-slate-300 bg-white px-2.5"><legend className="sr-only">Registered date range</legend><span className="whitespace-nowrap text-xs font-semibold text-slate-600">Registered</span><CalendarDays aria-hidden="true" size={15} className="text-slate-500" /><label className="sr-only" htmlFor="registration-date-from">From date</label><input id="registration-date-from" aria-label="Registered from" type="date" value={fromDate} max={toDate || undefined} onChange={(event) => setFromDate(event.target.value)} className="w-[132px] bg-transparent text-sm font-medium text-slate-800 outline-none" /><span aria-hidden="true" className="text-slate-400">–</span><label className="sr-only" htmlFor="registration-date-to">To date</label><input id="registration-date-to" aria-label="Registered to" type="date" value={toDate} min={fromDate || undefined} onChange={(event) => setToDate(event.target.value)} className="w-[132px] bg-transparent text-sm font-medium text-slate-800 outline-none" /></fieldset>
              <button type="button" onClick={() => actions?.onExport()} disabled={!actions || actions.exportDisabled} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[#0b2b5b] px-3.5 text-sm font-bold text-white hover:bg-[#123b78] disabled:cursor-not-allowed disabled:opacity-50"><Download aria-hidden="true" size={16} />{actions?.exporting ? 'Exporting…' : 'Export CSV'}</button>
            </div>}

            {pathname === '/organizer/payments' && <div className="ml-auto flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto">
              <button type="button" onClick={() => actions?.onExport()} disabled={!actions || actions.exportDisabled} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[#0b2b5b] px-3.5 text-sm font-bold text-white hover:bg-[#123b78] disabled:cursor-not-allowed disabled:opacity-50"><Download aria-hidden="true" size={16} />Export CSV</button>
              <button type="button" onClick={() => actions ? actions.onRefresh() : router.refresh()} disabled={actions?.refreshing ?? false} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"><RefreshCw aria-hidden="true" size={15} className={actions?.refreshing ? 'animate-spin' : ''} />{actions?.refreshing ? 'Refreshing…' : 'Refresh'}</button>
            </div>}

          </div>
        </header>
        <div id="organizer-main-content" className="min-w-0">
          {setupIncomplete && onboardingStatus && <section aria-labelledby="organizer-setup-title" className="mx-4 mt-4 rounded-xl border border-orange-200 bg-orange-50 p-4 text-sm text-orange-950 sm:mx-6 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 id="organizer-setup-title" className="font-bold">Complete your organizer setup</h2>
                <p className="mt-1 text-orange-900">Finish your account and organization details before you manage events or payments.</p>
                {!onboardingStatus.accountComplete && <p className="mt-2 text-xs text-orange-950"><span className="font-semibold">Account needs:</span> {onboardingStatus.accountMissingFields.join(', ')}.</p>}
                {!onboardingStatus.organizationComplete && <p className="mt-1 text-xs text-orange-950"><span className="font-semibold">Organization needs:</span> {onboardingStatus.organizationMissingFields.join(', ')}.</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                {!onboardingStatus.accountComplete && <Link href="/organizer/account?setup=required" className="inline-flex min-h-9 items-center rounded-lg bg-orange-600 px-3 text-sm font-bold text-white hover:bg-orange-700">Complete account</Link>}
                {!onboardingStatus.organizationComplete && <Link href="/organizer/organization?setup=required" className="inline-flex min-h-9 items-center rounded-lg border border-orange-300 bg-white px-3 text-sm font-bold text-orange-800 hover:bg-orange-100">Complete organization</Link>}
              </div>
            </div>
          </section>}
          {children}
        </div>
      </div>
    </div>
  );
}

export default function OrganizerShell({ children, email, organizationId, displayName, organizationRole, avatarUrl, onboardingStatus }: { children: React.ReactNode; email?: string; organizationId: string; displayName: string; organizationRole: string; avatarUrl?: string | null; onboardingStatus?: OrganizerOnboardingStatus | null }) {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [actions, setActions] = useState<RegistrationHeaderActions | null>(null);
  const [dashboardControls, setDashboardControls] = useState<React.ReactNode | null>(null);
  const [reportsControls, setReportsControls] = useState<React.ReactNode | null>(null);
  const [headerAction, setHeaderAction] = useState<React.ReactNode | null>(null);
  return (
    <RegistrationsHeaderContext.Provider value={{ fromDate, toDate, setFromDate, setToDate, actions, setActions, dashboardControls, setDashboardControls, reportsControls, setReportsControls, headerAction, setHeaderAction }}>
        <OrganizerShellContent email={email} organizationId={organizationId} displayName={displayName} organizationRole={organizationRole} avatarUrl={avatarUrl} onboardingStatus={onboardingStatus}>{children}</OrganizerShellContent>
    </RegistrationsHeaderContext.Provider>
  );
}
