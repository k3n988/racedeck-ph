import React from 'react';
import { Document, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { pdfBranding } from '@/lib/pdf/branding';

const styles = StyleSheet.create({
  page: { padding: 38, fontSize: 10, color: '#14233f', fontFamily: 'Helvetica' },
  card: { borderWidth: 1, borderColor: '#dbe3ef', borderRadius: 10, overflow: 'hidden' },
  header: { backgroundColor: pdfBranding.primary, color: '#fff', padding: 18 },
  brand: { fontSize: 18, fontWeight: 700 },
  subtitle: { marginTop: 5, color: '#fed7aa', fontSize: 10 },
  body: { padding: 22 },
  event: { fontSize: 18, fontWeight: 700, marginBottom: 16 },
  row: { flexDirection: 'row', marginBottom: 9 },
  label: { width: 112, color: '#667085' },
  value: { flex: 1, fontWeight: 600 },
  qrWrap: { alignItems: 'center', marginTop: 20, padding: 14, backgroundColor: '#f8fafc' },
  qr: { width: 150, height: 150 },
  qrLabel: { marginTop: 7, fontSize: 9, color: '#475569' },
  note: { marginTop: 18, fontSize: 8, color: '#64748b', lineHeight: 1.5 },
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
};

export function RegistrationTicketTemplate({ data }: { data: RegistrationTicketData }) {
  return <Document><Page size="A5" style={styles.page}>
    <View style={styles.card}>
      <View style={styles.header}><Text style={styles.brand}>{pdfBranding.name}</Text><Text style={styles.subtitle}>Digital registration ticket</Text></View>
      <View style={styles.body}>
        <Text style={styles.event}>{data.event}</Text>
        {([["Participant", data.participant], ["Registration ID", data.registration], ["Category", data.category], ["Bib number", data.bibNumber], ["Date", data.eventDate], ["Assembly / start time", data.eventTime], ["Venue", data.venue]] as const).filter(([, value]) => value).map(([label, value]) => <View key={label} style={styles.row}><Text style={styles.label}>{label}</Text><Text style={styles.value}>{value || 'To be confirmed by organizer'}</Text></View>)}
        {/* This is a PDF image primitive, not an HTML image; its adjacent label provides the ticket context. */}
        {/* eslint-disable-next-line jsx-a11y/alt-text */}
        <View style={styles.qrWrap}><Image src={data.qr} style={styles.qr} /><Text style={styles.qrLabel}>Present this QR code to authorized event staff.</Text></View>
      </View>
    </View>
    <Text style={styles.note}>This ticket confirms a RaceDeck registration record. Event entry, eligibility, and race-kit claiming remain subject to the event organizer&apos;s rules. Keep the QR code private.</Text>
  </Page></Document>;
}
