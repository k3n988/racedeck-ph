'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Activity, Building2, CreditCard, Mail, ShieldCheck, Wrench, type LucideIcon } from 'lucide-react';

type SettingsItem = { label: string; href: string; icon: LucideIcon };
const groups: Array<{ label: string; items: SettingsItem[] }> = [
  { label: 'Configuration', items: [
    { label: 'General Settings', href: '/admin/platform-settings/general', icon: Building2 },
    { label: 'Fees & Payments', href: '/admin/platform-settings/payments', icon: CreditCard },
    { label: 'Email Settings', href: '/admin/platform-settings/email', icon: Mail },
    { label: 'Access & Security', href: '/admin/platform-settings/security', icon: ShieldCheck },
  ] },
  { label: 'System', items: [
    { label: 'System Health', href: '/admin/platform-settings/health', icon: Activity },
    { label: 'Maintenance', href: '/admin/platform-settings/maintenance', icon: Wrench },
  ] },
];

export default function PlatformSettingsNav() {
  const pathname = usePathname();
  const router = useRouter();
  const active = groups.flatMap((group) => group.items).find((item) => item.href === pathname) ?? groups[0].items[0];

  return <>
    <nav aria-label="Platform settings sections" className="hidden rounded-xl border border-slate-200 bg-white p-2 lg:block">
      {groups.map((group) => <div key={group.label} className="mb-3 last:mb-0">
        <h2 className="px-3 pb-1.5 pt-2 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">{group.label}</h2>
        {group.items.map(({ href, label, icon: Icon }) => <Link key={href} href={href} aria-current={pathname === href ? 'page' : undefined} className={`flex min-h-10 items-center gap-2.5 rounded-lg px-3 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-orange-500 ${pathname === href ? 'bg-orange-50 text-orange-800' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'}`}><Icon size={16} aria-hidden="true" />{label}</Link>)}
      </div>)}
    </nav>
    <label className="block lg:hidden">
      <span className="sr-only">Platform settings section</span>
      <select value={active.href} onChange={(event) => router.push(event.target.value)} className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100">
        {groups.map((group) => <optgroup key={group.label} label={group.label}>{group.items.map((item) => <option key={item.href} value={item.href}>{item.label}</option>)}</optgroup>)}
      </select>
    </label>
  </>;
}
