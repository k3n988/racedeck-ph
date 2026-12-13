import { requireInternalRoleManagement } from '@/lib/auth/rbac';

export default async function ParticipantAdminLayout({ children }: { children: React.ReactNode }) {
  await requireInternalRoleManagement();
  return children;
}
