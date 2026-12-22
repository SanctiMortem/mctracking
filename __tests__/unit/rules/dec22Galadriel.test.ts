/**
 * The Galadriel playtest (dec22), at the live table with made-up cards:
 *
 *  - PG-01 "choose one that hasn't been chosen this turn": per permanent (a new object after a flicker, 400.7), per
 *          ability; greyed in the question with why, refused if sent anyway; simultaneous triggers each choose in
 *          turn; with every mode used the trigger is removed (700.2b, 603.3c); a chip on the card lists them.
 */
import { apply, type CardDef } from '@/game';
import type { Ability, CardBehaviour, Effect } from '@/rules/behaviour/types';
import { behaviourFor } from '@/rules/engine/catalog';
import { permanentStatus } from '@/components/table/playerStatus';
import { pendingAll } from '@/components/table/pending';
import { LiveTable, type CardSpec } from './liveTable';

const rec = (name: string, typeLine: string, abilities: Ability[], pt?: [string, string]): CardBehaviour =>
  behaviourFor({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null } as CardDef, { [name]: { name, faces: [{ name, abilities }] } })!;
const spell = (name: string, typeLine: string, effects: Effect[]) => rec(name, typeLine, [{ kind: 'spell', effects }]);
const answer = (g: LiveTable, a: unknown) => g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: a } as never);
const refused = (g: LiveTable, a: unknown) => g.refusal({ kind: 'answer', seat: g.snap.pending!.seat, answer: a } as never);
const notes = (g: LiveTable) => (g.snap.recent ?? []).join('\n');
const q = (g: LiveTable) => g.question as { kind: string; unavailable?: Record<string, string>; options?: string[] } | undefined;
/** Pass until the stack is empty, answering each question with `pick` (undefined: stop there). */
const drive = (g: LiveTable, pick: (q: NonNullable<ReturnType<typeof q>>) => unknown = () => undefined) => {
  for (let i = 0; i < 60; i++) {
    if (g.snap.pending) { const a = pick(q(g)!); if (a === undefined) return g; answer(g, a); continue; }
    if (!g.snap.stack.items.length) return g;
    g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
  }
  return g;
};

const BASE: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Cub: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Elf: ['Creature — Elf', '', ['1', '1'], 1, '{G}'],
  Ox: ['Creature — Ox', '', ['2', '2'], 2, '{1}{G}'],
};

describe('PG-01: choose one that hasn\'t been chosen this turn', () => {
  const LADY_TEXT = 'Whenever another creature you control enters, choose one that hasn\'t been chosen this turn —\n• You gain 1 life.\n• You gain 2 life.\n• You gain 3 life.';
  const CARDS: Record<string, CardSpec> = {
    ...BASE,
    Lady: ['Legendary Creature — Elf', LADY_TEXT, ['3', '3'], 5, '{3}{G}{G}'],
    Muster: ['Sorcery', '', undefined, 2, '{1}{W}'],
    Blink: ['Instant', '', undefined, 1, '{W}'],
  };
  const records = {
    Lady: rec('Lady', 'Legendary Creature — Elf', [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'another', types: ['creature'], controller: 'you' } }, effects: [{ kind: 'choose_modes', min: 1, max: 1, notChosenThisTurn: true, modes: [[{ kind: 'gain_life', who: 'you', amount: 1 }], [{ kind: 'gain_life', who: 'you', amount: 2 }], [{ kind: 'gain_life', who: 'you', amount: 3 }]] }] } as Ability], ['3', '3']),
    Muster: spell('Muster', 'Sorcery', [{ kind: 'create_token', who: 'you', amount: 2, token: { name: 'Soldier', power: '1', toughness: '1', types: ['creature', 'Soldier'] } } as Effect]),
    Blink: spell('Blink', 'Instant', [{ kind: 'exile', what: { quantifier: 'target', types: ['creature'], controller: 'you' } }, { kind: 'move', what: { quantifier: 'that' }, from: 'exile', to: 'battlefield', underControlOf: 'you' }]),
  };
  const setup = (...hand: string[]) => new LiveTable(CARDS, [['Lady', ...hand], ['Cub']], records).put(0, 'Lady').act({ kind: 'start' });
  const cast = (g: LiveTable, name: string, extra: object = {}) => g.act({ kind: 'cast', seat: 0, iid: g.hand(name), pay: { self: true }, ...extra } as never);

  it('a mode used this turn is greyed with why, refused if sent anyway; all three used: the trigger is removed', () => {
    const g = setup('Bear', 'Elf', 'Ox', 'Cub');
    cast(g, 'Bear'); drive(g, () => ['0']);
    expect(g.t.players[0].life).toBe(41);
    cast(g, 'Elf'); drive(g);
    expect(q(g)).toMatchObject({ kind: 'choose_modes', unavailable: { 0: 'already chosen this turn' } });
    expect(refused(g, ['0'])).toMatch(/can't be chosen: already chosen this turn/);
    answer(g, ['1']); drive(g);
    expect(g.t.players[0].life).toBe(43);
    // The card says which modes were used this turn.
    const chip = permanentStatus(g.t, g.field('Lady')[0], 0).find((c) => /Chosen this turn/.test(c.name));
    expect(chip?.name).toBe('Chosen this turn: You gain 1 life · You gain 2 life');
    cast(g, 'Ox'); drive(g);
    expect(q(g)?.unavailable).toEqual({ 0: 'already chosen this turn', 1: 'already chosen this turn' });
    answer(g, ['2']); drive(g);
    expect(g.t.players[0].life).toBe(46);
    // The fourth creature: nothing left to choose; nobody is asked, the life total doesn't move, a note says why.
    cast(g, 'Cub'); drive(g);
    expect(g.snap.pending).toBeFalsy();
    expect(g.t.players[0].life).toBe(46);
    expect(notes(g)).toMatch(/Lady: every mode was already chosen this turn, so the trigger is removed/);
  });

  it('two creatures entering together: the second trigger must choose a different mode', () => {
    const g = setup('Muster');
    cast(g, 'Muster');
    const seen: (Record<string, string> | undefined)[] = [];
    drive(g, (x) => (x.kind === 'choose_modes' ? (seen.push(x.unavailable), [String(seen.length - 1)]) : x.kind === 'order_items' ? undefined : undefined));
    expect(seen).toEqual([undefined, { 0: 'already chosen this turn' }]);
    expect(g.t.players[0].life).toBe(43);
  });

  it('a new object after a flicker remembers nothing', () => {
    const g = setup('Bear', 'Blink', 'Elf');
    cast(g, 'Bear'); drive(g, () => ['0']);
    cast(g, 'Blink', { targets: { t0: [{ iid: g.field('Lady')[0] }] } }); drive(g);
    // Lady came back: a new object, so no mode of hers is used (and the chip is gone).
    expect(permanentStatus(g.t, g.field('Lady')[0], 0).some((c) => /Chosen this turn/.test(c.name))).toBe(false);
    cast(g, 'Elf'); drive(g);
    expect(q(g)).toMatchObject({ kind: 'choose_modes' });
    expect(q(g)?.unavailable).toBeUndefined();
    answer(g, ['0']); drive(g);
    expect(g.t.players[0].life).toBe(42);
  });
});

describe('PG-06: rebound (702.88a)', () => {
  const CARDS: Record<string, CardSpec> = { ...BASE, Echo: ['Instant', 'Rebound', undefined, 1, '{W}'] };
  const records = { Echo: rec('Echo', 'Instant', [{ kind: 'keyword', name: 'rebound' } as Ability, { kind: 'spell', effects: [{ kind: 'gain_life', who: 'you', amount: 2 }] }]) };
  const zones = (g: LiveTable) => ({ gy: g.t.players[0].zones.graveyard.length, ex: g.t.players[0].zones.exile.length });

  it('cast from the hand: exiled as it resolves, shown as coming up, cast free at the next upkeep, then to the graveyard', () => {
    const g = new LiveTable(CARDS, [['Echo'], ['Cub']], records).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Echo'), pay: { self: true } }); drive(g);
    expect(g.t.players[0].life).toBe(42);
    expect(zones(g)).toEqual({ gy: 0, ex: 1 });
    expect(notes(g)).toMatch(/Echo: rebound — exiled; Gabo may cast it from exile without paying its mana cost at the beginning of their next upkeep/);
    // The table's "coming up" list shows it on the exiled card.
    expect(pendingAll(g.t, 0).map((p) => p.line)).toEqual(['May be cast from exile without paying its mana cost at your next upkeep — rebound']);
    // Not at Ana's upkeep: at Gabo's next one.
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' } as never); drive(g);
    expect(g.t.activeSeat).toBe(1);
    expect(zones(g)).toEqual({ gy: 0, ex: 1 });
    g.act({ kind: 'advance', seat: 1, until: 'next_turn' } as never);
    drive(g, (x) => (x.kind === 'may' ? true : undefined));
    expect(g.t.activeSeat).toBe(0);
    expect(g.t.players[0].life).toBe(44);
    // Cast from exile this time: no rebound, it goes to the graveyard.
    expect(zones(g)).toEqual({ gy: 1, ex: 0 });
    expect(g.snap.overlay.delayed ?? []).toEqual([]);
  });

  it('not cast from the hand (from the graveyard, by the player\'s word): no rebound', () => {
    const g = new LiveTable(CARDS, [['Echo'], ['Cub']], records);
    const echo = g.hand('Echo');
    g.t = apply(g.t, { type: 'move', seat: 0, iids: [echo], to: 'graveyard' });
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: echo, pay: { self: true } });
    drive(g, (x) => (x.kind === 'may' ? true : undefined));
    expect(g.t.players[0].life).toBe(42);
    expect(zones(g)).toEqual({ gy: 1, ex: 0 });
    expect(g.snap.overlay.delayed ?? []).toEqual([]);
  });

  it('declined at the upkeep: it stays in exile', () => {
    const g = new LiveTable(CARDS, [['Echo'], ['Cub']], records).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Echo'), pay: { self: true } }); drive(g);
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' } as never); drive(g);
    g.act({ kind: 'advance', seat: 1, until: 'next_turn' } as never);
    drive(g, (x) => (x.kind === 'may' ? false : undefined));
    expect(g.t.players[0].life).toBe(42);
    expect(zones(g)).toEqual({ gy: 0, ex: 1 });
  });
});

describe('PG-05 conspire (702.78a), PG-02 new targets for replicate copies (707.10c)', () => {
  const CARDS: Record<string, CardSpec> = {
    ...BASE,
    Nudge: ['Sorcery', 'Conspire', undefined, 1, '{G}'],
    Twin: ['Sorcery', 'Replicate {G}', undefined, 1, '{G}'],
    Crow: ['Creature — Bird', '', ['1', '1'], 1, '{U}'],
  };
  const grow: Effect = { kind: 'add_counters', what: { quantifier: 'target', types: ['creature'] }, counter: '+1/+1', amount: 1 } as Effect;
  const records = {
    Nudge: rec('Nudge', 'Sorcery', [{ kind: 'keyword', name: 'conspire' } as Ability, { kind: 'spell', effects: [grow] }]),
    Twin: rec('Twin', 'Sorcery', [{ kind: 'keyword', name: 'replicate', param: '{G}' } as Ability, { kind: 'spell', effects: [grow] }]),
  };
  /** Green Bear, Elf, Nudge; blue Crow. */
  const colours = (g: LiveTable) => { g.t = { ...g.t, defs: Object.fromEntries(Object.entries(g.t.defs).map(([k, d]) => [k, { ...d, colors: d.name === 'Crow' ? ['U'] : ['Bear', 'Elf', 'Nudge', 'Twin', 'Ox'].includes(d.name) ? ['G'] : d.colors }])) }; return g; };
  const counters = (g: LiveTable, name: string) => g.field(name).map((x) => g.t.cards[x].counters['+1/+1'] ?? 0);

  it('conspire: offered with the creatures that share a colour; two tapped, the copy may take a new target', () => {
    const g = colours(new LiveTable(CARDS, [['Nudge', 'Bear', 'Elf', 'Crow', 'Ox'], ['Cub']], records)).put(0, 'Bear', 'Elf', 'Crow', 'Ox').act({ kind: 'start' });
    const [bear, elf, ox] = [g.field('Bear')[0], g.field('Elf')[0], g.field('Ox')[0]];
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Nudge'), pay: { self: true }, targets: { t0: [{ iid: bear }] } } as never);
    const ask = q(g) as unknown as { kind: string; among: string[]; text: string };
    expect(ask.kind).toBe('choose_objects');
    expect(ask.text).toMatch(/conspire: tap two untapped creatures you control that share a colour with it/);
    // The blue Crow doesn't share a colour with the green spell.
    expect(ask.among.sort()).toEqual([bear, elf, ox].sort());
    expect(refused(g, [elf])).toMatch(/conspire taps two creatures, not one/);
    answer(g, [elf, ox]);
    expect(g.t.cards[elf].tapped && g.t.cards[ox].tapped).toBe(true);
    expect(g.snap.stack.items.map((i) => i.text)).toContain('Nudge — conspire');
    // The copy is made: its controller may give it a new target (the Ox).
    drive(g, (x) => (x.kind === 'choose_objects' ? [ox] : undefined));
    expect(counters(g, 'Bear')).toEqual([1]);
    expect(counters(g, 'Ox')).toEqual([1]);
  });

  it('conspire declined: no copy', () => {
    const g = colours(new LiveTable(CARDS, [['Nudge', 'Bear', 'Elf'], ['Cub']], records)).put(0, 'Bear', 'Elf').act({ kind: 'start' });
    const bear = g.field('Bear')[0];
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Nudge'), pay: { self: true }, targets: { t0: [{ iid: bear }] } } as never);
    answer(g, []);
    drive(g);
    expect(counters(g, 'Bear')).toEqual([1]);
    expect(g.t.cards[g.field('Elf')[0]].tapped).toBeFalsy();
  });

  it('replicate twice: each copy is offered a new target', () => {
    const g = colours(new LiveTable(CARDS, [['Twin', 'Bear', 'Elf', 'Ox'], ['Cub']], records)).put(0, 'Bear', 'Elf', 'Ox').act({ kind: 'start' });
    const [bear, elf, ox] = [g.field('Bear')[0], g.field('Elf')[0], g.field('Ox')[0]];
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Twin'), pay: { self: true }, targets: { t0: [{ iid: bear }] } } as never);
    answer(g, 2);
    const asked: string[] = [];
    const picks = [elf, ox];
    drive(g, (x) => (x.kind === 'choose_objects' ? (asked.push((x as unknown as { text: string }).text), [picks[asked.length - 1]]) : undefined));
    expect(asked).toEqual([expect.stringMatching(/new target for copy 1 of Twin/), expect.stringMatching(/new target for copy 2 of Twin/)]);
    expect([...counters(g, 'Bear'), ...counters(g, 'Elf'), ...counters(g, 'Ox')]).toEqual([1, 1, 1]);
  });
});
