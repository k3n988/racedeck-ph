import { afterEach, describe, expect, it, vi } from 'vitest';
import { getPublicRegistrationInfo } from './registration-info-cache';

describe('public registration info prefetch cache', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('deduplicates an in-flight prefetch but refreshes settled availability on navigation', async () => {
    let resolveFetch!: (response: Response) => void;
    const fetchMock = vi.fn(() => new Promise<Response>((resolve) => { resolveFetch = resolve; }));
    vi.stubGlobal('fetch', fetchMock);

    const prefetched = getPublicRegistrationInfo<{ revision: number }>('event-one');
    const navigation = getPublicRegistrationInfo<{ revision: number }>('event-one');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    resolveFetch(new Response(JSON.stringify({ revision: 1 }), { status: 200 }));
    await expect(Promise.all([prefetched, navigation])).resolves.toEqual([{ revision: 1 }, { revision: 1 }]);

    const refreshed = getPublicRegistrationInfo<{ revision: number }>('event-one');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    resolveFetch(new Response(JSON.stringify({ revision: 2 }), { status: 200 }));
    await expect(refreshed).resolves.toEqual({ revision: 2 });
  });
});
