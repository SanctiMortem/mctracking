/**
 * Night Card: /match/night?matchId=<id> shows the play session that match
 * belongs to, ready to share in the pod's chat.
 */
import { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';

import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type Svg from 'react-native-svg';

import { NightCard } from '@/components/match/NightCard';
import { NightCardImage, canShareNightPicture, shareNight } from '@/components/match/NightCardImage';
import { GoldFill } from '@/components/ui/GoldFinish';
import { useTheme } from '@/contexts/ThemeContext';
import { useNightCard } from '@/hooks/useNightCard';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { nightWords } from '@/services/nightCard';
import type { AppTheme } from '@/styles/themes/types';
import { spacing } from '@/styles/tokens';

export default function NightCardScreen() {
  const { matchId } = useLocalSearchParams<{ matchId?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t, i18n } = useTranslation();
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);

  const { facts, loading, failed, reload } = useNightCard(matchId);
  const words = useMemo(
    () => (facts ? nightWords(facts, (key, values) => t(key, values ?? {}) as string, i18n.language) : null),
    [facts, t, i18n.language],
  );

  const svgRef = useRef<Svg | null>(null);
  const [sharing, setSharing] = useState(false);
  const [shareFailed, setShareFailed] = useState(false);

  async function handleShare() {
    if (!words || sharing) return;
    setSharing(true);
    setShareFailed(false);
    const ok = await shareNight(svgRef.current, words);
    setShareFailed(!ok);
    setSharing(false);
  }

  function goHome() {
    if (router.canDismiss()) router.dismissAll();
    router.replace('/(tabs)' as never);
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.bar}>
        {router.canGoBack() && (
          <Pressable
            onPress={() => router.back()}
            style={styles.back}
            accessibilityRole="button"
            accessibilityLabel={t('common.back')}
          >
            <Ionicons name="chevron-back" size={24} color={theme.colors.text.secondary} />
          </Pressable>
        )}
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing[4] }]}
        showsVerticalScrollIndicator={false}
      >
        {loading ? (
          <ActivityIndicator color={theme.colors.accent.primary} size="large" />
        ) : words && facts ? (
          <>
            <NightCard words={words} artCrop={facts.artCrop} />
            {shareFailed && (
              <Text style={styles.message} accessibilityRole="alert">{t('night.shareFailed')}</Text>
            )}
            <Pressable
              onPress={handleShare}
              disabled={sharing}
              style={styles.primary}
              accessibilityRole="button"
              accessibilityLabel={t('night.share')}
              accessibilityState={{ disabled: sharing, busy: sharing }}
            >
              {sharing ? (
                <ActivityIndicator color={theme.colors.accent.onPrimary} />
              ) : (
                <Text style={styles.primaryText}>{t('night.share')}</Text>
              )}
              <GoldFill borderRadius={theme.radius.lg} />
            </Pressable>
          </>
        ) : (
          <>
            <Text style={styles.message}>{t(failed ? 'night.loadFailed' : 'night.empty')}</Text>
            {failed && (
              <Pressable
                onPress={reload}
                style={styles.outline}
                accessibilityRole="button"
                accessibilityLabel={t('common.retry')}
              >
                <Text style={styles.outlineText}>{t('common.retry')}</Text>
              </Pressable>
            )}
          </>
        )}

        {!loading && (
          <Pressable
            onPress={goHome}
            style={styles.home}
            accessibilityRole="button"
            accessibilityLabel={t('night.backHome')}
          >
            <Text style={styles.homeText}>{t('night.backHome')}</Text>
          </Pressable>
        )}
      </ScrollView>

      {canShareNightPicture && words && facts && (
        <NightCardImage words={words} artCrop={facts.artCrop} svgRef={svgRef} />
      )}
    </View>
  );
}

const createStyles = (t: AppTheme) => ({
  root: { flex: 1, backgroundColor: t.colors.background.primary, overflow: 'hidden' },
  bar: { height: 48, justifyContent: 'center', paddingHorizontal: spacing[1] },
  back: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    gap: spacing[4],
    paddingHorizontal: spacing[4],
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
  },
  message: {
    color: t.colors.text.secondary,
    fontFamily: t.typography.fontFamily.body,
    fontSize: t.typography.size['body-lg'],
    textAlign: 'center',
  },
  primary: {
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: t.radius.lg,
    backgroundColor: t.colors.accent.primary,
  },
  primaryText: {
    color: t.colors.accent.onPrimary,
    fontFamily: t.typography.fontFamily.display,
    fontSize: 18,
  },
  outline: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: t.radius.lg,
    borderWidth: 1,
    borderColor: t.colors.border.strong,
  },
  outlineText: {
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.bodyMedium,
    fontSize: t.typography.size['body-lg'],
  },
  home: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  homeText: {
    color: t.colors.text.secondary,
    fontFamily: t.typography.fontFamily.bodyMedium,
    fontSize: t.typography.size['body-md'],
  },
})
