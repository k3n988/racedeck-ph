export type EventThemeMode = 'solid' | 'deep' | 'gradient';
export type BannerExtensionMode = 'none' | 'solid' | 'deep' | 'gradient' | 'blur';

export type EventTheme = {
  mode: EventThemeMode;
  accentColor: string;
  pageBackground: string;
  foregroundColor: string;
  extension: BannerExtensionMode;
  extensionBackground: string;
  palette: string[];
  imageWidth: number;
  imageHeight: number;
};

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
    if (mode === 'deep') return l < 0.3 ? '#414852' : '#858b95';
    if (l < 0.2) return '#303744';
    if (l > 0.88) return '#f5f6f8';
    return toHex(hslToRgb(h, 0.12, 0.78));
  }
  const saturation = mode === 'deep'
    ? Math.min(0.68, Math.max(0.5, s * 0.82))
    : Math.min(0.68, Math.max(0.52, s * 0.86));
  const lightness = mode === 'deep' ? 0.62 : 0.64;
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
    bottomEdge: averagePixels(pixels, width, height, (_x, y) => y >= height - bottomHeight),
    dominantShare: colors[0]?.count / visiblePixels || 0,
    entropy,
    averageBrightness: brightnessTotal / visiblePixels,
  };
}

function rgbDistance(left: RGB, right: RGB) {
  return Math.sqrt((left.r - right.r) ** 2 + (left.g - right.g) ** 2 + (left.b - right.b) ** 2);
}

function midpointColor(left: RGB, right: RGB): RGB {
  return {
    r: Math.round((left.r + right.r) / 2),
    g: Math.round((left.g + right.g) / 2),
    b: Math.round((left.b + right.b) / 2),
  };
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

function hasUsefulExtensionGradient(analysis: ImageAnalysis) {
  const stableStrips = analysis.dominantShare >= 0.22
    && analysis.leftEdgeShare >= 0.24
    && analysis.centerStripShare >= 0.24
    && analysis.rightEdgeShare >= 0.24;
  const horizontalVariation = rgbDistance(analysis.leftEdge, analysis.centerStrip)
    + rgbDistance(analysis.centerStrip, analysis.rightEdge);
  return stableStrips && horizontalVariation >= 100
    && rgbDistance(analysis.leftEdge, analysis.rightEdge) >= 54;
}

function deepExtensionColor(color: RGB) {
  const { h, s, l } = rgbToHsl(color);
  const deepLightness = l < 0.28 ? Math.max(0.2, l * 0.86) : Math.min(0.42, Math.max(0.27, l * 0.62));
  return toHex(hslToRgb(h, Math.min(0.78, Math.max(0.38, s)), deepLightness));
}

function chooseBannerExtension(analysis: ImageAnalysis, chromaticShare: number) {
  const edgeHueDifference = Math.abs(signedHueDistance(rgbToHsl(analysis.leftEdge).h, rgbToHsl(analysis.rightEdge).h));
  const leftHsl = rgbToHsl(analysis.leftEdge);
  const rightHsl = rgbToHsl(analysis.rightEdge);
  const edgeDistance = rgbDistance(analysis.leftEdge, analysis.rightEdge);
  const uniformEdges = edgeDistance < 46 || (edgeDistance < 90 && edgeHueDifference < 24
    && analysis.leftEdgeShare >= 0.24 && analysis.rightEdgeShare >= 0.24);
  const neutralEdges = isNearNeutral(analysis.leftEdge) && isNearNeutral(analysis.rightEdge);
  const coherentBrandEdges = uniformEdges && !neutralEdges
    && leftHsl.s >= 0.3 && rightHsl.s >= 0.3 && edgeHueDifference < 44;
  const photographic = analysis.entropy > 0.68 && analysis.dominantShare < 0.3 && chromaticShare >= 0.12;
  const brandColor = coherentBrandEdges
    ? midpointColor(analysis.leftEdge, analysis.rightEdge)
    : analysis.colors.find((bucket) => rgbToHsl(bucket.color).s >= 0.3)?.color ?? analysis.leftEdge;

  // Extension selection is intentionally independent from the page background
  // mode: page tone is selected below from the broader banner palette.
  if (hasCoherentHorizontalGradient(analysis) || hasUsefulExtensionGradient(analysis)) {
    const gradient = `linear-gradient(90deg, ${toHex(analysis.leftEdge)} 0%, ${toHex(analysis.centerStrip)} 50%, ${toHex(analysis.rightEdge)} 100%)`;
    return { extension: 'gradient' as const, extensionBackground: gradient };
  }
  if (photographic) {
    return { extension: 'blur' as const, extensionBackground: toHex(midpointColor(analysis.leftEdge, analysis.rightEdge)) };
  }
  if (coherentBrandEdges && (leftHsl.l >= 0.36 || rightHsl.l >= 0.36)) {
    return { extension: 'deep' as const, extensionBackground: deepExtensionColor(brandColor) };
  }
  if (uniformEdges || neutralEdges) {
    return { extension: 'solid' as const, extensionBackground: toHex(midpointColor(analysis.leftEdge, analysis.rightEdge)) };
  }
  if (analysis.entropy > 0.56 && chromaticShare >= 0.14) {
    return { extension: 'blur' as const, extensionBackground: toHex(midpointColor(analysis.leftEdge, analysis.rightEdge)) };
  }
  if (chromaticShare >= 0.2 && Math.max(leftHsl.s, rightHsl.s) >= 0.3) {
    return { extension: 'deep' as const, extensionBackground: deepExtensionColor(brandColor) };
  }
  return { extension: 'solid' as const, extensionBackground: toHex(midpointColor(analysis.leftEdge, analysis.rightEdge)) };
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
  const primary = selectedColors[0]?.color ?? { r: 59, g: 79, b: 105 };
  const primaryHsl = rgbToHsl(primary);
  const primaryShare = selectedColors[0]?.count / Math.max(1, totalPixels) || analysis.dominantShare;
  const complex = analysis.entropy > 0.68 && primaryShare < 0.28 && chromaticShare >= 0.16;
  const primaryIsNeutral = isNearNeutral(primary);
  const veryBright = !primaryIsNeutral && analysis.averageBrightness > 0.78 && primaryHsl.s > 0.14;
  const spatialGradient = hasCoherentHorizontalGradient(analysis);
  const mode: EventThemeMode = spatialGradient
    ? 'gradient'
    : complex || veryBright
      ? 'deep'
      : 'solid';

  const accentColor = primaryIsNeutral
    ? primaryHsl.l < 0.2 ? '#303744' : '#64748b'
    : toHex(primary);

  const { extension, extensionBackground } = chooseBannerExtension(analysis, chromaticShare);

  const palette = selectedColors.slice(0, 6).map((bucket) => toHex(bucket.color));
  if (mode === 'gradient') {
    const stops = gradientStops(analysis);
    const themedStops = stops.map((color) => themedBackground(color, 'solid'));
    const step = 100 / Math.max(1, themedStops.length - 1);
    const colorStops = themedStops.map((color, index) => `${color} ${Math.round(step * index)}%`);
    const pageBackground = `linear-gradient(110deg, ${colorStops.join(', ')})`;
    return {
      mode,
      accentColor,
      pageBackground,
      foregroundColor: foregroundFor(themedStops.map((color) => ({
        r: Number.parseInt(color.slice(1, 3), 16),
        g: Number.parseInt(color.slice(3, 5), 16),
        b: Number.parseInt(color.slice(5, 7), 16),
      }))),
      extension,
      extensionBackground,
      palette,
      imageWidth: analysis.width,
      imageHeight: analysis.height,
    };
  }

  return {
    mode,
    accentColor,
    pageBackground: themedBackground(primary, mode),
    foregroundColor: foregroundFor([(() => {
      const color = themedBackground(primary, mode);
      return {
        r: Number.parseInt(color.slice(1, 3), 16),
        g: Number.parseInt(color.slice(3, 5), 16),
        b: Number.parseInt(color.slice(5, 7), 16),
      };
    })()]),
    extension,
    extensionBackground,
    palette,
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
