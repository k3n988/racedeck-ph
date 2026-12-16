import { describe, expect, it } from 'vitest';
import { findRegistrantMissingHealthConsent } from './privacy-consent';

describe('findRegistrantMissingHealthConsent', () => {
  const healthFieldIds = new Set(['health-condition', 'allergy']);

  it('requires consent for a non-empty configured health answer', () => {
    expect(findRegistrantMissingHealthConsent([
      { answers: { 'health-condition': 'Asthma' }, accept_sensitive_information: false },
    ], healthFieldIds)).toBe(0);
  });

  it('accepts a health answer when the registrant separately consents', () => {
    expect(findRegistrantMissingHealthConsent([
      { answers: { 'health-condition': 'Asthma' }, accept_sensitive_information: true },
    ], healthFieldIds)).toBe(-1);
  });

  it('does not require health consent when answers are blank or belong to other fields', () => {
    expect(findRegistrantMissingHealthConsent([
      { answers: { 'health-condition': '   ', 'custom-text': 'Running club' }, accept_sensitive_information: false },
    ], healthFieldIds)).toBe(-1);
  });

  it('identifies the correct registrant in a group submission', () => {
    expect(findRegistrantMissingHealthConsent([
      { answers: { 'health-condition': 'None' }, accept_sensitive_information: true },
      { answers: { allergy: 'Peanuts' }, accept_sensitive_information: false },
    ], healthFieldIds)).toBe(1);
  });
});
