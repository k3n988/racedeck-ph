import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveAppearanceBackground, resolveBannerExtension } from '@/components/public/event-banner';
import {
  analyzeEventBanner,
  analyzeEventThemeSamples,
  getCachedEventBannerTheme,
  invalidateEventBannerTheme,
} from '@/lib/public/event-theme';

const WIDTH = 72;
const HEIGHT = 18;
type Rgb = [number, number, number];

function parseHex(hex: string): Rgb {
  return [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16)) as Rgb;
}

function pixelsFor(sample: (x: number, y: number) => Rgb): Uint8ClampedArray {
  const pixels = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const [red, green, blue] = sample(x, y);
      const offset = (y * WIDTH + x) * 4;
      pixels[offset] = red;
      pixels[offset + 1] = green;
      pixels[offset + 2] = blue;
      pixels[offset + 3] = 255;
    }
  }
  return pixels;
}

function solid(hex: string) {
  const color = parseHex(hex);
  return pixelsFor(() => color);
}

function themeFor(pixels: Uint8ClampedArray) {
  return analyzeEventThemeSamples({ width: WIDTH, height: HEIGHT, pixels, imageWidth: 1600, imageHeight: 400 });
}

function gradientPixels() {
  const orange = parseHex('#ed7d23');
  const pink = parseHex('#e44d8f');
  const purple = parseHex('#7b2d91');
  const blend = (left: Rgb, right: Rgb, amount: number): Rgb => left.map((channel, index) => Math.round(channel + (right[index] - channel) * amount)) as Rgb;
  return pixelsFor((x) => {
    const position = x / (WIDTH - 1);
    return position < 0.5 ? blend(orange, pink, position * 2) : blend(pink, purple, (position - 0.5) * 2);
  });
}

function horizontalBands(colors: Rgb[]) {
  return pixelsFor((x) => colors[Math.min(colors.length - 1, Math.floor((x / WIDTH) * colors.length))]);
}

function hueOf(hex: string) {
  const [red, green, blue] = parseHex(hex).map((value) => value / 255);
  const maximum = Math.max(red, green, blue);
  const minimum = Math.min(red, green, blue);
  const delta = maximum - minimum;
  if (!delta) return 0;
  const hue = maximum === red ? ((green - blue) / delta) % 6 : maximum === green ? (blue - red) / delta + 2 : (red - green) / delta + 4;
  return (hue * 60 + 360) % 360;
}

function signedHueDelta(from: number, to: number) {
  return ((to - from + 540) % 360) - 180;
}

function neutralPixels() {
  const cream = parseHex('#ece8e1');
  const offWhite = parseHex('#f6f3ee');
  const darkText = parseHex('#54514d');
  return pixelsFor((x, y) => x < WIDTH / 2
    ? (x >= 26 && x < 47 && y >= 7 && y < 11 ? darkText : cream)
    : (x >= 26 && x < 47 && y >= 7 && y < 11 ? darkText : offWhite));
}

function photoPixels() {
  const palette = ['#1e5c91', '#e59655', '#245b49', '#403c69', '#d9c3a0', '#2c4c65', '#e3b941', '#d05555'].map(parseHex);
  return pixelsFor((x, y) => palette[(x * 13 + y * 7 + ((x * y) % 5)) % palette.length]);
}

function chromaticBrandOnWhitePixels(brand: Rgb) {
  const white = parseHex('#fbfbfb');
  const orange = parseHex('#f58220');
  const navyText = parseHex('#1b2636');
  return pixelsFor((x, y) => {
    if (x % 12 < 5 && y % 6 < 3) return brand;
    if (x % 12 >= 7 && x % 12 < 10 && y % 6 >= 3) return orange;
    if ((x + y * 3) % 41 === 0) return navyText;
    return white;
  });
}

function channelChroma(hex: string) {
  const channels = parseHex(hex);
  return Math.max(...channels) - Math.min(...channels);
}

describe('adaptive event banner theme', () => {
  afterEach(() => {
    invalidateEventBannerTheme();
    vi.unstubAllGlobals();
  });

  it('uses a readable charcoal background for predominantly black artwork', () => {
    const theme = themeFor(solid('#050505'));
    expect(theme).toMatchObject({ mode: 'solid', pageBackground: '#303744', foregroundColor: '#ffffff' });
  });

  it('selects solid brand-tinted backgrounds for blue and red artwork', () => {
    const blue = themeFor(solid('#244dbc'));
    const red = themeFor(solid('#d51f3a'));
    expect(blue?.mode).toBe('solid');
    expect(blue?.pageBackground).toMatch(/^#[0-9a-f]{6}$/i);
    expect(red?.mode).toBe('solid');
    expect(red?.pageBackground).toMatch(/^#[0-9a-f]{6}$/i);
    expect(blue?.pageBackground).not.toBe(red?.pageBackground);
  });

  it.each([
    ['blue', '#0758c9'],
    ['purple', '#7d2bd3'],
    ['red', '#d41e39'],
  ])('prioritizes a meaningful %s brand cluster over the mostly white canvas', (_name, hex) => {
    const theme = themeFor(chromaticBrandOnWhitePixels(parseHex(hex)));
    expect(theme?.accentColor).toMatch(/^#[0-9a-f]{6}$/i);
    expect(channelChroma(theme?.accentColor ?? '#ffffff')).toBeGreaterThan(80);
    expect(channelChroma(theme?.pageBackground ?? '#ffffff')).toBeGreaterThan(18);
    expect(theme?.palette.some((color) => channelChroma(color) > 100)).toBe(true);
  });

  it('selects a deep matching banner extension independently from the page background', () => {
    const theme = themeFor(solid('#ed4c94'));
    expect(theme?.mode).toBe('solid');
    expect(theme?.extension).toBe('deep');
    expect(theme?.extensionBackground).toMatch(/^#[0-9a-f]{6}$/i);
    expect(theme?.extensionBackground).not.toBe('#ed4c94');
  });

  it('keeps a neutral solid-color extension for uniform white artwork', () => {
    const theme = themeFor(solid('#fafafa'));
    expect(theme?.extension).toBe('solid');
    expect(theme?.extensionBackground).toBe('#fafafa');
  });

  it('can use a gradient extension while the separate page background remains solid', () => {
    const theme = themeFor(horizontalBands([parseHex('#173a87'), parseHex('#f3f4f6'), parseHex('#2a6a47')]));
    expect(theme?.mode).toBe('solid');
    expect(theme?.extension).toBe('gradient');
    expect(theme?.extensionBackground).toMatch(/^linear-gradient\(90deg,/);
  });

  it('keeps off-white neutral artwork neutral even when it contains dark text', () => {
    const theme = themeFor(neutralPixels());
    expect(theme?.mode).toBe('solid');
    expect(theme?.pageBackground).toBe('#f5f6f8');
  });

  it('uses the light neutral fallback for white artwork', () => {
    const theme = themeFor(solid('#fafafa'));
    expect(theme).toMatchObject({ mode: 'solid', pageBackground: '#f5f6f8' });
  });

  it('uses three ordered adaptive stops for a coherent orange-to-pink-to-purple banner', () => {
    const theme = themeFor(gradientPixels());
    expect(theme?.mode).toBe('gradient');
    expect(theme?.extension).toBe('gradient');
    expect(theme?.extensionBackground).toMatch(/^linear-gradient\(90deg,/);
    expect(theme?.pageBackground).toMatch(/^linear-gradient\(110deg,/);
    const stops = Array.from(theme?.pageBackground.matchAll(/(#[0-9a-f]{6})\s+(\d+)%/gi) ?? [])
      .map((match) => ({ color: match[1].toLowerCase(), position: Number(match[2]) }));
    expect(stops).toHaveLength(3);
    expect(stops.map((stop) => stop.position)).toEqual([0, 50, 100]);
    expect(signedHueDelta(hueOf(stops[0].color), hueOf(stops[1].color))).toBeLessThan(-24);
    expect(signedHueDelta(hueOf(stops[1].color), hueOf(stops[2].color))).toBeLessThan(-24);
  });

  it('uses a deep background with blurred extension for complex photographic artwork', () => {
    const theme = themeFor(photoPixels());
    expect(theme?.mode).toBe('deep');
    expect(theme?.extension).toBe('blur');
    expect(channelChroma(theme?.accentColor ?? '#ffffff')).toBeGreaterThan(60);
  });

  it('does not infer a page gradient from multicolored artwork without spatial progression', () => {
    const theme = themeFor(chromaticBrandOnWhitePixels(parseHex('#0758c9')));
    expect(theme?.mode).not.toBe('gradient');
  });

  it('uses the exact organizer-selected color for both solid banner extensions', () => {
    const selected = '#1267C4';
    const settings = { version: 1, page: { mode: 'automatic' }, banner: { mode: 'solid-matching', color: selected } };
    const theme = themeFor(photoPixels());
    expect(resolveBannerExtension(settings, theme, { fillsViewport: true })).toEqual({ mode: 'solid', background: selected });
  });

  it.each([
    ['blurred-image', 'blur'],
    ['solid-matching', 'solid'],
    ['deep-adaptive', 'deep'],
    ['adaptive-gradient', 'gradient'],
  ] as const)('keeps explicit banner mode %s independent of automatic mode', (mode, expected) => {
    const settings = { banner: { mode, color: '#1255aa' } };
    const theme = themeFor(photoPixels());
    expect(resolveBannerExtension(settings, theme, { fillsViewport: true }).mode).toBe(expected);
  });

  it('uses automatic extension suppression only while automatic mode is selected', () => {
    const theme = themeFor(photoPixels());
    expect(resolveBannerExtension({ banner: { mode: 'automatic' } }, theme, { fillsViewport: true }).mode).toBe('none');
    expect(resolveBannerExtension({ banner: { mode: 'blurred-image' } }, theme, { fillsViewport: true }).mode).toBe('blur');
  });

  it('resolves every page background mode independently', () => {
    const theme = themeFor(horizontalBands([parseHex('#173a87'), parseHex('#f3f4f6'), parseHex('#2a6a47')]));
    expect(resolveAppearanceBackground({ page: { mode: 'automatic' } }, theme)).toBe(theme?.pageBackground);
    expect(resolveAppearanceBackground({ page: { mode: 'solid-adaptive' } }, theme)).toMatch(/^#[0-9a-f]{6}$/i);
    expect(resolveAppearanceBackground({ page: { mode: 'adaptive-gradient' } }, theme)).toMatch(/^linear-gradient\(/);
    expect(resolveAppearanceBackground({ page: { mode: 'deep-adaptive' } }, theme)).toMatch(/^#[0-9a-f]{6}$/i);
    expect(resolveAppearanceBackground({ page: { mode: 'custom-gradient', gradientStart: '#1456aa', gradientEnd: '#0b2445' } }, theme)).toBe('linear-gradient(135deg, #1456aa, #0b2445)');
    expect(resolveAppearanceBackground({ page: { mode: 'custom-solid', color: '#1267c4' } }, theme)).toBe('#1267c4');
  });

  it('returns null for malformed image sample buffers', () => {
    expect(analyzeEventThemeSamples({ width: 2, height: 2, pixels: new Uint8ClampedArray(3) })).toBeNull();
  });

  it('shares in-flight analysis and invalidates the cached theme by banner URL', async () => {
    let imageCount = 0;
    let activePixels = solid('#244dbc');
    class MockImage {
      crossOrigin: string | null = null;
      onload: ((event: Event) => void) | null = null;
      onerror: ((event: Event) => void) | null = null;
      naturalWidth = WIDTH;
      naturalHeight = HEIGHT;
      set src(url: string) {
        imageCount += 1;
        if (url.includes('invalid')) {
          queueMicrotask(() => this.onerror?.({} as Event));
          return;
        }
        activePixels = solid('#244dbc');
        queueMicrotask(() => this.onload?.({} as Event));
      }
    }
    const context = {
      drawImage: vi.fn(),
      getImageData: () => ({ data: activePixels }),
    };
    vi.stubGlobal('window', { Image: MockImage });
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });

    const first = analyzeEventBanner('https://local.test/banner-blue.png');
    const concurrent = analyzeEventBanner('https://local.test/banner-blue.png');
    expect(concurrent).toBe(first);
    const result = await first;
    expect(result?.mode).toBe('solid');
    expect(getCachedEventBannerTheme('https://local.test/banner-blue.png')).toEqual(result);
    expect(imageCount).toBe(1);

    invalidateEventBannerTheme('https://local.test/banner-blue.png');
    expect(getCachedEventBannerTheme('https://local.test/banner-blue.png')).toBeUndefined();
    await analyzeEventBanner('https://local.test/banner-blue.png');
    expect(imageCount).toBe(2);
    await expect(analyzeEventBanner('https://local.test/invalid.png')).resolves.toBeNull();
  });

  it('does not let an invalidated in-flight request overwrite the newer theme cache', async () => {
    let activePixels = solid('#244dbc');
    const images: Array<{ onload: ((event: Event) => void) | null; resolve: (hex: string) => void }> = [];
    class DeferredImage {
      crossOrigin: string | null = null;
      onload: ((event: Event) => void) | null = null;
      onerror: ((event: Event) => void) | null = null;
      naturalWidth = WIDTH;
      naturalHeight = HEIGHT;
      set src(_url: string) {
        const image = this;
        images.push({
          onload: image.onload,
          resolve(hex) {
            activePixels = solid(hex);
            image.onload?.({} as Event);
          },
        });
      }
    }
    const context = { drawImage: vi.fn(), getImageData: () => ({ data: activePixels }) };
    vi.stubGlobal('window', { Image: DeferredImage });
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });

    const url = 'https://local.test/banner-changing.png';
    const staleRequest = analyzeEventBanner(url);
    invalidateEventBannerTheme(url);
    const freshRequest = analyzeEventBanner(url);
    expect(images).toHaveLength(2);

    images[1].resolve('#244dbc');
    const freshTheme = await freshRequest;
    expect(getCachedEventBannerTheme(url)).toEqual(freshTheme);

    images[0].resolve('#d51f3a');
    const staleTheme = await staleRequest;
    expect(staleTheme?.pageBackground).not.toBe(freshTheme?.pageBackground);
    expect(getCachedEventBannerTheme(url)).toEqual(freshTheme);
  });
});
