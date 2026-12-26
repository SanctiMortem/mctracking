/**
 * Casting and activating at the live table (judge-sim R12, R13, R14, R16, R18): "Activate only if …"
 * and "only once each turn" are enforced (602.5b); a player who left isn't "each opponent" (800.4a);
 * the top card of the library can be cast when a card allows it, and a land played from a graveyard
 * (601.3, 305.1); permissions from earlier effects ("you may cast that card") work from another
 * player's exile, for free when they say so; and a card the engine doesn't know says so.
 * Made-up cards, records written in the engine's vocabulary.
 */
import { apply } from '@/game';
import type { Ability, CardBehaviour, Effect } from '@/rules/behaviour/types';
import { asInstruction } from '@/rules/engine/live';
import { LiveTable, type CardSpec } from './liveTable';

const record = (name: string, ...abilities: Ability[]): CardBehaviour => ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] }) as CardBehaviour;
const gain = (n: number): Effect => ({ kind: 'gain_life', who: 'you', amount: n });

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2']],
  Idol: ['Artifact', ''],
  Maker: ['Sorcery', 'Create a 1/1 white Soldier creature token.'],
  Font: ['Artifact', '{0}: You gain 1 life. Activate only once each turn.'],
  Drain: ['Sorcery', 'Each opponent loses 3 life.'],
  Heal: ['Instant', 'You gain 5 life.'],
  Oracle: ['Enchantment', ''],
  Crucible: ['Artifact', ''],
  'Weird Relic': ['Artifact', 'Do something nobody can read, twice.'],
  // A name on the council's waiting list, with made-up text (the list is matched by name).
  'Curse of Opulence': ['Enchantment', 'Whenever a creature you control enters, draw a card.'],
};
const life = (g: LiveTable, seat = 0) => g.t.players[seat].life;
const notes = (g: LiveTable) => g.snap.notes.join('\n');

describe('"Activate only if …" and "only once each turn" (602.5b, R16)', () => {
  const IDOL = record('Idol', { kind: 'activated', costs: [{ kind: 'tap' }], effects: [gain(1)], isManaAbility: false, restriction: { kind: 'this_turn', event: { on: 'token_created', who: 'you' } } });

  it('refused until a token was created this turn', () => {
    const g = new LiveTable(CARDS, [['Idol', 'Maker']], { Idol: IDOL }).put(0, 'Idol').act({ kind: 'start' });
    const [idol] = g.field('Idol');
    expect(g.refusal({ kind: 'activate', seat: 0, iid: idol, index: 0 })).toMatch(/Idol: activate only if you created a token this turn \(602\.5b\)/);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Maker') }).act({ kind: 'pass', seat: 0 });
    g.act({ kind: 'activate', seat: 0, iid: idol, index: 0 }).act({ kind: 'pass', seat: 0 });
    expect(life(g)).toBe(41);
  });

  it('once each turn: the second time is refused; next turn it works again', () => {
    const g = new LiveTable(CARDS, [['Font']]).put(0, 'Font').act({ kind: 'start' });
    const [font] = g.field('Font');
    g.act({ kind: 'activate', seat: 0, iid: font, index: 0 }).act({ kind: 'pass', seat: 0 });
    expect(g.refusal({ kind: 'activate', seat: 0, iid: font, index: 0 })).toMatch(/only once each turn \(602\.5b\)/);
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    g.act({ kind: 'activate', seat: 0, iid: font, index: 0 }).act({ kind: 'pass', seat: 0 });
    expect(life(g)).toBe(42);
  });
});

describe('a player who left the game isn\'t "each opponent" (800.4a, R18)', () => {
  it('"each opponent loses 3 life" skips the player who is out', () => {
    const g = new LiveTable(CARDS, [['Drain'], [], []]).act({ kind: 'start' });
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'player_lost', seat: 2, reason: 'conceded' }] });
    const before = life(g, 2);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Drain') });
    for (let i = 0; i < 4 && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    expect(life(g, 1)).toBe(37);
    expect(life(g, 2)).toBe(before);
  });
});

describe('playing from unusual places (601.3, 305.1, R14)', () => {
  const ORACLE = record('Oracle', { kind: 'static', effect: { kind: 'play_from', who: 'you', what: { quantifier: 'a', noun: 'spell' }, zone: 'library_top', mode: 'cast' } });
  const CRUCIBLE = record('Crucible', { kind: 'static', effect: { kind: 'play_from', who: 'you', what: { quantifier: 'a', types: ['land'], noun: 'card' }, zone: 'graveyard', mode: 'play' } });
  const top = (g: LiveTable, name: string) => {
    const iid = g.hand(name);
    g.t = apply(g.t, { type: 'move', seat: 0, iids: [iid], to: 'library', where: 'top' });
    return iid;
  };

  it('"you may cast spells from the top of your library": the top card is cast, resolves and goes to the graveyard', () => {
    const g = new LiveTable(CARDS, [['Oracle', 'Heal']], { Oracle: ORACLE }).put(0, 'Oracle');
    const heal = top(g, 'Heal');
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: heal });
    // It left the library as it was cast (it isn't the top card any more).
    expect(g.t.players[0].zones.library).not.toContain(heal);
    expect(g.stackNames()).toEqual(['Heal']);
    g.act({ kind: 'pass', seat: 0 });
    expect(life(g)).toBe(45);
    expect(g.t.players[0].zones.graveyard).toContain(heal);
    expect(notes(g)).not.toMatch(/doesn't see what allows it/);
  });

  it('with nothing that allows it, it still goes through by hand, with a note; a card deeper in the library is refused', () => {
    const g = new LiveTable(CARDS, [['Heal']]);
    const heal = top(g, 'Heal');
    g.act({ kind: 'start' });
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.t.players[0].zones.library[3] })).toMatch(/Only the top card/);
    g.act({ kind: 'cast', seat: 0, iid: heal });
    expect(notes(g)).toMatch(/cast Heal from the top of the library: the engine doesn't see what allows it/);
  });

  it('a land from the graveyard with a Crucible-style permission: it uses the land drop', () => {
    const g = new LiveTable(CARDS, [['Crucible', 'Forest', 'Forest']], { Crucible: CRUCIBLE }).put(0, 'Crucible');
    const [a, b] = g.t.players[0].zones.hand.filter((i) => g.t.defs[g.t.cards[i].defId].name === 'Forest');
    g.t = apply(g.t, { type: 'move', seat: 0, iids: [a, b], to: 'graveyard' });
    g.act({ kind: 'start' });
    g.act({ kind: 'play_land', seat: 0, iid: a });
    expect(g.t.players[0].zones.battlefield).toContain(a);
    expect(notes(g)).not.toMatch(/doesn't see what allows it/);
    expect(g.refusal({ kind: 'play_land', seat: 0, iid: b })).toMatch(/already played your land/);
  });
});

describe('"you may cast that card" from an earlier effect', () => {
  it("a card in another player's exile, without paying, and the permission is used up", () => {
    const g = new LiveTable(CARDS, [[], ['Heal']]);
    const heal = g.hand('Heal', 1);
    g.t = apply(g.t, { type: 'move', seat: 1, iids: [heal], to: 'exile' });
    g.act({ kind: 'start' });
    expect(g.refusal({ kind: 'cast', seat: 0, iid: heal })).toMatch(/Nothing lets you cast that card/);
    // The effect that exiled it said "you may cast it this turn without paying its mana cost".
    const snap = g.snap;
    g.t = { ...g.t, rules: { ...snap, overlay: { ...snap.overlay, mayPlay: [{ iids: [heal], seat: 0, mode: 'cast', until: 'end_of_turn', free: true }] } } as never };
    g.act({ kind: 'cast', seat: 0, iid: heal });
    expect(g.snap.stack.items[0].cast).toMatchObject({ from: 'exile', free: true });
    expect(g.snap.overlay.mayPlay ?? []).toEqual([]);
    for (let i = 0; i < 4 && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    expect(life(g)).toBe(45);
    // 608.2n: it goes to its owner's graveyard.
    expect(g.t.players[1].zones.graveyard).toContain(heal);
  });
});

describe('a card the engine doesn\'t know says so (R12, R13)', () => {
  it('unreadable text: one plain instruction when it enters, not repeated every step', () => {
    const g = new LiveTable(CARDS, [['Weird Relic']]).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Weird Relic') }).act({ kind: 'pass', seat: 0 });
    expect(notes(g)).toMatch(/Weird Relic: the engine doesn't know part of this card yet — do it by hand/);
    g.act({ kind: 'pass', seat: 0 });
    expect(g.snap.notes.filter((n) => /Weird Relic: the engine doesn't know/.test(n))).toHaveLength(1);
  });

  it("a card on the council's waiting list (the reader's draft runs): the note says the engine doesn't know it fully", () => {
    const g = new LiveTable(CARDS, [['Curse of Opulence']]).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Curse of Opulence') }).act({ kind: 'pass', seat: 0 });
    expect(notes(g)).toMatch(/Curse of Opulence: the engine doesn't know this card fully yet .*by hand/);
  });

  it('a step the resolver leaves to the players reads as an instruction', () => {
    expect(asInstruction('Windfall: discard (choose who)')).toBe('Windfall: discard (choose who) — do it by hand');
    expect(asInstruction('Relic: add the mana by hand')).toBe('Relic: add the mana by hand');
    expect(asInstruction('Rite: only if you control a Bear — check it')).toBe('Rite: only if you control a Bear — check it');
  });
});
