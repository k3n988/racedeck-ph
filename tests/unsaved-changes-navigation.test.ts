import { describe, expect, it } from 'vitest';
import { getUnsavedHistoryNavigationTarget, getUnsavedNavigationTarget } from '@/lib/navigation/unsaved-changes';

const current = 'https://racedeck.test/organizer/events/event-1/certificates?view=setup';
const defaults = { isDirty: true, isSaving: false, button: 0 };

describe('unsaved changes navigation decision', () => {
  it('returns an internal route when a dirty page navigates to another same-origin page', () => {
    expect(getUnsavedNavigationTarget(current, '/organizer/events/event-1/registrations', defaults))
      .toBe('/organizer/events/event-1/registrations');
  });

  it('allows navigation immediately when the page is clean', () => {
    expect(getUnsavedNavigationTarget(current, '/organizer/events/event-1/registrations', { ...defaults, isDirty: false }))
      .toBeNull();
  });

  it('ignores same-page and hash-only navigation', () => {
    expect(getUnsavedNavigationTarget(current, current, defaults)).toBeNull();
    expect(getUnsavedNavigationTarget(current, `${current}#history`, defaults)).toBeNull();
  });

  it('ignores external, new-tab, and download links', () => {
    expect(getUnsavedNavigationTarget(current, 'https://help.example.test/docs', defaults)).toBeNull();
    expect(getUnsavedNavigationTarget(current, '/help', { ...defaults, target: '_blank' })).toBeNull();
    expect(getUnsavedNavigationTarget(current, '/download', { ...defaults, download: true })).toBeNull();
  });

  it('ignores modified clicks and non-primary mouse buttons', () => {
    expect(getUnsavedNavigationTarget(current, '/next', { ...defaults, metaKey: true })).toBeNull();
    expect(getUnsavedNavigationTarget(current, '/next', { ...defaults, ctrlKey: true })).toBeNull();
    expect(getUnsavedNavigationTarget(current, '/next', { ...defaults, shiftKey: true })).toBeNull();
    expect(getUnsavedNavigationTarget(current, '/next', { ...defaults, altKey: true })).toBeNull();
    expect(getUnsavedNavigationTarget(current, '/next', { ...defaults, button: 1 })).toBeNull();
  });

  it('intercepts navigation while a save is in progress', () => {
    expect(getUnsavedNavigationTarget(current, '/next', { ...defaults, isSaving: true })).toBe('/next');
  });

  it('blocks a browser Back destination while changes are dirty', () => {
    expect(getUnsavedHistoryNavigationTarget(current, '/organizer/events/event-1', true))
      .toBe('/organizer/events/event-1');
  });

  it('blocks a browser Forward destination while changes are dirty', () => {
    expect(getUnsavedHistoryNavigationTarget(current, '/organizer/events/event-1/results', true))
      .toBe('/organizer/events/event-1/results');
  });

  it('allows clean browser history navigation and same-page hash changes', () => {
    expect(getUnsavedHistoryNavigationTarget(current, '/organizer/events/event-1/results', false)).toBeNull();
    expect(getUnsavedHistoryNavigationTarget(current, `${current}#faq`, true)).toBeNull();
  });
});
