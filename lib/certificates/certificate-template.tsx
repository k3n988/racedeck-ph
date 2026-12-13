import React from 'react';
import path from 'node:path';
import { Document, Font, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { CERTIFICATE_LOGO_SIZE, CERTIFICATE_NAME_FONT_SIZE, fitParticipantNameFontSize, getCertificateElementPosition, getDefaultCertificateElementProperty, getCertificateTemplateLabel, type CertificateComponentId, type CertificateContentOverrides, type CertificateElementPositions, type CertificateElementProperties, type CertificateSignatoryLayout, type CertificateSignatoryTextStyle } from '@/lib/certificates/layout';

// React PDF images do not render in the browser accessibility tree.
/* eslint-disable jsx-a11y/alt-text */

Font.register({ family: 'Geist Sans', src: path.join(process.cwd(), 'public/certificate-fonts/GeistVF.woff') });
Font.register({ family: 'Geist Mono', src: path.join(process.cwd(), 'public/certificate-fonts/GeistMonoVF.woff') });
Font.register({ family: 'Inter', fonts: [
  { src: path.join(process.cwd(), 'public/certificate-fonts/Inter-Regular.ttf'), fontWeight: 400 },
  { src: path.join(process.cwd(), 'public/certificate-fonts/Inter-Medium.ttf'), fontWeight: 500 },
  { src: path.join(process.cwd(), 'public/certificate-fonts/Inter-SemiBold.ttf'), fontWeight: 600 },
  { src: path.join(process.cwd(), 'public/certificate-fonts/Inter-Bold.ttf'), fontWeight: 700 },
] });
Font.register({ family: 'Playfair Display', fonts: [
  { src: path.join(process.cwd(), 'public/certificate-fonts/PlayfairDisplay-Regular.ttf'), fontWeight: 400 },
  { src: path.join(process.cwd(), 'public/certificate-fonts/PlayfairDisplay-Bold.ttf'), fontWeight: 700 },
] });

type CertificateData = {
  participant: string;
  event: string;
  category: string;
  date: string;
  venue?: string;
  bib: string;
  finishTime: string;
  rank: string;
  reference: string;
  verification: string;
  organizer: string;
  signature: string;
  signaturePosition?: string;
  title?: string;
  templateName?: string;
  presentation?: string;
  recognition?: string;
  message?: string;
  eventLogo?: string | null;
  organizerLogo?: string | null;
  signatureImage?: string | null;
  backgroundReference?: string | null;
  templateMode?: 'default' | 'custom';
  participantNamePosition?: { x: number; y: number };
  signatories?: Array<{ id: string; name: string; position: string; signature_image_reference: string | null; name_style?: CertificateSignatoryTextStyle; position_style?: CertificateSignatoryTextStyle }>;
  signatoryPositions?: Record<string, CertificateSignatoryLayout>;
  elementPositions?: Partial<CertificateElementPositions>;
  hiddenComponents?: CertificateComponentId[];
  contentOverrides?: CertificateContentOverrides;
  elementProperties?: CertificateElementProperties;
};

const styles = StyleSheet.create({
  page: { padding: 56, alignItems: 'center', color: '#111827', backgroundColor: '#ffffff', border: 6, borderColor: '#e2e8f0', position: 'relative' },
  background: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', objectFit: 'cover' },
  frame: { position: 'absolute', top: 22, left: 22, right: 22, bottom: 22, border: 1, borderColor: '#cbd5e1' },
  logo: { position: 'absolute', objectFit: 'contain' },
  event: { position: 'absolute', width: '84%', fontFamily: 'Inter', fontSize: 15, fontWeight: 600, color: '#C2410C', textAlign: 'center', letterSpacing: 2 },
  template: { position: 'absolute', width: '84%', fontFamily: 'Inter', fontSize: 12, color: '#64748B', textAlign: 'center', letterSpacing: 2.5 },
  title: { position: 'absolute', width: '84%', fontFamily: 'Playfair Display', fontSize: 36, fontWeight: 700, color: '#0B1935', textAlign: 'center' },
  presentation: { position: 'absolute', width: '84%', fontFamily: 'Inter', fontSize: 14, color: '#475569', textAlign: 'center' },
  recognition: { position: 'absolute', top: '68%', left: '8%', width: '84%', fontFamily: 'Inter', fontSize: 14, color: '#475569', textAlign: 'center' },
  name: { position: 'absolute', width: '84%', fontFamily: 'Playfair Display', fontSize: 44, fontWeight: 700, textAlign: 'center', color: '#0B1935' },
  divider: { position: 'absolute', top: '63%', left: '20%', width: '60%', borderTop: 1, borderColor: '#CBD5E1' },
  details: { position: 'absolute', width: '84%', fontFamily: 'Inter', fontSize: 13, textAlign: 'center', color: '#475569' },
  result: { position: 'absolute', width: '84%', fontFamily: 'Inter', fontSize: 12, textAlign: 'center', color: '#64748B' },
  message: { position: 'absolute', left: '15%', width: '70%', fontFamily: 'Inter', fontSize: 12, textAlign: 'center', color: '#475569' },
  signatoryBlock: { position: 'absolute', height: 78, alignItems: 'center', justifyContent: 'flex-start' },
  signatureSlot: { width: '100%', height: 42, alignItems: 'center', justifyContent: 'flex-end' },
  signatureImage: { width: 128, height: 38, objectFit: 'contain' },
  signatoryLine: { width: '82%', borderTop: 1, borderColor: '#64748b', marginTop: 2 },
  signatoryName: { width: '100%', paddingTop: 4, textAlign: 'center', fontFamily: 'Inter', fontSize: 13, fontWeight: 600, color: '#0B1935' },
  signatoryPosition: { width: '100%', marginTop: 2, textAlign: 'center', fontFamily: 'Inter', fontSize: 11, color: '#475569' },
  footer: { position: 'absolute', width: '90%', fontFamily: 'Inter', fontSize: 11, color: '#94A3B8', textAlign: 'center' },
});

function pdfFontFamily(family: string | undefined) {
  if (family === 'Inter' || family === 'Playfair Display') return family;
  if (family === 'Geist Sans' || family === 'Geist Mono') return family;
  if (family === 'Georgia' || family === 'Times New Roman') return 'Times-Roman';
  if (family === 'Courier New') return 'Courier';
  return 'Helvetica';
}

export function CertificateTemplate({ data }: { data: CertificateData }) {
  const hasRaceResult = Boolean(data.bib || data.finishTime || data.rank);
  const details = [data.date, data.venue, data.category].filter(Boolean).join(' · ');
  const footerDetails = [data.organizer, data.reference ? `Certificate ${data.reference}` : '', data.verification ? `Verification ${data.verification}` : ''].filter(Boolean).join(' · ');
  const signatories = data.signatories?.length ? data.signatories : (data.signature || data.signaturePosition || data.signatureImage ? [{ id: 'primary-signatory', name: data.signature, position: data.signaturePosition ?? '', signature_image_reference: data.signatureImage ?? null }] : []);
  const positioned = (id: CertificateComponentId, width: number, height: number) => {
    const position = id === 'participantName'
      ? data.elementPositions?.participantName ?? data.participantNamePosition ?? getCertificateElementPosition({ element_positions: data.elementPositions }, id)
      : getCertificateElementPosition({ element_positions: data.elementPositions }, id);
    const property = data.elementProperties?.[id];
    const elementWidth = property?.width ?? width;
    const elementHeight = property?.height ?? height;
    return { left: `${Math.min(100 - elementWidth, Math.max(0, position.x - elementWidth / 2))}%`, top: `${Math.min(100 - elementHeight, Math.max(0, position.y - elementHeight / 2))}%`, width: `${elementWidth}%`, minHeight: `${elementHeight}%`, opacity: (property?.opacity ?? 100) / 100, zIndex: property?.layerOrder ?? 0, transform: `rotate(${property?.rotation ?? 0}deg)` };
  };
  const positionedLogo = (id: 'eventLogo' | 'organizerLogo') => {
    const property = data.elementProperties?.[id];
    const shape = property?.logoCropShape;
    const boxWidth = property?.width ?? CERTIFICATE_LOGO_SIZE.width;
    const boxHeight = property?.height ?? CERTIFICATE_LOGO_SIZE.height;
    if (!shape) return { ...positioned(id, CERTIFICATE_LOGO_SIZE.width, CERTIFICATE_LOGO_SIZE.height), height: `${property?.height ?? CERTIFICATE_LOGO_SIZE.height}%` };
    const pageWidth = 842;
    const pageHeight = 595;
    const maxWidth = boxWidth * pageWidth / 100;
    const maxHeight = boxHeight * pageHeight / 100;
    const aspect = shape === 'rectangle' ? 4 / 3 : 1;
    const widthPoints = Math.min(maxWidth, maxHeight * aspect);
    const heightPoints = widthPoints / aspect;
    const width = widthPoints / pageWidth * 100;
    const height = heightPoints / pageHeight * 100;
    const position = getCertificateElementPosition({ element_positions: data.elementPositions }, id);
    return {
      left: `${Math.min(100 - width, Math.max(0, position.x - width / 2))}%`,
      top: `${Math.min(100 - height, Math.max(0, position.y - height / 2))}%`,
      width: `${width}%`, height: `${height}%`, minHeight: `${height}%`, opacity: (property?.opacity ?? 100) / 100,
      zIndex: property?.layerOrder ?? 0, transform: `rotate(${property?.rotation ?? 0}deg)`,
    };
  };
  const textStyle = (id: CertificateComponentId) => {
    const property = { ...getDefaultCertificateElementProperty(id), ...data.elementProperties?.[id] };
    const family = pdfFontFamily(property.fontFamily);
    const fontWeight = property.fontWeight === 'bold' ? 700 : property.fontWeight === 'semibold' ? 600 : property.fontWeight === 'medium' ? 500 : 400;
    return { fontFamily: family, fontSize: property.fontSize, fontWeight, fontStyle: property.fontStyle, textDecoration: property.textDecoration, color: property.color, textAlign: property.textAlign, letterSpacing: property.letterSpacing, lineHeight: property.lineHeight };
  };
  const signatoryTextStyle = (style?: CertificateSignatoryTextStyle, scale = 1) => {
    if (!style) return {};
    const family = pdfFontFamily(style.fontFamily);
    const fontWeight = style.fontWeight === 'bold' ? 700 : style.fontWeight === 'semibold' ? 600 : style.fontWeight === 'medium' ? 500 : 400;
    return { ...(family ? { fontFamily: family } : {}), ...(style.fontSize ? { fontSize: style.fontSize * scale } : {}), ...(style.fontWeight ? { fontWeight } : {}), ...(style.fontStyle ? { fontStyle: style.fontStyle } : {}), ...(style.textDecoration ? { textDecoration: style.textDecoration } : {}), ...(style.color ? { color: style.color } : {}), ...(style.textAlign ? { textAlign: style.textAlign } : {}), ...(style.letterSpacing !== undefined ? { letterSpacing: style.letterSpacing * scale } : {}), ...(style.lineHeight ? { lineHeight: style.lineHeight } : {}) };
  };
  const isVisible = (id: CertificateComponentId) => !data.hiddenComponents?.includes(id) && (data.templateMode !== 'custom' || id === 'participantName' || id === 'verificationFooter');

  return <Document><Page size="A4" orientation="landscape" style={[styles.page, data.templateMode === 'custom' ? { border: 0, padding: 0 } : {}]}>
    {data.backgroundReference && <Image src={data.backgroundReference} style={[styles.background, data.templateMode === 'custom' ? { objectFit: 'contain' } : {}]} />}
    {data.templateMode !== 'custom' && <View style={styles.frame} />}
    {data.eventLogo && isVisible('eventLogo') && <Image src={data.eventLogo} style={[styles.logo, positionedLogo('eventLogo'), { objectFit: 'contain', objectPosition: '50% 50%', ...(data.elementProperties?.eventLogo?.logoCropShape === 'circle' ? { borderRadius: 1000 } : {}) }]} />}
    {data.organizerLogo && isVisible('organizerLogo') && <Image src={data.organizerLogo} style={[styles.logo, positionedLogo('organizerLogo'), { objectFit: 'contain', objectPosition: '50% 50%', ...(data.elementProperties?.organizerLogo?.logoCropShape === 'circle' ? { borderRadius: 1000 } : {}) }]} />}
    {isVisible('eventName') && <Text style={[styles.event, positioned('eventName', 84, 8), textStyle('eventName')]}>{(data.contentOverrides?.eventName || data.event).toUpperCase()}</Text>}
    {isVisible('templateName') && <Text style={[styles.template, positioned('templateName', 84, 8), textStyle('templateName')]}>{getCertificateTemplateLabel(data.contentOverrides?.templateName || data.templateName).toUpperCase()}</Text>}
    {isVisible('certificateTitle') && <Text style={[styles.title, positioned('certificateTitle', 84, 8), textStyle('certificateTitle')]}>{data.title || 'Certificate of Achievement'}</Text>}
    {isVisible('presentation') && <Text style={[styles.presentation, positioned('presentation', 84, 8), textStyle('presentation')]}>{data.contentOverrides?.presentation || data.presentation || 'Proudly presented to'}</Text>}
    {isVisible('participantName') && <Text style={[styles.name, positioned('participantName', 84, 8), textStyle('participantName'), { fontSize: fitParticipantNameFontSize(data.participant, data.elementProperties?.participantName?.fontSize ?? CERTIFICATE_NAME_FONT_SIZE, data.elementProperties?.participantName?.width ?? 84) }]}>{data.participant}</Text>}
    {data.templateMode !== 'custom' && <View style={styles.divider} />}
    {data.recognition && data.templateMode !== 'custom' && <Text style={styles.recognition}>{data.recognition}</Text>}
    {details && isVisible('eventDetails') && <Text style={[styles.details, positioned('eventDetails', 84, 8), textStyle('eventDetails')]}>{details}</Text>}
    {hasRaceResult && isVisible('raceResults') && <Text style={[styles.result, positioned('raceResults', 84, 8), textStyle('raceResults')]}>Bib {data.bib || '—'} · Finish {data.finishTime || '—'} · Rank {data.rank || '—'}</Text>}
    {data.message && isVisible('certificateMessage') && <Text style={[styles.message, positioned('certificateMessage', 84, 8), textStyle('certificateMessage')]}>{data.message}</Text>}
    {signatories.length > 0 && isVisible('signatories') && signatories.map((signatory, index) => {
      const signatoryLayout = data.signatoryPositions?.[signatory.id] ?? { x: signatories.length === 1 ? 50 : 20 + index * (60 / Math.max(1, signatories.length - 1)), y: 87, scale: 1, customPosition: false };
      const blockWidth = 23 * signatoryLayout.scale;
      const blockHeight = 11 * signatoryLayout.scale;
      return <View key={signatory.id} style={[styles.signatoryBlock, { left: `${Math.min(100 - blockWidth, Math.max(0, signatoryLayout.x - blockWidth / 2))}%`, top: `${Math.min(100 - blockHeight, Math.max(0, signatoryLayout.y - blockHeight / 2))}%`, width: `${blockWidth}%`, height: `${blockHeight}%`, zIndex: data.elementProperties?.signatories?.layerOrder ?? 0, opacity: (data.elementProperties?.signatories?.opacity ?? 100) / 100 }]}>
        <View style={styles.signatureSlot}>{signatory.signature_image_reference && <Image src={signatory.signature_image_reference} style={[styles.signatureImage, { objectFit: (data.elementProperties?.signatories?.cropZoom ?? 1) > 1 ? 'cover' : 'contain', objectPosition: `${data.elementProperties?.signatories?.cropX ?? 50}% ${data.elementProperties?.signatories?.cropY ?? 50}%`, transform: `scale(${data.elementProperties?.signatories?.cropZoom ?? 1})` }]} />}</View>
        <View style={styles.signatoryLine} />
        {signatory.name && <Text style={[styles.signatoryName, { fontSize: Math.max(10, 13 * signatoryLayout.scale) }, signatoryTextStyle(signatory.name_style, signatoryLayout.scale)]}>{signatory.name}</Text>}
        {signatory.position && <Text style={[styles.signatoryPosition, { fontSize: Math.max(9, 11 * signatoryLayout.scale) }, signatoryTextStyle(signatory.position_style, signatoryLayout.scale)]}>{signatory.position}</Text>}
      </View>;
    })}
    {isVisible('verificationFooter') && <Text style={[styles.footer, positioned('verificationFooter', 90, 3)]}>Powered by <Text style={{ fontWeight: 700, color: '#64748B' }}>RaceDeck</Text>{footerDetails ? <Text style={{ fontSize: 7, color: '#94A3B8' }}> · {footerDetails}</Text> : null}</Text>}
  </Page></Document>;
}
