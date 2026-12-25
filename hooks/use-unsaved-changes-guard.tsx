'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getUnsavedNavigationTarget } from '@/lib/navigation/unsaved-changes';

type GuardOptions = {
  isDirty: boolean;
  isSaving: boolean;
  saveChanges: () => Promise<boolean>;
  discardChanges: () => void;
};

export function useUnsavedChangesGuard({ isDirty, isSaving, saveChanges, discardChanges }: GuardOptions) {
  const router = useRouter();
  const [continuation, setContinuation] = useState<(() => void) | null>(null);
  const latest = useRef({ isDirty, isSaving, saveChanges, discardChanges });
  latest.current = { isDirty, isSaving, saveChanges, discardChanges };

  const requestNavigation = useCallback((action: () => void) => {
    if (!latest.current.isDirty) { action(); return; }
    setContinuation(() => action);
  }, []);

  useEffect(() => {
    if (!isDirty) return;
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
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
      setContinuation(() => () => router.push(destination));
    };
    window.addEventListener('beforeunload', warnBeforeUnload);
    document.addEventListener('click', interceptLinks, true);
    return () => {
      window.removeEventListener('beforeunload', warnBeforeUnload);
      document.removeEventListener('click', interceptLinks, true);
    };
  }, [isDirty, router]);

  const stay = useCallback(() => setContinuation(null), []);
  const discardAndContinue = useCallback(() => {
    if (!continuation) return;
    latest.current.discardChanges();
    const action = continuation;
    setContinuation(null);
    action();
  }, [continuation]);

  const saveAndContinue = useCallback(async () => {
    if (!continuation) return;
    if (latest.current.isSaving) return;
    if (!latest.current.isDirty) {
      const action = continuation;
      setContinuation(null);
      action();
      return;
    }
    const saved = await latest.current.saveChanges();
    if (!saved) return;
    const action = continuation;
    setContinuation(null);
    action();
  }, [continuation]);

  const dialog = continuation ? <div className="fixed inset-0 z-[350] grid place-items-center bg-slate-950/50 p-4">
    <section role="alertdialog" aria-modal="true" aria-labelledby="unsaved-changes-title" aria-describedby="unsaved-changes-description" onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); stay(); return; } if (event.key !== 'Tab') return; const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not([disabled])')); const first = buttons[0]; const last = buttons[buttons.length - 1]; if (!first || !last) return; if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); } }} className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6">
      <h2 id="unsaved-changes-title" className="text-lg font-bold text-[#071b41]">Unsaved changes</h2>
      <p id="unsaved-changes-description" className="mt-2 text-sm leading-6 text-slate-600">You have unsaved changes. Would you like to save them before leaving this page?</p>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button type="button" autoFocus disabled={isSaving} onClick={stay} className="min-h-10 rounded-lg border border-slate-300 px-3.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Stay on page</button>
        <button type="button" disabled={isSaving} onClick={discardAndContinue} className="min-h-10 rounded-lg border border-slate-300 px-3.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Discard changes</button>
        <button type="button" disabled={isSaving} onClick={() => void saveAndContinue()} className="min-h-10 rounded-lg bg-orange-600 px-3.5 text-sm font-semibold text-white hover:bg-orange-700 disabled:cursor-wait disabled:opacity-60">{isSaving ? 'Saving...' : 'Save and continue'}</button>
      </div>
    </section>
  </div> : null;

  return { requestNavigation, dialog };
}
