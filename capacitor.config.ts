import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.bharathikrushi.kendra',
  appName: 'Bharathi Krushi Kendra',
  webDir: 'www',
  server: {
    url: 'https://agri-2fsz-qd5w5o1af-satya-128d.vercel.app/login',
    cleartext: false
  }
};

export default config;
