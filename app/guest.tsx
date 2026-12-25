/**
 * SCR-019 — Guest Tracker
 *
 * Two-screen flow for the unauthenticated user:
 *  1. Home: minimal entry — "New Match" + "Sign In".
 *  2. New Match: setup + tracker (delegated to <CasualMatch />, the same
 *     component used by the signed-in /match/casual route).
 *
 * The game in play is kept on the phone and can be resumed from here.
 *
 * PLAT-004 (EPIC-05)
 */
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { CasualMatch } from '@/components/match/CasualMatch';
import { useGuest } from '@/contexts/GuestContext';
import { loadCasual } from '@/services/casualSave';
import { spacing } from '@/styles/tokens';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { useTheme } from '@/contexts/ThemeContext';
import { GoldFill, useGoldGlow } from '@/components/ui/GoldFinish';
import type { AppTheme } from '@/styles/themes/types';

interface HomeProps {
  onNewMatch: () => void;
  /** Go on with the game kept on this phone; null when there is none. */
  onResume: (() => void) | null;
  onSignIn: () => void;
}

function GuestHome({ onNewMatch, onResume, onSignIn }: HomeProps) {
  const styles = useThemedStyles(createStyles);
  const { theme } = useTheme();
  const goldGlow = useGoldGlow();
  const { t } = useTranslation();

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.homeContainer}>
        <View style={styles.play}>
        <Pressable
          onPress={onNewMatch}
          style={({ pressed }) => [styles.newMatchBtn, goldGlow, pressed && { opacity: 0.85 }]}
          accessibilityRole="button"
          accessibilityLabel={t('guest.newMatch')}
        >
          <Text style={styles.newMatchText}>{t('guest.newMatch')}</Text>
          <GoldFill borderRadius={theme.radius.lg} />
        </Pressable>
        {onResume && (
          <Pressable onPress={onResume} style={styles.signInBtn} accessibilityRole="button">
            <Text style={styles.resumeText}>{t('guest.resume')}</Text>
          </Pressable>
        )}
        </View>

        <Pressable
          onPress={onSignIn}
          style={styles.signInBtn}
          accessibilityRole="button"
          accessibilityLabel={t('guest.signIn')}
        >
          <Text style={styles.signInText}>{t('guest.signIn')}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

export default function GuestScreen() {
  const router = useRouter();
  const { exitGuestMode } = useGuest();
  const [phase, setPhase] = useState<'home' | 'match' | 'resume'>('home');
  const [hasSaved, setHasSaved] = useState(false);
  useEffect(() => {
    if (phase === 'home') loadCasual().then((saved) => setHasSaved(saved !== null));
  }, [phase]);

  const navigateToAuth = useCallback(() => {
    exitGuestMode();
    router.replace('/auth');
  }, [exitGuestMode, router]);

  if (phase === 'home') {
    return (
      <GuestHome
        onNewMatch={() => setPhase('match')}
        onResume={hasSaved ? () => setPhase('resume') : null}
        onSignIn={navigateToAuth}
      />
    );
  }

  return <CasualMatch resume={phase === 'resume'} onExit={() => setPhase('home')} />;
}

const createStyles = (t: AppTheme) => ({
  root: {
    flex: 1,
    backgroundColor: t.colors.background.primary,
  },
  homeContainer: {
    flex: 1,
    paddingHorizontal: spacing[6],
    justifyContent: 'space-between' as const,
    paddingTop: spacing[16],
    paddingBottom: spacing[8],
  },
  play: { gap: spacing[3] },
  resumeText: {
    color: t.colors.accent.primary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-lg'],
    fontWeight: t.typography.weight.semibold,
  },
  newMatchBtn: {
    backgroundColor: t.colors.accent.primary,
    borderRadius: t.radius.lg,
    padding: spacing[4],
    alignItems: 'center' as const,
  },
  newMatchText: {
    color: t.colors.accent.onPrimary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-lg'],
    fontWeight: t.typography.weight.bold,
    letterSpacing: 0.3,
  },
  signInBtn: {
    height: 52,
    borderRadius: t.radius.md,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    borderWidth: 1,
    borderColor: t.colors.border.default,
    backgroundColor: t.colors.background.surface,
  },
  signInText: {
    color: t.colors.text.secondary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-lg'],
    fontWeight: t.typography.weight.semibold,
    letterSpacing: t.typography.letterSpacing.wide,
  },
});
