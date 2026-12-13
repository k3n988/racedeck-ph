import { redirect } from 'next/navigation';
import { requireInternalRoles } from '@/lib/auth/rbac';

export default async function LegacyTransactionDetails({ params }: { params: { transactionId: string } }) {
  await requireInternalRoles(['finance', 'admin', 'super_admin']);
  redirect(`/admin/finance/transactions/${encodeURIComponent(params.transactionId)}`);
}
