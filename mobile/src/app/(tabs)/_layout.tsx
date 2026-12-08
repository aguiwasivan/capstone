import { Redirect, Tabs } from 'expo-router';
import { useEffect } from 'react';
import { View, type ColorValue } from 'react-native';
import { colors } from '../../components/ui';
import { usePortal } from '../../state/Portal';

function TabIcon({ name, color }: { name: 'properties' | 'reservations' | 'updates' | 'account'; color: ColorValue }) {
  const line = { borderColor: color, borderWidth: 1.7 } as const;
  if (name === 'properties') return <View style={{ width: 23, height: 23, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 2 }}><View style={[line, { width: 13, height: 13, transform: [{ rotate: '45deg' }], position: 'absolute', top: 2 }]} /><View style={[line, { width: 17, height: 12, backgroundColor: '#FFF', borderTopWidth: 0, borderRadius: 1 }]} /></View>;
  if (name === 'reservations') return <View style={[line, { width: 17, height: 21, borderRadius: 3, justifyContent: 'center', paddingHorizontal: 3, gap: 3 }]}><View style={{ height: 1.5, backgroundColor: color }} /><View style={{ height: 1.5, backgroundColor: color }} /><View style={{ height: 1.5, width: '65%', backgroundColor: color }} /></View>;
  if (name === 'updates') return <View style={{ width: 23, height: 23, alignItems: 'center', justifyContent: 'center' }}><View style={[line, { width: 17, height: 17, borderTopLeftRadius: 9, borderTopRightRadius: 9, borderBottomLeftRadius: 4, borderBottomRightRadius: 4 }]} /><View style={{ width: 5, height: 2, borderRadius: 2, backgroundColor: color, marginTop: 1 }} /></View>;
  return <View style={{ width: 23, height: 23, alignItems: 'center', justifyContent: 'center', gap: 2 }}><View style={[line, { width: 9, height: 9, borderRadius: 5 }]} /><View style={[line, { width: 19, height: 9, borderTopLeftRadius: 10, borderTopRightRadius: 10, borderBottomLeftRadius: 3, borderBottomRightRadius: 3 }]} /></View>;
}
export default function TabLayout() {
  const { user, data, loadGroups } = usePortal();
  useEffect(() => { if (user?.role === 'client' || user?.role === 'agent') void loadGroups(['trippings']).catch(() => {}); }, [loadGroups, user?.role]);
  if (!user) return <Redirect href="/" />;
  const trippingBadgeCount = data.trippings.filter((item) => user.role === 'client' ? item.status === 'pending_confirmation' : user.role === 'agent' && item.status === 'reschedule_requested').length;
  const trippingBadge = trippingBadgeCount ? (trippingBadgeCount > 99 ? '99+' : trippingBadgeCount) : undefined;
  return <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: colors.green, tabBarInactiveTintColor: colors.muted, tabBarStyle: { backgroundColor: '#FFF', borderTopColor: colors.border }, tabBarLabelStyle: { fontSize: 11, fontWeight: '600' }, tabBarItemStyle: { paddingVertical: 3 } }}>
    <Tabs.Screen name="properties" options={{ title: 'Properties', tabBarIcon: ({ color }) => <TabIcon name="properties" color={color} /> }} />
    <Tabs.Screen name="reservations" options={{ title: 'Reservations', tabBarBadge: trippingBadge, tabBarBadgeStyle: { backgroundColor: '#DC2626', color: '#FFF', fontSize: 10 }, tabBarIcon: ({ color }) => <TabIcon name="reservations" color={color} /> }} />
    <Tabs.Screen name="updates" options={{ title: 'Updates', tabBarIcon: ({ color }) => <TabIcon name="updates" color={color} /> }} />
    <Tabs.Screen name="account" options={{ title: 'Account', tabBarIcon: ({ color }) => <TabIcon name="account" color={color} /> }} />
  </Tabs>;
}

