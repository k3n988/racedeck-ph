import { notFound } from 'next/navigation';
import { getPublicRegistrationEventShell } from '@/lib/public/events';
import RegisterClient from './register-client';

export default async function RegisterPage({ params }: { params: { eventId: string } }) {
  const event = await getPublicRegistrationEventShell(params.eventId);
  if (!event) notFound();
  return <RegisterClient key={event.id} params={params} event={event} />;
}
