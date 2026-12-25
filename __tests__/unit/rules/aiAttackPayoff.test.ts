/**
 * PC-69: attacking with creatures whose attack is worth something (rules/ai/player.ts `attackGain`, `wouldAttack`), and the
 * reason for every creature that stays home. Made-up boards; real commanders by name, with the council's records.
 */
import { apply } from '@/game/core';
import { viewFor } from '@/game/view';
import { aiStep } from '@/rules/ai/driver';
import { AiPlayer, type AiOptions } from '@/rules/ai/player';
import type { CardBehaviour } from '@/rules/behaviour/types';
import type { RulesAction } from '@/rules/engine/live';
import RECORDS from '@/rules/data/records.json';
import { kw, rec, table, type CardSpec } from './liveZonesKit';
import type { LiveTable } from './liveTable';

const record = (name: string) => Object.values(RECORDS as unknown as Record<string, CardBehaviour>).find((r) => r.name === name)!;
const RAPH = 'Raph & Mikey, Troublemakers', KAALIA = 'Kaalia of the Vast', WARLEADER = 'Aurelia, the Warleader', RHYTHM = 'Rhythm of the Wild';
const CARDS: Record<string, CardSpec> = {
  [RAPH]: ['Legendary Creature — Mutant Ninja Turtle', '', ['7', '7'], 7, '{5}{G}{G}'],
  [KAALIA]: ['Legendary Creature — Human Cleric', '', ['2', '2'], 4, '{1}{G}{G}{G}'],
  [WARLEADER]: ['Legendary Creature — Angel', '', ['3', '4'], 6, '{2}{G}{G}{G}{G}'],
  [RHYTHM]: ['Enchantment', '', undefined, 3, '{1}{G}{G}'],
  'Big Angel': ['Creature — Angel', '', ['8', '8'], 8, '{7}{G}'],
  Sprout: ['Creature — Saproling', '', ['1', '1'], 1, '{G}'],
  Gardener: ['Creature — Treefolk', '', ['5', '5'], 5, '{4}{G}'],
  Tracker: ['Creature — Human Scout', '', ['3', '2'], 3, '{2}{G}'],
  Titan: ['Creature — Giant', '', ['9', '9'], 8, '{7}{G}'],
  Hawk: ['Creature — Bird', '', ['2', '3'], 3, '{2}{G}'],
  Charger: ['Creature — Beast', '', ['6', '6'], 6, '{5}{G}'],
  Idol: ['Creature — Golem', '', ['4', '4'], 6, '{5}{G}'],
  Wall: ['Creature — Wall', '', ['9', '9'], 5, '{4}{G}'],
  Muse: ['Creature — Spirit', '', ['0', '9'], 5, '{4}{G}'],
  Mechanic: ['Creature — Human', '', ['0', '9'], 5, '{4}{G}'],
  Guard: ['Creature — Knight', '', ['6', '6'], 6, '{5}{G}'],
  Slug: ['Creature — Beast', '', ['5', '6'], 7, '{6}{G}'],
};
const RECS: Record<string, CardBehaviour> = {
  ...Object.fromEntries([RAPH, KAALIA, WARLEADER, RHYTHM].map((n) => [n, record(n)])),
  Hawk: rec('Hawk', [kw('flying')]),
  Charger: rec('Charger', [kw('haste')]),
  Guard: rec('Guard', [kw('vigilance')]),
  // Untap all creatures you control during each other player's untap step.
  Muse: rec('Muse', [{ kind: 'static', effect: { kind: 'untap_during', what: { quantifier: 'each', types: ['creature'], controller: 'you' }, when: 'each_other_untap_step' } } as never]),
  // At the beginning of your end step, untap each other creature you control.
  Mechanic: rec('Mechanic', [{ kind: 'triggered', event: { on: 'step', step: 'end', whose: 'your' }, effects: [{ kind: 'untap', what: { quantifier: 'another_each', types: ['creature'], controller: 'you' } }] }]),
  Wall: rec('Wall', [kw('defender')]),
  Idol: rec('Idol', [kw('indestructible')]),
};
const many = (n: string, k: number) => Array<string>(k).fill(n);
const ai = (g: LiveTable, opts: AiOptions = {}, seat = 0) => new AiPlayer(seat, g.behaviourOf, opts);
const decide = (g: LiveTable, p: AiPlayer) => p.decide(viewFor(g.t, p.seat));
/** Seat 0: `hand` and `field`; seat 1: `theirs`; the engine on, seat 0's main phase 1. */
function scene(hand: string[], field: string[], theirs: string[], life: [number, number] = [40, 40]) {
  const g = table(CARDS, [[...field, ...hand], theirs], RECS, false);
  g.put(0, ...field); if (theirs.length) g.put(1, ...theirs);
  g.act({ kind: 'start', flow: 'auto' });
  g.t = { ...g.t, players: g.t.players.map((p, i) => ({ ...p, life: life[i] })) };
  return g;
}
const toAttack = (g: LiveTable) => { for (let i = 0; i < 6 && !/attack .*with which/i.test(g.question?.text ?? ''); i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); return g; };
const attack = (g: LiveTable, p = ai(g)) => (decide(toAttack(g), p) as Extract<RulesAction, { kind: 'answer' }>).answer as string[];
const HORDE = [...many('Sprout', 10), 'Gardener', 'Tracker'];

describe('PC-69: a creature whose attack brings something attacks', () => {
  it('cast in main 1 with haste, into a horde of 1/1s and two that would kill it together: it attacks', () => {
    const g = scene([RAPH], many('Forest', 7), HORDE);
    const p = ai(g);
    for (let i = 0; i < 30 && !g.snap.overlay.combat?.attackers.length; i++) {
      const seat = g.snap.pending?.seat ?? g.snap.stack.priority ?? 0;
      g.t = aiStep(g.t, seat, seat === 0 ? p : ai(g, {}, 1), g.behaviourOf)!.events.reduce(apply, g.t);
      if (g.t.step === 'main2') break;
    }
    expect(g.snap.overlay.combat?.attackers.map((a) => a.iid)).toContain(g.field(RAPH)[0]);
  });
  it('1/1s alone are no reason to stay home for a big creature', () => {
    const g = scene([], ['Charger'], many('Sprout', 8));
    expect(attack(g)).toEqual(g.field('Charger'));
  });
  it('indestructible ones, past a wall bigger than they are; one alone keeps a 9/9 off instead', () => {
    const g = scene([], ['Idol', 'Idol', 'Idol'], ['Wall']);
    expect(attack(g)).toEqual(g.field('Idol'));
    const held = scene([], ['Idol'], ['Titan']);
    expect(attack(held)).toEqual([]);
  });
  it('a flyer that puts a creature from hand onto the battlefield attacking: past a flyer that would kill it, only with one in hand', () => {
    const withAngel = scene(['Big Angel'], [KAALIA], ['Hawk']);
    expect(attack(withAngel)).toEqual(withAngel.field(KAALIA));
    const without = scene([], [KAALIA], ['Hawk']);
    expect(attack(without)).toEqual([]);
  });
  it('one that untaps the team for another combat is cast before a bigger creature, and attacks', () => {
    const g = scene([WARLEADER, 'Slug'], many('Forest', 7), []);
    const p = ai(g);
    expect(decide(g, p)).toMatchObject({ kind: 'cast', iid: g.hand(WARLEADER) });
    expect(p.why).toMatch(/haste: it attacks this turn/);
  });
  it('riot: haste when it would attack this turn, the counter when it would not', () => {
    for (const [theirs, want] of [[[], 1], [['Titan'], 0]] as [string[], number][]) {
      const g = scene(['Slug'], [...many('Forest', 7), RHYTHM], theirs);
      const p = ai(g);
      let got: unknown;
      for (let i = 0; i < 12 && got === undefined; i++) {
        const seat = g.snap.pending?.seat ?? g.snap.stack.priority ?? 0;
        const asked = /riot/.test(g.question?.text ?? '');
        const st = aiStep(g.t, seat, seat === 0 ? p : ai(g, {}, 1), g.behaviourOf)!;
        if (asked && st.action?.kind === 'answer') got = st.action.answer;
        g.t = st.events.reduce(apply, g.t);
      }
      expect([theirs, got]).toEqual([theirs, want]);
    }
  });
});

describe('PC-69: it still holds back', () => {
  it('a hasty creature that would die for nothing, and says to what', () => {
    const g = scene([], ['Charger'], ['Titan']);
    const p = ai(g);
    expect(attack(g, p)).toEqual([]);
    expect(p.stayedHome).toEqual([{ what: 'Charger', why: expect.stringMatching(/would kill it for too little \(Titan/) }]);
  });
  it('against a swing back that staying home prevents; not when it would be deadly anyway', () => {
    const held = scene([], [RAPH], many('Gardener', 2), [8, 40]);
    const p = ai(held);
    expect(attack(held, p)).toEqual([]);
    expect(p.stayedHome[0].why).toMatch(/swing back/);
    const lost = scene([], [RAPH], many('Sprout', 20), [8, 40]);
    expect(attack(lost)).toEqual(lost.field(RAPH));
  });
  it('the plan\'s aim weighs it: a defensive plan stays home where an aggressive one attacks', () => {
    const plan = (how: string) => ({ v: 1, strategy: '', cards: [{ name: RAPH, role: 'payoff', priority: 9 }], rules: [], mulligan: { minLands: 2, maxLands: 5, wants: [] }, targets: [], attack: how, ways: [] }) as unknown as AiOptions['plan'];
    const go = (how: string) => { const g = scene([], ['Hawk', 'Tracker'], ['Gardener', 'Charger'], [24, 20]); return attack(g, ai(g, { plan: plan(how) })).length; };
    expect([go('aggressive'), go('defensive')]).toEqual([1, 0]);
  });
});

describe('PC-69: the decision log names every attacker left home', () => {
  it('all of them, copies together, past the five of `considered`; and the step carries it', () => {
    const names = ['Sprout', 'Sprout', 'Sprout', 'Tracker', 'Gardener', 'Charger', 'Slug', 'Hawk'];
    const g = toAttack(scene([], names, ['Titan', 'Titan', 'Titan', 'Titan', 'Titan', 'Hawk', 'Hawk'], [200, 40]));
    const st = aiStep(g.t, 0, ai(g), g.behaviourOf)!;
    const out = (st.action as Extract<RulesAction, { kind: 'answer' }>).answer as string[];
    const home = new Set(names.filter((n) => g.field(n).some((i) => !out.includes(i))));
    expect(home.size).toBeGreaterThan(4);
    expect(new Set(st.stayedHome!.map((x) => x.what.replace(/ ×\d+$/, '')))).toEqual(home);
    expect(st.stayedHome!.every((x) => x.why.length > 5)).toBe(true);
  });
});

describe('PC-72: only what will be untapped on their turn counts as a blocker against the swing back', () => {
  const tap = (g: LiveTable, iids: string[]) => { g.t = { ...g.t, cards: { ...g.t.cards, ...Object.fromEntries(iids.map((i) => [i, { ...g.t.cards[i], tapped: true }])) } }; return g; };
  // Three tapped 5/5 (no blockers now, they untap for the swing back) at 14 life: with the Charger and one Tracker home 5 gets through, with a Tracker alone 10, with neither 15.
  const at = (mine: string[], tapped: string[], theirs = many('Gardener', 3)) => { const g = scene([], mine, theirs, [14, 40]); return tap(g, [...g.field('Gardener', 1), ...tapped.flatMap((n) => g.field(n))]); };
  it('a creature tapped for mana is no blocker: the attacker stays home; untapped, it attacks', () => {
    const free = at(['Charger', 'Tracker'], []), used = at(['Charger', 'Tracker'], ['Tracker']);
    expect(attack(free)).toHaveLength(1); // one goes, the other blocks
    const p = ai(used);
    expect(attack(used, p)).toEqual([]);
    expect(p.stayedHome).toEqual([{ what: 'Charger', why: 'kept home against the swing back' }]);
  });
  it('vigilance, untapping in their untap step or at my end step: they attack and still block', () => {
    for (const mine of [['Guard'], ['Charger', 'Muse'], ['Charger', 'Mechanic']]) {
      const g = at([...mine, 'Tracker'], ['Tracker', ...mine.slice(1)]);
      expect([mine, attack(g)]).toEqual([mine, g.field(mine[0])]);
    }
  });
  it('with everything tapped for mana and a horde that kills it anyway, a creature with an attack trigger still goes', () => {
    const g = scene([], [RAPH, ...many('Sprout', 6)], HORDE, [10, 40]);
    tap(g, g.field('Sprout'));
    expect(attack(g)).toEqual(g.field(RAPH));
  });
});
