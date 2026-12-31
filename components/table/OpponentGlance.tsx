/**
 * Three or four players: the opponents who are not drawn large, small beside the one who is. Each with their creatures
 * as little pictures (attackers first, then untapped, then the largest), how many are untapped (the shield) and their lands. A tap
 * makes that board the large one. Nothing here that isn't on the table for everyone to see.
 */
import { memo, useRef } from 'react';
import { Feather } from '@expo/vector-icons';
import { Pressable, Text, View } from 'react-native';

import type { CardDef, CardInstance, TableState } from '@/game';
import { shownDef } from '@/game/faceDown';
import { laneOf } from '@/game/layout';
import { tokenGroups } from '@/game/tokenGroups';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { RulesOverlay } from '@/rules/state/overlay';

import { CardBack, CARD_RATIO, drawnAlike, faceOf } from './BoardCard';
import { CardPicture } from './CardPicture';
import { usePictureGone } from './laneHold';
import { Z } from './layers';
import { type HeldBoards, type HeldRows, stillHeld, useHeld } from './rowHold';
import { ptBox, ptText, type PtView } from './pt';
import { tableStyles, useTableColors } from './Sheet';
import { useFolded } from './stageClock';
import { turnMarks } from './turnMarks';
import { tw } from './words';

const GAP = 6;
const PAD = 5;
const NAME_H = 15;
const FOOT_H = 14;

export interface GlanceCard { iid: string; count: number; tapped: boolean; attacking: boolean; power: number; /** Nobody: the place of one that left, kept while the live show tells it. */ gap?: boolean }

/** What a small board says. */
export function glanceOf(state: TableState, seat: number, look: { ptFor?: (iid: string) => PtView | null; isCreature?: (iid: string) => boolean; /** Who fights in the combat lane: before all others, so "+N" never hides them. */ first?: ReadonlySet<string> | null; /** The rows hold still (rowHold.ts): the order they had, with the places of those that left. */ kept?: HeldRows | null } = {}) {
  const field = state.players[seat].zones.battlefield.filter((id) => state.cards[id]);
  const combat = (state.rules as { overlay?: RulesOverlay } | undefined)?.overlay?.combat;
  const attacking = new Set((combat?.attackers ?? []).map((a) => a.iid));
  const lane = (id: string) => laneOf(shownDef(state, state.cards[id]), state.cards[id].faceIndex ?? 0, state.cards[id].faceDown);
  const creature = (id: string) => lane(id) === 'creature' || !!look.isCreature?.(id);
  const groups = tokenGroups(state, seat);
  const covered = new Set([...groups.values()].flatMap((g) => g.slice(1)));
  const mine = field.filter(creature);
  const cards: GlanceCard[] = mine.filter((id) => !covered.has(id)).map((iid) => ({
    iid, count: groups.get(iid)?.length ?? 1, tapped: !!state.cards[iid].tapped, attacking: attacking.has(iid), power: Number(look.ptFor?.(iid)?.power ?? 0) || 0,
  }));
  const first = (c: GlanceCard) => Number(!!look.first?.size && (groups.get(c.iid) ?? [c.iid]).some((x) => look.first!.has(x)));
  cards.sort((a, b) => first(b) - first(a) || Number(b.attacking) - Number(a.attacking) || Number(a.tapped) - Number(b.tapped) || b.power - a.power);
  if (look.kept) {
    const { ids, order } = look.kept, at = new Map(order.map((id, i) => [id, i])), here = new Set(cards.map((c) => c.iid));
    for (const iid of ids) if (at.has(iid) && !here.has(iid)) cards.push({ iid, count: 0, tapped: false, attacking: false, power: 0, gap: true });
    cards.sort((a, b) => (at.get(a.iid) ?? order.length) - (at.get(b.iid) ?? order.length));
  }
  const lands = field.filter((id) => lane(id) === 'land');
  const up = (ids: string[]) => ids.filter((id) => !state.cards[id].tapped).length;
  return { cards, untapped: up(mine), creatures: mine.length, lands: lands.length, landsUp: up(lands), attacked: (combat?.attackers ?? []).some((a) => a.defender === seat) };
}

/** How many pictures fit, and in how many lines; `foot`: there is room for the counts under them. */
export function glanceFit(width: number, height: number, tile: number): { perLine: number; lines: number; foot: boolean } {
  const tileH = Math.round(tile * TILE_RATIO);
  const perLine = Math.max(1, Math.floor((width - PAD * 2 + 3) / (tile + 3)));
  const linesIn = (h: number) => Math.max(0, Math.floor((h - NAME_H - PAD * 2 + 3) / (tileH + 3)));
  // The counts go under the pictures when both fit; with no room for a picture they stand alone.
  const foot = linesIn(height - FOOT_H) > 0 || (!linesIn(height) && height >= NAME_H + FOOT_H + 6);
  return { perLine, lines: linesIn(foot ? height - FOOT_H : height), foot };
}
const TILE_RATIO = 1.1;

/** Which of a small board's pictures are drawn, and how many are only counted. */
function drawnOf(g: ReturnType<typeof glanceOf>, fit: { perLine: number; lines: number }) {
  const room = fit.perLine * fit.lines;
  return g.cards.length > room ? g.cards.slice(0, Math.max(0, room - 1)) : g.cards;
}
const eachOf = (height: number, n: number) => Math.max(16, (height - GAP * (n - 1)) / Math.max(1, n));

/** Where the small boards and their pictures are, from the column's top left corner: what the live show (BoardShow.tsx) points at. */
export function glanceSpots(state: TableState, seats: number[], size: { width: number; height: number; tile: number }, look: Parameters<typeof glanceOf>[2] = {}, held?: HeldBoards) {
  const each = eachOf(size.height, seats.length), fit = glanceFit(size.width, each, size.tile), tileH = Math.round(size.tile * TILE_RATIO);
  const cards = new Map<string, { x: number; y: number; width: number; height: number }>();
  const boards = new Map<number, { x: number; y: number; width: number; height: number }>();
  seats.forEach((seat, k) => {
    const y = k * (each + GAP);
    boards.set(seat, { x: 0, y, width: size.width, height: each });
    if (fit.lines < 1) return;
    const groups = tokenGroups(state, seat);
    const h = held?.get(seat);
    drawnOf(glanceOf(state, seat, stillHeld(state, h) ? { ...look, kept: h } : look), fit).forEach((c, i) => {
      if (c.gap) return;
      const at = { x: PAD + (i % fit.perLine) * (size.tile + 3), y: y + 4 + NAME_H + Math.floor(i / fit.perLine) * (tileH + 3), width: size.tile, height: tileH };
      for (const iid of [c.iid, ...(groups.get(c.iid) ?? [])]) cards.set(iid, at);
    });
  });
  return { cards, boards };
}

export const OpponentGlance = memo(function OpponentGlance({ state, seats, width, height, top, tile, ptFor, isCreature, choices, fighting: fighters, held, onShow }: {
  /** Those whose pictures hold still while the live show tells what left them. */
  held?: HeldBoards;
  state: TableState;
  seats: number[];
  width: number;
  /** The room under `top`. */
  height: number;
  top: number;
  /** A picture's width. */
  tile: number;
  ptFor?: (iid: string) => PtView | null;
  isCreature?: (iid: string) => boolean;
  /** What a question lets you pick: the small boards that have some are ringed. */
  choices?: Set<string> | null;
  /** Whoever fights in the combat lane: first in their row, and with a gold edge while the lane is folded. */
  fighting?: ReadonlySet<string>;
  onShow: (seat: number) => void;
}) {
  const styles = useThemedStyles(createStyles);
  // (Heard from the fold itself: the table around it may be standing still, for damage that has just arrived.)
  const fighting = useFolded() ? fighters : undefined;
  const holds = useHeld(state, held, seats).split(',');
  const each = eachOf(height, seats.length);
  const fit = glanceFit(width, each, tile);
  const { turn, acting } = turnMarks(state);
  /** The pictures as they were last drawn. */
  const tiles = useRef(new Map<string, Omit<TileProps, 'of'>>()), now: typeof tiles.current = new Map();
  const column = (
    <View style={[styles.column, { width, top }]} pointerEvents="box-none" testID="glance">
      {seats.map((seat) => {
        const p = state.players[seat];
        const kept = holds.includes(String(seat)) ? held!.get(seat) : null, g = glanceOf(state, seat, { ptFor, isCreature, first: fighters, kept });
        const drawn = drawnOf(g, fit);
        const more = g.cards.slice(drawn.length).reduce((n, c) => n + c.count, 0);
        const pick = choices ? p.zones.battlefield.filter((id) => choices.has(id)).length : 0;
        const words = [tw('split.glance', { name: p.name, up: g.untapped, creatures: g.creatures, landsUp: g.landsUp, lands: g.lands }), acting === seat ? tw('label.toAct', { name: p.name }) : '', g.attacked ? tw('split.attacked') : '', pick ? tw('split.toPick', { n: pick }) : ''].filter(Boolean).join('. ');
        return (
          <Pressable key={seat} onPress={() => onShow(seat)} accessibilityRole="button" accessibilityLabel={words} accessibilityHint={tw('split.showLarge')} testID={`glance-${seat}`}
            style={({ pressed }) => [styles.board, { height: each }, each < 22 && styles.boardThin, turn === seat && styles.active, acting === seat && styles.acting, g.attacked && styles.attacked, pick > 0 && styles.pick, p.lost && styles.lost, pressed && styles.pressed]}>
            <View style={styles.head}>
              <Text style={styles.name} numberOfLines={1} maxFontSizeMultiplier={1.2}>{p.name}</Text>
              {pick ? null : <Feather name="shield" size={10} color={styles.up.color} />}
              {pick ? null : <Text style={styles.up} maxFontSizeMultiplier={1.2}>{g.untapped}</Text>}
              {pick ? <Text style={styles.toPick} maxFontSizeMultiplier={1.2}>{pick}</Text> : null}
            </View>
            {fit.lines > 0 ? (
              <View style={styles.tiles}>
                {drawn.map((c) => {
                  // (What just left it is drawn as it was last, until the show's copy covers it; then its empty place.)
                  const was = c.gap && kept?.ghosts.includes(c.iid) ? tiles.current.get(c.iid) : undefined;
                  if (c.gap && !was) return <View key={c.iid} style={{ width: tile, height: Math.round(tile * TILE_RATIO) }} testID={`gap-${c.iid}`} />;
                  const drawnAs = was ?? { def: shownDef(state, state.cards[c.iid]), on: state.cards[c.iid], card: c, width: tile, pt: ptFor?.(c.iid) ?? null, fights: !!fighting?.size && (tokenGroups(state, seat).get(c.iid) ?? [c.iid]).some((x) => fighting.has(x)) };
                  now.set(c.iid, drawnAs);
                  return <Tile key={c.iid} {...drawnAs} of={was && state} />;
                })}
                {more ? <View style={[styles.more, { height: Math.round(tile * TILE_RATIO) }]}><Text style={styles.moreText} maxFontSizeMultiplier={1.2}>{`+${more}`}</Text></View> : null}
              </View>
            ) : null}
            {fit.foot ? <Text style={styles.foot} numberOfLines={1} maxFontSizeMultiplier={1.1}>{tw('split.foot', { landsUp: g.landsUp, lands: g.lands })}</Text> : null}
          </Pressable>
        );
      })}
    </View>
  );
  tiles.current = now;
  return column;
});

/** A creature as the middle of its picture, its size on it; turned a little when it is tapped. */
interface TileProps { def: CardDef | undefined; on: CardInstance; card: GlanceCard; width: number; pt: PtView | null; /** In the fight, with the lane folded: a gold edge, under its number. */ fights?: boolean; /** It is gone from this table. */ of?: TableState }
const Tile = memo(function Tile({ def, on: c, card, width, pt, fights, of }: TileProps) {
  const gone = usePictureGone(of, of && card.iid);
  const T = useTableColors(), styles = useThemedStyles(createStyles);
  const face = faceOf(def, c.faceIndex ?? 0);
  const uri = c.faceDown ? null : face.imageSmall ?? face.imageNormal;
  const height = Math.round(width * TILE_RATIO);
  const w = width * 1.28;
  const box = pt && ptBox(T, pt);
  const words = () => <Text style={styles.tileName} numberOfLines={3}>{face.name}</Text>;
  return (
    <View style={[styles.tile, { width, height }, card.tapped && !card.attacking && styles.tapped, card.attacking && styles.attacking, fights && styles.fights, gone && styles.gone]} testID={fights ? `fight-edge-${card.iid}` : `tile-${card.iid}`}>
      {c.faceDown ? <CardBack width={width} /> : uri
        ? <CardPicture small={face.imageSmall} normal={face.imageNormal} style={{ width: w, height: w * CARD_RATIO, marginLeft: -width * 0.14, marginTop: -width * 0.24 }} words={words} />
        : words()}
      {pt ? <Text style={[styles.pt, box, box && styles.ptOn]} maxFontSizeMultiplier={1}>{ptText(pt)}</Text> : null}
      {card.count > 1 ? <Text style={styles.count} maxFontSizeMultiplier={1}>{`×${card.count}`}</Text> : null}
    </View>
  );
}, drawnAlike);

const createStyles = tableStyles((T) => ({
  column: { position: 'absolute' as const, right: 6, gap: GAP, zIndex: Z.glance },
  board: { borderRadius: 8, borderWidth: 1, borderColor: T.line, backgroundColor: T.panel, paddingHorizontal: PAD - 1, paddingVertical: 2, overflow: 'hidden' as const },
  boardThin: { paddingVertical: 0 },
  active: { borderColor: T.turn },
  acting: { borderColor: T.priority },
  attacked: { borderColor: T.danger, borderWidth: 2 },
  pick: { borderColor: T.accent, borderWidth: 2 },
  lost: { opacity: 0.4 },
  pressed: { opacity: 0.6 },
  head: { flexDirection: 'row' as const, alignItems: 'center' as const, height: NAME_H },
  name: { flex: 1, fontFamily: T.fontMedium, color: T.text, fontSize: 11, lineHeight: 14 },
  up: { fontFamily: T.fontMedium, color: T.muted, fontSize: 11, lineHeight: 14, marginLeft: 2 },
  toPick: { fontFamily: T.fontMedium, color: T.onAccent, backgroundColor: T.accent, fontSize: 10, lineHeight: 13, minWidth: 14, textAlign: 'center' as const, paddingHorizontal: 3, borderRadius: 7, overflow: 'hidden' as const },
  tiles: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 3, marginTop: 1, flex: 1, alignContent: 'flex-start' as const },
  tile: { borderRadius: 3, overflow: 'hidden' as const, backgroundColor: T.raised },
  gone: { opacity: 0 },
  tapped: { opacity: 0.5, transform: [{ rotate: '9deg' as const }] },
  attacking: { borderWidth: 1.5, borderColor: T.danger },
  fights: { borderWidth: 1.5, borderColor: T.accent },
  tileName: { fontFamily: T.font, color: T.text, fontSize: 6, padding: 1 },
  pt: { position: 'absolute' as const, right: 0, bottom: 0, fontFamily: T.fontNumber, color: T.text, backgroundColor: T.panel, fontSize: 9, lineHeight: 11, paddingHorizontal: 2, borderTopLeftRadius: 3, overflow: 'hidden' as const },
  ptOn: { color: T.onAccent },
  count: { position: 'absolute' as const, right: 0, top: 0, fontFamily: T.fontMedium, color: T.onAccent, backgroundColor: T.accent, fontSize: 8, lineHeight: 10, paddingHorizontal: 2, borderBottomLeftRadius: 3, overflow: 'hidden' as const },
  more: { justifyContent: 'center' as const, paddingHorizontal: 2 },
  moreText: { fontFamily: T.fontMedium, color: T.muted, fontSize: 11 },
  foot: { fontFamily: T.font, color: T.muted, fontSize: 10, lineHeight: FOOT_H - 1 },
}));
