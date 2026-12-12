// Capacitor configuration for compiling ACTION into an Android APK
// Commands on Windows/Mac/Linux:
//   npm run build
//   npx cap add android   (first time only)
//   npx cap sync android  (automatically adds ACCESS_FINE_LOCATION / ACCESS_COARSE_LOCATION from @capacitor/geolocation)
//   npx cap open android
const config = {
  appId: 'com.action.trademarketing',
  appName: 'ACTION',
  webDir: 'dist',
  server: {
    androidScheme: 'http',
    cleartext: true,
    allowNavigation: ['*'],
  },
  android: {
    allowMixedContent: true,
  },
};

export default config;
