import { describe, expect, it } from 'vitest';
import { bannerFrameStyle, resolveBannerFrame } from '@/lib/events/banner-frame';

describe('shared event banner framing', () => {
  it('resolves the same focal point and overscan used by public, email, and PDF banners', () => {
    const frame = resolveBannerFrame({ x: 82, y: 34, zoom: 1.2 });
    expect(frame).toEqual({
      x: 82,
      y: 34,
      scale: 1.2768,
      objectPosition: '82% 34%',
      transformOrigin: '82% 34%',
    });
    expect(bannerFrameStyle({ x: 82, y: 34, zoom: 1.2 })).toEqual({
      objectPosition: '82% 34%',
      transformOrigin: '82% 34%',
      transform: 'scale(1.2768)',
    });
  });

  it('uses a safe centered crop when framing values are missing or out of bounds', () => {
    expect(resolveBannerFrame({ x: 150, y: -20, zoom: 3 })).toMatchObject({
      x: 100,
      y: 0,
      scale: 2,
      objectPosition: '100% 0%',
      transformOrigin: '100% 0%',
    });
    expect(resolveBannerFrame({})).toMatchObject({
      x: 50,
      y: 50,
      scale: 1,
      objectPosition: '50% 50%',
    });
  });
});
