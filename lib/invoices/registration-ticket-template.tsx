import React from 'react';
import { Document, Image, Page, Path, StyleSheet, Svg, Text, View } from '@react-pdf/renderer';
import { pdfBranding } from '@/lib/pdf/branding';
import { resolveBannerFrame } from '@/lib/events/banner-frame';

const styles = StyleSheet.create({
  page: { padding: 12, fontSize: 9, color: '#14233f', fontFamily: 'Helvetica', backgroundColor: '#ffffff' },
  card: { borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 8, padding: 8, overflow: 'hidden' },
  bannerBleed: { marginTop: -8, marginLeft: -8, marginRight: -8, marginBottom: 5, overflow: 'hidden' },
  bannerViewport: { width: '100%', height: 108, overflow: 'hidden' },
  banner: { width: '100%', height: '100%', objectFit: 'cover' },
  bannerPlaceholder: { width: '100%', minHeight: 48, justifyContent: 'center', paddingHorizontal: 12 },
  footer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 5 },
  brandFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
  poweredLabel: { marginRight: 6, fontSize: 6.5, color: '#64748b' },
  brandLockup: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
  brandIcon: { position: 'relative', width: 28, height: 28, marginRight: 6 },
  brandR: { position: 'absolute', top: 3, left: 8, color: '#ffffff', fontSize: 17, fontWeight: 700 },
  brandName: { fontSize: 11, fontWeight: 700, color: '#102b5c' },
  brandPh: { fontSize: 7, fontWeight: 700, color: '#f4510b' },
  content: { flexDirection: 'row', paddingTop: 4 },
  details: { flex: 1, paddingRight: 14 },
  eyebrow: { fontSize: 8, color: '#f4510b', letterSpacing: 1, marginBottom: 3 },
  event: { fontSize: 15, fontWeight: 700, marginBottom: 4 },
  row: { flexDirection: 'row', marginBottom: 2 },
  label: { width: 108, color: '#667085' },
  value: { flex: 1, fontWeight: 600 },
  participantValue: { fontSize: 11, fontWeight: 700, color: '#102b5c' },
  bibValue: { fontSize: 10, fontWeight: 700, color: '#102b5c' },
  testStatus: { marginTop: 3, paddingVertical: 4, paddingHorizontal: 7, backgroundColor: '#fff3d6', color: '#9a4b00', fontSize: 8, fontWeight: 700, alignSelf: 'flex-start' },
  qrColumn: { width: 155, alignItems: 'center', justifyContent: 'center', padding: 6 },
  qr: { width: 128, height: 128, objectFit: 'contain' },
  qrLabel: { marginTop: 4, fontSize: 7.5, color: '#475569', textAlign: 'center', lineHeight: 1.3 },
  note: { flex: 1, marginRight: 12, fontSize: 6.5, color: '#64748b', lineHeight: 1.3 },
});

export type RegistrationTicketData = {
  event: string;
  eventDate: string;
  eventTime?: string;
  venue: string;
  participant: string;
  registration: string;
  category: string;
  bibNumber?: string;
  qr: string;
  banner?: string;
  bannerPositionX?: number | null;
  bannerPositionY?: number | null;
  bannerZoom?: number | null;
  status?: string;
};

export function RegistrationTicketTemplate({ data }: { data: RegistrationTicketData }) {
  const isTestPreview = (data.status ?? '').toLocaleUpperCase().includes('TEST');
  const bannerFrame = resolveBannerFrame({ x: data.bannerPositionX, y: data.bannerPositionY, zoom: data.bannerZoom });
  const rows = [
    ['Participant', data.participant], ['Registration reference', data.registration],
    ['Category', data.category], ['Bib number', data.bibNumber || 'Not yet assigned'],
    ['Registration status', isTestPreview ? 'Test preview — not valid' : 'Confirmed'],
    ['Event date', data.eventDate],
    ...(data.eventTime?.trim() ? [['Assembly / start', data.eventTime] as const] : []),
    ['Venue', data.venue || 'To be confirmed'],
  ];
  return <Document><Page size="A5" orientation="landscape" style={styles.page}>
    <View style={styles.card} wrap={false}>
      <View style={styles.bannerBleed}>
        {data.banner ? <>
          {/* eslint-disable jsx-a11y/alt-text */}
          <View style={styles.bannerViewport}>
            <Image src={data.banner} style={[styles.banner, {
              objectPosition: bannerFrame.objectPosition,
              transformOrigin: bannerFrame.transformOrigin,
              transform: `scale(${bannerFrame.scale})`,
            }]} />
          </View>
          {/* eslint-enable jsx-a11y/alt-text */}
        </> : <View style={styles.bannerPlaceholder}><Text style={styles.eyebrow}>REGISTRATION TICKET</Text><Text>{data.event}</Text></View>}
      </View>
      <View style={styles.content}>
        <View style={styles.details}>
          <Text style={styles.eyebrow}>REGISTRATION TICKET</Text>
          <Text style={styles.event}>{data.event}</Text>
          {rows.map(([label, value]) => <View key={label} style={styles.row}><Text style={styles.label}>{label}</Text><Text style={[styles.value, label === 'Participant' ? styles.participantValue : undefined, label === 'Bib number' ? styles.bibValue : undefined]}>{value}</Text></View>)}
          {isTestPreview && <Text style={styles.testStatus}>TEST PREVIEW — NOT VALID FOR CLAIMING</Text>}
        </View>
        <View style={styles.qrColumn}>
          {/* PDF image primitive; the label identifies this QR for screen readers when referenced in the ticket email. */}
          {/* eslint-disable-next-line jsx-a11y/alt-text */}
          <Image src={data.qr} style={styles.qr} />
          <Text style={styles.qrLabel}>Present this QR code during race kit claiming.</Text>
        </View>
      </View>
      <View style={styles.footer}>
        <Text style={styles.note}>This ticket is for the named participant only. Event entry and race-kit claiming follow the organizer&apos;s event rules. Keep the QR code private.</Text>
        <View style={styles.brandFooter}>
          <Text style={styles.poweredLabel}>Powered by</Text>
          <View style={styles.brandLockup}>
            <View style={styles.brandIcon}>
              <Svg width={28} height={28} viewBox="0 0 40 40">
                <Path d="M10 0h20c5.523 0 10 4.477 10 10v20c0 5.523-4.477 10-10 10H10C4.477 40 0 35.523 0 30V10C0 4.477 4.477 0 10 0Z" fill="#102b5c" />
                <Path d="M40 18v12c0 5.523-4.477 10-10 10H18L40 18Z" fill="#f4510b" />
              </Svg>
              <Text style={styles.brandR}>R</Text>
            </View>
            <Text style={styles.brandName}>{pdfBranding.name}<Text style={styles.brandPh}> PH</Text></Text>
          </View>
        </View>
      </View>
    </View>
  </Page></Document>;
}
