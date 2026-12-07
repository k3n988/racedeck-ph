'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { rememberOrganizerPath } from '@/lib/issues/issue-page-context';

export function PreviousRouteTracker() {
  const pathname = usePathname();

  useEffect(() => {
    try { rememberOrganizerPath(sessionStorage, pathname, window.location.origin); } catch { /* Accessing sessionStorage itself can throw. */ }
  }, [pathname]);

  return null;
}
