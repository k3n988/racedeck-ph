import React from 'react';
import { Document, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { pdfBranding } from '@/lib/pdf/branding';
import { getCertificateElementPosition, getCertificateTemplateLabel, type CertificateComponentId, type CertificateContentOverrides, type CertificateElementPositions, type CertificateElementProperties, type CertificateSignatoryLayout } from '@/lib/certificates/layout';

// React PDF images do not render in the browser accessibility tree.
/* eslint-disable jsx-a11y/alt-text */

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
  message?: string;
  eventLogo?: string | null;
  organizerLogo?: string | null;
  signatureImage?: string | null;
  backgroundReference?: string | null;
  participantNamePosition?: { x: number; y: number };
  signatories?: Array<{ id: string; name: string; position: string; signature_image_reference: string | null }>;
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
  logo: { position: 'absolute', width: 88, height: 62, objectFit: 'contain' },
  event: { position: 'absolute', top: 108, left: '12%', width: '76%', fontSize: 12, color: pdfBranding.accent, textAlign: 'center', letterSpacing: 1.5 },
  template: { position: 'absolute', top: 132, left: '12%', width: '76%', fontSize: 9, color: '#64748b', textAlign: 'center', letterSpacing: 1.2 },
  title: { position: 'absolute', top: 158, left: '10%', width: '80%', fontSize: 26, color: pdfBranding.primary, textAlign: 'center' },
  presentation: { position: 'absolute', top: 218, left: '12%', width: '76%', fontSize: 12, textAlign: 'center', color: '#475569' },
  name: { position: 'absolute', width: '60%', fontSize: 30, textAlign: 'center', color: pdfBranding.primary, borderBottom: 1, borderColor: '#d8c79a', paddingBottom: 7 },
  details: { position: 'absolute', top: '72%', left: '12%', width: '76%', fontSize: 10, textAlign: 'center', color: '#475569' },
  result: { position: 'absolute', top: '75%', left: '12%', width: '76%', fontSize: 9, textAlign: 'center', color: '#64748b' },
  message: { position: 'absolute', left: '15%', width: '70%', top: '79%', fontSize: 10, textAlign: 'center', color: '#374151' },
  signatoryBlock: { position: 'absolute', height: 78, alignItems: 'center', justifyContent: 'flex-start' },
  signatureSlot: { width: '100%', height: 42, alignItems: 'center', justifyContent: 'flex-end' },
  signatureImage: { width: 128, height: 38, objectFit: 'contain' },
  signatoryLine: { width: '82%', borderTop: 1, borderColor: '#64748b', marginTop: 2 },
  signatoryName: { width: '100%', paddingTop: 4, textAlign: 'center', fontSize: 14, fontWeight: 700, color: '#1e293b' },
  signatoryPosition: { width: '100%', marginTop: 2, textAlign: 'center', fontSize: 12, color: '#475569' },
  footer: { position: 'absolute', width: '90%', fontSize: 7, color: '#64748b', textAlign: 'center' },
});

export function CertificateTemplate({ data }: { data: CertificateData }) {
  const hasRaceResult = Boolean(data.bib || data.finishTime || data.rank);
  const details = [data.category, data.date, data.venue].filter(Boolean).join(' · ');
  const footer = [data.organizer, data.reference ? `Certificate ${data.reference}` : '', data.verification ? `Verification ${data.verification}` : '', pdfBranding.footer].filter(Boolean).join(' · ');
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
  const textStyle = (id: CertificateComponentId) => {
    const property = data.elementProperties?.[id];
    if (!property) return {};
    const family = property.fontFamily === 'Times New Roman' ? 'Times-Roman' : property.fontFamily === 'Arial' ? 'Helvetica' : property.fontFamily;
    return { fontFamily: family, fontSize: property.fontSize, fontWeight: property.fontWeight === 'bold' ? 700 : 400, fontStyle: property.fontStyle, textDecoration: property.textDecoration, color: property.color, textAlign: property.textAlign, letterSpacing: property.letterSpacing, lineHeight: property.lineHeight };
  };
  const isVisible = (id: CertificateComponentId) => !data.hiddenComponents?.includes(id);

  return <Document><Page size="A4" orientation="landscape" style={styles.page}>
    {data.backgroundReference && <Image src={data.backgroundReference} style={styles.background} />}
    <View style={styles.frame} />
    {data.eventLogo && isVisible('eventLogo') && <Image src={data.eventLogo} style={[styles.logo, positioned('eventLogo', 18, 18), { opacity: (data.elementProperties?.eventLogo?.opacity ?? 100) / 100, transform: `rotate(${data.elementProperties?.eventLogo?.rotation ?? 0}deg) scale(${data.elementProperties?.eventLogo?.cropZoom ?? 1})`, objectFit: (data.elementProperties?.eventLogo?.cropZoom ?? 1) > 1 ? 'cover' : 'contain', objectPosition: `${data.elementProperties?.eventLogo?.cropX ?? 50}% ${data.elementProperties?.eventLogo?.cropY ?? 50}%` }]} />}
    {data.organizerLogo && isVisible('organizerLogo') && <Image src={data.organizerLogo} style={[styles.logo, positioned('organizerLogo', 18, 18), { opacity: (data.elementProperties?.organizerLogo?.opacity ?? 100) / 100, transform: `rotate(${data.elementProperties?.organizerLogo?.rotation ?? 0}deg) scale(${data.elementProperties?.organizerLogo?.cropZoom ?? 1})`, objectFit: (data.elementProperties?.organizerLogo?.cropZoom ?? 1) > 1 ? 'cover' : 'contain', objectPosition: `${data.elementProperties?.organizerLogo?.cropX ?? 50}% ${data.elementProperties?.organizerLogo?.cropY ?? 50}%` }]} />}
    {isVisible('eventName') && <Text style={[styles.event, positioned('eventName', 84, 8), textStyle('eventName')]}>{(data.contentOverrides?.eventName || data.event).toUpperCase()}</Text>}
    {isVisible('templateName') && <Text style={[styles.template, positioned('templateName', 84, 8), textStyle('templateName')]}>{getCertificateTemplateLabel(data.contentOverrides?.templateName || data.templateName).toUpperCase()}</Text>}
    {isVisible('certificateTitle') && <Text style={[styles.title, positioned('certificateTitle', 84, 8), textStyle('certificateTitle')]}>{data.title || 'Certificate of Achievement'}</Text>}
    {isVisible('presentation') && <Text style={[styles.presentation, positioned('presentation', 84, 8), textStyle('presentation')]}>{data.contentOverrides?.presentation || data.presentation || 'This certificate is proudly presented to'}</Text>}
    {isVisible('participantName') && <Text style={[styles.name, positioned('participantName', 85, 8), textStyle('participantName')]}>{data.participant}</Text>}
    {details && isVisible('eventDetails') && <Text style={[styles.details, positioned('eventDetails', 84, 8), textStyle('eventDetails')]}>{details}</Text>}
    {hasRaceResult && isVisible('raceResults') && <Text style={[styles.result, positioned('raceResults', 84, 8), textStyle('raceResults')]}>Bib {data.bib || '—'} · Finish {data.finishTime || '—'} · Rank {data.rank || '—'}</Text>}
    {data.message && isVisible('certificateMessage') && <Text style={[styles.message, positioned('certificateMessage', 84, 8), textStyle('certificateMessage')]}>{data.message}</Text>}
    {signatories.length > 0 && isVisible('signatories') && signatories.map((signatory, index) => {
      const signatoryLayout = data.signatoryPositions?.[signatory.id] ?? { x: signatories.length === 1 ? 50 : 20 + index * (60 / Math.max(1, signatories.length - 1)), y: 87, scale: 1, customPosition: false };
      const blockWidth = 23 * signatoryLayout.scale;
      const blockHeight = 14 * signatoryLayout.scale;
      return <View key={signatory.id} style={[styles.signatoryBlock, { left: `${Math.min(100 - blockWidth, Math.max(0, signatoryLayout.x - blockWidth / 2))}%`, top: `${Math.min(100 - blockHeight, Math.max(0, signatoryLayout.y - blockHeight / 2))}%`, width: `${blockWidth}%`, height: `${blockHeight}%`, zIndex: data.elementProperties?.signatories?.layerOrder ?? 0, opacity: (data.elementProperties?.signatories?.opacity ?? 100) / 100 }]}>
        <View style={styles.signatureSlot}>{signatory.signature_image_reference && <Image src={signatory.signature_image_reference} style={[styles.signatureImage, { objectFit: (data.elementProperties?.signatories?.cropZoom ?? 1) > 1 ? 'cover' : 'contain', objectPosition: `${data.elementProperties?.signatories?.cropX ?? 50}% ${data.elementProperties?.signatories?.cropY ?? 50}%`, transform: `scale(${data.elementProperties?.signatories?.cropZoom ?? 1})` }]} />}</View>
        <View style={styles.signatoryLine} />
        {signatory.name && <Text style={[styles.signatoryName, { fontSize: Math.max(14, 14 * signatoryLayout.scale) }]}>{signatory.name}</Text>}
        {signatory.position && <Text style={[styles.signatoryPosition, { fontSize: Math.max(12, 12 * signatoryLayout.scale) }]}>{signatory.position}</Text>}
      </View>;
    })}
    {isVisible('verificationFooter') && <Text style={[styles.footer, positioned('verificationFooter', 90, 3)]}>{footer}</Text>}
  </Page></Document>;
}
