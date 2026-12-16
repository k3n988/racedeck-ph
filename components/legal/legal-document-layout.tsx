import type { ReactNode } from 'react';

type LegalDocumentLayoutProps = {
  eyebrow: string;
  title: string;
  description: string;
  effectiveDate: string;
  updatedDate: string;
  draftNotice: ReactNode;
  children: ReactNode;
};

export function LegalDocumentLayout({ eyebrow, title, description, effectiveDate, updatedDate, draftNotice, children }: LegalDocumentLayoutProps) {
  return (
    <LegalDocumentShell>
        <header className="border-b border-slate-200 pb-8 text-center sm:pb-10">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-orange-600">{eyebrow}</p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-[#111111] sm:text-4xl">{title}</h1>
          <p className="mx-auto mt-4 max-w-2xl text-sm leading-7 text-slate-600 sm:text-base">{description}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-x-6 gap-y-1 text-xs text-slate-500 sm:text-sm">
            <p><span className="font-semibold text-slate-700">Effective:</span> {effectiveDate}</p>
            <p><span className="font-semibold text-slate-700">Last updated:</span> {updatedDate}</p>
          </div>
        </header>
        <aside role="note" className="mt-7 border-l-4 border-orange-500 bg-orange-50 px-4 py-3 text-sm leading-6 text-slate-700">{draftNotice}</aside>
        {children}
    </LegalDocumentShell>
  );
}

export function LegalDocumentShell({ children }: { children: ReactNode }) {
  return <main className="min-h-screen bg-[#f3f5f8] px-4 py-8 text-slate-700 sm:px-6 sm:py-12"><article className="mx-auto max-w-[880px] rounded-lg border border-slate-200 bg-white px-5 py-8 shadow-sm sm:px-10 sm:py-12 lg:px-14">{children}</article></main>;
}
