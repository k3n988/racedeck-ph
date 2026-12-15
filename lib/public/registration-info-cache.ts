type CacheEntry = {
  promise: Promise<unknown>;
  expiresAt: number;
  settled: boolean;
};

const registrationInfoCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 15_000;

export function getPublicRegistrationInfo<T>(eventId: string): Promise<T> {
  const cached = registrationInfoCache.get(eventId);
  if (cached && (!cached.settled || cached.expiresAt > Date.now())) {
    return cached.promise as Promise<T>;
  }

  const entry: CacheEntry = {
    promise: Promise.resolve(),
    expiresAt: Date.now() + CACHE_TTL_MS,
    settled: false,
  };
  const request = fetch(`/api/events/${encodeURIComponent(eventId)}/registration-info`, { cache: 'no-store' })
    .then(async (response) => {
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? 'Registration details could not be loaded');
      entry.settled = true;
      entry.expiresAt = Date.now() + CACHE_TTL_MS;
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
