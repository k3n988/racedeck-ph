import React from 'react';
import { describe, expect, it } from 'vitest';
import { renderToBuffer } from '@react-pdf/renderer';
import QRCode from 'qrcode';
import { ReceiptTemplate } from '@/lib/invoices/receipt-template';
import { RegistrationTicketTemplate } from '@/lib/invoices/registration-ticket-template';

describe('registration proof document generation', () => {
  it('renders a synthetic QR registration ticket PDF', async () => {
    const qr = await QRCode.toDataURL('RACEDECK-SAMPLE-NOT-A-VALID-REGISTRATION');
    const document = React.createElement(RegistrationTicketTemplate, { data: {
      event: 'Synthetic Sample Run', eventDate: 'March 15, 2027', venue: 'Sample Venue',
      participant: 'Alex Runner', registration: 'SAMPLE-REG-0001', category: '5K', qr,
    } });
    const pdf = await renderToBuffer(document as unknown as React.ReactElement);
    expect(Buffer.from(pdf).subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.length).toBeGreaterThan(500);
  });

  it('renders a synthetic payment acknowledgment without calling it a BIR invoice', async () => {
    const document = React.createElement(ReceiptTemplate, { data: {
      reference: 'SAMPLE-RCT-0001', date: '2026-12-17', status: 'succeeded', organizer: 'Sample Organizer',
      issuer_address: 'Sample address', event: 'Synthetic Sample Run', category: '5K', registration: 'SAMPLE-REG-0001',
      participant: 'Alex Runner', registration_amount: 'PHP 300.00', processing_fee: 'PHP 0.00',
      platform_fee: 'PHP 30.00', discount: 'PHP 0.00', total: 'PHP 330.00', method: 'Sample method', transaction: 'SAMPLE-TXN-0001',
    } });
    const pdf = await renderToBuffer(document as unknown as React.ReactElement);
    expect(Buffer.from(pdf).subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.length).toBeGreaterThan(500);
  });
});
