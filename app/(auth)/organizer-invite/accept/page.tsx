import { Suspense } from 'react';
import AcceptOrganizerInvitationForm from './accept-organizer-invitation-form';

export default function AcceptOrganizerInvitationPage() {
  return <Suspense fallback={<main className="flex min-h-screen items-center justify-center bg-[#f7f8fb] px-4"><p className="text-sm text-slate-600">Loading invitation…</p></main>}>
    <AcceptOrganizerInvitationForm />
  </Suspense>;
}
