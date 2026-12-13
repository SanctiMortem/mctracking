/**
 * Virtual table — the open hand. Big cards held in a fan, floating over the bottom of the table:
 * the board stays where it was and stays in view above them (Gabo: "most of the time people want
 * to look at the board while also looking at their hand"). Each card overlaps the next so you see
 * its left edge (name and art); swipe sideways to go through them, tap one to lift it, drag one
 * upward to play it onto the table.
 *
 * No panel and no buttons of its own: the lifted card's Cast / Discard / More sit in the bottom bar,
 * and the hand strip under the table (now one line, "Hand · 7") closes it.
 */
import { useCallback, useEffect, useRef } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';

import type { TableState } from '@/game';
import { shownDef } from '@/game/faceDown';
import { useThemedStyles } from '@/hooks/useThemedStyles';

import { BoardCard, CARD_RATIO } from './BoardCard';
import { DraggableCard, useDrag } from './DragLayer';
import { tableStyles } from './Sheet';
import { fanCardWidth, liftScale } from './tableLayout';
import { Z } from './layers';

/** How much of each covered card shows. */
const SHOW = 0.46;
/** Fan: degrees per card away from the middle, capped. */
const TILT = 2.2;
const MAX_TILT = 9;
/** How far the lifted card stands above the others. */
const LIFT = 12;
/** How far the fan's ends drop below the middle card at most. */
const MAX_ARC = 8;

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
  onMore: (iid: string) => void;
  /** The width the fan has (the table's); the screen's by default. */
  width?: number;
  /** Landscape: the cards follow the screen's height a little more. */
  wide?: boolean;
  /** A question or sheet is up: the lifted card goes back to the size of the others (it would cover them). */
  rest?: boolean;
}

export { fanCardWidth };

export function HandFan({ state, seat, selected, picks, locked, onSelect, onPick, onMore, width, wide = false, rest = false }: Props) {
  const styles = useThemedStyles(createStyles);
  const { width: winW, height: screenH } = useWindowDimensions();
  const screenW = width ?? winW;
  const { registerZone, measureZone } = useDrag();
  const zoneRef = useCallback((v: View | null) => registerZone('hand', v), [registerZone]);
  const onLayout = useCallback(() => measureZone('hand'), [measureZone]);

  const ids = state.players[seat]?.zones.hand ?? [];
  const tablet = Math.min(winW, screenH) >= 600;
  const cardW = fanCardWidth(screenW, screenH, wide, tablet);
  const cardH = cardW * CARD_RATIO;
  // The lifted card is drawn bigger on a tablet, growing upward from where it sits; the fan makes room above.
  const sel0 = selected && ids.includes(selected) ? selected : null;
  const scale = sel0 && !rest ? liftScale(tablet) : 1;
  const bigW = Math.round(cardW * scale);
  const extra = Math.round(cardW * CARD_RATIO * (scale - 1));
  const step = Math.round(cardW * SHOW);
  const fanW = cardW + Math.max(0, ids.length - 1) * step;
  // A hand narrower than the table sits in the middle; a wider one scrolls from a small margin.
  const pad = Math.max(10, (screenW - fanW) / 2);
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
  }, [index, step, screenW, cardW, pad]);

  const onTap = useCallback(
    (iid: string) => {
      if (picks) onPick(iid);
      else onSelect(iid === selected ? null : iid);
    },
    [picks, onPick, onSelect, selected],
  );

  const sel = selected && ids.includes(selected) ? selected : null;

  return (
    <View ref={zoneRef} onLayout={onLayout} style={styles.wrap} pointerEvents="box-none" testID="hand-fan">
      <ScrollView
        ref={scroll}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ width: Math.max(contentW, screenW), height: extra + LIFT + cardH + MAX_ARC + 6 }}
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
                  // The bigger lifted card stays centred on its slot.
                  left: pad + i * step - (lifted ? (bigW - cardW) / 2 : 0),
                  top: arc + (lifted ? 0 : extra),
                  zIndex: lifted ? 1000 : i,
                  transform: [{ rotate: `${tilt}deg` }],
                },
              ]}
            >
              <DraggableCard iid={id} width={cardW * 0.7} onTap={onTap} onLongPress={onMore} draggable={!locked} dragUpOnly>
                <BoardCard def={shownDef(state, state.cards[id])} card={state.cards[id]} width={lifted ? bigW : cardW} peek large selected={lifted || picked} />
              </DraggableCard>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const createStyles = tableStyles(() => ({
  // Over the bottom of the table: no background, so the board shows around and above the cards.
  wrap: { position: 'absolute' as const, left: 0, right: 0, bottom: 0, zIndex: Z.handFan },
  slot: { position: 'absolute' as const },
}));
