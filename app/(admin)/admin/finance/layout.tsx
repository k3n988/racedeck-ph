import { requireInternalRoles } from '@/lib/auth/rbac';

export default async function FinanceAdminLayout({ children }: { children: React.ReactNode }) {
  await requireInternalRoles(['finance', 'admin', 'super_admin']);
  return children;
}
