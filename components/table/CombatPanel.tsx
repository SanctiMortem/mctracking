/**
 * Combat on every phone (rules engine on): once blockers are declared, the damage about to be dealt
 * as plain lines — "Cobra deals 3 to Bear", "Cobra: 2 tramples over to Ana", "Unblocked: Kaalia
 * deals 2 to you" — and, once dealt, what was dealt, until the turn's cleanup. The plan is the
 * engine's own (rules/engine/combat.ts damagePlan) run on this phone's copy of the state; while the
 * attacking player divides damage it shows the engine's division, and the dealt lines show theirs.
 */
import { memo, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import type { SeatId, TableState } from '@/game';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { damagePlan, damageWords } from '@/rules/engine/combat';
import type { BehaviourOf } from '@/rules/engine/run';
import { snapshotOf } from '@/rules/engine/live';
import type { CombatState } from '@/rules/state/overlay';

import { cardName, whomName } from './combatMarks';
import { tableStyles } from './Sheet';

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

export const CombatPanel = memo(function CombatPanel({ state, behaviourOf, over }: { state: TableState; behaviourOf: BehaviourOf; /** The game is over: the last combat's damage as a card on top of the table, centred and scrollable. */ over?: boolean }) {
  const styles = useThemedStyles(createStyles);
  const lines = useMemo(() => combatPanelLines(state, behaviourOf), [state, behaviourOf]);
  const [folded, setFolded] = useState(false);
  if (!lines) return null;
  if (folded && !over) {
    return (
      <Pressable style={styles.chip} onPress={() => setFolded(false)} accessibilityRole="button" accessibilityLabel="Show combat">
        <Text style={styles.chipText}>{`⚔ ${lines.title}`}</Text>
      </Pressable>
    );
  }
  return (
    // Above the table's layers (the hand arc, the stack, the play feed), never under them; a long list scrolls.
    <View style={over ? styles.wrapOver : styles.wrap} pointerEvents="box-none" testID={over ? 'combat-over' : 'combat-panel'}>
      <View style={[styles.card, over && styles.cardOver]} accessibilityLabel={`${lines.title}. ${[...lines.plan, ...lines.dealt].join('. ')}`}>
        <View style={styles.head}>
          <Text style={styles.title}>{`⚔ ${lines.title}`}</Text>
          {over ? null : <Pressable onPress={() => setFolded(true)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Fold the combat display"><Text style={styles.fold}>–</Text></Pressable>}
        </View>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollBody} showsVerticalScrollIndicator>
          {lines.plan.length ? <Text style={styles.section}>Before damage</Text> : null}
          {lines.plan.map((l, i) => <Text key={`p${i}`} style={styles.line}>{l}</Text>)}
          {lines.dealt.length ? <Text style={styles.section}>Dealt</Text> : null}
          {lines.dealt.map((l, i) => <Text key={`d${i}`} style={[styles.line, !over && styles.dealt]}>{l}</Text>)}
        </ScrollView>
      </View>
    </View>
  );
});

const createStyles = tableStyles((T) => ({
  // Top right: clear of the stack (top left), the play feed (left) and the hand arc with the commander (bottom left).
  wrap: { position: 'absolute', right: 8, top: 8, maxWidth: 280, maxHeight: '55%', zIndex: 35 },
  // Game over: centred on the table, over everything drawn there (the table area is already inside the safe area).
  wrapOver: { position: 'absolute', left: 12, right: 12, top: 12, bottom: 12, alignItems: 'center', justifyContent: 'center', zIndex: 60 },
  card: { padding: 8, borderRadius: 10, backgroundColor: T.panel, borderWidth: 2, borderColor: T.danger, gap: 2, flexShrink: 1 },
  cardOver: { width: '100%', maxWidth: 460, maxHeight: '100%', padding: 12 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  scrollBody: { gap: 2 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontFamily: T.fontMedium, color: T.danger, fontSize: 13 },
  fold: { color: T.muted, fontSize: 18 },
  section: { fontFamily: T.fontMedium, color: T.muted, fontSize: 11, marginTop: 4 },
  line: { fontFamily: T.font, color: T.text, fontSize: 13 },
  dealt: { color: T.muted },
  chip: { position: 'absolute', right: 8, top: 8, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: T.danger, zIndex: 35 },
  chipText: { fontFamily: T.fontMedium, color: T.text, fontSize: 12 },
}));
