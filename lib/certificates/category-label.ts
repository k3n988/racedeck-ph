type CertificateCategory = {
  name?: string | null;
  category_group_name?: string | null;
  distance_km?: number | null;
};

export function formatCertificateCategoryLabel(category: CertificateCategory): string {
  const name = category.name?.trim() ?? '';
  const group = category.category_group_name?.trim() ?? '';
  const distance = typeof category.distance_km === 'number' && Number.isFinite(category.distance_km) && category.distance_km > 0
    ? `${new Intl.NumberFormat('en-PH', { maximumFractionDigits: 2 }).format(category.distance_km)} km`
    : '';

  if (group && distance) return `${group} · ${distance}`;
  if (distance) return distance;
  if (group && name && group !== name) return `${group} · ${name}`;
  return group || name;
}
