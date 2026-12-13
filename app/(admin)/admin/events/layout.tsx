import { requireInternalRoleManagement } from '@/lib/auth/rbac';

export default async function EventAdminLayout({ children }: { children: React.ReactNode }) {
  await requireInternalRoleManagement();
  return children;
}
