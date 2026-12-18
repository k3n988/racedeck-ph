import crypto from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ createAdminClient: vi.fn(), operations: [] as Array<{ table: string; kind: string; value?: unknown }> }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: mocks.createAdminClient }));

import { processSesSnsWebhook } from '@/lib/email/ses-sns.webhook';

const topicArn = 'arn:aws:sns:ap-northeast-1:111122223333:racedeck-ses-events';
const emailMessage = { id: 'email-row-1', status: 'accepted', provider_message_id: 'ses-message-1', recipient_email: 'runner@example.test', sent_at: '2026-12-17T00:00:00.000Z', delivered_at: null };
const keyPair = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const publicKey = keyPair.publicKey.export({ type: 'spki', format: 'pem' }).toString();

function makeEnvelope(message: Record<string, unknown>, overrides: Record<string, unknown> = {}) {
  const messageString = JSON.stringify(message);
  const envelope: Record<string, unknown> = {
    Type: 'Notification', Message: messageString, MessageId: 'sns-event-1',
    Timestamp: '2026-12-17T00:00:01.000Z', TopicArn: topicArn,
    SignatureVersion: '2', SigningCertURL: 'https://sns.ap-northeast-1.amazonaws.com/SimpleNotificationService-test.pem',
    ...overrides,
  };
  const canonical = ['Message', 'MessageId', 'Timestamp', 'TopicArn', 'Type']
    .map((field) => `${field}\n${envelope[field]}\n`).join('');
  envelope.Signature = crypto.sign('RSA-SHA256', Buffer.from(canonical), keyPair.privateKey).toString('base64');
  return JSON.stringify(envelope);
}

function makeSubscriptionConfirmation(subscribeUrl: string) {
  const envelope: Record<string, unknown> = {
    Type: 'SubscriptionConfirmation',
    Message: 'You have chosen to subscribe to the topic.',
    MessageId: 'sns-confirmation-1',
    SubscribeURL: subscribeUrl,
    Timestamp: '2026-12-17T00:00:01.000Z',
    Token: 'test-confirmation-token',
    TopicArn: topicArn,
    SignatureVersion: '2',
    SigningCertURL: 'https://sns.ap-northeast-1.amazonaws.com/SimpleNotificationService-test.pem',
  };
  const canonical = ['Message', 'MessageId', 'SubscribeURL', 'Timestamp', 'Token', 'TopicArn', 'Type']
    .map((field) => `${field}\n${envelope[field]}\n`).join('');
  envelope.Signature = crypto.sign('RSA-SHA256', Buffer.from(canonical), keyPair.privateKey).toString('base64');
  return JSON.stringify(envelope);
}

function mockAdmin() {
  const admin = {
    from(table: string) {
      let update: unknown;
      const chain = {
        select() { return chain; },
        eq() { return chain; },
        maybeSingle: async () => ({ data: emailMessage, error: null }),
        insert(value: unknown) { mocks.operations.push({ table, kind: 'insert', value }); return Promise.resolve({ error: null }); },
        update(value: unknown) { update = value; mocks.operations.push({ table, kind: 'update', value }); return { eq: async () => ({ error: null }) }; },
      };
      return chain;
    },
    rpc(name: string, args: unknown) { mocks.operations.push({ table: name, kind: 'rpc', value: args }); return Promise.resolve({ data: null, error: null }); },
  };
  return { admin };
}

describe('Amazon SES SNS delivery feedback', () => {
  beforeEach(() => {
    vi.stubEnv('AWS_REGION', 'ap-northeast-1');
    vi.stubEnv('SES_SNS_TOPIC_ARN', topicArn);
    mocks.operations.length = 0;
    const fake = mockAdmin();
    mocks.createAdminClient.mockReturnValue(fake.admin);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(publicKey, { status: 200 })));
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

  it('verifies SNS and records SES delivery as delivered', async () => {
    const payload = makeEnvelope({
      eventType: 'Delivery', mail: { messageId: 'ses-message-1', destination: ['runner@example.test'] },
      delivery: { timestamp: '2026-12-17T00:00:02.000Z', recipients: ['runner@example.test'] },
    });
    const result = await processSesSnsWebhook(payload);
    expect(result.updated).toBe(true);
    expect(mocks.operations.find(({ table, kind }) => table === 'email_messages' && kind === 'update')?.value).toMatchObject({ status: 'delivered', delivered_at: '2026-12-17T00:00:02.000Z' });
    expect(mocks.operations.find(({ table, kind }) => table === 'email_delivery_logs' && kind === 'insert')?.value).toMatchObject({ event_type: 'delivered', provider_message_id: 'ses-message-1' });
  });

  it('rejects a validly signed event from a different SNS topic', async () => {
    const payload = makeEnvelope({ eventType: 'Delivery', mail: { messageId: 'ses-message-1', destination: ['runner@example.test'] } }, {
      TopicArn: 'arn:aws:sns:ap-northeast-1:111122223333:unexpected-topic',
    });
    await expect(processSesSnsWebhook(payload)).rejects.toThrow('Invalid SNS notification envelope');
  });

  it('confirms a valid SNS subscription only through the configured regional SNS endpoint', async () => {
    const subscribeUrl = 'https://sns.ap-northeast-1.amazonaws.com/?Action=ConfirmSubscription&TopicArn=arn%3Aaws%3Asns%3Aap-northeast-1%3A111122223333%3Aracedeck-ses-events&Token=test-confirmation-token';
    const fetchMock = vi.fn().mockResolvedValue(new Response('', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await processSesSnsWebhook(makeSubscriptionConfirmation(subscribeUrl));

    expect(result).toMatchObject({ subscriptionConfirmed: true, updated: false });
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(subscribeUrl);
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ method: 'GET', redirect: 'error' });
  });

  it('records a permanent bounce and suppresses future messages to that address', async () => {
    const payload = makeEnvelope({
      eventType: 'Bounce', mail: { messageId: 'ses-message-1', destination: ['runner@example.test'] },
      bounce: { timestamp: '2026-12-17T00:00:02.000Z', bounceType: 'Permanent', bouncedRecipients: [{ emailAddress: 'runner@example.test' }] },
    });
    await processSesSnsWebhook(payload);
    expect(mocks.operations.find(({ table, kind }) => table === 'email_messages' && kind === 'update')?.value).toMatchObject({ status: 'bounced' });
    expect(mocks.operations.find(({ table, kind }) => table === 'suppress_email_address' && kind === 'rpc')?.value).toMatchObject({ p_reason: 'permanent_bounce', p_email: 'runner@example.test' });
  });

  it('records a complaint and suppresses future messages to that address', async () => {
    const payload = makeEnvelope({
      eventType: 'Complaint', mail: { messageId: 'ses-message-1', destination: ['runner@example.test'] },
      complaint: { timestamp: '2026-12-17T00:00:03.000Z', complainedRecipients: [{ emailAddress: 'runner@example.test' }] },
    });
    await processSesSnsWebhook(payload);
    expect(mocks.operations.find(({ table, kind }) => table === 'email_messages' && kind === 'update')?.value).toMatchObject({ status: 'complained' });
    expect(mocks.operations.find(({ table, kind }) => table === 'email_delivery_logs' && kind === 'insert')?.value).toMatchObject({ event_type: 'complained' });
    expect(mocks.operations.find(({ table, kind }) => table === 'suppress_email_address' && kind === 'rpc')?.value).toMatchObject({ p_reason: 'complaint', p_email: 'runner@example.test' });
  });
});
