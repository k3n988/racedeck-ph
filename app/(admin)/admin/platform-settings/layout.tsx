import type { ReactNode } from 'react';
import { requireInternalRoles } from '@/lib/auth/rbac';
import PlatformSettingsNav from './settings-nav';

export default async function PlatformSettingsLayout({ children }: { children: ReactNode }) {
  await requireInternalRoles(['super_admin']);
  return <div className="min-h-[calc(100dvh-4rem)] bg-[#f4f6fa] px-4 pb-8 pt-5 sm:px-6 lg:px-8">
    <div className="mx-auto max-w-[1500px]">
      <header className="mb-5">
        <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-orange-600">Super Admin</p>
        <h1 className="mt-1 text-2xl font-black tracking-tight text-[#071b41] sm:text-3xl">Platform Settings</h1>
        <p className="mt-1 text-sm text-slate-600">Configure platform policies and review system status.</p>
      </header>
      <div className="grid gap-5 lg:grid-cols-[220px_minmax(0,1fr)] lg:items-start">
        <PlatformSettingsNav />
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  </div>;
}
