/**
 * "Players can't get counters" and "counters can't be put on artifacts, creatures, enchantments, or lands" (614.17, 122):
 * every way counters are put respects it, what is there already stays, and the notes never say counters went on. And a
 * card the engine can't read says so once.
 *
 * The scene that found it is played with the council's own records (Skullbriar, The Ozolith, Solemnity, Darksteel Myr,
 * Unsummon); the rest with made-up cards.
 */
import councilRecords from '@/rules/data/records.json';
import type { Ability, CardBehaviour, StaticEffect } from '@/rules/behaviour/types';
import { unknownNoteAt } from '@/rules/engine/unknown';
import { apply, type TableEvent } from '@/game';
import { layeredLines } from '@/components/table/layered';
import { notesChanged, notesToDo } from '@/components/table/askWords';
import { playerBadges } from '@/components/table/playerStatus';
import { cast, type CardSpec, chars, commander, deploy, etb, expectReplays, kw, life, type LiveTable, names, notes, type Q, rec, settle, setup, spell, table, toTurn, where } from './liveZonesKit';

const council = (name: string): CardBehaviour => {
  const r = Object.values(councilRecords as unknown as Record<string, { name: string; faces: { name: string; abilities: Ability[] }[] }>).find((x) => x.name === name);
  if (!r) throw new Error(`${name} has no record`);
  return rec(name, r.faces[0].abilities);
};
const stat = (effect: StaticEffect): Ability => ({ kind: 'static', effect });
const act = (costs: unknown[], effects: unknown[]): Ability => ({ kind: 'activated', costs, effects, isManaAbility: false }) as unknown as Ability;
const enters = (counter: string, amount: number): Ability => ({ kind: 'replacement', effect: { kind: 'enters_with_counters', counter, amount } }) as unknown as Ability;
const plus = (what: unknown, amount = 1, counter = '+1/+1') => ({ kind: 'add_counters', what, counter, amount }) as never;

const SKULL = 'Skullbriar, the Walking Grave';
const CARDS: Record<string, CardSpec> = {
  [SKULL]: ['Legendary Creature — Zombie Elemental', '', ['1', '1'], 2],
  'The Ozolith': ['Legendary Artifact', '', undefined, 1],
  Solemnity: ['Enchantment', '', undefined, 3],
  'Darksteel Myr': ['Artifact Creature — Myr', '', ['0', '1'], 3],
  Unsummon: ['Instant', '', undefined, 1],
  'Turn to Frog': ['Instant', '', undefined, 2],
  Hydra: ['Creature — Hydra', '', ['1', '1'], 3],
  Flock: ['Sorcery', '', undefined, 3],
  Venom: ['Sorcery', '', undefined, 1],
  Charge: ['Sorcery', '', undefined, 1],
  Spread: ['Sorcery', '', undefined, 1],
  Boost: ['Sorcery', '', undefined, 1],
  Drain: ['Sorcery', '', undefined, 1],
  Both: ['Sorcery', '', undefined, 1],
  Asker: ['Creature — Elf', '', ['1', '1'], 1],
  Brawler: ['Creature — Ogre', '', ['3', '3'], 3],
  Maker: ['Creature — Artificer', '', ['1', '1'], 3],
  Tome: ['Artifact', '', undefined, 2],
  Adder: ['Creature — Snake', '', ['2', '2'], 2],
  Biter: ['Creature — Snake', 'Toxic 2', ['2', '2'], 2],
  Walker: ['Planeswalker — Test', '', undefined, 3],
  Shifter: ['Creature — Shapeshifter', '', ['0', '0'], 3],
  Ice: ['Creature — Wall', '', ['1', '1'], 2],
  Tale: ['Enchantment — Saga', '', undefined, 2],
  Riddle: ['Enchantment', 'Creatures you control juggle at dawn.', undefined, 2],
};
const RECORDS: Record<string, CardBehaviour> = {
  ...Object.fromEntries([SKULL, 'The Ozolith', 'Solemnity', 'Darksteel Myr', 'Unsummon', 'Turn to Frog'].map((n) => [n, council(n)])),
  Hydra: rec('Hydra', [enters('+1/+1', 3)]),
  // "Create a 1/1 Bird with two +1/+1 counters on it."
  Flock: spell('Flock', [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Bird', types: ['creature', 'Bird'], power: '1', toughness: '1', counters: [{ counter: '+1/+1', amount: 2 }] } } as never]),
  Venom: spell('Venom', [plus('each_opponent', 2, 'poison')]),
  Charge: spell('Charge', [plus('you', 2, 'energy'), plus('you', 1, 'experience'), plus('you', 1, 'rad')]),
  Spread: spell('Spread', [{ kind: 'keyword_action', name: 'proliferate', rule: '701.34' } as never]),
  Boost: spell('Boost', [plus({ quantifier: 'each', types: ['creature'], controller: 'you' }, 2)]),
  Drain: spell('Drain', [{ kind: 'remove_counters', what: { quantifier: 'target', types: ['creature'] }, counter: '+1/+1', amount: 1 } as never]),
  // Return Solemnity and Hydra together.
  Both: spell('Both', [{ kind: 'move', what: { quantifier: 'each', noun: 'permanent', zone: 'graveyard', controller: 'you' }, from: 'graveyard', to: 'battlefield' } as never]),
  Asker: rec('Asker', [etb([plus({ quantifier: 'this' })], { optional: true })]),
  Brawler: rec('Brawler', [kw('riot')]),
  Maker: rec('Maker', [kw('fabricate', '2')]),
  Tome: rec('Tome', [act([{ kind: 'put_counters', counter: 'page', amount: 1, on: { quantifier: 'this' } }], [{ kind: 'gain_life', who: 'you', amount: 1 }])]),
  Ice: rec('Ice', [kw('cumulative upkeep', '{1}')]),
  Tale: rec('Tale', [{ kind: 'triggered', event: { on: 'chapter', chapters: [1] }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] } as never]),
  Adder: rec('Adder', [kw('infect')]),
  Biter: rec('Biter', [kw('toxic', '2')]),
  Walker: rec('Walker', [act([{ kind: 'loyalty', amount: 1 }], [{ kind: 'gain_life', who: 'you', amount: 1 }])]),
  Shifter: rec('Shifter', [{ kind: 'replacement', effect: { kind: 'enters_as_copy', of: { quantifier: 'a', types: ['planeswalker'] } } } as never]),
};

const counters = (g: LiveTable, iid: string) => Object.fromEntries(Object.entries(g.t.cards[iid]?.counters ?? {}).filter(([, n]) => n));
const put = (iid: string, kind: string, delta: number): TableEvent => ({ type: 'counter', seat: 0, iid, kind, delta });
const start = (seats: string[][], field: [number, string][], before?: (g: LiveTable) => void) => {
  const g = table(CARDS, seats, RECORDS);
  for (const [seat, n] of field) g.put(seat, n);
  before?.(g);
  return g.act({ kind: 'start' });
};
const one = (g: LiveTable, name: string, seat = 0) => g.field(name, seat)[0];
/** Seat 0 attacks seat 1 with this; `blocker` blocks it. Combat isn't over: seat 0 has priority after blocks. */
function attackWith(g: LiveTable, iid: string, blocker?: string) {
  g.act({ kind: 'advance', seat: 0, until: 'declare_blockers', attackers: [{ iid, defender: 1 }], blockers: blocker ? [{ blocker, attacker: iid }] : [] });
  // (Asked of the defender when nobody had a reason to stop after attackers.)
  if (blocker && /block with which/.test(g.snap.pending?.text ?? '')) g.act({ kind: 'answer', seat: 1, answer: [blocker] as never });
  if (blocker && g.snap.overlay.combat) expect(g.snap.overlay.combat?.blockers).toEqual({ [blocker]: [iid] });
}
const damage = (g: LiveTable) => {
  for (let i = 0; i < 20 && g.t.step !== 'main2'; i++) {
    if (g.snap.pending) settle(g);
    else if (g.snap.stack.priority === 1) g.act({ kind: 'pass', seat: 1 });
    else g.act({ kind: 'advance', seat: 0, until: 'main2' });
  }
  return g;
};

describe('Skullbriar leaves the battlefield with its counters: does The Ozolith get them?', () => {
  function scene(solemnity: boolean, asCommander: boolean) {
    const theirs = ['Darksteel Myr', 'Unsummon', ...(solemnity ? ['Solemnity'] : [])];
    const g = table(CARDS, [[SKULL, 'The Ozolith'], theirs], RECORDS);
    if (asCommander) deploy(g, commander(g, SKULL)); else g.put(0, SKULL);
    g.put(0, 'The Ozolith').put(1, 'Darksteel Myr');
    if (solemnity) g.put(1, 'Solemnity');
    const skull = one(g, SKULL);
    setup(g, put(skull, '+1/+1', 5), put(skull, 'trample', 1));
    g.act({ kind: 'start' });
    attackWith(g, skull, one(g, 'Darksteel Myr', 1));
    for (let i = 0; i < 4 && g.snap.stack.priority !== 1; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    cast(g, 'Unsummon', 1, [skull]);
    const asked: string[] = [];
    settle(g, (q: Q) => { asked.push(q.text); return true; });
    return { g, asked };
  }

  it('to hand, under the prohibition: The Ozolith gets none, and the note says why', () => {
    const { g } = scene(true, false);
    expect(where(g, SKULL)).toMatchObject({ seat: 0, zone: 'hand' });
    expect(counters(g, one(g, 'The Ozolith'))).toEqual({});
    expect(notes(g)).toMatch(/The Ozolith can't have \+1\/\+1, trample counters put on it \(Solemnity\)/);
    // The log's own events: no counter was ever put.
    expect(g.log.filter((e) => e.type === 'counter' && e.iid === one(g, 'The Ozolith'))).toEqual([]);
    expectReplays(g);
  });

  it('as commander to the command zone (903.9b): it keeps its counters there, The Ozolith gets none', () => {
    const { g, asked } = scene(true, true);
    expect(asked.join('\n')).toMatch(/command zone.*903\.9b/);
    const at = where(g, SKULL)!;
    expect(at).toMatchObject({ seat: 0, zone: 'command' });
    expect(counters(g, at.iid)).toEqual({ '+1/+1': 5, trample: 1 });
    expect(counters(g, one(g, 'The Ozolith'))).toEqual({});
    expect(notes(g)).toMatch(/The Ozolith can't have/);
  });

  it('without the prohibition The Ozolith gets them all, both ways', () => {
    for (const asCommander of [false, true]) {
      const { g } = scene(false, asCommander);
      expect(counters(g, one(g, 'The Ozolith'))).toEqual({ '+1/+1': 5, trample: 1 });
      expect(notes(g)).not.toMatch(/can't have/);
    }
  });
});

describe('counters on permanents', () => {
  it('a creature that enters with counters enters without them (614.17d)', () => {
    const g = start([['Hydra'], ['Solemnity']], [[1, 'Solemnity']]);
    cast(g, 'Hydra'); settle(g);
    expect(counters(g, one(g, 'Hydra'))).toEqual({});
    expect(notes(g)).toMatch(/Hydra can't have \+1\/\+1 counters put on it \(Solemnity\)/);
    const free = start([['Hydra'], []], []);
    cast(free, 'Hydra'); settle(free);
    expect(counters(free, one(free, 'Hydra'))).toEqual({ '+1/+1': 3 });
  });

  it('entering at the same time as the prohibition it still gets them (614.17a)', () => {
    const g = table(CARDS, [['Both', 'Hydra', 'Solemnity'], []], RECORDS);
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Hydra'), g.hand('Solemnity')], to: 'graveyard' });
    g.act({ kind: 'start' });
    cast(g, 'Both'); settle(g);
    expect(names(g, 'battlefield').sort()).toEqual(['Hydra', 'Solemnity']);
    expect(counters(g, one(g, 'Hydra'))).toEqual({ '+1/+1': 3 });
  });

  it('a token made with counters on it has none', () => {
    const g = start([['Flock'], ['Solemnity']], [[1, 'Solemnity']]);
    cast(g, 'Flock'); settle(g);
    const bird = g.t.players[0].zones.battlefield.find((i) => g.t.cards[i].isToken)!;
    expect(counters(g, bird)).toEqual({});
    expect(notes(g)).toMatch(/Bird can't have/);
  });

  it('an effect on several: one note for all of them', () => {
    const g = start([['Boost', 'Bear', 'Ogre'], ['Solemnity']], [[1, 'Solemnity'], [0, 'Bear'], [0, 'Ogre']]);
    cast(g, 'Boost'); settle(g);
    expect(counters(g, one(g, 'Bear'))).toEqual({});
    expect(g.snap.notes.filter((n) => /can't have/.test(n))).toEqual(["Bear, Ogre can't have +1/+1 counters put on them (Solemnity)"]);
  });

  it('proliferate: what has counters keeps them and gets no more; nor do players', () => {
    const g = start([['Spread', 'Bear'], ['Solemnity']], [[1, 'Solemnity'], [0, 'Bear']], (t) => setup(t, put(one(t, 'Bear'), '+1/+1', 2), { type: 'poison', seat: 1, delta: 3 }));
    cast(g, 'Spread');
    settle(g, (q) => (q.kind === 'choose_objects' ? q.among : true));
    expect(counters(g, one(g, 'Bear'))).toEqual({ '+1/+1': 2 });
    expect(g.t.players[1].poison).toBe(3);
    expect(notes(g)).toMatch(/Bear can't have \+1\/\+1 counters/);
    expect(notes(g)).toMatch(/Ana can't get poison counters \(Solemnity\)/);
  });

  it('counters already there are removed as ever', () => {
    const g = start([['Drain', 'Bear'], ['Solemnity']], [[1, 'Solemnity'], [0, 'Bear']], (t) => setup(t, put(one(t, 'Bear'), '+1/+1', 2)));
    cast(g, 'Drain', 0, [one(g, 'Bear')]); settle(g);
    expect(counters(g, one(g, 'Bear'))).toEqual({ '+1/+1': 1 });
  });

  it('moving counters: none move, they stay where they are (122.5)', () => {
    const g = start([['The Ozolith', 'Bear'], ['Solemnity']], [[1, 'Solemnity'], [0, 'The Ozolith'], [0, 'Bear']], (t) => setup(t, put(one(t, 'The Ozolith'), '+1/+1', 2)));
    g.act({ kind: 'advance', seat: 0, until: 'beginning_of_combat' });
    settle(g, (q) => (q.kind === 'choose_objects' ? [one(g, 'Bear')] : true));
    expect(counters(g, one(g, 'The Ozolith'))).toEqual({ '+1/+1': 2 });
    expect(counters(g, one(g, 'Bear'))).toEqual({});
    expect(notesChanged(g.snap.notes).join('\n')).toMatch(/none are moved, they stay on The Ozolith/);
    expect(notesToDo(g.snap.notes).join('\n')).not.toMatch(/counters put/);
  });

  it('a cost that puts a counter can\'t be paid (118.3, 614.17b)', () => {
    const g = start([['Tome'], ['Solemnity']], [[1, 'Solemnity'], [0, 'Tome']]);
    const use = { kind: 'activate' as const, seat: 0, iid: one(g, 'Tome'), index: 0 };
    expect(g.refusal(use)).toMatch(/Tome can't have page counters put on it/);
    const free = start([['Tome'], []], [[0, 'Tome']]);
    free.act({ ...use, iid: one(free, 'Tome') }); settle(free);
    expect(counters(free, one(free, 'Tome'))).toEqual({ page: 1 });
  });

  it('"you may put a counter": not asked, it can\'t be chosen (608.2d)', () => {
    const g = start([['Asker'], ['Solemnity']], [[1, 'Solemnity']]);
    const asked: string[] = [];
    cast(g, 'Asker'); settle(g, (q) => { asked.push(q.text); return true; });
    expect(asked).toEqual([]);
    expect(notes(g)).toMatch(/Asker can't have/);
  });

  it('riot gives haste and fabricate makes Servos, neither asked', () => {
    const g = start([['Brawler', 'Maker'], ['Solemnity']], [[1, 'Solemnity']]);
    const asked: string[] = [];
    for (const n of ['Brawler', 'Maker']) { cast(g, n); settle(g, (q) => { asked.push(q.text); return 0; }); }
    expect(asked).toEqual([]);
    expect(chars(g, one(g, 'Brawler'))!.keywords).toContain('haste');
    expect(counters(g, one(g, 'Maker'))).toEqual({});
    expect(g.t.players[0].zones.battlefield.filter((i) => g.t.cards[i].isToken)).toHaveLength(2);
  });

  it('a planeswalker is none of those types: its loyalty works, for a creature card entering as its copy too', () => {
    const g = start([['Walker', 'Shifter'], ['Solemnity']], [[1, 'Solemnity'], [0, 'Walker']], (t) => {
      t.t = { ...t.t, defs: { ...t.t.defs, Walker: { ...t.t.defs.Walker, loyalty: '3' } } };
      setup(t, put(one(t, 'Walker'), 'loyalty', 3));
    });
    g.act({ kind: 'activate', seat: 0, iid: one(g, 'Walker'), index: 0 }); settle(g);
    const walker = one(g, 'Walker');
    expect(counters(g, walker)).toEqual({ loyalty: 4 });
    const shifter = g.hand('Shifter');
    cast(g, 'Shifter'); settle(g, (q) => (q.kind === 'choose_objects' ? [walker] : true));
    expect(counters(g, shifter)).toEqual({ loyalty: 3 });
    expect(notes(g)).not.toMatch(/can't have loyalty/);
  });

  it('cumulative upkeep with no age counter: {0} may be paid and it stays; a Saga gets no lore counter and stays', () => {
    const g = start([['Ice', 'Tale'], ['Solemnity']], [[1, 'Solemnity'], [0, 'Ice']]);
    cast(g, 'Tale'); settle(g);
    const asked: string[] = [];
    toTurn(g, 0, (q) => { asked.push(q.text); return q.kind === 'choose_objects' ? [] : true; });
    expect(asked).toEqual([expect.stringMatching(/pay \{0\} for Ice \(0 age counters\)/)]);
    expect(names(g, 'battlefield').sort()).toEqual(['Ice', 'Tale']);
    expect([counters(g, one(g, 'Ice')), counters(g, one(g, 'Tale')), life(g)[0]]).toEqual([{}, {}, 40]);
  });

  it('a card off the battlefield is no permanent: it still takes counters (suspend)', () => {
    const g = start([['Bear'], ['Solemnity']], [[1, 'Solemnity']]);
    const bear = g.hand('Bear');
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [bear], to: 'exile' }] } as never);
    g.act({ kind: 'manual', seat: 0, events: [put(bear, 'time', 2)] } as never);
    expect(counters(g, bear)).toEqual({ time: 2 });
  });

  it('by hand, through the engine: not put either, with the note', () => {
    const g = start([['Bear'], ['Solemnity']], [[1, 'Solemnity'], [0, 'Bear']]);
    g.act({ kind: 'manual', seat: 0, events: [put(one(g, 'Bear'), '+1/+1', 1)] } as never);
    expect(counters(g, one(g, 'Bear'))).toEqual({});
    expect(notes(g)).toMatch(/Bear can't have/);
  });
});

describe('counters on players', () => {
  it('poison, energy, experience and rad: none are given', () => {
    const g = start([['Venom', 'Charge'], ['Solemnity']], [[1, 'Solemnity']]);
    cast(g, 'Venom'); settle(g);
    cast(g, 'Charge'); settle(g);
    expect(g.t.players[1].poison).toBe(0);
    expect(Object.values(g.t.players[0].counters ?? {}).filter(Boolean)).toEqual([]);
    expect(notes(g)).toMatch(/Ana can't get poison counters \(Solemnity\)/);
    expect(notes(g)).toMatch(/Gabo can't get energy counters/);
    expect(notes(g)).not.toMatch(/got rad counters/);
  });

  it('infect and toxic damage: no poison, and infect costs no life either (120.3b)', () => {
    const g = start([['Adder'], ['Solemnity']], [[1, 'Solemnity'], [0, 'Adder']]);
    attackWith(g, one(g, 'Adder')); damage(g);
    expect([g.t.players[1].poison, life(g)[1]]).toEqual([0, 40]);
    expect(notes(g)).toMatch(/Ana can't get poison counters/);
    const t = start([['Biter'], ['Solemnity']], [[1, 'Solemnity'], [0, 'Biter']]);
    attackWith(t, one(t, 'Biter')); damage(t);
    expect([t.t.players[1].poison, life(t)[1]]).toEqual([0, 38]);
    expect(notes(t)).toMatch(/Ana can't get poison counters/);
  });

  it('infect damage to a creature puts no counters on it and marks no damage', () => {
    const g = start([['Adder'], ['Solemnity', 'Elf']], [[1, 'Solemnity'], [1, 'Elf'], [0, 'Adder']]);
    const elf = one(g, 'Elf', 1);
    attackWith(g, one(g, 'Adder'), elf); damage(g);
    expect(names(g, 'battlefield', 1)).toContain('Elf');
    expect(counters(g, elf)).toEqual({});
    expect(notes(g)).toMatch(/Elf can't have -1\/-1 counters/);
  });
});

describe('what the player sees', () => {
  it('the permanent, the player and the note say it', () => {
    const g = start([['Bear', 'Boost'], ['Solemnity']], [[1, 'Solemnity'], [0, 'Bear']]);
    expect(layeredLines(g.t, one(g, 'Bear'), { overlay: g.snap.overlay, behaviourOf: g.behaviourOf }).map((l) => l.text)).toContain("Can't have counters put on it");
    expect(playerBadges(g.t, 0, g.behaviourOf).map((b) => b.line).join('\n')).toMatch(/Can't get counters · .*Solemnity/);
    cast(g, 'Boost'); settle(g);
    expect(notesChanged(g.snap.recent ?? []).concat(notesChanged(g.snap.notes)).join('\n')).toMatch(/No \+1\/\+1 counters can be put on Bear \(Solemnity\)/);
  });
});

describe('Turn to Frog', () => {
  it('sets the creature type and leaves the card type; counters still count (ruling 2014-07-18)', () => {
    const g = start([['Turn to Frog', 'Darksteel Myr'], []], [[0, 'Darksteel Myr']]);
    const myr = one(g, 'Darksteel Myr');
    cast(g, 'Turn to Frog', 0, [myr]); settle(g);
    const c = chars(g, myr)!;
    expect(c.typeLine).toBe('Artifact Creature — Frog');
    expect([c.power, c.toughness, c.colors, c.keywords]).toEqual([1, 1, ['U'], []]);
  });
});

describe("a card the engine can't read", () => {
  const said = (g: LiveTable) => g.snap.notes.filter((n) => /^Riddle: the engine doesn't know/.test(n));

  it('is told once: as it is cast, and not again as it enters; its details are marked', () => {
    const g = start([['Riddle'], []], []);
    const riddle = g.hand('Riddle');
    cast(g, 'Riddle');
    expect(said(g)).toHaveLength(1);
    expect(notesToDo(g.snap.recent ?? [])).toHaveLength(1);
    settle(g);
    expect(names(g, 'battlefield')).toContain('Riddle');
    expect(said(g)).toHaveLength(1);
    expect(unknownNoteAt(g.t, riddle, g.behaviourOf)).toMatch(/doesn't know/);
  });

  it('put onto the battlefield without being cast it is told as it enters', () => {
    const g = start([['Riddle'], []], []);
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.hand('Riddle')], to: 'battlefield' }] } as never);
    expect(said(g)).toHaveLength(1);
  });

  it('face down it is told to nobody', () => {
    const g = start([['Riddle'], []], []);
    const riddle = g.hand('Riddle');
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [riddle], to: 'battlefield', faceDown: true }] } as never);
    expect(g.t.cards[riddle].faceDown).toBe(true);
    expect(notes(g)).not.toMatch(/Riddle/);
    expect(unknownNoteAt(g.t, riddle, g.behaviourOf)).toBeNull();
    expect(unknownNoteAt(apply(g.t, { type: 'flip', seat: 0, iid: riddle, faceDown: false }), riddle, g.behaviourOf)).toMatch(/Riddle/);
  });

  it('a card with a record is not marked', () => {
    const g = start([['Bear'], ['Solemnity']], [[1, 'Solemnity'], [0, 'Bear']]);
    for (const iid of [one(g, 'Solemnity', 1), one(g, 'Bear')]) expect(unknownNoteAt(g.t, iid, g.behaviourOf)).toBeNull();
  });
});
