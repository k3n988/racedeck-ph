import Link from 'next/link';

export type TeamManagementTab = 'staff-members' | 'audit-history';

export default function TeamManagementTabs({ activeTab, children, canViewAudit = false }: { activeTab: TeamManagementTab; children: React.ReactNode; canViewAudit?: boolean }) {
  const tabs: { value: TeamManagementTab; label: string }[] = [
    { value: 'staff-members', label: 'Staff Members' },
    ...(canViewAudit ? [{ value: 'audit-history' as const, label: 'Audit History' }] : []),
  ];
  return <main className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6 lg:p-8">
    <header>
      <nav aria-label="Team management sections" className="flex gap-6 border-b border-slate-200">
        {tabs.map((tab) => <Link key={tab.value} href={`/organizer/team-members?tab=${tab.value}`} aria-current={activeTab === tab.value ? 'page' : undefined} className={`-mb-px border-b-2 px-1 pb-3 text-sm font-bold transition-colors ${activeTab === tab.value ? 'border-orange-500 text-orange-700' : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-700'}`}>{tab.label}</Link>)}
      </nav>
    </header>
    {children}
  </main>;
}
