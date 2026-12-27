/**
 * Combat on every phone (rules engine on): once blockers are declared, the damage about to be dealt
 * as plain lines — "Cobra deals 3 to Bear", "Cobra: 2 tramples over to Ana", "Unblocked: Kaalia
 * deals 2 to you" — and, once dealt, what was dealt, until the turn's cleanup. The plan is the
 * engine's own (rules/engine/combat.ts damagePlan) run on this phone's copy of the state; while the
 * attacking player divides damage it shows the engine's division, and the dealt lines show theirs.
 */
import { memo, useMemo } from 'react';
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';

import type { SeatId, TableState } from '@/game';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { damagePlan, damageWords, plannedDamage } from '@/rules/engine/combat';
import type { BehaviourOf } from '@/rules/engine/run';
import { snapshotOf } from '@/rules/engine/live';
import type { CombatState } from '@/rules/state/overlay';

import { cardName, whomName } from './combatMarks';
import { combatTable } from './combatTable';
import { tableStyles } from './Sheet';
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
    plan = plannedDamage({ table: state, overlay: snap.overlay }, behaviourOf).map((l) => damageWords(l, (iid) => cardName(state, iid), seat));
    if (p.firstStrike && plan.length) plan = plan.map((l) => `First strike · ${l}`);
  }
  if (!plan.length && !dealt.length) return null;
  const attacker = state.players[done.attackingSeat]?.name ?? '';
  return { title: combat ? `Combat · ${done.attackingSeat === viewer ? 'you attack' : `${attacker} attacks`}` : 'Last combat', plan, dealt };
}

export const CombatPanel = memo(function CombatPanel({ state, behaviourOf, over, onOpen, open = true, reread = false, onFold, onCloseOver }: {
  state: TableState;
  behaviourOf: BehaviourOf;
  /** This player is out, or the game is over: the combat as a card on top of the table, centred and scrollable, until it is closed. */
  over?: boolean;
  onCloseOver?: () => void;
  /** A row was tapped: show that card's details. */
  onOpen?: (iid: string) => void;
  /** Closed, the line above the buttons says it in short and opens it (EventLine.tsx; UX-02: open, it covers most of a phone's table). */
  open?: boolean;
  /** An earlier turn's combat was opened: that one starts closed on every screen, it must not cover the turn being played. */
  reread?: boolean;
  onFold?: (earlier: boolean) => void;
}) {
  const styles = useThemedStyles(createStyles);
  const calm = useCombatLook() === 'calm';
  const { width: winW } = useWindowDimensions();
  const table = useMemo(() => combatTable(state, behaviourOf), [state, behaviourOf]);
  const shown = table?.earlier ? reread : open;
  const outside = useOutside('combat', !!table && shown && !over, () => onFold?.(!!table?.earlier));
  if (!table || (!shown && !over)) return null;
  const diedWord = tw(table.planned ? 'sq.diesCol' : 'combat.died');
  return (
    // Above the table's layers (the hand, the stack, the play feed), under a card's details (layers.ts).
    <View style={over ? styles.wrapOver : [styles.wrap, { width: Math.min(360, winW - 16) }]} pointerEvents="box-none" testID={over ? 'combat-over' : 'combat-panel'} {...outside}>
      <View style={[styles.card, calm && styles.cardCalm, over && styles.cardOver]}>
        <View style={styles.head}>
          <Text style={[styles.title, calm && styles.titleCalm]}>{`⚔ ${table.title}`}</Text>
          {over ? <Pressable onPress={onCloseOver} hitSlop={12} accessibilityRole="button" accessibilityLabel={tw('combat.close')} testID="combat-close" style={({ pressed }) => [styles.close, pressed && styles.rowPressed]}><Text style={styles.closeText}>✕</Text></Pressable> : <Pressable onPress={() => onFold?.(!!table.earlier)} hitSlop={10} accessibilityRole="button" accessibilityLabel={tw('combat.fold')}><Text style={styles.fold}>–</Text></Pressable>}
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
  close: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: T.line, backgroundColor: T.raised },
  closeText: { fontFamily: T.fontMedium, color: T.text, fontSize: 15 },
  fold: { color: T.muted, fontSize: 18 },
  section: { fontFamily: T.fontMedium, color: T.muted, fontSize: 11, marginTop: 4 },
  line: { fontFamily: T.font, color: T.text, fontSize: 13 },
  dealt: { color: T.muted },
  // Under the turn pill.
}));
