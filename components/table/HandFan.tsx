/**
 * Virtual table — the zoomed-in hand. Big cards held in a fan: each one
 * overlaps the next so you see its left edge (name and art), like cards in
 * your hand. Swipe sideways to go through them, tap one to lift it out whole
 * with its actions below, drag one upward to play it onto the table.
 *
 * The panel is only as tall as the cards: the lifted card sits at the top edge and the others a
 * few points lower (no band kept above them), the count and the close button share the row of
 * buttons under the cards, and a small hand sits in the middle. Nothing overlaps the step line.
 */
import { Feather } from '@expo/vector-icons';
import { useCallback, useEffect, useRef } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { TableState } from '@/game';
import { useThemedStyles } from '@/hooks/useThemedStyles';

import { BoardCard, CARD_RATIO } from './BoardCard';
import { DraggableCard, useDrag } from './DragLayer';
import { tableStyles, useTableColors } from './Sheet';

/** How much of each covered card shows. */
const SHOW = 0.46;
/** Fan: degrees per card away from the middle, capped. */
const TILT = 2.2;
const MAX_TILT = 9;
/** How far the lifted card stands above the others. */
const LIFT = 12;
/** How far the fan's ends drop below the middle card at most. */
const MAX_ARC = 8;
/** Space above the lifted card, inside the panel. */
const TOP = 4;

interface Props {
  state: TableState;
  seat: number;
  selected: string | null;
  /** Mulligan, choosing cards for the bottom: taps pick instead. */
  picks: string[] | null;
  /** Nothing can be played (mulligan). */
  locked: boolean;
  onSelect: (iid: string | null) => void;
  onPick: (iid: string) => void;
  onPlay: (iid: string) => void;
  /**
   * Rules engine on: the card's rules action ("Cast", "Play land") is the main button; putting it
   * onto the battlefield by hand moves into More. Null when the card has none (it's on the stack).
   */
  engineMain?: (iid: string) => EngineMain | null;
  onDiscard: (iid: string) => void;
  onMore: (iid: string) => void;
  onClose: () => void;
  /** Something sits under the open hand (the table's bottom bar) and keeps clear of the home bar itself. */
  bottomInset?: boolean;
  /** The width the panel has (the middle of the screen in landscape); the screen's by default. */
  width?: number;
}

export interface EngineMain { label: string; hint?: string; disabled?: string; onPress: () => void }

export function HandFan({ state, seat, selected, picks, locked, onSelect, onPick, onPlay, engineMain, onDiscard, onMore, onClose, bottomInset = true, width }: Props) {
  const T = useTableColors();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const { width: winW, height: screenH } = useWindowDimensions();
  const screenW = width ?? winW;
  const { registerZone, measureZone } = useDrag();
  const zoneRef = useCallback((v: View | null) => registerZone('hand', v), [registerZone]);
  const onLayout = useCallback(() => measureZone('hand'), [measureZone]);

  const ids = state.players[seat]?.zones.hand ?? [];
  // Big enough to read, small enough to leave the table visible.
  const cardW = Math.round(Math.min(210, screenW * 0.42, (screenH * 0.3) / CARD_RATIO));
  const cardH = cardW * CARD_RATIO;
  const step = Math.round(cardW * SHOW);
  const fanW = cardW + Math.max(0, ids.length - 1) * step;
  // A hand narrower than the panel sits in the middle; a wider one scrolls from a small margin.
  const pad = Math.max(12, (screenW - fanW) / 2);
  const contentW = pad * 2 + fanW;
  const mid = (ids.length - 1) / 2;

  // Bring the lifted card into view.
  const scroll = useRef<ScrollView>(null);
  const index = selected ? ids.indexOf(selected) : -1;
  useEffect(() => {
    if (index < 0) return;
    const x = pad + index * step - (screenW - cardW) / 2;
    const t = setTimeout(() => scroll.current?.scrollTo({ x: Math.max(0, x), animated: true }), 30);
    return () => clearTimeout(t);
  }, [index, step, screenW, cardW]);

  const onTap = useCallback(
    (iid: string) => {
      if (picks) onPick(iid);
      else onSelect(iid === selected ? null : iid);
    },
    [picks, onPick, onSelect, selected],
  );

  const sel = selected && ids.includes(selected) ? selected : null;
  const showActions = !picks && !locked && sel;

  return (
    <View ref={zoneRef} onLayout={onLayout} style={[styles.wrap, { paddingBottom: (bottomInset ? insets.bottom : 0) + 4 }]}>
      <ScrollView
        ref={scroll}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ width: Math.max(contentW, screenW), height: TOP + LIFT + cardH + MAX_ARC + 2 }}
      >
        {ids.map((id, i) => {
          const off = i - mid;
          const lifted = id === sel;
          const picked = !!picks?.includes(id);
          const tilt = lifted ? 0 : Math.max(-MAX_TILT, Math.min(MAX_TILT, off * TILT));
          const arc = lifted ? 0 : LIFT + Math.min(MAX_ARC, off * off * 0.6);
          return (
            <View
              key={id}
              style={[
                styles.slot,
                {
                  left: pad + i * step,
                  top: TOP + arc,
                  zIndex: lifted ? 1000 : i,
                  transform: [{ rotate: `${tilt}deg` }],
                },
              ]}
            >
              <DraggableCard iid={id} width={cardW * 0.7} onTap={onTap} onLongPress={onMore} draggable={!locked} dragUpOnly>
                <BoardCard def={state.defs[state.cards[id].defId]} card={state.cards[id]} width={cardW} peek large selected={lifted || picked} />
              </DraggableCard>
            </View>
          );
        })}
      </ScrollView>

      <View style={styles.row}>
        {showActions ? (
          <>
            {engineMain ? <EngineButton main={engineMain(sel!)} /> : <ActionButton icon="play" label="Play" primary onPress={() => onPlay(sel!)} />}
            <ActionButton icon="trash-2" label="Discard" onPress={() => onDiscard(sel!)} />
            <ActionButton icon="more-horizontal" label="More" onPress={() => onMore(sel!)} />
          </>
        ) : (
          <Text style={styles.hint} numberOfLines={2}>
            {picks ? 'Tap the cards to put on the bottom' : locked ? 'Keep or mulligan first' : 'Tap a card to lift it · drag it up onto the table to play it'}
          </Text>
        )}
        {/* The count, and back to the small hand. */}
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Make the hand small again" style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
          <Text style={styles.label}>{ids.length}</Text>
          <Feather name="chevron-down" size={20} color={T.text} />
        </Pressable>
      </View>
    </View>
  );
}

/** The rules action as the main button: "Cast", "Play land"; greyed with the reason when it can't be done now. */
function EngineButton({ main }: { main: EngineMain | null }) {
  const T = useTableColors();
  const styles = useThemedStyles(createStyles);
  if (!main) return null;
  const off = !!main.disabled;
  return (
    <Pressable onPress={main.onPress} disabled={off} accessibilityRole="button" accessibilityLabel={off ? `${main.label}: ${main.disabled}` : main.label} accessibilityState={{ disabled: off }} style={({ pressed }) => [styles.action, styles.actionPrimary, pressed && styles.pressed, off && styles.off]}>
      <Feather name="play" size={16} color={T.onAccent} />
      <Text style={[styles.actionText, styles.actionTextPrimary]} numberOfLines={1}>{main.label}</Text>
    </Pressable>
  );
}

function ActionButton({ icon, label, primary, onPress }: { icon: keyof typeof Feather.glyphMap; label: string; primary?: boolean; onPress: () => void }) {
  const T = useTableColors();
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.action, primary && styles.actionPrimary, pressed && styles.pressed]}>
      <Feather name={icon} size={16} color={primary ? T.onAccent : T.text} />
      <Text style={[styles.actionText, primary && styles.actionTextPrimary]}>{label}</Text>
    </Pressable>
  );
}

const createStyles = tableStyles((T) => ({
  wrap: { backgroundColor: T.panel, borderTopWidth: 1, borderTopColor: T.line, gap: 2 },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, paddingHorizontal: 10 },
  close: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'center' as const, gap: 2, minWidth: 56, minHeight: 44, borderRadius: 10, backgroundColor: T.raised },
  label: { fontFamily: T.fontMedium, color: T.muted, fontSize: 12 },
  slot: { position: 'absolute' as const },
  action: {
    flex: 1,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 6,
    minHeight: 44,
    borderRadius: 10,
    backgroundColor: T.raised,
  },
  actionPrimary: { backgroundColor: T.accent },
  actionText: { fontFamily: T.fontMedium, color: T.text, fontSize: 14 },
  actionTextPrimary: { color: T.onAccent },
  pressed: { opacity: 0.6 },
  off: { opacity: 0.4 },
  hint: { flex: 1, fontFamily: T.font, color: T.muted, fontSize: 12, textAlign: 'center' as const },
}));
