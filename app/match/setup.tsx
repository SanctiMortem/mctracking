/**
 * SCR-007 — Match Setup
 * Modal full-screen. Player selection + deck assignment → POST /api/matches.
 *
 * Labs "New match setup" shows components/match/setup/QuickSetupForm instead of
 * the current form. Both open filled in with ?again=<matchId>.
 *
 * MATCH-005 (EPIC-02)
 */
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { MatchSetupForm } from '@/components/match/MatchSetupForm';
import { QuickSetupForm } from '@/components/match/setup/QuickSetupForm';
import { useAgainMatch } from '@/components/match/setup/useAgainMatch';
import { useGroupContext } from '@/contexts/GroupContext';
import { useTheme } from '@/contexts/ThemeContext';
import { isNewSetupEnabled } from '@/services/labs/aiKeys';
import { saveMatchLayout } from '@/services/matchLayout';
import { spacing } from '@/styles/tokens';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { AppTheme } from '@/styles/themes/types';

export default function MatchSetupScreen() {
  const styles = useThemedStyles(createStyles);
  const { theme } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();

  const params = useLocalSearchParams<{ again?: string }>();
  const again = useAgainMatch(typeof params.again === 'string' && params.again ? params.again : undefined);
  const { contextReady } = useGroupContext();

  // Labs switch; null until read.
  const [newSetup, setNewSetup] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    isNewSetupEnabled().then((on) => alive && setNewSetup(on));
    return () => {
      alive = false;
    };
  }, []);
  const ready = newSetup !== null && contextReady && (again.state === 'none' || again.state === 'ready');
  const againMatch = again.state === 'ready' ? again.match : null;

  function handleSubmit(
    matchId: string,
    rotations: Record<string, number>,
    playerOrder: string[],
    layoutVariant: string,
    recordConsentedAt: number | null,
  ) {
    // Persist first so a close-and-resume flow can recover the layout. Fire-and-forget
    // — SecureStore writes are fast and failures are non-fatal.
    void saveMatchLayout(matchId, { rotations, playerOrder, layoutVariant });
    const rotParam = encodeURIComponent(JSON.stringify(rotations));
    const orderParam = encodeURIComponent(JSON.stringify(playerOrder));
    const layoutParam = encodeURIComponent(layoutVariant);
    // M2: "Record for AI recap" was confirmed — the tracker opens the start step at once.
    const recParam = recordConsentedAt !== null ? `&recordConsentedAt=${recordConsentedAt}` : '';
    router.replace(`/match/${matchId}/tracker?rotations=${rotParam}&playerOrder=${orderParam}&layout=${layoutParam}${recParam}` as never);
  }

  function handleCancel() {
    // When setup is reached via router.replace (e.g. "New match" on the
    // results screen), there is no modal to dismiss back to — fall back to
    // home so the X always works.
    if (router.canDismiss()) {
      router.dismiss();
    } else {
      router.replace('/(tabs)');
    }
  }

  if (newSetup && ready) {
    return (
      <QuickSetupForm
        again={againMatch}
        onStarted={(m, consentedAt) => handleSubmit(m.matchId, m.rotations, m.playerOrder, m.layoutVariant, consentedAt)}
        onCancel={handleCancel}
      />
    );
  }

  return (
    // `top` is not reliable inside a fullScreenModal on iOS: the header pads itself.
    <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
      {/* Modal header, the only one: the native header is off in app/_layout.tsx */}
      <View style={[styles.header, { paddingTop: insets.top + spacing[2] }]}>
        <Pressable
          onPress={handleCancel}
          style={styles.closeBtn}
          accessibilityLabel={t('quickSetup.closeA11y')}
          accessibilityRole="button"
        >
          <Text style={styles.closeBtnText}>✕</Text>
        </Pressable>
        <Text style={styles.title}>{t('match.newMatch')}</Text>
        {/* Spacer keeps title centered */}
        <View style={styles.headerEnd} />
      </View>

      {ready ? (
        <MatchSetupForm onSubmit={handleSubmit} again={againMatch} />
      ) : again.state === 'error' ? (
        <View style={styles.centered}>
          <Text style={styles.message}>{t('quickSetup.againError')}</Text>
          {(
            [
              ['common.retry', again.retry],
              ['quickSetup.startEmpty', again.skip],
            ] as const
          ).map(([label, onPress]) => (
            <Pressable key={label} onPress={onPress} style={styles.messageBtn} accessibilityRole="button" accessibilityLabel={t(label)}>
              <Text style={styles.messageBtnText}>{t(label)}</Text>
            </Pressable>
          ))}
        </View>
      ) : (
        <View style={styles.centered}>
          <ActivityIndicator color={theme.colors.accent.primary} accessibilityLabel={t('common.loading')} />
        </View>
      )}
    </SafeAreaView>
  );
}

const createStyles = (t: AppTheme) => ({
  container: {
    flex: 1,
    backgroundColor: t.colors.background.primary,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing[4],
    paddingBottom: spacing[2],
    borderBottomWidth: 1,
    borderBottomColor: t.colors.border.subtle,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: t.colors.background.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtnText: {
    color: t.colors.text.secondary,
    fontSize: t.typography.size['body-lg'],
  },
  title: {
    flex: 1,
    textAlign: 'center',
    color: t.colors.text.primary,
    fontSize: t.typography.size['heading-md'],
    fontWeight: t.typography.weight.semibold,
  },
  headerEnd: {
    width: 44,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing[8],
    gap: spacing[3],
  },
  message: {
    color: t.colors.text.secondary,
    fontFamily: t.typography.fontFamily.body,
    fontSize: t.typography.size['body-md'],
    textAlign: 'center',
  },
  messageBtn: {
    minHeight: 48,
    minWidth: 180,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing[4],
    borderWidth: 1,
    borderColor: t.colors.border.strong,
    borderRadius: t.radius.lg,
  },
  messageBtnText: {
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.bodyMedium,
    fontSize: t.typography.size['body-md'],
  },
})
