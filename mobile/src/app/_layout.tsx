import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Image, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Button, colors, styles } from '../components/ui';
import { PortalProvider, usePortal } from '../state/Portal';

function StartupGate() {
  const { booting, startupError, startupMessage, restore, dismissStartupError } = usePortal();
  if (!booting && !startupError) return null;
  return <SafeAreaView style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.background, justifyContent: 'center', padding: 24 }}>
    <View style={{ alignItems: 'center', gap: 12 }}>
      <Image source={require('../../assets/cityfavor-logo.png')} accessibilityLabel="CityFavor logo" style={{ width: 96, height: 96, borderRadius: 20 }} />
      <Text style={[styles.title, { color: colors.dark }]}>CityFavor</Text>
      {startupError ? <View style={{ alignSelf: 'stretch', gap: 12, marginTop: 14 }}><Text accessibilityRole="alert" style={[styles.body, { textAlign: 'center' }]}>Unable to connect to your account. {startupError}</Text><Button label="Retry" onPress={() => void restore()} /><Button secondary label="Go to sign in" onPress={dismissStartupError} /></View> : <View accessibilityLiveRegion="polite" style={{ alignItems: 'center', gap: 12, marginTop: 18 }}><ActivityIndicator size="large" color={colors.green} /><Text style={styles.body}>{startupMessage}</Text></View>}
    </View>
  </SafeAreaView>;
}
export default function RootLayout() {
  return <SafeAreaProvider><PortalProvider><StatusBar style="dark" /><Stack screenOptions={{ headerShown: false }} /><StartupGate /></PortalProvider></SafeAreaProvider>;
}
