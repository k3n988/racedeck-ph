export type SensitiveAnswerRegistrant = {
  answers: Record<string, string>;
  accept_sensitive_information: boolean;
};

/** Returns the first registrant index that submits a configured health answer without consent. */
export function findRegistrantMissingHealthConsent(
  registrants: SensitiveAnswerRegistrant[],
  healthFieldIds: ReadonlySet<string>,
): number {
  return registrants.findIndex((registrant) =>
    Object.entries(registrant.answers).some(([fieldId, value]) => healthFieldIds.has(fieldId) && value.trim())
    && !registrant.accept_sensitive_information,
  );
}
