import React from 'react';
import { pdf } from '@react-pdf/renderer';
import QRCode from 'qrcode';
import { describe, expect, it } from 'vitest';
import { RegistrationTicketTemplate } from '@/lib/invoices/registration-ticket-template';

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
  });
});
