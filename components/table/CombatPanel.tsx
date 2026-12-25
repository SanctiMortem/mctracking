/**
 * Combat on every phone (rules engine on): once blockers are declared, the damage about to be dealt
 * as plain lines — "Cobra deals 3 to Bear", "Cobra: 2 tramples over to Ana", "Unblocked: Kaalia
 * deals 2 to you" — and, once dealt, what was dealt, until the turn's cleanup. The plan is the
 * engine's own (rules/engine/combat.ts damagePlan) run on this phone's copy of the state; while the
 * attacking player divides damage it shows the engine's division, and the dealt lines show theirs.
 */
import { memo, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';

import type { SeatId, TableState } from '@/game';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { damagePlan, damageWords } from '@/rules/engine/combat';
import type { BehaviourOf } from '@/rules/engine/run';
import { snapshotOf } from '@/rules/engine/live';
import type { CombatState } from '@/rules/state/overlay';

import { cardName, whomName } from './combatMarks';
import { combatTable } from './combatTable';
import { tableStyles } from './Sheet';
import { stackCardWidth } from './tableLayout';
import { turnMarks } from './turnMarks';
import { tw } from './words';
import { useCombatLook } from './combatLook';
import { Z } from './layers';
import { useOutside } from './outside';

const BEFORE_DAMAGE = new Set(['declare_blockers', 'combat_damage']);

/** The combat lines this phone shows: the plan before damage, then what was dealt. */
export function combatPanelLines(state: TableState, behaviourOf: BehaviourOf, viewer: SeatId = 0): { title: string; plan: string[]; dealt: string[] } | null {
  const snap = snapshotOf(state);
  if (!snap) return null;
  const combat = snap.overlay.combat ?? null;
  const done: CombatState | null = combat ?? snap.overlay.lastCombat ?? null;
  if (!done || (!done.attackers.length && !done.dealt?.length)) return null;
  const seat = (s: SeatId) => whomName(state, s, viewer);
  const dealt = (done.dealt ?? []).map((d) => damageWords(d, (iid) => (iid === d.source ? d.sourceName : d.toName ?? cardName(state, iid)), seat, true));
  let plan: string[] = [];
  // Before (each) damage step: blockers are known, damage not dealt yet for this step.
  const blocksKnown = combat && state.step && BEFORE_DAMAGE.has(state.step) && (state.step === 'declare_blockers' || (combat.damageSteps === 1 && combat.struckFirst.length > 0 && !!snap.pending));
  if (combat && blocksKnown) {
    const p = damagePlan({ table: state, overlay: snap.overlay }, behaviourOf);
    plan = p.lines.map((l) => damageWords(l, (iid) => cardName(state, iid), seat));
    if (p.firstStrike && plan.length) plan = plan.map((l) => `First strike · ${l}`);
  }
  if (!plan.length && !dealt.length) return null;
  const attacker = state.players[done.attackingSeat]?.name ?? '';
  return { title: combat ? `Combat · ${done.attackingSeat === viewer ? 'you attack' : `${attacker} attacks`}` : 'Last combat', plan, dealt };
}

export const CombatPanel = memo(function CombatPanel({ state, behaviourOf, over, onOpen }: {
  state: TableState;
  behaviourOf: BehaviourOf;
  /** The game is over: the last combat as a card on top of the table, centred and scrollable. */
  over?: boolean;
  /** A row was tapped: show that card's details. */
  onOpen?: (iid: string) => void;
}) {
  const styles = useThemedStyles(createStyles);
  const calm = useCombatLook() === 'calm';
  const { width: winW } = useWindowDimensions();
  const table = useMemo(() => combatTable(state, behaviourOf), [state, behaviourOf]);
  // On a phone it starts as one line: open, it covered most of the table during every combat (UX-02).
  const [folded, setFolded] = useState(winW < 600);
  // An earlier turn's combat is one line on every screen until it is opened: it must not cover the turn being played.
  const [reread, setReread] = useState(false);
  const earlier = !!table?.earlier;
  useEffect(() => { if (!earlier) setReread(false); }, [earlier]);
  const shut = earlier ? !reread : folded;
  const fold = (yes: boolean) => (earlier ? setReread(!yes) : setFolded(yes));
  const outside = useOutside('combat', !!table && !shut && !over, () => fold(true));
  if (!table) return null;
  if (shut && !over) {
    const snap = snapshotOf(state);
    const stackUp = winW < 600 && !!snap?.stack.items.length;
    // Combat is over and something is on the stack: that is what matters now, and there is no room for both.
    if (stackUp && !table.planned) return null;
    // Under the turn pill, and under "Ana to act" when that one is there too.
    const acting = state.players.length > 1 ? turnMarks(state).acting : null;
    const top = acting !== null && acting !== 0 ? 70 : 40;
    const hit = table.totals.find((t) => t.lethal) ?? table.totals.find((t) => t.seat === 0 && t.took > 0) ?? table.totals.find((t) => t.took > 0);
    const words = hit ? tw(table.planned ? 'combat.chip' : 'combat.chipDone', { n: hit.took, name: hit.name, from: hit.lifeBefore, to: hit.life }) + (hit.lethal ? ` · ${tw('sp.lethal')}` : '') : table.title;
    return (
      <Pressable style={[styles.chip, calm && styles.chipCalm, { top }, stackUp && { maxWidth: winW - stackCardWidth(winW) - 24 }]} onPress={() => fold(false)} accessibilityRole="button" accessibilityLabel={`${words}. ${tw('combat.show')}`} testID="combat-chip" hitSlop={6}>
        <Text style={styles.chipText} numberOfLines={1}>{`⚔ ${words}`}</Text>
      </Pressable>
    );
  }
  const diedWord = tw(table.planned ? 'sq.diesCol' : 'combat.died');
  return (
    // Above the table's layers (the hand, the stack, the play feed), under a card's details (layers.ts).
    <View style={over ? styles.wrapOver : [styles.wrap, { width: Math.min(360, winW - 16) }]} pointerEvents="box-none" testID={over ? 'combat-over' : 'combat-panel'} {...outside}>
      <View style={[styles.card, calm && styles.cardCalm, over && styles.cardOver]}>
        <View style={styles.head}>
          <Text style={[styles.title, calm && styles.titleCalm]}>{`⚔ ${table.title}`}</Text>
          {over ? null : <Pressable onPress={() => fold(true)} hitSlop={10} accessibilityRole="button" accessibilityLabel={tw('combat.fold')}><Text style={styles.fold}>–</Text></Pressable>}
        </View>
        <Text style={styles.section}>{table.planned ? tw('combat.before') : tw('combat.dealt')}</Text>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollBody} showsVerticalScrollIndicator>
          <View style={[styles.row, styles.headRow]}>
            <Text style={[styles.cell, styles.colName, styles.headText]}>{tw('combat.attacker')}</Text>
            <Text style={[styles.cell, styles.colAgainst, styles.headText]}>{tw('combat.against')}</Text>
            <Text style={[styles.cell, styles.colDamage, styles.headText]}>{tw('combat.damage')}</Text>
            <Text style={[styles.cell, styles.colDied, styles.headText]}>{diedWord}</Text>
          </View>
          {table.rows.map((r) => {
            const against = r.blockedBy.length ? `${r.against}\n${tw('combat.blockedBy', { names: r.blockedBy.map((b) => b.name).join(', ') })}` : `${r.against} · ${tw('combat.unblocked')}`;
            const damage = [r.dealt ? tw(r.count > 1 ? 'combat.dealtEach' : 'combat.dealtShort', { n: r.dealt }) : null, r.taken ? tw('combat.takenShort', { n: r.taken }) : null, r.firstStrike ? tw('sp.firstStrike') : null].filter(Boolean).join('\n') || '0';
            // Before the damage: what it will kill.
            const died = r.died.length ? r.died.join(', ') : '—';
            const name = r.count > 1 ? `${r.name} ×${r.count}` : r.name;
            return (
              <Pressable
                key={r.key}
                style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
                onPress={onOpen && state.cards[r.iids[0]] ? () => onOpen(r.iids[0]) : undefined}
                accessibilityRole="button"
                accessibilityLabel={`${name}. ${against.replace('\n', ', ')}. ${damage.replace('\n', ', ')}.${table.planned && !r.died.length ? '' : ` ${diedWord}: ${died}`}`}
                testID="combat-row"
              >
                <Text style={[styles.cell, styles.colName, styles.nameText]}>{name}</Text>
                <Text style={[styles.cell, styles.colAgainst]}>{against}</Text>
                <Text style={[styles.cell, styles.colDamage, styles.num]}>{damage}</Text>
                <Text style={[styles.cell, styles.colDied, r.died.length ? styles.diedText : styles.mutedText]}>{died}</Text>
              </Pressable>
            );
          })}
          {table.totals.length ? <Text style={styles.section}>{tw('combat.players')}</Text> : null}
          {table.totals.map((t) => (
            <Text key={t.seat} style={styles.total} testID="combat-total">
              <Text style={styles.nameText}>{t.name}</Text>
              {` · ${tw(table.planned ? 'combat.willTake' : 'combat.took', { n: t.took })}`}
              {t.poison ? ` · ${tw('sq.poison', { n: t.poison })}` : ''}
              {t.commander ? ` · ${tw('combat.commander', { n: t.commander })}` : ''}
              {` · ${table.planned ? tw('combat.life', { from: t.lifeBefore, to: t.life }) : tw('combat.lifeNow', { n: t.life })}`}
              {t.lethal ? ` · ${tw('sp.lethal')}` : ''}
            </Text>
          ))}
          {onOpen ? <Text style={styles.hint}>{tw('combat.tapHint')}</Text> : null}
        </ScrollView>
      </View>
    </View>
  );
});

const createStyles = tableStyles((T) => ({
  // Top right: clear of the stack (top left), the play feed (left) and the hand arc with the commander (bottom left).
  wrap: { position: 'absolute', right: 8, top: 8, maxHeight: '55%', zIndex: Z.combat },
  // Game over: centred on the table, over everything drawn there (the table area is already inside the safe area).
  wrapOver: { position: 'absolute', left: 12, right: 12, top: 12, bottom: 12, alignItems: 'center', justifyContent: 'center', zIndex: Z.combatOver },
  card: { padding: 8, borderRadius: 10, backgroundColor: T.panel, borderWidth: 2, borderColor: T.danger, gap: 2, flexShrink: 1 },
  cardCalm: { borderWidth: 1, borderColor: T.accent },
  titleCalm: { color: T.accent },
  chipCalm: { backgroundColor: T.panel, borderWidth: 1, borderColor: T.accent },
  cardOver: { width: '100%', maxWidth: 460, maxHeight: '100%', padding: 12 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  scrollBody: { gap: 0 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, paddingVertical: 4, borderTopWidth: 1, borderTopColor: T.line },
  headRow: { borderTopWidth: 0, paddingVertical: 2 },
  rowPressed: { backgroundColor: T.raised },
  cell: { fontFamily: T.font, color: T.text, fontSize: 12 },
  headText: { fontFamily: T.fontMedium, color: T.muted, fontSize: 10 },
  colName: { flex: 1.2 },
  colAgainst: { flex: 1.5 },
  colDamage: { width: 66 },
  colDied: { flex: 0.9 },
  nameText: { fontFamily: T.fontMedium, color: T.text },
  num: { fontFamily: T.fontMedium },
  diedText: { color: T.text },
  mutedText: { color: T.muted },
  total: { fontFamily: T.font, color: T.text, fontSize: 12, paddingVertical: 2 },
  hint: { fontFamily: T.font, color: T.muted, fontSize: 10, marginTop: 4 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontFamily: T.fontMedium, color: T.danger, fontSize: 13 },
  fold: { color: T.muted, fontSize: 18 },
  section: { fontFamily: T.fontMedium, color: T.muted, fontSize: 11, marginTop: 4 },
  line: { fontFamily: T.font, color: T.text, fontSize: 13 },
  dealt: { color: T.muted },
  // Under the turn pill.
  chip: { position: 'absolute', right: 8, top: 40, minHeight: 32, justifyContent: 'center', maxWidth: '75%', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: T.danger, zIndex: Z.combat },
  chipText: { fontFamily: T.fontMedium, color: T.text, fontSize: 12 },
}));
