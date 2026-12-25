/**
 * CentreDashboard — a player's frame in the "Centre button" tracker.
 *
 * Life takes the frame; commander damage, poison and ☠ sit on the reader's own
 * edge. Turns are passed by the centre button (CentreControls); tapping the
 * name still gives that player the turn or pauses their clock, and holding it
 * turns the frame around, as in the classic design.
 */
import { useCallback, useEffect, useState } from 'react';
import { Image, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { usePlayerFlip } from '@/components/match/PlayerSection';
import { GHPressable } from '@/components/ui/GHPressable';
import { imageSource } from '@/components/ui/imageSource';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

import { OverlayCloseProvider } from './frameOverlay';
import { useBlockHitDrag } from './HitDragLayer';

interface CentreDashboardProps {
  playerName: string;
  artCrop?: string | null;
  /** It is this player's turn (running or paused). */
  isTurn: boolean;
  isDead: boolean;
  /** The name goes above the life total, else between the counters. */
  nameOnTop: boolean;
  poisonCount: number;
  cmdDamageTotal: number;
  onPressName: () => void;
  onMarkDead: () => void;
  onRevive: () => void;
  /** Died and came back into the game: a ghost follows the name. */
  cameBack: boolean;
  lifeCounter: React.ReactNode;
  poisonOverlay: React.ReactNode;
  cmdDamageOverlay: React.ReactNode;
  killedByPanel?: React.ReactNode;
}

export function CentreDashboard(props: CentreDashboardProps) {
  const { playerName, artCrop, isTurn, isDead, nameOnTop, poisonCount, cmdDamageTotal, killedByPanel } = props;
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const flip = usePlayerFlip();
  const [mode, setMode] = useState<'life' | 'poison' | 'cmd'>('life');
  const close = useCallback(() => setMode('life'), []);
  useBlockHitDrag(mode !== 'life');

  // Dying closes any open overlay: nothing more can be entered for this player.
  useEffect(() => {
    if (isDead) setMode('life');
  }, [isDead]);

  const name = (
    <GHPressable
      onPress={props.onPressName}
      onLongPress={flip.toggle}
      delayLongPress={600}
      style={nameOnTop ? styles.nameTop : styles.nameRow}
      accessibilityRole="button"
      accessibilityLabel={playerName}
    >
      <Text style={[styles.name, isDead && styles.dim]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
        {playerName}{props.cameBack && !isDead ? ' 👻' : ''}
      </Text>
      {isTurn && !isDead && (
        <View style={styles.badge}>
          <Text style={styles.badgeText} numberOfLines={1}>{t('trackerPlus.playing')}</Text>
        </View>
      )}
    </GHPressable>
  );

  return (
    <View style={styles.frame}>
      {artCrop ? (
        <View style={styles.fill} pointerEvents="none">
          <Image source={imageSource(artCrop)} style={[styles.fill, styles.art, isDead && styles.artDead]} resizeMode="cover" />
          <View style={[styles.fill, styles.scrim]} />
        </View>
      ) : null}

      {mode !== 'life' ? (
        <OverlayCloseProvider value={close}>
          <View style={styles.overlay}>{mode === 'poison' ? props.poisonOverlay : props.cmdDamageOverlay}</View>
        </OverlayCloseProvider>
      ) : (
        <>
          {nameOnTop && name}
          {isDead && killedByPanel ? (
            <View style={styles.killedBy}>{killedByPanel}</View>
          ) : (
            <View style={[styles.life, isDead && styles.dim]} pointerEvents={isDead ? 'none' : 'auto'}>
              <View style={[styles.fill, styles.signs]} pointerEvents="none">
                <Text style={styles.sign}>−</Text>
                <Text style={styles.sign}>+</Text>
              </View>
              {props.lifeCounter}
            </View>
          )}
          <View style={styles.bottom}>
            <GHPressable
              onPress={() => setMode('cmd')}
              disabled={isDead}
              style={[styles.chip, isDead && styles.dim]}
              accessibilityRole="button"
              accessibilityLabel={t('trackerPlus.cmdTitle')}
            >
              <Text style={[styles.chipText, cmdDamageTotal >= 21 && styles.alert]} numberOfLines={1}>
                ⚔ {cmdDamageTotal}<Text style={styles.chipOf}>/21</Text>
              </Text>
            </GHPressable>
            <GHPressable
              onPress={() => setMode('poison')}
              disabled={isDead}
              style={[styles.chip, isDead && styles.dim]}
              accessibilityRole="button"
              accessibilityLabel={t('tracker.poison')}
            >
              <Text style={[styles.chipText, poisonCount >= 10 && styles.alert]} numberOfLines={1}>☣ {poisonCount}</Text>
            </GHPressable>
            {nameOnTop ? <View style={styles.spacer} /> : name}
            {isDead ? (
              <GHPressable
                onPress={props.onRevive}
                style={[styles.chip, styles.deadChip]}
                accessibilityRole="button"
                accessibilityLabel={t('tracker.reviveLabel', { name: playerName })}
              >
                <Text style={[styles.chipText, styles.alert]} numberOfLines={1}>☠ {t('trackerPlus.out')}</Text>
                <Text style={styles.reviveText} numberOfLines={1}>{t('tracker.tapToRevive')}</Text>
              </GHPressable>
            ) : (
              <GHPressable
                onPress={props.onMarkDead}
                style={styles.chip}
                accessibilityRole="button"
                accessibilityLabel={t('tracker.dead')}
              >
                <Text style={styles.chipText}>☠</Text>
              </GHPressable>
            )}
          </View>
        </>
      )}
    </View>
  );
}

const createStyles = (t: AppTheme) => ({
  frame: { flex: 1, padding: spacing[2], overflow: 'hidden' as const },
  fill: { position: 'absolute' as const, top: 0, left: 0, right: 0, bottom: 0 },
  art: { width: '100%' as const, height: '100%' as const, opacity: 0.5 },
  artDead: { opacity: 0.15 },
  scrim: { backgroundColor: 'rgba(0,0,0,0.28)' },
  overlay: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    margin: -spacing[2],
    padding: spacing[2],
    backgroundColor: t.colors.background.elevated + 'e6',
  },
  killedBy: { flex: 1, minHeight: 0, paddingVertical: 4 },
  life: { flex: 1, minHeight: 0 },
  signs: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingHorizontal: '10%' as const,
  },
  sign: { color: t.colors.text.secondary, fontSize: 30, opacity: 0.8 },
  nameTop: {
    height: 30,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: spacing[2],
    paddingHorizontal: 48,
  },
  nameRow: {
    flex: 1,
    minWidth: 0,
    height: 44,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 6,
  },
  name: {
    flexShrink: 1,
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-md'],
    fontWeight: t.typography.weight.semibold,
  },
  badge: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4, backgroundColor: t.colors.accent.primary },
  badgeText: {
    color: t.colors.accent.onPrimary,
    fontSize: t.typography.size.label,
    fontWeight: t.typography.weight.semibold,
  },
  bottom: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6 },
  spacer: { flex: 1 },
  chip: {
    minWidth: 44,
    height: 44,
    paddingHorizontal: 9,
    borderRadius: 8,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: t.colors.background.primary + 'b3',
  },
  deadChip: { backgroundColor: 'transparent' },
  reviveText: { color: t.colors.accent.primary, fontSize: t.typography.size.label, fontWeight: t.typography.weight.semibold },
  chipText: {
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.body,
    fontSize: t.typography.size['body-sm'],
    fontWeight: t.typography.weight.semibold,
    fontVariant: ['tabular-nums' as const],
  },
  chipOf: { color: t.colors.text.secondary, fontWeight: t.typography.weight.regular },
  alert: { color: t.colors.status.error },
  dim: { opacity: 0.45 },
});
