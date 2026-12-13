export type ParticipantNamePosition = { x: number; y: number };
export type CertificateSignatoryTextStyle = {
  fontFamily?: CertificateElementProperty['fontFamily'];
  fontSize?: number;
  fontWeight?: CertificateElementProperty['fontWeight'];
  fontStyle?: CertificateElementProperty['fontStyle'];
  textDecoration?: CertificateElementProperty['textDecoration'];
  color?: string;
  textAlign?: CertificateElementProperty['textAlign'];
  letterSpacing?: number;
  lineHeight?: number;
};
export const CERTIFICATE_FONT_FAMILIES = ['Inter', 'Playfair Display', 'Arial', 'Georgia', 'Times New Roman', 'Courier New', 'Geist Sans', 'Geist Mono'] as const;
export type CertificateFontFamily = (typeof CERTIFICATE_FONT_FAMILIES)[number];
export type CertificateSignatory = {
  id: string;
  name: string;
  position: string;
  signature_image_reference: string | null;
  name_style?: CertificateSignatoryTextStyle;
  position_style?: CertificateSignatoryTextStyle;
};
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
  fontFamily: CertificateFontFamily;
  fontSize: number;
  fontWeight: 'normal' | 'medium' | 'semibold' | 'bold';
  fontStyle: 'normal' | 'italic';
  textDecoration: 'none' | 'underline';
  color: string;
  textAlign: 'left' | 'center' | 'right';
  letterSpacing: number;
  lineHeight: number;
  cropX: number;
  cropY: number;
  cropZoom: number;
  logoCropShape?: CertificateLogoCropShape;
};
export type CertificateLogoCropShape = 'circle' | 'square' | 'rectangle';
export type CertificateElementProperties = Partial<Record<CertificateComponentId, Partial<CertificateElementProperty>>>;

// Percent coordinates are shared by the browser preview and the A4 landscape
// renderer. The reference editor canvas is approximately 860 x 608 px.
export const CERTIFICATE_LOGO_SIZE = { width: 100 / 860 * 100, height: 80 / (860 / 1.414) * 100 } as const;
const legacyCertificateLogoSize = { width: 80 / 860 * 100, height: 60 / (860 / 1.414) * 100 } as const;
export const CERTIFICATE_NAME_FONT_SIZE = 44;
export function fitParticipantNameFontSize(name: string, preferredSize: number, widthPercent = 84): number {
  const longestLine = name.split(/\s+/).reduce((length, word) => Math.max(length, word.length), 0);
  const estimatedCharacters = Math.max(name.length * 0.52, longestLine * 0.9);
  const availablePoints = 842 * Math.min(100, Math.max(20, widthPercent)) / 100;
  return Math.min(preferredSize, Math.max(14, Math.floor(availablePoints / Math.max(1, estimatedCharacters))));
}
export type CertificateLayoutSettings = {
  participant_name_position?: ParticipantNamePosition;
  template_mode?: 'default' | 'custom';
  background_reference?: string | null;
  custom_template_reference?: string | null;
  logo_original_references?: Partial<Record<'eventLogo' | 'organizerLogo', string>>;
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

const defaultPosition: ParticipantNamePosition = { x: 50, y: 55 };
const defaultElementPositions: CertificateElementPositions = {
  eventLogo: { x: (28 + 50) / 860 * 100, y: (28 + 40) / (860 / 1.414) * 100 },
  organizerLogo: { x: (860 - 28 - 50) / 860 * 100, y: (28 + 40) / (860 / 1.414) * 100 },
  eventName: { x: 50, y: 24 },
  templateName: { x: 50, y: 30 },
  certificateTitle: { x: 50, y: 38 },
  presentation: { x: 50, y: 46 },
  participantName: defaultPosition,
  eventDetails: { x: 50, y: 73 },
  raceResults: { x: 50, y: 77 },
  certificateMessage: { x: 50, y: 81 },
  signatories: { x: 50, y: 89 },
  verificationFooter: { x: 50, y: 96 },
};
const legacyLogoPositions = {
  eventLogo: { x: (28 + 40) / 860 * 100, y: (28 + 30) / (860 / 1.414) * 100 },
  organizerLogo: { x: (860 - 28 - 40) / 860 * 100, y: (28 + 30) / (860 / 1.414) * 100 },
} as const;
const componentIds: CertificateComponentId[] = ['eventLogo', 'organizerLogo', 'eventName', 'templateName', 'certificateTitle', 'presentation', 'participantName', 'eventDetails', 'raceResults', 'certificateMessage', 'signatories', 'verificationFooter'];
const defaultElementProperty: CertificateElementProperty = {
  width: 80, height: 8, rotation: 0, opacity: 100, layerOrder: 0, locked: false, lockAspectRatio: true,
  fontFamily: 'Inter', fontSize: 12, fontWeight: 'normal', fontStyle: 'normal', textDecoration: 'none', color: '#0B1935',
  textAlign: 'center', letterSpacing: 0, lineHeight: 1.2, cropX: 50, cropY: 50, cropZoom: 1,
};

export function getDefaultCertificateElementProperty(id: CertificateComponentId): CertificateElementProperty {
  const image = id === 'eventLogo' || id === 'organizerLogo';
  const textDefaults: Partial<Record<CertificateComponentId, Partial<Pick<CertificateElementProperty, 'fontFamily' | 'fontSize' | 'fontWeight' | 'color' | 'letterSpacing'>>>> = {
    eventName: { fontFamily: 'Inter', fontSize: 15, fontWeight: 'semibold', color: '#C2410C', letterSpacing: 2 },
    templateName: { fontFamily: 'Inter', fontSize: 12, fontWeight: 'normal', color: '#64748B', letterSpacing: 2.5 },
    certificateTitle: { fontFamily: 'Playfair Display', fontSize: 36, fontWeight: 'bold', color: '#0B1935' },
    presentation: { fontFamily: 'Inter', fontSize: 14, fontWeight: 'normal', color: '#475569' },
    participantName: { fontFamily: 'Playfair Display', fontSize: CERTIFICATE_NAME_FONT_SIZE, fontWeight: 'bold', color: '#0B1935' },
    eventDetails: { fontFamily: 'Inter', fontSize: 13, fontWeight: 'normal', color: '#475569' },
    raceResults: { fontFamily: 'Inter', fontSize: 12, fontWeight: 'normal', color: '#64748B' },
    certificateMessage: { fontFamily: 'Inter', fontSize: 12, fontWeight: 'normal', color: '#475569' },
    verificationFooter: { fontFamily: 'Inter', fontSize: 11, fontWeight: 'normal', color: '#94A3B8' },
  };
  const imageDefaults = image ? CERTIFICATE_LOGO_SIZE : { width: 84, height: id === 'certificateTitle' || id === 'participantName' ? 10 : 8 };
  if (id === 'verificationFooter') Object.assign(imageDefaults, { width: 90, height: 3 });
  return { ...defaultElementProperty, ...imageDefaults, ...(textDefaults[id] ?? {}) };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function defaultSignatoryPosition(index: number, count: number): CertificateSignatoryLayout {
  if (count === 1) return { x: 50, y: 89, scale: 1, customPosition: false };
  const scale = count <= 3 ? 1 : count === 4 ? 0.84 : 0.72;
  return { x: count === 1 ? 50 : 12 + (76 * index) / (count - 1), y: 89, scale, customPosition: false };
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
    const rawCandidate = isRecord(rawPositions[key]) ? rawPositions[key] : key === 'participantName' ? position : {};
    const legacyLogoPosition = key === 'eventLogo' ? legacyLogoPositions.eventLogo : key === 'organizerLogo' ? legacyLogoPositions.organizerLogo : null;
    const isLegacyLogoPosition = Boolean(legacyLogoPosition
      && typeof rawCandidate.x === 'number' && Math.abs(rawCandidate.x - legacyLogoPosition.x) < 0.001
      && typeof rawCandidate.y === 'number' && Math.abs(rawCandidate.y - legacyLogoPosition.y) < 0.001);
    const candidate = isLegacyLogoPosition ? fallback : rawCandidate;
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
    const readTextStyle = (candidate: unknown): CertificateSignatoryTextStyle | undefined => {
      if (!isRecord(candidate)) return undefined;
      const style: CertificateSignatoryTextStyle = {};
      if (CERTIFICATE_FONT_FAMILIES.includes(candidate.fontFamily as CertificateFontFamily)) style.fontFamily = candidate.fontFamily as CertificateFontFamily;
      if (typeof candidate.fontSize === 'number' && Number.isFinite(candidate.fontSize)) style.fontSize = Math.min(96, Math.max(6, candidate.fontSize));
      if (candidate.fontWeight === 'bold' || candidate.fontWeight === 'semibold' || candidate.fontWeight === 'medium' || candidate.fontWeight === 'normal') style.fontWeight = candidate.fontWeight;
      if (candidate.fontStyle === 'italic' || candidate.fontStyle === 'normal') style.fontStyle = candidate.fontStyle;
      if (candidate.textDecoration === 'underline' || candidate.textDecoration === 'none') style.textDecoration = candidate.textDecoration;
      if (typeof candidate.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(candidate.color)) style.color = candidate.color.toUpperCase();
      if (candidate.textAlign === 'left' || candidate.textAlign === 'center' || candidate.textAlign === 'right') style.textAlign = candidate.textAlign;
      if (typeof candidate.letterSpacing === 'number' && Number.isFinite(candidate.letterSpacing)) style.letterSpacing = Math.min(20, Math.max(-2, candidate.letterSpacing));
      if (typeof candidate.lineHeight === 'number' && Number.isFinite(candidate.lineHeight)) style.lineHeight = Math.min(3, Math.max(0.7, candidate.lineHeight));
      return Object.keys(style).length ? style : undefined;
    };
    return [{ id, name, position, signature_image_reference: signatureImageReference, name_style: readTextStyle(item.name_style), position_style: readTextStyle(item.position_style) }];
  }) : [];
  const rawSignatoryPositions = isRecord(value.signatory_positions) ? value.signatory_positions : {};
  const signatoryPositions = Object.fromEntries(signatories.map((signatory, index) => {
    const rawValue = rawSignatoryPositions[signatory.id];
    const raw: Record<string, unknown> = isRecord(rawValue) ? rawValue : {};
    const fallback = defaultSignatoryPosition(index, signatories.length);
    const scale = typeof raw.scale === 'number' && Number.isFinite(raw.scale) ? Math.min(1.5, Math.max(0.65, raw.scale)) : fallback.scale;
    return [signatory.id, {
      x: typeof raw.x === 'number' && Number.isFinite(raw.x) ? Math.min(100 - 12 * scale, Math.max(12 * scale, raw.x)) : fallback.x,
      y: typeof raw.y === 'number' && Number.isFinite(raw.y) ? Math.min(100 - 7 * scale, Math.max(68, raw.y)) : fallback.y,
      scale,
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
    const defaults = getDefaultCertificateElementProperty(id);
    const fallbackSize = id === 'eventLogo' || id === 'organizerLogo' ? CERTIFICATE_LOGO_SIZE : defaults;
    const fallbackFontSize = defaults.fontSize;
    const fontFamily = CERTIFICATE_FONT_FAMILIES.includes(raw.fontFamily as CertificateFontFamily) ? raw.fontFamily as CertificateFontFamily : defaults.fontFamily;
    const textAlign = ['left', 'center', 'right'].includes(String(raw.textAlign)) ? raw.textAlign as CertificateElementProperty['textAlign'] : defaultElementProperty.textAlign;
    const isLogo = id === 'eventLogo' || id === 'organizerLogo';
    const isLegacyDefaultLogoSize = isLogo
      && typeof raw.width === 'number' && Math.abs(raw.width - legacyCertificateLogoSize.width) < 0.001
      && typeof raw.height === 'number' && Math.abs(raw.height - legacyCertificateLogoSize.height) < 0.001;
    elementProperties[id] = {
      width: isLegacyDefaultLogoSize ? CERTIFICATE_LOGO_SIZE.width : typeof raw.width === 'number' && Number.isFinite(raw.width) ? Math.min(100, Math.max(5, raw.width)) : fallbackSize.width,
      height: isLegacyDefaultLogoSize ? CERTIFICATE_LOGO_SIZE.height : typeof raw.height === 'number' && Number.isFinite(raw.height) ? Math.min(50, Math.max(2, raw.height)) : fallbackSize.height,
      rotation: typeof raw.rotation === 'number' && Number.isFinite(raw.rotation) ? Math.min(360, Math.max(-360, raw.rotation)) : 0,
      opacity: typeof raw.opacity === 'number' && Number.isFinite(raw.opacity) ? Math.min(100, Math.max(0, raw.opacity)) : 100,
      layerOrder: typeof raw.layerOrder === 'number' && Number.isFinite(raw.layerOrder) ? Math.min(100, Math.max(-100, Math.round(raw.layerOrder))) : 0,
      locked: raw.locked === true,
      lockAspectRatio: raw.lockAspectRatio !== false,
      fontFamily,
      fontSize: typeof raw.fontSize === 'number' && Number.isFinite(raw.fontSize) ? Math.min(96, Math.max(6, raw.fontSize)) : fallbackFontSize,
      fontWeight: raw.fontWeight === 'bold' || raw.fontWeight === 'semibold' || raw.fontWeight === 'medium' ? raw.fontWeight : defaults.fontWeight,
      fontStyle: raw.fontStyle === 'italic' ? 'italic' : 'normal',
      textDecoration: raw.textDecoration === 'underline' ? 'underline' : 'none',
      color: typeof raw.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.color) ? raw.color.toUpperCase() : defaults.color,
      textAlign,
      letterSpacing: typeof raw.letterSpacing === 'number' && Number.isFinite(raw.letterSpacing) ? Math.min(20, Math.max(-2, raw.letterSpacing)) : defaults.letterSpacing,
      lineHeight: typeof raw.lineHeight === 'number' && Number.isFinite(raw.lineHeight) ? Math.min(3, Math.max(0.7, raw.lineHeight)) : 1.2,
      cropX: typeof raw.cropX === 'number' && Number.isFinite(raw.cropX) ? Math.min(100, Math.max(0, raw.cropX)) : 50,
      cropY: typeof raw.cropY === 'number' && Number.isFinite(raw.cropY) ? Math.min(100, Math.max(0, raw.cropY)) : 50,
      cropZoom: typeof raw.cropZoom === 'number' && Number.isFinite(raw.cropZoom) ? Math.min(4, Math.max(1, raw.cropZoom)) : 1,
      ...(isLogo && (raw.logoCropShape === 'circle' || raw.logoCropShape === 'square' || raw.logoCropShape === 'rectangle') ? { logoCropShape: raw.logoCropShape } : {}),
    };
  }
  return {
    participant_name_position: { x, y },
    template_mode: value.template_mode === 'custom' ? 'custom' : 'default',
    background_reference: typeof value.background_reference === 'string' && value.background_reference.trim() ? value.background_reference : null,
    custom_template_reference: typeof value.custom_template_reference === 'string' && value.custom_template_reference.trim() ? value.custom_template_reference : null,
    logo_original_references: Object.fromEntries(Object.entries(isRecord(value.logo_original_references) ? value.logo_original_references : {}).filter(([key, url]) => (key === 'eventLogo' || key === 'organizerLogo') && typeof url === 'string' && url.length <= 1000 && Boolean(url.trim()))) as Partial<Record<'eventLogo' | 'organizerLogo', string>>,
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
    template_mode: layout.template_mode ?? 'default',
    background_reference: layout.background_reference ?? null,
    custom_template_reference: layout.custom_template_reference ?? null,
    logo_original_references: layout.logo_original_references ?? {},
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
