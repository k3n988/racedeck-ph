import { requireInternalRoles } from '@/lib/auth/rbac';

export default async function SupportAdminLayout({ children }: { children: React.ReactNode }) {
  await requireInternalRoles(['support', 'admin', 'super_admin']);
  return children;
}
