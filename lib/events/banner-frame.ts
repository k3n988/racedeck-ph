import type { CSSProperties } from 'react';

type BannerFrame = { x?: number | null; y?: number | null; zoom?: number | null };
export const EVENT_BANNER_MAX_WIDTH = 1510;

export function resolveBannerFrame(frame: BannerFrame) {
  const x = Math.min(100, Math.max(0, frame.x ?? 50));
  const y = Math.min(100, Math.max(0, frame.y ?? 50));
  const zoom = Math.min(2, Math.max(1, frame.zoom ?? 1));
  const horizontalOverscan = Math.abs(x - 50) / 50 * 0.12;
  return {
    x,
    y,
    scale: Math.min(2, zoom + horizontalOverscan),
    objectPosition: `${x}% ${y}%`,
    transformOrigin: `${x}% ${y}%`,
  };
}

/** Match the public hero's responsive height clamp for crop previews. */
export function eventBannerHeightForWidth(width: number): number {
  return Math.min(288, Math.max(144, width * 0.27));
}

export function eventBannerAspectRatioForWidth(width: number): number {
  const safeWidth = Math.max(1, width);
  return Math.min(safeWidth, EVENT_BANNER_MAX_WIDTH) / eventBannerHeightForWidth(safeWidth);
}

/** Keep the saved focal point visible even when object-fit has no horizontal crop. */
export function bannerFrameStyle(frame: BannerFrame): CSSProperties {
  const resolved = resolveBannerFrame(frame);
  return {
    objectPosition: resolved.objectPosition,
    transformOrigin: resolved.transformOrigin,
    transform: `scale(${resolved.scale})`,
  };
}
