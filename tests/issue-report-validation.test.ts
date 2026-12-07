import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createIssueSchema, detectedImageMime, isReopenAllowed, sanitizeDiagnostics } from '@/lib/issues/issue-validation';

const validReport = {
  category: 'registration', impact: 'minor', title: 'Registration page is stuck',
  description: 'The registration page stops after I choose a category.',
  idempotency_key: 'b2d0cc8f-4de2-4693-b995-9d6dedf5c010',
};

describe('organizer issue report validation', () => {
  it('enforces title and description bounds and enum values', () => {
    expect(createIssueSchema.safeParse({ ...validReport, title: 'Help' }).success).toBe(false);
    expect(createIssueSchema.safeParse({ ...validReport, title: 'x'.repeat(81) }).success).toBe(false);
    expect(createIssueSchema.safeParse({ ...validReport, description: 'Too short' }).success).toBe(false);
    expect(createIssueSchema.safeParse({ ...validReport, description: 'x'.repeat(5001) }).success).toBe(false);
    expect(createIssueSchema.safeParse({ ...validReport, category: 'unknown' }).success).toBe(false);
    expect(createIssueSchema.safeParse({ ...validReport, impact: 'critical' }).success).toBe(false);
  });

  it('ignores client-supplied reply emails and keeps submitted text as plain text', () => {
    expect(createIssueSchema.parse({ ...validReport, contact_email: 'spoof@example.com' })).not.toHaveProperty('contact_email');
    const text = 'Please review <script>alert(1)</script> literally.';
    const parsed = createIssueSchema.parse({ ...validReport, description: text });
    expect(parsed.description).toBe(text);
  });

  it('ignores client-supplied organizer IDs and strips diagnostics to the whitelist', () => {
    const parsed = createIssueSchema.parse({ ...validReport, organizer_id: 'b2d0cc8f-4de2-4693-b995-9d6dedf5c011', diagnostics: { pageUrl: '/organizer/reports?token=secret', userAgent: 'Test', capturedAt: '2026-12-06T13:13:00.000Z', cookies: 'secret', authToken: 'secret' } });
    expect('organizer_id' in parsed).toBe(false);
    expect(sanitizeDiagnostics(parsed.diagnostics)).toEqual({ pageUrl: '/organizer/reports', userAgent: 'Test', capturedAt: '2026-12-06T13:13:00.000Z' });
  });

  it('applies the 14-day reopen window', () => {
    const now = Date.UTC(2026, 11, 6);
    expect(isReopenAllowed(new Date(now - 14 * 86400000).toISOString(), now)).toBe(true);
    expect(isReopenAllowed(new Date(now - 14 * 86400000 - 1).toISOString(), now)).toBe(false);
  });

  it('accepts only supported image signatures, regardless of filename extension', () => {
    expect(detectedImageMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('image/png');
    expect(detectedImageMime(new Uint8Array([0xff, 0xd8, 0xff, 0x00]))).toBe('image/jpeg');
    expect(detectedImageMime(new Uint8Array([0x52,0x49,0x46,0x46,0,0,0,0,0x57,0x45,0x42,0x50]))).toBe('image/webp');
    expect(detectedImageMime(new Uint8Array([0x4d,0x5a,0x00,0x00]))).toBeNull();
  });

  it('keeps rate limits, ticket idempotency, and ownership policies in the migration', () => {
    const migration = readFileSync('supabase/migrations/20261206123356_organizer_issue_tickets.sql', 'utf8');
    expect(migration).toContain("recent_hour >= 5 or recent_day >= 20");
    expect(migration).toContain('issue_reports_organizer_idempotency_unique');
    expect(migration).toContain('issue_reports_organizer_read');
    expect(migration).toContain('issue_report_messages_organizer_insert');
    expect(migration).toContain('issue_attachments_read');
    expect(migration).toContain('ISSUE_REPORT_ATTACHMENT_LIMIT');
    expect(migration).toContain('issue_report_attachment_idempotency_unique');
    expect(migration).toContain("'capturedAt'");
    expect(migration).toContain("public = false");
    const createRoute = readFileSync('app/api/organizer/issues/route.ts', 'utf8');
    expect(createRoute).toContain(".eq('organizer_id', organizationId)");
    expect(createRoute).toContain(".eq('organization_id', organizationId)");
    expect(createRoute).toContain("status: 429");
    expect(createRoute).toContain('contact_email: contactEmail');
    expect(createRoute).not.toContain('contact_email: input.contact_email');
  });
});
