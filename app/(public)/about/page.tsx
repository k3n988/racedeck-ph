import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'About RaceDeck PH',
  description: 'Learn how RaceDeck PH connects runners with independent race organizers and supports event registration and race operations.',
};

const services = [
  ['Find events', 'Browse running events and review the details, categories, pricing, and organizer information provided for each event.'],
  ['Register online', 'Submit participant information, select a category and any available race-kit options, review the order total, and complete the event registration flow.'],
  ['Support event operations', 'Give organizers tools for registration management, race-kit claiming, bibs, results, and digital certificates.'],
];

export default function AboutPage() {
  return <main className="mx-auto min-h-[65vh] max-w-4xl px-4 py-10 sm:px-6 sm:py-14">
    <header className="max-w-3xl">
      <p className="text-sm font-bold uppercase tracking-[0.14em] text-orange-600">About us</p>
      <h1 className="mt-2 text-3xl font-black tracking-tight text-[#071b41] sm:text-4xl">RaceDeck PH</h1>
      <p className="mt-4 text-base leading-7 text-slate-600">RaceDeck is a technology platform for discovering running events, registering participants, and helping organizers manage event operations.</p>
    </header>

    <section aria-labelledby="how-it-works" className="mt-9">
      <h2 id="how-it-works" className="text-xl font-bold text-[#071b41]">How RaceDeck works</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        {services.map(([title, description], index) => <article key={title} className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-bold uppercase tracking-wide text-orange-600">0{index + 1}</p>
          <h3 className="mt-2 font-bold text-[#071b41]">{title}</h3>
          <p className="mt-2 text-sm leading-6 text-slate-600">{description}</p>
        </article>)}
      </div>
    </section>

    <section aria-labelledby="independent-organizers" className="mt-9 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
      <h2 id="independent-organizers" className="text-xl font-bold text-[#071b41]">Independent event organizers</h2>
      <p className="mt-3 text-sm leading-6 text-slate-600">Each event is run by its organizer. Organizers are responsible for event schedules, venues, permits, routes, safety, eligibility, race kits, event-specific rules, and communicating event changes. RaceDeck provides platform and registration services and is responsible for the services it operates.</p>
      <p className="mt-3 text-sm leading-6 text-slate-600">After payment is verified, RaceDeck records a unique registration reference and QR code, creates a payment acknowledgment, and queues a confirmation email. The email workflow can include the downloadable digital ticket, payment acknowledgment, and QR code as attachments. These acknowledgments are not represented as BIR sales invoices.</p>
    </section>

    <section aria-labelledby="operator" className="mt-9">
      <h2 id="operator" className="text-xl font-bold text-[#071b41]">Platform operator</h2>
      <dl className="mt-3 grid gap-x-8 gap-y-3 rounded-xl border border-slate-200 bg-white p-5 text-sm sm:grid-cols-[170px_1fr]">
        <dt className="font-semibold text-slate-700">Brand</dt><dd>E-ternal Solutions</dd>
        <dt className="font-semibold text-slate-700">Registered business</dt><dd>E-TERNAL SOFTWARE DEVELOPMENT SERVICES, a sole proprietorship</dd>
        <dt className="font-semibold text-slate-700">Owner</dt><dd>Khenje Yurag Ternal</dd>
        <dt className="font-semibold text-slate-700">Business address</dt><dd>Blk 8 Lot 16 Paglaum Village, Brgy. Mansilingan, Bacolod City, Philippines</dd>
        <dt className="font-semibold text-slate-700">Customer service</dt><dd><a className="font-semibold text-orange-700 underline underline-offset-2" href="tel:+639677636730">0967 763 6730</a></dd>
        <dt className="font-semibold text-slate-700">Support email</dt><dd><a className="font-semibold text-orange-700 underline underline-offset-2" href="mailto:racedecksupport@gmail.com">racedecksupport@gmail.com</a></dd>
      </dl>
      <p className="mt-4 text-sm text-slate-600">For platform support, use <Link href="/contact" className="font-semibold text-orange-700 underline underline-offset-2">Contact Us</Link>. For event-specific questions, use the organizer contact shown on that event page.</p>
    </section>

    <nav aria-label="Related information" className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold">
      <Link href="/about/samples" className="text-orange-700 underline underline-offset-2">View sample registration documents</Link>
      <Link href="/legal/privacy" className="text-orange-700 underline underline-offset-2">Privacy Policy</Link>
      <Link href="/legal/terms" className="text-orange-700 underline underline-offset-2">Terms and Conditions</Link>
      <Link href="/legal/refund-policy" className="text-orange-700 underline underline-offset-2">Refund and Cancellation Policy</Link>
    </nav>
  </main>;
}
