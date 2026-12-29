/**
 * Virtual table — the open hand. Big cards held in a fan, floating over the bottom of the table:
 * the board stays where it was and stays in view above them (Gabo: "most of the time people want
 * to look at the board while also looking at their hand"). Each card overlaps the next so you see
 * its left edge (name and art), lands first, then by mana value (handOrder.ts); swipe sideways to go through them, tap one to lift it, drag one
 * upward to play it onto the table.
 *
 * No panel and no buttons of its own: the lifted card's Cast / Discard / More sit in the bottom bar,
 * and the hand strip under the table (now one line, "Hand · 7") closes it.
 */
import { useCallback, useEffect } from 'react';
import { Text, useWindowDimensions, View } from 'react-native';

import type { TableState } from '@/game';
import { shownDef } from '@/game/faceDown';
import { useThemedStyles } from '@/hooks/useThemedStyles';

import { BoardCard, CARD_RATIO, faceOf } from './BoardCard';
import { castFromHand } from './castFromHand';
import { DraggableCard, useDrag } from './DragLayer';
import { useHandOrder } from './handOrder';
import { HandTrack, useHandScroll } from './HandTrack';
import { tableStyles } from './Sheet';
import { fanCardWidth, liftScale, openingCardWidth } from './tableLayout';
import { Z } from './layers';
import { Foot, type Lift, useFoot } from './foot';
import { useOutside } from './outside';
import { tw } from './words';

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
  /** How far the event line lifts it (foot.ts). */
  lift?: Lift;
  state: TableState;
  seat: number;
  selected: string | null;
  /** Mulligan, choosing cards for the bottom: taps pick instead. */
  picks: string[] | null;
  /** Nothing can be played (mulligan). */
  locked: boolean;
  /** A tap on the table beside it closes it (not while the opening hand is being decided). */
  onClose?: () => void;
  onSelect: (iid: string | null) => void;
  onPick: (iid: string) => void;
  onMore: (iid: string) => void;
  /** The width the fan has (the table's); the screen's by default. */
  width?: number;
  /** Landscape: the cards follow the screen's height a little more. */
  wide?: boolean;
  /** Deciding to keep: the table behind is empty, so the cards come as big as this height allows, to be read. */
  bigIn?: number;
  /** A question or sheet is up: the lifted card goes back to the size of the others (it would cover them). */
  rest?: boolean;
  /**
   * Cards this player may play from elsewhere right now (another player's exile, an impulse draw): a separate group
   * after the hand, each with its tag ("Ana's · this turn"). Lifted, cast and dragged like a hand card.
   */
  others?: { iid: string; tag: string }[];
  /** Cards a "can't cast" rule stops now (castBarred.ts): drawn dimmed; lifted, the reason shows under the card. */
  barred?: Map<string, string>;
}

export { fanCardWidth };
const SAID_ACTIONS = [{ name: 'activate' }, { name: 'longpress' }];
const HAND_RULE = { keepOnCard: true, tableOnly: true };

export function HandFan({ state, seat, selected, picks, locked, onClose, onSelect, onPick, onMore, width, wide = false, bigIn, rest = false, others = [], barred, lift }: Props) {
  const foot = useFoot(lift);
  const styles = useThemedStyles(createStyles);
  const { width: winW, height: screenH } = useWindowDimensions();
  const screenW = width ?? winW;
  const outside = useOutside('hand', !!onClose, () => onClose?.(), HAND_RULE);
  const { registerZone, measureZone } = useDrag();
  const zoneRef = useCallback((v: View | null) => registerZone('hand', v), [registerZone]);
  const onLayout = useCallback(() => measureZone('hand'), [measureZone]);

  const handIds = useHandOrder(state, seat, selected);
  // While choosing for the mulligan, only the hand.
  const extra0 = picks || locked ? [] : others.filter((o) => state.cards[o.iid] && !handIds.includes(o.iid));
  const ids = [...handIds, ...extra0.map((o) => o.iid)];
  const tags = new Map(extra0.map((o) => [o.iid, o.tag]));
  const tablet = Math.min(winW, screenH) >= 600;
  const usual = fanCardWidth(screenW, screenH, wide, tablet);
  const cardW = bigIn ? openingCardWidth(usual, screenW, bigIn) : usual;
  const cardH = cardW * CARD_RATIO;
  // The lifted card is drawn bigger on a tablet, growing upward from where it sits; the fan makes room above.
  const sel0 = selected && ids.includes(selected) ? selected : null;
  const scale = sel0 && !rest && !bigIn ? liftScale(tablet) : 1;
  const bigW = Math.round(cardW * scale);
  const extra = Math.round(cardW * CARD_RATIO * (scale - 1));
  const step = Math.round(cardW * SHOW);
  // The group of cards from elsewhere starts a little apart from the hand.
  const gap = extra0.length && handIds.length ? Math.round(cardW * 0.6) : 0;
  const xOf = (i: number) => i * step + (i >= handIds.length ? gap : 0);
  const fanW = cardW + Math.max(0, ids.length - 1) * step + gap;
  // A hand narrower than the table sits in the middle; a wider one scrolls from a small margin.
  const pad = Math.max(10, (screenW - fanW) / 2);
  const contentW = pad * 2 + fanW;
  const mid = (ids.length - 1) / 2;

  // The hand scrolls by its own gestures, not a scroll view (HandTrack.tsx, dragIntent.ts handStart).
  const trackW = Math.max(contentW, screenW);
  const hand = useHandScroll(trackW, screenW);
  const handScroll = hand.scroll;

  // Bring the lifted card into view.
  const index = selected ? ids.indexOf(selected) : -1;
  const { scrollTo } = hand;
  useEffect(() => {
    if (index < 0) return;
    scrollTo(pad + index * step + (index >= handIds.length ? gap : 0) - (screenW - cardW) / 2);
  }, [index, step, screenW, cardW, pad, scrollTo, gap, handIds.length]);

  const onTap = useCallback(
    (iid: string) => {
      if (picks) onPick(iid);
      else onSelect(iid === selected ? null : iid);
    },
    [picks, onPick, onSelect, selected],
  );

  const sel = selected && ids.includes(selected) ? selected : null;
  const casting = castFromHand(state, seat);
  /** "Heal, on the stack": its name, and what is written over it. */
  const saidOf = (id: string) => [faceOf(shownDef(state, state.cards[id]), state.cards[id].faceIndex ?? 0).name, casting.has(id) ? tw('sr.onStack') : null, tags.get(id), picks ? null : barred?.get(id)].filter(Boolean).join(', ');

  return (
    <Foot ref={zoneRef as never} onLayout={onLayout} style={[styles.wrap, foot]} pointerEvents="box-none" testID="hand-fan" {...outside}>
      <HandTrack hand={hand} width={screenW} trackWidth={trackW} height={extra + LIFT + cardH + MAX_ARC + 6}>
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
                  left: pad + xOf(i) - (lifted ? (bigW - cardW) / 2 : 0),
                  top: arc + (lifted ? 0 : extra),
                  zIndex: lifted ? 1000 : i,
                  transform: [{ rotate: `${tilt}deg` }],
                },
              ]}
            >
              <DraggableCard iid={id} width={cardW * 0.7} onTap={onTap} onLongPress={onMore} draggable={!locked} handScroll={handScroll}>
                {/* Read out as one card, as on the battlefield: its picture has no name in it. */}
                <View accessible accessibilityRole="button" accessibilityLabel={saidOf(id)} accessibilityState={{ selected: lifted || picked }}
                  accessibilityActions={SAID_ACTIONS} onAccessibilityAction={(e) => (e.nativeEvent.actionName === 'longpress' ? onMore(id) : onTap(id))}>
                <BoardCard def={shownDef(state, state.cards[id])} card={state.cards[id]} width={lifted ? bigW : cardW} peek large selected={lifted || picked} dimmed={!picks && (casting.has(id) || barred?.has(id))} />
                {lifted && !picks && barred?.has(id) ? <View style={styles.barred} pointerEvents="none" testID={`hand-barred-${id}`}><Text style={styles.barredText} numberOfLines={4}>{barred.get(id)}</Text></View> : null}
                {casting.has(id) ? <View style={styles.onStack} pointerEvents="none" testID={`hand-on-stack-${id}`}><Text style={styles.onStackText} numberOfLines={2}>{tw('sr.onStack')}</Text></View> : null}
                {tags.has(id) ? <View style={styles.elsewhere} pointerEvents="none" testID={`hand-elsewhere-${id}`}><Text style={styles.elsewhereText} numberOfLines={2}>{tags.get(id)}</Text></View> : null}
                </View>
              </DraggableCard>
            </View>
          );
        })}
      </HandTrack>
    </Foot>
  );
}

const createStyles = tableStyles((T) => ({
  // Over the bottom of the table: no background, so the board shows around and above the cards.
  wrap: { position: 'absolute' as const, left: 0, right: 0, bottom: 0, zIndex: Z.handFan },
  slot: { position: 'absolute' as const },
  // A card from elsewhere: a gold tag over its top edge (whose it is, until when).
  elsewhere: { position: 'absolute' as const, left: 4, right: 4, top: 4, paddingHorizontal: 4, paddingVertical: 2, borderRadius: 6, backgroundColor: T.accent },
  elsewhereText: { fontFamily: T.fontMedium, color: T.onAccent, fontSize: 10, textAlign: 'center' as const },
  // Being cast: still in the hand until it resolves.
  onStack: { position: 'absolute' as const, left: 4, right: 4, top: 4, paddingHorizontal: 4, paddingVertical: 2, borderRadius: 6, backgroundColor: T.priority },
  onStackText: { fontFamily: T.fontMedium, color: T.onPriority, fontSize: 11, textAlign: 'center' as const },
  // A card a "can't cast" rule stops: why, over its lower half (the card itself is dimmed).
  barred: { position: 'absolute' as const, left: 4, right: 4, bottom: 6, paddingHorizontal: 6, paddingVertical: 4, borderRadius: 6, backgroundColor: T.raised, borderWidth: 1, borderColor: T.danger },
  barredText: { fontFamily: T.fontMedium, color: T.text, fontSize: 11, textAlign: 'center' as const },
}));
