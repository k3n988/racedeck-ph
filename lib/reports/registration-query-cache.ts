type QueryResult<T> = { data: T[] | null; error: unknown };
type CacheEntry<T> = { expiresAt: number; promise: Promise<QueryResult<T>> };

const cache = new Map<string, CacheEntry<unknown>>();
const CACHE_TTL_MS = 15_000;
const MAX_CACHE_ENTRIES = 100;

export async function cachedRegistrationQuery<T>(
  key: string,
  load: () => Promise<QueryResult<T>>,
): Promise<QueryResult<T>> {
  const now = Date.now();
  const expiredKeys: string[] = [];
  cache.forEach((entry, existingKey) => { if (entry.expiresAt <= now) expiredKeys.push(existingKey); });
  expiredKeys.forEach((existingKey) => cache.delete(existingKey));

  const existing = cache.get(key);
  if (existing && existing.expiresAt > now) {
    cache.delete(key);
    cache.set(key, existing);
    return existing.promise as Promise<QueryResult<T>>;
  }

  while (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }

  const promise = load().then((result) => {
    if (result.error) cache.delete(key);
    return result;
  }).catch((error: unknown) => {
    cache.delete(key);
    throw error;
  });
  cache.set(key, { expiresAt: now + CACHE_TTL_MS, promise });
  return promise;
}
