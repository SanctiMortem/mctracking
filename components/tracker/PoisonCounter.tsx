/**
 * PoisonCounter — overlay content for poison counters.
 *
 * Renders only the −/count/+ controls and lethal alert.
 * The overlay chrome (backdrop, close button) is handled by PlayerDashboard.
 *
 * Floor: 0 (button disabled at 0, BR-TRACK-05).
 * Alert at 10 counters (visual only, BR-TRACK-05).
 *
 * TRACK-006 (EPIC-03)
 */
import { useCallback } from 'react';
import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { GHPressable } from '@/components/ui/GHPressable';

import { useThemedStyles } from '@/hooks/useThemedStyles';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

import { useOverlayClose } from './frameOverlay';

const POISON_LIMIT = 10;

interface PoisonCounterProps {
  poisonCounters: number;
  participationId: string;
  /** Called on every tap with +1 or −1. Parent updates poisonCounters synchronously. */
  onDelta: (participationId: string, delta: number) => void;
}

export function PoisonCounter({ poisonCounters, participationId, onDelta }: PoisonCounterProps) {
  const styles = useThemedStyles(createStyles);
  const { t } = useTranslation();
  const close = useOverlayClose();

  // Single source of truth — no local arithmetic on the displayed value.
  const displayValue = poisonCounters;
  const isAtLimit = displayValue >= POISON_LIMIT;
  const canDecrement = displayValue > 0;

  const applyDelta = useCallback((d: number) => {
    onDelta(participationId, d);
  }, [onDelta, participationId]);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{t('trackerPlus.poisonTitle')}</Text>

      <View style={styles.controls}>
        <GHPressable
          onPress={() => applyDelta(-1)}
          disabled={!canDecrement}
          style={[styles.btn, !canDecrement && styles.btnDisabled]}
          accessibilityRole="button"
          accessibilityLabel={t('trackerPlus.lessPoison')}
        >
          <Text style={styles.btnText}>−</Text>
        </GHPressable>

        <Text style={[styles.count, isAtLimit && styles.countAlert]}>
          {displayValue}
        </Text>

        <GHPressable
          onPress={() => applyDelta(1)}
          style={styles.btn}
          accessibilityRole="button"
          accessibilityLabel={t('trackerPlus.morePoison')}
        >
          <Text style={styles.btnText}>+</Text>
        </GHPressable>
      </View>

      {close && (
        <GHPressable onPress={close} style={styles.done} accessibilityRole="button">
          <Text style={styles.doneText}>{isAtLimit ? `☠ ${t('trackerPlus.done')}` : t('trackerPlus.done')}</Text>
        </GHPressable>
      )}
    </View>
  );
}

const createStyles = (t: AppTheme) => ({
  container: {
    alignItems: 'center' as const,
    gap: spacing[2],
  },
  title: {
    color: t.colors.accent.primaryAlt,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-sm'],
    fontWeight: t.typography.weight.semibold,
    textTransform: 'uppercase' as const,
    letterSpacing: 0.5,
  },
  controls: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing[4],
  },
  btn: {
    width: 48,
    height: 44,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  btnDisabled: {
    opacity: 0.3,
  },
  btnText: {
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['heading-md'],
    fontWeight: t.typography.weight.semibold,
  },
  count: {
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.lifeTotalBold,
    fontSize: t.typography.size['heading-lg'],
    fontWeight: t.typography.weight.bold,
    minWidth: 32,
    textAlign: 'center' as const,
  },
  countAlert: {
    color: t.colors.accent.green,
  },
  done: {
    height: 36,
    paddingHorizontal: spacing[6],
    borderRadius: 8,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: t.colors.accent.primary,
  },
  doneText: {
    color: t.colors.accent.onPrimary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-sm'],
    fontWeight: t.typography.weight.bold,
  },
});
