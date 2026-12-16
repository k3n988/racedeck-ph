import Link from 'next/link';

export default function OrganizerRegisterPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f7f8fb] px-4 py-12 text-slate-900 sm:px-6">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <p className="text-sm font-bold uppercase tracking-[0.16em] text-orange-600">RaceDeck PH</p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">Organizer accounts are invitation only</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">A RaceDeck Super Admin must invite you by email before you can set up an organizer account. Open the secure invitation link we sent you to continue.</p>
        <p className="mt-5 text-sm text-slate-600">Already activated your account?</p>
        <Link href="/login" className="mt-2 inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-orange-600 px-4 py-3 font-bold text-white transition hover:bg-orange-700 focus-visible:outline focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2">Go to organizer login</Link>
        <p className="mt-5 text-center text-xs leading-5 text-slate-500">Before setting up your account, review our <Link href="/legal/terms" className="font-semibold text-orange-700 underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-600">Terms of Service</Link> and <Link href="/legal/privacy" className="font-semibold text-orange-700 underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-600">Privacy Policy</Link>.</p>
      </section>
    </main>
  );
}
