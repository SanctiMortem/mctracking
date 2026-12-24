/**
 * Play council (2026-12-24): engine bugs found by real-card scenes, one describe block per finding id.
 * Made-up cards with records written like the council's (no printed card text).
 */
import { blockRestriction } from '@/rules/engine/combat';
import { chars, rec, setup, table, type CardSpec, type LiveTable } from './liveZonesKit';

/** Pass every question with the eager answer until the block question (or main 2) comes up; returns it. */
function toBlockQuestion(g: LiveTable) {
  for (let i = 0; i < 40 && g.question; i++) {
    if (g.question.kind === 'choose_objects' && /block with which creatures/i.test(g.question.text)) return g.question;
    g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: (g.question.kind === 'choose_objects' ? [] : true) as never });
  }
  return null;
}

describe('PC-01: "creatures with power less than this one\'s can\'t block" (Champion of Lambholt, 509.1b)', () => {
  const CARDS: Record<string, CardSpec> = {
    Champ: ['Creature — Human Warrior', '', ['3', '3'], 3, '{1}{G}{G}'],
    Mouse: ['Creature — Mouse', '', ['1', '1'], 1, '{G}'],
    Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
    Ox: ['Creature — Ox', '', ['3', '3'], 3, '{2}{G}'],
  };
  // "Creatures with power less than this creature's power can't block creatures you control."
  const RECORDS = {
    Champ: rec('Champ', [{ kind: 'static', effect: { kind: 'cant', action: 'block',
      what: { quantifier: 'each', types: ['creature'], stat: { stat: 'power', op: '<', value: { stat: 'power', of: { quantifier: 'this' } } } },
      whom: { quantifier: 'each', types: ['creature'], controller: 'you' } } }] as never),
  };
  const attackWithChamp = () => {
    const g = table(CARDS, [['Champ'], ['Mouse', 'Bear', 'Ox']], RECORDS, false);
    g.put(0, 'Champ');
    g.put(1, 'Mouse', 'Bear', 'Ox');
    g.act({ kind: 'start' });
    const champ = g.field('Champ')[0];
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: champ, defender: 1 }] } as never);
    return { g, champ };
  };

  it('a smaller creature is refused with a reason; one of equal power may block; no "check whether" note', () => {
    const { g, champ } = attackWithChamp();
    const view = { table: g.t, overlay: g.snap.overlay };
    expect(blockRestriction(view, g.behaviourOf, g.field('Mouse', 1)[0], champ)).toMatch(/Mouse can't block Champ \(Champ\)/);
    expect(blockRestriction(view, g.behaviourOf, g.field('Bear', 1)[0], champ)).toMatch(/Bear can't block Champ/);
    expect(blockRestriction(view, g.behaviourOf, g.field('Ox', 1)[0], champ)).toBeNull();
    const q = toBlockQuestion(g);
    expect(q).not.toBeNull();
    expect(q!.kind === 'choose_objects' ? q!.among.map((i) => g.t.defs[g.t.cards[i].defId].name) : []).toEqual(['Ox']);
    expect(g.snap.notes.join('\n')).not.toMatch(/check whether/);
  });

  it('compares the current power: a Champ grown by a counter also shuts out the Ox', () => {
    const g = table(CARDS, [['Champ'], ['Mouse', 'Bear', 'Ox']], RECORDS, false);
    g.put(0, 'Champ');
    g.put(1, 'Mouse', 'Bear', 'Ox');
    const champ = g.field('Champ')[0];
    setup(g, { type: 'counter', seat: 0, iid: champ, kind: '+1/+1', delta: 1 });
    g.act({ kind: 'start' });
    expect(chars(g, champ)?.power).toBe(4);
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: champ, defender: 1 }] } as never);
    // Nobody may block a 4-power Champ: no block question at all, and the damage goes through.
    expect(toBlockQuestion(g)).toBeNull();
    expect(g.snap.notes.join('\n')).not.toMatch(/check whether/);
    expect(g.t.players[1].life).toBe(36);
  });
});
