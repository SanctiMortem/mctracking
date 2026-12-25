/**
 * Judges' council 2026-12-24, area sims: what the four-player judge simulation and the rulings
 * coverage found, one block per finding, plus the referee's own false positives (F-1 to F-3).
 */
import { apply } from '@/game/core';
import { describe as eventWords } from '@/game/describe';
import type { Ability } from '@/rules/behaviour/types';
import { payFromPool, payLots, parseCost } from '@/rules/engine/mana';
import { effectWords } from '@/rules/stack/words';
import { Referee } from '@/rules/scripts/judge-sim/referee';
import { JudgeTable, type SeatSpec, type Spec } from './judgeSimTable';
import { type LiveTable, nameOf, notes as liveNotes, type Q, rec, settle, setup, table } from './liveZonesKit';

const CARDS: Record<string, Spec> = {
  Bear: ['Creature — Bear', '{1}{G}', ['2', '2'], ''],
  Elf: ['Creature — Elf', '{G}', ['1', '1'], ''],
  Drake: ['Creature — Dragon', '{W}{U}', ['2', '2'], ''],
  Giant: ['Creature — Giant', '{4}{R}', ['5', '5'], ''],
  Growth: ['Instant', '{G}', null, 'Target creature you control gets +3/+3 until end of turn.'],
  Murder: ['Instant', '{1}{B}{B}', null, 'Destroy target creature.'],
  'Monstrous Emergence': ['Sorcery', '{1}{R}{G}'],
  'Path of Ancestry': ['Land', null],
  'Scion of the Ur-Dragon': ['Legendary Creature — Dragon Avatar', '{W}{U}{B}{R}{G}', ['4', '4']],
  'Ingris Stingerquill': ['Legendary Creature — Bird Wizard', '{2}{R}', ['2', '2']],
  "Chandra's Incinerator": ['Creature — Elemental', '{5}{R}', ['6', '6']],
  'Field of Ruin': ['Land', null],
  'Secret Tunnel': ['Land — Cave', null],
  Necropotence: ['Enchantment', '{B}{B}{B}'],
  'Kaalia of the Vast': ['Legendary Creature — Human Cleric', '{1}{R}{W}{B}', ['2', '2']],
  Hero: ['Legendary Creature — Human Soldier', '{1}{W}', ['2', '2'], ''],
  Queen: ['Legendary Creature — Human Noble', '{1}{W}', ['2', '2'], ''],
  Mimic: ['Creature — Shapeshifter', '{3}{U}', ['1', '1'], ''],
};
const start = (...seats: SeatSpec[]) => new JudgeTable(CARDS, seats);
const name = (g: JudgeTable, iid: string) => g.t.defs[g.t.cards[iid]?.defId]?.name ?? iid;
const said = (g: JudgeTable) => g.snap.notes.join('\n');
/** Answer each question with the named cards or the given option, and pass until the stack is empty. */
function play(g: JudgeTable, pick: (q: Q) => unknown) {
  for (let k = 0; k < 120; k++) {
    if (g.question) { g.answer(pick(g.question as Q)); continue; }
    if (!g.snap.stack.items.length) return g;
    g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
  }
  throw new Error('did not settle');
}
const named = (g: JudgeTable, q: Q, ...want: string[]) => (q.kind === 'choose_objects' ? q.among.filter((i) => want.includes(name(g, i))).slice(0, Math.max(q.max, 1)) : []);

describe('sims-01: Monstrous Emergence, a creature chosen or a card revealed as a cost (601.2b, 608.2h, 118.3)', () => {
  const cast = (seat0: SeatSpec, seat1: SeatSpec) => start({ ...seat0, hand: ['Monstrous Emergence', ...(seat0.hand ?? [])] }, seat1);
  const begin = (g: JudgeTable) => g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Monstrous Emergence'), pay: { self: true } });
  const damage = (g: JudgeTable, iid: string) => g.snap.overlay.damage[iid] ?? 0;

  it('sims-01: with no creature on the battlefield and none in hand it cannot be cast', () => {
    const g = cast({}, { battlefield: ['Giant'] });
    expect(g.refusal(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Monstrous Emergence'), pay: { self: true } })).toMatch(/118\.3/);
    expect(g.hand(0, 'Monstrous Emergence')).toBeDefined();
    expect(g.snap.stack.items).toHaveLength(0);
  });

  it('sims-01: only the ways that can be paid are offered', () => {
    const g = begin(cast({ hand: ['Elf'] }, { battlefield: ['Giant'] }));
    expect(g.question).toMatchObject({ kind: 'choose_option', options: ['reveal a creature card from your hand'] });
    const h = begin(cast({ battlefield: ['Elf'], hand: ['Bear'] }, { battlefield: ['Giant'] }));
    expect((h.question as { options: string[] }).options).toHaveLength(2);
  });

  it('sims-01: the damage is the revealed card\'s power, not the target\'s', () => {
    const g = begin(cast({ hand: ['Elf'] }, { battlefield: ['Bear'] }));
    const bear = g.field(1, 'Bear');
    play(g, (q) => (q.kind === 'choose_option' ? 0 : named(g, q, 'Elf', 'Bear')));
    expect(damage(g, bear)).toBe(1);
    expect(g.field(1, 'Bear')).toBe(bear);
    expect(said(g)).not.toMatch(/by hand/);
  });

  it('sims-01: the damage is the chosen creature\'s power as the spell resolves; the choice is said to the table', () => {
    const g = begin(cast({ battlefield: ['Elf', 'Bear'], hand: ['Growth'] }, { battlefield: ['Giant'] }));
    g.answer(0);
    expect(g.question).toMatchObject({ kind: 'choose_objects', min: 1, max: 1 });
    g.answer([g.field(0, 'Bear')]);
    expect(said(g)).toContain('chose Bear for its cost');
    g.answer([g.field(1, 'Giant')]);
    // In response the Bear grows to 5/5: that is the power counted.
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Growth'), pay: { self: true } });
    play(g, (q) => named(g, q, 'Bear'));
    expect(g.find(1, 'Giant')).toHaveLength(0);
  });

  it('sims-01: the chosen creature died in response: its power as it last existed', () => {
    const g = begin(cast({ battlefield: ['Bear'], hand: ['Growth', 'Murder'] }, { battlefield: ['Giant'] }));
    const bear = g.field(0, 'Bear');
    g.answer(0).answer([g.field(1, 'Giant')]);
    for (const spellName of ['Growth', 'Murder']) {
      g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, spellName), pay: { self: true } });
      for (let k = 0; k < 20 && g.snap.stack.items.length > 1; k++) { if (g.question) g.answer([bear]); else g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! }); }
    }
    expect(g.find(0, 'Bear', 'graveyard')).toHaveLength(1);
    play(g, () => []);
    expect(g.find(1, 'Giant', 'graveyard')).toHaveLength(1); // 5 damage: the Bear was 5/5 as it left
    expect(said(g)).not.toMatch(/by hand/);
  });

  it('sims-01: "power equal to a count" on a revealed card is worked out in the hand (604.3)', () => {
    const cda: Ability = { kind: 'static', effect: { kind: 'set_pt', what: { quantifier: 'this' }, power: { countOf: { quantifier: 'each', types: ['land'], controller: 'you' } }, toughness: { countOf: { quantifier: 'each', types: ['land'], controller: 'you' } }, layer: '7a' } } as Ability;
    const blast = rec('Blast', [{ kind: 'spell', additionalCosts: [{ kind: 'reveal', what: { quantifier: 'a', noun: 'card', types: ['creature'], zone: 'hand', controller: 'you' } }], effects: [{ kind: 'damage', to: { quantifier: 'target', types: ['creature'] }, amount: { stat: 'power', of: { quantifier: 'that' } } }] }]);
    const g = table({ Blast: ['Sorcery', '', undefined, 1, '{R}'], Counter: ['Creature — Ape', '', ['*', '*'], 3] }, [['Blast', 'Counter', 'Forest', 'Forest', 'Forest'], ['Ogre']], { Blast: blast, Counter: rec('Counter', [cda]) });
    g.put(0, 'Forest', 'Forest', 'Forest').put(1, 'Ogre').act({ kind: 'start' }).act({ kind: 'cast', seat: 0, iid: g.hand('Blast'), pay: { self: true } });
    settle(g, (q) => (q.kind === 'choose_objects' ? q.among.slice(0, 1) : true));
    expect(g.snap.overlay.damage[g.field('Ogre', 1)[0]]).toBe(3);
  });
});

describe('sims-04: "a creature of the chosen type dies" as the source leaves too (603.10a, 607.2d)', () => {
  const Mentor = rec('Mentor', [
    { kind: 'replacement', effect: { kind: 'as_enters_choose', choice: 'creature_type' } } as Ability,
    { kind: 'triggered', event: { on: 'dies', what: { quantifier: 'a', types: ['creature'], ofChosen: 'creature_type' } }, effects: [{ kind: 'draw', who: 'you', amount: 1 }] } as Ability,
  ]);
  const board = (...mine: string[]) => {
    const g = table({ Mentor: ['Creature — Human', '', ['2', '2'], 4] }, [['Mentor', 'Wrath', 'Murder', ...mine], ['Bear']], { Mentor });
    if (mine.length) g.put(0, ...mine);
    g.act({ kind: 'start' }).act({ kind: 'cast', seat: 0, iid: g.hand('Mentor'), pay: { self: true } });
    return settle(g, (q) => (q.kind === 'choose_option' ? q.options.indexOf('Bear') : true));
  };
  const drew = (g: LiveTable, before: number) => g.t.players[0].zones.library.length - before;

  it('sims-04: both die at once: one trigger, for the Bear, and nothing left to the players', () => {
    const g = board('Bear');
    const lib = g.t.players[0].zones.library.length;
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Wrath'), pay: { self: true } });
    settle(g);
    expect(drew(g, lib)).toBe(-1);
    expect(liveNotes(g)).not.toMatch(/can't tell/);
  });

  it('sims-04: it dies alone and is not of the chosen type: no trigger, no note', () => {
    const g = board();
    const lib = g.t.players[0].zones.library.length;
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Murder'), pay: { self: true } });
    settle(g, (q) => (q.kind === 'choose_objects' ? g.field('Mentor') : true));
    expect(g.field('Mentor')).toHaveLength(0);
    expect(drew(g, lib)).toBe(0);
    expect(liveNotes(g)).not.toMatch(/can't tell/);
  });
});

describe('sims-05: "any colour" mana kept apart pays what the plain mana can\'t (106.1, 601.2h)', () => {
  it('sims-05: {W} from Plains and "any" from Path of Ancestry pay {W}{U} in full, with nothing left floating', () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Drake'], battlefield: ['Plains', 'Path of Ancestry'], commander: 'Scion of the Ur-Dragon' }, {}]);
    const src = (n: string) => ({ iid: g.field(0, n), index: g.abilityIndex(n, (a) => a.kind === 'activated') });
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Drake'), pay: { sources: [src('Plains'), src('Path of Ancestry')] } });
    play(g, (q) => (q.kind === 'order_library' ? { top: q.cards, away: [] } : true));
    expect(g.find(0, 'Drake')).toHaveLength(1);
    expect(said(g)).not.toMatch(/doesn't cover|by hand/);
    expect(Object.values(g.snap.pool?.['0'] ?? {}).reduce((a, b) => a + (b ?? 0), 0)).toBe(0);
    expect((g.snap.tied?.['0'] ?? []).length).toBe(0);
  });

  it('sims-05: which mana pays which symbol, case by case', () => {
    const W = parseCost('{W}{U}');
    const a = payLots([{ any: 1 }], W, [['W']]);
    expect(a.used).toEqual([1]);
    expect(a.rest.colored).toEqual({ W: 1 });
    expect(payFromPool({ W: 1 }, a.rest)).toEqual({});
    // The tied mana still goes first when either could pay (it is the least useful later).
    expect(payLots([{ any: 1 }], parseCost('{W}'), [['W']])).toMatchObject({ used: [1], rest: { generic: 0, colored: {}, hybrid: [] } });
    // {C} takes no "any" (107.4c); the "any" pays the generic part.
    expect(payLots([{ any: 1 }], parseCost('{1}{C}'), [])).toMatchObject({ used: [1], rest: { generic: 0, colored: { C: 1 } } });
    // Five colours, two of them "any" (seed 308).
    const five = payLots([{ any: 1 }], parseCost('{W}{U}{B}{R}{G}'), [['W'], ['B'], ['G'], ['any']]);
    expect(payFromPool({ W: 1, B: 1, G: 1, any: 1 }, five.rest)).toEqual({});
  });
});

describe('sims-06: the loop note (104.4b)', () => {
  it('sims-06: 16 attack triggers, each setting off another trigger, are not a loop', () => {
    const g = start({ battlefield: ['Ingris Stingerquill', "Chandra's Incinerator", ...Array<string>(16).fill('Bear')] }, { battlefield: Array<string>(20).fill('Elf') });
    g.act(0, { kind: 'advance', seat: 0, until: 'declare_blockers', attackers: g.find(0, 'Bear').map((iid) => ({ iid, defender: 1 })) } as never);
    let most = 0;
    for (let k = 0; k < 400; k++) {
      most = Math.max(most, g.snap.stack.items.length);
      if (g.question) { const q = g.question as Q; if (/block/.test(q.text)) break; g.answer(q.kind === 'choose_objects' ? q.among.slice(0, Math.max(q.min, 1)) : q.kind === 'order_items' ? q.items.map((i) => i.id) : true); continue; }
      if (!g.snap.stack.items.length) break;
      g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
    }
    expect(most).toBeGreaterThanOrEqual(16);
    expect(g.t.players[1].life).toBeLessThanOrEqual(24);
    expect(said(g)).not.toContain('This may be a loop');
  });
});

describe('sims-07: a question that takes several says how many', () => {
  it('sims-07: "tap 2 untapped creatures you control", "up to 3", "2 other"', () => {
    expect(effectWords({ kind: 'tap', what: { quantifier: 'chosen', count: 2, types: ['creature'], is: ['untapped'], controller: 'you' } } as never)).toBe('tap 2 untapped creatures you control');
    expect(effectWords({ kind: 'untap', what: { quantifier: 'up_to', count: 3, types: ['land'] } } as never)).toBe('untap up to 3 lands');
    expect(effectWords({ kind: 'sacrifice', what: { quantifier: 'another', count: 2, types: ['creature'] } } as never)).toBe('sacrifice 2 other creatures');
    expect(effectWords({ kind: 'tap', what: { quantifier: 'chosen', count: 1, types: ['creature'] } } as never)).toBe('tap a creature');
  });
});

describe('sims-08: "each player searches their library" (701.23, 101.4)', () => {
  it('sims-08: Field of Ruin: both players are asked, each about their own library, and both lands enter', () => {
    const g = start({ battlefield: ['Field of Ruin', 'Forest', 'Forest'], library: ['Swamp'] }, { battlefield: ['Path of Ancestry'], library: ['Plains'] });
    const asked: { seat: number; among: string[] }[] = [];
    g.act(0, { kind: 'activate', seat: 0, iid: g.field(0, 'Field of Ruin'), index: 1, pay: { self: true } } as never);
    play(g, (q) => {
      if (q.kind !== 'search') return named(g, q, 'Path of Ancestry');
      // Only the player searching has the question: nobody else's view carries the cards.
      for (const v of [0, 1]) expect(!!(g.view(v).rules as unknown as { private: Record<string, unknown> }).private[String(q.seat)]).toBe(v === q.seat);
      asked.push({ seat: q.seat, among: q.among });
      return [q.among.find((i) => name(g, i) === (q.seat === 0 ? 'Swamp' : 'Plains'))];
    });
    expect(asked.map((x) => x.seat)).toEqual([0, 1]);
    for (const x of asked) expect(x.among.every((i) => g.t.cards[i].owner === x.seat)).toBe(true);
    expect(g.find(0, 'Swamp')).toHaveLength(1);
    expect(g.find(1, 'Plains')).toHaveLength(1);
    expect(g.find(1, 'Path of Ancestry', 'graveyard')).toHaveLength(1);
    expect(said(g)).not.toMatch(/by hand/);
  });
});

describe('sims-09: question bounds and words', () => {
  it('sims-09: a land played as the back face of a modal card: "is face up", never "Transformed", and no note about the other face', () => {
    const g = table({ Rising: ['Sorcery', '', undefined, 3, '{B}{B}{B}'] }, [['Rising'], []], { Rising: rec('Rising', [{ kind: 'spell', effects: [{ kind: 'unparsed', text: 'something else' }] }], [{ name: 'Crypt', abilities: [] }]) });
    const faces = [{ name: 'Rising', typeLine: 'Sorcery', oracleText: '' }, { name: 'Crypt', typeLine: 'Land', oracleText: '' }];
    const def = Object.values(g.t.defs).find((d) => d.name === 'Rising')!;
    g.t = { ...g.t, defs: { ...g.t.defs, [def.id]: { ...def, faces: faces as never } } };
    g.start = g.t;
    g.act({ kind: 'start' });
    const iid = g.hand('Rising');
    const words: string[] = [];
    const from = g.log.length;
    let t = g.t;
    g.act({ kind: 'play_land', seat: 0, iid } as never);
    for (const e of g.log.slice(from)) { if (e.type !== 'rules') words.push(eventWords(t, e) ?? ''); t = apply(t, e); }
    expect(g.t.cards[iid].faceIndex).toBe(1);
    expect(words.join('\n')).toContain('Crypt is face up');
    expect(words.join('\n')).not.toMatch(/Transformed/);
    expect(liveNotes(g)).not.toMatch(/doesn't know/);
  });

  it('sims-09: exiling cards for a total: the question starts at the fewest that can reach it, and carries the total', () => {
    const spellRec = rec('Dig Up', [{ kind: 'spell', additionalCosts: [{ kind: 'exile', what: { quantifier: 'any_number', noun: 'card', zone: 'graveyard', totalManaValue: { op: '>=', value: 6 } } }], effects: [{ kind: 'draw', who: 'you', amount: 1 }] }]);
    const g = table({ 'Dig Up': ['Sorcery', '', undefined, 1, '{B}'] }, [['Dig Up', 'Ogre', 'Bear', 'Elf'], []], { 'Dig Up': spellRec });
    setup(g, { type: 'move', seat: 0, iids: ['Ogre', 'Bear', 'Elf'].map((n) => g.hand(n)), to: 'graveyard' });
    g.act({ kind: 'start' }).act({ kind: 'cast', seat: 0, iid: g.hand('Dig Up'), pay: { self: true } });
    expect(g.question).toMatchObject({ kind: 'choose_objects', min: 2, max: 3, total: { stat: 'mana_value', op: '>=', value: 6 } });
    const q = g.question as Extract<Q, { kind: 'choose_objects' }>;
    g.act({ kind: 'answer', seat: 0, answer: q.among.filter((i) => ['Ogre', 'Bear'].includes(nameOf(g, i))) as never });
    expect(g.snap.pending).toBeFalsy();
    expect(g.snap.stack.items).toHaveLength(1);
  });

  it('sims-09: two targets that must share a creature type: refused with no such pair, and only creatures of a pair are offered (601.2c)', () => {
    const go = (mine: string[]) => {
      const g = start({ battlefield: ['Secret Tunnel', ...mine] }, {});
      const why = g.refusal(0, { kind: 'activate', seat: 0, iid: g.field(0, 'Secret Tunnel'), index: 2, pay: { self: true } } as never);
      return { g, why };
    };
    const none = go(['Bear', 'Elf', 'Giant']);
    expect(none.why).toMatch(/no legal target/);
    expect(none.g.t.cards[none.g.field(0, 'Secret Tunnel')].tapped).toBe(false);
    const some = go(['Bear', 'Bear', 'Elf']);
    expect(some.why).toBeNull();
    expect((some.g.question as { among: string[] }).among.map((i) => name(some.g, i))).toEqual(['Bear', 'Bear']);
  });
});

describe('the referee (rules/scripts/judge-sim/referee.ts)', () => {
  it('sims F-1: two copies of two different legends share no name (704.5j, 707.2); two copies of the same one do', () => {
    const g = start({ battlefield: ['Mimic', 'Mimic'] }, { battlefield: ['Hero', 'Queen'] });
    /** The flags of the state-based action check with the two Mimics being copies of these. */
    const flags = (...of: string[]) => {
      const cards = { ...g.t.cards };
      g.find(0, 'Mimic').forEach((iid, k) => { cards[iid] = { ...cards[iid], copyOf: g.t.cards[g.field(1, of[k])].defId }; });
      const ref = new Referee(g.engine, g.catalog.behaviourOf);
      (ref as unknown as { sba(t: unknown): void }).sba({ ...g.t, cards });
      return ref.flags.map((f) => f.text);
    };
    expect(flags('Hero', 'Queen')).toEqual([]);
    expect(flags('Hero', 'Hero')).toEqual(['Gabo controls 2 legendary permanents named Hero (704.5j)']);
  });

  it('sims F-2: a skipped draw step owes no draw (614.10)', () => {
    const g = start({ battlefield: ['Necropotence'] }, {}, {});
    const ref = new Referee(g.engine, g.catalog.behaviourOf);
    const from = g.t.turn;
    let gaboMain = 0;
    for (let k = 0; k < 200 && g.t.turn < from + 4; k++) {
      const q = g.question as Q | undefined;
      const seat = q ? q.seat : g.snap.stack.priority ?? g.t.activeSeat;
      const before = g.t;
      const { entries } = g.engine.handle(seat, { kind: 'rules', action: (q ? { kind: 'answer', seat, answer: q.kind === 'choose_objects' ? q.among.slice(0, q.min) : false } : { kind: 'pass', seat }) as never });
      ref.afterStep(before, entries);
      if (g.t.activeSeat === 0 && g.t.turn > from && g.t.step === 'main1') gaboMain++;
    }
    expect(gaboMain).toBeGreaterThan(0);
    expect(g.t.players[0].zones.hand).toHaveLength(0);
    expect(ref.flags.filter((f) => f.check === 'turn-draw')).toEqual([]);
  });

  it('sims F-3: the 104.4b note has its own flag; other by-hand notes stay engine gaps', () => {
    const g = start({}, {});
    const ref = new Referee(g.engine, g.catalog.behaviourOf);
    const rules = { ...g.t.rules, notes: [...g.snap.notes, 'This may be a loop: … end the game by hand', 'Bear: do it by hand'] };
    (ref as unknown as { event(b: unknown, e: unknown, a: unknown): void }).event(g.t, { type: 'rules', state: rules }, { ...g.t, rules });
    expect(ref.flags.map((f) => f.check)).toEqual(['loop-warning', 'engine-gap']);
  });
});
