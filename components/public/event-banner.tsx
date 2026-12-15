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
};

const fallbackBackground = '#f1f5f9';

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
  const extension = imageFailed || fillsViewport ? 'none' : theme?.extension ?? 'solid';
  const blurExtensionActive = Boolean(extension === 'blur' && imageReady && failedExtensionUrl !== displayBannerUrl);
  const extensionBackground = theme?.extensionBackground ?? fallbackBackground;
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
              className="pointer-events-none absolute inset-0 h-full w-full scale-[1.18] object-cover opacity-70 blur-[32px] brightness-75 saturate-125"
              style={frameStyle}
              onError={() => setFailedExtensionUrl(displayBannerUrl)}
            />
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[#071b41]/10" />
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
