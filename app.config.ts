import { existsSync } from 'fs';

import { ExpoConfig, ConfigContext } from 'expo/config';

/**
 * The app config EAS and `expo prebuild` actually read (check with `npx expo config --type public`).
 *
 * `app.json` is passed in as `config` and spread first, but every key set here replaces app.json's
 * whole value for that key (plugins, ios, android, web…). Keep app.json identical to this file so
 * tools that read app.json directly see the same thing; change this file first.
 *
 * Version 1.1.0 is a new runtime (policy `appVersion`): OTAs published from a commit with 1.1.0
 * reach only 1.1.0 binaries. See docs/BUILD_1_1_0.md before merging this to `develop`.
 */
/**
 * Firebase config for Android push (FCM v1). On EAS: a file variable `GOOGLE_SERVICES_JSON`
 * (eas env:create --type file). Locally: ./google-services.json if present. Neither: the build
 * still works, but Android cannot get a push token (docs/BUILD_1_1_0.md).
 */
const GOOGLE_SERVICES = process.env.GOOGLE_SERVICES_JSON ?? (existsSync('./google-services.json') ? './google-services.json' : undefined);

const MIC_EN = 'MTG Sliver Tracker uses the microphone only when you turn on "Record for AI recap" for a match, to record the table talk for the recap.';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'MTG Sliver Tracker',
  slug: 'mtg-commander-tracker',
  version: '1.1.0',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  scheme: 'mtgslivertracker',
  userInterfaceStyle: 'dark',
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'com.aboutagency.mtgtracker',
    buildNumber: '8',
    usesAppleSignIn: true,
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      // Spanish strings for the permission prompts come from `locales.es` below.
      NSMicrophoneUsageDescription: MIC_EN,
    },
  },
  android: {
    adaptiveIcon: {
      foregroundImage: './assets/images/adaptive-icon.png',
      backgroundColor: '#1c1102',
    },
    package: 'com.aboutagency.mtgtracker',
    versionCode: 5,
    softwareKeyboardLayoutMode: 'resize',
    ...(GOOGLE_SERVICES ? { googleServicesFile: GOOGLE_SERVICES } : {}),
    // Added to what the libraries declare (expo-audio adds RECORD_AUDIO, MODIFY_AUDIO_SETTINGS,
    // FOREGROUND_SERVICE and FOREGROUND_SERVICE_MICROPHONE through its plugin below).
    permissions: [
      'android.permission.RECORD_AUDIO',
      'android.permission.FOREGROUND_SERVICE',
      'android.permission.FOREGROUND_SERVICE_MICROPHONE',
      'android.permission.POST_NOTIFICATIONS',
    ],
  },
  // iOS permission prompts in Spanish (InfoPlist.strings in es.lproj). English is the infoPlist above.
  locales: {
    es: './locales/native/es.json',
  },
  plugins: [
    'expo-router',
    'expo-localization',
    [
      'expo-secure-store',
      {
        faceIDPermission: 'Allow MTG Sliver Tracker to use Face ID.',
      },
    ],
    'expo-web-browser',
    './plugins/withAdiRegistration',
    // M2 recording (REC-001): microphone, recording with the screen locked (iOS background audio
    // mode, Android microphone foreground service). Nothing plays audio in the background.
    [
      'expo-audio',
      {
        microphonePermission: MIC_EN,
        recordAudioAndroid: true,
        enableBackgroundRecording: true,
        enableBackgroundPlayback: false,
      },
    ],
    // Push for live table games ("your turn", "waiting for you"). Alert pushes only: no background
    // remote notifications. Store builds (APP_ENV=production in eas.json) get the production APNs entitlement.
    [
      'expo-notifications',
      {
        color: '#e9c400',
        defaultChannel: 'table',
        mode: process.env.APP_ENV === 'production' ? 'production' : 'development',
        enableBackgroundRemoteNotifications: false,
      },
    ],
  ],
  web: {
    output: process.env.COMBAT_PREVIEW ? 'single' : 'server',
    bundler: 'metro',
  },
  experiments: {
    typedRoutes: true,
  },
  extra: {
    eas: {
      projectId: process.env.EAS_PROJECT_ID ?? '3825a377-c05c-45a2-afff-2a4bd1eccc11',
    },
  },
  runtimeVersion: {
    policy: 'appVersion',
  },
  updates: {
    url: 'https://u.expo.dev/3825a377-c05c-45a2-afff-2a4bd1eccc11',
  },
});
