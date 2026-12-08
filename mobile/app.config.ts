import type { ExpoConfig } from 'expo/config';

const config: ExpoConfig = {
  name: 'CityFavor', slug: 'reservation-portal', version: '1.0.1',
  owner: 'aguiwasivan1',
  updates: { url: 'https://u.expo.dev/cacb5f73-3185-43fc-99cb-f5758a489ea5' },
  runtimeVersion: { policy: 'appVersion' },
  extra: { eas: { projectId: 'cacb5f73-3185-43fc-99cb-f5758a489ea5' } },
  scheme: 'reservationportal', platforms: ['android'], orientation: 'portrait', userInterfaceStyle: 'light',
  icon: './assets/cityfavor-icon.png',
  android: { package: 'com.capstone.reservationportal', versionCode: 2, adaptiveIcon: { foregroundImage: './assets/cityfavor-adaptive-foreground.png', backgroundColor: '#003f35' } },
  plugins: ['expo-router', 'expo-secure-store', 'expo-font', 'expo-status-bar', ['expo-splash-screen', { image: './assets/cityfavor-splash.png', imageWidth: 288, resizeMode: 'contain', backgroundColor: '#003f35' }], ['expo-build-properties', { android: { usesCleartextTraffic: process.env.EXPO_PUBLIC_RELEASE_API_LOCK !== 'true' && process.env.EAS_BUILD_PROFILE !== 'production' } }]],
};
export default config;
