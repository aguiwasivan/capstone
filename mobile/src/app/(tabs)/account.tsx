import { Alert, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, colors, Heading, styles, SyncStatus } from '../../components/ui';
import { usePortal } from '../../state/Portal';
export default function Account() {
  const { user, logout, busy, error, lastSync } = usePortal();
  const name = [user?.first_name, user?.last_name].filter(Boolean).join(' ') || user?.username || 'Account';
  const initials = (user?.first_name ? [user.first_name, user.last_name].filter(Boolean).map((part) => part[0]).join('') : name.slice(0, 1)).toUpperCase();
  return <SafeAreaView edges={['top']} style={styles.page}><SyncStatus /><ScrollView contentContainerStyle={styles.content}><Heading title="My Account" /><View style={[styles.card, { flexDirection: 'row', alignItems: 'center', gap: 12 }]}><View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.pale, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: colors.green, fontSize: 17, fontWeight: '700' }}>{initials}</Text></View><View style={{ flex: 1, gap: 3 }}><Text style={styles.cardTitle}>{name}</Text>{!!user?.email && <Text style={styles.body}>{user.email}</Text>}<Text style={[styles.small, { color: colors.green, textTransform: 'capitalize', fontWeight: '700' }]}>{user?.role}</Text></View></View><View style={styles.card}><Text style={styles.cardTitle}>Portal connection</Text><Text style={styles.body}>{error ? 'Connection needs attention' : lastSync ? 'Connected' : 'Connecting…'}</Text></View><Button secondary disabled={busy} label="Sign out" onPress={() => Alert.alert('Sign out?', 'Your saved session will be removed from this phone.', [{ text: 'Stay signed in', style: 'cancel' }, { text: 'Sign out', onPress: () => void logout().catch((error: Error) => Alert.alert('Session storage', error.message)) }])} /></ScrollView></SafeAreaView>;
}
