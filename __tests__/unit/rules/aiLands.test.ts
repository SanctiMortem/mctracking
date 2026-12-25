/**
 * PC-73: a land that is a creature is weighed as the land it is. PC-74: a "you may" that goes round for ever is
 * declined. PC-75: removal that could only hit its own is not cast. Made-up cards, through the real engine.
 */
import { apply } from '@/game/core';
import { viewFor } from '@/game/view';
import { aiStep, waitingOn } from '@/rules/ai/driver';
import { AiPlayer } from '@/rules/ai/player';
import type { CardBehaviour } from '@/rules/behaviour/types';
import type { RulesAction } from '@/rules/engine/live';
import { kw, rec, spell, table, type CardSpec } from './liveZonesKit';
import type { LiveTable } from './liveTable';

const TARGET = { quantifier: 'target', types: ['creature'] };
const CARDS: Record<string, CardSpec> = {
  // Every Forest is a 1/1 creature that is still a land.
  Awakening: ['Enchantment', '', undefined, 4, '{3}{G}'],
  Gloom: ['Enchantment', '', undefined, 4, '{4}'],
  Gardener: ['Legendary Creature — Treefolk', '', ['5', '5'], 5, '{4}{G}'],
  Pup: ['Creature — Wolf', '', ['1', '1'], 1, '{G}'],
  Ghost: ['Creature — Spirit', 'Shroud', ['4', '4'], 5, '{4}{G}'],
  Bruiser: ['Creature — Giant', '', ['4', '4'], 5, '{4}{G}'],
  Sapling: ['Land — Forest', '', undefined, 0],
  Slay: ['Sorcery', '', undefined, 1, '{G}'],
  Slayer: ['Creature — Assassin', '', ['1', '1'], 1, '{G}'],
};
const RECS: Record<string, CardBehaviour> = {
  Awakening: rec('Awakening', [{ kind: 'static', effect: { kind: 'animate', what: { quantifier: 'each', subtypes: ['Forest'] }, addTypes: ['creature', 'land'], power: 1, toughness: 1, layer: '4' } } as never]),
  Ghost: rec('Ghost', [kw('shroud')]),
  Slay: spell('Slay', [{ kind: 'destroy', what: TARGET } as never]),
  Slayer: rec('Slayer', [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, optional: true, effects: [{ kind: 'destroy', what: TARGET }] } as never]),
  // Creatures the opponents control get −2/−2.
  Gloom: rec('Gloom', [{ kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'each', types: ['creature'], controller: 'opponent' }, power: -2, toughness: -2, layer: '7c' } } as never]),
};
const many = (n: string, k: number) => Array<string>(k).fill(n);
function scene(hand: string[], field: string[], theirs: string[], life = 40, theirLife = 40) {
  const g = table(CARDS, [[...field, ...hand], theirs], RECS, false);
  if (field.length) g.put(0, ...field);
  if (theirs.length) g.put(1, ...theirs);
  g.act({ kind: 'start', flow: 'auto' });
  g.t = { ...g.t, players: g.t.players.map((p, i) => ({ ...p, life: i ? theirLife : life })) };
  return g;
}
const ai = (g: LiveTable, seat = 0) => new AiPlayer(seat, g.behaviourOf);
const chars = (p: AiPlayer, g: LiveTable) => (p as unknown as { charsOf(v: unknown): never }).charsOf(viewFor(g.t, p.seat));
const attack = (g: LiveTable) => { const p = ai(g), v = viewFor(g.t, 0); return p.attackers(v, { kind: 'choose_objects', seat: 0, among: [...g.field('Forest'), ...g.field('Pup')], min: 0, max: 9, text: '' }, chars(p, g)); };
const block = (g: LiveTable, attackers: string[]) => {
  const p = ai(g), v = viewFor(g.t, 0), s = g.snap;
  const combat = { attackers: attackers.map((iid) => ({ iid, defender: 0 })), blocks: {} };
  return p.blockers(v, { kind: 'choose_objects', seat: 0, among: [...g.field('Forest')], min: 0, max: 9, text: '' }, { ...s, overlay: { ...s.overlay, combat } } as never, chars(p, g));
};
function turn(g: LiveTable) {
  const ps = [ai(g), ai(g, 1)], done: RulesAction[] = [], at = g.t.turn;
  for (let i = 0; i < 300 && g.t.turn === at; i++) {
    const seat = waitingOn(g.t) ?? 0;
    const step = aiStep(g.t, seat, ps[seat], g.behaviourOf)!;
    if (step.action) done.push(step.action);
    g.t = step.events.reduce(apply, g.t);
  }
  return done;
}

describe('PC-73: a land that is a creature is worth a land', () => {
  it('doesn\u2019t attack into a creature that trades with it; does into an empty board, and for the win', () => {
    expect(attack(scene([], ['Awakening', ...many('Forest', 3)], ['Pup']))).toEqual([]);
    expect(attack(scene([], ['Awakening', ...many('Forest', 3)], []))).toHaveLength(3);
    expect(attack(scene([], ['Awakening', ...many('Forest', 3)], ['Pup'], 40, 2))).toHaveLength(3);
  });
  it('doesn\u2019t block a creature for a trade at a safe life; does to stay alive', () => {
    const g = scene([], ['Awakening', ...many('Forest', 3)], ['Pup', 'Bruiser']);
    expect(block(g, [...g.field('Pup', 1), ...g.field('Bruiser', 1)])).toEqual([]);
    const low = scene([], ['Awakening', ...many('Forest', 3)], ['Pup', 'Bruiser'], 4);
    expect(block(low, [...low.field('Pup', 1), ...low.field('Bruiser', 1)]).length).toBeGreaterThan(0);
  });
  it('is given up after a small creature', () => {
    const g = scene([], ['Awakening', ...many('Forest', 3), 'Pup'], []);
    const p = ai(g);
    expect(p.answer(viewFor(g.t, 0), { kind: 'choose_objects', seat: 0, among: [...g.field('Forest'), ...g.field('Pup')], min: 1, max: 1, text: 'sacrifice a creature' } as never, g.snap)).toEqual(g.field('Pup'));
  });
});

describe('PC-75: removal with only its own to hit', () => {
  it('their one creature has shroud: not cast; without shroud, cast on it', () => {
    const g = scene(['Slay'], ['Forest', 'Pup'], ['Ghost']);
    expect(ai(g).decide(viewFor(g.t, 0))).toMatchObject({ kind: 'pass' });
    const h = scene(['Slay'], ['Forest', 'Pup'], ['Bruiser']);
    expect(ai(h).decide(viewFor(h.t, 0))).toMatchObject({ kind: 'cast', iid: h.hand('Slay') });
  });
  it('"you may destroy target creature" with only its own: no', () => {
    const g = scene(['Slayer'], ['Forest', 'Pup'], []);
    expect(ai(g).decide(viewFor(g.t, 0))).toMatchObject({ kind: 'pass' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Slayer') });
    expect(turn(g).some((a) => a.kind === 'answer' && a.answer === false)).toBe(true);
    expect(g.field('Slayer')).toHaveLength(1);
    expect(g.field('Pup')).toHaveLength(1);
  });
});

describe('PC-74: 733.3, a loop with a choice in it', () => {
  it('"you may return it" that dies at once every time is declined after a few rounds, and the turn goes on', () => {
    // Whenever another creature you control dies, you may return it face down, a Forest: a 1/1 here, and under −2/−2 it dies again.
    const recs = { ...RECS, Gardener: rec('Gardener', [{ kind: 'triggered', event: { on: 'dies', what: { quantifier: 'another', types: ['creature'], controller: 'you' } }, optional: true, effects: [{ kind: 'return_from_graveyard', what: { quantifier: 'that' }, to: 'battlefield', faceDown: true, underControlOf: 'its_owner' }, { kind: 'becomes', what: { quantifier: 'that' }, setTypes: ['land', 'Forest'], duration: 'permanent' }] } as never]) };
    const g = table(CARDS, [['Gardener', 'Awakening', 'Relic', 'Pup'], ['Gloom']], recs, false);
    g.put(0, 'Gardener', 'Awakening', 'Relic').put(1, 'Gloom').act({ kind: 'start', flow: 'auto' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Pup') });
    const at = g.t.turn, done = turn(g);
    expect(g.t.turn).toBeGreaterThan(at);
    const yes = done.filter((a) => a.kind === 'answer' && a.answer === true).length;
    expect(yes).toBeGreaterThan(0);
    expect(yes).toBeLessThanOrEqual(3);
    expect(done.some((a) => a.kind === 'answer' && a.answer === false)).toBe(true);
  });
});

describe('PC-76: blocks go where they were planned when attackers share a name', () => {
  it('two Bruisers at 4 life, a Pup and a Slayer to block: one each, never both on the first', () => {
    const g = scene([], ['Pup', 'Slayer'], ['Bruiser', 'Bruiser'], 4);
    const p = ai(g);
    for (let i = 0; i < 400 && !(g.snap.overlay.combat && Object.keys(g.snap.overlay.combat.blockers).length); i++) {
      const q = g.question, seat = g.snap.pending?.seat ?? g.snap.stack.priority ?? 0;
      if (q && seat === 1) g.act({ kind: 'answer', seat, answer: q.kind === 'choose_objects' && /attack/.test(q.text) ? g.field('Bruiser', 1) : q.kind === 'choose_objects' ? [] : 0 });
      else if (q) { const st = aiStep(g.t, 0, p, g.behaviourOf)!; g.t = st.events.reduce(apply, g.t); }
      else g.act({ kind: 'pass', seat });
    }
    const blocked = Object.values(g.snap.overlay.combat?.blockers ?? {}).flat();
    expect(blocked.slice().sort()).toEqual(g.field('Bruiser', 1).slice().sort());
  });
});
