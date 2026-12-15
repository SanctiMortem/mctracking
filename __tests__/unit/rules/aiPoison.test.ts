/**
 * The computer and poison (Fynn's deck, 2026-12-15): ten poison counters win (704.5c), so its attack maths counts
 * them (infect, toxic, and "whenever a creature you control with deathtouch deals combat damage to a player, that
 * player gets two poison counters"), and its blocks chump an attacker that would bring it to ten.
 * Fynn's council record by name (no card text here); the rest made up.
 */
import { viewFor } from '@/game/view';
import { AiPlayer } from '@/rules/ai/player';
import type { CardBehaviour } from '@/rules/behaviour/types';
import type { RulesAction } from '@/rules/engine/live';
import { table, type CardSpec } from './liveZonesKit';
import type { LiveTable } from './liveTable';

const RECORDS = require('@/rules/data/records.json') as Record<string, { name: string; faces: CardBehaviour['faces'] }>;
const FYNN = 'Fynn, the Fangbearer';
const recs = { [FYNN]: { name: FYNN, faces: Object.values(RECORDS).find((r) => r.name === FYNN)!.faces } as unknown as CardBehaviour };
const CARDS: Record<string, CardSpec> = {
  [FYNN]: ['Legendary Creature — Human Warrior', '', ['1', '3'], 2, '{1}{G}'],
  Viper: ['Creature — Snake', 'Deathtouch', ['1', '1'], 1, '{G}'],
  Asp: ['Creature — Snake', 'Deathtouch', ['3', '3'], 3, '{2}{G}'],
  Plaguebeast: ['Creature — Phyrexian', 'Infect', ['3', '3'], 3, '{2}{G}'],
  Wurm: ['Creature — Wurm', '', ['6', '6'], 6, '{5}{G}'],
  Mouse: ['Creature — Mouse', '', ['1', '1'], 1, '{G}'],
};
const ai = (g: LiveTable, seat: number) => new AiPlayer(seat, g.behaviourOf);
const answerOf = (g: LiveTable, p: AiPlayer) => (p.decide(viewFor(g.t, p.seat)) as Extract<RulesAction, { kind: 'answer' }>).answer as string[];
const poison = (g: LiveTable, seat: number, n: number) => g.act({ kind: 'manual', seat, events: [{ type: 'poison', seat, delta: n }] });
const toAttack = (g: LiveTable) => { for (let i = 0; i < 6 && !/attack .*with which/i.test(g.question?.text ?? ''); i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); return g; };

describe('attacking for poison', () => {
  it('all in when the poison through the best blocks reaches ten, though life is high', () => {
    const g = table(CARDS, [[FYNN, 'Viper'], ['Wurm']], recs);
    g.put(0, FYNN, 'Viper').put(1, 'Wurm').act({ kind: 'start', flow: 'auto' });
    poison(g, 1, 8);
    toAttack(g);
    const p = ai(g, 0);
    expect([...answerOf(g, p)].sort()).toEqual([...g.field(FYNN), ...g.field('Viper')].sort());
    expect(p.why).toMatch(/ten poison/);
  });

  it('infect damage counts as poison, not life: an infect attacker into an open board finishes 7 poison', () => {
    const g = table(CARDS, [['Plaguebeast'], []], recs);
    g.put(0, 'Plaguebeast').act({ kind: 'start', flow: 'auto' });
    poison(g, 1, 7);
    toAttack(g);
    const p = ai(g, 0);
    expect(answerOf(g, p)).toEqual(g.field('Plaguebeast'));
    expect(p.why).toMatch(/ten poison/);
  });

  it('without poison sources, the same board is a plain life attack (no "ten poison")', () => {
    const g = table(CARDS, [['Wurm'], []], recs);
    g.put(0, 'Wurm').act({ kind: 'start', flow: 'auto' });
    poison(g, 1, 8);
    toAttack(g);
    const p = ai(g, 0);
    expect(answerOf(g, p)).toEqual(g.field('Wurm'));
    expect(p.why).not.toMatch(/poison/);
  });
});

describe('blocking poison', () => {
  /** Seat 0 attacks with `attackers`; the computer is seat 1, asked to block. */
  const attacked = (mine: string[], theirs: string[], poisoned: number) => {
    const g = table(CARDS, [theirs, mine], recs);
    g.put(0, ...theirs).put(1, ...mine).act({ kind: 'start', flow: 'auto' });
    poison(g, 1, poisoned);
    toAttack(g);
    g.act({ kind: 'answer', seat: 0, answer: theirs.filter((n) => n !== FYNN).flatMap((n) => g.field(n, 0)) });
    for (let i = 0; i < 3 && !(g.snap.pending?.seat === 1); i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 1 });
    expect(g.question?.text).toMatch(/block with which creatures/i);
    return g;
  };

  // (A 3/3 the Mouse can't kill: no trade to make, only the poison to stop.)
  it('chumps the deathtouch attacker whose Fynn trigger would bring it from 8 to ten poison, at 40 life', () => {
    const g = attacked(['Mouse'], [FYNN, 'Asp'], 8);
    expect(answerOf(g, ai(g, 1))).toEqual(g.field('Mouse', 1));
  });

  it('far from ten poison it does not chump the same attacker', () => {
    const g = attacked(['Mouse'], [FYNN, 'Asp'], 2);
    expect(answerOf(g, ai(g, 1))).toEqual([]);
  });

  it('infect: 3 poison incoming at 7 is lethal, so it chumps', () => {
    const g = attacked(['Mouse'], ['Plaguebeast'], 7);
    expect(answerOf(g, ai(g, 1))).toEqual(g.field('Mouse', 1));
  });
});
