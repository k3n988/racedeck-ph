'use client';

import { ToastFeedback } from '@/components/toast-feedback';
import { Archive } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export default function ArchiveEventButton({ eventId, eventName }: { eventId: string; eventName: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function archiveEvent() {
    if (!window.confirm(`Archive “${eventName}”? This will close registration and remove the event from public listings. Participant, payment, and waiver history will be preserved.`)) return;

    setBusy(true);
    setError('');
    try {
      const response = await fetch(`/api/admin/events/${eventId}/archive`, { method: 'POST' });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? 'Event could not be archived.');
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Event could not be archived.');
    } finally {
      setBusy(false);
    }
  }

  return <div className="flex flex-col items-end gap-2">
    <button type="button" onClick={() => void archiveEvent()} disabled={busy} className="inline-flex items-center gap-2 rounded-lg border border-amber-200 bg-white px-4 py-2.5 text-sm font-bold text-amber-800 hover:border-amber-400 hover:bg-amber-50 disabled:cursor-wait disabled:opacity-60">
      <Archive size={16} aria-hidden="true" />{busy ? 'Archiving…' : 'Archive event'}
    </button>
    {error && <ToastFeedback message={String(error)} tone="error"><p role="alert" className="max-w-72 text-right text-sm text-red-700">{error}</p></ToastFeedback>}
  </div>;
}
