import { describe, expect, it } from 'vitest';
import { readCertificateLayout, writeCertificateLayout } from './layout';

describe('certificate layout element formatting', () => {
  it('persists up to five signer names, titles, and signature URLs', () => {
    const source = writeCertificateLayout([], {
      ...readCertificateLayout([]),
      signatories: Array.from({ length: 5 }, (_, index) => ({
        id: `signer-${index + 1}`,
        name: `Signer ${index + 1}`,
        position: `Position ${index + 1}`,
        signature_image_reference: `https://assets.racedeck.com/signature-${index + 1}.png`,
      })),
    });

    expect(readCertificateLayout(source).signatories).toHaveLength(5);
    expect(readCertificateLayout(source).signatories[4]).toEqual({
      id: 'signer-5', name: 'Signer 5', position: 'Position 5', signature_image_reference: 'https://assets.racedeck.com/signature-5.png',
    });
  });

  it('preserves a blank signatory draft so the editor can add and fill it', () => {
    const source = writeCertificateLayout([], {
      ...readCertificateLayout([]),
      signatories: [{ id: 'new-signer', name: '', position: '', signature_image_reference: null }],
    });

    expect(readCertificateLayout(source).signatories).toEqual([
      { id: 'new-signer', name: '', position: '', signature_image_reference: null },
    ]);
  });

  it('preserves the editable participant-name preview label', () => {
    const source = writeCertificateLayout([], {
      ...readCertificateLayout([]),
      content_overrides: { participantName: 'Sample Runner' },
    });

    expect(readCertificateLayout(source).content_overrides.participantName).toBe('Sample Runner');
  });

  it('round-trips typography, size, crop, layer, and lock settings in the existing layout object', () => {
    const source = [{ key: 'existing-artwork', reference: 'https://example.test/logo.png' }];
    const current = readCertificateLayout(source);
    const saved = writeCertificateLayout(source, {
      ...current,
      element_properties: {
        certificateTitle: {
          fontFamily: 'Georgia', fontSize: 34, fontWeight: 'bold', fontStyle: 'italic', textDecoration: 'underline',
          color: '#AABBCC', textAlign: 'left', letterSpacing: 1.5, lineHeight: 1.4, width: 74, height: 12,
          rotation: 8, opacity: 90, layerOrder: 6, locked: true, lockAspectRatio: false, cropX: 40, cropY: 60, cropZoom: 1.5,
        },
      },
    });
    const restored = readCertificateLayout(saved);

    expect(saved).toContainEqual(source[0]);
    expect(restored.element_properties.certificateTitle).toMatchObject({
      fontFamily: 'Georgia', fontSize: 34, fontWeight: 'bold', fontStyle: 'italic', textDecoration: 'underline',
      color: '#AABBCC', textAlign: 'left', letterSpacing: 1.5, lineHeight: 1.4, width: 74, height: 12,
      rotation: 8, opacity: 90, layerOrder: 6, locked: true, lockAspectRatio: false, cropX: 40, cropY: 60, cropZoom: 1.5,
    });
  });

  it('reads legacy layouts with formatting defaults and clamps invalid saved values', () => {
    const legacy = [{ key: 'racedeck_certificate_layout', element_positions: { certificateTitle: { x: 45, y: 40 } } }];
    expect(readCertificateLayout(legacy).element_positions.certificateTitle).toEqual({ x: 45, y: 40 });

    const saved = writeCertificateLayout(legacy, {
      ...readCertificateLayout(legacy),
      element_properties: { certificateTitle: { fontSize: 900, opacity: -8, width: 0, color: 'red' } },
    });
    expect(readCertificateLayout(saved).element_properties.certificateTitle).toMatchObject({ fontSize: 96, opacity: 0, width: 5, color: '#071B41' });
  });
});
