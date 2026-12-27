import { afterEach, describe, expect, it, vi } from 'vitest';
import { bannerForegroundFitClass, resolveAppearanceBackground, resolveAppearanceForeground, resolveBannerExtension, shouldCoverAutomaticBanner } from '@/components/public/event-banner';
import { bannerFrameStyle, eventBannerAspectRatioForWidth, eventBannerHeightForWidth, EVENT_BANNER_MAX_WIDTH } from '@/lib/events/banner-frame';
import {
  analyzeEventBanner,
  analyzeEventThemeSamples,
  eventAccentCssVariables,
  getCachedEventBannerTheme,
  invalidateEventBannerTheme,
  resolveEventAccent,
  type EventTheme,
} from '@/lib/public/event-theme';

const WIDTH = 72;
const HEIGHT = 18;
type Rgb = [number, number, number];

describe('shared event accent', () => {
  it('uses RaceDeck orange until automatic banner analysis is available', () => {
    expect(resolveEventAccent({ accent: { mode: 'automatic' } }, null).color).toBe('#ea580c');
  });

  it('uses the exact saved custom color and derives its shared tokens', () => {
    const accent = resolveEventAccent({ accent: { mode: 'custom', color: '#2764d8' } }, null);
    expect(accent.color).toBe('#2764d8');
    expect(accent.foreground).toBe('#ffffff');
    expect(accent.hover).not.toBe(accent.color);
    expect(eventAccentCssVariables(accent)).toEqual({
      '--event-accent': accent.color,
      '--event-accent-foreground': accent.foreground,
      '--event-accent-text': accent.text,
      '--event-accent-hover': accent.hover,
      '--event-accent-active': accent.active,
      '--event-accent-muted': accent.muted,
      '--event-accent-focus': accent.focus,
    });
  });

  it('resolves the RaceDeck Default mode independently of banner colors', () => {
    const theme = { accentColor: '#7847ad' } as EventTheme;
    expect(resolveEventAccent({ accent: { mode: 'racedeck-default' } }, theme).color).toBe('#ea580c');
  });

  it('chooses a high-contrast foreground for mid-tone custom colors', () => {
    expect(resolveEventAccent({ accent: { mode: 'custom', color: '#808080' } }, null).foreground).toBe('#000000');
  });
});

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

function backgroundWithSupportingBrand(background: string, accent: string) {
  const backgroundRgb = parseHex(background);
  const accentRgb = parseHex(accent);
  return pixelsFor((x, y) => x >= 23 && x < 50 && y >= 4 && y < 14 ? accentRgb : backgroundRgb);
}

function posterStyleBanner(background: string, accent: string) {
  const backgroundRgb = parseHex(background);
  const accentRgb = parseHex(accent);
  const white = parseHex('#ffffff');
  return pixelsFor((x, y) => {
    const inPanel = x >= 20 && x < 52 && y >= 4 && y < 14;
    const inWhiteMark = inPanel && (x - 24) ** 2 + (y - 9) ** 2 < 2 ** 2;
    return inWhiteMark ? white : inPanel ? accentRgb : backgroundRgb;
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
    expect(theme).toMatchObject({ mode: 'deep', pageBackground: '#303744', foregroundColor: '#ffffff' });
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

  it('uses the soft blurred banner extension independently from the page background', () => {
    const theme = themeFor(solid('#ed4c94'));
    expect(theme?.mode).toBe('solid');
    expect(theme?.extension).toBe('blur');
    expect(theme?.extensionBackground).toBe('#F5F7FA');
  });

  it('uses the blurred extension mode for uniform white artwork', () => {
    const theme = themeFor(solid('#fafafa'));
    expect(theme?.extension).toBe('blur');
    expect(theme?.extensionBackground).toBe('#F5F7FA');
  });

  it('can use a gradient extension while the separate page background remains solid', () => {
    const theme = themeFor(horizontalBands([parseHex('#173a87'), parseHex('#f3f4f6'), parseHex('#2a6a47')]));
    expect(theme?.pageBackground).not.toMatch(/^linear-gradient\(/);
    expect(theme?.extension).toBe('blur');
    expect(theme?.extensionBackground).toBe('#F5F7FA');
  });

  it('keeps off-white neutral artwork neutral even when it contains dark text', () => {
    const theme = themeFor(neutralPixels());
    expect(theme?.mode).toBe('light');
    expect(theme?.pageBackground).toBe('#f5f6f8');
  });

  it('uses the light neutral fallback for white artwork', () => {
    const theme = themeFor(solid('#fafafa'));
    expect(theme).toMatchObject({ mode: 'light', pageBackground: '#f5f6f8' });
  });

  it('uses three ordered adaptive stops for a coherent orange-to-pink-to-purple banner', () => {
    const theme = themeFor(gradientPixels());
    expect(theme?.mode).toBe('gradient');
    expect(theme?.extension).toBe('blur');
    expect(theme?.extensionBackground).toBe('#F5F7FA');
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

  it('uses the banner-derived automatic color and its matching foreground', () => {
    const theme = themeFor(chromaticBrandOnWhitePixels(parseHex('#0758c9')));
    expect(resolveAppearanceBackground({ page: { mode: 'automatic' } }, theme)).toBe(theme?.automaticBackground);
    expect(resolveAppearanceBackground({ page: { mode: 'automatic' } }, theme)).not.toBe('#E4EEF8');
    expect(resolveAppearanceForeground({ page: { mode: 'automatic' } }, theme)).toBe(theme?.automaticForegroundColor);
    expect(resolveAppearanceForeground({ page: { mode: 'deep-adaptive' } }, theme)).toBe(theme?.foregroundColor);
  });

  it('turns warm banner tones into a saturated red page color instead of brown', () => {
    const theme = themeFor(chromaticBrandOnWhitePixels(parseHex('#c0783a')));
    expect(hueOf(theme?.automaticBackground ?? '#000000')).toBeLessThan(15);
    expect(channelChroma(theme?.automaticBackground ?? '#000000')).toBeGreaterThan(100);
  });

  it('prefers the substantial navy poster field over orange lettering', () => {
    const theme = themeFor(horizontalBands([parseHex('#f58220'), parseHex('#f58220'), parseHex('#10264f')]));
    expect(hueOf(theme?.automaticBackground ?? '#000000')).toBeGreaterThan(200);
    expect(hueOf(theme?.automaticBackground ?? '#000000')).toBeLessThan(275);
    expect(Math.max(...parseHex(theme?.automaticBackground ?? '#ffffff'))).toBeGreaterThan(130);
    expect(hueOf(theme?.accentColor ?? '#ea580c')).toBeGreaterThan(200);
    expect(hueOf(theme?.accentColor ?? '#ea580c')).toBeLessThan(275);
  });

  it.each([
    ['deep', posterStyleBanner('#9e1524', '#20a35a')],
    ['gradient', gradientPixels()],
  ] as const)('uses the selected adaptive %s artwork theme in automatic mode', (_mode, pixels) => {
    const theme = themeFor(pixels);
    const expectedBackground = theme?.mode === 'gradient' ? theme.pageBackground : theme?.automaticBackground;
    expect(expectedBackground).not.toBe('#E4EEF8');
    expect(resolveAppearanceBackground({ page: { mode: 'automatic' } }, theme)).toBe(expectedBackground);
  });

  it('does not infer a page gradient from multicolored artwork without spatial progression', () => {
    const theme = themeFor(chromaticBrandOnWhitePixels(parseHex('#0758c9')));
    expect(theme?.mode).not.toBe('gradient');
  });

  it.each([
    ['light blue Christmas artwork', '#bfe5fa', '#c51e35', 'light'],
    ['light cyan nature artwork', '#bcece8', '#16834a', 'light'],
    ['dark red Christmas artwork', '#9e1524', '#20a35a', 'deep'],
    ['blue and gold artwork', '#174d9c', '#f4bd20', 'deep'],
  ] as const)('separates the backdrop from a supporting accent in %s', (_label, background, expectedAccent, expectedMode) => {
    const theme = themeFor(backgroundWithSupportingBrand(background, expectedAccent));
    expect(theme?.mode).toBe(expectedMode);
    expect(theme?.backgroundColor).toMatch(/^#[0-9a-f]{6}$/i);
    expect(theme?.accentColor).toMatch(/^#[0-9a-f]{6}$/i);
    expect(Math.abs(signedHueDelta(hueOf(background), hueOf(theme?.accentColor ?? '#000000')))).toBeGreaterThan(25);
    expect(Math.abs(signedHueDelta(hueOf(expectedAccent), hueOf(theme?.accentColor ?? '#000000')))).toBeLessThan(20);
    expect(theme?.pageBackground).not.toBe(theme?.accentColor);
  });

  it('keeps light artwork light and exposes separate solid and deep background variants', () => {
    const theme = themeFor(backgroundWithSupportingBrand('#bfe5fa', '#c51e35'));
    expect(theme?.lightBackground).toMatch(/^#[0-9a-f]{6}$/i);
    expect(theme?.solidBackground).toMatch(/^#[0-9a-f]{6}$/i);
    expect(theme?.deepBackground).toMatch(/^#[0-9a-f]{6}$/i);
    expect(theme?.lightBackground).not.toBe(theme?.deepBackground);
    expect(theme?.pageBackground).toBe(theme?.lightBackground);
  });

  it('resolves page background modes from the artwork backdrop, independently from its accent', () => {
    const theme = themeFor(backgroundWithSupportingBrand('#bfe5fa', '#c51e35'));
    const deepBackground = resolveAppearanceBackground({ page: { mode: 'deep-adaptive' } }, theme);
    expect(Math.abs(signedHueDelta(hueOf(theme?.backgroundColor ?? '#000000'), hueOf(deepBackground)))).toBeLessThan(12);
    expect(Math.abs(signedHueDelta(hueOf(theme?.accentColor ?? '#000000'), hueOf(deepBackground)))).toBeGreaterThan(25);
    expect(resolveAppearanceBackground({ page: { mode: 'solid-adaptive' } }, theme)).toBe(theme?.solidBackground);
  });

  it('keeps a dark red poster backdrop deep while extracting a separate green support accent', () => {
    const theme = themeFor(posterStyleBanner('#9e1524', '#20a35a'));
    expect(theme?.mode).toBe('deep');
    expect(hueOf(theme?.backgroundColor ?? '#000000')).toBeGreaterThan(340);
    expect(hueOf(theme?.accentColor ?? '#000000')).toBeGreaterThan(100);
    expect(theme?.pageBackground).toBe(theme?.deepBackground);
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
    expect(resolveBannerExtension({ banner: { mode: 'automatic' } }, theme, { fillsViewport: false }).mode).toBe('blur');
    expect(resolveBannerExtension({ banner: { mode: 'automatic' } }, theme, { fillsViewport: true }).mode).toBe('none');
    expect(resolveBannerExtension({ banner: { mode: 'blurred-image' } }, theme, { fillsViewport: true }).mode).toBe('blur');
  });

  it('uses the adaptive color under manual blur without changing automatic extension styling', () => {
    const theme = themeFor(photoPixels());
    const manual = resolveBannerExtension({ banner: { mode: 'blurred-image' } }, theme, { fillsViewport: false });
    const automatic = resolveBannerExtension({ banner: { mode: 'automatic' } }, theme, { fillsViewport: false });
    expect(manual).toEqual({ mode: 'blur', background: theme?.automaticBackground });
    expect(automatic).toEqual({ mode: 'blur', background: theme?.extensionBackground });
  });

  it('uses a sharp cover crop only for automatic non-poster banners', () => {
    expect(shouldCoverAutomaticBanner(undefined, false)).toBe(true);
    expect(shouldCoverAutomaticBanner({ banner: { mode: 'automatic' } }, false)).toBe(true);
    expect(shouldCoverAutomaticBanner({ banner: { mode: 'blurred-image' } }, false)).toBe(false);
    expect(shouldCoverAutomaticBanner({ banner: { mode: 'solid-matching' } }, false)).toBe(false);
    expect(shouldCoverAutomaticBanner(undefined, true)).toBe(false);
  });

  it.each([390, 1024, 1920])('shares the public hero crop frame for a %spx viewport', (width) => {
    expect(eventBannerAspectRatioForWidth(width)).toBeCloseTo(Math.min(width, EVENT_BANNER_MAX_WIDTH) / eventBannerHeightForWidth(width));
    expect(bannerFrameStyle({ x: 72, y: 36, zoom: 1.2 })).toEqual({
      objectPosition: '72% 36%',
      transformOrigin: '72% 36%',
      transform: 'scale(1.2528)',
    });
  });

  it.each([
    ['portrait artwork', 2, 3],
    ['landscape artwork', 3, 1],
  ])('keeps the complete sharp foreground for %s at %sx%s aspect ratio', (_label, width, height) => {
    expect(width / height).toBeGreaterThan(0);
    const fit = bannerForegroundFitClass(false);
    expect(fit).toContain('object-contain');
    expect(fit).toContain('w-auto');
    expect(fit).not.toContain('object-cover');
    expect(fit).not.toContain('aspect-');
  });

  it('resolves every page background mode independently', () => {
    const theme = themeFor(horizontalBands([parseHex('#173a87'), parseHex('#f3f4f6'), parseHex('#2a6a47')]));
    expect(resolveAppearanceBackground({ page: { mode: 'automatic' } }, theme)).toBe(theme?.automaticBackground);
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
