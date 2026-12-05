import Link from 'next/link';
import { Inbox } from 'lucide-react';

export function AdminPage({ eyebrow = 'RaceDeck platform', title, description, action, showHeading = false, compactTop = false, compactSections = false, children }: { eyebrow?: string; title: string; description: string; action?: React.ReactNode; showHeading?: boolean; compactTop?: boolean; compactSections?: boolean; children: React.ReactNode }) {
  return <main className={`min-h-[calc(100dvh-4rem)] bg-[#f4f6fa] px-4 text-slate-900 sm:px-6 lg:px-8 ${compactTop ? 'pb-5 pt-3' : 'py-5'}`}><div className={`mx-auto max-w-[1500px] ${compactSections ? 'space-y-2' : 'space-y-6'}`}>{showHeading ? <div className="flex flex-wrap items-end justify-between gap-4"><div>{eyebrow && <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-orange-600">{eyebrow}</p>}<h1 className={`${eyebrow ? 'mt-1' : ''} text-2xl font-black tracking-tight text-[#071b41] sm:text-3xl`}>{title}</h1><p className="mt-1 max-w-2xl text-sm text-slate-500">{description}</p></div>{action}</div> : (description || action) ? <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 pb-4">{description && <p className="max-w-3xl text-sm text-slate-600">{description}</p>}{action}</div> : null}{children}</div></main>;
}

export function StatCard({ label, value, detail, tone = 'plain' }: { label: string; value: React.ReactNode; detail?: string; tone?: 'plain' | 'orange' | 'green' | 'amber' }) {
  void tone;
  return <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-bold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-2 text-2xl font-black text-[#071b41]">{value}</p>{detail && <p className="mt-1 text-xs text-slate-500">{detail}</p>}</div>;
}

export function StatusBadge({ value, tone }: { value: string; tone?: 'green' | 'amber' | 'red' | 'blue' | 'slate' }) {
  const inferred = value.includes('approved') || value.includes('active') || value.includes('published') || value.includes('confirmed') || value === 'paid' || value === 'delivered' || value === 'succeeded' || value === 'resolved' ? 'green' : value.includes('pending') || value.includes('needs_changes') || value.includes('draft') || value.includes('processing') || value.includes('open') || value.includes('queued') ? 'amber' : value.includes('failed') || value.includes('rejected') || value.includes('cancelled') || value.includes('suspended') || value.includes('bounced') ? 'red' : 'slate';
  const colors = { green: 'bg-emerald-100 text-emerald-800', amber: 'bg-amber-100 text-amber-800', red: 'bg-red-100 text-red-800', blue: 'bg-blue-100 text-blue-800', slate: 'bg-slate-100 text-slate-700' };
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold capitalize ${colors[tone ?? inferred]}`}>{value.replaceAll('_', ' ')}</span>;
}

export function Toolbar({ placeholder = 'Search...', children }: { placeholder?: string; children?: React.ReactNode }) {
  return <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm"><input aria-label="Search" placeholder={placeholder} className="min-w-56 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100" />{children}<button className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold text-slate-700 hover:border-orange-400">Clear filters</button></div>;
}

export function DataTable({ headers, children, footer }: { headers: string[]; children: React.ReactNode; footer?: React.ReactNode }) {
  return <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"><div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="border-b border-slate-200 bg-slate-50"><tr>{headers.map((header) => <th key={header} className="px-4 py-3 text-xs font-bold uppercase tracking-wide text-slate-500">{header}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{children}</tbody></table></div>{footer && <div className="border-t border-slate-100 px-4 py-3">{footer}</div>}</div>;
}

export function AdminPagination({ page, total, pageSize, urlFor, label, ariaLabel, pageSizeControl }: { page: number; total: number; pageSize: number; urlFor: (page: number) => string; label: string; ariaLabel: string; pageSizeControl?: React.ReactNode }) {
  const totalPages = Math.ceil(total / pageSize);
  const pageCount = Math.max(1, totalPages);
  const pageWindowStart = Math.max(1, Math.min(page - 2, pageCount - 4));
  const pageNumbers = Array.from({ length: Math.min(5, pageCount) }, (_, index) => pageWindowStart + index);
  const pageLinkClass = 'grid h-9 min-w-9 place-items-center rounded-lg border border-slate-300 bg-white px-2 font-semibold text-slate-700 hover:border-orange-400';
  const disabledClass = 'cursor-not-allowed rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-semibold text-slate-400';

  return <nav aria-label={ariaLabel} className="flex flex-wrap items-center justify-between gap-3 text-sm">
    <div className="flex flex-wrap items-center gap-4">
      <span className="text-slate-500">Showing {total ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, total)} of {total.toLocaleString()} {label}</span>
      {pageSizeControl}
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <span className="px-2 text-slate-600">Page {page} of {pageCount}</span>
      {page > 1 ? <Link href={urlFor(page - 1)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold">Previous</Link> : <span aria-disabled="true" className={disabledClass}>Previous</span>}
      {pageNumbers.map((pageNumber) => pageNumber === page
        ? <span key={pageNumber} aria-current="page" className="grid h-9 min-w-9 place-items-center rounded-lg border border-[#071b41] bg-[#071b41] px-2 font-semibold text-white">{pageNumber}</span>
        : <Link key={pageNumber} href={urlFor(pageNumber)} className={pageLinkClass}>{pageNumber}</Link>)}
      {page < totalPages ? <Link href={urlFor(page + 1)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold">Next</Link> : <span aria-disabled="true" className={disabledClass}>Next</span>}
    </div>
  </nav>;
}

export function EmptyState({ message, href, label, icon: Icon = Inbox }: { message: string; href?: string; label?: string; icon?: typeof Inbox }) {
  return <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center"><span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-slate-100 text-slate-500"><Icon size={22} aria-hidden="true" /></span><p className="mt-3 font-bold text-slate-800">{message}</p>{href && label && <Link href={href} className="mt-4 inline-flex rounded-lg bg-orange-600 px-4 py-2 text-sm font-bold text-white">{label}</Link>}</div>;
}

export function ActionLink({ href, children = 'View' }: { href: string; children?: React.ReactNode }) {
  return <Link href={href} className="font-bold text-orange-600 hover:text-orange-700">{children} →</Link>;
}

export function Money({ value, currency = 'PHP' }: { value: number; currency?: string }) {
  return <span>{new Intl.NumberFormat('en-PH', { style: 'currency', currency, maximumFractionDigits: 2 }).format(Number(value) || 0)}</span>;
}
