import { requireInternalRoleManagement } from '@/lib/auth/rbac';

export default async function OrganizerAdminLayout({ children }: { children: React.ReactNode }) {
  await requireInternalRoleManagement();
  return children;
}
