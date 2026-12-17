import Link from 'next/link';
import Image from 'next/image';
import { PublicEventTracking } from '@/components/public/public-event-tracking';

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#f7f8fb] text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur">
        <nav className="mx-auto flex max-w-7xl items-center justify-start gap-4 px-4 py-4 sm:px-6">
          <Link href="/" className="group flex shrink-0 items-center gap-3">
            <span className="relative grid h-11 w-11 place-items-center overflow-hidden rounded-xl bg-[#0a2957] text-lg font-black text-white shadow-sm"><span className="relative z-10">R</span><span className="absolute -bottom-3 -right-3 h-8 w-8 rotate-45 bg-orange-500" /></span>
            <span className="text-xl font-black tracking-tight">RACEDECK<span className="ml-1 text-xs font-black text-orange-600">PH</span></span>
          </Link>
          <details className="relative ml-auto lg:hidden">
            <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-lg border border-slate-200 px-3 text-sm font-bold text-[#071b41] hover:border-orange-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 [&::-webkit-details-marker]:hidden">
              <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4 fill-none stroke-current stroke-2"><path d="M3 5h14M3 10h14M3 15h14" /></svg>
              Menu
            </summary>
            <div className="absolute right-0 top-full z-40 mt-2 grid min-w-44 gap-1 rounded-xl border border-slate-200 bg-white p-2 text-sm font-bold shadow-lg">
              <Link href="/#home-events" className="rounded-lg px-3 py-2.5 hover:bg-orange-50 hover:text-orange-700">Events</Link>
              <Link href="/results" className="rounded-lg px-3 py-2.5 hover:bg-orange-50 hover:text-orange-700">Results</Link>
              <Link href="/contact" className="rounded-lg px-3 py-2.5 hover:bg-orange-50 hover:text-orange-700">Contact Us</Link>
              <Link href="/about" className="rounded-lg px-3 py-2.5 hover:bg-orange-50 hover:text-orange-700">About RaceDeck</Link>
            </div>
          </details>
          <div className="ml-auto hidden items-center gap-7 text-sm font-bold lg:flex">
            <Link href="/#home-events" className="transition hover:text-orange-600">Events</Link>
            <Link href="/results" className="transition hover:text-orange-600">Results</Link>
            <Link href="/contact" className="transition hover:text-orange-600">Contact Us</Link>
          </div>
        </nav>
      </header>
      {children}
      <PublicEventTracking />
      <footer className="mt-20 border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-7 text-sm text-slate-600 sm:px-6">
          <div className="w-full sm:w-auto">
            <p className="font-bold text-slate-900">RaceDeck PH</p>
            <p className="mt-1 text-xs">A product operated by E-TERNAL SOFTWARE DEVELOPMENT SERVICES</p>
            <p className="mt-1 max-w-md text-xs leading-5">Blk 8 Lot 16 Paglaum Village, Brgy. Mansilingan, Bacolod City, Philippines</p>
            <a href="tel:+639677636730" className="mt-1 inline-block text-xs font-semibold text-slate-700 hover:text-orange-700">Customer service: 0967 763 6730</a>
            <a href="mailto:recedecksupport@gmail.com" className="mt-1 block text-xs font-semibold text-slate-700 hover:text-orange-700">recedecksupport@gmail.com</a>
            <p className="mt-1 text-xs">For support, use <Link href="/contact" className="font-semibold underline underline-offset-2 hover:text-orange-700">Contact Us</Link>.</p>
            <Image
              src="/bir.jpg"
              alt="Bureau of Internal Revenue registration seal and details"
              width={720}
              height={320}
              sizes="(max-width: 640px) 100vw, 300px"
              className="mt-3 h-auto w-full max-w-[300px]"
            />
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs font-semibold">
            <Link href="/login" className="hover:text-orange-600">Login</Link>
            <Link href="/contact" className="hover:text-orange-600">Contact Us</Link>
            <Link href="/about" className="hover:text-orange-600">About RaceDeck</Link>
            <Link href="/legal/privacy" className="hover:text-orange-600">Privacy</Link>
            <Link href="/legal/terms" className="hover:text-orange-600">Terms</Link>
            <Link href="/legal/refund-policy" className="hover:text-orange-600">Refund Policy</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
