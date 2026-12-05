/**
 * J05 (122.1b) and J16 (111.4) in combat: a lifelink counter gains life when it deals damage; a
 * token created with flying can't be blocked by a creature without flying or reach.
 */
import { declareBlockers } from '@/rules/engine/combat';
import { JudgeTable, type Spec } from './judgeSimTable';

const CARDS: Record<string, Spec> = {
  Bear: ['Creature — Bear', '{1}{G}', ['2', '2'], ''],
  Gift: ['Instant', '{B}', null, 'Put a lifelink counter on target creature.'],
  Thopterist: ['Sorcery', '{G}', null, 'Create a 1/1 colorless Thopter artifact creature token with flying.'],
};

it('a lifelink counter: combat damage gains its controller that much life', () => {
  const g = new JudgeTable(CARDS, [{ hand: ['Gift'], battlefield: ['Bear', 'Swamp'] }, {}]);
  g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Gift'), pay: { sources: [{ iid: g.field(0, 'Swamp'), index: 0 }] } });
  if (g.question) g.answer([g.field(0, 'Bear')]);
  g.passAll();
  for (let i = 0; i < 8 && !g.snap.pending; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
  g.answer([g.field(0, 'Bear')]);
  for (let i = 0; i < 12 && g.t.step !== 'main2'; i++) { if (g.question) g.answer(g.question.kind === 'choose_objects' ? [] : 0); else g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! }); }
  expect([g.t.players[0].life, g.t.players[1].life]).toEqual([42, 38]);
});

it("a Thopter token with flying can't be blocked by a Bear", () => {
  const g = new JudgeTable(CARDS, [{ hand: ['Thopterist'], battlefield: ['Forest'] }, { battlefield: ['Bear'] }]);
  g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Thopterist'), pay: { sources: [{ iid: g.field(0, 'Forest'), index: 0 }] } }).passAll();
  const thopter = g.t.players[0].zones.battlefield.find((i) => g.t.cards[i].isToken)!;
  const view = { table: g.t, overlay: { ...g.snap.overlay, combat: { attackingSeat: 0, attackers: [{ iid: thopter, defender: 1, blocked: false, blockedBy: [] }], blockers: {}, damageSteps: 1, struckFirst: [] } } } as never;
  expect(declareBlockers(view, g.catalog.behaviourOf, [{ blocker: g.field(1, 'Bear'), attacker: thopter }]).problems.length).toBeGreaterThan(0);
});
