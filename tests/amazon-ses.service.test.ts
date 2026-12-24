import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ send: vi.fn(), clientOptions: [] as Array<Record<string, unknown>> }));

vi.mock('@aws-sdk/client-sesv2', () => ({
  SESv2Client: class {
    constructor(options: Record<string, unknown>) { mocks.clientOptions.push(options); }
    send = mocks.send;
    destroy() {}
  },
  SendEmailCommand: class { constructor(public input: Record<string, unknown>) {} },
}));

import { sendAmazonSesEmail } from '@/lib/email/amazon-ses.service';

describe('Amazon SESv2 email transport', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.clientOptions.length = 0;
    vi.stubEnv('AWS_REGION', 'ap-northeast-1');
    vi.stubEnv('AWS_ACCESS_KEY_ID', 'test-access-key');
    vi.stubEnv('AWS_SECRET_ACCESS_KEY', 'test-secret-key');
    vi.stubEnv('SES_FROM_EMAIL', 'notifications@example.test');
    vi.stubEnv('SES_CONFIGURATION_SET', 'racedeck-transactional');
    mocks.send.mockResolvedValue({ MessageId: 'ses-message-test' });
  });

  it('uses one AWS SDK attempt, the configured sender, and raw MIME with text, HTML, and attachments', async () => {
    const result = await sendAmazonSesEmail({
      idempotencyKey: '0f3a45ba-1ac7-4270-8a65-53baf9ec6148',
      to: 'runner@example.test',
      subject: 'Registration confirmed',
      text: 'Your registration is confirmed.',
      html: '<p>Your registration is confirmed.</p>',
      attachments: [{ filename: 'ticket.pdf', content: Buffer.from('%PDF test').toString('base64') }],
    });

    expect(result).toEqual({ messageId: 'ses-message-test' });
    expect(mocks.clientOptions).toEqual([{ region: 'ap-northeast-1', maxAttempts: 1 }]);
    const command = mocks.send.mock.calls[0]?.[0] as { input: { FromEmailAddress: string; ConfigurationSetName?: string; Destination: { ToAddresses: string[] }; Content: { Raw: { Data: Uint8Array } } } };
    expect(command.input.FromEmailAddress).toBe('notifications@example.test');
    expect(command.input.ConfigurationSetName).toBe('racedeck-transactional');
    expect(command.input.Destination.ToAddresses).toEqual(['runner@example.test']);
    const mime = Buffer.from(command.input.Content.Raw.Data).toString('utf8');
    expect(mime).toContain('From: RaceDeck PH <notifications@example.test>');
    const encodedTextPart = mime.match(/Content-Type: text\/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n([^\r]+)/)?.[1];
    expect(encodedTextPart).toBe(Buffer.from('Your registration is confirmed.').toString('base64'));
    expect(mime).toContain('Content-Disposition: attachment; filename="ticket.pdf"');
    expect(mocks.send).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid recipient input before calling SES', async () => {
    await expect(sendAmazonSesEmail({ idempotencyKey: 'invalid', to: 'bad-address', subject: 'Hi', text: 'Hi', html: '<p>Hi</p>' }))
      .rejects.toThrow('Email recipient address is invalid');
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it('sends reminder content from the RaceDeck notification identity as native text/plain MIME', async () => {
    await sendAmazonSesEmail({
      idempotencyKey: 'test-event-reminder-id',
      to: 'preview@example.test',
      fromEmail: 'notifications@racedeck.e-ternalsolutions.com',
      subject: '7 Days to Go! City Run',
      text: 'Dear Alex Runner,\n\nBring your race packet.',
    });
    const command = mocks.send.mock.calls[0]?.[0] as { input: { FromEmailAddress: string; Content: { Raw: { Data: Uint8Array } } } };
    expect(command.input.FromEmailAddress).toBe('notifications@racedeck.e-ternalsolutions.com');
    const mime = Buffer.from(command.input.Content.Raw.Data).toString('utf8');
    expect(mime).toContain('From: RaceDeck PH <notifications@racedeck.e-ternalsolutions.com>');
    expect(mime).toContain('Content-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64');
    expect(mime).not.toContain('multipart/alternative');
    expect(mime).not.toContain('text/html');
    const encodedText = mime.split('\r\n\r\n').at(-1)?.trim();
    expect(encodedText).toBe(Buffer.from('Dear Alex Runner,\n\nBring your race packet.').toString('base64'));
  });
});
