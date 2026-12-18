import { isSafeCertificateAssetUrl } from '@/lib/certificates/asset-url';

/** Fetch a small banner only from the configured Supabase asset origin before embedding it in a PDF. */
export async function loadSafeEventBannerDataUrl(value: string | null | undefined): Promise<string | undefined> {
  if (!value || !isSafeCertificateAssetUrl(value)) return undefined;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(value, { signal: controller.signal, redirect: 'error' });
    if (!response.ok) return undefined;
    const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    if (!type || !['image/jpeg', 'image/png', 'image/webp'].includes(type)) return undefined;
    const declaredSize = Number(response.headers.get('content-length') ?? 0);
    if (declaredSize > 5 * 1024 * 1024) return undefined;
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!bytes.length || bytes.length > 5 * 1024 * 1024) return undefined;
    return `data:${type};base64,${bytes.toString('base64')}`;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timeout);
  }
}
