/**
 * CommanderDamagePanel — overlay content for commander damage.
 *
 * Every enemy commander with 44-point − and +, its running total, what the
 * hit does to life, and Done. The overlay chrome is the player's frame.
 *
 * Per-hit entry (CMDR-001): every counter starts at 0 each time the panel
 * opens and + / − set only the damage from THIS hit. Going below 0 corrects a
 * past total (never past 0) and gives the life back. Nothing is applied while
 * the panel is open; when it closes (unmounts) each non-zero hit is handed to
 * `onDelta` once, so it reaches the log as a single commander_damage event.
 *
 * Partners get two separate rows (BR-TRACK-03).
 *
 * TRACK-005 (EPIC-03)
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { GHPressable } from '@/components/ui/GHPressable';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

import { CommanderDamageRow } from './CommanderDamageRow';
import { useOverlayClose } from './frameOverlay';

const FOOTER = 38;
const GAP = 4;

interface EnemyCommander {
  id: string;
  name: string;
}

interface CommanderDamagePanelProps {
  /** Current commander_damage JSONB from participation: { [commander_id]: number } */
  commanderDamage: Record<string, number>;
  /** List of all enemy commanders visible to this player (partners as separate entries). */
  enemyCommanders: EnemyCommander[];
  participationId: string;
  /** This player's life, for "Also takes life". */
  lifeTotal: number;
  /** Called once per commander when the panel closes, with that hit's full amount. */
  onDelta: (participationId: string, commanderIdSource: string, delta: number) => void;
}

export function CommanderDamagePanel({
  commanderDamage,
  enemyCommanders,
  participationId,
  lifeTotal,
  onDelta,
}: CommanderDamagePanelProps) {
  const { t } = useTranslation();
  const close = useOverlayClose();
  const [height, setHeight] = useState(0);
  const styles = useThemedStyles(createStyles);

  // Damage entered for the hit in progress, per source commander.
  const [hits, setHits] = useState<Record<string, number>>({});

  // Refs so the unmount commit sees the latest values without re-subscribing.
  const hitsRef = useRef(hits);
  hitsRef.current = hits;
  const onDeltaRef = useRef(onDelta);
  onDeltaRef.current = onDelta;
  const participationIdRef = useRef(participationId);
  participationIdRef.current = participationId;

  const damageRef = useRef(commanderDamage);
  damageRef.current = commanderDamage;

  const adjustHit = useCallback((commanderId: string, delta: number) => {
    setHits((prev) => {
      const next = Math.max(-(damageRef.current[commanderId] ?? 0), (prev[commanderId] ?? 0) + delta);
      return { ...prev, [commanderId]: next };
    });
  }, []);

  // Commit on close: the panel only stays mounted while the overlay is open.
  useEffect(
    () => () => {
      for (const [commanderId, amount] of Object.entries(hitsRef.current)) {
        if (amount !== 0) onDeltaRef.current(participationIdRef.current, commanderId, amount);
      }
    },
    [],
  );

  if (enemyCommanders.length === 0) return null;

  const taken = Object.values(hits).reduce((a, b) => a + b, 0);
  // As tall as the frame allows, so a normal table needs no scrolling.
  const n = enemyCommanders.length;
  const rowHeight = Math.max(40, Math.min(48, Math.floor((height - FOOTER - GAP * n) / n)));

  return (
    <View style={styles.container} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
      <ScrollView style={styles.list} contentContainerStyle={styles.listContent} nestedScrollEnabled>
        {enemyCommanders.map((cmd) => (
          <CommanderDamageRow
            key={cmd.id}
            commanderName={cmd.name}
            commanderId={cmd.id}
            totalDamage={commanderDamage[cmd.id] ?? 0}
            hit={hits[cmd.id] ?? 0}
            height={rowHeight}
            onAdjust={adjustHit}
          />
        ))}
      </ScrollView>
      <View style={styles.footer}>
        <Text style={styles.life} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
          {taken === 0
            ? t('trackerPlus.cmdTitle')
            : t(taken > 0 ? 'trackerPlus.takesLife' : 'trackerPlus.givesLife', {
                before: lifeTotal,
                after: lifeTotal - taken,
              })}
        </Text>
        {close && (
          <GHPressable onPress={close} style={styles.done} accessibilityRole="button">
            <Text style={styles.doneText}>{t('trackerPlus.done')}</Text>
          </GHPressable>
        )}
      </View>
    </View>
  );
}

const createStyles = (t: AppTheme) => ({
  container: { flex: 1, width: '100%' as const, minHeight: 0 },
  list: { flex: 1, minHeight: 0 },
  listContent: { gap: GAP },
  footer: {
    height: FOOTER,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: spacing[2],
    paddingTop: GAP,
  },
  life: {
    flex: 1,
    color: t.colors.text.secondary,
    fontSize: t.typography.size.caption,
  },
  done: {
    height: FOOTER - GAP,
    paddingHorizontal: spacing[4],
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
