import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  loadAuthContext: vi.fn(),
  createAdminClient: vi.fn(),
  requestPayMongoRefund: vi.fn(),
  recoverPayMongoWebhooks: vi.fn(),
  processEmailQueue: vi.fn(),
}));

vi.mock('@/lib/auth/permissions', () => ({ loadAuthContext: mocks.loadAuthContext }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: mocks.createAdminClient }));
vi.mock('@/lib/payments/refund.service', () => ({ requestPayMongoRefund: mocks.requestPayMongoRefund }));
vi.mock('@/lib/payments/webhook-recovery.service', () => ({ recoverPayMongoWebhooks: mocks.recoverPayMongoWebhooks }));
vi.mock('@/lib/email/email.service', () => ({ processEmailQueue: mocks.processEmailQueue }));

import { GET as getRefunds, POST as postRefund } from '@/app/api/admin/refunds/route';
import { GET as getWebhookEvents } from '@/app/api/admin/payment-webhooks/route';
import { POST as replayWebhook } from '@/app/api/admin/payment-webhooks/[webhookId]/route';
import { POST as processEmail } from '@/app/api/admin/email-delivery/process/route';
import { PATCH as patchSupportCase } from '@/app/api/admin/support/[caseId]/route';
import { GET as getOrganizerApplications } from '@/app/api/admin/organizers/route';
import { GET as getOrganizerApplication, PATCH as patchOrganizerApplication } from '@/app/api/admin/organizers/[organizerId]/route';

const user = { id: 'internal-user' };
function setRoles(internalRoles: string[]) {
  mocks.loadAuthContext.mockResolvedValue({ user, internalRoles, profile: null, memberships: [] });
}

describe('internal API role permissions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setRoles(['support']);
  });

  afterEach(() => vi.unstubAllEnvs());

  it('blocks support from issuing refunds before calling the gateway or database', async () => {
    const response = await postRefund(new Request('http://localhost/api/admin/refunds', { method: 'POST', body: '{}' }));
    expect(response!.status).toBe(403);
    expect(mocks.requestPayMongoRefund).not.toHaveBeenCalled();
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it('blocks support from reading refund and payment webhook data', async () => {
    const refunds = await getRefunds(new Request('http://localhost/api/admin/refunds'));
    const webhooks = await getWebhookEvents(new Request('http://localhost/api/admin/payment-webhooks'));
    expect(refunds!.status).toBe(403);
    expect(webhooks!.status).toBe(403);
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it('blocks support from replaying payment webhooks before querying or processing them', async () => {
    const response = await replayWebhook(new Request('http://localhost/api/admin/payment-webhooks/event-1', { method: 'POST' }), { params: { webhookId: 'event-1' } });
    expect(response!.status).toBe(403);
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
    expect(mocks.recoverPayMongoWebhooks).not.toHaveBeenCalled();
  });

  it('blocks finance and support from processing queued email', async () => {
    setRoles(['finance', 'support']);
    const response = await processEmail();
    expect(response!.status).toBe(403);
    expect(mocks.processEmailQueue).not.toHaveBeenCalled();
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it('blocks finance from managing support cases before database access', async () => {
    setRoles(['finance']);
    const response = await patchSupportCase(
      new Request('http://localhost/api/admin/support/case-1', { method: 'PATCH', body: '{}' }),
      { params: { caseId: '00000000-0000-4000-8000-000000000001' } },
    );
    expect(response!.status).toBe(403);
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it('returns an API 401 response for unauthenticated callers', async () => {
    mocks.loadAuthContext.mockResolvedValue(null);
    const response = await processEmail();
    expect(response!.status).toBe(401);
    expect(mocks.processEmailQueue).not.toHaveBeenCalled();
  });

  it('keeps even manual admin queue processing closed until email workers are enabled', async () => {
    vi.stubEnv('RACEDECK_EMAIL_WORKERS_ENABLED', 'false');
    setRoles(['super_admin']);
    const response = await processEmail();
    expect(response!.status).toBe(503);
    expect(mocks.processEmailQueue).not.toHaveBeenCalled();
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it('blocks finance and support from reading organizer applications before database access', async () => {
    for (const role of ['finance', 'support']) {
      setRoles([role]);
      const listResponse = await getOrganizerApplications(new Request('http://localhost/api/admin/organizers'));
      const detailResponse = await getOrganizerApplication(
        new Request('http://localhost/api/admin/organizers/org-1'),
        { params: { organizerId: 'org-1' } },
      );
      expect(listResponse!.status).toBe(403);
      expect(detailResponse!.status).toBe(403);
    }
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it('blocks finance and support from reviewing organizer applications before database access', async () => {
    for (const role of ['finance', 'support']) {
      setRoles([role]);
      const response = await patchOrganizerApplication(
        new Request('http://localhost/api/admin/organizers/org-1', { method: 'PATCH', body: '{}' }),
        { params: { organizerId: 'org-1' } },
      );
      expect(response!.status).toBe(403);
    }
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it('returns 401 for unauthenticated organizer application requests before database access', async () => {
    mocks.loadAuthContext.mockResolvedValue(null);
    const listResponse = await getOrganizerApplications(new Request('http://localhost/api/admin/organizers'));
    const detailResponse = await getOrganizerApplication(
      new Request('http://localhost/api/admin/organizers/org-1'),
      { params: { organizerId: 'org-1' } },
    );
    const reviewResponse = await patchOrganizerApplication(
      new Request('http://localhost/api/admin/organizers/org-1', { method: 'PATCH', body: '{}' }),
      { params: { organizerId: 'org-1' } },
    );

    expect(listResponse!.status).toBe(401);
    expect(detailResponse!.status).toBe(401);
    expect(reviewResponse!.status).toBe(401);
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });
});
