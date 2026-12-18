import React from 'react';
import { Document, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { pdfBranding } from '@/lib/pdf/branding';

const styles = StyleSheet.create({
  page: { padding: 28, fontSize: 9, color: '#14233f', fontFamily: 'Helvetica', backgroundColor: '#ffffff' },
  card: { borderWidth: 1, borderColor: '#dbe3ef', padding: 18 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: '#e2e8f0' },
  banner: { width: 310, height: 72, objectFit: 'contain' },
  bannerPlaceholder: { width: 310, height: 72, justifyContent: 'center' },
  wordmark: { width: 170, alignItems: 'flex-end' },
  brand: { fontSize: 17, fontWeight: 700, color: '#102b5c' },
  brandPh: { fontSize: 8, fontWeight: 700, color: '#f4510b' },
  content: { flexDirection: 'row', paddingTop: 18, minHeight: 270 },
  details: { flex: 1, paddingRight: 18 },
  eyebrow: { fontSize: 8, color: '#f4510b', letterSpacing: 1, marginBottom: 6 },
  event: { fontSize: 17, fontWeight: 700, marginBottom: 13 },
  row: { flexDirection: 'row', marginBottom: 8 },
  label: { width: 108, color: '#667085' },
  value: { flex: 1, fontWeight: 600 },
  status: { marginTop: 5, paddingVertical: 6, paddingHorizontal: 8, backgroundColor: '#eaf7ef', color: '#166534', fontSize: 8, fontWeight: 700, alignSelf: 'flex-start' },
  qrColumn: { width: 150, alignItems: 'center', justifyContent: 'center', borderLeftWidth: 1, borderLeftColor: '#e2e8f0', paddingLeft: 14 },
  qr: { width: 126, height: 126 },
  qrLabel: { marginTop: 8, fontSize: 8, color: '#475569', textAlign: 'center', lineHeight: 1.4 },
  note: { marginTop: 14, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#e2e8f0', fontSize: 7, color: '#64748b', lineHeight: 1.45 },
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
  status?: string;
};

export function RegistrationTicketTemplate({ data }: { data: RegistrationTicketData }) {
  const rows = [
    ['Participant', data.participant], ['Registration reference', data.registration],
    ['Category', data.category], ['Bib number', data.bibNumber || 'To be assigned'],
    ['Event date', data.eventDate], ['Assembly / start', data.eventTime || 'To be confirmed'], ['Venue', data.venue || 'To be confirmed'],
  ] as const;
  return <Document><Page size="A5" orientation="landscape" style={styles.page}>
    <View style={styles.card}>
      <View style={styles.header}>
        {data.banner ? <>
          {/* eslint-disable jsx-a11y/alt-text */}
          <Image src={data.banner} style={styles.banner} />
          {/* eslint-enable jsx-a11y/alt-text */}
        </> : <View style={styles.bannerPlaceholder}><Text style={styles.eyebrow}>RACEDECK EVENT TICKET</Text><Text>{data.event}</Text></View>}
        <View style={styles.wordmark}><Text style={styles.brand}>{pdfBranding.name}<Text style={styles.brandPh}> PH</Text></Text></View>
      </View>
      <View style={styles.content}>
        <View style={styles.details}>
          <Text style={styles.eyebrow}>OFFICIAL REGISTRATION</Text>
          <Text style={styles.event}>{data.event}</Text>
          {rows.map(([label, value]) => <View key={label} style={styles.row}><Text style={styles.label}>{label}</Text><Text style={styles.value}>{value}</Text></View>)}
          <Text style={styles.status}>{data.status ?? 'CONFIRMED'}</Text>
        </View>
        <View style={styles.qrColumn}>
          {/* PDF image primitive; the label identifies this QR for screen readers when referenced in the ticket email. */}
          {/* eslint-disable-next-line jsx-a11y/alt-text */}
          <Image src={data.qr} style={styles.qr} />
          <Text style={styles.qrLabel}>Show this private QR code to authorized event staff to claim your race kit.</Text>
        </View>
      </View>
      <Text style={styles.note}>This ticket is for the named participant only. Event entry and race-kit claiming follow the organizer&apos;s event rules. Keep the QR code private.</Text>
    </View>
  </Page></Document>;
}
