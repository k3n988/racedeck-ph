import { createHmac } from 'node:crypto';

export const REGISTRATION_CHECKOUT_LIMITS = {
  perEvent: { requests: 20, windowSeconds: 900 },
  perClient: { requests: 60, windowSeconds: 3600 },
} as const;

/** Returns only an IP supplied by Vercel in production; forwarding headers are client-controlled elsewhere. */
export function getTrustedCheckoutClientIp(request: Request): string | null {
  const vercelIp = request.headers.get('x-vercel-forwarded-for')?.trim();
  if (vercelIp && vercelIp.length <= 128) return vercelIp;
  // Isolated QA runs use a production Next.js build but never sit behind
  // Vercel's edge proxy, so they need the same deterministic local fallback
  // as development. Require both configured and incoming URLs to be loopback
  // so a mis-set QA flag cannot trust spoofable forwarding headers in prod.
  const isLoopback = (hostname: string) => ['127.0.0.1', 'localhost', '[::1]'].includes(hostname);
  let isLoopbackQaRuntime = false;
  if (process.env.RACEDECK_QA_MODE === '1') {
    try {
      const configuredSite = new URL(process.env.NEXT_PUBLIC_SITE_URL ?? '');
      const requestUrl = new URL(request.url);
      isLoopbackQaRuntime = configuredSite.protocol === 'http:' && isLoopback(configuredSite.hostname) && requestUrl.protocol === 'http:' && isLoopback(requestUrl.hostname);
    } catch {
      isLoopbackQaRuntime = false;
    }
  }
  if (process.env.NODE_ENV !== 'production' || isLoopbackQaRuntime) {
    const localIp = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip')?.trim();
    if (localIp && localIp.length <= 128) return localIp;
    return 'local-development-client';
  }
  return null;
}

export function createCheckoutClientKey(ip: string, secret: string): string {
  return createHmac('sha256', secret).update(ip).digest('hex');
}

export async function readJsonRequestBody(request: Request, maxBytes: number): Promise<{ value: unknown; tooLarge: boolean }> {
  const declaredLength = Number(request.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) return { value: null, tooLarge: true };
  if (!request.body) return { value: null, tooLarge: false };
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return { value: null, tooLarge: true };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return { value: JSON.parse(new TextDecoder().decode(bytes)) as unknown, tooLarge: false }; }
  catch { return { value: null, tooLarge: false }; }
}
