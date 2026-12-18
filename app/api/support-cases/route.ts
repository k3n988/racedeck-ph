import { NextResponse } from 'next/server';
import { z } from 'zod';
import { loadAuthContext } from '@/lib/auth/permissions';
import { createAdminClient } from '@/lib/supabase/admin';
import { sendContactEmail } from '@/lib/email/contact-smtp';

export const runtime = 'nodejs';

const reportSchema = z.object({
  source: z.enum(['contact_us', 'support_report']).optional().default('support_report'),
  case_type: z.enum(['general_account', 'event', 'registration', 'payment', 'refund', 'race_kit']),
  subject: z.string().trim().min(4).max(160),
  description: z.string().trim().min(10).max(5000),
  email: z.string().trim().email().max(320).optional().or(z.literal('')),
  registration_number: z.string().trim().min(3).max(80).optional().or(z.literal('')),
  website: z.string().max(200).optional(),
});

export async function POST(request: Request) {
  const parsed = reportSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Check the report details and try again.' }, { status: 400 });
  }

  const { source, case_type, subject, description, email, registration_number, website } = parsed.data;
  // Quietly discard automated submissions caught by the contact form honeypot.
  if (website?.trim()) return NextResponse.json({ case_reference: `SUP-${new Date().getFullYear()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}` }, { status: 201 });
  const auth = await loadAuthContext();
  const admin = createAdminClient();
  let requesterUserId: string | null = auth?.user.id ?? null;
  const requesterEmail = (source === 'contact_us' ? email : auth?.user.email ?? email)?.trim().toLowerCase() ?? '';
  let requesterOrganizationId: string | null = null;
  let organizationId: string | null = null;
  let eventId: string | null = null;
  let registrationId: string | null = null;

  const organizerMembership = auth?.memberships[0];
  if (organizerMembership) {
    requesterOrganizationId = organizerMembership.organization_id;
    organizationId = organizerMembership.organization_id;
  } else if (!(case_type === 'general_account' && !registration_number)) {
    if (!registration_number || !requesterEmail) {
      return NextResponse.json({ error: 'Enter the email used for your registration and its registration number.' }, { status: 400 });
    }
    const { data: registration } = await admin
      .from('registrations')
      .select('id,user_id,email,event_id')
      .eq('registration_number', registration_number)
      .maybeSingle();
    if (!registration || registration.email.trim().toLowerCase() !== requesterEmail) {
      return NextResponse.json({ error: 'We could not match that registration number and email.' }, { status: 404 });
    }
    if (auth && registration.user_id && registration.user_id !== auth.user.id) {
      return NextResponse.json({ error: 'This registration belongs to a different account.' }, { status: 403 });
    }
    // Guest registration reports stay attached to the verified email, rather than
    // being attributed to an unrelated account that may own the registration.
    requesterUserId = auth && registration.user_id === auth.user.id ? auth.user.id : null;
    registrationId = registration.id;
    eventId = registration.event_id;
    const { data: event } = await admin.from('events').select('organization_id').eq('id', eventId).maybeSingle();
    organizationId = event?.organization_id ?? null;
  }

  if (!requesterEmail) {
    return NextResponse.json({ error: 'A contact email is required to submit a report.' }, { status: 400 });
  }

  if (!auth && case_type === 'general_account') {
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { count, error: rateLimitError } = await admin.from('support_cases').select('id', { head: true, count: 'exact' })
      .eq('requester_email', requesterEmail).gte('created_at', since);
    if (rateLimitError) return NextResponse.json({ error: 'Your message could not be submitted right now. Please try again later.' }, { status: 503 });
    if ((count ?? 0) >= 5) return NextResponse.json({ error: 'Too many messages were sent from this email. Please try again later.' }, { status: 429 });
  }

  const reference = `SUP-${new Date().getFullYear()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const { data: supportCase, error } = await admin.from('support_cases').insert({
    case_reference: reference,
    requester_user_id: requesterUserId,
    requester_email: requesterEmail,
    requester_organization_id: requesterOrganizationId,
    case_type,
    subject,
    description,
    organization_id: organizationId,
    event_id: eventId,
    registration_id: registrationId,
  }).select('id,case_reference').single();

  if (error || !supportCase) {
    console.error('Support case submission failed', error);
    return NextResponse.json({ error: 'Your report could not be submitted. Please try again.' }, { status: 500 });
  }

  // Send only Contact Us notifications through RaceDeck's Gmail SMTP account.
  // The case remains saved even if SMTP is temporarily unavailable.
  let emailSent = false;
  if (source === 'contact_us') {
    try {
      await sendContactEmail({
        replyTo: requesterEmail,
        subject: `[RaceDeck Support ${supportCase.case_reference}] ${subject}`,
        text: [
          `Support reference: ${supportCase.case_reference}`,
          `From: ${requesterEmail}`,
          `Topic: ${case_type}`,
          `Subject: ${subject}`,
          '',
          description,
        ].join('\n'),
      });
      emailSent = true;
    } catch {
      console.error('Contact Us email could not be delivered through configured SMTP');
    }
  }
  return NextResponse.json({
    id: supportCase.id,
    case_reference: supportCase.case_reference,
    email_sent: emailSent,
  }, { status: 201 });
}
