import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.meridian.chart',
  appName: 'Meridian Chart',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
