/**
 * The board as a list: every player's permanents in rows with their names, for large text, a screen reader, or a
 * crowded table. An option (the table's menu); it takes the place of the drawn table only, so a tap does the same as on
 * a card there: picks it for a question or combat, taps a land for mana, or opens it.
 */
import { memo, useEffect, useMemo, useRef } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import type { TableState, ZoneId } from '@/game';
import { faceDownName, shownDef } from '@/game/faceDown';
import { laneOf, type Lane } from '@/game/layout';
import { tokenGroups } from '@/game/tokenGroups';
import { useThemedStyles } from '@/hooks/useThemedStyles';

import type { KeywordIcon, TypeChip } from './cardIcons';
import { cardName, type CombatMark, combatMarks } from './combatMarks';
import { ComingUpPill } from './ComingUp';
import type { CreatureNow } from './creatureNow';
import { seesFace } from './linked';
import { ptBox, ptSaid, ptText, type PtView } from './pt';
import { tableStyles, useTableColors } from './Sheet';
import { turnLabelWords } from './TurnLabel';
import { tw } from './words';

const SEAT = 0;
const LANES: Lane[] = ['creature', 'other', 'land'];

export interface BoardRow { iid: string; /** The same card several times (tokens, basic lands): all of them. */ ids: string[]; name: string; lane: Lane; tapped: boolean; phased: boolean; words: string[] }

/** A face-down card this player may not look at stays "Face-down creature N", whatever this phone holds. */
const nameOf = (state: TableState, iid: string) => (seesFace(state, iid, SEAT) ? cardName(state, iid) : faceDownName(state, iid) ?? cardName(state, iid));

/** Lands that differ in nothing are one row, like identical tokens. */
function landKey(state: TableState, iid: string, hosts: Set<string>, creature?: CreatureNow | null): string | null {
  const c = state.cards[iid];
  if (c.isToken || c.attachedTo || hosts.has(iid) || c.faceDown || Object.values(c.counters).some(Boolean)) return null;
  return [c.defId, c.copyOf ?? '', c.faceIndex, c.tapped ? 1 : 0, creature?.key ?? ''].join('|');
}

export function boardRows(state: TableState, seat: number, look: { ptFor?: (iid: string) => PtView | null; kwFor?: (iid: string) => KeywordIcon[]; typesFor?: (iid: string) => TypeChip[]; sick?: Map<string, 'sick' | 'fresh'>; marks?: Map<string, CombatMark>; creatureFor?: (iid: string) => CreatureNow | null } = {}): BoardRow[] {
  const { zones } = state.players[seat];
  const phased = zones.phased ?? [];
  const ids = [...zones.battlefield, ...phased].filter((i) => state.cards[i]);
  const hosts = new Set(ids.flatMap((i) => (state.cards[i].attachedTo ? [state.cards[i].attachedTo!] : [])));
  const groups = new Map([...tokenGroups(state, seat), ...(phased.length ? tokenGroups(state, seat, 'phased') : [])]);
  const twins = new Set([...groups.values()].flatMap((g) => g.slice(1)));
  const lands = new Map<string, string[]>();
  const rows: BoardRow[] = [];
  for (const iid of ids) {
    if (twins.has(iid)) continue;
    const c = state.cards[iid];
    const lane = laneOf(shownDef(state, c), c.faceIndex, c.faceDown);
    const out = phased.includes(iid);
    let group = groups.get(iid) ?? [iid];
    const creature = lane === 'land' ? look.creatureFor?.(iid) ?? null : null;
    const k = lane === 'land' ? landKey(state, iid, hosts, creature) : null;
    if (k) {
      const at = `${out}|${k}`;
      const had = lands.get(at);
      if (had) { had.push(iid); continue; }
      lands.set(at, (group = [iid]));
    }
    const chips = look.typesFor?.(iid) ?? [];
    const words = [
      ...(out ? [tw('zone.phased')] : []),
      ...(creature ? [chips.find((x) => x.short)?.name ?? tw('creatureNow.creature', { pt: creature.pt }), ...(creature.canAttack ? [tw('creatureNow.canAttack')] : [])] : []),
      ...(look.sick?.get(iid) === 'sick' ? [tw('list.sick')] : []),
      ...Object.entries(c.counters).filter(([, n]) => n).map(([kind, n]) => tw('list.counters', { n, kind })),
      ...(look.kwFor?.(iid) ?? []).map((x) => x.name),
      ...chips.map((x) => x.name),
      ...(c.attachedTo && state.cards[c.attachedTo] ? [tw('list.on', { name: nameOf(state, c.attachedTo) })] : []),
    ];
    rows.push({ iid, ids: group, name: nameOf(state, iid), lane, tapped: !!c.tapped, phased: out, words: [...new Set(words)] });
  }
  return LANES.flatMap((lane) => rows.filter((r) => r.lane === lane));
}

interface Props {
  state: TableState;
  focused: string | null;
  /** What a question lets this phone pick, ringed. */
  choices?: Set<string> | null;
  /** Those of them picked so far: a pile says how many of it. */
  chosen?: Set<string>;
  /** Attackers or blockers being picked here. */
  picks?: Map<string, CombatMark>;
  /** What the coming combat damage kills. */
  dying?: Set<string>;
  /** The player looked at (a tap on their name): the list goes to them. */
  watching: number | null;
  ptFor?: (iid: string) => PtView | null;
  kwFor?: (iid: string) => KeywordIcon[];
  typesFor?: (iid: string) => TypeChip[];
  /** What a land that is a creature now is (creatureNow.ts). */
  creatureFor?: (iid: string) => CreatureNow | null;
  sick?: Map<string, 'sick' | 'fresh'>;
  onTap: (iid: string) => void;
  /** This player's lands, with the engine on. */
  onLand?: (iid: string) => void;
  onRead: (iid: string) => void;
  onZone: (seat: number, zone: ZoneId) => void;
  onTable: () => void;
  /** What waits to happen: its pill stands in the top row, as it does under the drawn table's turn. */
  onComingUp?: () => void;
  /** Kept free under the list for the hand. */
  under: number;
  /** An open card's panel lies over the end of the list: this much more to scroll. */
  covered: number;
}

export const BoardList = memo(function BoardList({ state, focused, choices, chosen, picks, dying, watching, ptFor, kwFor, typesFor, creatureFor, sick, onTap, onLand, onRead, onZone, onTable, onComingUp, under, covered }: Props) {
  const T = useTableColors(), styles = useThemedStyles(createStyles);
  const marks = useMemo(() => new Map([...combatMarks(state, 0, dying), ...(picks ?? [])]), [state, picks, dying]);
  const seats = useMemo(() => state.players.map((p) => ({ p, rows: boardRows(state, p.seat, { ptFor, kwFor, typesFor, creatureFor, sick }) })), [state, ptFor, kwFor, typesFor, creatureFor, sick]);
  const scroll = useRef<ScrollView>(null);
  const tops = useRef<Record<number, number>>({});
  useEffect(() => { scroll.current?.scrollTo?.({ y: watching === null ? 0 : tops.current[watching] ?? 0, animated: true }); }, [watching]);
  const turn = turnLabelWords(state);
  return (
    <View style={[styles.root, { marginBottom: under }]} testID="board-list">
      <View style={styles.top}>
        {/* The pill under the turn, as on the drawn table: beside it, it took the room the next step is read in. */}
        <View style={styles.now}>
          <Text style={styles.turn} numberOfLines={2} accessibilityLiveRegion="polite">{[turn?.turn, turn?.acting, turn?.step].filter(Boolean).join(' · ')}</Text>
          {onComingUp ? <ComingUpPill state={state} onPress={onComingUp} /> : null}
        </View>
        <Pressable onPress={onTable} accessibilityRole="button" accessibilityLabel={tw('list.tableA11y')} testID="list-to-table" style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
          <Text style={styles.backText}>{tw('list.back')}</Text>
        </Pressable>
      </View>
      <ScrollView ref={scroll} contentContainerStyle={{ paddingBottom: 16 + covered }}>
        {seats.map(({ p, rows }) => (
          <View key={p.seat} onLayout={(e) => { tops.current[p.seat] = e.nativeEvent.layout.y; }}>
            <View style={styles.head}>
              <Text style={styles.player} accessibilityRole="header">{p.seat === SEAT ? tw('list.yours') : tw('list.theirs', { name: p.name })}</Text>
              {p.seat === SEAT ? null : (['command', 'graveyard', 'exile'] as const).filter((z) => p.zones[z].length).map((z) => (
                <Pressable key={z} onPress={() => onZone(p.seat, z)} accessibilityRole="button" style={({ pressed }) => [styles.zone, pressed && styles.pressed]}>
                  <Text style={styles.zoneText}>{`${tw(`zone.${z}`)} · ${p.zones[z].length}`}</Text>
                </Pressable>
              ))}
            </View>
            {rows.length ? null : <Text style={styles.empty}>{tw('zone.empty')}</Text>}
            {LANES.map((lane) => {
              const mine = rows.filter((r) => r.lane === lane);
              return mine.length ? (
                <View key={lane}>
                  <Text style={styles.lane} accessibilityRole="header">{tw(`list.${lane}`)}</Text>
                  {mine.map((r) => {
                    const pt = ptFor?.(r.iid), box = pt && ptBox(T, pt);
                    const going = r.ids.filter((i) => marks.has(i));
                    const mark = going.length ? marks.get(going[0])! : null;
                    const can = !!choices && r.ids.some((i) => choices.has(i));
                    const name = r.ids.length > 1 ? `${r.name} ×${r.ids.length}` : r.name;
                    const fight = mark ? (r.ids.length > 1 && !mark.pile ? `${mark.label} · ${going.length}` : mark.label) : null;
                    const some = r.ids.length > 1 ? r.ids.filter((i) => chosen?.has(i)).length : 0;
                    const words = [...(some ? [tw('ask.pileChosen', { n: some, total: r.ids.length })] : []), ...(r.tapped ? [tw('list.tapped')] : []), ...r.words];
                    const label = [name, pt ? ptSaid(pt) : null, fight, ...words, can ? tw('list.canPick') : null].filter(Boolean).join(', ');
                    return (
                      <Pressable key={r.iid} testID={`row-${r.iid}`} onPress={() => (lane === 'land' && p.seat === SEAT && onLand && !r.phased ? onLand : onTap)(r.iid)} onLongPress={() => onRead(r.iid)}
                        accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!picks && going.some((i) => picks.has(i)) }}
                        style={({ pressed }) => [styles.row, can && styles.can, !!fight && styles.fighting, r.iid === focused && styles.focused, r.phased && styles.phased, pressed && styles.pressed]}>
                        <View style={styles.text}>
                          <Text style={[styles.name, r.tapped && styles.tapped]}>{name}</Text>
                          {fight ? <Text style={styles.fight}>{fight}</Text> : null}
                          {words.length ? <Text style={styles.words}>{words.join(' · ')}</Text> : null}
                        </View>
                        {pt ? <Text style={[styles.pt, box, box && styles.ptOn]}>{ptText(pt)}</Text> : null}
                      </Pressable>
                    );
                  })}
                </View>
              ) : null;
            })}
          </View>
        ))}
      </ScrollView>
    </View>
  );
});

const createStyles = tableStyles((T) => ({
  root: { flex: 1 },
  top: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, paddingHorizontal: 12, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: T.line },
  now: { flex: 1, minWidth: 0, alignItems: 'flex-start' as const, gap: 6 },
  turn: { fontFamily: T.fontMedium, color: T.accent, fontSize: 13 },
  back: { minHeight: 44, minWidth: 44, paddingHorizontal: 14, justifyContent: 'center' as const, alignItems: 'center' as const, borderRadius: 8, borderWidth: 1, borderColor: T.line },
  backText: { fontFamily: T.fontMedium, color: T.text, fontSize: 13 },
  head: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, alignItems: 'center' as const, gap: 6, paddingHorizontal: 12, paddingTop: 14, paddingBottom: 4 },
  player: { fontFamily: T.fontMedium, color: T.text, fontSize: 17, marginRight: 6 },
  zone: { minHeight: 44, justifyContent: 'center' as const, paddingHorizontal: 12, borderRadius: 22, backgroundColor: T.raised },
  zoneText: { fontFamily: T.font, color: T.text, fontSize: 13 },
  lane: { fontFamily: T.fontMedium, color: T.muted, fontSize: 12, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 2 },
  empty: { fontFamily: T.font, color: T.muted, fontSize: 13, paddingHorizontal: 12, paddingVertical: 8 },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10, minHeight: 48, marginHorizontal: 8, marginBottom: 4, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8, backgroundColor: T.panel, borderWidth: 1, borderColor: 'transparent' },
  can: { borderColor: T.accent },
  fighting: { backgroundColor: T.raised },
  focused: { borderColor: T.text },
  phased: { opacity: 0.5 },
  text: { flex: 1, minWidth: 0 },
  name: { fontFamily: T.fontMedium, color: T.text, fontSize: 15 },
  tapped: { color: T.muted },
  fight: { fontFamily: T.fontMedium, color: T.accent, fontSize: 13 },
  words: { fontFamily: T.font, color: T.muted, fontSize: 12 },
  pt: { fontFamily: T.fontMedium, color: T.text, fontSize: 16 },
  ptOn: { color: T.onAccent, paddingHorizontal: 5, borderRadius: 5, overflow: 'hidden' as const },
  pressed: { opacity: 0.6 },
}));
