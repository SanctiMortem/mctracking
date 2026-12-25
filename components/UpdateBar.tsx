/**
 * UpdateBar — a slim bar above the tab bar while an app update downloads, then
 * "Update ready · Restart · ✕". ✕ means later: expo-updates applies a downloaded update by itself
 * on the next cold start.
 *
 * expo-updates is imported lazily: its native module is missing in Expo Go and in dev clients built
 * without it, and a top-level import would crash the app there. Nothing runs in dev or on web.
 */
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Platform, Pressable, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSegments } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/contexts/ThemeContext';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { barAllowed, barView, canApplyQuietly, launchState, shouldCheck } from '@/services/appUpdate';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

type UpdatesModule = typeof import('expo-updates');

/** Height of the bottom tab bar without its safe-area inset (React Navigation's default). */
const TAB_BAR = 49;

const loadUpdates = (): Promise<UpdatesModule> => import('expo-updates');

/** `enabled` and `load` are only passed by tests. */
export function UpdateBar({
  enabled = !__DEV__ && Platform.OS !== 'web',
  load = loadUpdates,
}: {
  enabled?: boolean;
  load?: () => Promise<UpdatesModule>;
}) {
  const [updates, setUpdates] = useState<UpdatesModule | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    load()
      .then((m) => {
        if (!cancelled && m.isEnabled) setUpdates(m);
      })
      .catch(() => {
        // Native module not linked (Expo Go / bare dev client).
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, load]);

  return updates ? <LiveUpdateBar updates={updates} /> : null;
}

function LiveUpdateBar({ updates }: { updates: UpdatesModule }) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const segments = useSegments() as readonly string[];
  const state = updates.useUpdates();
  const [dismissedId, setDismissedId] = useState<string | null>(null);
  const [restarting, setRestarting] = useState(false);
  const lastCheck = useRef<number | null>(null);

  // Look for an update on launch and whenever the app comes back to the front.
  useEffect(() => {
    const check = async () => {
      if (!shouldCheck(Date.now(), lastCheck.current)) return;
      lastCheck.current = Date.now();
      try {
        const found = await updates.checkForUpdateAsync();
        if (found.isAvailable || found.isRollBackToEmbedded) await updates.fetchUpdateAsync();
      } catch {
        // Offline or the server is down: the next check tries again.
      }
    };
    void check();
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') void check();
    });
    return () => sub.remove();
  }, [updates]);

  const { isUpdatePending, restartCount } = state;
  const segmentsRef = useRef(segments);
  segmentsRef.current = segments;
  useEffect(() => {
    if (!isUpdatePending) return;
    if (canApplyQuietly({ ...launchState(), now: Date.now(), restartCount, segments: segmentsRef.current })) {
      updates.reloadAsync().catch(() => {});
    }
  }, [isUpdatePending, restartCount, updates]);

  const readyId = state.downloadedUpdate?.updateId ?? 'rollback';
  const view = barView({ ...state, allowed: barAllowed(segments), readyId, dismissedId });
  if (view.kind === 'hidden') return null;

  const restart = () => {
    setRestarting(true);
    updates.reloadAsync().catch(() => setRestarting(false));
  };

  return (
    <View
      style={[styles.bar, { bottom: insets.bottom + TAB_BAR + spacing[2] }]}
      pointerEvents={view.kind === 'ready' ? 'auto' : 'none'}
      accessibilityLiveRegion="polite"
      testID="update-bar"
    >
      {view.kind === 'downloading' ? (
        <View style={styles.downloading}>
          <View style={styles.row}>
            <Text style={styles.text}>{t('updateBar.downloading')}</Text>
            {view.progress === null && <ActivityIndicator size="small" color={theme.colors.accent.primary} />}
          </View>
          {view.progress !== null && (
            <View
              style={styles.track}
              accessibilityRole="progressbar"
              accessibilityLabel={t('updateBar.downloading')}
              accessibilityValue={{ min: 0, max: 100, now: Math.round(view.progress * 100) }}
            >
              <View style={[styles.fill, { width: `${Math.round(view.progress * 100)}%` }]} testID="update-progress" />
            </View>
          )}
        </View>
      ) : (
        <View style={styles.row}>
          <Text style={[styles.text, styles.readyText]}>{t('updateBar.ready')}</Text>
          <Pressable onPress={restart} disabled={restarting} style={styles.restart} accessibilityRole="button">
            <Text style={styles.restartText}>{t(restarting ? 'updateBar.restarting' : 'updateBar.restart')}</Text>
          </Pressable>
          <Pressable
            onPress={() => setDismissedId(readyId)}
            disabled={restarting}
            style={styles.later}
            accessibilityRole="button"
            accessibilityLabel={t('updateBar.later')}
          >
            <Feather name="x" size={20} color={theme.colors.text.secondary} />
          </Pressable>
        </View>
      )}
    </View>
  );
}

const createStyles = (t: AppTheme) => ({
  bar: {
    position: 'absolute' as const,
    left: spacing[3],
    right: spacing[3],
    maxWidth: 480,
    marginHorizontal: 'auto' as const,
    borderRadius: t.radius.md,
    borderWidth: 1,
    borderColor: t.colors.border.strong,
    backgroundColor: t.colors.background.elevated,
    overflow: 'hidden' as const,
  },
  downloading: { paddingHorizontal: spacing[4], paddingVertical: spacing[2], gap: spacing[2] },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const },
  text: {
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.bodyMedium,
    fontSize: t.typography.size['body-sm'],
  },
  readyText: { flex: 1, paddingLeft: spacing[4] },
  track: { height: 4, borderRadius: 2, backgroundColor: t.colors.border.subtle, overflow: 'hidden' as const },
  fill: { height: 4, borderRadius: 2, backgroundColor: t.colors.accent.primary },
  restart: { minHeight: 44, justifyContent: 'center' as const, paddingHorizontal: spacing[3] },
  restartText: {
    color: t.colors.accent.primary,
    fontFamily: t.typography.fontFamily.bodyMedium,
    fontSize: t.typography.size['body-md'],
  },
  later: { width: 44, height: 44, alignItems: 'center' as const, justifyContent: 'center' as const },
});
