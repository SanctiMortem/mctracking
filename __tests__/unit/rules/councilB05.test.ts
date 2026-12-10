/**
 * Rules council, block B05 (combat, 506-510, and attacking several players, 802): what the
 * author's scenes got wrong, each pinned here on the phone path with made-up cards.
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { type CardSpec, type LiveTable, type Q, life, nameOf, rec, setup, spell, table } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Drake: ['Creature — Drake', '', ['5', '5'], 6],
  Walker: ['Legendary Planeswalker — Test', ''],
  Seize: ['Instant', 'Gain control of target creature until end of turn.'],
  Usurp: ['Instant', 'Gain control of target planeswalker.'],
  Petrify: ['Instant', ''],
  Recall: ['Instant', ''],
};
const RECORDS: Record<string, CardBehaviour> = {
  Petrify: spell('Petrify', [{ kind: 'becomes', what: { quantifier: 'target', types: ['creature'] }, setTypes: ['artifact'], duration: 'end_of_turn' }]),
  Recall: spell('Recall', [{ kind: 'remove_from_combat', what: { quantifier: 'target', types: ['creature'] } }]),
};

type Answer = (q: Q, g: LiveTable) => unknown;
/** Answer questions with `answer` (undefined: nobody / the first option) and pass priority, until `stop`. */
function run(g: LiveTable, answer: Answer, stop: (g: LiveTable) => boolean, asked: string[] = []) {
  for (let i = 0; i < 60; i++) {
    if (stop(g)) return g;
    const s = g.snap;
    if (s.pending) {
      const q = g.question!;
      asked.push(`${s.pending.seat}: ${q.text}`);
      let a = answer(q, g);
      if (a === undefined) a = q.kind === 'choose_objects' ? [] : q.kind === 'choose_option' ? 0 : q.kind === 'divide' ? q.preset : true;
      g.act({ kind: 'answer', seat: s.pending.seat, answer: a as never });
      continue;
    }
    if (s.stack.priority === null) throw new Error(`nobody has priority in ${g.t.step}`);
    g.act({ kind: 'pass', seat: s.stack.priority });
  }
  throw new Error(`did not get there: ${g.t.step} ${g.snap.pending?.text ?? ''}`);
}
const at = (step: string) => (g: LiveTable) => g.t.step === step && !g.snap.pending;
const named = (g: LiveTable, q: Q, ...names: string[]) => (q.kind === 'choose_objects' ? q.among.filter((i) => names.includes(nameOf(g, i))) : []);
/** Attack with these creatures (each at the option matching `whom`, when asked), block with those. */
const fight = (attackers: string[], blockers: string[] = [], whom: RegExp = /./): Answer => (q, g) => {
  if (/attack.* with which/.test(q.text)) return named(g, q, ...attackers);
  if (q.kind === 'choose_option' && /attacks? whom/.test(q.text)) return Math.max(0, q.options.findIndex((o) => whom.test(o)));
  if (/block with which/.test(q.text)) return named(g, q, ...blockers);
  if (q.kind === 'choose_objects' && /blocks which attackers/.test(q.text)) return q.among;
  return undefined;
};
/** Cast an instant from hand ("I paid myself"), aimed at the named permanent, and let it resolve. */
function fire(g: LiveTable, seat: number, name: string, target: string) {
  for (let k = 0; k < 4 && g.snap.stack.priority !== seat; k++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  g.act({ kind: 'cast', seat, iid: g.hand(name, seat), pay: { self: true } });
  // (Once it has resolved the step may carry on by itself: a combat question is left for the test.)
  for (let i = 0; i < 12 && (g.snap.pending ? !/block with|attack|Combat damage|divide/.test(g.snap.pending.text) : g.snap.stack.items.length > 0); i++) {
    const s = g.snap;
    if (s.pending) g.act({ kind: 'answer', seat: s.pending.seat, answer: (g.question!.kind === 'choose_objects' ? g.question!.among.filter((x) => nameOf(g, x) === target).slice(0, 1) : true) as never });
    else g.act({ kind: 'pass', seat: s.stack.priority! });
  }
  return g;
}
const combat = (g: LiveTable) => g.snap.overlay.combat;
const loyalty = (g: LiveTable, seat = 1) => g.t.cards[g.t.players.flatMap((p) => p.zones.battlefield).find((i) => nameOf(g, i) === 'Walker')!]?.counters.loyalty ?? seat * 0;

describe('506.4: removed from combat', () => {
  const start = (hands: string[][], fields: string[][]) => {
    const g = table(CARDS, hands.map((h, i) => [...h, ...fields[i]]), RECORDS);
    fields.forEach((f, seat) => g.put(seat, ...f));
    g.act({ kind: 'start' });
    const w = g.field('Walker', 1)[0];
    if (w) setup(g, { type: 'counter', seat: 1, iid: w, kind: 'loyalty', delta: 4 });
    return g;
  };

  it('an attacker whose controller changes stops attacking and deals no damage', () => {
    const g = start([[], ['Seize']], [['Bear'], ['Forest']]);
    run(g, fight(['Bear']), at('declare_attackers'));
    expect(combat(g)?.attackers.map((a) => nameOf(g, a.iid))).toEqual(['Bear']);
    fire(g, 1, 'Seize', 'Bear');
    expect(combat(g)?.attackers ?? []).toEqual([]);
    run(g, fight([]), at('main2'));
    expect(life(g)).toEqual([40, 40]);
  });

  it('a blocker whose controller changes stops blocking: the attacker stays blocked, and neither is dealt damage', () => {
    const g = start([['Seize'], []], [['Bear', 'Forest'], ['Drake']]);
    run(g, fight(['Bear'], ['Drake']), at('declare_blockers'));
    fire(g, 0, 'Seize', 'Drake');
    expect(g.question?.text).toMatch(/^Combat damage: none/);
    run(g, fight([]), at('main2'));
    expect(g.field('Bear').length).toBe(1);
    expect(life(g)).toEqual([40, 40]);
  });

  it('506.4c: a planeswalker that changes controller stops being attacked; its old controller may still block, and unblocked it is dealt nothing', () => {
    const asked: string[] = [];
    const g = start([['Usurp'], []], [['Bear', 'Forest'], ['Walker', 'Ogre']]);
    run(g, fight(['Bear'], [], /Walker/), at('declare_attackers'));
    expect(combat(g)?.attackers[0].planeswalker).toBe(g.field('Walker', 1)[0]);
    fire(g, 0, 'Usurp', 'Walker');
    run(g, fight([]), at('main2'), asked);
    expect(asked.some((t) => /^1: Ana: block with which/.test(t))).toBe(true);
    expect(loyalty(g)).toBe(4);
    expect(life(g)).toEqual([40, 40]);
  });

  it('506.4c: the creature that attacked that planeswalker can still be blocked and fought', () => {
    const g = start([['Usurp'], []], [['Bear', 'Forest'], ['Walker', 'Ogre']]);
    run(g, fight(['Bear'], [], /Walker/), at('declare_attackers'));
    fire(g, 0, 'Usurp', 'Walker');
    run(g, fight([], ['Ogre']), at('main2'));
    expect(g.field('Bear')).toEqual([]);
    expect(loyalty(g)).toBe(4);
  });

  it('an attacker that stops being a creature is removed from combat', () => {
    const g = start([[], ['Petrify']], [['Bear'], ['Forest', 'Ogre']]);
    run(g, fight(['Bear'], ['Ogre']), at('declare_blockers'));
    fire(g, 1, 'Petrify', 'Bear');
    expect(combat(g)?.attackers ?? []).toEqual([]);
    run(g, fight([]), at('main2'));
    expect(g.field('Bear').length).toBe(1);
    expect(life(g)).toEqual([40, 40]);
  });

  it('510.1d: an attacker removed from combat by an effect is not dealt damage by the creature that was blocking it', () => {
    const g = start([['Recall'], []], [['Bear', 'Forest'], ['Ogre']]);
    run(g, fight(['Bear'], ['Ogre']), at('declare_blockers'));
    fire(g, 0, 'Recall', 'Bear');
    expect(combat(g)?.attackers ?? []).toEqual([]);
    run(g, fight([]), at('main2'));
    expect(g.field('Bear').length).toBe(1);
    expect(g.field('Ogre', 1).length).toBe(1);
  });
});

describe('802.4: defending players declare blockers in turn order', () => {
  it('the next player in turn order is asked first, whatever the order the attackers were declared in', () => {
    const asked: string[] = [];
    const g = table(CARDS, [['Bear', 'Ogre'], ['Elf'], ['Elf']], RECORDS);
    g.put(0, 'Bear', 'Ogre').put(1, 'Elf').put(2, 'Elf');
    g.act({ kind: 'start' });
    // The Bear, declared first, attacks Cara (seat 2); the Ogre attacks Ana (seat 1).
    run(g, (q, t) => {
      if (/attack.* with which/.test(q.text)) return named(t, q, 'Bear', 'Ogre');
      if (q.kind === 'choose_option' && /attack whom/.test(q.text)) return q.options.indexOf('Split them up');
      if (q.kind === 'choose_option' && /attacks whom/.test(q.text)) return q.options.findIndex((o) => (/Bear attacks/.test(q.text) ? /^Cara/ : /^Ana/).test(o));
      return undefined;
    }, at('main2'), asked);
    expect(g.snap.overlay.lastCombat?.attackers.map((a) => a.defender)).toEqual([2, 1]);
    expect(asked.filter((t) => /block with which/.test(t)).map((t) => t[0])).toEqual(['1', '2']);
    expect(life(g)).toEqual([40, 36, 38]);
  });
});
