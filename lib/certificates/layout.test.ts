import { describe, expect, it } from 'vitest';
import { CERTIFICATE_LOGO_SIZE, CERTIFICATE_NAME_FONT_SIZE, fitParticipantNameFontSize, getCertificateElementPosition, getDefaultCertificateElementProperty, readCertificateLayout, writeCertificateLayout } from './layout';

describe('certificate layout element formatting', () => {
  it('provides the updated default template typography and vertical hierarchy', () => {
    const layout = readCertificateLayout([]);
    expect(getDefaultCertificateElementProperty('eventName')).toMatchObject({ fontFamily: 'Inter', fontSize: 15, fontWeight: 'semibold', color: '#C2410C', letterSpacing: 2 });
    expect(getDefaultCertificateElementProperty('certificateTitle')).toMatchObject({ fontFamily: 'Playfair Display', fontSize: 36, fontWeight: 'bold', color: '#0B1935' });
    expect(getDefaultCertificateElementProperty('participantName')).toMatchObject({ fontFamily: 'Playfair Display', fontSize: 44, fontWeight: 'bold' });
    expect(getCertificateElementPosition(layout, 'eventName').y).toBe(24);
    expect(getCertificateElementPosition(layout, 'participantName').y).toBe(55);
    expect(getCertificateElementPosition(layout, 'verificationFooter').y).toBe(96);
  });

  it('places independent contained logos in 100 by 80 reference boxes with equal edge padding', () => {
    expect(CERTIFICATE_LOGO_SIZE.width * 860 / 100).toBeCloseTo(100);
    expect(CERTIFICATE_LOGO_SIZE.height * (860 / 1.414) / 100).toBeCloseTo(80);
    expect(getCertificateElementPosition(readCertificateLayout([]), 'eventLogo').x * 860 / 100 - 50).toBeCloseTo(28);
    expect(860 - getCertificateElementPosition(readCertificateLayout([]), 'organizerLogo').x * 860 / 100 - 50).toBeCloseTo(28);
    expect(getCertificateElementPosition(readCertificateLayout([]), 'eventLogo').y * (860 / 1.414) / 100 - 40).toBeCloseTo(28);
    expect(getCertificateElementPosition(readCertificateLayout([]), 'organizerLogo').y * (860 / 1.414) / 100 - 40).toBeCloseTo(28);
    expect(getDefaultCertificateElementProperty('eventLogo').lockAspectRatio).toBe(true);

    const legacy = writeCertificateLayout([], {
      ...readCertificateLayout([]),
      element_positions: {
        ...readCertificateLayout([]).element_positions,
        eventLogo: { x: (28 + 40) / 860 * 100, y: (28 + 30) / (860 / 1.414) * 100 },
        organizerLogo: { x: (860 - 28 - 40) / 860 * 100, y: (28 + 30) / (860 / 1.414) * 100 },
      },
      element_properties: { eventLogo: { width: 80 / 860 * 100, height: 60 / (860 / 1.414) * 100 } },
    });
    expect(readCertificateLayout(legacy).element_positions).toMatchObject(readCertificateLayout([]).element_positions);
    expect(readCertificateLayout(legacy).element_properties.eventLogo).toMatchObject(CERTIFICATE_LOGO_SIZE);
  });

  it('fits long participant names while preserving custom smaller type', () => {
    expect(fitParticipantNameFontSize('Sample Participant Name', CERTIFICATE_NAME_FONT_SIZE)).toBe(CERTIFICATE_NAME_FONT_SIZE);
    expect(fitParticipantNameFontSize('A Very Long Participant Name With Several More Words Than The Usual Certificate Name', CERTIFICATE_NAME_FONT_SIZE)).toBeLessThan(CERTIFICATE_NAME_FONT_SIZE);
    expect(fitParticipantNameFontSize('Sample Participant Name', 18)).toBe(18);
  });

  it('uses shared defaults when a saved style customizes only one property', () => {
    const layout = readCertificateLayout([{ key: 'racedeck_certificate_layout', element_properties: { eventLogo: { opacity: 80 }, participantName: { fontFamily: 'Georgia' } } }]);
    expect(layout.element_properties.eventLogo).toMatchObject(CERTIFICATE_LOGO_SIZE);
    expect(layout.element_properties.participantName?.fontSize).toBe(CERTIFICATE_NAME_FONT_SIZE);
  });

  it('keeps the custom template separate from the RaceDeck default background', () => {
    const saved = writeCertificateLayout([], { ...readCertificateLayout([]), template_mode: 'custom', background_reference: 'https://example.test/default.png', custom_template_reference: 'https://example.test/custom.png' });
    const restored = readCertificateLayout(saved);
    expect(restored.template_mode).toBe('custom');
    expect(restored.background_reference).toBe('https://example.test/default.png');
    expect(restored.custom_template_reference).toBe('https://example.test/custom.png');
  });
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

  it('preserves legacy participant-name overrides without changing their stored data', () => {
    const source = writeCertificateLayout([], {
      ...readCertificateLayout([]),
      content_overrides: { participantName: 'Sample Runner' },
    });

    expect(readCertificateLayout(source).content_overrides.participantName).toBe('Sample Runner');
  });

  it('retains original logos for non-destructive adjustment', () => {
    const source = writeCertificateLayout([], {
      ...readCertificateLayout([]),
      logo_original_references: {
        eventLogo: 'https://example.test/event-original.png',
        organizerLogo: 'https://example.test/organizer-original.png',
      },
      hidden_components: ['eventLogo'],
    });

    expect(readCertificateLayout(source).logo_original_references).toEqual({
      eventLogo: 'https://example.test/event-original.png',
      organizerLogo: 'https://example.test/organizer-original.png',
    });
    expect(readCertificateLayout(source).hidden_components).toContain('eventLogo');
  });

  it('preserves saved logo positions, sizes, and legacy crop metadata', () => {
    const source = writeCertificateLayout([], {
      ...readCertificateLayout([]),
      element_positions: { ...readCertificateLayout([]).element_positions, eventLogo: { x: 22, y: 12 }, organizerLogo: { x: 77, y: 13 } },
      element_properties: {
        eventLogo: { width: 22, height: 11, cropX: 38, cropY: 61, cropZoom: 1.4 },
        organizerLogo: { width: 13, height: 10, cropX: 50, cropY: 50, cropZoom: 1 },
      },
    });
    const restored = readCertificateLayout(source);
    expect(restored.element_positions.eventLogo).toEqual({ x: 22, y: 12 });
    expect(restored.element_positions.organizerLogo).toEqual({ x: 77, y: 13 });
    expect(restored.element_properties.eventLogo).toMatchObject({ width: 22, height: 11, cropX: 38, cropY: 61, cropZoom: 1.4 });
    expect(restored.element_properties.organizerLogo).toMatchObject({ width: 13, height: 10 });
  });

  it.each([
    ['eventLogo', 'circle'], ['eventLogo', 'square'], ['eventLogo', 'rectangle'],
    ['organizerLogo', 'circle'], ['organizerLogo', 'square'], ['organizerLogo', 'rectangle'],
  ] as const)('stores the %s %s crop independently', (logo, shape) => {
    const eventShape = logo === 'eventLogo' ? shape : 'square';
    const organizerShape = logo === 'organizerLogo' ? shape : 'circle';
    const source = writeCertificateLayout([], {
      ...readCertificateLayout([]),
      element_properties: {
        eventLogo: { logoCropShape: eventShape, cropX: 22, cropY: 68, cropZoom: 1.7 },
        organizerLogo: { logoCropShape: organizerShape, cropX: 73, cropY: 31, cropZoom: 2.2 },
      },
    });
    const restored = readCertificateLayout(source);
    expect(restored.element_properties.eventLogo).toMatchObject({ logoCropShape: eventShape, cropX: 22, cropY: 68, cropZoom: 1.7 });
    expect(restored.element_properties.organizerLogo).toMatchObject({ logoCropShape: organizerShape, cropX: 73, cropY: 31, cropZoom: 2.2 });
  });

  it('persists per-signatory name and title formatting', () => {
    const source = writeCertificateLayout([], {
      ...readCertificateLayout([]),
      signatories: [{
        id: 'signer-1', name: 'Jordan Runner', position: 'Race Director', signature_image_reference: null,
        name_style: { fontFamily: 'Georgia', fontSize: 18, fontWeight: 'bold', color: '#123456', textAlign: 'center' },
        position_style: { fontFamily: 'Arial', fontSize: 13, fontStyle: 'italic', textDecoration: 'underline', color: '#654321' },
      }],
    });

    expect(readCertificateLayout(source).signatories[0]).toMatchObject({
      name_style: { fontFamily: 'Georgia', fontSize: 18, fontWeight: 'bold', color: '#123456', textAlign: 'center' },
      position_style: { fontFamily: 'Arial', fontSize: 13, fontStyle: 'italic', textDecoration: 'underline', color: '#654321' },
    });
  });

  it('preserves the additional certificate fonts for text and signatories', () => {
    const source = writeCertificateLayout([], {
      ...readCertificateLayout([]),
      element_properties: { certificateTitle: { fontFamily: 'Geist Sans' } },
      signatories: [{ id: 'signer-1', name: 'Jordan Runner', position: 'Race Director', signature_image_reference: null,
        name_style: { fontFamily: 'Geist Mono' } }],
    });
    const restored = readCertificateLayout(source);
    expect(restored.element_properties.certificateTitle?.fontFamily).toBe('Geist Sans');
    expect(restored.signatories[0].name_style?.fontFamily).toBe('Geist Mono');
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
    expect(readCertificateLayout(saved).element_properties.certificateTitle).toMatchObject({ fontSize: 96, opacity: 0, width: 5, color: '#0B1935' });
  });
});
