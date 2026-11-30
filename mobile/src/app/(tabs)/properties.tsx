import { useCallback, useMemo, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { FlatList, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Badge, Button, colors, Empty, Heading, money, Skeleton, statusColor, styles, SyncStatus } from '../../components/ui';
import { usePortal } from '../../state/Portal';

export default function Properties() {
  const { data, refreshing, refresh, syncReady, loadGroups, loaded, loading, groupErrors } = usePortal();
  useFocusEffect(useCallback(() => { if (syncReady) void loadGroups(['inventory']).catch(() => {}); }, [syncReady, loadGroups]));
  const [selected, setSelected] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const subdivision = data.blueprints?.find((item) => item.id === selected);
  const lots = useMemo(() => data.properties.filter((item) => item.blueprintId === selected), [data.properties, selected]);
  const rows = useMemo(() => lots.filter((item) => (status === 'all' || item.status === status) && `${item.number} ${item.block} ${item.title}`.toLowerCase().includes(search.trim().toLowerCase())), [lots, status, search]);
  const subdivisions = useMemo(() => (data.blueprints || []).filter((item) => item.title.toLowerCase().includes(search.trim().toLowerCase())), [data.blueprints, search]);
  const reload = () => void refresh().catch(() => {});
  if (selected) return <SafeAreaView edges={['top']} style={styles.page}><SyncStatus /><FlatList
    data={rows} keyExtractor={(item) => item.key} refreshing={refreshing} onRefresh={reload} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled"
    ListHeaderComponent={<View><Pressable accessibilityRole="button" onPress={() => { setSelected(null); setSearch(''); setStatus('all'); }} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={styles.link}>‹  All subdivisions</Text></Pressable>
      <Heading title={subdivision?.title || 'Subdivision unavailable'} />
      <TextInput accessibilityLabel="Search lots" style={[styles.input, { marginBottom: 12 }]} value={search} onChangeText={setSearch} placeholder="Search block or lot" placeholderTextColor={colors.muted} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>{['all', 'available', 'pending', 'reserved', 'sold'].map((value) => <Pressable accessibilityRole="button" accessibilityState={{ selected: status === value }} key={value} style={[styles.chip, status === value && { backgroundColor: colors.green, borderColor: colors.green }]} onPress={() => setStatus(value)}><Text style={{ color: status === value ? '#FFF' : colors.ink, textTransform: 'capitalize', fontSize: 13 }}>{value}</Text></Pressable>)}</ScrollView>
      <Text style={[styles.small, { marginBottom: 12 }]}>{rows.length} lots</Text></View>}
    ListEmptyComponent={<Empty title="No matching lots" message={subdivision ? 'Try another search or status filter.' : 'This blueprint is no longer published.'} />}
    renderItem={({ item }) => <View style={styles.card}>
      <View style={[styles.row, { flexWrap: 'wrap' }]}><Text style={[styles.cardTitle, { flexShrink: 1 }]}>{item.title}{item.block ? ` · Block ${item.block}` : ''}</Text><Badge status={item.status} /></View>
      <Text style={styles.body}>{Number.isFinite(item.area) && item.area > 0 ? `${item.area} m²` : 'Area not recorded'}  ·  {item.price > 0 ? money(item.price) : 'Price not recorded'}</Text>
      {item.needsReview && <Text style={styles.small}>Lot identification needs staff review.</Text>}
      <Button secondary label="View lot details" onPress={() => router.push({ pathname: '/property/[key]', params: { key: item.key } })} />
    </View>} /></SafeAreaView>;
  return <SafeAreaView edges={['top']} style={styles.page}><SyncStatus /><FlatList
    data={subdivisions} keyExtractor={(item) => item.id} refreshing={refreshing} onRefresh={reload} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled"
    ListHeaderComponent={<View><Heading eyebrow="CITYFAVOR" title="Subdivisions" /><TextInput accessibilityLabel="Search subdivisions" style={[styles.input, { marginBottom: 16 }]} value={search} onChangeText={setSearch} placeholder="Search subdivisions" placeholderTextColor={colors.muted} /></View>}
    ListEmptyComponent={!loaded.includes('inventory') && (!groupErrors.inventory || loading.includes('inventory')) ? <Skeleton /> : <Empty title={groupErrors.inventory && !loaded.includes('inventory') ? 'Unable to load subdivisions' : search ? 'No matching subdivisions' : 'No published subdivisions'} message={groupErrors.inventory && !loaded.includes('inventory') ? 'Check your connection and refresh to try again.' : search ? 'Try another search.' : 'Published blueprints will appear here.'} />}
    renderItem={({ item }) => {
      const items = data.properties.filter((lot) => lot.blueprintId === item.id);
      const counts = ['available', 'pending', 'reserved', 'sold'].map((value) => ({ value, count: items.filter((lot) => lot.status === value).length }));
      const available = counts[0].count;
      return <View style={styles.card}><View style={[styles.row, { alignItems: 'flex-start' }]}><Text style={[styles.cardTitle, { flex: 1 }]}>{item.title || 'Subdivision Blueprint'}</Text><Text style={styles.small}>{items.length} lots</Text></View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>{counts.map(({ value, count }) => <View key={value} style={{ width: '50%', flexDirection: 'row', alignItems: 'center', paddingVertical: 6, paddingRight: 8, gap: 7 }}><View style={[styles.dot, { backgroundColor: statusColor(value) }]} /><Text style={[styles.body, { flex: 1, textTransform: 'capitalize' }]}>{value}</Text><Text style={{ color: colors.ink, fontWeight: '700' }}>{count}</Text></View>)}</View>
        <View accessibilityLabel={`${available} of ${items.length} lots available`} style={{ height: 5, backgroundColor: colors.border, borderRadius: 3, overflow: 'hidden', marginVertical: 4 }}><View style={{ width: `${items.length ? available / items.length * 100 : 0}%`, height: '100%', backgroundColor: statusColor('available') }} /></View>
        <Button label="View Lots" onPress={() => { setSearch(''); setSelected(item.id); }} /></View>;
    }} /></SafeAreaView>;
}
