import { describe, expect, it } from 'vitest';
import { formatCertificateCategoryLabel } from './category-label';

describe('certificate category label', () => {
  it('shows only the distance when the event has no category group', () => {
    expect(formatCertificateCategoryLabel({ name: '5K', category_group_name: null, distance_km: 5 })).toBe('5 km');
  });

  it('shows both the group and distance when a group is configured', () => {
    expect(formatCertificateCategoryLabel({ name: '5K', category_group_name: 'Fun Run', distance_km: 5 })).toBe('Fun Run · 5 km');
  });

  it('formats fractional distances and falls back to the category label when no distance exists', () => {
    expect(formatCertificateCategoryLabel({ name: 'Trail', category_group_name: 'Open', distance_km: 10.5 })).toBe('Open · 10.5 km');
    expect(formatCertificateCategoryLabel({ name: 'Family Run', category_group_name: null, distance_km: null })).toBe('Family Run');
  });
});
