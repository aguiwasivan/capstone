import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { usePortal } from '../state/Portal';

export const colors = { ink: '#172D25', muted: '#64748B', green: '#16634C', dark: '#123C2E', pale: '#E5F1E9', background: '#F5F7F6', border: '#E2E8E4', gold: '#B57624' };
export const statusColor = (status: string) => ({ available: '#21865B', approved: '#21865B', pending: '#A87800', reserved: '#B57624', sold: '#526679', declined: '#DC2626', rejected: '#DC2626' }[status.toLowerCase()] || colors.muted);
export const money = (value: number | string) => `₱${Number(value || 0).toLocaleString('en-PH', { maximumFractionDigits: 0 })}`;
export function Button({ label, onPress, disabled = false, secondary = false }: { label: string; onPress: () => void; disabled?: boolean; secondary?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} onPress={onPress} disabled={disabled} style={({ pressed }) => [styles.button, secondary && styles.secondary, (disabled || pressed) && { opacity: 0.5 }]}><Text style={[styles.buttonText, secondary && { color: colors.green }]}>{label}</Text></Pressable>;
}
export function Badge({ status }: { status: string }) {
  const color = statusColor(status);
  return <View style={[styles.badge, { backgroundColor: `${color}18` }]}><Text style={{ color, fontSize: 12, fontWeight: '700', textTransform: 'capitalize' }}>{status}</Text></View>;
}
export function Heading({ eyebrow, title, description }: { eyebrow?: string; title: string; description?: string }) {
  return <View style={{ gap: 4, marginBottom: 16 }}>{!!eyebrow && <Text style={styles.eyebrow}>{eyebrow}</Text>}<Text style={styles.title}>{title}</Text>{!!description && <Text style={styles.body}>{description}</Text>}</View>;
}
export function SyncStatus() {
  const { error, lastSync, syncing, refresh } = usePortal();
  return <Pressable accessibilityRole="button" accessibilityLabel="Refresh portal data" onPress={() => void refresh().catch(() => {})} style={[styles.sync, error && { backgroundColor: '#FFF4E8' }]}>
    {syncing ? <ActivityIndicator size="small" color={colors.green} /> : <View style={[styles.dot, error && { backgroundColor: '#B57624' }]} />}
    <Text style={[styles.small, { flex: 1 }]}>{error ? `Sync issue · ${error}` : lastSync ? `Updated ${new Date(lastSync).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Connecting…'}</Text>
    <Text style={styles.link}>Refresh</Text>
  </Pressable>;
}
export function Empty({ title, message }: { title: string; message: string }) {
  return <View style={[styles.card, { alignItems: 'center', paddingVertical: 24 }]}><Text style={styles.cardTitle}>{title}</Text><Text style={[styles.body, { textAlign: 'center', marginTop: 4 }]}>{message}</Text></View>;
}
export function Skeleton() {
  return <View accessibilityLabel="Loading" accessibilityRole="progressbar">{[0, 1, 2].map((item) => <View key={item} style={[styles.card, { gap: 12 }]}><View style={{ width: '55%', height: 15, borderRadius: 4, backgroundColor: colors.border }} /><View style={{ width: '80%', height: 12, borderRadius: 4, backgroundColor: colors.background }} /><View style={{ width: '35%', height: 12, borderRadius: 4, backgroundColor: colors.background }} /></View>)}</View>;
}
export const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background }, content: { padding: 16, paddingBottom: 28 },
  eyebrow: { color: colors.green, fontSize: 12, fontWeight: '700', letterSpacing: 0.7 },
  title: { fontSize: 24, fontWeight: '700', color: colors.ink },
  body: { color: colors.muted, fontSize: 14, lineHeight: 21 }, small: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  card: { backgroundColor: '#FFF', padding: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.border, marginBottom: 12, gap: 7 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.ink },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  badge: { borderRadius: 7, paddingHorizontal: 9, paddingVertical: 5, alignSelf: 'flex-start' },
  button: { borderRadius: 9, backgroundColor: colors.green, paddingHorizontal: 12, paddingVertical: 11, alignItems: 'center', justifyContent: 'center', minHeight: 44 },
  secondary: { backgroundColor: colors.pale, borderWidth: 1, borderColor: colors.border },
  buttonText: { color: '#FFF', fontSize: 14, fontWeight: '700', textAlign: 'center' },
  input: { borderWidth: 1, borderColor: colors.border, backgroundColor: '#FFF', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: colors.ink, fontSize: 15, minHeight: 44 },
  label: { color: colors.ink, fontSize: 13, fontWeight: '700', marginBottom: 6 },
  error: { color: '#9A4337', backgroundColor: '#FFF0E9', padding: 12, borderRadius: 9, lineHeight: 20 },
  sync: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.pale, paddingHorizontal: 16, paddingVertical: 6, minHeight: 36, gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.green },
  link: { color: colors.green, fontWeight: '700', fontSize: 12 },
  chip: { paddingHorizontal: 14, paddingVertical: 10, minHeight: 44, justifyContent: 'center', borderRadius: 9, borderWidth: 1, borderColor: colors.border, marginRight: 8, backgroundColor: '#FFF' },
});
