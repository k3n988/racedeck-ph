'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { analyzeEventBanner, type EventTheme, eventAccentCssVariables, resolveEventAccent } from '@/lib/public/event-theme';

export function useEventAccentStyle(bannerUrl: string | null, appearanceSettings?: unknown, enabled = true) {
  const [theme, setTheme] = useState<EventTheme | null>(null);
  useEffect(() => {
    setTheme(null);
    if (!enabled || !bannerUrl) {
      return;
    }
    let active = true;
    void analyzeEventBanner(bannerUrl).then((result) => {
      if (active) setTheme(result);
    });
    return () => { active = false; };
  }, [bannerUrl, enabled]);
  return eventAccentCssVariables(resolveEventAccent(appearanceSettings, theme)) as CSSProperties;
}

/** Event-scoped homepage action. Automatic accent analysis stays client-side so
 * the public event list can remain server rendered without changing its data flow. */
export function EventAccentAction({
  href,
  label,
  eventName,
  bannerUrl,
  appearanceSettings,
  useRaceDeckOrange = false,
}: {
  href: string;
  label: string;
  eventName: string;
  bannerUrl: string | null;
  appearanceSettings?: unknown;
  useRaceDeckOrange?: boolean;
}) {
  const style = useEventAccentStyle(bannerUrl, appearanceSettings, !useRaceDeckOrange);
  return (
    <Link
      href={href}
      aria-label={`${label} for ${eventName}`}
      style={useRaceDeckOrange ? undefined : style}
      className={`inline-flex min-h-10 w-fit items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${useRaceDeckOrange ? 'bg-orange-600 text-white hover:bg-orange-700 focus-visible:ring-orange-500 active:bg-orange-800' : 'bg-[var(--event-accent)] text-[var(--event-accent-foreground)] hover:bg-[var(--event-accent-hover)] focus-visible:ring-[var(--event-accent-focus)] active:bg-[var(--event-accent-active)]'}`}
    >
      {label} <ArrowRight aria-hidden="true" className="h-4 w-4" />
    </Link>
  );
}
