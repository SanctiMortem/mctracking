import { apply, createTable, describeEvent, TableError, type CardDef, type TableDeck, type TableState } from '@/game';

const def = (id: string, typeLine: string): CardDef =>
  ({ id, name: id, typeLine, oracleText: null, imageNormal: null, imageSmall: null, faces: null, colors: [] });
const deck = (n: number): TableDeck => ({
  deckId: 'd', name: 'd', commanders: [def('Cmdr', 'Legendary Creature — Elf')],
  library: [{ def: def('Forest', 'Basic Land — Forest'), quantity: n }],
});
function playing(n = 5): TableState {
  const t = createTable([{ name: 'Gabo', deck: deck(n) }, { name: 'Ana', deck: deck(n) }]);
  return { ...t, phase: 'playing', turn: 1 };
}

describe('turn structure events (rules engine)', () => {
  it('steps move forward only; cleanup may repeat; begin_turn starts the next turn at untap', () => {
    let t = apply(playing(), { type: 'step', seat: 0, step: 'untap' });
    t = apply(t, { type: 'step', seat: 0, step: 'upkeep' });
    expect(() => apply(t, { type: 'step', seat: 0, step: 'untap' })).toThrow(TableError);
    expect(() => apply(t, { type: 'step', seat: 1, step: 'draw' })).toThrow(/active player/);
    t = apply(t, { type: 'step', seat: 0, step: 'cleanup' });
    t = apply(t, { type: 'step', seat: 0, step: 'cleanup' });
    t = apply(t, { type: 'begin_turn', seat: 1 });
    expect(t).toMatchObject({ turn: 2, activeSeat: 1, step: 'untap' });
    expect(describeEvent(t, { type: 'step', seat: 1, step: 'upkeep' })).toBe('Upkeep');
  });

  it('player_lost marks the player out, once; a lost player can\'t begin a turn', () => {
    let t = apply(playing(), { type: 'player_lost', seat: 1, reason: 'conceded' });
    expect(t.players[1].lost).toBe('conceded');
    expect(() => apply(t, { type: 'player_lost', seat: 1, reason: 'life' })).toThrow(/already/);
    expect(() => apply(t, { type: 'begin_turn', seat: 1 })).toThrow(/out of the game/);
    t = apply(t, { type: 'begin_turn', seat: 0 });
    expect(t.activeSeat).toBe(0);
  });

  it('commanders are flagged when the table is created', () => {
    const t = playing();
    const cmdr = t.players[0].zones.command[0];
    expect(t.cards[cmdr].commander).toBe(true);
    expect(t.cards[t.players[0].zones.library[0]].commander).toBeUndefined();
  });

  it('counters stay at 0 with the engine on, and still go away without it (goldfish unchanged)', () => {
    let t = playing();
    const land = t.players[0].zones.library[0];
    t = apply(t, { type: 'move', seat: 0, iids: [land], to: 'battlefield' });
    t = apply(t, { type: 'counter', seat: 0, iid: land, kind: 'loyalty', delta: 1 });
    const off = apply(t, { type: 'counter', seat: 0, iid: land, kind: 'loyalty', delta: -1 });
    expect(off.cards[land].counters).toEqual({});
    const on = apply(apply(t, { type: 'step', seat: 0, step: 'main1' }), { type: 'counter', seat: 0, iid: land, kind: 'loyalty', delta: -3 });
    expect(on.cards[land].counters).toEqual({ loyalty: 0 });
  });

  it('a draw from an empty library is recorded (704.5b)', () => {
    let t = playing(1);
    t = apply(t, { type: 'draw', seat: 0, count: 1 });
    expect(t.players[0].failedDraws).toBeUndefined();
    t = apply(t, { type: 'draw', seat: 0, count: 1 });
    expect(t.players[0].failedDraws).toBe(1);
  });

  it('next_turn still untaps and draws; with the engine on it lands in main 1', () => {
    const off = apply(playing(), { type: 'next_turn', seat: 1 });
    expect(off.step).toBeUndefined();
    expect(off.players[1].zones.hand).toHaveLength(1);
    const on = apply(apply(playing(), { type: 'step', seat: 0, step: 'end' }), { type: 'next_turn', seat: 1 });
    expect(on.step).toBe('main1');
  });
});

describe('search_library (701.19)', () => {
  it('moves the found cards (tapped onto the battlefield when asked); finding nothing is fine; only from your own library', () => {
    let t = playing(4);
    const [a, b] = t.players[0].zones.library;
    t = apply(t, { type: 'search_library', seat: 0, found: [{ iid: a, to: 'battlefield', tapped: true }, { iid: b, to: 'hand' }], reveal: true });
    expect(t.cards[a]).toMatchObject({ tapped: true });
    expect(t.players[0].zones.battlefield).toContain(a);
    expect(t.players[0].zones.hand).toContain(b);
    expect(apply(t, { type: 'search_library', seat: 0, found: [] }).players[0].zones.library).toHaveLength(2);
    expect(() => apply(t, { type: 'search_library', seat: 0, found: [{ iid: t.players[1].zones.library[0], to: 'hand' }] })).toThrow(/not in your library/);
    expect(describeEvent(t, { type: 'search_library', seat: 0, found: [{ iid: t.players[0].zones.library[0], to: 'hand' }] })).toBe('Searched their library and put 1 card into their hand');
  });
});

describe('copies (707)', () => {
  it('become_copy sets what it copies; a token copy of a copy copies the same card; leaving the battlefield ends it', () => {
    let t = playing(4);
    const [a, b] = t.players[0].zones.library;
    t = apply(t, { type: 'move', seat: 0, iids: [a, b], to: 'battlefield' });
    const cmdr = t.players[0].zones.command[0];
    t = apply(t, { type: 'become_copy', seat: 0, iid: a, of: t.cards[cmdr].defId });
    expect(t.cards[a].copyOf).toBe('Cmdr');
    expect(describeEvent(t, { type: 'become_copy', seat: 0, iid: b, of: 'Cmdr' })).toBe('Forest became a copy of Cmdr');
    t = apply(t, { type: 'copy', seat: 0, iid: a });
    const token = t.players[0].zones.battlefield.find((i) => t.cards[i].isToken)!;
    expect(t.cards[token].copyOf).toBe('Cmdr');
    t = apply(t, { type: 'move', seat: 0, iids: [a], to: 'hand' });
    expect(t.cards[a].copyOf).toBeUndefined();
    expect(() => apply(t, { type: 'become_copy', seat: 0, iid: b, of: 'Nope' })).toThrow(/unknown card/);
  });
});

describe('reveal (701.20)', () => {
  it('records cards shown from hand or library; nothing moves; only your own', () => {
    const t = playing(3);
    const [a] = t.players[0].zones.library;
    const after = apply(t, { type: 'reveal', seat: 0, iids: [a] });
    expect(after.players[0].zones.library).toEqual(t.players[0].zones.library);
    expect(() => apply(t, { type: 'reveal', seat: 0, iids: [t.players[1].zones.library[0]] })).toThrow(/not in your hand or library/);
    expect(describeEvent(t, { type: 'reveal', seat: 0, iids: [a] })).toBe('Revealed Forest');
  });
});

describe('engine flags on move and tap', () => {
  it('sacrifice / played / forMana are recorded on the event only; the reducer behaves the same', () => {
    let t = playing(3);
    const [a] = t.players[0].zones.library;
    const plain = apply(t, { type: 'move', seat: 0, iids: [a], to: 'battlefield' });
    const played = apply(t, { type: 'move', seat: 0, iids: [a], to: 'battlefield', played: true });
    expect(played.players).toEqual(plain.players);
    t = plain;
    expect(apply(t, { type: 'tap', seat: 0, iids: [a], tapped: true, forMana: true }).cards[a].tapped).toBe(true);
    expect(apply(t, { type: 'move', seat: 0, iids: [a], to: 'graveyard', sacrifice: true }).players[0].zones.graveyard).toEqual([a]);
  });
});

describe('recorded casting (601.2)', () => {
  it('a move can carry how the spell was cast; the reducer is unchanged; the log says it', () => {
    const t = playing(3);
    const [a] = t.players[0].zones.library;
    const plain = apply(t, { type: 'move', seat: 0, iids: [a], to: 'battlefield' });
    const cast = apply(t, { type: 'move', seat: 0, iids: [a], to: 'battlefield', cast: { x: 3, kicked: 1, from: 'library' } });
    expect(cast.players).toEqual(plain.players);
    expect(describeEvent(t, { type: 'move', seat: 0, iids: [a], to: 'battlefield', cast: { x: 3, kicked: 1, from: 'library' } })).toBe('Cast Forest (X=3, kicked, from the library)');
    expect(describeEvent(t, { type: 'move', seat: 0, iids: [a], to: 'battlefield', cast: {} })).toBe('Cast Forest (from the library)');
  });
});

describe('keyword action events (701)', () => {
  it('goad lasts until the goader\'s next turn; monstrous and goad end when it leaves', () => {
    let t = playing(3);
    const [a] = t.players[1].zones.library;
    t = apply(t, { type: 'move', seat: 1, iids: [a], to: 'battlefield' });
    t = apply(t, { type: 'goad', seat: 0, iids: [a] });
    t = apply(t, { type: 'monstrous', seat: 1, iid: a });
    expect(t.cards[a]).toMatchObject({ goadedBy: [0], monstrous: true });
    expect(describeEvent(t, { type: 'goad', seat: 0, iids: [a] })).toBe('Goaded Forest');
    expect(apply(t, { type: 'begin_turn', seat: 1 }).cards[a].goadedBy).toEqual([0]);
    expect(apply(t, { type: 'begin_turn', seat: 0 }).cards[a].goadedBy).toBeUndefined();
    const gone = apply(t, { type: 'move', seat: 1, iids: [a], to: 'hand' });
    expect(gone.cards[a].goadedBy).toBeUndefined();
    expect(gone.cards[a].monstrous).toBeUndefined();
  });

  it('the monarch, the initiative and dungeons', () => {
    let t = playing(3);
    t = apply(t, { type: 'designation', seat: 1, which: 'monarch' });
    t = apply(t, { type: 'designation', seat: 0, which: 'initiative' });
    expect(t).toMatchObject({ monarch: 1, initiative: 0 });
    t = apply(t, { type: 'venture', seat: 0, dungeon: 'Undercity', room: 'Secret Entrance' });
    expect(t.players[0].dungeon).toEqual({ name: 'Undercity', room: 'Secret Entrance' });
    expect(describeEvent(t, { type: 'dungeon_completed', seat: 0 })).toBe('Completed Undercity');
    t = apply(t, { type: 'dungeon_completed', seat: 0 });
    expect(t.players[0]).toMatchObject({ dungeonsDone: ['Undercity'] });
    expect(t.players[0].dungeon).toBeUndefined();
    expect(() => apply(t, { type: 'dungeon_completed', seat: 0 })).toThrow(/Not in a dungeon/);
  });

  it('a move can put cards onto the battlefield face down (manifest)', () => {
    const t = playing(3);
    const [a] = t.players[0].zones.library;
    expect(apply(t, { type: 'move', seat: 0, iids: [a], to: 'battlefield', faceDown: true }).cards[a].faceDown).toBe(true);
  });
});
