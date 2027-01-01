type CacheEntry = {
  promise: Promise<unknown>;
  settled: boolean;
};

const registrationInfoCache = new Map<string, CacheEntry>();

export function getPublicRegistrationInfo<T>(eventId: string): Promise<T> {
  const cached = registrationInfoCache.get(eventId);
  // Reuse only an in-flight prefetch. Settled capacity, pricing, and payment
  // configuration must be fetched again after navigation.
  if (cached && !cached.settled) {
    return cached.promise as Promise<T>;
  }

  const entry: CacheEntry = {
    promise: Promise.resolve(),
    settled: false,
  };
  const request = fetch(`/api/events/${encodeURIComponent(eventId)}/registration-info`, { cache: 'no-store' })
    .then(async (response) => {
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? 'Registration details could not be loaded');
      entry.settled = true;
      return body;
    })
    .catch((error: unknown) => {
      entry.settled = true;
      if (registrationInfoCache.get(eventId) === entry) registrationInfoCache.delete(eventId);
      throw error;
    });
  entry.promise = request;
  registrationInfoCache.set(eventId, entry);
  return request as Promise<T>;
}

export function prefetchPublicRegistrationInfo(eventId: string) {
  void getPublicRegistrationInfo(eventId).catch(() => undefined);
}
