import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.cyrus.app',
  appName: 'CYRUS',
  webDir: 'dist',
  backgroundColor: '#02040a',
  android: {
    backgroundColor: '#02040a',
    // The native shell talks to the CYRUS server; set its URL in the app
    // Settings screen ("عنوان الخادم"). Cleartext is allowed so a LAN
    // development server (http://192.0.2.x:3001) works out of the box.
    allowMixedContent: true,
  },
  server: {
    androidScheme: 'https',
    cleartext: true,
  },
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_cyrus',
      iconColor: '#22d3ee',
    },
  },
};

export default config;
