import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.bharathikrushi.kendra',
  appName: 'Bharathi Krushi Kendra',
  webDir: 'www',
  server: {
    url: 'https://agri-ha0xfkm47-satya-128d.vercel.app/login',
    cleartext: false
  }
};

export default config;
