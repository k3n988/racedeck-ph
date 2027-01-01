export function renderCertificateReadyPlainBody(participantNameValue: unknown, eventNameValue: unknown): string {
  const participantName = typeof participantNameValue === 'string' && participantNameValue.trim()
    ? participantNameValue.trim()
    : 'Participant';
  const eventName = typeof eventNameValue === 'string' && eventNameValue.trim()
    ? eventNameValue.trim()
    : 'your event';
  return `Hi ${participantName},\n\nCongratulations! Your certificate for ${eventName} is ready. Your certificate is attached to this email.\n\nThank you for being part of the event.\n\nBest regards,\nRaceDeck PH`;
}
