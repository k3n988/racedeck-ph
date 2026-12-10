'use client';

import { ToastFeedback } from '@/components/toast-feedback';
import Image from 'next/image';
import { DragEvent, FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowUp, Bold, ChevronDown, Italic, Lock, Plus, Trash2, Underline, Unlock, Redo2, Undo2, BringToFront, SendToBack, Upload, ImagePlus, Check, X, MoreHorizontal, Copy, HelpCircle, Maximize2, Minimize2 } from 'lucide-react';
import { distributeSignatoryPositions, getCertificateElementPosition, getCertificateTemplateLabel, readCertificateLayout, writeCertificateLayout, type CertificateComponentId, type CertificateContentOverrides, type CertificateElementProperty, type CertificateSignatory } from '@/lib/certificates/layout';
import { CertificateHistoryPanel } from './certificate-history-panel';

type Category = { id: string; name: string };
type Template = { id: string; name: string; certificate_title: string; version: number; is_system_template: boolean; background_asset_reference: string | null; layout_config: unknown };
type Settings = {
  enabled: boolean;
  template_id: string | null;
  certificate_title: string | null;
  event_logo_reference: string | null;
  organizer_logo_reference: string | null;
  sponsor_logo_config: unknown[];
  signature_image_reference: string | null;
  signatory_name: string | null;
  signatory_position: string | null;
  certificate_message: string | null;
  eligibility_mode: 'finished_all' | 'finished_selected_categories' | 'organizer_defined';
  category_ids: string[];
};

const empty: Settings = {
  enabled: false,
  template_id: null,
  certificate_title: null,
  event_logo_reference: null,
  organizer_logo_reference: null,
  sponsor_logo_config: [],
  signature_image_reference: null,
  signatory_name: null,
  signatory_position: null,
  certificate_message: null,
  eligibility_mode: 'organizer_defined',
  category_ids: [],
};

const controlClass = 'mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-normal text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-orange-500 focus:ring-4 focus:ring-orange-100 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500';
const certificateMessagePlaceholder = 'Optional message for participants.';
type ImageReferenceKey = 'event_logo_reference' | 'organizer_logo_reference' | 'signature_image_reference';
type PendingImage = { file: File; url: string };
type LayoutPositionSnapshot = Pick<ReturnType<typeof readCertificateLayout>, 'participant_name_position' | 'element_positions' | 'hidden_components' | 'content_overrides' | 'element_properties' | 'signatory_positions'> & Pick<Settings, 'certificate_title' | 'certificate_message'> & { signatories: CertificateSignatory[]; signatureUploads: Record<string, PendingImage> };
const componentLabels: Record<CertificateComponentId, string> = {
  eventLogo: 'Event logo', organizerLogo: 'Organizer logo', eventName: 'Event name', templateName: 'Template label',
  certificateTitle: 'Certificate title', presentation: 'Award description', participantName: 'Participant name',
  eventDetails: 'Category and event details', raceResults: 'Race results', certificateMessage: 'Certificate message',
  signatories: 'Signatories', verificationFooter: 'Verification footer',
};
const protectedComponents: CertificateComponentId[] = ['eventName', 'participantName', 'eventDetails', 'verificationFooter'];
const inlineEditableComponents: CertificateComponentId[] = ['eventName', 'templateName', 'certificateTitle', 'presentation', 'participantName', 'certificateMessage'];
let signatoryIdFallbackSequence = 0;

function createSignatoryId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
    return `signatory-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
  }
  signatoryIdFallbackSequence += 1;
  return `signatory-${Date.now()}-${signatoryIdFallbackSequence}`;
}

function certificateElementDefaults(id: CertificateComponentId): CertificateElementProperty {
  const fontSizes: Record<CertificateComponentId, number> = { eventLogo: 12, organizerLogo: 12, eventName: 10, templateName: 10, certificateTitle: 18, presentation: 10, participantName: 18, eventDetails: 9, raceResults: 8, certificateMessage: 9, signatories: 8, verificationFooter: 7 };
  const colors: Record<CertificateComponentId, string> = { eventLogo: '#071B41', organizerLogo: '#071B41', eventName: '#B45309', templateName: '#64748B', certificateTitle: '#071B41', presentation: '#475569', participantName: '#071B41', eventDetails: '#475569', raceResults: '#64748B', certificateMessage: '#374151', signatories: '#334155', verificationFooter: '#64748B' };
  const image = id === 'eventLogo' || id === 'organizerLogo';
  return { width: image ? 18 : 84, height: image ? 18 : 8, rotation: 0, opacity: 100, layerOrder: 0, locked: false, lockAspectRatio: true, fontFamily: 'Arial', fontSize: fontSizes[id], fontWeight: ['eventName', 'certificateTitle', 'participantName'].includes(id) ? 'bold' : 'normal', fontStyle: 'normal', textDecoration: 'none', color: colors[id], textAlign: 'center', letterSpacing: 0, lineHeight: 1.2, cropX: 50, cropY: 50, cropZoom: 1 };
}

function CertificateLogoField({ label, reference, pending, disabled, onFile, onClear }: {
  label: string;
  reference: string | null;
  pending?: PendingImage;
  disabled: boolean;
  onFile: (file: File) => void;
  onClear: () => void;
}) {
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const preview = pending?.url ?? reference;
  function handleFile(file?: File) {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size <= 0 || file.size > 10 * 1024 * 1024) {
      setError(`${file.name} must be a JPG, PNG, or WEBP image up to 10 MB.`);
      return;
    }
    setError('');
    onFile(file);
  }
  function acceptDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (!disabled) handleFile(event.dataTransfer.files?.[0]);
  }
  return <div onDragOver={(event) => event.preventDefault()} onDrop={acceptDrop} className="min-w-0 border-b border-slate-200 py-2 last:border-b-0">
    <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" disabled={disabled} onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; handleFile(file); }} className="sr-only" aria-label={`${preview ? 'Replace' : 'Upload'} ${label.toLowerCase()}`} />
    <div className="flex min-w-0 items-center gap-3">
      {preview ? <Image src={preview} alt={`${label} preview`} width={64} height={64} unoptimized className="h-16 w-16 shrink-0 rounded-md border border-slate-200 bg-slate-50 object-contain p-1" /> : <div aria-hidden="true" className="grid h-16 w-16 shrink-0 place-items-center rounded-md border border-dashed border-slate-300 bg-slate-50 text-slate-500"><ImagePlus size={19} /></div>}
      <div className="min-w-0 flex-1">
        <h3 className="text-sm font-semibold text-slate-800">{label}</h3>
        {preview ? <span className="mt-1 inline-flex items-center gap-1 text-xs text-slate-500"><Check size={13} className="text-emerald-600" aria-hidden="true" />Image uploaded</span> : <p className="mt-1 text-xs text-slate-500">No logo uploaded</p>}
      </div>
      {preview ? <div className="flex shrink-0 items-center gap-1">
        <button type="button" disabled={disabled} onClick={() => inputRef.current?.click()} title={`Replace ${label.toLowerCase()}`} aria-label={`Replace ${label.toLowerCase()}`} className="grid h-8 w-8 place-items-center rounded-md text-slate-600 transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 disabled:opacity-50"><Upload size={16} aria-hidden="true" /></button>
        <button type="button" title={`Remove ${label.toLowerCase()}`} aria-label={`Remove ${label.toLowerCase()}`} disabled={disabled} onClick={onClear} className="grid h-8 w-8 place-items-center rounded-md text-slate-500 transition hover:bg-red-50 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 disabled:opacity-50"><X size={16} aria-hidden="true" /></button>
      </div> : <button type="button" disabled={disabled} onClick={() => inputRef.current?.click()} className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-md border border-slate-300 px-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 disabled:opacity-50"><Upload size={14} aria-hidden="true" />Upload</button>}
    </div>
    {error && <p role="alert" className="mt-1.5 text-xs font-medium text-red-700">{error}</p>}
  </div>;
}
export default function CertificateSettingsPage({ params }: { params: { eventId: string } }) {
  const [settings, setSettings] = useState<Settings>(empty);
  const [categories, setCategories] = useState<Category[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [event, setEvent] = useState({ name: 'Event', event_date: '', venue: '', logo_url: null as string | null, organizer_logo_url: null as string | null });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [certificateRefreshToken, setCertificateRefreshToken] = useState(0);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [imageUploads, setImageUploads] = useState<Partial<Record<ImageReferenceKey, PendingImage>>>({});
  const [signatureUploads, setSignatureUploads] = useState<Record<string, PendingImage>>({});
  const [expandedSignatories, setExpandedSignatories] = useState<string[]>([]);
  const [selectedSignatoryId, setSelectedSignatoryId] = useState<string | null>(null);
  const [backgroundUpload, setBackgroundUpload] = useState<PendingImage | null>(null);
  const backgroundInputRef = useRef<HTMLInputElement>(null);
  const [activePreviewComponent, setActivePreviewComponent] = useState<CertificateComponentId | null>(null);
  const [cropMode, setCropMode] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [centerGuides, setCenterGuides] = useState({ x: false, y: false });
  const [canUndoPosition, setCanUndoPosition] = useState(false);
  const [canRedoPosition, setCanRedoPosition] = useState(false);
  const previewRef = useRef<HTMLDivElement>(null);
  const positionUndoStack = useRef<LayoutPositionSnapshot[]>([]);
  const positionRedoStack = useRef<LayoutPositionSnapshot[]>([]);
  const dragStartPosition = useRef<LayoutPositionSnapshot | null>(null);
  const hasMovedDuringDrag = useRef(false);
  const contentEditActive = useRef(false);
  const signatoryEditActive = useRef<string | null>(null);
  const signatureUploadsRef = useRef(signatureUploads);
  const signatureInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const signatoryResizeStart = useRef<{ id: string; clientX: number; scale: number } | null>(null);
  signatureUploadsRef.current = signatureUploads;
  const resizeStart = useRef<{ id: CertificateComponentId; handle: string; clientX: number; clientY: number; x: number; y: number; width: number; height: number; ratio: number } | null>(null);
  const cropDragStart = useRef<{ id: CertificateComponentId; clientX: number; clientY: number; cropX: number; cropY: number } | null>(null);
  const dragOffset = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const layout = useMemo(() => readCertificateLayout(settings.sponsor_logo_config), [settings.sponsor_logo_config]);
  const signatories = useMemo(() => layout.signatories.length ? layout.signatories : (settings.signatory_name || settings.signatory_position || settings.signature_image_reference ? [{ id: 'legacy-signatory', name: settings.signatory_name ?? '', position: settings.signatory_position ?? '', signature_image_reference: settings.signature_image_reference }] : []), [layout.signatories, settings.signatory_name, settings.signatory_position, settings.signature_image_reference]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(`/api/organizer/events/${params.eventId}/certificate-settings`, { cache: 'no-store' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? 'Certificate settings could not be loaded.');
      const loadedTemplates: Template[] = Array.isArray(data.templates) ? data.templates : [];
      const savedTemplateId: string | null = data.settings?.template_id ?? null;
      const templateId = loadedTemplates.some((template) => template.id === savedTemplateId)
        ? savedTemplateId
        : loadedTemplates[0]?.id ?? null;
      setEvent(data.event ?? { name: 'Event', event_date: '', venue: '', logo_url: null, organizer_logo_url: null });
      setCategories(Array.isArray(data.categories) ? data.categories : []);
      setTemplates(loadedTemplates);
      setSettings(data.settings ? {
        ...empty,
        ...data.settings,
        template_id: templateId,
        event_logo_reference: data.settings.event_logo_reference ?? data.event?.logo_url ?? null,
        organizer_logo_reference: data.settings.organizer_logo_reference ?? data.event?.organizer_logo_url ?? null,
        category_ids: data.settings.category_ids ?? [],
      } : { ...empty, template_id: templateId, event_logo_reference: data.event?.logo_url ?? null, organizer_logo_reference: data.event?.organizer_logo_url ?? null });
      positionUndoStack.current = [];
      positionRedoStack.current = [];
      setCanUndoPosition(false);
      setCanRedoPosition(false);
      setBackgroundUpload((current) => { if (current?.url.startsWith('blob:')) URL.revokeObjectURL(current.url); return null; });
      setDirty(templateId !== savedTemplateId);
      setError(false);
      setLoadFailed(false);
      setMessage('');
    } catch (error) {
      setError(true);
      setLoadFailed(true);
      setMessage(error instanceof Error ? error.message : 'Certificate settings could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [params.eventId]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => () => {
    const urls = new Set<string>();
    Object.values(signatureUploadsRef.current).forEach((upload) => { if (upload.url.startsWith('blob:')) urls.add(upload.url); });
    [...positionUndoStack.current, ...positionRedoStack.current].forEach((snapshot) => Object.values(snapshot.signatureUploads).forEach((upload) => { if (upload.url.startsWith('blob:')) urls.add(upload.url); }));
    urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && fullscreen) { setFullscreen(false); return; }
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) redoPosition(); else undoPosition();
      } else if ((event.key === 'Delete' || event.key === 'Backspace') && activePreviewComponent) {
        event.preventDefault();
        deleteSelectedComponent();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  function update(change: Partial<Settings>) {
    setDirty(true);
    setSettings((current) => ({ ...current, ...change }));
  }

  function updateLayout(change: Partial<ReturnType<typeof readCertificateLayout>>) {
    update({ sponsor_logo_config: writeCertificateLayout(settings.sponsor_logo_config, { ...layout, ...change }) });
  }

  function beginContentEdit() {
    if (contentEditActive.current) return;
    recordPositionUndo(captureLayoutPositions());
    contentEditActive.current = true;
  }

  function updateContentOverride(key: keyof CertificateContentOverrides, value: string) {
    beginContentEdit();
    const next = { ...layout.content_overrides };
    if (!value) delete next[key];
    else next[key] = value.slice(0, 500);
    updateLayout({ content_overrides: next });
  }

  function commitInlineText(id: CertificateComponentId, value: string) {
    const rawText = id === 'certificateMessage' && value === certificateMessagePlaceholder ? '' : value;
    const text = rawText.replace(/\r/g, '').slice(0, id === 'certificateMessage' ? 250 : 500);
    if (id === 'eventName' || id === 'templateName' || id === 'presentation' || id === 'participantName') {
      const key = id as keyof CertificateContentOverrides;
      if (text !== (layout.content_overrides[key] ?? '')) updateContentOverride(key, text);
    } else if (id === 'certificateTitle' && text !== (settings.certificate_title ?? '')) {
      update({ certificate_title: text || null });
    } else if (id === 'certificateMessage' && text !== (settings.certificate_message ?? '')) {
      update({ certificate_message: text || null });
    }
    contentEditActive.current = false;
  }

  function inlineTextProps(id: CertificateComponentId) {
    const editable = activePreviewComponent === id;
    return {
      contentEditable: editable,
      suppressContentEditableWarning: true,
      role: editable ? 'textbox' as const : undefined,
      'aria-label': editable ? `Edit ${componentLabels[id]} directly on the certificate` : undefined,
      'aria-multiline': editable && id === 'certificateMessage',
      onFocus: () => { setActivePreviewComponent(id); beginContentEdit(); },
      onBlur: (event: React.FocusEvent<HTMLButtonElement>) => commitInlineText(id, event.currentTarget.textContent ?? ''),
      onKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>) => {
        if (event.key === 'Enter' && id !== 'certificateMessage') event.preventDefault();
        if (event.key === 'Enter' && id === 'certificateMessage' && (event.ctrlKey || event.metaKey)) {
          event.preventDefault();
          event.currentTarget.blur();
        }
      },
    };
  }

  function captureLayoutPositions(): LayoutPositionSnapshot {
    return {
      participant_name_position: { ...layout.participant_name_position },
      element_positions: Object.fromEntries(Object.entries(layout.element_positions).map(([id, position]) => [id, { ...position }])) as LayoutPositionSnapshot['element_positions'],
      hidden_components: [...layout.hidden_components],
      content_overrides: { ...layout.content_overrides },
      element_properties: Object.fromEntries(Object.entries(layout.element_properties).map(([id, property]) => [id, property ? { ...property } : property])) as LayoutPositionSnapshot['element_properties'],
      signatory_positions: Object.fromEntries(Object.entries(layout.signatory_positions).map(([id, position]) => [id, { ...position }])),
      signatories: signatories.map((signatory) => ({ ...signatory })),
      signatureUploads: { ...signatureUploads },
      certificate_title: settings.certificate_title,
      certificate_message: settings.certificate_message,
    };
  }

  function clearEditorHistory() {
    const urls = new Set<string>();
    Object.values(signatureUploads).forEach((upload) => { if (upload.url.startsWith('blob:')) urls.add(upload.url); });
    [...positionUndoStack.current, ...positionRedoStack.current].forEach((snapshot) => Object.values(snapshot.signatureUploads).forEach((upload) => { if (upload.url.startsWith('blob:')) urls.add(upload.url); }));
    urls.forEach((url) => URL.revokeObjectURL(url));
    positionUndoStack.current = [];
    positionRedoStack.current = [];
    setCanUndoPosition(false);
    setCanRedoPosition(false);
  }

  function recordPositionUndo(snapshot: LayoutPositionSnapshot) {
    positionUndoStack.current = [...positionUndoStack.current, snapshot].slice(-50);
    positionRedoStack.current = [];
    setCanUndoPosition(positionUndoStack.current.length > 0);
    setCanRedoPosition(false);
  }

  function restoreLayoutPositions(snapshot: LayoutPositionSnapshot) {
    contentEditActive.current = false;
    updateLayout({ participant_name_position: snapshot.participant_name_position, element_positions: snapshot.element_positions, hidden_components: snapshot.hidden_components, content_overrides: snapshot.content_overrides, element_properties: snapshot.element_properties, signatories: snapshot.signatories, signatory_positions: snapshot.signatory_positions });
    const first = snapshot.signatories[0];
    update({ signatory_name: first?.name || null, signatory_position: first?.position || null, signature_image_reference: first?.signature_image_reference ?? null });
    setSignatureUploads(snapshot.signatureUploads);
    update({ certificate_title: snapshot.certificate_title, certificate_message: snapshot.certificate_message });
  }

  function deleteComponent(id: CertificateComponentId) {
    if (protectedComponents.includes(id) || layout.element_properties[id]?.locked) return;
    recordPositionUndo(captureLayoutPositions());
    updateLayout({ hidden_components: [...layout.hidden_components, id] });
    setActivePreviewComponent(null);
  }

  function deleteSelectedComponent() {
    if (activePreviewComponent) deleteComponent(activePreviewComponent);
  }

  function restoreComponent(id: CertificateComponentId) {
    recordPositionUndo(captureLayoutPositions());
    updateLayout({ hidden_components: layout.hidden_components.filter((component) => component !== id) });
  }

  function undoPosition() {
    const previous = positionUndoStack.current.at(-1);
    if (!previous) return;
    positionUndoStack.current = positionUndoStack.current.slice(0, -1);
    positionRedoStack.current = [...positionRedoStack.current, captureLayoutPositions()].slice(-50);
    restoreLayoutPositions(previous);
    setCanUndoPosition(positionUndoStack.current.length > 0);
    setCanRedoPosition(positionRedoStack.current.length > 0);
  }

  function redoPosition() {
    const next = positionRedoStack.current.at(-1);
    if (!next) return;
    positionRedoStack.current = positionRedoStack.current.slice(0, -1);
    positionUndoStack.current = [...positionUndoStack.current, captureLayoutPositions()].slice(-50);
    restoreLayoutPositions(next);
    setCanUndoPosition(positionUndoStack.current.length > 0);
    setCanRedoPosition(positionRedoStack.current.length > 0);
  }

  function updateSignatories(next: typeof signatories) {
    setDirty(true);
    const first = next[0];
    setSettings((current) => ({
      ...current,
      signatory_name: first?.name || null,
      signatory_position: first?.position || null,
      signature_image_reference: first?.signature_image_reference ?? null,
      sponsor_logo_config: writeCertificateLayout(current.sponsor_logo_config, (() => {
        const currentLayout = readCertificateLayout(current.sponsor_logo_config);
        return { ...currentLayout, signatories: next, signatory_positions: distributeSignatoryPositions(next, currentLayout.signatory_positions) };
      })()),
    }));
  }

  function updateSignatory(id: string, change: Partial<(typeof signatories)[number]>) {
    if (signatoryEditActive.current !== id) recordPositionUndo(captureLayoutPositions());
    updateSignatories(signatories.map((signatory) => signatory.id === id ? { ...signatory, ...change } : signatory));
  }

  function beginSignatoryEdit(id: string) {
    if (signatoryEditActive.current === id) return;
    signatoryEditActive.current = id;
    recordPositionUndo(captureLayoutPositions());
  }

  function endSignatoryEdit(id: string) {
    if (signatoryEditActive.current === id) signatoryEditActive.current = null;
  }

  function addSignatory() {
    if (signatories.length >= 5) return;
    const signatory = { id: createSignatoryId(), name: '', position: '', signature_image_reference: null };
    recordPositionUndo(captureLayoutPositions());
    updateSignatories([...signatories, signatory]);
    setExpandedSignatories((current) => [...current, signatory.id]);
  }

  function setSignatoryImage(id: string, file: File) {
    recordPositionUndo(captureLayoutPositions());
    setDirty(true);
    setSignatureUploads((current) => ({ ...current, [id]: { file, url: URL.createObjectURL(file) } }));
  }

  function removeSignatory(id: string) {
    recordPositionUndo(captureLayoutPositions());
    setSignatureUploads((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
    updateSignatories(signatories.filter((signatory) => signatory.id !== id));
    setExpandedSignatories((current) => current.filter((item) => item !== id));
    if (selectedSignatoryId === id) setSelectedSignatoryId(null);
  }

  function updateSignatoryLayout(id: string, change: Partial<ReturnType<typeof readCertificateLayout>['signatory_positions'][string]>) {
    setDirty(true);
    setSettings((current) => {
      const currentLayout = readCertificateLayout(current.sponsor_logo_config);
      const previous = currentLayout.signatory_positions[id];
      if (!previous) return current;
      return {
        ...current,
        sponsor_logo_config: writeCertificateLayout(current.sponsor_logo_config, {
          ...currentLayout,
          signatory_positions: { ...currentLayout.signatory_positions, [id]: { ...previous, ...change } },
        }),
      };
    });
  }

  function beginSignatoryDrag(id: string, event: React.PointerEvent<HTMLButtonElement>) {
    setActivePreviewComponent('signatories');
    setSelectedSignatoryId(id);
    if (layout.element_properties.signatories?.locked || !previewRef.current) return;
    const bounds = previewRef.current.getBoundingClientRect();
    const position = layout.signatory_positions[id];
    dragOffset.current = { x: ((event.clientX - bounds.left) / bounds.width) * 100 - position.x, y: ((event.clientY - bounds.top) / bounds.height) * 100 - position.y };
    dragStartPosition.current = captureLayoutPositions();
    hasMovedDuringDrag.current = false;
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveSignatory(id: string, event: React.PointerEvent<HTMLButtonElement>) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId) || !previewRef.current || layout.element_properties.signatories?.locked) return;
    if (!hasMovedDuringDrag.current) {
      recordPositionUndo(dragStartPosition.current ?? captureLayoutPositions());
      hasMovedDuringDrag.current = true;
    }
    const bounds = previewRef.current.getBoundingClientRect();
    const x = Math.min(90, Math.max(10, ((event.clientX - bounds.left) / bounds.width) * 100 - dragOffset.current.x));
    const y = Math.min(96, Math.max(68, ((event.clientY - bounds.top) / bounds.height) * 100 - dragOffset.current.y));
    updateSignatoryLayout(id, { x, y, customPosition: true });
  }

  function beginSignatoryResize(id: string, event: React.PointerEvent<HTMLButtonElement>) {
    event.stopPropagation();
    if (layout.element_properties.signatories?.locked) return;
    recordPositionUndo(captureLayoutPositions());
    signatoryResizeStart.current = { id, clientX: event.clientX, scale: layout.signatory_positions[id]?.scale ?? 1 };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function resizeSignatory(event: React.PointerEvent<HTMLButtonElement>) {
    const start = signatoryResizeStart.current;
    if (!start || !event.currentTarget.hasPointerCapture(event.pointerId) || !previewRef.current) return;
    const scale = Math.min(1.5, Math.max(0.65, start.scale + ((event.clientX - start.clientX) / previewRef.current.getBoundingClientRect().width) * 100 / 24));
    updateSignatoryLayout(start.id, { scale });
  }

  function moveComponent(id: CertificateComponentId, event: React.PointerEvent<HTMLButtonElement>) {
    if (layout.element_properties[id]?.locked) return;
    if (!event.currentTarget.hasPointerCapture(event.pointerId) || !previewRef.current) return;
    if (!hasMovedDuringDrag.current) {
      recordPositionUndo(dragStartPosition.current ?? captureLayoutPositions());
      hasMovedDuringDrag.current = true;
    }
    const bounds = previewRef.current.getBoundingClientRect();
    const rawX = ((event.clientX - bounds.left) / bounds.width) * 100 - dragOffset.current.x;
    const rawY = ((event.clientY - bounds.top) / bounds.height) * 100 - dragOffset.current.y;
    setCenterGuides({ x: Math.abs(rawX - 50) <= 1.5, y: Math.abs(rawY - 50) <= 1.5 });
    const x = Math.round(Math.abs(rawX - 50) <= 1.5 ? 50 : Math.min(94, Math.max(6, rawX)));
    const y = Math.round(Math.abs(rawY - 50) <= 1.5 ? 50 : Math.min(97, Math.max(3, rawY)));
    const position = { x, y };
    updateLayout({
      participant_name_position: id === 'participantName' ? { x: Math.min(90, Math.max(10, x)), y: Math.min(85, Math.max(20, y)) } : layout.participant_name_position,
      element_positions: { ...layout.element_positions, [id]: position },
    });
  }

  function nudgeComponent(id: CertificateComponentId, event: React.KeyboardEvent<HTMLButtonElement>) {
    if (layout.element_properties[id]?.locked) return;
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      event.stopPropagation();
      deleteComponent(id);
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      event.stopPropagation();
      if (event.shiftKey) redoPosition();
      else undoPosition();
      return;
    }
    const deltas: Record<string, { x: number; y: number }> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } };
    const delta = deltas[event.key];
    if (!delta) return;
    event.preventDefault();
    const step = event.shiftKey ? 5 : 1;
    const current = getCertificateElementPosition(layout, id);
    const x = Math.min(94, Math.max(6, current.x + delta.x * step));
    const y = Math.min(97, Math.max(3, current.y + delta.y * step));
    if (x === current.x && y === current.y) return;
    recordPositionUndo(captureLayoutPositions());
    updateLayout({
      participant_name_position: id === 'participantName' ? { x: Math.min(90, Math.max(10, x)), y: Math.min(85, Math.max(20, y)) } : layout.participant_name_position,
      element_positions: { ...layout.element_positions, [id]: { x, y } },
    });
  }

  function draggableProps(id: CertificateComponentId, label: string) {
    const visual = { ...certificateElementDefaults(id), ...layout.element_properties[id] };
    const imageElement = id === 'eventLogo' || id === 'organizerLogo' || id === 'signatories';
    return {
      'aria-label': imageElement ? `Drag to position ${label}; double-click or press C to crop; use arrow keys to adjust` : `Drag to position ${label}; use arrow keys to adjust`,
      onPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => { setActivePreviewComponent(id); if (!imageElement) setCropMode(false); if (activePreviewComponent === id && inlineEditableComponents.includes(id)) return; if (layout.element_properties[id]?.locked || !previewRef.current) return; if (cropMode && imageElement) { recordPositionUndo(captureLayoutPositions()); cropDragStart.current = { id, clientX: event.clientX, clientY: event.clientY, cropX: visual.cropX, cropY: visual.cropY }; event.currentTarget.setPointerCapture(event.pointerId); return; } const bounds = previewRef.current.getBoundingClientRect(); const current = getCertificateElementPosition(layout, id); dragOffset.current = { x: ((event.clientX - bounds.left) / bounds.width) * 100 - current.x, y: ((event.clientY - bounds.top) / bounds.height) * 100 - current.y }; dragStartPosition.current = captureLayoutPositions(); hasMovedDuringDrag.current = false; event.currentTarget.setPointerCapture(event.pointerId); },
      onClick: () => { setActivePreviewComponent(id); if (!imageElement) setCropMode(false); },
      onDoubleClick: (event: React.MouseEvent<HTMLButtonElement>) => { if (!imageElement) return; event.preventDefault(); setActivePreviewComponent(id); if (!cropMode) recordPositionUndo(captureLayoutPositions()); setCropMode((current) => !current); },
      onPointerMove: (event: React.PointerEvent<HTMLButtonElement>) => { const start = cropDragStart.current; if (start?.id === id && event.currentTarget.hasPointerCapture(event.pointerId) && previewRef.current) { const bounds = previewRef.current.getBoundingClientRect(); updateElementProperty({ cropX: Math.min(100, Math.max(0, start.cropX - ((event.clientX - start.clientX) / bounds.width) * 100)), cropY: Math.min(100, Math.max(0, start.cropY - ((event.clientY - start.clientY) / bounds.height) * 100)) }, false); return; } moveComponent(id, event); },
      onWheel: (event: React.WheelEvent<HTMLButtonElement>) => { if (!cropMode || !imageElement) return; event.preventDefault(); const zoom = Math.min(4, Math.max(1, Math.round((visual.cropZoom + (event.deltaY < 0 ? 0.1 : -0.1)) * 10) / 10)); if (zoom !== visual.cropZoom) updateElementProperty({ cropZoom: zoom }, false); },
      onPointerUp: () => { cropDragStart.current = null; dragStartPosition.current = null; hasMovedDuringDrag.current = false; setCenterGuides({ x: false, y: false }); },
      onPointerCancel: () => { cropDragStart.current = null; dragStartPosition.current = null; hasMovedDuringDrag.current = false; setCenterGuides({ x: false, y: false }); },
      onFocus: () => setActivePreviewComponent(id),
      onKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>) => { if (imageElement && event.key.toLowerCase() === 'c') { event.preventDefault(); setActivePreviewComponent(id); if (!cropMode) recordPositionUndo(captureLayoutPositions()); setCropMode((current) => !current); return; } nudgeComponent(id, event); },
      className: `absolute px-1.5 py-0.5 text-slate-800 ${activePreviewComponent === id && inlineEditableComponents.includes(id) ? 'cursor-text' : activePreviewComponent === id && cropMode && imageElement ? 'touch-none cursor-move' : layout.element_properties[id]?.locked ? 'cursor-not-allowed' : 'touch-none cursor-grab active:cursor-grabbing'} ${activePreviewComponent === id ? 'rounded border-2 border-violet-500 bg-white/90 shadow-sm' : 'border border-transparent bg-transparent'}`,
      style: { left: `${getCertificateElementPosition(layout, id).x}%`, top: `${getCertificateElementPosition(layout, id).y}%`, width: `${visual.width}%`, height: `${visual.height}%`, zIndex: visual.layerOrder + 10, opacity: visual.opacity / 100, transform: `translate(-50%, -50%) rotate(${visual.rotation}deg)`, fontFamily: visual.fontFamily, fontSize: `${visual.fontSize}px`, fontWeight: visual.fontWeight, fontStyle: visual.fontStyle, textDecoration: visual.textDecoration, color: visual.color, textAlign: visual.textAlign, letterSpacing: `${visual.letterSpacing}px`, lineHeight: visual.lineHeight },
    };
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (settings.enabled && !settings.template_id) { setError(true); setMessage('Choose an active certificate template before enabling certificates.'); return; }
    if (settings.eligibility_mode === 'finished_selected_categories' && settings.category_ids.length === 0) { setError(true); setMessage('Select at least one eligible category.'); return; }
    if (signatories.some((signatory) => !signatory.name.trim())) { setError(true); setMessage('Enter a name for each signatory or remove the empty signatory row.'); return; }
    setBusy(true);
    setError(false);
    setMessage('');
    try {
      const savedSettings = { ...settings };
      for (const [key, upload] of Object.entries(imageUploads) as Array<[ImageReferenceKey, PendingImage]>) {
        const formData = new FormData();
        formData.append('file', upload.file);
        formData.append('kind', 'certificate_asset');
        const uploadResponse = await fetch(`/api/organizer/events/${params.eventId}/assets?kind=certificate_asset`, { method: 'POST', body: formData });
        const uploadData = await uploadResponse.json().catch(() => ({}));
        if (!uploadResponse.ok || !uploadData.url) throw new Error(uploadData.error ?? `The ${key.replaceAll('_', ' ')} image could not be uploaded.`);
        savedSettings[key] = uploadData.url;
      }
      if (backgroundUpload) {
        const formData = new FormData();
        formData.append('file', backgroundUpload.file);
        formData.append('kind', 'certificate_asset');
        const uploadResponse = await fetch(`/api/organizer/events/${params.eventId}/assets?kind=certificate_asset`, { method: 'POST', body: formData });
        const uploadData = await uploadResponse.json().catch(() => ({}));
        if (!uploadResponse.ok || !uploadData.url) throw new Error(uploadData.error ?? 'Certificate background could not be uploaded.');
        const currentLayout = readCertificateLayout(savedSettings.sponsor_logo_config);
        savedSettings.sponsor_logo_config = writeCertificateLayout(savedSettings.sponsor_logo_config, { ...currentLayout, background_reference: uploadData.url });
      }
      const savedSignatories = signatories.map((signatory) => ({ ...signatory }));
      for (const [id, upload] of Object.entries(signatureUploads)) {
        const signatory = savedSignatories.find((item) => item.id === id);
        if (!signatory) continue;
        const formData = new FormData();
        formData.append('file', upload.file);
        formData.append('kind', 'certificate_asset');
        const uploadResponse = await fetch(`/api/organizer/events/${params.eventId}/assets?kind=certificate_asset`, { method: 'POST', body: formData });
        const uploadData = await uploadResponse.json().catch(() => ({}));
        if (!uploadResponse.ok || !uploadData.url) throw new Error(uploadData.error ?? 'A signatory signature could not be uploaded.');
        signatory.signature_image_reference = uploadData.url;
      }
      const firstSignatory = savedSignatories[0];
      savedSettings.sponsor_logo_config = writeCertificateLayout(savedSettings.sponsor_logo_config, {
        ...readCertificateLayout(savedSettings.sponsor_logo_config),
        signatories: savedSignatories,
      });
      savedSettings.signatory_name = firstSignatory?.name || null;
      savedSettings.signatory_position = firstSignatory?.position || null;
      savedSettings.signature_image_reference = firstSignatory?.signature_image_reference ?? null;
      const response = await fetch(`/api/organizer/events/${params.eventId}/certificate-settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(savedSettings),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? 'Certificate settings could not be saved.');
      Object.values(imageUploads).forEach((upload) => { if (upload?.url.startsWith('blob:')) URL.revokeObjectURL(upload.url); });
      setImageUploads({});
      clearEditorHistory();
      setSignatureUploads({});
      if (backgroundUpload?.url.startsWith('blob:')) URL.revokeObjectURL(backgroundUpload.url);
      setBackgroundUpload(null);
      setSettings({ ...savedSettings, category_ids: settings.category_ids });
      setDirty(false);
      setMessage('Certificate settings saved.');
    } catch (error) {
      setError(true);
      setMessage(error instanceof Error ? error.message : 'Certificate settings could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  function setImageFile(key: ImageReferenceKey, file: File) {
    setDirty(true);
    setImageUploads((current) => {
      const previous = current[key];
      if (previous?.url.startsWith('blob:')) URL.revokeObjectURL(previous.url);
      return { ...current, [key]: { file, url: URL.createObjectURL(file) } };
    });
  }

  function setBackgroundFile(file?: File) {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size <= 0 || file.size > 10 * 1024 * 1024) {
      setError(true);
      setMessage(`${file.name} must be a JPG, PNG, or WEBP image up to 10 MB.`);
      return;
    }
    setError(false);
    setMessage('');
    setBackgroundUpload((current) => {
      if (current?.url.startsWith('blob:')) URL.revokeObjectURL(current.url);
      return { file, url: URL.createObjectURL(file) };
    });
    setDirty(true);
  }

  function clearImageReference(key: ImageReferenceKey) {
    setImageUploads((current) => {
      const previous = current[key];
      if (previous?.url.startsWith('blob:')) URL.revokeObjectURL(previous.url);
      const next = { ...current };
      delete next[key];
      return next;
    });
    update({ [key]: null } as Pick<Settings, ImageReferenceKey>);
  }

  async function issueCertificates() {
    if (dirty) { setError(true); setMessage('Save certificate settings before issuing participant certificates.'); return; }
    const eligibilityLabel = settings.eligibility_mode === 'organizer_defined' ? 'confirmed participants' : 'eligible finishers with published results';
    if (!window.confirm(`Issue certificates to all ${eligibilityLabel} for this event and queue one email per participant with an email address? Existing active certificates will not be duplicated.`)) return;
    setBusy(true);
    setError(false);
    setMessage('');
    try {
      const response = await fetch(`/api/organizer/events/${params.eventId}/certificates/issue`, { method: 'POST' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? 'Certificates could not be issued.');
      setCertificateRefreshToken((current) => current + 1);
      setMessage(`${data.certificates_issued.toLocaleString()} certificates issued; ${data.emails_queued.toLocaleString()} emails queued${data.missing_email ? `; ${data.missing_email.toLocaleString()} eligible participants had no valid email address` : ''}. Check the delivery table below for email results.${data.audit_recorded === false ? ' The audit entry could not be saved; contact RaceDeck support.' : ''}`);
    } catch (issueError) {
      setError(true);
      setMessage(issueError instanceof Error ? issueError.message : 'Certificates could not be issued.');
    } finally {
      setBusy(false);
    }
  }

  const selectedTemplate = templates.find((template) => template.id === settings.template_id);
  const isError = error;
  const previewDate = event.event_date ? new Date(`${event.event_date}T12:00:00+08:00`).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila' }) : 'Event date';
  const previewCategory = categories.find((category) => settings.category_ids.includes(category.id))?.name ?? categories[0]?.name ?? 'Race category';
  const generatedEventDetails = [previewCategory, previewDate, event.venue].filter(Boolean).join(' · ');
  const displayEventName = layout.content_overrides.eventName ?? event.name;
  const displayTemplateName = getCertificateTemplateLabel(layout.content_overrides.templateName ?? selectedTemplate?.name);
  const displayPresentation = layout.content_overrides.presentation ?? (settings.eligibility_mode === 'organizer_defined' ? 'In recognition of your participation in' : 'For successfully completing');
  const isParticipationCertificate = settings.eligibility_mode === 'organizer_defined';
  const previewCertificateTitle = settings.certificate_title || (isParticipationCertificate ? 'Certificate of Participation' : 'Certificate of Completion');
  const previewSignatories = signatories.filter((signatory) => signatory.name || signatory.position || signatory.signature_image_reference || signatureUploads[signatory.id]);
  const hiddenComponents = layout.hidden_components;
  const isComponentVisible = (id: CertificateComponentId) => !hiddenComponents.includes(id);
  const selectedElementProperty = activePreviewComponent ? { ...certificateElementDefaults(activePreviewComponent), ...layout.element_properties[activePreviewComponent] } : undefined;
  const isImageComponent = activePreviewComponent === 'eventLogo' || activePreviewComponent === 'organizerLogo' || activePreviewComponent === 'signatories';
  const textToolbarDisabled = !activePreviewComponent || isImageComponent || busy;
  const canDuplicateSelectedText = Boolean(activePreviewComponent && ['eventName', 'templateName', 'certificateTitle', 'presentation'].includes(activePreviewComponent) && !settings.certificate_message?.trim() && !busy);
  function updateElementProperty(change: Partial<CertificateElementProperty>, recordHistory = true) {
    if (!activePreviewComponent) return;
    if (recordHistory) recordPositionUndo(captureLayoutPositions());
    updateLayout({ element_properties: { ...layout.element_properties, [activePreviewComponent]: { ...layout.element_properties[activePreviewComponent], ...change } } });
  }

  function moveLayer(direction: 'front' | 'back' | 'forward' | 'backward') {
    const current = selectedElementProperty?.layerOrder ?? 0;
    const layerOrder = direction === 'front' ? 100 : direction === 'back' ? -100 : Math.min(100, Math.max(-100, current + (direction === 'forward' ? 1 : -1)));
    updateElementProperty({ layerOrder });
  }

  function duplicateSelectedText() {
    if (!activePreviewComponent || isImageComponent || settings.certificate_message?.trim()) return;
    const textByComponent: Partial<Record<CertificateComponentId, string>> = {
      eventName: displayEventName,
      templateName: displayTemplateName,
      certificateTitle: previewCertificateTitle,
      presentation: displayPresentation,
    };
    const text = textByComponent[activePreviewComponent];
    if (!text) return;
    recordPositionUndo(captureLayoutPositions());
    update({ certificate_message: text });
    const sourcePosition = getCertificateElementPosition(layout, activePreviewComponent);
    const messagePosition = { x: sourcePosition.x, y: Math.min(92, sourcePosition.y + 8) };
    updateLayout({
      hidden_components: layout.hidden_components.filter((id) => id !== 'certificateMessage'),
      element_positions: { ...layout.element_positions, certificateMessage: messagePosition },
      element_properties: { ...layout.element_properties, certificateMessage: { ...selectedElementProperty } },
    });
    setActivePreviewComponent('certificateMessage');
  }

  function startResize(id: CertificateComponentId, handle: string, event: React.PointerEvent<HTMLButtonElement>) {
    event.stopPropagation();
    if (layout.element_properties[id]?.locked) return;
    const position = getCertificateElementPosition(layout, id);
    const width = layout.element_properties[id]?.width ?? (id === 'eventLogo' || id === 'organizerLogo' ? 18 : 84);
    const height = layout.element_properties[id]?.height ?? (id === 'eventLogo' || id === 'organizerLogo' ? 18 : 8);
    resizeStart.current = { id, handle, clientX: event.clientX, clientY: event.clientY, x: position.x, y: position.y, width, height, ratio: width / height };
    recordPositionUndo(captureLayoutPositions());
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function resizeComponent(event: React.PointerEvent<HTMLButtonElement>) {
    const start = resizeStart.current;
    if (!start || !event.currentTarget.hasPointerCapture(event.pointerId) || !previewRef.current) return;
    const bounds = previewRef.current.getBoundingClientRect();
    const dx = ((event.clientX - start.clientX) / bounds.width) * 100;
    const dy = ((event.clientY - start.clientY) / bounds.height) * 100;
    const horizontal = start.handle.includes('e') ? 1 : start.handle.includes('w') ? -1 : 0;
    const vertical = start.handle.includes('s') ? 1 : start.handle.includes('n') ? -1 : 0;
    const locked = layout.element_properties[start.id]?.lockAspectRatio !== false;
    let widthDelta = horizontal ? dx * horizontal : 0;
    let heightDelta = vertical ? dy * vertical : 0;
    if (locked && horizontal && vertical) {
      if (Math.abs(widthDelta / start.width) >= Math.abs(heightDelta / start.height)) heightDelta = widthDelta / start.ratio;
      else widthDelta = heightDelta * start.ratio;
    } else if (locked && horizontal) heightDelta = widthDelta / start.ratio;
    else if (locked && vertical) widthDelta = heightDelta * start.ratio;
    const width = Math.min(100, Math.max(5, start.width + widthDelta));
    const height = Math.min(50, Math.max(2, start.height + heightDelta));
    const x = Math.min(100 - width / 2, Math.max(width / 2, start.x + (horizontal ? dx / 2 : 0)));
    const y = Math.min(100 - height / 2, Math.max(height / 2, start.y + (vertical ? dy / 2 : 0)));
    updateLayout({
      participant_name_position: start.id === 'participantName' ? { x: Math.min(90, Math.max(10, x)), y: Math.min(85, Math.max(20, y)) } : layout.participant_name_position,
      element_positions: { ...layout.element_positions, [start.id]: { x, y } },
      element_properties: { ...layout.element_properties, [start.id]: { ...layout.element_properties[start.id], width, height } },
    });
  }

  function getResizeHandles() {
    if (!activePreviewComponent || activePreviewComponent === 'signatories') return [];
    const position = getCertificateElementPosition(layout, activePreviewComponent);
    const width = layout.element_properties[activePreviewComponent]?.width ?? (activePreviewComponent === 'eventLogo' || activePreviewComponent === 'organizerLogo' ? 18 : 84);
    const height = layout.element_properties[activePreviewComponent]?.height ?? (activePreviewComponent === 'eventLogo' || activePreviewComponent === 'organizerLogo' ? 18 : 8);
    return [
      { id: 'nw', hx: -1, hy: -1, cursor: 'nwse-resize' }, { id: 'n', hx: 0, hy: -1, cursor: 'ns-resize' }, { id: 'ne', hx: 1, hy: -1, cursor: 'nesw-resize' },
      { id: 'e', hx: 1, hy: 0, cursor: 'ew-resize' }, { id: 'se', hx: 1, hy: 1, cursor: 'nwse-resize' }, { id: 's', hx: 0, hy: 1, cursor: 'ns-resize' },
      { id: 'sw', hx: -1, hy: 1, cursor: 'nesw-resize' }, { id: 'w', hx: -1, hy: 0, cursor: 'ew-resize' },
    ].map((handle) => ({ ...handle, x: position.x + (width * handle.hx) / 2, y: position.y + (height * handle.hy) / 2 }));
  }

  return <main className="mx-auto max-w-[1600px] space-y-6 bg-[#f5f7fa] p-4 sm:p-6 lg:p-8">
    {message && !loading && !loadFailed && <ToastFeedback message={String(message)} tone={isError ? 'error' : 'auto'}>{isError ? <div className="flex flex-wrap items-center justify-between gap-3"><span>{message}</span><button type="button" onClick={() => void load()} className="shrink-0 font-semibold underline underline-offset-2">Try again</button></div> : undefined}</ToastFeedback>}

    {loading ? <div role="status" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6"><span className="sr-only">Loading certificate settings…</span><div className="h-5 w-48 animate-pulse rounded bg-slate-200" /><div className="h-32 animate-pulse rounded-xl bg-slate-100" /><div className="h-32 animate-pulse rounded-xl bg-slate-100" /></div> : loadFailed ? <section role="alert" className="rounded-2xl border border-red-200 bg-white p-6 shadow-sm sm:p-8">
      <div className="mx-auto max-w-xl text-center">
        <h1 className="text-xl font-bold text-[#071b41]">Certificate settings couldn’t load</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">{message || 'Check your connection and try again.'}</p>
        <button type="button" onClick={() => void load()} disabled={loading} className="mt-5 min-h-11 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-orange-700 disabled:opacity-60">Try again</button>
      </div>
    </section> : <><form onSubmit={(event) => void save(event)} className="grid items-start gap-5 xl:grid-cols-[minmax(22rem,4fr)_minmax(0,6fr)]">
      <div className="space-y-5">
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <h2 className="text-lg font-bold text-[#071b41]">Certificate details</h2>
          <label className="mt-4 flex cursor-pointer items-center justify-between gap-4 border-b border-slate-200 pb-4">
            <span className="min-w-0"><span className="block text-sm font-semibold text-slate-800">Enable participant certificates</span><span className="mt-1 block text-sm leading-5 text-slate-600">Allow certificates to be issued to eligible participants.</span></span>
            <span className="relative inline-flex h-6 w-11 shrink-0 items-center">
              <input type="checkbox" role="switch" aria-label="Enable participant certificates" checked={settings.enabled} disabled={busy} onChange={(event) => update({ enabled: event.target.checked })} className="peer sr-only" />
              <span aria-hidden="true" className="absolute inset-0 rounded-full bg-slate-300 transition-colors peer-checked:bg-[#071b41] peer-focus-visible:ring-4 peer-focus-visible:ring-orange-100 peer-disabled:opacity-50" />
              <span aria-hidden="true" className="pointer-events-none absolute left-1 h-4 w-4 rounded-full bg-white shadow-sm transition-transform peer-checked:translate-x-5" />
            </span>
          </label>
          {!templates.length && <p className="mt-3 text-xs text-amber-700">No active certificate template is available, so certificates cannot be issued yet.</p>}
          <div className="mt-5 space-y-5">
            <section aria-labelledby="certificate-background-heading" className="space-y-2">
              <h3 id="certificate-background-heading" className="text-sm font-semibold text-slate-800">Certificate background <span className="font-normal text-slate-500">Optional</span></h3>
              {backgroundUpload || layout.background_reference ? <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                <div className="grid h-36 place-items-center p-3 sm:h-40"><Image src={backgroundUpload?.url ?? layout.background_reference ?? ''} alt="Certificate background preview" width={640} height={360} unoptimized className="h-full w-full rounded-md object-contain" /></div>
                <div className="flex min-h-12 items-center justify-end gap-2 border-t border-slate-200 bg-white px-3">
                  <button type="button" disabled={busy} onClick={() => backgroundInputRef.current?.click()} className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-slate-300 px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 disabled:opacity-50"><Upload size={14} aria-hidden="true" />Replace</button>
                  <button type="button" title="Remove certificate background" aria-label="Remove certificate background" disabled={busy} onClick={() => { if (backgroundUpload?.url.startsWith('blob:')) URL.revokeObjectURL(backgroundUpload.url); setBackgroundUpload(null); updateLayout({ background_reference: null }); }} className="grid h-8 w-8 place-items-center rounded-md border border-slate-300 text-slate-500 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 disabled:opacity-50"><X size={16} aria-hidden="true" /></button>
                </div>
              </div> : <div onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); if (!busy) setBackgroundFile(event.dataTransfer.files?.[0]); }}>
                <input ref={backgroundInputRef} type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; setBackgroundFile(file); }} className="sr-only" aria-label="Upload certificate background" />
                <button type="button" disabled={busy} onClick={() => backgroundInputRef.current?.click()} className="flex min-h-36 w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50/60 px-4 py-6 text-center transition hover:border-orange-300 hover:bg-orange-50/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 disabled:cursor-not-allowed disabled:opacity-50">
                  <ImagePlus size={21} className="text-slate-500" aria-hidden="true" /><span className="text-sm font-semibold text-slate-800">Click to upload or drag and drop</span><span className="text-xs text-slate-500">JPG, PNG or WEBP · Max. 10 MB</span>
                </button>
              </div>}
            </section>
            <section aria-label="Certificate logos" className="space-y-2">
              <div className="grid gap-2">
                <CertificateLogoField label="Event logo" reference={settings.event_logo_reference} pending={imageUploads.event_logo_reference} disabled={busy} onFile={(file) => setImageFile('event_logo_reference', file)} onClear={() => clearImageReference('event_logo_reference')} />
                <CertificateLogoField label="Organizer logo" reference={settings.organizer_logo_reference} pending={imageUploads.organizer_logo_reference} disabled={busy} onFile={(file) => setImageFile('organizer_logo_reference', file)} onClear={() => clearImageReference('organizer_logo_reference')} />
              </div>
              <p className="text-xs text-slate-500">JPG, PNG or WEBP · Max. 10 MB. Transparent PNG logos work best.</p>
            </section>
            <input ref={backgroundUpload || layout.background_reference ? backgroundInputRef : undefined} type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; setBackgroundFile(file); }} className="sr-only" aria-label="Replace certificate background" />
            {error && message.toLowerCase().includes('background') && <p role="alert" className="text-xs font-medium text-red-700">{message}</p>}
            <section aria-labelledby="certificate-signatory-heading" className="space-y-3 border-t border-slate-200 pt-5">
              <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h3 id="certificate-signatory-heading" className="text-sm font-bold text-slate-800">Signatories <span className="ml-1 font-normal text-slate-500">{signatories.length}/5</span></h3><p className="mt-1 text-xs text-slate-600">PNG, JPG, or WEBP · Max 10 MB. PNG recommended.</p></div><button type="button" onClick={addSignatory} disabled={busy || signatories.length >= 5} className="inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-orange-200 px-3 text-sm font-semibold text-orange-700 hover:bg-orange-50 disabled:cursor-not-allowed disabled:opacity-50"><Plus size={15} aria-hidden="true" />Add signatory</button></div>
              {signatories.length === 0 ? <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-4 text-center"><p className="text-sm font-semibold text-slate-700">No signatories added</p><p className="mt-1 text-xs text-slate-500">Add a signer if this certificate needs an authorized signature.</p></div> : <div className="space-y-2">{signatories.map((signatory, index) => {
                const pending = signatureUploads[signatory.id];
                const signaturePreview = pending?.url ?? signatory.signature_image_reference;
                const expanded = expandedSignatories.includes(signatory.id);
                return <section key={signatory.id} className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                  <div className="flex items-center gap-1">
                    <button type="button" aria-expanded={expanded} aria-controls={`signatory-panel-${signatory.id}`} onClick={() => setExpandedSignatories((current) => expanded ? current.filter((id) => id !== signatory.id) : [...current, signatory.id])} className="flex min-h-12 min-w-0 flex-1 items-center gap-2.5 px-3 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-orange-500">
                      <ChevronDown size={15} className={`shrink-0 text-slate-500 transition-transform ${expanded ? 'rotate-180' : ''}`} aria-hidden="true" />
                      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-slate-800">{signatory.name || `Signatory ${index + 1}`}</span><span className="block truncate text-xs text-slate-500">{signatory.position || 'Title not set'} · {signaturePreview ? 'Signature uploaded' : 'No signature'}</span></span>
                    </button>
                    <button type="button" title={`Remove signatory ${index + 1}`} aria-label={`Remove signatory ${index + 1}`} disabled={busy} onClick={() => removeSignatory(signatory.id)} className="mr-2 grid h-8 w-8 shrink-0 place-items-center rounded-md text-slate-500 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"><X size={15} aria-hidden="true" /></button>
                  </div>
                  {expanded && <div id={`signatory-panel-${signatory.id}`} className="space-y-3 border-t border-slate-200 bg-slate-50/50 p-3">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <label className="block text-xs font-semibold text-slate-600">Full name <span className="text-orange-600">*</span><input maxLength={200} value={signatory.name} disabled={busy} onFocus={() => beginSignatoryEdit(signatory.id)} onBlur={() => endSignatoryEdit(signatory.id)} onChange={(event) => updateSignatory(signatory.id, { name: event.target.value })} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm font-normal text-slate-900 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100 disabled:bg-slate-100" placeholder="e.g. Maria Santos" required /></label>
                    <label className="block text-xs font-semibold text-slate-600">Position / title<input maxLength={200} value={signatory.position} disabled={busy} onFocus={() => beginSignatoryEdit(signatory.id)} onBlur={() => endSignatoryEdit(signatory.id)} onChange={(event) => updateSignatory(signatory.id, { position: event.target.value })} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm font-normal text-slate-900 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100 disabled:bg-slate-100" placeholder="e.g. Race Director" /></label>
                    <input ref={(element) => { signatureInputRefs.current[signatory.id] = element; }} type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(event) => {
                      const file = event.currentTarget.files?.[0];
                      event.currentTarget.value = '';
                      if (!file) return;
                      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size <= 0 || file.size > 10 * 1024 * 1024) { setError(true); setMessage(`${file.name} must be a JPG, PNG, or WEBP image up to 10 MB.`); return; }
                      setError(false); setMessage('');
                      setSignatoryImage(signatory.id, file);
                    }} className="sr-only" aria-label={`Upload signature for ${signatory.name || `signatory ${index + 1}`}`} />
                  </div>
                  <div className="flex items-center justify-between gap-3 rounded-md border border-slate-200 bg-white px-2.5 py-2">
                    <div className="flex min-w-0 items-center gap-2">
                      {signaturePreview ? <Image src={signaturePreview} alt={`Signatory ${index + 1} signature preview`} width={84} height={36} unoptimized className="h-9 w-20 shrink-0 rounded bg-slate-50 object-contain" /> : <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-slate-100 text-slate-500"><Upload size={15} aria-hidden="true" /></span>}
                      <span className="flex min-w-0 items-center gap-1 text-xs text-slate-600">{signaturePreview ? <><Check size={13} className="shrink-0 text-emerald-600" aria-hidden="true" />Signature uploaded</> : 'No signature image'}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button type="button" disabled={busy} onClick={() => signatureInputRefs.current[signatory.id]?.click()} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"><Upload size={14} aria-hidden="true" />{signaturePreview ? 'Replace' : 'Upload signature'}</button>
                      {signaturePreview && <button type="button" title="Remove signature image" aria-label={`Remove signature image for ${signatory.name || `signatory ${index + 1}`}`} disabled={busy} onClick={() => {
                    beginSignatoryEdit(signatory.id);
                    setSignatureUploads((current) => { const next = { ...current }; delete next[signatory.id]; return next; });
                    updateSignatory(signatory.id, { signature_image_reference: null });
                    endSignatoryEdit(signatory.id);
                  }} className="grid h-8 w-8 place-items-center rounded-md text-slate-500 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"><X size={15} aria-hidden="true" /></button>}
                    </div>
                  </div>
                  </div>}
                </section>;
              })}</div>}
            </section>
            <div className="flex flex-wrap justify-end gap-3 border-t border-slate-200 pt-4">
              <button type="button" onClick={() => void issueCertificates()} disabled={busy || dirty || !settings.enabled || !settings.template_id} title={dirty ? 'Save settings before issuing certificates' : undefined} className="min-h-11 rounded-xl border border-orange-300 bg-white px-5 py-2.5 text-sm font-bold text-orange-700 transition hover:bg-orange-50 disabled:cursor-not-allowed disabled:opacity-50">Issue eligible certificates &amp; email</button>
              <button disabled={busy} className="min-h-11 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-orange-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange-200 disabled:cursor-wait disabled:opacity-60">{busy ? 'Saving…' : 'Save certificate settings'}</button>
            </div>
          </div>
        </section>
      </div>

      <aside className={fullscreen ? 'fixed inset-3 z-[100] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-xl sm:inset-5 sm:p-6' : 'min-w-0 self-start rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 xl:sticky xl:top-6'}>
        <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-2"><h2 className="text-lg font-bold text-[#071b41]">Certificate preview</h2><details className="group relative"><summary title="Certificate editor help" aria-label="Certificate editor help" className="grid h-7 w-7 cursor-pointer list-none place-items-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"><HelpCircle size={17} /></summary><div className="absolute left-0 top-9 z-20 w-64 rounded-lg border border-slate-200 bg-white p-3 text-xs leading-5 text-slate-600 shadow-lg"><p>Select an element to edit it. Drag it to move, or use the arrow keys; hold Shift to move farther.</p><p className="mt-2">Select text to format it. Double-click a logo or press C to crop; drag inside to reposition and scroll to zoom. Use Delete to remove optional elements and Ctrl/Cmd+Z to undo.</p><p className="mt-2">Save before issuing certificates. Each issued certificate gets a unique verification code.</p></div></details></div><div className="flex items-center gap-2"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${settings.enabled ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{settings.enabled ? 'Certificates on' : 'Certificates off'}</span><button type="button" onClick={() => setFullscreen((current) => !current)} title={fullscreen ? 'Exit fullscreen (Esc)' : 'Open fullscreen editor'} aria-label={fullscreen ? 'Exit fullscreen' : 'Open fullscreen editor'} className="grid h-8 w-8 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500">{fullscreen ? <Minimize2 size={17} /> : <Maximize2 size={17} />}</button></div></div>
        {!settings.enabled && <p className="mt-1 text-xs leading-5 text-slate-500">You can edit the preview now. Turn certificates on above before issuing them.</p>}
        <fieldset disabled={busy} className="certificate-toolbar mt-3 flex min-w-0 flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1.5" role="toolbar" aria-label="Certificate formatting toolbar">
          <button type="button" onClick={undoPosition} disabled={!canUndoPosition || busy} title="Undo (Ctrl+Z)" aria-label="Undo" className="toolbar-icon"><Undo2 size={15} /></button>
          <button type="button" onClick={redoPosition} disabled={!canRedoPosition || busy} title="Redo (Ctrl+Shift+Z)" aria-label="Redo" className="toolbar-icon"><Redo2 size={15} /></button>
          <span className="mx-1 h-6 border-l border-slate-300" />
          <>
            <select aria-label="Font family" disabled={textToolbarDisabled} value={selectedElementProperty?.fontFamily ?? 'Arial'} onChange={(event) => updateElementProperty({ fontFamily: event.target.value as CertificateElementProperty['fontFamily'] })} className="toolbar-select">
              <option style={{ fontFamily: 'Arial' }}>Arial</option><option style={{ fontFamily: 'Georgia' }}>Georgia</option><option style={{ fontFamily: 'Times New Roman' }}>Times New Roman</option><option style={{ fontFamily: 'Courier New' }}>Courier New</option>
            </select>
            <button type="button" disabled={textToolbarDisabled} onClick={() => updateElementProperty({ fontSize: Math.max(6, (selectedElementProperty?.fontSize ?? 12) - 1) })} title="Decrease font size" className="toolbar-icon">−</button>
            <input aria-label="Font size" disabled={textToolbarDisabled} type="number" min="6" max="96" value={selectedElementProperty?.fontSize ?? 12} onChange={(event) => updateElementProperty({ fontSize: Number(event.target.value) })} className="toolbar-number toolbar-font-size w-12 text-center" />
            <button type="button" disabled={textToolbarDisabled} onClick={() => updateElementProperty({ fontSize: Math.min(96, (selectedElementProperty?.fontSize ?? 12) + 1) })} title="Increase font size" className="toolbar-icon">+</button>
            <button type="button" disabled={textToolbarDisabled} aria-label="Bold" aria-pressed={selectedElementProperty?.fontWeight === 'bold'} onClick={() => updateElementProperty({ fontWeight: selectedElementProperty?.fontWeight === 'bold' ? 'normal' : 'bold' })} className={`toolbar-icon ${selectedElementProperty?.fontWeight === 'bold' ? 'bg-orange-100 text-orange-700' : ''}`}><Bold size={14} /></button>
            <button type="button" disabled={textToolbarDisabled} aria-label="Italic" aria-pressed={selectedElementProperty?.fontStyle === 'italic'} onClick={() => updateElementProperty({ fontStyle: selectedElementProperty?.fontStyle === 'italic' ? 'normal' : 'italic' })} className={`toolbar-icon ${selectedElementProperty?.fontStyle === 'italic' ? 'bg-orange-100 text-orange-700' : ''}`}><Italic size={14} /></button>
            <button type="button" disabled={textToolbarDisabled} aria-label="Underline" aria-pressed={selectedElementProperty?.textDecoration === 'underline'} onClick={() => updateElementProperty({ textDecoration: selectedElementProperty?.textDecoration === 'underline' ? 'none' : 'underline' })} className={`toolbar-icon ${selectedElementProperty?.textDecoration === 'underline' ? 'bg-orange-100 text-orange-700' : ''}`}><Underline size={14} /></button>
            <label className="toolbar-color" title="Text color"><span aria-hidden="true" style={{ borderBottomColor: selectedElementProperty?.color ?? '#071B41' }}>A</span><input aria-label="Text color" disabled={textToolbarDisabled} type="color" value={selectedElementProperty?.color ?? '#071B41'} onChange={(event) => updateElementProperty({ color: event.target.value.toUpperCase() })} /></label>
            <label className="toolbar-align" title="Text alignment">
              {selectedElementProperty?.textAlign === 'left' ? <AlignLeft size={15} aria-hidden="true" /> : selectedElementProperty?.textAlign === 'right' ? <AlignRight size={15} aria-hidden="true" /> : <AlignCenter size={15} aria-hidden="true" />}
              <select aria-label="Text alignment" disabled={textToolbarDisabled} value={selectedElementProperty?.textAlign ?? 'center'} onChange={(event) => updateElementProperty({ textAlign: event.target.value as CertificateElementProperty['textAlign'] })}><option value="left">Align left</option><option value="center">Align center</option><option value="right">Align right</option></select>
              <ChevronDown size={13} aria-hidden="true" />
            </label>
          </>
          <details className="toolbar-menu relative"><summary title="Advanced text formatting" aria-label="Advanced text formatting" className={`toolbar-icon list-none ${textToolbarDisabled ? 'pointer-events-none opacity-40' : ''}`}><MoreHorizontal size={17} /></summary><div className="absolute right-0 top-9 z-20 flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-2 shadow-lg"><label className="toolbar-label">Spacing<input aria-label="Letter spacing" disabled={textToolbarDisabled} type="number" min="-2" max="20" step="0.1" value={selectedElementProperty?.letterSpacing ?? 0} onChange={(event) => updateElementProperty({ letterSpacing: Number(event.target.value) })} className="toolbar-number w-12" /></label><label className="toolbar-label">Line height<input aria-label="Line height" disabled={textToolbarDisabled} type="number" min="0.7" max="3" step="0.1" value={selectedElementProperty?.lineHeight ?? 1.2} onChange={(event) => updateElementProperty({ lineHeight: Number(event.target.value) })} className="toolbar-number w-12" /></label></div></details>
          <span className="mx-1 h-6 border-l border-slate-300" />
          <details className="toolbar-menu relative"><summary title="Layer arrangement" aria-label="Layer arrangement" className={`toolbar-icon list-none ${!activePreviewComponent ? 'pointer-events-none opacity-40' : ''}`}><BringToFront size={15} /></summary><div className="absolute right-0 top-9 z-20 min-w-40 rounded-lg border border-slate-200 bg-white p-1 shadow-lg"><button type="button" onClick={() => moveLayer('forward')} disabled={!activePreviewComponent || busy} className="toolbar-menu-item"><ArrowUp size={14} />Bring forward</button><button type="button" onClick={() => moveLayer('backward')} disabled={!activePreviewComponent || busy} className="toolbar-menu-item"><ArrowDown size={14} />Send backward</button><button type="button" onClick={() => moveLayer('front')} disabled={!activePreviewComponent || busy} className="toolbar-menu-item"><BringToFront size={14} />Bring to front</button><button type="button" onClick={() => moveLayer('back')} disabled={!activePreviewComponent || busy} className="toolbar-menu-item"><SendToBack size={14} />Send to back</button></div></details>
          <button type="button" onClick={duplicateSelectedText} disabled={!canDuplicateSelectedText} title={settings.certificate_message?.trim() ? 'Clear the certificate message field to duplicate text there' : 'Duplicate selected text as a certificate message'} aria-label="Duplicate selected text" className="toolbar-icon"><Copy size={15} /></button>
          <button type="button" onClick={() => activePreviewComponent && updateElementProperty({ locked: !selectedElementProperty?.locked })} disabled={!activePreviewComponent || busy} title={selectedElementProperty?.locked ? 'Unlock element' : 'Lock element'} aria-label={selectedElementProperty?.locked ? 'Unlock element' : 'Lock element'} className="toolbar-icon">{selectedElementProperty?.locked ? <Unlock size={14} /> : <Lock size={14} />}</button>
          <button type="button" onClick={deleteSelectedComponent} disabled={!activePreviewComponent || protectedComponents.includes(activePreviewComponent) || selectedElementProperty?.locked || busy} title="Delete selected element" aria-label="Delete selected element" className="toolbar-icon text-red-700"><Trash2 size={14} /></button>
        </fieldset>
        <style jsx>{`.certificate-toolbar{overflow:visible}.toolbar-icon{display:inline-flex;width:32px;height:32px;flex:none;align-items:center;justify-content:center;border:0;border-radius:6px;background:transparent;color:#475569;transition:background-color .15s,color .15s}.toolbar-icon:hover:not(:disabled){background:#e8eef7;color:#0f2348}.toolbar-icon:focus-visible,.toolbar-menu-item:focus-visible{outline:2px solid #f97316;outline-offset:1px}.toolbar-icon:disabled{opacity:.4;cursor:not-allowed}.toolbar-icon[aria-pressed=true],.toolbar-icon.bg-orange-100{background:#dbeafe;color:#0f2348}.toolbar-label{display:inline-flex;min-height:32px;align-items:center;gap:5px;border:0;background:transparent;padding:0 4px;font-size:11px;color:#475569;white-space:nowrap}.toolbar-select,.toolbar-number{height:32px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;padding:0 7px;font-size:12px;color:#0f172a;outline:none}.toolbar-select:focus,.toolbar-number:focus{border-color:#f97316;box-shadow:0 0 0 2px #ffedd5}.toolbar-font-size{-moz-appearance:textfield}.toolbar-font-size::-webkit-inner-spin-button,.toolbar-font-size::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}.toolbar-select:first-of-type{width:108px}.toolbar-align{position:relative;display:inline-flex;height:32px;width:40px;flex:none;align-items:center;justify-content:space-between;border-left:1px solid #dbe2ea;padding-left:8px;color:#475569;cursor:pointer}.toolbar-align select{position:absolute;inset:0;width:100%;height:100%;appearance:none;border:0;background:transparent;color:transparent;cursor:pointer;outline:none}.toolbar-align select option{color:#334155}.toolbar-color{position:relative;display:inline-flex;width:32px;height:32px;flex:none;align-items:center;justify-content:center;border-radius:6px;color:#0f2348;font-size:14px;font-weight:700}.toolbar-color span{border-bottom:2px solid #0f2348;padding:0 2px}.toolbar-color input{position:absolute;inset:0;width:100%;height:100%;cursor:pointer;opacity:0}.toolbar-menu summary::-webkit-details-marker{display:none}.toolbar-menu-item{display:flex;width:100%;align-items:center;gap:8px;border:0;border-radius:5px;background:white;padding:8px 10px;text-align:left;font-size:12px;color:#334155;white-space:nowrap}.toolbar-menu-item:hover:not(:disabled){background:#f1f5f9}.toolbar-menu-item:disabled{opacity:.4;cursor:not-allowed}`}</style>
        <div className="mt-2 w-full">
        <div ref={previewRef} onPointerDown={(event) => { if (event.target === event.currentTarget) setActivePreviewComponent(null); }} className="relative mx-auto aspect-[1.414/1] w-full overflow-hidden border border-slate-200 bg-white bg-cover bg-center text-center" style={{ backgroundImage: `url("${backgroundUpload?.url ?? layout.background_reference ?? selectedTemplate?.background_asset_reference ?? ''}")` }}>
          {settings.event_logo_reference && isComponentVisible('eventLogo') && <button type="button" {...draggableProps('eventLogo', 'the event logo')} className={`${draggableProps('eventLogo', 'the event logo').className} grid place-items-center overflow-hidden`}><Image src={imageUploads.event_logo_reference?.url ?? settings.event_logo_reference} alt="Event logo" width={100} height={70} unoptimized className="h-full w-full object-contain" style={{ objectFit: (cropMode && activePreviewComponent === 'eventLogo') || (layout.element_properties.eventLogo?.cropZoom ?? 1) > 1 ? 'cover' : 'contain', objectPosition: `${layout.element_properties.eventLogo?.cropX ?? 50}% ${layout.element_properties.eventLogo?.cropY ?? 50}%`, transform: `scale(${layout.element_properties.eventLogo?.cropZoom ?? 1})` }} /></button>}
          {settings.organizer_logo_reference && isComponentVisible('organizerLogo') && <button type="button" {...draggableProps('organizerLogo', 'the organizer logo')} className={`${draggableProps('organizerLogo', 'the organizer logo').className} grid place-items-center overflow-hidden`}><Image src={imageUploads.organizer_logo_reference?.url ?? settings.organizer_logo_reference} alt="Organizer logo" width={100} height={70} unoptimized className="h-full w-full object-contain" style={{ objectFit: (cropMode && activePreviewComponent === 'organizerLogo') || (layout.element_properties.organizerLogo?.cropZoom ?? 1) > 1 ? 'cover' : 'contain', objectPosition: `${layout.element_properties.organizerLogo?.cropX ?? 50}% ${layout.element_properties.organizerLogo?.cropY ?? 50}%`, transform: `scale(${layout.element_properties.organizerLogo?.cropZoom ?? 1})` }} /></button>}
          {isComponentVisible('eventName') && <button type="button" {...draggableProps('eventName', 'the event name')} {...inlineTextProps('eventName')} className={`${draggableProps('eventName', 'the event name').className} w-[84%] truncate text-[9px] font-bold uppercase tracking-[0.15em] text-orange-700 sm:text-[10px] sm:tracking-[0.2em]`}>{displayEventName}</button>}
          {isComponentVisible('templateName') && <button type="button" {...draggableProps('templateName', 'the template label')} {...inlineTextProps('templateName')} className={`${draggableProps('templateName', 'the template label').className} w-[84%] truncate text-[9px] uppercase tracking-[0.12em] text-slate-500 sm:text-[10px] sm:tracking-[0.18em]`}>{displayTemplateName}</button>}
          {isComponentVisible('certificateTitle') && <button type="button" {...draggableProps('certificateTitle', 'the certificate title')} {...inlineTextProps('certificateTitle')} className={`${draggableProps('certificateTitle', 'the certificate title').className} w-[84%] line-clamp-2 text-sm font-bold leading-tight text-[#071b41] sm:text-lg`}>{previewCertificateTitle}</button>}
          {isComponentVisible('presentation') && <button type="button" {...draggableProps('presentation', 'the award description')} {...inlineTextProps('presentation')} className={`${draggableProps('presentation', 'the award description').className} w-[84%] text-[9px] text-slate-600 sm:text-[10px]`}>{displayPresentation}</button>}
          <button type="button" {...draggableProps('participantName', 'the sample participant name')} {...inlineTextProps('participantName')} className={`${draggableProps('participantName', 'the sample participant name').className} max-w-[85%] break-words px-2 py-1 text-xs font-semibold sm:px-3 sm:text-sm`}>{layout.content_overrides.participantName ?? 'Sample Participant Name'}</button>
          {isComponentVisible('eventDetails') && <button type="button" {...draggableProps('eventDetails', 'the category and event details')} className={`${draggableProps('eventDetails', 'the category and event details').className} w-[84%] truncate text-[8px] text-slate-600 sm:text-[9px]`}>{generatedEventDetails}</button>}
          {!isParticipationCertificate && isComponentVisible('raceResults') && <button type="button" {...draggableProps('raceResults', 'the race result details')} className={`${draggableProps('raceResults', 'the race result details').className} w-[84%] truncate text-[7px] text-slate-500 sm:text-[8px]`}>Published finish time and rank appear here when available</button>}
          {isComponentVisible('certificateMessage') && <button type="button" {...draggableProps('certificateMessage', 'the certificate message')} {...inlineTextProps('certificateMessage')} data-placeholder={certificateMessagePlaceholder} className={`${draggableProps('certificateMessage', 'the certificate message').className} w-[84%] line-clamp-2 text-[8px] leading-3 sm:text-[9px] sm:leading-4 ${settings.certificate_message ? 'text-slate-600' : 'text-slate-400 italic'}`}>{settings.certificate_message ?? certificateMessagePlaceholder}</button>}
          {previewSignatories.length > 0 && isComponentVisible('signatories') && previewSignatories.map((signatory) => {
            const signatureImage = signatureUploads[signatory.id]?.url ?? signatory.signature_image_reference;
            const placement = layout.signatory_positions[signatory.id] ?? { x: 50, y: 87, scale: 1, customPosition: false };
            const selected = activePreviewComponent === 'signatories' && selectedSignatoryId === signatory.id;
            const width = 24;
            return <button key={signatory.id} type="button" aria-label={`Select and move signatory ${signatory.name || ''}`} onPointerDown={(event) => beginSignatoryDrag(signatory.id, event)} onPointerMove={(event) => moveSignatory(signatory.id, event)} onPointerUp={() => { dragStartPosition.current = null; hasMovedDuringDrag.current = false; }} onPointerCancel={() => { dragStartPosition.current = null; hasMovedDuringDrag.current = false; }} onFocus={() => { setActivePreviewComponent('signatories'); setSelectedSignatoryId(signatory.id); }} onKeyDown={(event) => {
              const moves: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
              const delta = moves[event.key];
              if (!delta || layout.element_properties.signatories?.locked) return;
              event.preventDefault();
              recordPositionUndo(captureLayoutPositions());
              updateSignatoryLayout(signatory.id, { x: Math.min(90, Math.max(10, placement.x + delta[0] * (event.shiftKey ? 2 : 0.5))), y: Math.min(96, Math.max(68, placement.y + delta[1] * (event.shiftKey ? 2 : 0.5))), customPosition: true });
            }} className={`absolute z-30 flex flex-col items-center justify-start overflow-visible rounded-sm px-1 pt-0.5 text-center touch-none ${layout.element_properties.signatories?.locked ? 'cursor-not-allowed' : 'cursor-grab active:cursor-grabbing'} ${selected ? 'outline outline-1 outline-violet-500 outline-offset-1' : ''}`} style={{ left: `${placement.x}%`, top: `${placement.y}%`, width: `${width}%`, minHeight: '14%', opacity: (layout.element_properties.signatories?.opacity ?? 100) / 100, transform: `translate(-50%, -50%) scale(${placement.scale})`, zIndex: (layout.element_properties.signatories?.layerOrder ?? 0) + 30 }}>
              {signatureImage ? <Image src={signatureImage} alt="" aria-hidden="true" width={160} height={48} unoptimized className="h-10 w-[82%] shrink-0 object-contain" style={{ objectFit: (layout.element_properties.signatories?.cropZoom ?? 1) > 1 ? 'cover' : 'contain', objectPosition: `${layout.element_properties.signatories?.cropX ?? 50}% ${layout.element_properties.signatories?.cropY ?? 50}%` }} /> : <span aria-hidden="true" className="h-10 w-[82%] shrink-0" />}
              <span aria-hidden="true" className="mt-0.5 w-[82%] shrink-0 border-t border-slate-600" />
              <span className="mt-1 block max-w-full whitespace-normal break-words text-[14px] font-semibold leading-4 text-slate-800">{signatory.name}</span>
              {signatory.position && <span className="block max-w-full whitespace-normal break-words text-[12px] leading-4 text-slate-600">{signatory.position}</span>}
            </button>;
          })}
          {activePreviewComponent === 'signatories' && selectedSignatoryId && !layout.element_properties.signatories?.locked && (() => {
            const placement = layout.signatory_positions[selectedSignatoryId];
            if (!placement) return null;
            return <button type="button" aria-label="Resize selected signatory group" title="Resize signatory group" className="absolute z-[200] h-3 w-3 touch-none rounded-full border-2 border-violet-500 bg-white shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500" style={{ left: `${placement.x + 12 * placement.scale}%`, top: `${placement.y + 7 * placement.scale}%`, transform: 'translate(-50%, -50%)', cursor: 'nwse-resize' }} onPointerDown={(event) => beginSignatoryResize(selectedSignatoryId, event)} onPointerMove={resizeSignatory} onPointerUp={() => { signatoryResizeStart.current = null; }} onPointerCancel={() => { signatoryResizeStart.current = null; }} />;
          })()}
          {activePreviewComponent && activePreviewComponent !== 'signatories' && !layout.element_properties[activePreviewComponent]?.locked && getResizeHandles().map((handle) => <button key={handle.id} type="button" aria-label={`Resize ${componentLabels[activePreviewComponent]} ${handle.id}`} title={`Resize ${componentLabels[activePreviewComponent]}`} className={`absolute z-[200] touch-none border-2 border-violet-500 bg-white shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 ${handle.hx === 0 || handle.hy === 0 ? 'h-2.5 w-3 rounded-sm' : 'h-3 w-3 rounded-full'}`} style={{ left: `${handle.x}%`, top: `${handle.y}%`, transform: 'translate(-50%, -50%)', cursor: handle.cursor }} onPointerDown={(event) => startResize(activePreviewComponent, handle.id, event)} onPointerMove={resizeComponent} onPointerUp={() => { resizeStart.current = null; }} onPointerCancel={() => { resizeStart.current = null; }} />)}          {centerGuides.x && <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-1/2 z-[150] border-l border-dashed border-sky-400" />}
          {centerGuides.y && <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-1/2 z-[150] border-t border-dashed border-sky-400" />}
        </div>
        </div>
        {activePreviewComponent && activePreviewComponent !== 'eventDetails' && activePreviewComponent !== 'participantName' && activePreviewComponent !== 'eventLogo' && activePreviewComponent !== 'organizerLogo' && activePreviewComponent !== 'signatories' && !inlineEditableComponents.includes(activePreviewComponent) && <section aria-labelledby="selected-certificate-content-heading" className="mt-3 rounded-xl border border-orange-200 bg-orange-50/40 p-4">
          <h3 id="selected-certificate-content-heading" className="text-sm font-bold text-slate-800">Edit {componentLabels[activePreviewComponent]}</h3>
          {activePreviewComponent === 'eventName' && <label className="mt-3 block text-xs font-semibold text-slate-700">Event name on certificate<input maxLength={240} value={layout.content_overrides.eventName ?? event.name} disabled={busy} onBlur={() => { contentEditActive.current = false; }} onChange={(inputEvent) => updateContentOverride('eventName', inputEvent.target.value)} className={controlClass} /><span className="mt-1 block font-normal text-slate-500">This display override affects certificates only; the event record stays unchanged.</span></label>}
          {activePreviewComponent === 'templateName' && <label className="mt-3 block text-xs font-semibold text-slate-700">Template label<input maxLength={240} value={layout.content_overrides.templateName ?? getCertificateTemplateLabel(selectedTemplate?.name)} disabled={busy} onBlur={() => { contentEditActive.current = false; }} onChange={(inputEvent) => updateContentOverride('templateName', inputEvent.target.value)} className={controlClass} /></label>}
          {activePreviewComponent === 'certificateTitle' && <label className="mt-3 block text-xs font-semibold text-slate-700">Certificate title<input maxLength={240} value={settings.certificate_title ?? ''} disabled={busy} onBlur={() => { contentEditActive.current = false; }} onChange={(inputEvent) => { beginContentEdit(); update({ certificate_title: inputEvent.target.value || null }); }} className={controlClass} placeholder={isParticipationCertificate ? 'Certificate of Participation' : 'Certificate of Completion'} /></label>}
          {activePreviewComponent === 'presentation' && <label className="mt-3 block text-xs font-semibold text-slate-700">Award description<input maxLength={500} value={layout.content_overrides.presentation ?? (isParticipationCertificate ? 'In recognition of your participation in' : 'For successfully completing')} disabled={busy} onBlur={() => { contentEditActive.current = false; }} onChange={(inputEvent) => updateContentOverride('presentation', inputEvent.target.value)} className={controlClass} /></label>}
          {activePreviewComponent === 'certificateMessage' && <label className="mt-3 block text-xs font-semibold text-slate-700">Certificate message<textarea maxLength={4000} rows={3} value={settings.certificate_message ?? ''} disabled={busy} onBlur={() => { contentEditActive.current = false; }} onChange={(inputEvent) => { beginContentEdit(); update({ certificate_message: inputEvent.target.value || null }); }} className={`${controlClass} min-h-20 resize-y`} placeholder="Optional message for participants" /></label>}
          {activePreviewComponent === 'raceResults' && <p className="mt-2 text-xs leading-5 text-slate-600">Finish time and rank come from published event results so certificates stay aligned with the official results.</p>}
          {activePreviewComponent === 'verificationFooter' && <p className="mt-2 text-xs leading-5 text-slate-600">Certificate references and verification codes are generated automatically for each issued certificate.</p>}
        </section>}
        {hiddenComponents.length > 0 && <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3"><p className="text-xs font-semibold text-slate-700">Removed from certificate</p><div className="mt-2 flex flex-wrap gap-2">{hiddenComponents.map((id) => <button key={id} type="button" onClick={() => restoreComponent(id)} disabled={busy} className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-orange-300 hover:text-orange-700 disabled:opacity-50">Restore {componentLabels[id]}</button>)}</div></div>}
      </aside>
    </form><CertificateHistoryPanel eventId={params.eventId} refreshToken={certificateRefreshToken} /> </>}
  </main>;
}
