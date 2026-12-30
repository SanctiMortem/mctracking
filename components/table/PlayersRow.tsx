/**
 * Virtual table — the players row, the one bar above the table.
 *
 * Solo: the deck's name and the turn. A table game: every other player as a chip (name, life, cards
 * in hand; gold on their turn, violet when the table waits on them). A tap looks at their board, a
 * second tap opens their details (library, graveyard, exile, floating mana, commander damage).
 * Then your own life (opens Life and poison), and Undo when the step line isn't there to hold it.
 *
 * Reads the board's state, where this phone's own seat is seat 0 (see OpponentStrip).
 */
import { Feather } from '@expo/vector-icons';
import { memo, type ReactNode, useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { TableEvent, TableState } from '@/game';
import { isPlaceholder } from '@/game/view';
import { useThemedStyles } from '@/hooks/useThemedStyles';

import { ManaText } from './ManaText';
import { HitFloat, useCombatLook, useHits } from './combatLook';
import { BoardCard } from './BoardCard';
import { commanderDamageLines, CommanderDamageSteppers } from './CommanderDamage';
import { OpponentStrip } from './OpponentStrip';
import { SectionLabel, Sheet, SheetAction, tableStyles, useTableColors } from './Sheet';
import { turnMarks } from './turnMarks';
import { Breath } from './TurnSignal';
import type { BehaviourOf } from '@/rules/engine/run';
import { playerBadges } from './playerStatus';
import { useBlowLife } from './blowClock';
import { chipBadges, shortChip } from './playerInfo';
import { PlayerTurnRow } from './PlayerTurnRow';
import { tw } from './words';
import { boxRef } from './showSpots';
import { snapshotOf } from '@/rules/engine/live';

const SEAT = 0;

/** Who sits where at the table server, when this is a table game: this phone's seat and the seats with a phone connected. */
export interface TableSeats {
  mySeat: number;
  connected: number[];
  /** Seats whose phone closed or went to the background (server numbering). */
  away?: number[];
  /** When each away seat left, by server seat: the server's time on this phone's clock (display only). */
  awayAt?: Record<string, number>;
  /** The server's wait before the host may act for an away seat. */
  awayWaitMs?: number;
}

interface Props {
  state: TableState;
  deckName: string;
  /** Rules engine on: the rules permanents put on each player, among their badges. */
  behaviourOf?: BehaviourOf;
  seats?: TableSeats;
  /** The seat whose board the camera was last sent to (its chip is marked; a tap on it opens the details). */
  watching: number | null;
  onWatch: (seat: number) => void;
  onDetails: (seat: number) => void;
  onLife: () => void;
  /** Goes up as the game begins to wait for you in someone else's turn: one violet breath behind your life total (TurnSignal.tsx). */
  beat?: number;
  /** Undo here (the rules engine's step line holds it when the engine is on). */
  undo?: { can: boolean; onPress: () => void; /** What it takes back ("Bolt"), when known. */ what?: string | null };
  /** Landscape: the narrow right column, one player to a line, no top inset (the column has its own). */
  column?: boolean;
}

/** Board index → server seat (the board swaps 0 and mySeat). */
const toServer = (i: number, mySeat: number) => (i === 0 ? mySeat : i === mySeat ? 0 : i);

export const PlayersRow = memo(function PlayersRow({ state, deckName, behaviourOf, seats, watching, onWatch, onDetails, onLife, beat = 0, undo, column }: Props) {
  const T = useTableColors();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const marks = turnMarks(state);
  const me = state.players[SEAT];
  const others = state.players.filter((p) => p.seat !== SEAT);
  const mulligan = state.phase === 'mulligan';
  // Solo with the rules engine: the goldfish it attacks.
  const fish = snapshotOf(state)?.overlay.goldfish;
  return (
    <View style={column ? styles.grid : [styles.row, { paddingTop: insets.top + 6 }]}>
      {others.length === 0 ? (
        <View style={[styles.titleBlock, column && styles.titleColumn]}>
          <Text style={styles.deckName} numberOfLines={1}>{deckName || 'Goldfish'}</Text>
          <Text style={styles.turn} numberOfLines={1}>{mulligan ? tw('players.mulligan') : (fish ? tw('players.goldfish', { life: fish.life }) + (fish.poison ? ` (${tw('players.poison', { n: fish.poison })})` : '') : tw('players.turnN', { n: state.turn }))}</Text>
        </View>
      ) : (
        <Chips column={!!column}>
          {others.map((p) => <Chip key={p.seat} state={state} seat={p.seat} behaviourOf={behaviourOf} seats={seats} watched={watching === p.seat} onWatch={onWatch} onDetails={onDetails} column={!!column} />)}
        </Chips>
      )}
      <View style={[styles.lifeAt, column && styles.lifeWrap]}>
      <Breath n={beat} on={others.length > 0 && !me.lost && marks.acting === SEAT && marks.turn !== SEAT} />
      <OwnLife state={state} onLife={onLife} column={!!column} />
      </View>
      {undo ? (
        <Pressable onPress={undo.onPress} disabled={!undo.can} accessibilityRole="button" accessibilityLabel={undo.can && undo.what ? tw('undo.of', { what: undo.what }) : tw('bar.undo')} style={({ pressed }) => [styles.iconBtn, undo.can && !!undo.what && !column && styles.undoNamed, pressed && styles.pressed, !undo.can && styles.disabled]}>
          <Feather name="rotate-ccw" size={20} color={T.text} />
          {undo.can && undo.what ? <Text style={styles.undoWhat} numberOfLines={1} maxFontSizeMultiplier={1.2} testID="undo-what">{undo.what}</Text> : null}
        </Pressable>
      ) : null}
    </View>
  );
});

/** Another player. Their life is their chip's own: a blow that lands draws this chip, not the row. */
const Chip = memo(function Chip({ state, seat, behaviourOf, seats, watched, onWatch, onDetails, column }: Pick<Props, 'state' | 'behaviourOf' | 'seats' | 'onWatch' | 'onDetails'> & { seat: number; watched: boolean; column: boolean }) {
  const T = useTableColors(), styles = useThemedStyles(createStyles);
  const marks = turnMarks(state), calm = useCombatLook() === 'calm', hits = useHits(), mulligan = state.phase === 'mulligan';
  const p = state.players[seat], life = useBlowLife(seat, p.life);
  const online = seats ? seats.connected.includes(toServer(p.seat, seats.mySeat)) : null;
  const active = state.phase === 'playing' && state.activeSeat === p.seat;
  const acting = marks.acting === p.seat;
  const hand = p.zones.hand.length;
  const label = `${tw('players.label', { name: p.name, life, hand })}${active ? tw('players.theirTurn') : ''}${acting ? tw('players.toActLabel') : ''}${tw('players.showBoard')}`;
  return (
    <Pressable ref={boxRef(p.seat)} testID={`player-${p.seat}`} onPress={() => (watched ? onDetails(p.seat) : onWatch(p.seat))} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={tw('players.again')}
      style={({ pressed }) => [styles.chip, column && styles.chipFull, watched && styles.chipWatched, active && styles.chipTurn, acting && styles.chipActing, p.lost && styles.lost, pressed && styles.pressed]}>
      <View style={styles.line}>
        {online === null ? null : <View style={[styles.dot, online ? styles.online : styles.offline]} />}
        <Text style={styles.name} numberOfLines={1}>{p.name}</Text>
        <Text style={styles.life}>{life}</Text>
      </View>
      {calm && hits.get(`seat:${p.seat}`) ? <HitFloat key={hits.get(`seat:${p.seat}`)!.key} n={hits.get(`seat:${p.seat}`)!.n} /> : null}
      <ChipBadges state={state} seat={p.seat} behaviourOf={behaviourOf} />
      <View style={styles.line}>
        {/* Their hand is shown to this phone: an eye (the cards are in their details). */}
        {p.zones.hand.some((iid) => !isPlaceholder(iid)) ? <Feather name="eye" size={12} color={T.accent} accessibilityLabel={tw('handShown.mark', { name: p.name })} testID={`hand-eye-${p.seat}`} /> : null}
        <Text style={styles.small} numberOfLines={1}>{p.poison > 0 ? tw('sp.handPoison', { n: hand, p: p.poison }) : tw('players.cards', { n: hand })}</Text>
        {p.lost ? <Text style={styles.small}>{tw('players.lost')}</Text>
          : mulligan && p.kept ? <Text style={styles.tagTurn}>{tw('players.kept')}</Text>
          : acting ? <Text style={styles.tagAct}>{tw('players.toAct')}</Text>
          : active ? <Text style={styles.tagTurn}>{tw('players.turn')}</Text> : null}
      </View>
    </Pressable>
  );
});

/** Your own life: the same. */
const OwnLife = memo(function OwnLife({ state, onLife, column }: Pick<Props, 'state' | 'onLife'> & { column: boolean }) {
  const T = useTableColors(), styles = useThemedStyles(createStyles);
  const marks = turnMarks(state), calm = useCombatLook() === 'calm', hits = useHits(), cmdr = commanderDamageLines(state, SEAT);
  const me = state.players[SEAT], life = useBlowLife(SEAT, me.life), others = state.players.filter((p) => p.seat !== SEAT);
  return (
    <Pressable ref={boxRef(SEAT)} onPress={onLife} accessibilityRole="button" accessibilityLabel={tw('players.life', { life, poison: me.poison })} style={({ pressed }) => [styles.lifeChip, column && styles.lifeColumn, marks.acting === SEAT && others.length > 0 && styles.chipActing, pressed && styles.pressed]}>
      <Feather name="heart" size={14} color={T.accent} />
      <Text style={styles.lifeValue}>{life}</Text>
      {calm && hits.get(`seat:${SEAT}`) ? <HitFloat key={hits.get(`seat:${SEAT}`)!.key} n={hits.get(`seat:${SEAT}`)!.n} /> : null}
      {me.poison > 0 ? (
        <>
          <Feather name="droplet" size={13} color={T.danger} />
          <Text style={styles.poisonValue}>{me.poison}</Text>
        </>
      ) : null}
      {cmdr.length && others.length === 0 ? <Text style={styles.cmdrDamage} numberOfLines={1}>{cmdr[0]}</Text> : null}
      {cmdr.length && others.length > 0 ? <Feather name="shield" size={13} color={T.danger} /> : null}
    </Pressable>
  );
});

/** One player's details, from a second tap on their chip: everything the wide strip used to show, and the commander damage steppers. */
/** S-10: an opponent's monarch, initiative, counters and effects on their chip, a few glyphs and "+N"; the details sheet has the words. */
function ChipBadges({ state, seat, behaviourOf }: { state: TableState; seat: number; behaviourOf?: BehaviourOf }) {
  const styles = useThemedStyles(createStyles);
  const all = playerBadges(state, seat, behaviourOf);
  if (!all.length) return null;
  const { shown, more } = chipBadges(all);
  return (
    <View style={styles.line} testID={`chip-badges-${seat}`} accessible accessibilityLabel={all.map((b) => b.line).join('; ')}>
      {shown.map((b) => <Text key={b.key} style={styles.badge} numberOfLines={1}>{shortChip(b)}</Text>)}
      {more ? <Text style={styles.badge}>{`+${more}`}</Text> : null}
    </View>
  );
}

/** The chips: a sideways scroll in portrait; in the landscape column, one under the other. */
function Chips({ column, children }: { column: boolean; children: ReactNode }) {
  const styles = useThemedStyles(createStyles);
  return column ? <>{children}</> : (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.scroll} contentContainerStyle={styles.chips}>{children}</ScrollView>
  );
}

export function PlayerDetailSheet({ state, seat, read, seats, dispatch, onWatch, onZone, onExileTop, onByHand, onClose, behaviourOf }: {
  state: TableState;
  /** Rules engine on: lands left and the maximum hand size in the "This turn" row. */
  behaviourOf?: BehaviourOf;
  seat: number | null;
  /** Open straight on reading this commander (from the zone rail). */
  read?: string;
  seats?: TableSeats;
  dispatch: (e: TableEvent) => unknown;
  onWatch: (seat: number) => void;
  onZone: (seat: number, zone: 'graveyard' | 'exile') => void;
  /** Rules engine on: "Exile the top card of their library…" by hand (Ragavan and the like). */
  onExileTop?: (seat: number) => void;
  /** Rules engine on: "By hand…" for this player (ByHandSheet.tsx: life, poison, counters, monarch, turns, effects). */
  onByHand?: (seat: number) => void;
  onClose: () => void;
}) {
  const styles = useThemedStyles(createStyles);
  // One of their commanders, read large in this same sheet (no sheet over a sheet).
  const [reading, setReading] = useState<string | null>(read ?? null);
  useEffect(() => setReading(read ?? null), [seat, read]);
  const who = seat === null ? null : state.players[seat];
  if (!who) return null;
  const card = reading ? state.cards[reading] : undefined;
  const def = card ? state.defs[card.defId] : undefined;
  const close = () => { setReading(null); onClose(); };
  return (
    <Sheet visible title={who.name} subtitle={tw('st.lifeLine', { n: who.life })} onClose={close}>
      {card ? (
        <>
          <View style={styles.readCard}><BoardCard def={def} card={card} width={240} large /></View>
          {def?.oracleText ? <ManaText style={styles.readText}>{def.oracleText}</ManaText> : null}
          <SheetAction label={tw('players.back')} onPress={() => setReading(null)} />
        </>
      ) : (
        <>
          <PlayerTurnRow state={state} seat={who.seat} behaviourOf={behaviourOf} />
          <OpponentStrip state={state} mySeat={seats?.mySeat ?? 0} connected={seats?.connected ?? state.players.map((p) => p.seat)} only={who.seat} behaviourOf={behaviourOf} onRead={setReading} onZone={(s, zone) => { close(); onZone(s, zone); }} />
          {/* Engine on: the fix first, and no "Look at their board": one tap on their box does that. */}
          {onByHand ? <SheetAction label={tw('byHand.playerMenu')} hint={tw('byHand.playerMenuHint')} onPress={() => { close(); onByHand(who.seat); }} />
            : <SheetAction label={tw('players.lookBoard')} onPress={() => { close(); onWatch(who.seat); }} />}
          <SectionLabel>{tw('players.cmdr', { name: who.name })}</SectionLabel>
          <CommanderDamageSteppers state={state} seat={who.seat} actor={SEAT} dispatch={dispatch} />
          {onExileTop && !who.lost ? <SheetAction label={tw('mayPlay.exileTopOf', { name: who.name })} hint={tw('mayPlay.exileTopHint')} disabled={!who.zones.library.length} onPress={() => { close(); onExileTop(who.seat); }} /> : null}
        </>
      )}
    </Sheet>
  );
}

const createStyles = tableStyles((T) => ({
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, paddingHorizontal: 8, paddingBottom: 6, backgroundColor: T.panel, borderBottomWidth: 1, borderBottomColor: T.line },
  grid: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, alignItems: 'center' as const, gap: 6 },
  // The column: a player to a line, then your life with Undo beside it.
  chipFull: { flexGrow: 1, flexBasis: '100%' as const, minWidth: 0 },
  lifeAt: { position: 'relative' as const },
  lifeWrap: { flex: 1, minWidth: 0, flexDirection: 'row' as const },
  lifeColumn: { flex: 1, minWidth: 0, paddingHorizontal: 6, justifyContent: 'center' as const },
  titleBlock: { flex: 1, minWidth: 0, paddingLeft: 6 },
  titleColumn: { flexBasis: '100%' as const, paddingLeft: 2 },
  deckName: { fontFamily: T.fontTitle, color: T.text, fontSize: 15 },
  turn: { fontFamily: T.fontMedium, color: T.accent, fontSize: 12 },
  scroll: { flex: 1 },
  chips: { flexGrow: 1, gap: 6, paddingVertical: 2 },
  chip: { flexGrow: 1, flexBasis: 0, minWidth: 68, minHeight: 44, justifyContent: 'center' as const, paddingHorizontal: 6, paddingVertical: 3, borderRadius: 8, backgroundColor: T.bg, borderWidth: 1, borderColor: T.line, overflow: 'hidden' as const },
  chipWatched: { borderColor: T.text },
  // Whose turn (gold) and who must act (violet): a sharp border, no glow.
  chipTurn: { borderColor: T.turn, borderWidth: 2 },
  chipActing: { borderColor: T.priority, borderWidth: 2 },
  lost: { opacity: 0.45 },
  line: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 5 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  online: { backgroundColor: T.online },
  offline: { backgroundColor: T.muted },
  name: { flex: 1, fontFamily: T.fontTitle, color: T.text, fontSize: 13 },
  life: { fontFamily: T.fontNumber, color: T.text, fontSize: 17, lineHeight: 22, flexShrink: 0 },
  small: { flex: 1, fontFamily: T.font, color: T.muted, fontSize: 11 },
  tagTurn: { fontFamily: T.fontMedium, color: T.accent, fontSize: 11 },
  badge: { fontFamily: T.fontMedium, color: T.text, fontSize: 10, maxWidth: 52 },
  tagAct: { fontFamily: T.fontMedium, color: T.priority, fontSize: 11 },
  lifeChip: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 4, paddingHorizontal: 9, minHeight: 44, borderRadius: 22, backgroundColor: T.raised, borderWidth: 1, borderColor: T.line, overflow: 'hidden' as const },
  lifeValue: { fontFamily: T.fontNumber, color: T.text, fontSize: 20 },
  poisonValue: { fontFamily: T.fontNumber, color: T.danger, fontSize: 15 },
  cmdrDamage: { fontFamily: T.fontMedium, color: T.danger, fontSize: 12, maxWidth: 120 },
  readCard: { alignItems: 'center' as const, marginBottom: 8 },
  readText: { fontFamily: T.font, color: T.text, fontSize: 14, lineHeight: 20 },
  iconBtn: { width: 44, height: 44, alignItems: 'center' as const, justifyContent: 'center' as const },
  undoNamed: { width: 58 },
  undoWhat: { fontFamily: T.font, color: T.muted, fontSize: 11, marginTop: 1, maxWidth: 58, textAlign: 'center' as const },
  disabled: { opacity: 0.35 },
  pressed: { opacity: 0.6 },
}));
