'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getUnsavedNavigationTarget } from '@/lib/navigation/unsaved-changes';

type GuardOptions = {
  isDirty: boolean;
  isSaving: boolean;
  saveChanges: () => Promise<boolean>;
  discardChanges: () => void;
  hideStayAction?: boolean;
};

type NavigationContinuation = {
  continue: () => void;
};

type GuardHistoryState = Record<string, unknown> & { __raceDeckUnsavedGuard?: string };
type HistorySentinel = { href: string; token: string; active: boolean };

const GUARD_HISTORY_KEY = '__raceDeckUnsavedGuard';

function stateWithGuard(state: unknown, token: string): GuardHistoryState {
  const current = state && typeof state === 'object' ? state as Record<string, unknown> : {};
  return { ...current, [GUARD_HISTORY_KEY]: token };
}

function hasGuardToken(state: unknown, token: string) {
  return Boolean(state && typeof state === 'object' && (state as GuardHistoryState)[GUARD_HISTORY_KEY] === token);
}

export function useUnsavedChangesGuard({ isDirty, isSaving, saveChanges, discardChanges, hideStayAction = false }: GuardOptions) {
  const router = useRouter();
  const [continuation, setContinuation] = useState<NavigationContinuation | null>(null);
  const continuationRef = useRef<NavigationContinuation | null>(null);
  continuationRef.current = continuation;
  const sentinelRef = useRef<HistorySentinel | null>(null);
  const releasingSentinelRef = useRef(false);
  const afterSentinelReleaseRef = useRef<(() => void) | null>(null);
  const latest = useRef({ isDirty, isSaving, saveChanges, discardChanges });
  latest.current = { isDirty, isSaving, saveChanges, discardChanges };

  const updateContinuation = useCallback((next: NavigationContinuation | null) => {
    continuationRef.current = next;
    setContinuation(next);
  }, []);

  const armHistorySentinel = useCallback(() => {
    if (typeof window === 'undefined') return;
    const existing = sentinelRef.current;
    if (existing?.active && hasGuardToken(window.history.state, existing.token)) return;

    const token = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const href = window.location.href;
    window.history.pushState(stateWithGuard(window.history.state, token), '', href);
    sentinelRef.current = { href, token, active: true };
  }, []);

  const releaseHistorySentinel = useCallback((action?: () => void) => {
    if (releasingSentinelRef.current) {
      if (action) afterSentinelReleaseRef.current = action;
      return;
    }

    const sentinel = sentinelRef.current;
    if (!sentinel?.active) {
      action?.();
      return;
    }

    sentinel.active = false;
    releasingSentinelRef.current = true;
    afterSentinelReleaseRef.current = action ?? null;
    window.history.back();
  }, []);

  // Add a same-URL history entry before the user can press Back. When Back
  // consumes it, the URL remains on this page and Next can safely restore the
  // same route while the confirmation dialog is shown.
  useLayoutEffect(() => {
    if (isDirty) {
      armHistorySentinel();
    } else if (sentinelRef.current?.active) {
      releaseHistorySentinel();
    }
  }, [armHistorySentinel, isDirty, releaseHistorySentinel]);

  useEffect(() => {
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!latest.current.isDirty) return;
      event.preventDefault();
      event.returnValue = '';
    };

    const interceptLinks = (event: MouseEvent) => {
      if (event.defaultPrevented) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const link = target.closest<HTMLAnchorElement>('a[href]');
      if (!link) return;
      const destination = getUnsavedNavigationTarget(window.location.href, link.href, {
        ...latest.current,
        button: event.button,
        metaKey: event.metaKey,
        ctrlKey: event.ctrlKey,
        shiftKey: event.shiftKey,
        altKey: event.altKey,
        target: link.target,
        download: link.hasAttribute('download'),
      });
      if (!destination) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      updateContinuation({ continue: () => router.push(destination) });
    };

    const interceptHistoryNavigation = (event: PopStateEvent) => {
      if (releasingSentinelRef.current) {
        releasingSentinelRef.current = false;
        sentinelRef.current = null;
        const action = afterSentinelReleaseRef.current;
        afterSentinelReleaseRef.current = null;
        if (action) window.setTimeout(action, 0);
        return;
      }

      if (!latest.current.isDirty) return;
      const sentinel = sentinelRef.current;
      if (sentinel?.active) {
        if (hasGuardToken(event.state, sentinel.token)) return;
        if (window.location.href === sentinel.href) {
          // Back consumed our duplicate same-route entry. Keep Next's own
          // popstate restore, but hold the user on this route until a choice.
          sentinel.active = false;
          if (!continuationRef.current) {
            updateContinuation({ continue: () => window.history.back() });
          }
          // Keep a protected same-route entry in front of the prior page for
          // every Back press while the confirmation is open.
          armHistorySentinel();
          return;
        }
      }

    };

    window.addEventListener('beforeunload', warnBeforeUnload);
    document.addEventListener('click', interceptLinks, true);
    window.addEventListener('popstate', interceptHistoryNavigation);
    return () => {
      window.removeEventListener('beforeunload', warnBeforeUnload);
      document.removeEventListener('click', interceptLinks, true);
      window.removeEventListener('popstate', interceptHistoryNavigation);
    };
  }, [armHistorySentinel, router, updateContinuation]);

  const stay = useCallback(() => {
    updateContinuation(null);
    if (latest.current.isDirty) armHistorySentinel();
  }, [armHistorySentinel, updateContinuation]);

  const requestNavigation = useCallback((action: () => void) => {
    if (!latest.current.isDirty) { action(); return; }
    updateContinuation({ continue: action });
  }, [updateContinuation]);

  const discardAndContinue = useCallback(() => {
    if (!continuation) return;
    latest.current.discardChanges();
    const action = continuation.continue;
    updateContinuation(null);
    releaseHistorySentinel(action);
  }, [continuation, releaseHistorySentinel, updateContinuation]);

  const saveAndContinue = useCallback(async () => {
    if (!continuation || latest.current.isSaving) return;
    if (latest.current.isDirty) {
      const saved = await latest.current.saveChanges();
      if (!saved) return;
    }
    const action = continuation.continue;
    updateContinuation(null);
    releaseHistorySentinel(action);
  }, [continuation, releaseHistorySentinel, updateContinuation]);

  const dialog = continuation ? <div className="fixed inset-0 z-[350] grid place-items-center bg-slate-950/50 p-4">
    <section role="alertdialog" aria-modal="true" aria-labelledby="unsaved-changes-title" aria-describedby="unsaved-changes-description" onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); stay(); return; } if (event.key !== 'Tab') return; const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not([disabled])')); const first = buttons[0]; const last = buttons[buttons.length - 1]; if (!first || !last) return; if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); } }} className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6">
      <h2 id="unsaved-changes-title" className="text-lg font-bold text-[#071b41]">Unsaved changes</h2>
      <p id="unsaved-changes-description" className="mt-2 text-sm leading-6 text-slate-600">You have unsaved changes. Would you like to save them before leaving this page?</p>
      <div className={hideStayAction ? 'mt-5 grid grid-cols-2 gap-2' : 'mt-5 flex flex-wrap justify-end gap-2'}>
        {!hideStayAction && <button type="button" autoFocus disabled={isSaving} onClick={stay} className="min-h-10 rounded-lg border border-slate-300 px-3.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Stay on page</button>}
        <button type="button" autoFocus={hideStayAction} disabled={isSaving} onClick={discardAndContinue} className="min-h-10 whitespace-nowrap rounded-lg border border-slate-300 px-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:px-3.5 sm:text-sm">Discard changes</button>
        <button type="button" disabled={isSaving} onClick={() => void saveAndContinue()} className="min-h-10 whitespace-nowrap rounded-lg bg-orange-600 px-2 text-xs font-semibold text-white hover:bg-orange-700 disabled:cursor-wait disabled:opacity-60 sm:px-3.5 sm:text-sm">{isSaving ? 'Saving...' : 'Save and continue'}</button>
      </div>
    </section>
  </div> : null;

  return { requestNavigation, dialog };
}
