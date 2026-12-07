export type UserAgentBrand = { brand: string; version: string };

export const PREVIOUS_ORGANIZER_PATH_KEY = 'racedeck:organizer-previous-path';
export const LAST_ORGANIZER_PATH_KEY = 'racedeck:organizer-last-path';
export type OrganizerPathStorage = Pick<Storage, 'getItem' | 'setItem'>;

const REPORT_ISSUE_PATH = '/organizer/report-issue';

export function sanitizeOrganizerPath(value: string | null | undefined, origin = 'https://racedeck.invalid'): string | null {
  if (!value) return null;
  try {
    const url = new URL(value, origin);
    if (url.origin !== origin) return null;
    const path = url.pathname;
    if ((path !== '/organizer' && !path.startsWith('/organizer/')) || path === '/organizer' || path.startsWith(`${REPORT_ISSUE_PATH}/`) || path === REPORT_ISSUE_PATH) return null;
    return path.slice(0, 256);
  } catch {
    return null;
  }
}

export function readPreviousOrganizerPath(storage: OrganizerPathStorage, origin: string): string | null {
  try {
    return sanitizeOrganizerPath(storage.getItem(LAST_ORGANIZER_PATH_KEY), origin)
      ?? sanitizeOrganizerPath(storage.getItem(PREVIOUS_ORGANIZER_PATH_KEY), origin);
  } catch {
    return null;
  }
}

export function rememberOrganizerPath(storage: OrganizerPathStorage, pathname: string, origin: string): void {
  try {
    const current = sanitizeOrganizerPath(pathname, origin);
    const last = sanitizeOrganizerPath(storage.getItem(LAST_ORGANIZER_PATH_KEY), origin);
    if (!current) {
      if (last) storage.setItem(PREVIOUS_ORGANIZER_PATH_KEY, last);
      return;
    }
    if (last && last !== current) storage.setItem(PREVIOUS_ORGANIZER_PATH_KEY, last);
    storage.setItem(LAST_ORGANIZER_PATH_KEY, current);
  } catch { /* Session storage can be disabled by the browser. */ }
}

export function resolveCameFrom(input: { from?: string | null; previous?: string | null; referrer?: string | null; origin?: string }): string {
  const origin = input.origin ?? 'https://racedeck.invalid';
  return sanitizeOrganizerPath(input.from, origin)
    ?? sanitizeOrganizerPath(input.previous, origin)
    ?? sanitizeOrganizerPath(input.referrer, origin)
    ?? 'Unknown';
}

export function parseBrowser(userAgent: string, brands: readonly UserAgentBrand[] = [], platform = ''): string {
  const lowerBrands = brands.map(({ brand }) => brand.toLowerCase());
  const browser = lowerBrands.some((brand) => brand.includes('samsung internet')) || /samsungbrowser\//i.test(userAgent) ? 'Samsung Internet'
    : lowerBrands.some((brand) => brand.includes('microsoft edge')) || /edg\//i.test(userAgent) ? 'Edge'
      : lowerBrands.some((brand) => brand === 'opera') || /opr\//i.test(userAgent) ? 'Opera'
        : lowerBrands.some((brand) => brand.includes('firefox')) || /firefox\//i.test(userAgent) ? 'Firefox'
          : lowerBrands.some((brand) => brand === 'google chrome' || brand === 'chrome') || /chrome\//i.test(userAgent) ? 'Chrome'
            : /safari\//i.test(userAgent) ? 'Safari' : 'Unknown browser';

  const operatingSystem = /iphone|ipad|ipod/i.test(userAgent) || /ios/i.test(platform) ? 'iOS'
    : /android/i.test(userAgent) || /android/i.test(platform) ? 'Android'
      : /windows/i.test(userAgent) || /windows/i.test(platform) ? 'Windows'
        : /macintosh|mac os x/i.test(userAgent) || /mac/i.test(platform) ? 'macOS'
          : /linux/i.test(userAgent) || /linux/i.test(platform) ? 'Linux' : '';
  return operatingSystem ? `${browser} on ${operatingSystem}` : browser;
}

export function hasRestorableDraft(draft: { category?: string; impact?: string; eventId?: string; title?: string; description?: string }): boolean {
  return Boolean(draft.title?.trim() || draft.description?.trim());
}

export function missingIssueFields(input: { category: string; title: string; description: string }): string[] {
  return [
    ...(!input.category ? ['a category'] : []),
    ...(input.title.trim().length < 5 ? ['a title'] : []),
    ...(input.description.trim().length < 20 ? ['a longer description'] : []),
  ];
}

export function formatDiagnosticTime(date: Date, timezone: string): string {
  return new Intl.DateTimeFormat('en-PH', { timeZone: timezone, dateStyle: 'medium', timeStyle: 'short' }).format(date);
}
