import { useCallback } from 'react';
import { useFocusEffect } from 'expo-router';
import { FlatList, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, Empty, Heading, Skeleton, statusColor, styles, SyncStatus } from '../../components/ui';
import { usePortal } from '../../state/Portal';
export default function Updates() {
  const { data, refreshing, refresh, syncReady, loadGroups, loading, loaded, groupErrors } = usePortal();
  useFocusEffect(useCallback(() => { if (syncReady) void loadGroups(['notices', 'reservations']).catch(() => {}); }, [syncReady, loadGroups]));
  return <SafeAreaView edges={['top']} style={styles.page}><SyncStatus /><FlatList data={data.notices} keyExtractor={(item) => String(item.id)} refreshing={refreshing} onRefresh={() => void refresh().catch(() => {})} contentContainerStyle={styles.content} ListHeaderComponent={<Heading title="Notifications" />} ListEmptyComponent={!loaded.includes('notices') && (!groupErrors.notices || loading.includes('notices')) ? <Skeleton /> : <Empty title={groupErrors.notices && !loaded.includes('notices') ? 'Unable to load notifications' : 'No notifications'} message={groupErrors.notices && !loaded.includes('notices') ? 'Check your connection and tap Refresh.' : 'Reservation updates will appear here.'} />} renderItem={({ item }) => {
    const reservation = data.reservations.find((entry) => entry.id === item.reservation_request);
    const title = item.title.toLowerCase();
    const kind = title.includes('approved') ? 'approved' : title.includes('declined') ? 'declined' : title.includes('request') || title.includes('pending') ? 'pending' : '';
    const color = statusColor(kind);
    return <View style={[styles.card, { flexDirection: 'row', alignItems: 'flex-start', gap: 10 }]}><View style={{ width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: color, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color, fontWeight: '700', fontSize: 16 }}>{kind === 'approved' ? '✓' : kind === 'declined' ? '×' : kind === 'pending' ? '◷' : '•'}</Text></View><View style={{ flex: 1, gap: 5 }}><View style={styles.row}><Text style={[styles.cardTitle, { flex: 1 }]}>{item.title}</Text>{!item.is_read && <View accessibilityLabel="Unread" style={styles.dot} />}</View>{reservation && <Text style={{ color: colors.ink, fontSize: 13, fontWeight: '600' }}>{reservation.lot.subdivision_name || 'Subdivision not recorded'} · Block {reservation.lot.block || 'not recorded'} · Lot {reservation.lot.lot_number}</Text>}<Text style={styles.body}>{item.message}</Text><Text style={styles.small}>{new Date(item.created_at).toLocaleString()}</Text></View></View>;
  }} /></SafeAreaView>;
}
