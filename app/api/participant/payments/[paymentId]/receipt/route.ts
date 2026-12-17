import { NextResponse } from 'next/server';
import { loadAuthContext } from '@/lib/auth/permissions';
import { createClient } from '@/lib/supabase/server';
import { getPaymentDocument, paymentDocumentPdf } from '@/lib/documents/payment-document';

export async function GET(_request: Request, { params }: { params: { paymentId: string } }) {
  const auth = await loadAuthContext();
  if (!auth) return NextResponse.json({ error: 'Sign in to download your payment acknowledgment.' }, { status: 401 });

  const supabase = await createClient();
  const document = await getPaymentDocument(supabase, params.paymentId, auth.user.id, 'receipt');
  if (!document || document.payment.status !== 'succeeded') return NextResponse.json({ error: 'A payment acknowledgment is available only for your verified successful payment.' }, { status: 404 });

  try {
    const pdf = await paymentDocumentPdf(document);
    const reference = String((document.document as Record<string, unknown>).receipt_reference ?? params.paymentId).replace(/[^A-Za-z0-9_-]/g, '_');
    return new NextResponse(pdf, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="RaceDeck-acknowledgment-${reference}.pdf"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    console.error('Payment acknowledgment PDF generation failed', error instanceof Error ? error.message : 'Unknown error');
    return NextResponse.json({ error: 'Payment acknowledgment could not be generated right now.' }, { status: 503 });
  }
}
