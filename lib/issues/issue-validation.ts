import { z } from 'zod';

export const issueCategories = ['registration', 'payments', 'event_setup', 'reports_data', 'account', 'other'] as const;
export const issueImpacts = ['minor', 'blocking', 'urgent'] as const;
export const issueStatuses = ['open', 'in_review', 'waiting_on_organizer', 'resolved'] as const;
export const issuePriorities = ['low', 'normal', 'high', 'urgent'] as const;

const diagnosticsKeys = ['pageUrl', 'userAgent', 'viewport', 'timezone', 'capturedAt', 'appVersion', 'eventId'] as const;
export const diagnosticsSchema = z.object({
  pageUrl: z.string().max(256).optional(),
  userAgent: z.string().max(500).optional(),
  viewport: z.string().max(80).optional(),
  timezone: z.string().max(80).optional(),
  capturedAt: z.string().datetime().max(40).optional(),
  appVersion: z.string().max(80).optional(),
  eventId: z.string().uuid().nullable().optional(),
});

export function sanitizeDiagnostics(value: unknown) {
  const parsed = diagnosticsSchema.safeParse(value);
  if (!parsed.success) return null;
  const safe = { ...parsed.data };
  if (safe.pageUrl && safe.pageUrl !== 'Unknown') {
    try {
      const url = new URL(safe.pageUrl, 'https://racedeck.invalid');
      safe.pageUrl = url.pathname.slice(0, 256);
    } catch {
      safe.pageUrl = safe.pageUrl.split(/[?#]/, 1)[0].slice(0, 256);
    }
  }
  return Object.fromEntries(diagnosticsKeys.flatMap((key) => safe[key] === undefined ? [] : [[key, safe[key]]])) as z.infer<typeof diagnosticsSchema>;
}

export const createIssueSchema = z.object({
  event_id: z.string().uuid().nullable().optional(),
  category: z.enum(issueCategories),
  impact: z.enum(issueImpacts).default('minor'),
  title: z.string().trim().min(5).max(80),
  description: z.string().trim().min(20).max(5000),
  diagnostics: diagnosticsSchema.nullable().optional(),
  idempotency_key: z.string().uuid(),
});

export const organizerMessageSchema = z.object({ body: z.string().trim().min(1).max(5000), idempotency_key: z.string().uuid() }).strict();
export const adminMessageSchema = organizerMessageSchema.extend({ status: z.enum(['in_review', 'waiting_on_organizer']).default('in_review') }).strict();

export function isReopenAllowed(resolvedAt: string | null, now = Date.now()) {
  return !!resolvedAt && now - Date.parse(resolvedAt) <= 14 * 24 * 60 * 60 * 1000;
}

export function detectedImageMime(bytes: Uint8Array): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return 'image/png';
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 12 && String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) === 'RIFF' && String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]) === 'WEBP') return 'image/webp';
  return null;
}

export function attachmentExtension(mime: 'image/png' | 'image/jpeg' | 'image/webp') {
  return mime === 'image/jpeg' ? 'jpg' : mime === 'image/png' ? 'png' : 'webp';
}
