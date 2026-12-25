'use client';

import { useEffect, useState } from 'react';

export function HomeEventsLoading() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), 350);
    return () => window.clearTimeout(timer);
  }, []);

  return <div className="min-h-64" aria-live="polite">
    {visible && <p role="status" className="mx-auto flex max-w-7xl items-center justify-center gap-2 py-12 text-sm text-slate-500"><span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-orange-600 motion-reduce:animate-none" />Loading public events…</p>}
  </div>;
}
