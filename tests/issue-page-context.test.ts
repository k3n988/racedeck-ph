import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { formatDiagnosticTime, hasRestorableDraft, missingIssueFields, parseBrowser, readPreviousOrganizerPath, rememberOrganizerPath, resolveCameFrom, sanitizeOrganizerPath } from '@/lib/issues/issue-page-context';
import { sanitizeDiagnostics } from '@/lib/issues/issue-validation';

describe('organizer issue page context', () => {
  it.each([
    ['Chrome on Windows', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36', [], ''],
    ['Edge on Windows', 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0', [], ''],
    ['Firefox on Windows', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0', [], ''],
    ['Safari on macOS', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15', [], ''],
    ['Chrome on Android', 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36', [{ brand: 'Google Chrome', version: '131' }], 'Android'],
    ['Safari on iOS', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1', [], ''],
    ['Opera on Linux', 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36 OPR/114.0', [], ''],
    ['Samsung Internet on Android', 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 SamsungBrowser/27.0', [], ''],
    ['Unknown browser', '', [], ''],
  ])('parses %s', (expected, ua, brands, platform) => {
    expect(parseBrowser(ua, brands, platform)).toBe(expected);
  });

  it('uses only sanitized organizer paths and prefers an explicit from parameter', () => {
    expect(sanitizeOrganizerPath('/organizer/events?secret=1#top', 'https://race.test')).toBe('/organizer/events');
    expect(sanitizeOrganizerPath('/organizer/report-issue', 'https://race.test')).toBeNull();
    expect(sanitizeOrganizerPath('/support/report', 'https://race.test')).toBeNull();
    expect(sanitizeOrganizerPath('/organizerish/events', 'https://race.test')).toBeNull();
    expect(resolveCameFrom({ from: '/organizer/events?secret=1#top', previous: '/organizer/reports', origin: 'https://race.test' })).toBe('/organizer/events');
    expect(resolveCameFrom({ from: 'https://other.test/organizer/events', previous: '/organizer/reports', origin: 'https://race.test' })).toBe('/organizer/reports');
    expect(resolveCameFrom({ referrer: 'https://race.test/organizer/reports?secret=1', origin: 'https://race.test' })).toBe('/organizer/reports');
    expect(resolveCameFrom({ referrer: 'https://other.test/organizer/reports', origin: 'https://race.test' })).toBe('Unknown');
  });

  it('returns safely when session storage throws', () => {
    const storage = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
    expect(readPreviousOrganizerPath(storage, 'https://race.test')).toBeNull();
    expect(() => rememberOrganizerPath(storage, '/organizer/events', 'https://race.test')).not.toThrow();
  });

  it('shows a restored-draft banner only for non-empty title or description', () => {
    expect(hasRestorableDraft({ category: 'payments' })).toBe(false);
    expect(hasRestorableDraft({ title: '  ', description: '  ' })).toBe(false);
    expect(hasRestorableDraft({ title: 'Payment is stuck' })).toBe(true);
  });

  it('keeps required-field state and missing-items text aligned at the minimum lengths', () => {
    const base = { category: 'payments', title: '1234' };
    expect(missingIssueFields({ ...base, description: 'x'.repeat(19) })).toContain('a longer description');
    expect(missingIssueFields({ ...base, title: '12345', description: 'x'.repeat(20) })).toEqual([]);
    expect(missingIssueFields({ ...base, category: '', description: 'x'.repeat(20) })).toContain('a category');
  });

  it('formats a single local time row and preserves null diagnostics when opted out', () => {
    const value = formatDiagnosticTime(new Date('2026-12-06T13:13:00.000Z'), 'Asia/Manila');
    expect(value).toContain('Dec 6, 2026');
    expect(value).toContain('9:13 PM');
    expect(sanitizeDiagnostics(null)).toBeNull();
    expect(sanitizeDiagnostics({ pageUrl: '/organizer/reports?secret=1', userAgent: 'Chrome on Windows', timezone: 'Asia/Manila', capturedAt: '2026-12-06T13:13:00.000Z' })).toEqual({ pageUrl: '/organizer/reports', userAgent: 'Chrome on Windows', timezone: 'Asia/Manila', capturedAt: '2026-12-06T13:13:00.000Z' });
  });

  it('keeps the report screen title, diagnostics privacy, empty state, and title-free markup contract', () => {
    const page = readFileSync('app/(organizer)/organizer/report-issue/page.tsx', 'utf8');
    const shell = readFileSync('components/organizer/organizer-shell.tsx', 'utf8');
    const component = readFileSync('components/issues/issue-workspace.tsx', 'utf8');
    expect(page).toContain("title: 'Report an issue | RaceDeck'");
    expect(shell).toContain("if (routeSegments[0] === 'report-issue') return 'Report an issue'");
    expect(component).toContain('pageUrl: diagnosticPath');
    expect(component).toContain('userAgent: navigator.userAgent.slice(0, 500)');
    expect(component).toContain('capturedAt: new Date().toISOString()');
    expect(component).toContain('{browserLabel}');
    expect(component).toContain('diagnostics = includeDiagnostics ?');
    expect(component).toContain('When you send a report, you can follow replies here.');
    expect(component).toContain('window.requestAnimationFrame(() => firstFieldRef.current?.focus())');
    expect(component).toContain('Minimum 5 characters');
    expect(component).toContain('Minimum 20 characters');
    expect(component).not.toContain('<dt className="shrink-0 text-slate-600">Time zone</dt>');
    expect(component).not.toMatch(/\btitle=\{|<title(?:\s|>)/i);
  });
});
