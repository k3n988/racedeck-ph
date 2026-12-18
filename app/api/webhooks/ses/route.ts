import { NextResponse } from 'next/server';
import { processSesSnsWebhook, SesSnsValidationError } from '@/lib/email/ses-sns.webhook';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const rawBody = await request.text();
  if (!rawBody || rawBody.length > 64_000) return NextResponse.json({ error: 'Invalid notification' }, { status: 400 });
  if (!process.env.SES_SNS_TOPIC_ARN || !process.env.AWS_REGION) return NextResponse.json({ error: 'SES feedback is not configured' }, { status: 503 });
  try {
    const result = await processSesSnsWebhook(rawBody);
    return NextResponse.json({ received: true, ...result });
  } catch (error) {
    if (error instanceof SesSnsValidationError) return NextResponse.json({ error: 'Invalid notification' }, { status: 400 });
    console.error('SES feedback webhook processing failed', error instanceof Error ? error.name : 'unknown_error');
    return NextResponse.json({ error: 'Notification could not be processed' }, { status: 500 });
  }
}
