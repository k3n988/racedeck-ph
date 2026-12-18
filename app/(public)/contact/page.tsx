import ContactUsForm from '@/components/support/contact-us-form';

export const metadata = {
  title: 'Contact RaceDeck PH',
  description: 'Contact RaceDeck Support for help with your account, event registration, or payment.',
};

export default function ContactPage() {
  return <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-12 lg:py-14">
    <header className="mb-8 max-w-3xl">
      <p className="text-sm font-bold uppercase tracking-[0.14em] text-orange-600">RaceDeck PH Support</p>
      <h1 className="mt-2 text-3xl font-black tracking-tight text-[#071b41] sm:text-4xl">Contact Us</h1>
      <p className="mt-3 text-base leading-7 text-slate-600">Send RaceDeck a message about the platform, your account, registration, or payment. For event details and organizer decisions, contact the organizer using the details on that event page.</p>
    </header>
    <ContactUsForm />
  </main>;
}
