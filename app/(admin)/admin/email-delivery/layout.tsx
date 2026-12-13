import { requireInternalRoleManagement } from '@/lib/auth/rbac';

export default async function EmailDeliveryAdminLayout({ children }: { children: React.ReactNode }) {
  await requireInternalRoleManagement();
  return children;
}
