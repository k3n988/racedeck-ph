import { AdminPage } from '@/components/admin/admin-ui';
import { getPlatformHealth } from '@/lib/admin/platform-health';
import HealthPanel from './health-panel';
import { requireInternalRoles } from '@/lib/auth/rbac';

export const dynamic = 'force-dynamic';

export default async function SystemHealthPage() {
  await requireInternalRoles(['super_admin']);
  const health = await getPlatformHealth();
  return <AdminPage title="System Health" description="Configuration and operational evidence for the integrations RaceDeck uses." compactTop compactSections><HealthPanel initial={health} /></AdminPage>;
}
