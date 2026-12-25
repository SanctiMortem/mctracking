/**
 * CentreControls — the buttons where the frames meet in the "Centre button"
 * tracker: Pass in the middle, Undo (saying what it takes back) and ⋯ beside it.
 */
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { GoldFill } from '@/components/ui/GoldFinish';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { CentreSpot } from '@/services/centreSpot';
import type { AppTheme } from '@/styles/themes/types';

const PASS = 92;
const SMALL = 46;
const GAP = 8;

interface CentreControlsProps {
  spot: CentreSpot;
  size: { w: number; h: number };
  undoLabel: string | null;
  onUndo: () => void;
  onMenu: () => void;
  /** Missing when the match has no turns: then there is nothing to pass. */
  pass?: { started: boolean; paused: boolean; turn: number; time: string; onPress: () => void };
}

export function CentreControls({ spot, size, undoLabel, onUndo, onMenu, pass }: CentreControlsProps) {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  if (size.w === 0) return null;

  const cx = size.w / 2;
  const cy = size.h * spot.y;
  const reach = (pass ? PASS / 2 : 0) + GAP / (pass ? 1 : 2);
  const column = spot.direction === 'column';
  const half = Math.min(cx - 8, 110);

  // Each control sits in a strip centred on the seam, so a long Undo label
  // grows away from Pass and never moves it.
  const undoBox = column
    ? { left: cx - half, width: half * 2, top: cy - reach - SMALL, alignItems: 'center' as const }
    : { left: 8, width: cx - reach - 8, top: cy - SMALL / 2, alignItems: 'flex-end' as const };
  const menuBox = column
    ? { left: cx - SMALL / 2, top: cy + reach }
    : { left: cx + reach, top: cy - SMALL / 2 };

  return (
    <View style={styles.fill} pointerEvents="box-none">
      <View style={[styles.box, undoBox]} pointerEvents="box-none">
        <Pressable
          onPress={onUndo}
          disabled={!undoLabel}
          style={[styles.small, !undoLabel && styles.off]}
          accessibilityRole="button"
          accessibilityLabel={undoLabel ? t('trackerPlus.undoNamed', { what: undoLabel }) : t('tracker.undoLastAction')}
        >
          <Text style={styles.icon}>↩</Text>
          {undoLabel ? <Text style={styles.label} numberOfLines={1}>{undoLabel}</Text> : null}
        </Pressable>
      </View>

      {pass && (
        <View style={[styles.box, { left: cx - PASS / 2, top: cy - PASS / 2 }]}>
          <Pressable
            onPress={pass.onPress}
            style={styles.pass}
            accessibilityRole="button"
            accessibilityLabel={pass.started ? t('trackerPlus.passTurn') : t('trackerPlus.start')}
          >
            <GoldFill borderRadius={PASS / 2} />
            <Text style={styles.passSmall}>{pass.started ? t('trackerPlus.turnN', { n: pass.turn }) : '🎲'}</Text>
            <Text style={styles.passText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
              {pass.started ? t('trackerPlus.passTurn') : t('trackerPlus.start')}
            </Text>
            {pass.started && <Text style={styles.passSmall}>{pass.paused ? '⏸ ' : ''}{pass.time}</Text>}
          </Pressable>
        </View>
      )}

      <View style={[styles.box, menuBox]}>
        <Pressable onPress={onMenu} style={[styles.small, styles.round]} accessibilityRole="button" accessibilityLabel={t('trackerPlus.more')}>
          <Text style={styles.icon}>⋯</Text>
        </Pressable>
      </View>
    </View>
  );
}

const createStyles = (t: AppTheme) => ({
  fill: { position: 'absolute' as const, top: 0, left: 0, right: 0, bottom: 0 },
  box: { position: 'absolute' as const },
  small: {
    height: SMALL,
    minWidth: SMALL,
    maxWidth: '100%' as const,
    paddingHorizontal: 12,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 6,
    borderRadius: SMALL / 2,
    borderWidth: 3,
    borderColor: t.colors.background.primary,
    backgroundColor: t.colors.background.elevated,
  },
  round: { width: SMALL, paddingHorizontal: 0 },
  off: { opacity: 0.6 },
  icon: { color: t.colors.text.primary, fontSize: 18, fontWeight: t.typography.weight.bold },
  label: {
    flexShrink: 1,
    color: t.colors.text.primary,
    fontSize: t.typography.size['body-sm'],
    fontWeight: t.typography.weight.semibold,
  },
  pass: {
    width: PASS,
    height: PASS,
    borderRadius: PASS / 2,
    borderWidth: 4,
    borderColor: t.colors.background.primary,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    overflow: 'hidden' as const,
    backgroundColor: t.colors.accent.primary,
  },
  passText: {
    color: t.colors.accent.onPrimary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['heading-md'],
    fontWeight: t.typography.weight.bold,
    paddingHorizontal: 4,
  },
  passSmall: {
    color: t.colors.accent.onPrimary,
    fontSize: t.typography.size.label,
    fontWeight: t.typography.weight.semibold,
    fontVariant: ['tabular-nums' as const],
  },
});
