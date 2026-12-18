import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadSafeEventBannerDataUrl } from '@/lib/invoices/safe-event-banner';

describe('ticket banner asset loading', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('does not fetch arbitrary remote URLs when rendering participant PDFs', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(loadSafeEventBannerDataUrl('https://example.com/banner.png')).resolves.toBeUndefined();
    await expect(loadSafeEventBannerDataUrl('http://169.254.169.254/latest/meta-data')).resolves.toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
