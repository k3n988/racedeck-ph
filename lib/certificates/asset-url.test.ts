import { describe, expect, it } from 'vitest';
import { isSafeCertificateOriginalReference } from './asset-url';

describe('private certificate logo originals', () => {
  const organizationId = '11111111-1111-4111-8111-111111111111';
  const eventId = '22222222-2222-4222-8222-222222222222';
  const reference = `certificate-original:${organizationId}/${eventId}/certificate_original-33333333-3333-4333-8333-333333333333.png`;

  it('accepts an original only for the authorized organization and event', () => {
    expect(isSafeCertificateOriginalReference(reference, organizationId, eventId)).toBe(true);
    expect(isSafeCertificateOriginalReference(reference, organizationId, 'other-event')).toBe(false);
    expect(isSafeCertificateOriginalReference(reference, 'other-organization', eventId)).toBe(false);
  });

  it('rejects path traversal and public URLs as private references', () => {
    expect(isSafeCertificateOriginalReference(`certificate-original:${organizationId}/${eventId}/../other.png`, organizationId, eventId)).toBe(false);
    expect(isSafeCertificateOriginalReference('https://example.com/logo.png', organizationId, eventId)).toBe(false);
  });
});
