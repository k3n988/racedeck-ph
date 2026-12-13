'use client';

import { useEffect, useRef, useState } from 'react';
import { Circle, Minus, Plus, RectangleHorizontal, Square, X } from 'lucide-react';
import type { CertificateLogoCropShape } from '@/lib/certificates/layout';

const CROP_SIZE = 320;
const OUTPUT_SIZE = 2048;
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
type CropPosition = { x: number; y: number };
export type LogoCropConfig = { shape: CertificateLogoCropShape; cropX: number; cropY: number; cropZoom: number };
type DragStart = { pointerX: number; pointerY: number; offsetX: number; offsetY: number };

const cropShapes: { id: CertificateLogoCropShape; label: string; icon: typeof Circle }[] = [
  { id: 'circle', label: 'Circle', icon: Circle },
  { id: 'square', label: 'Square', icon: Square },
  { id: 'rectangle', label: 'Rectangle', icon: RectangleHorizontal },
];

export function LogoAdjustModal({ label, file, sourceUrl, initialCrop, onClose, onApply }: {
  label: 'event' | 'organizer';
  file?: File;
  sourceUrl?: string;
  initialCrop?: Partial<LogoCropConfig>;
  onClose: () => void;
  onApply: (adjusted: File, original: File | undefined, config: LogoCropConfig) => Promise<void>;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const cropRef = useRef<HTMLDivElement>(null);
  const dragStart = useRef<DragStart | null>(null);
  const workingRef = useRef(false);
  const positionInitialized = useRef(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [viewport, setViewport] = useState({ width: CROP_SIZE, height: CROP_SIZE });
  const [shape, setShape] = useState<CertificateLogoCropShape>(initialCrop?.shape ?? 'rectangle');
  const [zoom, setZoom] = useState(initialCrop?.cropZoom ?? MIN_ZOOM);
  const [offset, setOffset] = useState<CropPosition>({ x: 0, y: 0 });
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    return () => previousFocus?.focus();
  }, []);

  useEffect(() => {
    const crop = cropRef.current;
    if (!crop) return;
    const observer = new ResizeObserver(() => {
      const width = crop.clientWidth || CROP_SIZE;
      setViewport({ width, height: width * (shape === 'rectangle' ? 3 / 4 : 1) });
    });
    observer.observe(crop);
    return () => observer.disconnect();
  }, [shape]);

  useEffect(() => {
    const url = file ? URL.createObjectURL(file) : sourceUrl ?? '';
    setPreviewUrl(url);
    setZoom(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, initialCrop?.cropZoom ?? MIN_ZOOM)));
    setShape(initialCrop?.shape ?? 'rectangle');
    setOffset({ x: 0, y: 0 });
    positionInitialized.current = false;
    setImage(null);
    setError('');
    if (!url) return;
    const nextImage = new window.Image();
    nextImage.crossOrigin = 'anonymous';
    nextImage.onload = () => setImage(nextImage);
    nextImage.onerror = () => setError('The logo could not be opened. Try replacing it with a local JPG, PNG, or WEBP image.');
    nextImage.src = url;
    return () => {
      nextImage.onload = null;
      nextImage.onerror = null;
      if (file) URL.revokeObjectURL(url);
    };
  }, [file, sourceUrl, initialCrop?.cropZoom, initialCrop?.shape]);

  const baseScale = image ? Math.max(viewport.width / image.naturalWidth, viewport.height / image.naturalHeight) : 1;
  const displayedWidth = image ? image.naturalWidth * baseScale * zoom : viewport.width;
  const displayedHeight = image ? image.naturalHeight * baseScale * zoom : viewport.height;

  useEffect(() => {
    if (!image || positionInitialized.current) return;
    const overflowX = Math.max(0, displayedWidth - viewport.width);
    const overflowY = Math.max(0, displayedHeight - viewport.height);
    const x = initialCrop?.cropX !== undefined ? -overflowX * initialCrop.cropX / 100 : (viewport.width - displayedWidth) / 2;
    const y = initialCrop?.cropY !== undefined ? -overflowY * initialCrop.cropY / 100 : (viewport.height - displayedHeight) / 2;
    setOffset(clampOffset({ x, y }));
    positionInitialized.current = true;
  // Reopen at the saved position after the responsive crop viewport is measured.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [image, viewport.width, viewport.height]);

  function clampOffset(next: CropPosition, nextZoom = zoom, nextViewport = viewport) {
    if (!image) return next;
    const scale = Math.max(nextViewport.width / image.naturalWidth, nextViewport.height / image.naturalHeight) * nextZoom;
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    return {
      x: Math.min(0, Math.max(nextViewport.width - width, next.x)),
      y: Math.min(0, Math.max(nextViewport.height - height, next.y)),
    };
  }

  function selectShape(nextShape: CertificateLogoCropShape) {
    if (nextShape === shape) return;
    const oldViewport = viewport;
    const width = cropRef.current?.clientWidth || CROP_SIZE;
    const nextViewport = { width, height: width * (nextShape === 'rectangle' ? 3 / 4 : 1) };
    const currentCenter = { x: oldViewport.width / 2, y: oldViewport.height / 2 };
    const nextCenter = { x: nextViewport.width / 2, y: nextViewport.height / 2 };
    setShape(nextShape);
    setViewport(nextViewport);
    setOffset(clampOffset({ x: nextCenter.x - (currentCenter.x - offset.x), y: nextCenter.y - (currentCenter.y - offset.y) }, zoom, nextViewport));
  }

  function changeZoom(value: number) {
    const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
    const ratio = nextZoom / zoom;
    setOffset(clampOffset({ x: viewport.width / 2 - (viewport.width / 2 - offset.x) * ratio, y: viewport.height / 2 - (viewport.height / 2 - offset.y) * ratio }, nextZoom));
    setZoom(nextZoom);
  }

  function resetCrop() {
    const width = cropRef.current?.clientWidth || CROP_SIZE;
    const nextViewport = { width, height: width * 3 / 4 };
    setShape('rectangle');
    setViewport(nextViewport);
    setZoom(MIN_ZOOM);
    if (!image) { setOffset({ x: 0, y: 0 }); return; }
    const scale = Math.max(nextViewport.width / image.naturalWidth, nextViewport.height / image.naturalHeight);
    setOffset({ x: (nextViewport.width - image.naturalWidth * scale) / 2, y: (nextViewport.height - image.naturalHeight * scale) / 2 });
  }

  async function apply() {
    if (!image || workingRef.current) return;
    workingRef.current = true;
    setWorking(true);
    setError('');
    try {
      let original = file;
      if (!original) {
        if (!sourceUrl) throw new Error('The original logo is unavailable. Please replace the image.');
        const response = await fetch(sourceUrl);
        if (!response.ok) throw new Error('The original logo could not be loaded. Please replace the image.');
        const blob = await response.blob();
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(blob.type)) throw new Error('The saved logo format is unsupported. Please replace the image.');
        original = new File([blob], `${label}-logo-original.${blob.type.split('/')[1]}`, { type: blob.type });
      }

      const scale = baseScale * zoom;
      const sx = Math.max(0, -offset.x / scale);
      const sy = Math.max(0, -offset.y / scale);
      const sw = Math.min(image.naturalWidth - sx, viewport.width / scale);
      const sh = Math.min(image.naturalHeight - sy, viewport.height / scale);
      const outputHeight = shape === 'rectangle' ? OUTPUT_SIZE * 3 / 4 : OUTPUT_SIZE;
      const canvas = document.createElement('canvas');
      canvas.width = OUTPUT_SIZE;
      canvas.height = outputHeight;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Image cropping is unavailable in this browser.');
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';
      if (shape === 'circle') {
        context.beginPath();
        context.arc(OUTPUT_SIZE / 2, outputHeight / 2, OUTPUT_SIZE / 2, 0, Math.PI * 2);
        context.clip();
      }
      context.drawImage(image, sx, sy, sw, sh, 0, 0, OUTPUT_SIZE, outputHeight);
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((result) => result ? resolve(result) : reject(new Error('The cropped logo could not be created.')), 'image/png'));
      if (blob.size > 10 * 1024 * 1024) throw new Error('The cropped logo exceeds 10 MB. Use a smaller image or reduce the zoom.');
      const overflowX = Math.max(0, displayedWidth - viewport.width);
      const overflowY = Math.max(0, displayedHeight - viewport.height);
      const config: LogoCropConfig = {
        shape,
        cropX: overflowX > 0 ? Math.min(100, Math.max(0, -offset.x / overflowX * 100)) : 50,
        cropY: overflowY > 0 ? Math.min(100, Math.max(0, -offset.y / overflowY * 100)) : 50,
        cropZoom: zoom,
      };
      await onApply(new File([blob], `${label}-logo-cropped.png`, { type: 'image/png' }), original, config);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The logo could not be updated. Please try again.');
    } finally {
      workingRef.current = false;
      setWorking(false);
    }
  }

  return <div className="fixed inset-0 z-[220] flex items-center justify-center bg-slate-950/60 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !working) onClose(); }}>
    <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="logo-adjust-title" aria-describedby="logo-adjust-description" onKeyDown={(event) => {
      if (event.key === 'Escape' && !working) { event.preventDefault(); onClose(); }
      if (event.key === 'Tab') {
        const focusable = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled)'));
        const first = focusable[0]; const last = focusable.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    }} className="w-full max-w-[520px] rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-2xl outline-none sm:p-6">
      <div className="flex items-start justify-between gap-4"><div><h2 id="logo-adjust-title" className="text-lg font-bold">Crop {label} logo</h2><p id="logo-adjust-description" className="mt-1 text-sm text-slate-600">Choose a crop shape, then drag and zoom to frame the logo.</p></div><button type="button" onClick={onClose} disabled={working} aria-label="Close logo dialog" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-orange-500"><X size={18} /></button></div>

      <div className="mt-4 flex justify-center gap-2" role="group" aria-label="Logo crop shape">
        {cropShapes.map(({ id, label: shapeLabel, icon: Icon }) => <button key={id} type="button" onClick={() => selectShape(id)} disabled={working} aria-label={`${shapeLabel} crop`} aria-pressed={shape === id} className={`flex min-h-10 items-center gap-2 rounded-lg border px-3 text-sm font-semibold transition ${shape === id ? 'border-orange-600 bg-orange-50 text-orange-700 ring-1 ring-orange-600' : 'border-slate-300 text-slate-600 hover:border-orange-400 hover:text-orange-700'}`}><Icon size={17} />{shapeLabel}</button>)}
      </div>

      <div className="mt-4 flex justify-center">
        <div
          ref={cropRef}
          className={`relative w-[min(80vw,320px)] touch-none cursor-grab overflow-hidden bg-slate-100 active:cursor-grabbing ${shape === 'rectangle' ? 'aspect-[4/3]' : 'aspect-square'} ${shape === 'circle' ? 'rounded-full' : 'rounded-sm'}`}
          onPointerDown={(event) => {
            if (!image || working) return;
            dragStart.current = { pointerX: event.clientX, pointerY: event.clientY, offsetX: offset.x, offsetY: offset.y };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            if (!dragStart.current) return;
            setOffset(clampOffset({ x: dragStart.current.offsetX + event.clientX - dragStart.current.pointerX, y: dragStart.current.offsetY + event.clientY - dragStart.current.pointerY }));
          }}
          onPointerUp={() => { dragStart.current = null; }}
          onPointerCancel={() => { dragStart.current = null; }}
          aria-label="Drag to reposition the logo crop"
        >
          {image ? <img src={previewUrl} alt={`${label} logo crop preview`} draggable={false} className="pointer-events-none absolute max-w-none select-none" style={{ width: displayedWidth, height: displayedHeight, left: offset.x, top: offset.y }} /> : <span className="grid size-full place-items-center text-sm text-slate-500">Loading logo…</span>}
          <div aria-hidden="true" className={`pointer-events-none absolute inset-0 border border-white/80 ${shape === 'circle' ? 'rounded-full' : 'rounded-sm'} shadow-[inset_0_0_0_999px_rgba(15,23,42,0.06)]`} />
        </div>
      </div>

      <div className="mx-auto mt-5 flex max-w-[430px] items-center gap-3">
        <button type="button" onClick={() => changeZoom(zoom - 0.1)} disabled={!image || working || zoom <= MIN_ZOOM} aria-label="Zoom out" className="rounded-md p-1 text-slate-500 hover:text-slate-900 disabled:opacity-40"><Minus size={18} /></button>
        <input type="range" min={MIN_ZOOM} max={MAX_ZOOM} step="0.01" value={zoom} disabled={!image || working} onChange={(event) => changeZoom(Number(event.target.value))} aria-label="Zoom logo" className="w-full accent-orange-600" />
        <button type="button" onClick={() => changeZoom(zoom + 0.1)} disabled={!image || working || zoom >= MAX_ZOOM} aria-label="Zoom in" className="rounded-md p-1 text-slate-900 hover:text-orange-700 disabled:opacity-40"><Plus size={20} /></button>
      </div>
      <p className="mt-2 text-center text-xs text-slate-500">Drag to reposition · Use the slider to zoom</p>
      <div className="mt-3"><button type="button" onClick={resetCrop} disabled={!image || working} className="text-sm font-semibold text-orange-700 hover:text-orange-800 disabled:opacity-40">Reset crop</button></div>
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      <div className="mt-6 flex justify-end gap-2"><button type="button" onClick={onClose} disabled={working} className="min-h-10 rounded-lg border border-slate-300 px-4 text-sm font-semibold disabled:opacity-50">Cancel</button><button type="button" onClick={() => void apply()} disabled={!image || working} className="min-h-10 rounded-lg bg-orange-600 px-5 text-sm font-bold text-white hover:bg-orange-700 disabled:opacity-50">{working ? 'Saving…' : 'Save crop'}</button></div>
    </div>
  </div>;
}
