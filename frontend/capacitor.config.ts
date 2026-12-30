import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.tarkov.weaponoptimizer',
  appName: '塔科夫改枪优化器',
  webDir: 'dist-mobile',
  server: {
    androidScheme: 'https',
  },
  android: {
    backgroundColor: '#121417',
    allowMixedContent: false,
  },
};

export default config;
