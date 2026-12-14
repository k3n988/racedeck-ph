import { describe, expect, it } from 'vitest';
import { eventAssetUploadUrl } from './event-asset-upload';

describe('eventAssetUploadUrl', () => {
  it.each([
    ['logo', 'logo'],
    ['banner', 'banner'],
    ['poster', 'poster'],
    ['content_image', 'content_image'],
    ['race_kit_image', 'race_kit_image'],
    ['size_chart', 'size_chart'],
    ['merchandise', 'merchandise'],
    ['sponsor_logo', 'sponsor_logo'],
  ] as const)('includes the required kind query for %s uploads', (kind, expected) => {
    expect(eventAssetUploadUrl('event-123', kind)).toBe(
      `/api/organizer/events/event-123/assets?kind=${expected}`,
    );
  });

  it('encodes event IDs and query values safely', () => {
    expect(eventAssetUploadUrl('event/a b', 'race_kit_image')).toBe(
      '/api/organizer/events/event%2Fa%20b/assets?kind=race_kit_image',
    );
  });
});
