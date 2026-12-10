/**
 * Night 2, fixes found by scene scripts, at the live table. Made-up cards only (records in the
 * vocabulary of rules/behaviour/types.ts).
 *
 *  - 608.2h: "if that spell is a …" on a cast trigger is about the spell that caused it to trigger.
 *  - 608.2c / 701.9a: "you may … If you do" is true only when the action really happened.
 *  - 601.2h: the mana spent to cast: what was paid when paid short; asked when the player paid their
 *    own way; 0 for a permanent that wasn't cast.
 *  - 701.66a: an earthbent permanent is a land creature by the earthbend effect itself.
 *  - 115.4: an earthbent land is a creature, so "any target" can choose it.
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { charsFor } from '@/rules/engine/characteristics';
import { LiveTable, type CardSpec } from './liveTable';

const notes = (g: LiveTable) => (g.snap.recent ?? []).join('\n');
const record = (name: string, abilities: unknown[]): CardBehaviour => ({ faces: [{ name, abilities }] }) as never;
const typeLine = (g: LiveTable, iid: string) => charsFor({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf)(iid)?.typeLine;
const counters = (g: LiveTable, iid: string) => g.t.cards[iid].counters?.['+1/+1'] ?? 0;
/** Pass priority until the stack is empty or somebody is asked something. */
const settle = (g: LiveTable) => { for (let i = 0; i < 20 && g.snap.stack.items.length && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); };
const answer = (g: LiveTable, a: unknown) => g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: a } as never);
const byHand = (g: LiveTable, iid: string, to: string) => g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [iid], to }] } as never);

const BASE: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
};

describe('"if that spell is a …" on a cast trigger (608.2h)', () => {
  const CARDS: Record<string, CardSpec> = {
    ...BASE,
    Mentor: ['Creature — Human', '', ['2', '2'], 2, '{1}{G}'],
    Drill: ['Instant — Kata', '', undefined, 1, '{G}'],
    Chant: ['Instant', '', undefined, 1, '{G}'],
  };
  const records = {
    // Whenever you cast a spell: a counter on target creature you control; one more if that spell is a Kata.
    Mentor: record('Mentor', [{ kind: 'triggered', event: { on: 'cast', what: { quantifier: 'a', noun: 'spell' }, who: 'you' }, effects: [
      { kind: 'add_counters', what: { quantifier: 'target', types: ['creature'], controller: 'you' }, counter: '+1/+1', amount: 1 },
      { kind: 'if', condition: { kind: 'that_is', what: { quantifier: 'that', noun: 'spell', subtypes: ['Kata'] } }, then: [{ kind: 'add_counters', what: { quantifier: 'that', types: ['creature'] }, counter: '+1/+1', amount: 1 }] },
    ] }]),
    Drill: record('Drill', [{ kind: 'spell', effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }]),
    Chant: record('Chant', [{ kind: 'spell', effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }]),
  };
  const play = (spell: string) => {
    const g = new LiveTable(CARDS, [['Mentor', 'Bear', spell], ['Bear']], records).put(0, 'Mentor', 'Bear').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand(spell), pay: { self: true } });
    for (let i = 0; i < 12 && (g.snap.stack.items.length || g.snap.pending); i++) {
      if (g.snap.pending) answer(g, g.question?.kind === 'choose_objects' ? g.field('Bear') : true);
      else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    return g;
  };

  it('a spell with the subtype gives the additional counter, without asking whether it is one', () => {
    const g = play('Drill');
    expect(counters(g, g.field('Bear')[0])).toBe(2);
    expect(notes(g)).not.toMatch(/is it true/);
  });

  it('a spell without it gives only the first', () => {
    const g = play('Chant');
    expect(counters(g, g.field('Bear')[0])).toBe(1);
  });
});

describe('"you may … If you do" needs the action to have happened (608.2c)', () => {
  const CARDS: Record<string, CardSpec> = {
    ...BASE,
    Sage: ['Creature — Human', '', ['2', '2'], 2, '{1}{G}'],
    Butcher: ['Creature — Human', '', ['2', '2'], 2, '{1}{G}'],
    Cog: ['Artifact', '', undefined, 1, '{1}'],
  };
  const records = {
    Sage: record('Sage', [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects: [
      { kind: 'may', who: 'you', effects: [{ kind: 'discard', who: 'you', amount: 1 }], ifDo: [{ kind: 'gain_life', who: 'you', amount: 3 }] },
    ] }]),
    Butcher: record('Butcher', [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects: [
      { kind: 'may', who: 'you', effects: [{ kind: 'sacrifice', who: 'you', what: { quantifier: 'a', types: ['artifact'] } }], ifDo: [{ kind: 'gain_life', who: 'you', amount: 3 }], ifNot: [{ kind: 'lose_life', who: 'you', amount: 1 }] },
    ] }]),
  };
  const enter = (hand: string[], onField: string[] = []) => {
    const g = new LiveTable(CARDS, [hand, ['Bear']], records).put(0, ...onField).act({ kind: 'start' });
    const life = g.t.players[0].life;
    g.act({ kind: 'cast', seat: 0, iid: g.hand(hand[0]), pay: { self: true } });
    for (let i = 0; i < 12 && (g.snap.stack.items.length || g.snap.pending); i++) {
      if (!g.snap.pending) { g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); continue; }
      const q = g.question!;
      answer(g, q.kind === 'choose_objects' ? q.among.slice(0, 1) : true);
    }
    return { g, gained: g.t.players[0].life - life };
  };

  it('yes with an empty hand: nothing was discarded, so "if you do" does nothing', () => {
    const { g, gained } = enter(['Sage']);
    expect(g.field('Sage')).toHaveLength(1);
    expect(gained).toBe(0);
  });

  it('yes with a card in hand: it is discarded and "if you do" happens', () => {
    const { g, gained } = enter(['Sage', 'Bear']);
    expect(g.t.players[0].zones.graveyard).toHaveLength(1);
    expect(gained).toBe(3);
  });

  it('yes with nothing to sacrifice: "if you do" does nothing and "if you don\'t" happens', () => {
    expect(enter(['Butcher']).gained).toBe(-1);
  });

  it('yes with something to sacrifice: it goes and "if you do" happens', () => {
    const { g, gained } = enter(['Butcher', 'Cog'], ['Cog']);
    expect(g.field('Cog')).toHaveLength(0);
    expect(gained).toBe(3);
  });
});

describe('the amount of mana spent to cast it (601.2h)', () => {
  const CARDS: Record<string, CardSpec> = {
    ...BASE,
    Tally: ['Creature — Human', '', ['1', '1'], 4, '{2}{G}{G}'],
  };
  const records = {
    Tally: record('Tally', [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects: [
      { kind: 'add_counters', what: { quantifier: 'this' }, counter: '+1/+1', amount: { ref: 'mana_spent_to_cast', of: { quantifier: 'this' } } },
    ] }]),
  };
  const setup = () => new LiveTable(CARDS, [['Tally', 'Forest', 'Forest', 'Forest', 'Forest'], ['Bear']], records).put(0, 'Forest', 'Forest', 'Forest', 'Forest').act({ kind: 'start' });
  const sources = (g: LiveTable, n: number) => g.field('Forest').slice(0, n).map((iid) => ({ iid, index: 0 }));

  it('paid in full from lands: the cost', () => {
    const g = setup();
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Tally'), pay: { sources: sources(g, 4) } });
    settle(g);
    expect(g.snap.pending).toBeFalsy();
    expect(counters(g, g.field('Tally')[0])).toBe(4);
  });

  it('paid short and confirmed: what was really paid, not the engine\'s total', () => {
    const g = setup();
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Tally'), pay: { sources: sources(g, 2), short: { paid: 2, expected: 4 } } });
    settle(g);
    expect(counters(g, g.field('Tally')[0])).toBe(2);
  });

  it('"I paid it myself": the player is asked how much, as the number is needed', () => {
    const g = setup();
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Tally'), pay: { self: true } });
    settle(g);
    expect(g.snap.pending?.seat).toBe(0);
    expect(g.question?.kind).toBe('number');
    expect(g.snap.pending?.text).toMatch(/how much mana did you spend to cast Tally/);
    answer(g, 3);
    settle(g);
    expect(counters(g, g.field('Tally')[0])).toBe(3);
    expect(notes(g)).not.toMatch(/by hand/);
    expect(g.snap.overlay.castOf?.[g.field('Tally')[0]]?.manaSpent).toBe(3);
  });

  it('put onto the battlefield without being cast: 0, nothing asked, no by-hand note', () => {
    const g = setup();
    byHand(g, g.hand('Tally'), 'battlefield');
    settle(g);
    expect(g.snap.pending).toBeFalsy();
    expect(counters(g, g.field('Tally')[0])).toBe(0);
    expect(notes(g)).not.toMatch(/by hand/);
  });

  it('cast, then returned from the graveyard: the old amount is not reused', () => {
    const g = setup();
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Tally'), pay: { sources: sources(g, 4) } });
    settle(g);
    byHand(g, g.field('Tally')[0], 'graveyard');
    settle(g);
    byHand(g, g.find(0, 'Tally', 'graveyard'), 'battlefield');
    settle(g);
    expect(g.snap.pending).toBeFalsy();
    expect(counters(g, g.field('Tally')[0])).toBe(0);
  });
});

describe('earthbend (701.66a) and "any target" (115.4)', () => {
  const CARDS: Record<string, CardSpec> = {
    ...BASE,
    Smith: ['Creature — Human', '', ['2', '2'], 2, '{1}{G}'],
    Cog: ['Artifact', '', undefined, 1, '{1}'],
    Shape: ['Sorcery', '', undefined, 1, '{G}'],
    Zap: ['Instant', '', undefined, 1, '{R}'],
  };
  const records = {
    Smith: record('Smith', [{ kind: 'static', effect: { kind: 'add_types', what: { quantifier: 'each', types: ['artifact'], is: ['nontoken'], controller: 'you' }, types: ['land'], layer: '4' } }]),
    Shape: record('Shape', [{ kind: 'spell', effects: [{ kind: 'keyword_action', name: 'earthbend', amount: 2, what: { quantifier: 'target', types: ['land'], controller: 'you' }, rule: '701.66' }] }]),
    Zap: record('Zap', [{ kind: 'spell', effects: [{ kind: 'damage', amount: 3, to: 'any_target' }] }]),
  };
  const bend = (g: LiveTable, iid: string) => { g.act({ kind: 'cast', seat: 0, iid: g.hand('Shape'), targets: { t0: [{ iid }] }, pay: { self: true } }); settle(g); };

  it('an artifact that was a land only through another permanent stays a land creature when that permanent leaves', () => {
    const g = new LiveTable(CARDS, [['Smith', 'Cog', 'Shape'], ['Bear']], records).put(0, 'Smith', 'Cog').act({ kind: 'start' });
    const cog = g.field('Cog')[0];
    expect(typeLine(g, cog)).toBe('Artifact Land');
    bend(g, cog);
    expect(typeLine(g, cog)).toBe('Artifact Land Creature');
    expect(counters(g, cog)).toBe(2);
    byHand(g, g.field('Smith')[0], 'graveyard');
    expect(typeLine(g, cog)).toBe('Artifact Land Creature');
  });

  it('an ordinary land is the same land, now also a creature', () => {
    const g = new LiveTable(CARDS, [['Forest', 'Shape'], ['Bear']], records).put(0, 'Forest').act({ kind: 'start' });
    const forest = g.field('Forest')[0];
    bend(g, forest);
    expect(typeLine(g, forest)).toBe('Basic Land Creature — Forest');
    expect(counters(g, forest)).toBe(2);
  });

  it('an earthbent land can be chosen as "any target", is dealt the damage, and comes back tapped', () => {
    const g = new LiveTable(CARDS, [['Forest', 'Shape', 'Zap'], ['Bear']], records).put(0, 'Forest').act({ kind: 'start' });
    const forest = g.field('Forest')[0];
    bend(g, forest);
    // Asked for its target: the land creature is among the choices.
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Zap'), pay: { self: true } });
    const q = g.question;
    expect(q?.kind === 'choose_objects' && q.among).toContain(forest);
    answer(g, [forest]);
    for (let i = 0; i < 12 && (g.snap.stack.items.length || g.snap.pending); i++) {
      if (g.snap.pending) answer(g, true); else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    const back = g.field('Forest')[0];
    expect(back).toBeDefined();
    expect(g.t.cards[back].tapped).toBe(true);
    expect(typeLine(g, back)).toBe('Basic Land — Forest');
  });
});
