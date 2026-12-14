export type EventAssetUploadKind =
  | 'logo'
  | 'banner'
  | 'poster'
  | 'route_map'
  | 'content_image'
  | 'sponsor_logo'
  | 'size_chart'
  | 'race_kit_image'
  | 'merchandise'
  | 'certificate_asset'
  | 'certificate_original';

/**
 * Build the upload endpoint URL. The API requires `kind` in the query string
 * as well as in the multipart form body, so centralize URL construction here.
 */
export function eventAssetUploadUrl(eventId: string, kind: EventAssetUploadKind) {
  return `/api/organizer/events/${encodeURIComponent(eventId)}/assets?kind=${encodeURIComponent(kind)}`;
}
