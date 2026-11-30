import { useRef, useState, type ComponentRef } from 'react';
import { Redirect } from 'expo-router';
import { ActivityIndicator, Image, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, colors, styles } from '../components/ui';
import { usePortal } from '../state/Portal';

export default function Login() {
  const portal = usePortal();
  const [serverOverride, setServer] = useState<string | null>(null);
  const server = serverOverride ?? portal.server;
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const passwordInput = useRef<ComponentRef<typeof TextInput>>(null);
  const [error, setError] = useState('');
  const [connection, setConnection] = useState(false);
  if (portal.booting || portal.startupError) return null;
  if (portal.user) return <Redirect href="/(tabs)/properties" />;
  const signIn = async () => {
    if (submitting.current || !username.trim() || !password) return;
    submitting.current = true; setBusy(true); setError('');
    try { await portal.login(server, username, password); setPassword(''); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to sign in.'); }
    finally { submitting.current = false; setBusy(false); }
  };
  const disabled = busy || !username.trim() || !password;
  return <SafeAreaView style={styles.page}><KeyboardAvoidingView style={{ flex: 1 }} behavior="padding"><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={loginStyles.scroll}>
    <View style={loginStyles.container}>
      <View style={loginStyles.brand}><Image source={require('../../assets/cityfavor-logo.png')} style={loginStyles.logo} accessibilityLabel="CityFavor logo" /><View><Text style={loginStyles.brandName}>CityFavor</Text><Text style={loginStyles.brandCaption}>REAL ESTATE PORTAL</Text></View></View>
      <View style={loginStyles.intro}><Text style={loginStyles.title}>Welcome back</Text><Text style={loginStyles.description}>Sign in to manage your properties and reservations.</Text></View>
      <View style={loginStyles.form}>
        <View><Text style={styles.label}>Username or email</Text><View style={loginStyles.field}><View style={loginStyles.icon} accessibilityElementsHidden importantForAccessibility="no"><View style={loginStyles.userHead} /><View style={loginStyles.userBody} /></View><TextInput accessibilityLabel="Username or email" style={loginStyles.input} value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} autoComplete="username" placeholder="Enter your username or email" placeholderTextColor={colors.muted} returnKeyType="next" onSubmitEditing={() => passwordInput.current?.focus()} /></View></View>
        <View><Text style={styles.label}>Password</Text><View style={loginStyles.field}><View style={loginStyles.icon} accessibilityElementsHidden importantForAccessibility="no"><View style={loginStyles.lockTop} /><View style={loginStyles.lockBody} /></View><TextInput ref={passwordInput} accessibilityLabel="Password" style={loginStyles.input} value={password} onChangeText={setPassword} secureTextEntry={!visible} autoComplete="current-password" placeholder="Enter your password" placeholderTextColor={colors.muted} returnKeyType="go" onSubmitEditing={() => void signIn()} /><Pressable accessibilityRole="button" accessibilityLabel={visible ? 'Hide password' : 'Show password'} onPress={() => setVisible(!visible)} style={loginStyles.toggle}><Text style={loginStyles.toggleText}>{visible ? 'Hide' : 'Show'}</Text></Pressable></View></View>
        {!!(error || portal.error) && <Text accessibilityRole="alert" style={styles.error}>{error || portal.error}</Text>}
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!disabled, busy }} disabled={!!disabled} onPress={() => void signIn()} style={({ pressed }) => [loginStyles.signIn, disabled && loginStyles.disabled, pressed && !disabled && loginStyles.pressed]}>{busy && <ActivityIndicator size="small" color="#FFF" />}<Text style={loginStyles.signInText}>{busy ? 'Signing in...' : 'Sign in'}</Text></Pressable>
      </View>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: connection }} onPress={() => setConnection(!connection)} style={loginStyles.settings}><Text style={loginStyles.settingsText}>⚙  {connection ? 'Hide connection settings' : 'Connection settings'}</Text></Pressable>
      {connection && <View style={styles.card}><Text style={styles.label}>Portal server address</Text><TextInput accessibilityLabel="Portal server address" style={styles.input} value={server} onChangeText={setServer} autoCapitalize="none" autoCorrect={false} keyboardType="url" /><Text style={styles.small}>On a physical phone, use your computer&apos;s Wi-Fi IP or your hosted HTTPS address. 10.0.2.2 is for the Android emulator.</Text><Button secondary label="Retry saved session" disabled={busy} onPress={() => void portal.restore()} /></View>}
    </View>
  </ScrollView></KeyboardAvoidingView></SafeAreaView>;
}

const loginStyles = StyleSheet.create({
  scroll: { flexGrow: 1, paddingHorizontal: 24, paddingVertical: 28 },
  container: { width: '100%', maxWidth: 440, alignSelf: 'center' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 42 },
  logo: { width: 64, height: 64, borderRadius: 14 },
  brandName: { color: colors.dark, fontSize: 22, fontWeight: '700' },
  brandCaption: { color: colors.green, fontSize: 10, fontWeight: '700', letterSpacing: 1.1, marginTop: 3 },
  intro: { marginBottom: 24, gap: 7 }, title: { color: colors.ink, fontSize: 28, fontWeight: '700' },
  description: { color: colors.muted, fontSize: 15, lineHeight: 22 },
  form: { gap: 18 }, field: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: '#FFF', borderRadius: 10, minHeight: 52 },
  input: { flex: 1, minWidth: 0, paddingVertical: 12, color: colors.ink, fontSize: 15 },
  icon: { width: 46, alignItems: 'center', justifyContent: 'center' },
  userHead: { width: 9, height: 9, borderRadius: 5, borderWidth: 1.5, borderColor: colors.green },
  userBody: { width: 16, height: 8, borderTopLeftRadius: 8, borderTopRightRadius: 8, borderWidth: 1.5, borderColor: colors.green, marginTop: 2 },
  lockTop: { width: 10, height: 9, borderTopLeftRadius: 6, borderTopRightRadius: 6, borderWidth: 1.5, borderBottomWidth: 0, borderColor: colors.green },
  lockBody: { width: 16, height: 12, borderRadius: 2, borderWidth: 1.5, borderColor: colors.green },
  toggle: { minHeight: 48, minWidth: 56, justifyContent: 'center', alignItems: 'center' }, toggleText: { color: colors.green, fontSize: 13, fontWeight: '700' },
  signIn: { minHeight: 52, backgroundColor: colors.green, borderRadius: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 4 },
  disabled: { backgroundColor: '#91B2A4' }, pressed: { backgroundColor: colors.dark }, signInText: { color: '#FFF', fontSize: 16, fontWeight: '700' },
  settings: { alignSelf: 'center', padding: 14, marginTop: 12 }, settingsText: { color: colors.muted, fontSize: 13, fontWeight: '600' },
});
