export type EventThemeMode = 'light' | 'solid' | 'deep' | 'gradient';
export type BannerExtensionMode = 'none' | 'solid' | 'deep' | 'gradient' | 'blur';

export type EventTheme = {
  mode: EventThemeMode;
  accentColor: string;
  backgroundColor: string;
  lightBackground: string;
  solidBackground: string;
  deepBackground: string;
  automaticBackground: string;
  automaticForegroundColor: string;
  pageBackground: string;
  foregroundColor: string;
  extension: BannerExtensionMode;
  extensionBackground: string;
  palette: string[];
  backgroundPalette: string[];
  accentPalette: string[];
  imageWidth: number;
  imageHeight: number;
};

export type EventAccentMode = 'automatic' | 'racedeck-default' | 'custom';
export type EventAccentSettings = { mode: EventAccentMode; color?: string };
export type EventAccentTokens = {
  color: string;
  foreground: string;
  text: string;
  hover: string;
  active: string;
  muted: string;
  focus: string;
};
export type EventAccentCssVariables = {
  '--event-accent': string;
  '--event-accent-foreground': string;
  '--event-accent-text': string;
  '--event-accent-hover': string;
  '--event-accent-active': string;
  '--event-accent-muted': string;
  '--event-accent-focus': string;
};

export const RACEDECK_DEFAULT_ACCENT = '#ea580c';

/** Resolve one event accent for public pages, preview, and registration. */
export function resolveEventAccent(settings: unknown, theme: EventTheme | null): EventAccentTokens {
  const accent = settings && typeof settings === 'object'
    ? (settings as { accent?: Partial<EventAccentSettings> }).accent
    : undefined;
  const custom = accent?.mode === 'custom' && accent.color && /^#[\da-f]{6}$/i.test(accent.color)
    ? accent.color.toLowerCase()
    : undefined;
  const color = accent?.mode === 'racedeck-default'
    ? RACEDECK_DEFAULT_ACCENT
    : custom ?? (accent?.mode === 'automatic' || !accent?.mode
      ? validHex(theme?.accentColor) ?? RACEDECK_DEFAULT_ACCENT
      : RACEDECK_DEFAULT_ACCENT);
  const rgb = parseHex(color);
  const foregroundCandidates = ['#ffffff', '#071b41', '#000000'] as const;
  const foreground = foregroundCandidates
    .map((candidate) => ({ color: candidate, contrast: contrastRatio(rgb, parseHex(candidate)) }))
    .sort((left, right) => right.contrast - left.contrast)[0].color;
  return {
    color,
    foreground,
    text: accentTextColor(color),
    hover: adjustAccent(color, -0.08),
    active: adjustAccent(color, -0.15),
    muted: blendHex(color, '#ffffff', 0.88),
    focus: color,
  };
}

export function eventAccentCssVariables(tokens: EventAccentTokens): EventAccentCssVariables {
  return {
    '--event-accent': tokens.color,
    '--event-accent-foreground': tokens.foreground,
    '--event-accent-text': tokens.text,
    '--event-accent-hover': tokens.hover,
    '--event-accent-active': tokens.active,
    '--event-accent-muted': tokens.muted,
    '--event-accent-focus': tokens.focus,
  };
}

function validHex(value?: string | null): string | undefined {
  return value && /^#[\da-f]{6}$/i.test(value) ? value.toLowerCase() : undefined;
}

function parseHex(hex: string): RGB {
  return {
    r: Number.parseInt(hex.slice(1, 3), 16),
    g: Number.parseInt(hex.slice(3, 5), 16),
    b: Number.parseInt(hex.slice(5, 7), 16),
  };
}

function adjustAccent(hex: string, amount: number) {
  const { h, s, l } = rgbToHsl(parseHex(hex));
  return toHex(hslToRgb(h, s, Math.max(0, Math.min(1, l + amount))));
}

function blendHex(foreground: string, background: string, backgroundShare: number) {
  const front = parseHex(foreground);
  const back = parseHex(background);
  return toHex({
    r: Math.round(front.r * (1 - backgroundShare) + back.r * backgroundShare),
    g: Math.round(front.g * (1 - backgroundShare) + back.g * backgroundShare),
    b: Math.round(front.b * (1 - backgroundShare) + back.b * backgroundShare),
  });
}

type RGB = { r: number; g: number; b: number };
type ColorBucket = { color: RGB; count: number };
export type EventThemePixelSamples = {
  width: number;
  height: number;
  pixels: Uint8ClampedArray;
  imageWidth?: number;
  imageHeight?: number;
};
type ImageAnalysis = {
  width: number;
  height: number;
  colors: ColorBucket[];
  leftEdge: RGB;
  leftEdgeShare: number;
  centerStrip: RGB;
  centerStripShare: number;
  rightEdge: RGB;
  rightEdgeShare: number;
  borderColor: RGB;
  borderShare: number;
  borderGlobalShare: number;
  bottomEdge: RGB;
  dominantShare: number;
  entropy: number;
  averageBrightness: number;
};

const analysisCache = new Map<string, Promise<EventTheme | null>>();
const resolvedThemeCache = new Map<string, EventTheme | null>();
const MAX_ANALYSIS_CACHE = 80;

function rgbToHsl({ r, g, b }: RGB) {
  const red = r / 255;
  const green = g / 255;
  const blue = b / 255;
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const delta = max - min;
  let hue = 0;
  let saturation = 0;
  const lightness = (max + min) / 2;

  if (delta > 0) {
    saturation = delta / (1 - Math.abs(2 * lightness - 1));
    if (max === red) hue = ((green - blue) / delta) % 6;
    else if (max === green) hue = (blue - red) / delta + 2;
    else hue = (red - green) / delta + 4;
    hue *= 60;
    if (hue < 0) hue += 360;
  }

  return { h: hue, s: saturation, l: lightness };
}

function hslToRgb(h: number, s: number, l: number): RGB {
  const chroma = (1 - Math.abs(2 * l - 1)) * s;
  const huePart = h / 60;
  const x = chroma * (1 - Math.abs((huePart % 2) - 1));
  let red = 0;
  let green = 0;
  let blue = 0;
  if (huePart < 1) [red, green] = [chroma, x];
  else if (huePart < 2) [red, green] = [x, chroma];
  else if (huePart < 3) [green, blue] = [chroma, x];
  else if (huePart < 4) [green, blue] = [x, chroma];
  else if (huePart < 5) [red, blue] = [x, chroma];
  else [red, blue] = [chroma, x];
  const match = l - chroma / 2;
  return {
    r: Math.round((red + match) * 255),
    g: Math.round((green + match) * 255),
    b: Math.round((blue + match) * 255),
  };
}

function toHex({ r, g, b }: RGB) {
  return `#${[r, g, b].map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
}

function themedBackground(color: RGB, mode: EventThemeMode) {
  const { h, s, l } = rgbToHsl(color);
  if (isNearNeutral(color)) {
    if (mode === 'deep') return l < 0.3 ? '#303744' : '#343d4b';
    if (mode === 'light') return l < 0.2 ? '#f1f3f6' : '#f5f6f8';
    if (l < 0.2) return '#303744';
    if (l > 0.88) return '#f5f6f8';
    return toHex(hslToRgb(h, 0.12, 0.78));
  }
  if (mode === 'light') {
    return toHex(hslToRgb(h, Math.min(0.42, Math.max(0.12, s * 0.48)), Math.max(0.88, l)));
  }
  const saturation = mode === 'deep'
    ? Math.min(0.78, Math.max(0.48, s * 0.9))
    : Math.min(0.72, Math.max(0.42, s * 0.82));
  const lightness = mode === 'deep'
    ? Math.min(0.38, Math.max(0.25, l * 0.72))
    : Math.min(0.74, Math.max(0.52, l));
  return toHex(hslToRgb(h, saturation, lightness));
}

function isNearNeutral(color: RGB) {
  const hsl = rgbToHsl(color);
  const chroma = Math.max(color.r, color.g, color.b) - Math.min(color.r, color.g, color.b);
  return hsl.s < 0.16 || chroma < 24;
}

function relativeLuminance(color: RGB) {
  const linear = [color.r, color.g, color.b].map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrastRatio(first: RGB, second: RGB) {
  const firstLuminance = relativeLuminance(first);
  const secondLuminance = relativeLuminance(second);
  return (Math.max(firstLuminance, secondLuminance) + 0.05) / (Math.min(firstLuminance, secondLuminance) + 0.05);
}

function foregroundFor(colors: RGB[]) {
  const navy = { r: 7, g: 27, b: 65 };
  const white = { r: 255, g: 255, b: 255 };
  const minNavyContrast = Math.min(...colors.map((color) => contrastRatio(navy, color)));
  const minWhiteContrast = Math.min(...colors.map((color) => contrastRatio(white, color)));
  return minNavyContrast >= 4.5 || minNavyContrast >= minWhiteContrast ? '#071b41' : '#ffffff';
}

function gradientStops(analysis: ImageAnalysis) {
  const centerDiffers = rgbDistance(analysis.centerStrip, analysis.leftEdge) >= 48
    && rgbDistance(analysis.centerStrip, analysis.rightEdge) >= 48;
  return centerDiffers
    ? [analysis.leftEdge, analysis.centerStrip, analysis.rightEdge]
    : [analysis.leftEdge, analysis.rightEdge];
}

function dominantColorInRegion(pixels: Uint8ClampedArray, width: number, height: number, predicate: (x: number, y: number) => boolean) {
  const histogram = new Map<string, ColorBucket>();
  let visibleCount = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!predicate(x, y)) continue;
      const index = (y * width + x) * 4;
      const alpha = pixels[index + 3] / 255;
      if (alpha < 0.55) continue;
      visibleCount += 1;
      const color = { r: pixels[index], g: pixels[index + 1], b: pixels[index + 2] };
      const key = quantizedKey(color);
      const bucket = histogram.get(key);
      if (bucket) {
        const n = bucket.count;
        bucket.color = {
          r: Math.round((bucket.color.r * n + color.r) / (n + 1)),
          g: Math.round((bucket.color.g * n + color.g) / (n + 1)),
          b: Math.round((bucket.color.b * n + color.b) / (n + 1)),
        };
        bucket.count += 1;
      } else histogram.set(key, { color, count: 1 });
    }
  }
  const buckets = Array.from(histogram.values());
  const colorful = buckets.filter(({ color }) => channelChroma(color) >= 36);
  const colorfulShare = colorful.reduce((sum, bucket) => sum + bucket.count, 0) / Math.max(1, visibleCount);
  // Prefer a substantial brand-color area over white lettering or gray text.
  // Small isolated accents never replace the region's dominant background.
  const candidates = colorfulShare >= 0.22 ? colorful : buckets;
  const dominant = candidates.sort((a, b) => b.count - a.count)[0];
  return {
    color: dominant?.color ?? { r: 241, g: 245, b: 249 },
    share: dominant && visibleCount ? dominant.count / visibleCount : 0,
  };
}

function channelChroma(color: RGB) {
  return Math.max(color.r, color.g, color.b) - Math.min(color.r, color.g, color.b);
}

function quantizedKey(color: RGB) {
  return [color.r, color.g, color.b].map((value) => Math.min(7, Math.floor(value / 32))).join(':');
}

function averagePixels(pixels: Uint8ClampedArray, width: number, height: number, predicate: (x: number, y: number) => boolean): RGB {
  let red = 0;
  let green = 0;
  let blue = 0;
  let weight = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!predicate(x, y)) continue;
      const index = (y * width + x) * 4;
      const alpha = pixels[index + 3] / 255;
      if (alpha < 0.5) continue;
      red += pixels[index] * alpha;
      green += pixels[index + 1] * alpha;
      blue += pixels[index + 2] * alpha;
      weight += alpha;
    }
  }
  return weight ? { r: Math.round(red / weight), g: Math.round(green / weight), b: Math.round(blue / weight) } : { r: 241, g: 245, b: 249 };
}

function analyzePixels(image: HTMLImageElement): ImageAnalysis {
  const sampleScale = Math.min(1, 72 / image.naturalWidth, 48 / image.naturalHeight);
  const width = Math.max(1, Math.round(image.naturalWidth * sampleScale));
  const height = Math.max(1, Math.round(image.naturalHeight * sampleScale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Canvas pixel analysis is unavailable');
  context.drawImage(image, 0, 0, width, height);
  const pixels = context.getImageData(0, 0, width, height).data;
  return analyzePixelBuffer(width, height, pixels, image.naturalWidth, image.naturalHeight);
}

function analyzePixelBuffer(width: number, height: number, pixels: Uint8ClampedArray, imageWidth: number, imageHeight: number): ImageAnalysis {
  const histogram = new Map<string, ColorBucket>();
  let visiblePixels = 0;
  let brightnessTotal = 0;

  for (let index = 0; index < pixels.length; index += 4) {
    const alpha = pixels[index + 3] / 255;
    if (alpha < 0.55) continue;
    const color = { r: pixels[index], g: pixels[index + 1], b: pixels[index + 2] };
    const brightness = (color.r * 0.2126 + color.g * 0.7152 + color.b * 0.0722) / 255;
    const key = quantizedKey(color);
    const bucket = histogram.get(key);
    if (bucket) {
      const n = bucket.count;
      bucket.color = {
        r: Math.round((bucket.color.r * n + color.r) / (n + 1)),
        g: Math.round((bucket.color.g * n + color.g) / (n + 1)),
        b: Math.round((bucket.color.b * n + color.b) / (n + 1)),
      };
      bucket.count += 1;
    } else histogram.set(key, { color, count: 1 });
    visiblePixels += 1;
    brightnessTotal += brightness;
  }

  if (!visiblePixels) throw new Error('Banner contains no visible pixels');
  const colors = Array.from(histogram.values()).sort((a, b) => b.count - a.count);
  const probabilities = colors.map((bucket) => bucket.count / visiblePixels);
  const entropy = probabilities.reduce((sum, probability) => sum + (probability > 0 ? -probability * Math.log(probability) : 0), 0)
    / Math.log(Math.max(2, colors.length));
  const edgeWidth = Math.max(1, Math.ceil(width * 0.1));
  const centerStart = Math.floor(width * 0.46);
  const centerEnd = Math.max(centerStart + 1, Math.ceil(width * 0.54));
  const bottomHeight = Math.max(1, Math.ceil(height * 0.12));
  const leftEdge = dominantColorInRegion(pixels, width, height, (x) => x < edgeWidth);
  const centerStrip = dominantColorInRegion(pixels, width, height, (x) => x >= centerStart && x < centerEnd);
  const rightEdge = dominantColorInRegion(pixels, width, height, (x) => x >= width - edgeWidth);
  const borderThicknessX = Math.max(1, Math.ceil(width * 0.1));
  const borderThicknessY = Math.max(1, Math.ceil(height * 0.12));
  const border = dominantColorInRegion(pixels, width, height, (x, y) =>
    x < borderThicknessX || x >= width - borderThicknessX || y < borderThicknessY || y >= height - borderThicknessY,
  );
  const borderGlobalShare = colors.reduce((share, bucket) =>
    share + (rgbDistance(bucket.color, border.color) <= 56 ? bucket.count : 0), 0) / visiblePixels;
  return {
    width: imageWidth,
    height: imageHeight,
    colors,
    leftEdge: leftEdge.color,
    leftEdgeShare: leftEdge.share,
    centerStrip: centerStrip.color,
    centerStripShare: centerStrip.share,
    rightEdge: rightEdge.color,
    rightEdgeShare: rightEdge.share,
    borderColor: border.color,
    borderShare: border.share,
    borderGlobalShare,
    bottomEdge: averagePixels(pixels, width, height, (_x, y) => y >= height - bottomHeight),
    dominantShare: colors[0]?.count / visiblePixels || 0,
    entropy,
    averageBrightness: brightnessTotal / visiblePixels,
  };
}

function rgbDistance(left: RGB, right: RGB) {
  return Math.sqrt((left.r - right.r) ** 2 + (left.g - right.g) ** 2 + (left.b - right.b) ** 2);
}

function signedHueDistance(from: number, to: number) {
  return ((to - from + 540) % 360) - 180;
}

function hasCoherentHorizontalGradient(analysis: ImageAnalysis) {
  const left = rgbToHsl(analysis.leftEdge);
  const center = rgbToHsl(analysis.centerStrip);
  const right = rgbToHsl(analysis.rightEdge);
  const edgeHueDistance = Math.abs(signedHueDistance(left.h, right.h));
  const leftToCenter = signedHueDistance(left.h, center.h);
  const centerToRight = signedHueDistance(center.h, right.h);
  const centerIsDistinct = rgbDistance(analysis.centerStrip, analysis.leftEdge) >= 48
    && rgbDistance(analysis.centerStrip, analysis.rightEdge) >= 48;
  const hueProgression = leftToCenter * centerToRight > 0
    && Math.abs(leftToCenter) >= 12
    && Math.abs(centerToRight) >= 12
    && Math.max(Math.abs(leftToCenter), Math.abs(centerToRight)) / Math.min(Math.abs(leftToCenter), Math.abs(centerToRight)) < 2.8;
  const coherentStrips = analysis.leftEdgeShare >= 0.24
    && analysis.rightEdgeShare >= 0.24
    && (!centerIsDistinct || analysis.centerStripShare >= 0.24);
  return coherentStrips
    && rgbDistance(analysis.leftEdge, analysis.rightEdge) >= 58
    && left.s >= 0.22 && right.s >= 0.22
    && (centerIsDistinct ? hueProgression : edgeHueDistance >= 42);
}

function chooseBannerExtension() {
  // The actual artwork is rendered as a soft, enlarged background layer by
  // EventBanner. Keep the fallback under that layer neutral and unobtrusive.
  return { extension: 'blur' as const, extensionBackground: '#F5F7FA' };
}

const AUTOMATIC_PAGE_FALLBACK = '#E4EEF8';

function automaticAdaptiveBackground(color?: RGB) {
  if (!color) return AUTOMATIC_PAGE_FALLBACK;
  const { h, s, l } = rgbToHsl(color);
  const saturation = Math.min(0.76, Math.max(0.52, s));
  // Give Automatic a deliberate page color from the banner's strongest
  // chromatic area. Neutral sky/lettering should not wash the page to white;
  // warm orange/brown poster clusters shift to a saturated red instead.
  if (h >= 12 && h <= 58) return toHex(hslToRgb(8, 0.7, 0.37));
  if (h >= 165 && h <= 205) {
    const lightness = l >= 0.62 ? 0.88 : Math.min(0.34, Math.max(0.22, l * 1.4));
    return toHex(hslToRgb(h, Math.min(0.62, Math.max(0.38, s)), lightness));
  }
  if (h >= 95 && h < 165) {
    const lightness = l >= 0.62 ? 0.82 : Math.min(0.38, Math.max(0.24, l * 1.4));
    return toHex(hslToRgb(h, Math.min(0.62, Math.max(0.42, s)), lightness));
  }
  if (h >= 205 && h < 290) {
    // Keep dark blue banners readable as a page surface. The previous 0.30
    // floor looked nearly black beside the banner; a mid-blue tint matches
    // the artwork while leaving white event cards clearly separated.
    const lightness = l < 0.42 ? Math.min(0.42, Math.max(0.38, l * 1.8)) : 0.42;
    return toHex(hslToRgb(h, saturation, lightness));
  }
  if (h >= 290 || h < 12) return toHex(hslToRgb(h, saturation, h >= 290 ? 0.4 : 0.35));
  return toHex(hslToRgb(h, saturation, 0.5));
}

function colorPriority(bucket: ColorBucket, totalPixels: number, preferBrandColors: boolean) {
  const share = bucket.count / Math.max(1, totalPixels);
  if (!preferBrandColors) return share;
  const { s, l } = rgbToHsl(bucket.color);
  // Give meaningful chromatic clusters a modest advantage over large white
  // canvases and gray lettering, while keeping area as the primary signal.
  const saturationWeight = 0.45 + s * 0.95;
  const highlightPenalty = l > 0.96 ? 0.35 : 1;
  const deepBlackPenalty = l < 0.035 ? 0.7 : 1;
  return share * saturationWeight * highlightPenalty * deepBlackPenalty;
}

function distinctHexPalette(colors: RGB[], limit = 8, minimumDistance = 42) {
  const result: RGB[] = [];
  for (const color of colors) {
    if (!result.some((existing) => rgbDistance(existing, color) < minimumDistance)) result.push(color);
    if (result.length >= limit) break;
  }
  return result.map(toHex);
}

function saturatedBackgroundVariation(color: RGB) {
  const { h, s } = rgbToHsl(color);
  return hslToRgb(h, Math.min(0.62, Math.max(0.34, s)), 0.72);
}

function accentWithWhiteContrast(color: RGB) {
  const { h, s, l } = rgbToHsl(color);
  let candidate = color;
  let lightness = l;
  while (contrastRatio(candidate, { r: 255, g: 255, b: 255 }) < 3 && lightness > 0.24) {
    lightness -= 0.045;
    candidate = hslToRgb(h, Math.max(s, 0.42), lightness);
  }
  return toHex(candidate);
}

function accentTextColor(hex: string) {
  const { h, s, l } = rgbToHsl(parseHex(hex));
  let candidate = parseHex(hex);
  let lightness = l;
  while (contrastRatio(candidate, { r: 255, g: 255, b: 255 }) < 4.5 && lightness > 0.16) {
    lightness -= 0.035;
    candidate = hslToRgb(h, Math.max(s, 0.42), lightness);
  }
  return contrastRatio(candidate, { r: 255, g: 255, b: 255 }) >= 4.5 ? toHex(candidate) : '#071b41';
}

function chooseTheme(analysis: ImageAnalysis): EventTheme {
  const totalPixels = analysis.colors.reduce((sum, color) => sum + color.count, 0);
  const chromaticClusters = analysis.colors.filter((bucket) => {
    const hsl = rgbToHsl(bucket.color);
    return channelChroma(bucket.color) >= 40 && hsl.s >= 0.2 && hsl.l >= 0.08 && hsl.l <= 0.94;
  });
  const chromaticShare = chromaticClusters.reduce((sum, bucket) => sum + bucket.count, 0) / Math.max(1, totalPixels);
  const preferBrandColors = chromaticShare >= 0.1 && chromaticClusters.some((bucket) => bucket.count / Math.max(1, totalPixels) >= 0.035);
  const colorCandidates = preferBrandColors ? chromaticClusters : analysis.colors;
  const rankedColors = colorCandidates
    .filter((bucket) => bucket.count / Math.max(1, totalPixels) >= 0.025)
    .sort((left, right) => colorPriority(right, totalPixels, preferBrandColors) - colorPriority(left, totalPixels, preferBrandColors));
  const selectedColors = rankedColors.length ? rankedColors : analysis.colors;
  const globalBackground = analysis.colors[0]?.color ?? { r: 59, g: 79, b: 105 };
  const borderIsRepresentative = analysis.borderShare >= 0.2 && analysis.borderGlobalShare >= 0.12;
  const background = borderIsRepresentative ? analysis.borderColor : globalBackground;
  const backgroundHsl = rgbToHsl(background);
  const backgroundHue = backgroundHsl.h;

  // Find a supporting foreground brand color separately from the large-area
  // backdrop. Prefer actual image clusters with a distinct hue, then darken a
  // pastel accent only enough to remain visible on the white content cards.
  const accentCandidates = chromaticClusters
    .filter((bucket) => bucket.count / Math.max(1, totalPixels) >= 0.015)
    .map((bucket) => {
      const { h, s, l } = rgbToHsl(bucket.color);
      const hueSeparation = Math.abs(signedHueDistance(backgroundHue, h));
      const backgroundLike = hueSeparation < 20 && rgbDistance(bucket.color, background) < 88;
      const share = bucket.count / Math.max(1, totalPixels);
      const score = share * (0.65 + s) * (hueSeparation >= 28 ? 1.4 : 0.72) * (l >= 0.18 && l <= 0.82 ? 1.08 : 0.82);
      return { bucket, score, backgroundLike };
    });
  const vividAccentCandidates = accentCandidates.filter(({ bucket }) => {
    const { h, s } = rgbToHsl(bucket.color);
    return !(h >= 12 && h <= 52 && s < 0.62);
  });
  const accentPool = vividAccentCandidates.length ? vividAccentCandidates : accentCandidates;
  const nonBackgroundAccents = accentPool.filter(({ backgroundLike }) => !backgroundLike);
  const rankedAccents = (nonBackgroundAccents.length ? nonBackgroundAccents : accentCandidates)
    .sort((left, right) => right.score - left.score);
  const leadingAccent = rankedAccents[0]?.bucket.color;
  // When warm event lettering sits over a substantial navy banner, use the
  // banner's blue identity for automatic controls instead of repeating the
  // lettering color. This keeps primary actions legible and visually tied to
  // the dominant artwork field. Warm-only artwork still keeps its warm accent.
  const leadingAccentHue = leadingAccent ? rgbToHsl(leadingAccent).h : -1;
  const warmAccent = leadingAccentHue >= 12 && leadingAccentHue <= 58;
  const substantialDarkBlueAccent = warmAccent
    ? chromaticClusters
      .filter((bucket) => {
        const { h, l } = rgbToHsl(bucket.color);
        return h >= 200 && h <= 275 && l <= 0.56 && bucket.count / Math.max(1, totalPixels) >= 0.06;
      })
      .sort((left, right) => right.count - left.count)[0]?.color
    : undefined;
  const rawAccent = substantialDarkBlueAccent ?? leadingAccent ?? selectedColors[0]?.color ?? background;
  const accentIsNeutral = isNearNeutral(rawAccent);
  const accentColor = !rankedAccents.length
    ? RACEDECK_DEFAULT_ACCENT
    : accentIsNeutral
      ? rgbToHsl(rawAccent).l < 0.2 ? '#303744' : '#64748b'
      : accentWithWhiteContrast(rawAccent);

  // Select a reliable chromatic cluster for a subtle automatic page tint.
  // Ignore near-black, near-white, and muddy/neutral clusters; retain the
  // neutral fallback when the artwork offers no suitable brand color.
  const rankedAutomaticBackgrounds = chromaticClusters
    .filter((bucket) => {
      const { s, l } = rgbToHsl(bucket.color);
      const share = bucket.count / Math.max(1, totalPixels);
      const isMuddyNeutral = s < 0.24 || (rgbToHsl(bucket.color).h >= 12 && rgbToHsl(bucket.color).h <= 52 && s < 0.38);
      return share >= 0.025 && s >= 0.24 && l >= 0.12 && l <= 0.9 && !isMuddyNeutral;
    })
    .sort((left, right) => colorPriority(right, totalPixels, true) - colorPriority(left, totalPixels, true));
  const leadingAutomaticColor = rankedAutomaticBackgrounds[0]?.color;
  const leadingHue = leadingAutomaticColor ? rgbToHsl(leadingAutomaticColor).h : -1;
  const hasWarmLead = leadingHue >= 12 && leadingHue <= 58;
  const substantialDarkBlue = hasWarmLead
    ? chromaticClusters
      .filter((bucket) => {
        const { h, l } = rgbToHsl(bucket.color);
        return h >= 200 && h <= 275 && l <= 0.56 && bucket.count / Math.max(1, totalPixels) >= 0.06;
      })
      .sort((left, right) => right.count - left.count)[0]?.color
    : undefined;
  // Orange race lettering can occupy more pixels than the navy poster field.
  // Prefer a substantial dark-blue field in that case, while retaining red
  // for warm artwork that has no meaningful cool background color.
  const automaticBackgroundColor = substantialDarkBlue ?? leadingAutomaticColor;
  const automaticBackground = automaticAdaptiveBackground(automaticBackgroundColor);
  const automaticForegroundColor = foregroundFor([parseHex(automaticBackground)]);

  // Strongly saturated, low-lightness backdrops often belong to dense poster
  // artwork. Treat them as deep even when the poster is mostly one red/blue
  // field and its entropy is low; entropy alone misses those designs.
  const darkCinematic = backgroundHsl.l <= 0.34
    || (backgroundHsl.s >= 0.68 && backgroundHsl.l <= 0.42)
    || (backgroundHsl.s >= 0.68 && backgroundHsl.l <= 0.48 && analysis.entropy >= 0.48);
  const complexDarkArtwork = analysis.entropy > 0.68 && analysis.dominantShare < 0.3
    && chromaticShare >= 0.16 && analysis.averageBrightness < 0.58;
  const lightIdentity = backgroundHsl.l >= 0.72;
  const spatialGradient = hasCoherentHorizontalGradient(analysis);
  const mode: EventThemeMode = spatialGradient
    ? 'gradient'
    : darkCinematic || complexDarkArtwork
      ? 'deep'
      : lightIdentity
        ? 'light'
        : 'solid';

  const { extension, extensionBackground } = chooseBannerExtension();

  const neutralClusters = analysis.colors.filter(({ color }) => isNearNeutral(color));
  const extractedBrandColors = chromaticClusters
    .slice()
    .sort((left, right) => colorPriority(right, totalPixels, true) - colorPriority(left, totalPixels, true))
    .map(({ color }) => color);
  const palette = distinctHexPalette([
    background,
    ...selectedColors.map((bucket) => bucket.color),
    ...extractedBrandColors,
    ...neutralClusters.map((bucket) => bucket.color),
  ]);
  const backgroundPalette = distinctHexPalette([
    parseHex(themedBackground(background, 'light')),
    saturatedBackgroundVariation(background),
    parseHex(themedBackground(background, 'solid')),
    parseHex(themedBackground(background, 'deep')),
    ...extractedBrandColors.slice(0, 4).map(saturatedBackgroundVariation),
    ...(mode === 'gradient' ? gradientStops(analysis) : []),
    ...neutralClusters.slice(0, 3).map(({ color }) => color),
    { r: 241, g: 245, b: 249 },
  ], 8, 32);
  const accentPalette = distinctHexPalette([
    accentColor,
    ...rankedAccents.map(({ bucket }) => accentWithWhiteContrast(bucket.color)),
  ].map(parseHex), 8, 38);
  if (mode === 'gradient') {
    const stops = gradientStops(analysis);
    const themedStops = stops.map((color) => themedBackground(color, 'solid'));
    const step = 100 / Math.max(1, themedStops.length - 1);
    const colorStops = themedStops.map((color, index) => `${color} ${Math.round(step * index)}%`);
    const pageBackground = `linear-gradient(110deg, ${colorStops.join(', ')})`;
    return {
      mode,
      accentColor,
      backgroundColor: toHex(background),
      lightBackground: themedBackground(background, 'light'),
      solidBackground: themedBackground(background, 'solid'),
      deepBackground: themedBackground(background, 'deep'),
      automaticBackground,
      automaticForegroundColor,
      pageBackground,
      foregroundColor: foregroundFor(themedStops.map((color) => ({
        r: Number.parseInt(color.slice(1, 3), 16),
        g: Number.parseInt(color.slice(3, 5), 16),
        b: Number.parseInt(color.slice(5, 7), 16),
      }))),
      extension,
      extensionBackground,
      palette,
      backgroundPalette,
      accentPalette,
      imageWidth: analysis.width,
      imageHeight: analysis.height,
    };
  }

  return {
    mode,
    accentColor,
    backgroundColor: toHex(background),
    lightBackground: themedBackground(background, 'light'),
    solidBackground: themedBackground(background, 'solid'),
    deepBackground: themedBackground(background, 'deep'),
    automaticBackground,
    automaticForegroundColor,
    pageBackground: themedBackground(background, mode),
    foregroundColor: foregroundFor([(() => {
      const color = themedBackground(background, mode);
      return {
        r: Number.parseInt(color.slice(1, 3), 16),
        g: Number.parseInt(color.slice(3, 5), 16),
        b: Number.parseInt(color.slice(5, 7), 16),
      };
    })()]),
    extension,
    extensionBackground,
    palette,
    backgroundPalette,
    accentPalette,
    imageWidth: analysis.width,
    imageHeight: analysis.height,
  };
}

/**
 * Deterministic pixel-only seam for regression tests. `pixels` must be row-major
 * RGBA samples, already downsampled to `width` × `height`; it performs no DOM or
 * network work, so palette heuristics can be tested with synthetic artwork.
 */
export function analyzeEventThemeSamples(samples: EventThemePixelSamples): EventTheme | null {
  const { width, height, pixels } = samples;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || pixels.length !== width * height * 4) {
    return null;
  }
  try {
    return chooseTheme(analyzePixelBuffer(width, height, pixels, samples.imageWidth ?? width, samples.imageHeight ?? height));
  } catch {
    return null;
  }
}

function loadTheme(url: string): Promise<EventTheme | null> {
  return new Promise((resolve) => {
    const image = new window.Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => {
      try {
        resolve(chooseTheme(analyzePixels(image)));
      } catch {
        resolve(null);
      }
    };
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

export function analyzeEventBanner(url: string): Promise<EventTheme | null> {
  const existing = analysisCache.get(url);
  if (existing) return existing;
  const request = loadTheme(url)
    .catch(() => null)
    .then((theme) => {
      // An upload change or failed-image fallback may invalidate this URL while
      // its request is still in flight. Only the current request may repopulate
      // the resolved cache; stale completions must not override newer state.
      if (analysisCache.get(url) === request) resolvedThemeCache.set(url, theme);
      return theme;
    });
  analysisCache.set(url, request);
  if (analysisCache.size > MAX_ANALYSIS_CACHE) {
    const oldest = analysisCache.keys().next().value;
    if (oldest) {
      analysisCache.delete(oldest);
      resolvedThemeCache.delete(oldest);
    }
  }
  return request;
}

export function getCachedEventBannerTheme(url: string) {
  return resolvedThemeCache.get(url);
}

export function invalidateEventBannerTheme(url?: string) {
  if (url) {
    analysisCache.delete(url);
    resolvedThemeCache.delete(url);
  } else {
    analysisCache.clear();
    resolvedThemeCache.clear();
  }
}
