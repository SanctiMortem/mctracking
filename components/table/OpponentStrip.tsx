/**
 * Virtual table, Phase 2 — the other seats at a table game, as counts only:
 * life, poison, hand, library and battlefield sizes, whose turn it is and
 * who is connected. Their boards come in Phase 3.
 *
 * Reads the board's state, where this phone's own seat is seat 0 and the
 * server's seat `mySeat` sits at index 0's old place (see `swapSeats`).
 */
import { memo, useState } from 'react';
import { manaAmountWords } from './manaAmount';
import { ManaText } from './ManaText';
import { BoardCard } from './BoardCard';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { commanderTax, type TableEvent, type TableState } from '@/game';
import { isPlaceholder } from '@/game/view';

import { useThemedStyles } from '@/hooks/useThemedStyles';

import { commanderDamageLines, CommanderDamageSteppers } from './CommanderDamage';
import { Sheet, tableStyles, useTableColors } from './Sheet';
import { snapshotOf } from '@/rules/engine/live';
import type { BehaviourOf } from '@/rules/engine/run';
import { turnMarks } from './turnMarks';
import { combatLines } from './combatMarks';
import { poolTotal } from '@/rules/engine/mana';
import { PoolPips } from './ManaPips';
import { tiedLabel, tiedOf } from './tiedMana';
import { tw } from './words';
import { PlayerBadges } from './PlayerBadges';
import { LibraryTopCard, shownTop } from './libraryTop';

interface Props {
  state: TableState;
  /** This phone's seat at the server. */
  mySeat: number;
  /** Seats with a phone connected, in server numbering. */
  connected: number[];
  /** The board's dispatch: the ⚔ button opens that player's commander damage steppers. */
  dispatch?: (e: TableEvent) => unknown;
  /** Look at that player's board (a tap on their card). */
  onWatch?: (seat: number) => void;
  /** Open that player's graveyard or exile (public, read-only). */
  onZone?: (seat: number, zone: 'graveyard' | 'exile') => void;
  /** Rules engine on: what permanents in play do to them, among their badges. */
  behaviourOf?: BehaviourOf;
  /** Only this player's card (their details, opened from the players row). */
  only?: number;
  /** Read a commander somewhere else (the details sheet shows it in place, not in a second sheet). */
  onRead?: (iid: string) => void;
}

/** Board index → server seat (the board swaps 0 and mySeat). */
const toServer = (i: number, mySeat: number) => (i === 0 ? mySeat : i === mySeat ? 0 : i);

/** The cards of another player's hand this phone may see (they are shown to it; the others are placeholders). */
export function shownHand(state: TableState, seat: number): string[] {
  return (state.players[seat]?.zones.hand ?? []).filter((iid) => !isPlaceholder(iid) && !!state.cards[iid]);
}

/** A player's commanders (the cards themselves, not copies), in whatever zone they are; face-down ones are left out. */
export function commandersOf(state: TableState, seat: number): string[] {
  return Object.values(state.cards).filter((c) => c.commander && c.owner === seat && !c.isToken && !c.faceDown).map((c) => c.iid);
}

export const OpponentStrip = memo(function OpponentStrip({ state, mySeat, connected, dispatch, onWatch, onZone, behaviourOf, only, onRead }: Props) {
  const styles = useThemedStyles(createStyles);
  const T = useTableColors();
  const marks = turnMarks(state);
  const others = state.players.filter((p) => p.seat !== 0 && (only === undefined || p.seat === only));
  const [open, setOpen] = useState<number | null>(null);
  const [read, setRead] = useState<string | null>(null);
  const who = open === null ? null : state.players[open];
  return (
    <>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.strip} contentContainerStyle={styles.content}>
      {others.map((p) => {
        const online = connected.includes(toServer(p.seat, mySeat));
        const active = state.phase === 'playing' && state.activeSeat === p.seat;
        const cmdr = commanderDamageLines(state, p.seat);
        // Floating mana is public (106.4): what they have left this step.
        const pool = snapshotOf(state)?.pool?.[String(p.seat)];
        const floating = poolTotal(pool);
        // Mana kept apart from their pool (106.6: only for some things, or staying longer): public too.
        const tied = tiedOf(snapshotOf(state), p.seat);
        const tiedCount = tied.reduce((n, t) => n + poolTotal(t.mana), 0);
        // Combat (engine on): what they attack with, or block with, in red.
        const fight = combatLines(state, p.seat);
        return (
          <Pressable key={p.seat} onPress={onWatch ? () => onWatch(p.seat) : undefined} disabled={!onWatch} style={[styles.chip, active && { borderColor: T.turn, borderWidth: 2 }, marks.acting === p.seat && { borderColor: T.priority, borderWidth: 2 }]} accessibilityRole={onWatch ? 'button' : undefined} accessibilityLabel={`${tw('players.label', { name: p.name, life: p.life, hand: p.zones.hand.length })}${cmdr.length ? `, ${cmdr.join(', ')}` : ''}${active ? tw('players.theirTurn') : ''}${marks.acting === p.seat ? tw('players.toActLabel') : ''}${tw('players.showBoard')}`}>
            <View style={styles.nameRow}>
              <View style={[styles.dot, online ? styles.online : styles.offline]} />
              <Text style={styles.name} numberOfLines={1}>{p.name}</Text>
              {active ? <Text style={styles.turn}>{tw('players.turn')}</Text> : null}
              {marks.acting === p.seat ? <Text style={styles.toAct}>{tw('players.toAct')}</Text> : null}
              {dispatch ? (
                <Pressable onPress={() => setOpen(p.seat)} hitSlop={8} accessibilityRole="button" accessibilityLabel={tw('opp.cmdr', { name: p.name })} style={styles.cmdrBtn}>
                  <Text style={styles.cmdrBtnText}>⚔</Text>
                </Pressable>
              ) : null}
              {state.phase === 'mulligan' && p.kept ? <Text style={styles.turn}>{tw('players.kept')}</Text> : null}
            </View>
            <View style={styles.stats}>
              <Stat value={p.life} label={tw('undo.life')} big />
              {p.poison > 0 ? <Stat value={p.poison} label={tw('opp.poison')} /> : null}
              <Stat value={p.zones.hand.length} label={tw('whyNot.zone.hand')} />
              <Stat value={p.zones.library.length} label={tw('mayPlay.zone.library')} />
              {shownTop(state, p.seat) ? (() => {
                // 401.5: they play with the top card revealed: drawn here for everyone; a tap reads it.
                const t = shownTop(state, p.seat)!;
                return (
                  <Pressable onPress={() => (onRead ? onRead(t.iid) : setRead(t.iid))} hitSlop={6} accessibilityRole="button" accessibilityLabel={tw('libraryTop.theirs', { name: p.name, card: state.defs[state.cards[t.iid].defId]?.name ?? '' })} testID={`revealed-top-${p.seat}`} style={styles.stat}>
                    <LibraryTopCard state={state} top={t} width={22} />
                  </Pressable>
                );
              })() : null}
              <Stat value={p.zones.battlefield.length} label={tw('opp.inPlay')} />
              {p.zones.phased?.length ? <Stat value={p.zones.phased.length} label={tw('opp.phased')} /> : null}
              <Stat value={p.zones.graveyard.length} label={tw('opp.grave')} onPress={onZone ? () => onZone(p.seat, 'graveyard') : undefined} a11y={tw('where.graveyardOf', { name: p.name })} />
              <Stat value={p.zones.exile.length} label={tw('mayPlay.zone.exile')} onPress={onZone ? () => onZone(p.seat, 'exile') : undefined} a11y={tw('where.exileOf', { name: p.name })} />
            </View>
            {/* Their commanders, wherever they are: tap one to read it. */}
            {commandersOf(state, p.seat).length ? (
              <View style={styles.cmdrCards}>
                {commandersOf(state, p.seat).map((iid) => ({ iid, tax: commanderTax(state, p.seat, state.cards[iid].defId) })).map(({ iid, tax }) => (
                  <Pressable key={iid} onPress={() => (onRead ? onRead(iid) : setRead(iid))} hitSlop={6} accessibilityRole="button" accessibilityLabel={`${tw('rail.commander', { name: p.name, card: state.defs[state.cards[iid].defId]?.name ?? '' })}${tax > 0 ? ` · ${tw('card.tax', { n: tax })}` : ''}`} style={styles.cmdrCard}>
                    <BoardCard def={state.defs[state.cards[iid].defId]} card={state.cards[iid]} width={40} />
                    <Text style={styles.cmdrName} numberOfLines={2}>{state.defs[state.cards[iid].defId]?.name ?? tw('bar.commander')}</Text>
                    {/* 903.8: what it costs more the next time they cast it from the command zone. */}
                    {tax > 0 ? <Text style={styles.cmdrName}>{tw('card.tax', { n: tax })}</Text> : null}
                  </Pressable>
                ))}
              </View>
            ) : null}
            {/* Their hand, when it is shown to this phone (they showed it, or "play with hands revealed"): tap one to read it. */}
            {shownHand(state, p.seat).length ? (
              <View testID={`shown-hand-${p.seat}`}>
                <Text style={styles.handLabel} numberOfLines={1}>{tw('handShown.theirs', { name: p.name, n: shownHand(state, p.seat).length })}</Text>
                <View style={styles.handCards}>
                  {shownHand(state, p.seat).map((iid) => (
                    <Pressable key={iid} onPress={() => (onRead ? onRead(iid) : setRead(iid))} hitSlop={4} accessibilityRole="button" accessibilityLabel={tw('handShown.read', { name: p.name, card: state.defs[state.cards[iid].defId]?.name ?? '' })}>
                      <BoardCard def={state.defs[state.cards[iid].defId]} card={state.cards[iid]} width={34} />
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}
            <PlayerBadges state={state} seat={p.seat} behaviourOf={behaviourOf} onCard={onRead} compact />
            {floating ? <View style={styles.pool} accessible accessibilityLabel={`${p.name}: ${tw('opp.floating', { n: floating })}: ${manaAmountWords(pool)}`} testID={`floating-${p.seat}`}><PoolPips pool={pool} size={16} /></View> : null}
            {tiedCount ? <Text style={styles.floating} numberOfLines={2} accessibilityLabel={`${p.name}: ${tied.map((t) => `${manaAmountWords(t.mana)}, ${tiedLabel(t)}`).join('; ')}`}>{`◇ ${tw('mana.keptApartCount', { n: tiedCount })} · ${tiedLabel(tied[0])}${tied.length > 1 ? ' …' : ''}`}</Text> : null}
            {fight.attacking ? <Text style={styles.fight} numberOfLines={2}>{`⚔ ${fight.attacking}`}</Text> : null}
            {fight.blocking ? <Text style={styles.fight} numberOfLines={2}>{`🛡 ${fight.blocking}`}</Text> : null}
            {cmdr.map((line) => <Text key={line} style={styles.cmdr} numberOfLines={1}>{line}</Text>)}
          </Pressable>
        );
      })}
    </ScrollView>
    {read && state.cards[read] ? (
      <Sheet visible title={state.defs[state.cards[read].defId]?.name ?? tw('bar.commander')} subtitle={state.cards[read].commander ? tw('opp.cmdrOf', { name: state.players[state.cards[read].owner]?.name ?? '' }) : state.players[state.cards[read].owner]?.zones.hand.includes(read) ? tw('handShown.readHint') : tw('libraryTop.revealedHint')} onClose={() => setRead(null)}>
        <View style={styles.readCard}><BoardCard def={state.defs[state.cards[read].defId]} card={state.cards[read]} width={260} large /></View>
        {state.defs[state.cards[read].defId]?.oracleText ? <ManaText style={styles.readText}>{state.defs[state.cards[read].defId]!.oracleText!}</ManaText> : null}
      </Sheet>
    ) : null}
    {dispatch && who ? (
      <Sheet visible title={tw('opp.cmdr', { name: who.name })} subtitle={tw('st.lifeLine', { n: who.life })} onClose={() => setOpen(null)}>
        <CommanderDamageSteppers state={state} seat={who.seat} actor={0} dispatch={dispatch} />
      </Sheet>
    ) : null}
    </>
  );
});

function Stat({ value, label, big, onPress, a11y }: { value: number; label: string; big?: boolean; onPress?: () => void; a11y?: string }) {
  const styles = useThemedStyles(createStyles);
  const body = (
    <>
      <Text style={[styles.value, big && styles.big, onPress && styles.link]}>{value}</Text>
      <Text style={styles.label}>{label}</Text>
    </>
  );
  return onPress ? (
    <Pressable onPress={onPress} hitSlop={6} accessibilityRole="button" accessibilityLabel={a11y} style={styles.stat}>{body}</Pressable>
  ) : <View style={styles.stat}>{body}</View>;
}

const createStyles = tableStyles((T) => ({
  strip: { flexGrow: 0, backgroundColor: T.bg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: T.line },
  content: { gap: 8, paddingHorizontal: 10, paddingVertical: 6 },
  cmdrCards: { flexDirection: 'row', gap: 8, marginTop: 4 },
  cmdrCard: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, maxWidth: 170 },
  cmdrName: { fontFamily: T.fontMedium, color: T.text, fontSize: 12, flexShrink: 1 },
  readCard: { alignItems: 'center', marginBottom: 8 },
  readText: { fontFamily: T.font, color: T.text, fontSize: 14, lineHeight: 20 },
  chip: { backgroundColor: T.panel, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1, borderColor: T.line, minWidth: 180, overflow: 'hidden' },
  toAct: { fontFamily: T.fontMedium, color: T.onPriority, backgroundColor: T.priority, fontSize: 11, paddingHorizontal: 5, borderRadius: 6, overflow: 'hidden' },
  cmdrBtn: { marginLeft: 'auto', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: T.raised },
  cmdrBtnText: { color: T.text, fontSize: 13 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  online: { backgroundColor: T.online },
  offline: { backgroundColor: T.muted },
  name: { fontFamily: T.fontTitle, color: T.text, fontSize: 13, flexShrink: 1 },
  turn: { fontFamily: T.fontMedium, color: T.accent, fontSize: 11 },
  stats: { flexDirection: 'row', gap: 10, alignItems: 'flex-end' },
  stat: { alignItems: 'center' },
  value: { fontFamily: T.fontMedium, color: T.text, fontSize: 14 },
  big: { fontSize: 18 },
  label: { fontFamily: T.font, color: T.muted, fontSize: 10 },
  link: { textDecorationLine: 'underline' },
  cmdr: { fontFamily: T.fontMedium, color: T.danger, fontSize: 12, marginTop: 2 },
  fight: { fontFamily: T.fontMedium, color: T.danger, fontSize: 12, marginTop: 2, maxWidth: 260 },
  floating: { fontFamily: T.fontMedium, color: T.accent, fontSize: 12, marginTop: 2 },
  pool: { flexDirection: 'row', marginTop: 3 },
  handLabel: { fontFamily: T.fontMedium, color: T.accent, fontSize: 12, marginTop: 4 },
  handCards: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 2, maxWidth: 300 },
}));
