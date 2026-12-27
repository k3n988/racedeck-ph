import Link from 'next/link';
import Image from 'next/image';

export function PublicSiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur">
      <nav className="mx-auto flex max-w-7xl items-center justify-start gap-4 px-6 py-4 sm:px-24 lg:px-40">
        <Link href="/" className="group flex shrink-0 items-center gap-3">
          <span className="relative h-11 w-[210px] shrink-0 overflow-hidden sm:w-[230px]">
            <Image
              src="/racedecklogo.png"
              alt="RaceDeck PH"
              width={2400}
              height={582}
              priority
              className="absolute left-1/2 top-1/2 h-[52px] w-auto max-w-none -translate-x-1/2 -translate-y-1/2 sm:h-[56px]"
            />
          </span>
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
          </div>
        </details>
        <div className="ml-auto hidden items-center gap-7 text-sm font-bold lg:flex">
          <Link href="/#home-events" className="transition hover:text-orange-600">Events</Link>
          <Link href="/results" className="transition hover:text-orange-600">Results</Link>
          <Link href="/contact" className="transition hover:text-orange-600">Contact Us</Link>
        </div>
      </nav>
    </header>
  );
}
