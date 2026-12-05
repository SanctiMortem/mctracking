/**
 * F01 / J38: the phone-side helpers run on a seat's redacted view, where other players' hands and
 * every library are placeholder ids with no card behind them. None of them may throw. This runs
 * every helper the rules-engine UI calls (card menu timing, pay sheet sources, tap picker, auto
 * advance, combat marks, damage plan, sick marks, keyword icons, P/T) on each seat's view, mid-combat.
 */
import { combatLines, combatMarks, sickCreatures } from '@/components/table/combatMarks';
import { combatPanelLines } from '@/components/table/CombatPanel';
import { iconLines, keywordIcons } from '@/components/table/cardIcons';
import { ptOf } from '@/components/table/pt';
import { canAct } from '@/rules/engine/autopass';
import { charsFor, summoningSick } from '@/rules/engine/characteristics';
import { damagePlan } from '@/rules/engine/combat';
import type { RulesSnapshot } from '@/rules/engine/live';
import { manaFromEffects } from '@/rules/engine/mana';
import { timingProblem } from '@/rules/engine/timing';
import { JudgeTable, type Spec } from './judgeSimTable';

const CARDS: Record<string, Spec> = {
  Bear: ['Creature — Bear', '{1}{G}', ['2', '2'], ''],
  Elf: ['Creature — Elf', '{G}', ['1', '1'], '{T}: Add {G}.'],
  Bolt: ['Instant', '{R}', null, 'Bolt deals 3 damage to any target.'],
};

it('every phone helper works on every seat view, with hidden hands and libraries', () => {
  const g = new JudgeTable(CARDS, [{ hand: ['Bolt', 'Bear'], battlefield: ['Forest', 'Bear', 'Elf'] }, { hand: ['Bolt', 'Elf'], battlefield: ['Bear'] }, { hand: ['Bear'] }]);
  // Into combat: Gabo attacks with his Bear; the others are asked to block.
  for (let i = 0; i < 8 && !g.snap.pending; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
  if (g.question?.kind === 'choose_objects') g.answer([g.field(0, 'Bear')]);
  for (const seat of [0, 1, 2]) {
    const view = g.view(seat);
    const snap = view.rules as unknown as RulesSnapshot;
    const pv = { table: view, overlay: snap.overlay };
    const b = g.catalog.behaviourOf;
    const everything = view.players.flatMap((p) => Object.values(p.zones).flat());
    expect(everything.some((i) => i.startsWith('?'))).toBe(true); // the view really is redacted
    expect(() => {
      const chars = charsFor(pv, b);
      for (const iid of everything) { chars(iid); summoningSick(pv, chars, iid); }
      canAct(pv, b, seat);
      for (const iid of [...view.players[seat].zones.hand, ...view.players[seat].zones.battlefield]) {
        timingProblem(pv, { stack: snap.stack, pending: snap.pending, cleanupAgain: snap.cleanupAgain }, b, seat, iid, { kind: 'cast' });
        timingProblem(pv, { stack: snap.stack, pending: snap.pending, cleanupAgain: snap.cleanupAgain }, b, seat, iid, { kind: 'activate', index: 0, face: 0 });
      }
      for (const iid of view.players.flatMap((p) => p.zones.battlefield)) {
        const c = view.cards[iid];
        for (const a of b(c.copyOf ?? c.defId)?.faces[0].abilities ?? []) if (a.kind === 'activated') manaFromEffects(a.effects);
        keywordIcons(view, iid, { overlay: snap.overlay, behaviourOf: b });
        iconLines(view, iid, { overlay: snap.overlay, behaviourOf: b });
        ptOf(view, iid, { overlay: snap.overlay, behaviourOf: b });
      }
      combatMarks(view, seat);
      for (const p of view.players) combatLines(view, p.seat, seat);
      sickCreatures(view, b);
      damagePlan(pv, b);
      combatPanelLines(view, b, seat);
    }).not.toThrow();
  }
});
