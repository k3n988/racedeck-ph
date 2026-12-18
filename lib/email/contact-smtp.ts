import 'server-only';

import net from 'node:net';
import tls from 'node:tls';

type SmtpSocket = net.Socket | tls.TLSSocket;

class SmtpConnection {
  private lineBuffer = '';
  private responseLines: string[] = [];
  private completedResponses: string[] = [];
  private pending: { resolve: (response: string) => void; reject: (error: Error) => void } | null = null;
  private socket: SmtpSocket;

  constructor(socket: SmtpSocket) {
    this.socket = socket;
    this.attach(socket);
  }

  private readonly onData = (chunk: Buffer) => {
    this.lineBuffer += chunk.toString('utf8');
    const lines = this.lineBuffer.split('\r\n');
    this.lineBuffer = lines.pop() ?? '';
    for (const line of lines) {
      this.responseLines.push(line);
      if (/^\d{3} /.test(line)) {
        this.completedResponses.push(this.responseLines.join('\n'));
        this.responseLines = [];
      }
    }
    if (this.pending && this.completedResponses.length) {
      const { resolve } = this.pending;
      this.pending = null;
      resolve(this.completedResponses.shift()!);
    }
  };

  private readonly onFailure = (error: Error) => {
    if (this.pending) {
      const { reject } = this.pending;
      this.pending = null;
      reject(error);
    }
  };

  private attach(socket: SmtpSocket) {
    socket.setTimeout(20_000);
    socket.on('data', this.onData);
    socket.on('error', this.onFailure);
    socket.on('timeout', () => this.onFailure(new Error('SMTP connection timed out')));
    socket.on('close', () => this.onFailure(new Error('SMTP connection closed')));
  }

  response(): Promise<string> {
    const completed = this.completedResponses.shift();
    if (completed) return Promise.resolve(completed);
    return new Promise((resolve, reject) => {
      this.pending = { resolve, reject };
    });
  }

  async command(command: string, accepted: number[]): Promise<string> {
    const responsePromise = this.response();
    this.socket.write(`${command}\r\n`);
    return this.expect(await responsePromise, accepted);
  }

  async expect(response: string, accepted: number[]): Promise<string> {
    const code = Number(response.slice(0, 3));
    if (!accepted.includes(code)) throw new Error(`SMTP server returned ${code || 'an invalid response'}`);
    return response;
  }

  async startTls(host: string): Promise<void> {
    const plainSocket = this.socket;
    plainSocket.removeListener('data', this.onData);
    plainSocket.removeListener('error', this.onFailure);
    plainSocket.removeAllListeners('timeout');
    plainSocket.removeAllListeners('close');
    const secureSocket = tls.connect({ socket: plainSocket, servername: host });
    await new Promise<void>((resolve, reject) => {
      secureSocket.once('secureConnect', resolve);
      secureSocket.once('error', reject);
    });
    this.socket = secureSocket;
    this.lineBuffer = '';
    this.responseLines = [];
    this.completedResponses = [];
    this.attach(secureSocket);
  }

  close() {
    this.socket.end();
  }
}

function requiredEnvironment(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

function emailHeader(value: string): string {
  return value.replace(/[\r\n]/g, '');
}

type SmtpTransport = { host: string; port: number; username: string; password: string; from: string; secure: boolean };
type OutboundEmail = { to: string; replyTo?: string; subject: string; text: string; html?: string; attachments?: Array<{ filename: string; content: string; content_id?: string }> };

function encodeBase64(value: string): string {
  return Buffer.from(value, 'utf8').toString('base64').match(/.{1,76}/g)?.join('\r\n') ?? '';
}

function mimePart(contentType: string, body: string): string {
  return [`Content-Type: ${contentType}; charset=UTF-8`, 'Content-Transfer-Encoding: base64', '', encodeBase64(body)].join('\r\n');
}

async function sendSmtpEmail(transport: SmtpTransport, input: OutboundEmail): Promise<string> {
  const { host, port, username, password, secure } = transport;
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid SMTP_PORT');

  const socket = secure
    ? tls.connect({ host, port, servername: host })
    : net.connect({ host, port });
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.destroy();
      reject(new Error('SMTP connection timed out'));
    }, 20_000);
    socket.once(secure ? 'secureConnect' : 'connect', () => {
      clearTimeout(timeout);
      resolve();
    });
    socket.once('error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });
  });

  const connection = new SmtpConnection(socket);
  try {
    await connection.expect(await connection.response(), [220]);
    await connection.command('EHLO racedeck.ph', [250]);
    if (!secure) {
      await connection.command('STARTTLS', [220]);
      await connection.startTls(host);
      await connection.command('EHLO racedeck.ph', [250]);
    }
    await connection.command('AUTH LOGIN', [334]);
    await connection.command(Buffer.from(username).toString('base64'), [334]);
    await connection.command(Buffer.from(password).toString('base64'), [235]);
    await connection.command(`MAIL FROM:<${emailHeader(transport.from)}>`, [250]);
    await connection.command(`RCPT TO:<${emailHeader(input.to)}>`, [250, 251]);
    await connection.command('DATA', [354]);

    const encodedSubject = Buffer.from(input.subject, 'utf8').toString('base64');
    const boundary = `rd_${crypto.randomUUID().replace(/-/g, '')}`;
    const inlineAttachments = (input.attachments ?? []).filter((attachment) => attachment.content_id);
    const regularAttachments = (input.attachments ?? []).filter((attachment) => !attachment.content_id);
    let contentType = 'text/plain; charset=UTF-8';
    let body = encodeBase64(input.text);
    if (input.html) {
      const altBoundary = `${boundary}_alt`;
      contentType = `multipart/alternative; boundary="${altBoundary}"`;
      body = [
        `--${altBoundary}`, mimePart('text/plain', input.text),
        `--${altBoundary}`, mimePart('text/html', input.html),
        `--${altBoundary}--`,
      ].join('\r\n');
    }
    if (inlineAttachments.length) {
      const relatedBoundary = `${boundary}_rel`;
      body = [
        `--${relatedBoundary}`, `Content-Type: ${contentType}`, '', body,
        ...inlineAttachments.flatMap((attachment) => [
          `--${relatedBoundary}`, `Content-Type: image/png; name="${emailHeader(attachment.filename)}"`, 'Content-Transfer-Encoding: base64', `Content-ID: <${emailHeader(attachment.content_id!)}>`, `Content-Disposition: inline; filename="${emailHeader(attachment.filename)}"`, '', attachment.content.match(/.{1,76}/g)?.join('\r\n') ?? '',
        ]),
        `--${relatedBoundary}--`,
      ].join('\r\n');
      contentType = `multipart/related; boundary="${relatedBoundary}"`;
    }
    if (regularAttachments.length) {
      const mixedBoundary = `${boundary}_mix`;
      body = [
        `--${mixedBoundary}`, `Content-Type: ${contentType}`, '', body,
        ...regularAttachments.flatMap((attachment) => [
          `--${mixedBoundary}`, `Content-Type: application/pdf; name="${emailHeader(attachment.filename)}"`, 'Content-Transfer-Encoding: base64', `Content-Disposition: attachment; filename="${emailHeader(attachment.filename)}"`, '', attachment.content.match(/.{1,76}/g)?.join('\r\n') ?? '',
        ]),
        `--${mixedBoundary}--`,
      ].join('\r\n');
      contentType = `multipart/mixed; boundary="${mixedBoundary}"`;
    }
    const headers = [
      `From: RaceDeck PH <${emailHeader(transport.from)}>`,
      `To: ${emailHeader(input.to)}`,
      ...(input.replyTo ? [`Reply-To: ${emailHeader(input.replyTo)}`] : []),
      ...(input.replyTo ? [`Reply-To: ${emailHeader(input.replyTo)}`] : []),
      `Subject: =?UTF-8?B?${encodedSubject}?=`,
      'MIME-Version: 1.0',
      `Content-Type: ${contentType}`,
      '',
      body,
      '.',
      '',
    ];
    const message = headers.join('\r\n');
    return await connection.command(message, [250]);
  } finally {
    connection.close();
  }
}

export async function sendContactEmail(input: { replyTo: string; subject: string; text: string }): Promise<void> {
  await sendSmtpEmail({
    host: requiredEnvironment('SMTP_HOST'),
    port: Number(requiredEnvironment('SMTP_PORT')),
    username: requiredEnvironment('SMTP_USER'),
    password: requiredEnvironment('SMTP_PASS'),
    from: requiredEnvironment('SMTP_USER'),
    secure: process.env.SMTP_SECURE?.trim().toLowerCase() === 'true',
  }, { to: requiredEnvironment('CONTACT_EMAIL'), ...input });
}

