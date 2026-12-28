import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ClerkProvider, useAuth } from '@clerk/clerk-expo';
import * as SecureStore from 'expo-secure-store';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useTranslation } from 'react-i18next';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';

// Fonts: every family a theme or the display-font picker can ask for. Each weight by its own path: the package's front
// door brings all of them (18 files of half a megabyte for Noto Serif) into the app and its updates.
import { NotoSerif_400Regular } from '@expo-google-fonts/noto-serif/400Regular';
import { NotoSerif_400Regular_Italic } from '@expo-google-fonts/noto-serif/400Regular_Italic';
import { NotoSerif_600SemiBold } from '@expo-google-fonts/noto-serif/600SemiBold';
import { NotoSerif_600SemiBold_Italic } from '@expo-google-fonts/noto-serif/600SemiBold_Italic';
import { NotoSerif_700Bold } from '@expo-google-fonts/noto-serif/700Bold';
import { CormorantGaramond_400Regular_Italic } from '@expo-google-fonts/cormorant-garamond/400Regular_Italic';
import { CormorantGaramond_600SemiBold_Italic } from '@expo-google-fonts/cormorant-garamond/600SemiBold_Italic';
import { WorkSans_400Regular } from '@expo-google-fonts/work-sans/400Regular';
import { WorkSans_500Medium } from '@expo-google-fonts/work-sans/500Medium';

// i18n init (SETUP-006)
import i18n, { resolveLanguage } from '../constants/i18n';
import { useTableNotificationRouting } from '@/hooks/useTableNotificationRouting';
import { usePushDeviceSync } from '@/hooks/usePushDeviceSync';
import { TermsGate } from '@/components/legal/TermsGate';
import { UpdateBar } from '@/components/UpdateBar';
import { noteTouch } from '@/services/appUpdate';
import { RecordingLaunchSweep } from '@/components/recording/RecordingLaunchSweep';
import { GuestProvider, useGuest } from '@/contexts/GuestContext';
import { GroupProvider } from '@/contexts/GroupContext';
import { AccountPlayerProvider, useAccountPlayer } from '@/contexts/AccountPlayerContext';
import { ThemeProvider, useTheme } from '@/contexts/ThemeContext';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { apiFetch } from '@/services/api';
import { spacing } from '@/styles/tokens';
import { defaultTheme } from '@/styles/themes';
import type { AppTheme } from '@/styles/themes/types';

// Keep splash visible while fonts load
SplashScreen.preventAutoHideAsync();

// SecureStore token cache for Clerk — persists session across app restarts.
const tokenCache = {
  async getToken(key: string) {
    return SecureStore.getItemAsync(key);
  },
  async saveToken(key: string, value: string) {
    return SecureStore.setItemAsync(key, value);
  },
  async clearToken(key: string) {
    return SecureStore.deleteItemAsync(key);
  },
};

// ─── Account Player Setup Modal ──────────────────────────────────────────────
// Rendered inside AuthGate (root level) so it shows reliably on all devices.

function AccountPlayerSetupModal() {
  const { t } = useTranslation();
  const { getToken } = useAuth();
  const { needsSetup, setNeedsSetup, setAccountPlayer } = useAccountPlayer();
  const { theme } = useTheme();
  const setupStyles = useThemedStyles(createSetupStyles);
  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!needsSetup) return null;

  const handleSubmit = async () => {
    if (!name.trim() || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await apiFetch<{ success: boolean; data: import('@/db/index').Player }>(
        '/api/players/account',
        'POST',
        { name: name.trim() },
        token ?? undefined,
      );
      setAccountPlayer(res.data);
      setNeedsSetup(false);
    } catch (e) {
      setError((e as Error).message ?? t('common.error'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent>
      <KeyboardAvoidingView
        behavior="padding"
        style={setupStyles.backdrop}
      >
        <View style={setupStyles.card}>
          <Text style={setupStyles.title}>{t('account.setupTitle')}</Text>
          <Text style={setupStyles.subtitle}>{t('account.setupSubtitle')}</Text>
          <TextInput
            style={setupStyles.input}
            value={name}
            onChangeText={setName}
            placeholder={t('account.namePlaceholder')}
            placeholderTextColor={theme.colors.text.muted}
            autoFocus
            maxLength={50}
            returnKeyType="done"
            onSubmitEditing={handleSubmit}
          />
          {error && <Text style={setupStyles.error}>{error}</Text>}
          <Pressable
            onPress={handleSubmit}
            disabled={!name.trim() || submitting}
            style={[setupStyles.btn, (!name.trim() || submitting) && setupStyles.btnDisabled]}
          >
            {submitting ? (
              <ActivityIndicator color={theme.colors.accent.onPrimary} size="small" />
            ) : (
              <Text style={[setupStyles.btnText, (!name.trim() || submitting) && setupStyles.btnTextDisabled]}>
                {t('common.save')}
              </Text>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const createSetupStyles = (t: AppTheme) => ({
  backdrop: {
    flex: 1 as const,
    backgroundColor: t.colors.background.overlay,
    justifyContent: 'center' as const,
    paddingHorizontal: spacing[6],
  },
  card: {
    backgroundColor: t.colors.background.elevated,
    borderRadius: t.radius.xl,
    borderWidth: 1,
    borderColor: t.colors.border.default,
    padding: spacing[6],
    gap: spacing[4],
  },
  title: {
    color: t.colors.text.primary,
    fontSize: t.typography.size['heading-md'],
    fontFamily: t.typography.fontFamily.headline,
    fontWeight: t.typography.weight.bold,
    textAlign: 'center' as const,
  },
  subtitle: {
    color: t.colors.text.secondary,
    fontSize: t.typography.size['body-sm'],
    textAlign: 'center' as const,
  },
  input: {
    backgroundColor: t.colors.background.surface,
    borderRadius: t.radius.md,
    borderWidth: 1,
    borderColor: t.colors.border.default,
    color: t.colors.text.primary,
    fontSize: t.typography.size['body-md'],
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
  },
  error: {
    color: t.colors.status.error,
    fontSize: t.typography.size['body-sm'],
    textAlign: 'center' as const,
  },
  btn: {
    backgroundColor: t.colors.accent.primary,
    borderRadius: t.radius.lg,
    paddingVertical: spacing[3],
    alignItems: 'center' as const,
  },
  btnDisabled: {
    backgroundColor: t.colors.background.surface,
  },
  btnText: {
    color: t.colors.accent.onPrimary,
    fontSize: t.typography.size['body-md'],
    fontWeight: t.typography.weight.semibold,
  },
  btnTextDisabled: {
    color: t.colors.text.muted,
  },
});

// Auth gate — wrapped inside ClerkProvider + GuestProvider so hooks are available.
function AuthGate() {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const { isGuest } = useGuest();
  const { accountPlayer, setAccountPlayer, setNeedsSetup } = useAccountPlayer();
  const { theme } = useTheme();
  const router = useRouter();
  const segments = useSegments();
  const { t } = useTranslation();

  // A tapped "your turn" notification opens its live table (cold and warm start).
  useTableNotificationRouting(isLoaded && !!isSignedIn && !isGuest);
  // "X started a table with you": tell our server this phone's push token (never prompts).
  usePushDeviceSync(isLoaded && !!isSignedIn && !isGuest);

  // Load account player after sign-in (with retry on failure).
  // On some devices (especially iPhone) the Clerk token may not be ready
  // immediately after isSignedIn flips, causing a 401 that was previously
  // silently swallowed — leaving needsSetup stuck at false forever.
  const retryCount = useRef(0);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    if (accountPlayer) return;

    let cancelled = false;
    retryCount.current = 0;

    async function check() {
      try {
        const token = await getToken();
        if (cancelled) return;
        if (!token) throw new Error('Token not ready');
        const res = await apiFetch<{ success: boolean; data: import('@/db/index').Player | null }>(
          '/api/players/account',
          'GET',
          undefined,
          token,
        );
        if (cancelled) return;
        if (res.data) {
          setAccountPlayer(res.data);
          setNeedsSetup(false);
        } else {
          setNeedsSetup(true);
        }
      } catch {
        if (cancelled) return;
        // Retry up to 3 times with increasing delay (1s, 2s, 4s)
        if (retryCount.current < 3) {
          const delay = 1000 * Math.pow(2, retryCount.current);
          retryCount.current += 1;
          retryTimer.current = setTimeout(check, delay);
        }
      }
    }

    check();
    return () => {
      cancelled = true;
      if (retryTimer.current) clearTimeout(retryTimer.current);
    };
  }, [isLoaded, isSignedIn, accountPlayer]);

  // Apply the user's saved language preference once per sign-in. The i18n
  // module initialises to the device language; this overrides with the
  // stored choice (or keeps device language when set to 'auto').
  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    let cancelled = false;
    (async () => {
      try {
        const token = await getToken();
        if (cancelled || !token) return;
        const res = await apiFetch<{ success: boolean; data: { language: string } }>(
          '/api/settings',
          'GET',
          undefined,
          token,
        );
        if (cancelled) return;
        const target = resolveLanguage(res.data?.language);
        if (i18n.language !== target) void i18n.changeLanguage(target);
      } catch {
        // Silent — keep device-language fallback already applied at init.
      }
    })();
    return () => { cancelled = true; };
  }, [isLoaded, isSignedIn]);

  useEffect(() => {
    if (!isLoaded) return;

    const inAuthScreen = segments[0] === 'auth';
    const inGuestScreen = segments[0] === 'guest';

    if (!isSignedIn && !isGuest && !inAuthScreen) {
      // Unauthenticated and not in guest mode → go to auth screen.
      router.replace('/auth');
    } else if (isGuest && !inGuestScreen) {
      // Guest mode is sandboxed to /guest — anywhere else (auth screen,
      // tabs, deep links) bounces back to the guest tracker.
      router.replace('/guest');
    } else if (isSignedIn && !isGuest && inAuthScreen) {
      // Authenticated user but still on auth screen → go to home.
      router.replace('/(tabs)/');
    }
  }, [isLoaded, isSignedIn, isGuest, segments]);

  // While Clerk initializes, render nothing (avoids flash).
  if (!isLoaded) return null;

  return (
    <GroupProvider>
    {/* Account Player Setup — rendered at root so it works on every screen/device */}
    {isSignedIn && <AccountPlayerSetupModal />}
    {/* M2: leftover audio on start (72 h rule) and nothing left behind after sign-out. */}
    <RecordingLaunchSweep active={!!isSignedIn && !isGuest} />
    <TermsGate active={!!isLoaded && !!isSignedIn && !isGuest} />
    <Stack
      screenOptions={{
        headerShown: true,
        headerStyle: { backgroundColor: theme.colors.background.primary },
        headerTintColor: theme.colors.text.primary,
        headerTitleStyle: { color: theme.colors.text.primary, fontFamily: theme.typography.fontFamily.headline },
        headerBackTitleVisible: false,
        headerBackTitle: '',
        // The two options above no longer hide the label on current
        // react-native-screens: an empty back title falls back to the previous
        // screen's title, which for header-less screens is the route name
        // ("decks/[id]"). "minimal" shows the arrow alone.
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: theme.colors.background.primary },
        animation: 'slide_from_right',
        gestureResponseDistance: { start: 30 } as any,
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="auth" options={{ headerShown: false, animation: 'none' }} />
      <Stack.Screen name="guest" options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
      <Stack.Screen name="match/setup" options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
      <Stack.Screen name="match/casual" options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
      <Stack.Screen name="match/[id]/tracker" options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'fade' }} />
      <Stack.Screen
        name="match/[id]/close"
        options={{
          headerShown: false,
          presentation: 'transparentModal',
          animation: 'slide_from_bottom',
          contentStyle: { backgroundColor: 'transparent' },
        }}
      />
      <Stack.Screen name="match/[id]/record" options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
      <Stack.Screen name="match/[id]/results" options={{ title: t('match.results'), gestureEnabled: false }} />
      {/* Detail screens render their own in-body nav header — hide the stack one
          to avoid the doubled title + back arrow. */}
      <Stack.Screen name="match/night" options={{ headerShown: false }} />
      <Stack.Screen name="match/[id]/index" options={{ headerShown: false }} />
      <Stack.Screen name="players/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="decks/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="table/[deckId]" options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'fade', gestureEnabled: false }} />
      <Stack.Screen name="table/games" options={{ headerShown: false }} />
      <Stack.Screen name="table/live/[matchId]" options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'fade', gestureEnabled: false }} />
      <Stack.Screen name="commanders/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="commanders/index" options={titled(t('commanders.title'))} />
      <Stack.Screen name="stats/matchup" options={{ title: t('stats.viewMatchup') }} />
      {/* ALL-list screens for the redesigned Stats dashboard — render their
          own in-body header (italic-serif title + scope picker), so the
          native stack header is suppressed. */}
      <Stack.Screen name="stats/decks" options={{ headerShown: false }} />
      <Stack.Screen name="stats/players" options={{ headerShown: false }} />
      <Stack.Screen name="stats/commanders" options={{ headerShown: false }} />
      <Stack.Screen name="stats/leaderboards" options={{ headerShown: false }} />
      <Stack.Screen name="groups/index" options={titled(t('groups.title'))} />
      <Stack.Screen name="groups/[id]" options={{ title: t('groups.podDetail') }} />
      <Stack.Screen name="claim" options={titled(t('seat.title'))} />
      <Stack.Screen name="settings" options={titled(t('settings.title'))} />
      <Stack.Screen name="ai-consent" options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
      <Stack.Screen name="about" options={{ title: t('about.title') }} />
      <Stack.Screen name="report" options={{ title: t('report.title') }} />
    </Stack>
    </GroupProvider>
  );
}

/** The native header is these screens' only title. With nothing to go back to (deep link, replace) it offers Home. */
const titled = (title: string) => ({ navigation }: { navigation: { canGoBack: () => boolean } }) => ({
  title,
  ...(navigation.canGoBack() ? null : { headerLeft: () => <HomeButton /> }),
});

function HomeButton() {
  const { theme } = useTheme();
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <Pressable
      onPress={() => router.replace('/(tabs)')}
      style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
      accessibilityRole="button"
      accessibilityLabel={t('common.back')}
    >
      <Feather name="arrow-left" size={22} color={theme.colors.text.primary} />
    </Pressable>
  );
}

/** Android paints the status bar; it follows the theme the player picked. */
function ThemedStatusBar() {
  const { theme } = useTheme();
  return (
    <StatusBar
      style="light"
      translucent={Platform.OS !== 'android'}
      backgroundColor={Platform.OS === 'android' ? theme.colors.background.primary : undefined}
    />
  );
}

export default function RootLayout() {
  const publishableKey = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY ?? '';

  const [fontsLoaded, fontError] = useFonts({
    // (Nothing is drawn before all of these are read: only what a theme or the display-font picker can ask for.)
    // Justice of the Light
    NotoSerif_400Regular,
    NotoSerif_600SemiBold,
    NotoSerif_700Bold,
    // Italic variants used across both themes for the stats redesign
    // (screen / section titles, large display numbers, subtitles).
    NotoSerif_400Regular_Italic,
    NotoSerif_600SemiBold_Italic,
    // Optional display font — opt-in via Settings ("Display font" toggle).
    // Loaded eagerly so flipping the toggle takes effect without a restart.
    CormorantGaramond_400Regular_Italic,
    CormorantGaramond_600SemiBold_Italic,
    WorkSans_400Regular,
    WorkSans_500Medium,
    // Magic's keyword, counter and mana symbols (Andrew Gioia's Mana font, SIL OFL 1.1; docs/MANA_FONT.md).
    Mana: require('../assets/fonts/mana/mana.ttf'),
  });

  const onLayoutRootView = useCallback(async () => {
    if (fontsLoaded || fontError) {
      await SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) {
    return (
      <View style={{ flex: 1, backgroundColor: defaultTheme.colors.background.primary, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={defaultTheme.colors.accent.primary} size="large" />
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }} onLayout={onLayoutRootView} onTouchStart={noteTouch}>
      <SafeAreaProvider>
        <ThemeProvider>
          <ClerkProvider publishableKey={publishableKey} tokenCache={tokenCache}>
            <GuestProvider>
              <AccountPlayerProvider>
                <ThemedStatusBar />
                <AuthGate />
                <UpdateBar />
              </AccountPlayerProvider>
            </GuestProvider>
          </ClerkProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
