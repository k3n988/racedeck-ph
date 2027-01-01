import Image from 'next/image';
import Link from 'next/link';
import { PublicSiteHeader } from '@/components/public/public-site-header';

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#f7f8fb] text-slate-900">
      <PublicSiteHeader />
      {children}
      <footer className="mt-12 border-t border-slate-200 bg-white">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-8 text-sm text-slate-600 sm:px-6 md:grid-cols-2 lg:grid-cols-[1.2fr_1fr_.8fr] lg:gap-12">
          <section aria-labelledby="footer-brand-heading">
            <h2 id="footer-brand-heading" className="text-base font-black tracking-tight text-[#071b41]">RaceDeck <span className="text-orange-600">PH</span></h2>
            <p className="mt-2 max-w-sm text-xs leading-5">RaceDeck PH helps runners discover events and register with independent organizers.</p>
            <p className="mt-1 max-w-sm text-xs leading-5">A product operated by E-TERNAL SOFTWARE DEVELOPMENT SERVICES.</p>
            <Image
              src="/bir.jpg"
              alt="Bureau of Internal Revenue registration seal and details"
              width={720}
              height={320}
              sizes="(max-width: 640px) 100vw, 220px"
              className="mt-3 h-auto w-full max-w-[220px]"
            />
          </section>

          <section aria-labelledby="footer-contact-heading">
            <h2 id="footer-contact-heading" className="text-xs font-bold uppercase tracking-[0.12em] text-[#071b41]">Contact</h2>
            <address className="mt-3 space-y-2 text-xs not-italic leading-5">
              <a href="mailto:racedecksupport@gmail.com" className="block font-semibold text-slate-700 hover:text-orange-700">racedecksupport@gmail.com</a>
              <a href="tel:+639677636730" className="block font-semibold text-slate-700 hover:text-orange-700">0967 763 6730</a>
              <p className="max-w-xs">Blk 8 Lot 16 Paglaum Village, Brgy. Mansilingan, Bacolod City, Philippines</p>
            </address>
          </section>

          <nav aria-label="Footer quick links">
            <h2 className="text-xs font-bold uppercase tracking-[0.12em] text-[#071b41]">Quick links</h2>
            <ul className="mt-3 grid gap-2 text-xs font-semibold sm:grid-cols-2 lg:grid-cols-1">
              <li><Link href="/login" className="hover:text-orange-600">Login</Link></li>
              <li><Link href="/#home-events" className="hover:text-orange-600">Events</Link></li>
              <li><Link href="/results" className="hover:text-orange-600">Results</Link></li>
              <li><Link href="/contact" className="hover:text-orange-600">Contact Us</Link></li>
            </ul>
          </nav>
        </div>

        <div className="border-t border-slate-200">
          <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-4 text-xs text-slate-500 sm:px-6 md:flex-row md:items-center md:justify-between">
            <p>© {new Date().getFullYear()} RaceDeck PH. All rights reserved.</p>
            <nav aria-label="Legal policies" className="flex flex-wrap gap-x-5 gap-y-2 font-semibold">
              <Link href="/legal/privacy" className="hover:text-orange-700">Privacy Policy</Link>
              <Link href="/legal/terms" className="hover:text-orange-700">Terms and Conditions</Link>
              <Link href="/legal/refund-policy" className="hover:text-orange-700">Refund and Cancellation Policy</Link>
            </nav>
          </div>
        </div>
      </footer>
    </div>
  );
}
