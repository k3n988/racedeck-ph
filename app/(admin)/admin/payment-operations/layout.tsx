import { requireInternalRoles } from '@/lib/auth/rbac';

export default async function PaymentOperationsAdminLayout({ children }: { children: React.ReactNode }) {
  await requireInternalRoles(['finance', 'admin', 'super_admin']);
  return children;
}
