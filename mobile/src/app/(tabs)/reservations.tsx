import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Alert, FlatList, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Badge, Button, colors, Empty, Heading, Skeleton, styles, SyncStatus } from '../../components/ui';
import { canReview } from '../../lib/properties';
import { usePortal } from '../../state/Portal';

export default function Reservations() {
  const portal = usePortal();
  const { syncReady, loadGroups } = portal;
  useFocusEffect(useCallback(() => { if (syncReady) void loadGroups(['reservations']).catch(() => {}); }, [syncReady, loadGroups]));
  const [filter, setFilter] = useState('all');
  const rows = portal.data.reservations.filter((item) => filter === 'all' || item.status === filter);
  const review = (id: number, action: 'approve' | 'decline') => Alert.alert(`${action === 'approve' ? 'Approve' : 'Decline'} reservation?`, 'This updates the same reservation in your web portal.', [
    { text: 'Cancel', style: 'cancel' }, { text: action === 'approve' ? 'Approve' : 'Decline', onPress: () => void portal.review(id, action).catch((error: Error) => Alert.alert('Review not confirmed', `${error.message}\nRefresh the list before trying again.`)) },
  ]);
  return <SafeAreaView edges={['top']} style={styles.page}><SyncStatus /><FlatList data={rows} keyExtractor={(item) => String(item.id)} refreshing={portal.refreshing} onRefresh={() => void portal.refresh().catch(() => {})} contentContainerStyle={styles.content}
    ListHeaderComponent={<View><Heading title="My Reservations" /><ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }}>{['all', 'pending', 'approved', 'declined', 'cancelled'].map((value) => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: filter === value }} style={[styles.chip, filter === value && { backgroundColor: colors.green, borderColor: colors.green }]} onPress={() => setFilter(value)}><Text style={{ color: filter === value ? '#FFF' : colors.ink, textTransform: 'capitalize', fontSize: 13 }}>{value}</Text></Pressable>)}</ScrollView></View>}
    ListEmptyComponent={!portal.loaded.includes('reservations') && (!portal.groupErrors.reservations || portal.loading.includes('reservations')) ? <Skeleton /> : <Empty title={portal.groupErrors.reservations && !portal.loaded.includes('reservations') ? 'Unable to load reservations' : 'No reservations'} message={portal.groupErrors.reservations && !portal.loaded.includes('reservations') ? 'Check your connection and tap Refresh.' : 'Reservation requests will appear here.'} />}
    renderItem={({ item }) => <View style={styles.card}><View style={[styles.row, { flexWrap: 'wrap' }]}><Text style={styles.eyebrow}>REQUEST #{item.id}</Text><Badge status={item.status} /></View><Text style={styles.cardTitle}>{item.lot.subdivision_name || 'Subdivision not recorded'}</Text><Text style={styles.body}>Block {item.lot.block || 'not recorded'} · Lot {item.lot.lot_number}</Text>{portal.user?.role !== 'client' && <Text style={styles.body}>Client: {item.client_username}</Text>}<Text style={styles.small}>Requested {new Date(item.created_at).toLocaleDateString()}</Text><Text style={styles.small}>Reviewer: {item.reviewed_by_username || 'Not yet reviewed'}</Text>
      {item.status === 'pending' && canReview(portal.user?.role || '') && <View style={[styles.row, { marginTop: 6 }]}><View style={{ flex: 1 }}><Button label="Approve" disabled={portal.busy || !!portal.error} onPress={() => review(item.id, 'approve')} /></View><View style={{ flex: 1 }}><Button label="Decline" secondary disabled={portal.busy || !!portal.error} onPress={() => review(item.id, 'decline')} /></View></View>}
    </View>} /></SafeAreaView>;
}
