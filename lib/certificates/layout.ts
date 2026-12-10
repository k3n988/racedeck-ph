export type ParticipantNamePosition = { x: number; y: number };
export type CertificateSignatory = { id: string; name: string; position: string; signature_image_reference: string | null };
export type CertificateSignatoryLayout = { x: number; y: number; scale: number; customPosition: boolean };
export type CertificateComponentId = 'eventLogo' | 'organizerLogo' | 'eventName' | 'templateName' | 'certificateTitle' | 'presentation' | 'participantName' | 'eventDetails' | 'raceResults' | 'certificateMessage' | 'signatories' | 'verificationFooter';
export type CertificateElementPositions = Record<CertificateComponentId, ParticipantNamePosition>;
export type CertificateContentOverrides = Partial<Record<'eventName' | 'templateName' | 'presentation' | 'participantName', string>>;
export type CertificateElementProperty = {
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  layerOrder: number;
  locked: boolean;
  lockAspectRatio: boolean;
  fontFamily: 'Arial' | 'Georgia' | 'Times New Roman' | 'Courier New';
  fontSize: number;
  fontWeight: 'normal' | 'bold';
  fontStyle: 'normal' | 'italic';
  textDecoration: 'none' | 'underline';
  color: string;
  textAlign: 'left' | 'center' | 'right';
  letterSpacing: number;
  lineHeight: number;
  cropX: number;
  cropY: number;
  cropZoom: number;
};
export type CertificateElementProperties = Partial<Record<CertificateComponentId, Partial<CertificateElementProperty>>>;
export type CertificateLayoutSettings = {
  participant_name_position?: ParticipantNamePosition;
  background_reference?: string | null;
  signatories?: CertificateSignatory[];
  signatory_positions?: Record<string, CertificateSignatoryLayout>;
  element_positions?: Partial<CertificateElementPositions>;
  hidden_components?: CertificateComponentId[];
  content_overrides?: CertificateContentOverrides;
  element_properties?: CertificateElementProperties;
};

const LAYOUT_KEY = 'racedeck_certificate_layout';
export function getCertificateTemplateLabel(value: string | null | undefined): string {
  const label = value?.trim();
  if (!label || /^racedeck finisher$/i.test(label)) return 'Official Race Certificate';
  return label;
}

const defaultPosition: ParticipantNamePosition = { x: 50, y: 64 };
const defaultElementPositions: CertificateElementPositions = {
  eventLogo: { x: 10, y: 15 },
  organizerLogo: { x: 90, y: 15 },
  eventName: { x: 50, y: 27 },
  templateName: { x: 50, y: 36 },
  certificateTitle: { x: 50, y: 43 },
  presentation: { x: 50, y: 56 },
  participantName: defaultPosition,
  eventDetails: { x: 50, y: 73 },
  raceResults: { x: 50, y: 76 },
  certificateMessage: { x: 50, y: 79 },
  signatories: { x: 50, y: 91 },
  verificationFooter: { x: 50, y: 97 },
};
const componentIds: CertificateComponentId[] = ['eventLogo', 'organizerLogo', 'eventName', 'templateName', 'certificateTitle', 'presentation', 'participantName', 'eventDetails', 'raceResults', 'certificateMessage', 'signatories', 'verificationFooter'];
const defaultElementProperty: CertificateElementProperty = {
  width: 80, height: 8, rotation: 0, opacity: 100, layerOrder: 0, locked: false, lockAspectRatio: true,
  fontFamily: 'Arial', fontSize: 12, fontWeight: 'normal', fontStyle: 'normal', textDecoration: 'none', color: '#071B41',
  textAlign: 'center', letterSpacing: 0, lineHeight: 1.2, cropX: 50, cropY: 50, cropZoom: 1,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function defaultSignatoryPosition(index: number, count: number): CertificateSignatoryLayout {
  if (count === 1) return { x: 50, y: 87, scale: 1, customPosition: false };
  if (count === 2) return { x: index === 0 ? 31 : 69, y: 87, scale: 1, customPosition: false };
  if (count === 3) return { x: [21, 50, 79][index] ?? 50, y: 87, scale: 1, customPosition: false };
  if (count === 4) return { x: [15, 38, 62, 85][index] ?? 50, y: 87, scale: 0.9, customPosition: false };
  return index < 2
    ? { x: index === 0 ? 35 : 65, y: 78, scale: 0.9, customPosition: false }
    : { x: [21, 50, 79][index - 2] ?? 50, y: 92, scale: 0.9, customPosition: false };
}

export function distributeSignatoryPositions(signatories: CertificateSignatory[], previous: Record<string, CertificateSignatoryLayout> = {}): Record<string, CertificateSignatoryLayout> {
  return Object.fromEntries(signatories.map((signatory, index) => {
    const old = previous[signatory.id];
    const fallback = defaultSignatoryPosition(index, signatories.length);
    return [signatory.id, old?.customPosition ? old : fallback];
  }));
}

export function readCertificateLayout(config: unknown): Required<CertificateLayoutSettings> & { element_positions: CertificateElementPositions } {
  const entry = Array.isArray(config) ? config.find((item) => isRecord(item) && item.key === LAYOUT_KEY) : null;
  const value = isRecord(entry) ? entry : {};
  const position = isRecord(value.participant_name_position) ? value.participant_name_position : {};
  const x = typeof position.x === 'number' && Number.isFinite(position.x) ? Math.min(90, Math.max(10, position.x)) : defaultPosition.x;
  const y = typeof position.y === 'number' && Number.isFinite(position.y) ? Math.min(85, Math.max(20, position.y)) : defaultPosition.y;
  const rawPositions = isRecord(value.element_positions) ? value.element_positions : {};
  const elementPositions = Object.fromEntries(Object.entries(defaultElementPositions).map(([key, fallback]) => {
    const candidate = isRecord(rawPositions[key]) ? rawPositions[key] : key === 'participantName' ? position : {};
    const x = typeof candidate.x === 'number' && Number.isFinite(candidate.x) ? Math.min(94, Math.max(6, candidate.x)) : fallback.x;
    const y = typeof candidate.y === 'number' && Number.isFinite(candidate.y) ? Math.min(97, Math.max(3, candidate.y)) : fallback.y;
    return [key, { x, y }];
  })) as CertificateElementPositions;
  elementPositions.participantName = { x, y };
  const signatories = Array.isArray(value.signatories) ? value.signatories.slice(0, 5).flatMap((item, index) => {
    if (!isRecord(item)) return [];
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, 200) : '';
    const position = typeof item.position === 'string' ? item.position.trim().slice(0, 200) : '';
    const signatureImageReference = typeof item.signature_image_reference === 'string' && item.signature_image_reference.trim()
      ? item.signature_image_reference.trim().slice(0, 1000)
      : null;
    const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 80) : `signatory-${index + 1}`;
    return [{ id, name, position, signature_image_reference: signatureImageReference }];
  }) : [];
  const rawSignatoryPositions = isRecord(value.signatory_positions) ? value.signatory_positions : {};
  const signatoryPositions = Object.fromEntries(signatories.map((signatory, index) => {
    const rawValue = rawSignatoryPositions[signatory.id];
    const raw: Record<string, unknown> = isRecord(rawValue) ? rawValue : {};
    const fallback = defaultSignatoryPosition(index, signatories.length);
    return [signatory.id, {
      x: typeof raw.x === 'number' && Number.isFinite(raw.x) ? Math.min(90, Math.max(10, raw.x)) : fallback.x,
      y: typeof raw.y === 'number' && Number.isFinite(raw.y) ? Math.min(96, Math.max(68, raw.y)) : fallback.y,
      scale: typeof raw.scale === 'number' && Number.isFinite(raw.scale) ? Math.min(1.5, Math.max(0.65, raw.scale)) : fallback.scale,
      customPosition: raw.customPosition === true,
    } satisfies CertificateSignatoryLayout];
  }));
  const hiddenComponents = Array.isArray(value.hidden_components)
    ? value.hidden_components.filter((item): item is CertificateComponentId => typeof item === 'string' && componentIds.includes(item as CertificateComponentId))
    : [];
  const rawContent = isRecord(value.content_overrides) ? value.content_overrides : {};
  const contentOverrides: CertificateContentOverrides = {};
  for (const key of ['eventName', 'templateName', 'presentation', 'participantName'] as const) {
    if (typeof rawContent[key] === 'string') contentOverrides[key] = rawContent[key].slice(0, 500);
  }
  const rawProperties = isRecord(value.element_properties) ? value.element_properties : {};
  const elementProperties: CertificateElementProperties = {};
  for (const id of componentIds) {
    const raw = isRecord(rawProperties[id]) ? rawProperties[id] : {};
    if (!Object.keys(raw).length) continue;
    const fontFamily = ['Arial', 'Georgia', 'Times New Roman', 'Courier New'].includes(String(raw.fontFamily)) ? raw.fontFamily as CertificateElementProperty['fontFamily'] : defaultElementProperty.fontFamily;
    const textAlign = ['left', 'center', 'right'].includes(String(raw.textAlign)) ? raw.textAlign as CertificateElementProperty['textAlign'] : defaultElementProperty.textAlign;
    elementProperties[id] = {
      width: typeof raw.width === 'number' && Number.isFinite(raw.width) ? Math.min(100, Math.max(5, raw.width)) : defaultElementProperty.width,
      height: typeof raw.height === 'number' && Number.isFinite(raw.height) ? Math.min(50, Math.max(2, raw.height)) : defaultElementProperty.height,
      rotation: typeof raw.rotation === 'number' && Number.isFinite(raw.rotation) ? Math.min(360, Math.max(-360, raw.rotation)) : 0,
      opacity: typeof raw.opacity === 'number' && Number.isFinite(raw.opacity) ? Math.min(100, Math.max(0, raw.opacity)) : 100,
      layerOrder: typeof raw.layerOrder === 'number' && Number.isFinite(raw.layerOrder) ? Math.min(100, Math.max(-100, Math.round(raw.layerOrder))) : 0,
      locked: raw.locked === true,
      lockAspectRatio: raw.lockAspectRatio !== false,
      fontFamily,
      fontSize: typeof raw.fontSize === 'number' && Number.isFinite(raw.fontSize) ? Math.min(96, Math.max(6, raw.fontSize)) : defaultElementProperty.fontSize,
      fontWeight: raw.fontWeight === 'bold' ? 'bold' : 'normal',
      fontStyle: raw.fontStyle === 'italic' ? 'italic' : 'normal',
      textDecoration: raw.textDecoration === 'underline' ? 'underline' : 'none',
      color: typeof raw.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.color) ? raw.color.toUpperCase() : defaultElementProperty.color,
      textAlign,
      letterSpacing: typeof raw.letterSpacing === 'number' && Number.isFinite(raw.letterSpacing) ? Math.min(20, Math.max(-2, raw.letterSpacing)) : 0,
      lineHeight: typeof raw.lineHeight === 'number' && Number.isFinite(raw.lineHeight) ? Math.min(3, Math.max(0.7, raw.lineHeight)) : 1.2,
      cropX: typeof raw.cropX === 'number' && Number.isFinite(raw.cropX) ? Math.min(100, Math.max(0, raw.cropX)) : 50,
      cropY: typeof raw.cropY === 'number' && Number.isFinite(raw.cropY) ? Math.min(100, Math.max(0, raw.cropY)) : 50,
      cropZoom: typeof raw.cropZoom === 'number' && Number.isFinite(raw.cropZoom) ? Math.min(4, Math.max(1, raw.cropZoom)) : 1,
    };
  }
  return {
    participant_name_position: { x, y },
    background_reference: typeof value.background_reference === 'string' && value.background_reference.trim() ? value.background_reference : null,
    signatories,
    signatory_positions: signatoryPositions,
    element_positions: elementPositions,
    hidden_components: Array.from(new Set(hiddenComponents)),
    content_overrides: contentOverrides,
    element_properties: elementProperties,
  };
}

export function writeCertificateLayout(config: unknown, layout: CertificateLayoutSettings): unknown[] {
  const entries = Array.isArray(config) ? config.filter((item) => !(isRecord(item) && item.key === LAYOUT_KEY)) : [];
  return [...entries, {
    key: LAYOUT_KEY,
    participant_name_position: layout.participant_name_position ?? defaultPosition,
    background_reference: layout.background_reference ?? null,
    signatories: layout.signatories ?? [],
    signatory_positions: layout.signatory_positions ?? {},
    element_positions: layout.element_positions ?? defaultElementPositions,
    hidden_components: layout.hidden_components ?? [],
    content_overrides: layout.content_overrides ?? {},
    element_properties: layout.element_properties ?? {},
  }];
}

export function getCertificateElementPosition(layout: { element_positions?: Partial<CertificateElementPositions> } | null | undefined, id: CertificateComponentId): ParticipantNamePosition {
  return layout?.element_positions?.[id] ?? defaultElementPositions[id];
}
