/** Payment options approved for RaceDeck checkout and platform fee settings. */
export const PLATFORM_PAYMENT_METHOD_IDS = [
  'qrph',
  'gcash',
  'maya',
  'shopeepay',
  'local_card',
  'international_card',
] as const;

export type PlatformPaymentMethodId = (typeof PLATFORM_PAYMENT_METHOD_IDS)[number];

/** Keep persisted and submitted fee configuration limited to methods exposed by RaceDeck checkout. */
export function onlyPlatformPaymentMethods<T>(methods: Record<string, T>): Record<string, T> {
  const supported: Record<string, T> = {};
  for (const method of PLATFORM_PAYMENT_METHOD_IDS) {
    if (methods[method] !== undefined) supported[method] = methods[method];
  }
  return supported;
}

export type PaymentMethodEligibility = {
  enabled: boolean;
  customerPassThroughPermitted: boolean;
};

/** Enabling a verified checkout method selects pass-through by default; disabling it clears eligibility. */
export function setPaymentMethodEnabled<T extends PaymentMethodEligibility>(method: T, enabled: boolean): T {
  return { ...method, enabled, customerPassThroughPermitted: enabled };
}
