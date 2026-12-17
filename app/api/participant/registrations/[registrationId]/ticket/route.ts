import { NextResponse } from 'next/server';
import { renderToBuffer } from '@react-pdf/renderer';
import React from 'react';
import { loadAuthContext } from '@/lib/auth/permissions';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { registrationQrDataUrl } from '@/lib/qr/qr.service';
import { RegistrationTicketTemplate } from '@/lib/invoices/registration-ticket-template';

export async function GET(_request: Request, { params }: { params: { registrationId: string } }) {
  const auth = await loadAuthContext();
  if (!auth) return NextResponse.json({ error: 'Sign in to download your registration ticket.' }, { status: 401 });

  const supabase = await createClient();
  const { data: registration, error: registrationError } = await supabase.from('registrations')
    .select('id,user_id,registration_number,status,first_name,last_name,event_id,category_id')
    .eq('id', params.registrationId).eq('user_id', auth.user.id).maybeSingle();
  if (registrationError) return NextResponse.json({ error: 'Ticket could not be checked.' }, { status: 500 });
  if (!registration || registration.status !== 'confirmed') return NextResponse.json({ error: 'A ticket is available after this registration is confirmed.' }, { status: 404 });

  const admin = createAdminClient();
  const [{ data: event }, { data: category }] = await Promise.all([
    admin.from('events').select('name,event_date,venue').eq('id', registration.event_id).maybeSingle(),
    admin.from('race_categories').select('name').eq('id', registration.category_id).maybeSingle(),
  ]);
  if (!event || !category) return NextResponse.json({ error: 'Event ticket details could not be loaded.' }, { status: 404 });

  try {
    const qr = await registrationQrDataUrl(registration.id);
    const eventDate = event.event_date ? new Date(event.event_date).toLocaleDateString('en-PH', { dateStyle: 'long', timeZone: 'Asia/Manila' }) : 'To be confirmed';
    const pdf = await renderToBuffer(React.createElement(RegistrationTicketTemplate, { data: {
      event: event.name,
      eventDate,
      venue: event.venue ?? '',
      participant: `${registration.first_name} ${registration.last_name}`,
      registration: registration.registration_number,
      category: category.name,
      qr: qr.dataUrl,
    } }) as unknown as React.ReactElement);
    const safeName = registration.registration_number.replace(/[^A-Za-z0-9_-]/g, '_');
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="RaceDeck-ticket-${safeName}.pdf"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    console.error('Registration ticket PDF generation failed', error instanceof Error ? error.message : 'Unknown error');
    return NextResponse.json({ error: 'Ticket could not be generated right now.' }, { status: 503 });
  }
}
