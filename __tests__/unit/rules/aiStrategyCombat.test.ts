/** Strategy council: attacks and blocks through the real engine, one case for each mistake seen in the expert's games. */
import { viewFor } from '@/game/view';
import { AiPlayer } from '@/rules/ai/player';
import type { Ability, CardBehaviour } from '@/rules/behaviour/types';
import { kw, rec, table, type CardSpec } from './liveZonesKit';

describe('a face-down blocker', () => {
  it('blocks the attacker it was planned for, not the first one offered', () => {
    const cards: Record<string, CardSpec> = {
      Imp: ['Creature — Imp', '', ['3', '1'], 2, '{1}{R}'], Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'], Veil: ['Creature — Elf', '', ['3', '3'], 3, '{2}{G}'],
    };
    const g = table(cards, [['Imp', 'Bear'], ['Veil']], { Imp: rec('Imp', [kw('menace')]) }, false);
    g.put(0, 'Imp', 'Bear').put(1, 'Veil');
    const veil = g.field('Veil', 1)[0];
    g.t = { ...g.t, cards: { ...g.t.cards, [veil]: { ...g.t.cards[veil], faceDown: true } }, players: g.t.players.map((p) => (p.seat === 1 ? { ...p, life: 5 } : p)) };
    g.act({ kind: 'start', flow: 'auto' });
    const me = new AiPlayer(1, g.behaviourOf);
    g.act({ kind: 'pass', seat: 0 });
    for (let i = 0; i < 12; i++) {
      const q = g.question;
      if (q && /attack .*with which|attack with which/i.test(q.text)) { g.act({ kind: 'answer', seat: 0, answer: [...g.field('Imp'), ...g.field('Bear')] }); continue; }
      const a = me.decide(viewFor(g.t, 1));
      if (a) { g.act(a); if (/blocks which attacker/i.test(q?.text ?? '')) { expect(me.why).toMatch(/block Bear/); return; } continue; }
      g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    // (Asked once at most: with one attacker it can block there is nothing to choose.)
    expect(g.snap.overlay.combat?.attackers.find((x) => x.iid === g.field('Bear')[0])?.blocked).toBe(true);
  });
});

/** Seat 0's attack, decided by the computer: the names it sends. */
function attack(cards: Record<string, CardSpec>, recs: Record<string, CardBehaviour>, mine: string[], theirs: string[], life: number, tapped: string[] = []) {
  const g = table(cards, [mine, theirs], recs, false);
  g.put(0, ...mine).put(1, ...theirs);
  g.t = { ...g.t, cards: Object.fromEntries(Object.entries(g.t.cards).map(([k, c]) => [k, tapped.includes(g.t.defs[c.defId].name) ? { ...c, tapped: true } : c])), players: g.t.players.map((p) => (p.seat === 1 ? { ...p, life } : p)) };
  g.act({ kind: 'start', flow: 'auto' });
  for (let i = 0; i < 8 && !/attack .*with which/i.test(g.question?.text ?? ''); i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
  const a = new AiPlayer(0, g.behaviourOf).decide(viewFor(g.t, 0)) as { answer: string[] };
  return a.answer.map((i) => g.t.defs[g.t.cards[i].defId].name).sort();
}
const team = { quantifier: 'each', types: ['creature'], controller: 'you' } as const;
const BASE: Record<string, CardSpec> = { Giant: ['Creature — Giant', '', ['8', '8'], 7, '{6}{G}'], Judge: ['Creature — Angel', '', ['5', '5'], 7, '{6}{W}'], Titan: ['Creature — Giant', '', ['9', '9'], 9, '{8}{G}'], Goat: ['Creature — Goat', '', ['4', '4'], 6, '{5}{G}'], Pup: ['Creature — Dog', '', ['1', '1'], 1, '{G}'], Ogre: ['Creature — Ogre', '', ['4', '4'], 4, '{3}{G}'], Wall: ['Creature — Wall', '', ['2', '5'], 3, '{2}{G}'] };

describe('what the whole attack does', () => {
  it('damage doubled by a permanent of mine: 2 x (8 + 5) is lethal at 24 with nobody to block (game B-YA-104)', () => {
    const recs = { Judge: rec('Judge', [{ kind: 'replacement', effect: { kind: 'multiply', what: 'damage', factor: 2, to: { quantifier: 'a', noun: 'permanent', controller: 'opponent', orPlayer: 'opponent' } } } as Ability]) };
    expect(attack(BASE, recs, ['Giant', 'Judge'], ['Titan', 'Titan'], 24, ['Titan'])).toEqual(['Giant', 'Judge']);
  });
  it('an attack trigger that gives the team +X/+X and trample makes a lethal attack of small creatures', () => {
    const recs = { Goat: rec('Goat', [{ kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'this' } }, effects: [{ kind: 'grant', what: team, keywords: ['trample'], duration: 'end_of_turn' }, { kind: 'pump', what: team, power: { aggregate: 'greatest', stat: 'power', among: team }, toughness: { aggregate: 'greatest', stat: 'power', among: team }, duration: 'end_of_turn' }] } as unknown as Ability]) };
    expect(attack(BASE, recs, ['Goat', 'Pup', 'Pup', 'Pup'], ['Wall'], 16)).toEqual(['Goat', 'Pup', 'Pup', 'Pup']);
  });
  it('another combat after this one counts: 2 x (8 + 5) is lethal at 26', () => {
    const recs = { Judge: rec('Judge', [{ kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'this' } }, firstTimeEachTurn: true, effects: [{ kind: 'untap', what: team }, { kind: 'extra_combat' }] } as unknown as Ability]) };
    expect(attack(BASE, recs, ['Giant', 'Judge'], ['Titan', 'Titan'], 26, ['Titan'])).toEqual(['Giant', 'Judge']);
  });
});

describe('mana creatures', () => {
  it('stay at home, but attack when that ends the game', () => {
    const recs = { Pup: rec('Pup', [{ kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['{G}'] }], isManaAbility: true } as Ability]) };
    expect(attack(BASE, recs, ['Giant', 'Pup', 'Pup'], ['Wall'], 30, ['Wall'])).toEqual(['Giant']);
    expect(attack(BASE, recs, ['Giant', 'Pup', 'Pup'], ['Wall'], 10, ['Wall'])).toEqual(['Giant', 'Pup', 'Pup']);
  });
});

describe('what the attack gives its own creatures, and what a creature holds back (bot council)', () => {
  const elves: Record<string, CardSpec> = { Elfin: ['Creature — Elf', '', ['3', '2'], 2, '{1}{G}'], Chief: ['Creature — Elf', '', ['2', '3'], 3, '{2}{G}'], Brute: ['Creature — Ogre', '', ['4', '5'], 5, '{4}{R}'] };
  const chief = rec('Chief', [{ kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'one_or_more', controller: 'you', subtypes: ['Elf'] } }, effects: [{ kind: 'grant', what: { quantifier: 'that' }, keywords: ['deathtouch'], duration: 'end_of_turn' }] } as never]);
  it('"whenever one or more Elves you control attack, they gain deathtouch": they attack into bigger creatures', () => {
    expect(attack(elves, { Chief: chief }, ['Elfin', 'Elfin', 'Chief'], ['Brute'], 30).length).toBeGreaterThan(0);
    expect(attack(elves, {}, ['Elfin'], ['Brute'], 30)).toEqual([]);
  });
});
