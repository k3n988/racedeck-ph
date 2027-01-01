import React from 'react';
import { Image as PdfImage, pdf } from '@react-pdf/renderer';
import QRCode from 'qrcode';
import { describe, expect, it } from 'vitest';
import { RegistrationTicketTemplate } from '@/lib/invoices/registration-ticket-template';
import { getRaceDeckLogoDataUri } from '@/lib/branding/racedeck-logo';

function ticketText(node: React.ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(ticketText).join(' ');
  if (!React.isValidElement(node)) return '';
  return ticketText((node.props as { children?: React.ReactNode }).children);
}

function findTicketText(node: React.ReactNode, text: string): React.ReactElement | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findTicketText(child, text);
      if (found) return found;
    }
    return null;
  }
  if (!React.isValidElement(node)) return null;
  const children = (node.props as { children?: React.ReactNode }).children;
  if (ticketText(children).trim() === text) return node;
  return findTicketText(children, text);
}

function findPdfImage(node: React.ReactNode, src: string): React.ReactElement | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findPdfImage(child, src);
      if (found) return found;
    }
    return null;
  }
  if (!React.isValidElement(node)) return null;
  if (node.type === PdfImage && (node.props as { src?: string }).src === src) return node;
  return findPdfImage((node.props as { children?: React.ReactNode }).children, src);
}

describe('registration ticket PDF', () => {
  it('renders a compact landscape ticket with participant details and a private QR payload', async () => {
    const qr = await QRCode.toDataURL(JSON.stringify({ registration_id: 'opaque-registration-id', token: 'signed-token' }));
    const document = <RegistrationTicketTemplate data={{
      event: 'City Run', eventDate: 'March 15, 2027', venue: 'City Park', participant: 'Alex Runner',
      registration: 'REG-2026-123456', category: '5K', bibNumber: 'B-204', qr, status: 'CONFIRMED',
    }} />;
    const rendered = await pdf(document).toBlob();
    expect(rendered.type).toBe('application/pdf');
    expect(rendered.size).toBeGreaterThan(1000);
    const pdfSource = Buffer.from(await rendered.arrayBuffer()).toString('latin1');
    expect((pdfSource.match(/\/Type\s*\/Page\b/g) ?? [])).toHaveLength(1);
  });

  it('keeps longer event and participant details to a single PDF page', async () => {
    const qr = await QRCode.toDataURL('opaque-ticket-token');
    const rendered = await pdf(<RegistrationTicketTemplate data={{
      event: 'Community Charity Run and Family Wellness Celebration 2027',
      eventDate: 'September 19, 2027', venue: 'SM Mall of Asia Complex, Seaside Boulevard, Barangay 76, Pasay City, Metro Manila',
      participant: 'Alexandra Runner-Dela Cruz with a longer family name', registration: 'REG-2027-1234567890',
      category: 'Half Marathon Challenge', bibNumber: 'B-2027-2048', qr, status: 'CONFIRMED',
    }} />).toBlob();
    const pdfSource = Buffer.from(await rendered.arrayBuffer()).toString('latin1');
    expect((pdfSource.match(/\/Type\s*\/Page\b/g) ?? [])).toHaveLength(1);
  });

  it('embeds the official transparent landscape RaceDeck logo in the ticket footer and keeps one-page output', async () => {
    const racedeckLogo = getRaceDeckLogoDataUri();
    const qr = await QRCode.toDataURL('opaque-test-ticket-token');
    const ticket = RegistrationTicketTemplate({ data: {
      event: 'City Run', eventDate: 'March 15, 2027', venue: 'City Park', participant: 'Alex Runner',
      registration: 'REG-2026-123456', category: '5K', qr, racedeckLogo,
    } });

    expect(racedeckLogo).toMatch(/^data:image\/png;base64,/);
    expect(findPdfImage(ticket, racedeckLogo)).not.toBeNull();
    const rendered = await pdf(ticket).toBlob();
    const pdfSource = Buffer.from(await rendered.arrayBuffer()).toString('latin1');
    expect((pdfSource.match(/\/Type\s*\/Page\b/g) ?? [])).toHaveLength(1);
  });

  it('labels the ticket, uses the bib fallback, and hides an unconfigured assembly time', () => {
    const ticket = RegistrationTicketTemplate({ data: {
      event: 'City Run', eventDate: 'March 15, 2027', venue: 'City Park', participant: 'Alex Runner',
      registration: 'REG-2026-123456', category: '5K', qr: 'data:image/png;base64,AAAA',
    } });
    const text = ticketText(ticket);
    expect(text).toContain('REGISTRATION TICKET');
    expect(text).toContain('Not yet assigned');
    expect(text).toContain('Registration status Confirmed');
    expect(text).not.toContain('Assembly / start');
    expect(text).toContain('Present this QR code during race kit claiming.');
    expect(text).not.toContain('TEST PREVIEW');
    const participantName = findTicketText(ticket, 'Alex Runner');
    expect(participantName?.props.style).toEqual(expect.arrayContaining([expect.objectContaining({ fontSize: 11, fontWeight: 700 })]));
  });

  it('uses the saved event crop frame for the full-width PDF banner', () => {
    const banner = 'data:image/png;base64,AAAA';
    const ticket = RegistrationTicketTemplate({ data: {
      event: 'City Run', eventDate: 'March 15, 2027', venue: 'City Park', participant: 'Alex Runner',
      registration: 'REG-2026-123456', category: '5K', qr: 'data:image/png;base64,BBBB', banner,
      bannerPositionX: 82, bannerPositionY: 34, bannerZoom: 1.2,
    } });
    const image = findPdfImage(ticket, banner);
    const imageStyles = image?.props.style as Array<Record<string, unknown>>;
    expect(imageStyles).toEqual(expect.arrayContaining([
      expect.objectContaining({ width: '100%', height: '100%', objectFit: 'cover' }),
      expect.objectContaining({ objectPosition: '82% 34%', transformOrigin: '82% 34%', transform: 'scale(1.2768)' }),
    ]));
  });

  it('marks synthetic test tickets in amber and labels their QR as invalid for claiming', () => {
    const ticket = RegistrationTicketTemplate({ data: {
      event: 'City Run', eventDate: 'March 15, 2027', venue: 'City Park', participant: 'Preview Runner',
      registration: 'TEST-123456', category: '5K', bibNumber: 'TEST', qr: 'data:image/png;base64,AAAA',
      status: 'TEST PREVIEW - NOT VALID',
    } });
    const indicator = findTicketText(ticket, 'TEST PREVIEW — NOT VALID FOR CLAIMING');
    expect(ticketText(ticket)).toContain('Test preview — not valid');
    expect(indicator?.props.style).toMatchObject({ backgroundColor: '#fff3d6', color: '#9a4b00' });
  });
});
