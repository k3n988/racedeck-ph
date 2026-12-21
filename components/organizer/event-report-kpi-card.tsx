import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import { ChevronRight } from 'lucide-react';

type EventReportKpiCardProps = {
  label: string;
  value: string;
  definition: string;
  icon: LucideIcon;
  href?: string;
  valueTone?: string;
};

const cardClassName = 'flex min-h-[108px] min-w-0 flex-col rounded-xl border border-slate-200 bg-white p-4';

export function EventReportKpiCard({ label, value, definition, icon: Icon, href, valueTone = 'text-[#071b41]' }: EventReportKpiCardProps) {
  const content = <>
    <div className="flex min-h-10 items-start justify-between gap-2">
      <h3 className="min-w-0 break-words text-sm font-semibold leading-5 text-slate-600">{label}</h3>
      {href
        ? <ChevronRight aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
        : <span role="img" aria-label={`${label} definition: ${definition}`} title={definition} className="mt-0.5 shrink-0 text-slate-400"><Icon aria-hidden="true" className="h-4 w-4" /></span>}
    </div>
    <p className={`mt-auto min-w-0 break-words pt-3 text-xl font-bold leading-6 tabular-nums tracking-tight sm:text-2xl ${valueTone}`}>{value}</p>
    {href && <span className="sr-only">{definition} Opens filtered registrations.</span>}
  </>;

  if (href) {
    return <Link href={href} aria-label={`${label}: ${value}. ${definition}. Open filtered registrations.`} title={definition} className={`${cardClassName} transition-colors hover:border-orange-300 hover:bg-orange-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2`}>
      {content}
    </Link>;
  }

  return <article className={cardClassName}>{content}</article>;
}
