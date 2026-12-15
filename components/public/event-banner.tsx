'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { bannerFrameStyle } from '@/lib/events/banner-frame';
import { analyzeEventBanner, getCachedEventBannerTheme, invalidateEventBannerTheme, type EventTheme } from '@/lib/public/event-theme';

type EventBannerProps = {
  bannerUrl: string | null;
  alt: string;
  fallbackText: string;
  posterFallback?: boolean | null;
  positionX?: number | null;
  positionY?: number | null;
  zoom?: number | null;
  onThemeChange?: (theme: EventTheme | null) => void;
  onAccentChange?: (color: string | null) => void;
  topLeftContent?: ReactNode;
  variant?: 'full' | 'contained';
  appearanceSettings?: unknown;
};

const fallbackBackground = '#f1f5f9';
export function resolveAppearanceBackground(settings: unknown, theme: EventTheme | null) {
  const page = (settings && typeof settings === 'object' ? (settings as { page?: { mode?: string; color?: string; gradientStart?: string; gradientEnd?: string } }).page : undefined);
  const color = (value?: string) => value && /^#[\da-f]{6}$/i.test(value) ? value : undefined;
  const solidColor = (value?: string) => color(value) ?? value?.match(/#[\da-f]{6}/i)?.[0];
  const brand = color(theme?.accentColor) ?? '#f1f5f9';
  const adaptiveSolid = solidColor(theme?.pageBackground) ?? brand;
  const adaptiveExtension = solidColor(theme?.extensionBackground) ?? brand;
  const darken = (hex: string, factor: number) => {
    const n = Number.parseInt(hex.slice(1), 16);
    return `#${[n >> 16, (n >> 8) & 255, n & 255].map(channel => Math.round(channel * factor).toString(16).padStart(2,'0')).join('')}`;
  };
  if (page?.mode === 'custom-solid') return color(page.color) ?? adaptiveSolid;
  if (page?.mode === 'custom-gradient') return `linear-gradient(135deg, ${color(page.gradientStart) ?? adaptiveSolid}, ${color(page.gradientEnd) ?? adaptiveExtension})`;
  if (page?.mode === 'deep-adaptive') return darken(brand, .48);
  if (page?.mode === 'adaptive-gradient') return `linear-gradient(135deg, ${adaptiveSolid}, ${adaptiveExtension ?? darken(brand,.55)})`;
  if (page?.mode === 'solid-adaptive') return adaptiveSolid;
  return theme?.pageBackground ?? fallbackBackground;
}

export function EventBanner({
  bannerUrl,
  alt,
  fallbackText,
  posterFallback = false,
  positionX,
  positionY,
  zoom,
  onThemeChange,
  onAccentChange,
  topLeftContent,
  variant = 'full',
  appearanceSettings,
}: EventBannerProps) {
  // Keep the server and hydration render identical; runtime-only cached colors
  // are applied in the effect below before starting any new image analysis.
  const [theme, setTheme] = useState<EventTheme | null>(null);
  const [viewportWidth, setViewportWidth] = useState<number | null>(null);
  const [fillsViewport, setFillsViewport] = useState(false);
  const [failedBannerUrl, setFailedBannerUrl] = useState<string | null>(null);
  const [loadedBannerUrl, setLoadedBannerUrl] = useState<string | null>(null);
  const [failedExtensionUrl, setFailedExtensionUrl] = useState<string | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const previousBannerUrl = useRef<string | null>(null);
  const handledErrorUrl = useRef<string | null>(null);

  const updateImageFit = useCallback(() => {
    const section = sectionRef.current;
    const image = imageRef.current;
    if (!section || !image || !image.naturalWidth || !image.naturalHeight) return;
    const sectionWidth = section.getBoundingClientRect().width;
    const imageWidth = image.getBoundingClientRect().width;
    const frame = image.parentElement;
    const frameStyle = frame ? window.getComputedStyle(frame) : null;
    const horizontalPadding = frameStyle
      ? Number.parseFloat(frameStyle.paddingLeft) + Number.parseFloat(frameStyle.paddingRight)
      : 0;
    const availableWidth = Math.min(sectionWidth, (frame?.clientWidth ?? sectionWidth) - horizontalPadding);
    setFillsViewport(imageWidth >= availableWidth - 2);
  }, []);

  const handleBannerError = useCallback(() => {
    if (!bannerUrl) return;
    if (handledErrorUrl.current === bannerUrl) return;
    handledErrorUrl.current = bannerUrl;
    setFailedBannerUrl(bannerUrl);
    setLoadedBannerUrl(null);
    setTheme(null);
    setFillsViewport(false);
    invalidateEventBannerTheme(bannerUrl);
    onThemeChange?.(null);
    onAccentChange?.(null);
  }, [bannerUrl, onAccentChange, onThemeChange]);

  useEffect(() => {
    const syncViewportWidth = () => setViewportWidth(document.documentElement.clientWidth);
    syncViewportWidth();
    window.addEventListener('resize', syncViewportWidth);
    const cachedThemeResult = bannerUrl ? getCachedEventBannerTheme(bannerUrl) : undefined;
    const hasResolvedTheme = cachedThemeResult !== undefined;
    const cachedTheme = cachedThemeResult ?? null;
    setTheme(cachedTheme);
    setFillsViewport(false);
    if (previousBannerUrl.current && previousBannerUrl.current !== bannerUrl) {
      invalidateEventBannerTheme(previousBannerUrl.current);
    }
    previousBannerUrl.current = bannerUrl;
    onThemeChange?.(cachedTheme);
    onAccentChange?.(cachedTheme?.accentColor ?? null);
    if (!bannerUrl) {
      return () => window.removeEventListener('resize', syncViewportWidth);
    }
    const preloadedImage = imageRef.current;
    if (preloadedImage?.complete) {
      if (preloadedImage.naturalWidth === 0) {
        // A fast 404 can finish before React hydrates and attaches `onError`.
        // Inspect the already-complete image so the broken browser placeholder
        // is replaced after hydration as well.
        handleBannerError();
        return () => window.removeEventListener('resize', syncViewportWidth);
      }
      setLoadedBannerUrl(bannerUrl);
      updateImageFit();
    }
    let active = true;
    if (!hasResolvedTheme) {
      void analyzeEventBanner(bannerUrl).then((result) => {
        if (!active) return;
        setTheme(result);
        onThemeChange?.(result);
        onAccentChange?.(result?.accentColor ?? null);
      });
    }
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(updateImageFit);
    if (sectionRef.current) observer?.observe(sectionRef.current);
    if (imageRef.current) observer?.observe(imageRef.current);
    updateImageFit();
    return () => {
      active = false;
      observer?.disconnect();
      window.removeEventListener('resize', syncViewportWidth);
    };
  }, [bannerUrl, handleBannerError, onAccentChange, onThemeChange, updateImageFit, variant]);

  const frameStyle = posterFallback ? undefined : bannerFrameStyle({ x: positionX, y: positionY, zoom });
  const imageFailed = Boolean(bannerUrl && failedBannerUrl === bannerUrl);
  const displayBannerUrl = imageFailed ? null : bannerUrl;
  const imageReady = Boolean(displayBannerUrl && loadedBannerUrl === displayBannerUrl);
  const settings = appearanceSettings && typeof appearanceSettings === 'object' ? appearanceSettings as { banner?: { mode?: string; color?: string } } : null;
  const bannerMode = settings?.banner?.mode;
  const bannerColor = settings?.banner?.color && /^#[\da-f]{6}$/i.test(settings.banner.color) ? settings.banner.color : undefined;
  const extension = imageFailed || fillsViewport ? 'none' : bannerMode === 'blurred-image' ? 'blur' : bannerMode === 'solid-matching' ? 'solid' : bannerMode === 'deep-adaptive' ? 'deep' : bannerMode === 'adaptive-gradient' ? 'gradient' : theme?.extension ?? 'solid';
  const blurExtensionActive = Boolean(extension === 'blur' && imageReady && failedExtensionUrl !== displayBannerUrl);
  const brandColor = theme?.accentColor && /^#[\da-f]{6}$/i.test(theme.accentColor) ? theme.accentColor : '#f1f5f9';
  const darkBrand = `#${[1,3,5].map(index=>Math.round(Number.parseInt(brandColor.slice(index,index+2),16)*.48).toString(16).padStart(2,'0')).join('')}`;
  const autoExtensionBackground = theme?.extensionBackground ?? fallbackBackground;
  const autoSolidExtension = autoExtensionBackground.match(/#[\da-f]{6}/i)?.[0] ?? brandColor;
  const extensionBackground = extension === 'gradient'
    ? `linear-gradient(90deg, ${brandColor}, ${darkBrand})`
    : extension === 'deep'
      ? darkBrand
      : bannerMode === 'solid-matching'
        ? bannerColor ?? autoSolidExtension
        : bannerColor ?? autoExtensionBackground;
  const sectionClass = variant === 'full'
    ? 'relative isolate left-1/2 w-screen max-w-[100vw] -translate-x-1/2 overflow-hidden'
    : 'relative isolate w-full overflow-hidden';
  const bannerHeight = 'h-[clamp(9rem,27vw,18rem)]';

  return (
    <section
      ref={sectionRef}
      aria-label="Event banner"
      className={sectionClass}
      style={{
        background: extension === 'none' ? 'transparent' : extensionBackground,
        width: variant === 'full' && viewportWidth ? `${viewportWidth}px` : undefined,
      }}
    >
      {displayBannerUrl ? (
        <>
          {blurExtensionActive && <>
            <img
              src={displayBannerUrl}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full scale-[1.18] object-cover blur-[32px]"
              style={frameStyle}
              onError={() => setFailedExtensionUrl(displayBannerUrl)}
            />
          </>}
          <div className={`relative mx-auto flex ${bannerHeight} w-full ${variant === 'full' ? '' : 'px-3 sm:px-6'} items-center justify-center overflow-hidden`}>
            {!imageReady && <div className="absolute inset-0 z-10 grid place-items-center bg-[#e9edf3] px-5 text-center text-xl font-bold text-[#071b41] sm:text-2xl">{fallbackText}</div>}
            <img
              ref={imageRef}
              src={displayBannerUrl}
              alt={imageReady ? alt : ''}
              aria-hidden={!imageReady}
              className={`relative z-20 max-h-full max-w-full transition-opacity duration-150 motion-reduce:transition-none ${posterFallback ? 'object-contain p-2' : 'object-contain'} ${imageReady ? 'opacity-100' : 'opacity-0'}`}
              style={frameStyle}
              onLoad={() => {
                setLoadedBannerUrl(displayBannerUrl);
                updateImageFit();
              }}
              onError={handleBannerError}
            />
            {topLeftContent && <div className="absolute left-3 top-3 z-30 sm:left-6 sm:top-4">{topLeftContent}</div>}
          </div>
        </>
      ) : (
        <div className={`relative grid ${bannerHeight} place-items-center bg-[#e9edf3] px-4 text-center text-xl font-bold text-[#071b41] sm:text-2xl`}>
          {fallbackText}
          {topLeftContent && <div className="absolute left-3 top-3 z-30 text-left sm:left-6 sm:top-4">{topLeftContent}</div>}
        </div>
      )}
    </section>
  );
}
