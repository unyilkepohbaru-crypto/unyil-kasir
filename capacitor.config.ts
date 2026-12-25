import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.unyil.kasir',
  appName: 'UNYIL KASIR',
  webDir: 'www',
  server: { androidScheme: 'https' },
  android: { allowMixedContent: false },
  plugins: {
    FirebaseAuthentication: {
      providers: ['google.com'],
      skipNativeAuth: false
    }
  }
};

export default config;
