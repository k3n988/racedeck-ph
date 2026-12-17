import ContactUsForm from '@/components/support/contact-us-form';
import { loadAuthContext } from '@/lib/auth/permissions';

export const metadata = {
  title: 'Contact RaceDeck PH',
  description: 'Contact RaceDeck Support for help with your account, event registration, or payment.',
};

export default async function ContactPage() {
  const auth = await loadAuthContext();
  const organizer = Boolean(auth?.memberships.length);

  return <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:py-14">
    <header className="mb-7">
      <p className="text-sm font-bold uppercase tracking-[0.14em] text-orange-600">RaceDeck PH Support</p>
      <h1 className="mt-2 text-3xl font-black tracking-tight text-[#071b41]">Contact Us</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">Send RaceDeck a message about the platform, your account, registration, or payment. For event details and organizer decisions, contact the organizer using the details on that event page.</p>
    </header>
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
      <ContactUsForm email={auth?.user.email ?? ''} organizer={organizer} />
      <aside aria-label="RaceDeck business contact details" className="h-fit rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="font-bold text-[#071b41]">Business contact</h2>
        <p className="mt-3 text-sm font-semibold text-slate-800">E-TERNAL SOFTWARE DEVELOPMENT SERVICES</p>
        <p className="mt-1 text-sm text-slate-600">E-ternal Solutions</p>
        <a href="tel:+639677636730" className="mt-4 inline-block text-sm font-semibold text-orange-700 underline underline-offset-2">0967 763 6730</a>
        <a href="mailto:recedecksupport@gmail.com" className="mt-2 block text-sm font-semibold text-orange-700 underline underline-offset-2">recedecksupport@gmail.com</a>
        <p className="mt-3 text-sm leading-6 text-slate-600">Blk 8 Lot 16 Paglaum Village, Brgy. Mansilingan, Bacolod City, Philippines</p>
        <p className="mt-4 border-t border-slate-100 pt-4 text-xs leading-5 text-slate-500">This public Contact Us form is the current online support route. For event-specific questions, contact the independent organizer through the event page.</p>
      </aside>
    </div>
  </main>;
}
