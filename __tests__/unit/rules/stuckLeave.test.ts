/**
 * A table never waits on somebody who isn't there (the "stuck states" pass of 2026-12-25): a player gone before the
 * first turn, the host gone, a question open as the game ends, everybody holding, the turn passed by hand to a player
 * who is out. Through the server's own TableEngine and rules plug. Made-up cards.
 */
import { fixedRolls } from '@/game/actions';
import type { CardDef, TableDeck, TableEvent } from '@/game';
import { TableEngine, type ServerMessage } from '@/game/engine';
import { ACT_FOR_WAIT_MS } from '@/rules/engine/actFor';
import { buildCatalog } from '@/rules/engine/catalog';
import { snapshotOf, type RulesAction } from '@/rules/engine/live';
import { rulesPlug } from '@/rules/engine/server';
import { wayForward } from '@/rules/engine/wayForward';
import { LiveTable, type CardSpec } from './liveTable';

const NOW = 5_000_000;
const GONE = NOW - ACT_FOR_WAIT_MS - 1;
const BEAR: CardDef = { id: 'Bear', name: 'Bear', typeLine: 'Creature — Bear', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: '2', toughness: '2' };
const deck = (seat: number): TableDeck => ({ deckId: `d${seat}`, name: `D${seat}`, commanders: [], library: [{ def: BEAR, quantity: 40 }] });

function table(away: Record<number, number>, keep = true) {
  let s = 3;
  const rng = () => { s = (s * 1103515245 + 12345) % 2 ** 31; return s / 2 ** 31; };
  const catalog = buildCatalog([0, 1, 2].map((seat) => ({ seat, defs: [BEAR] })), {});
  const e = TableEngine.create(['Gabo', 'Ana', 'Cara'].map((name, i) => ({ name, deck: deck(i) })), rng, rulesPlug(catalog, fixedRolls(20, 1, 1), { awaySince: (x) => away[x], now: () => NOW }));
  e.start(new Date(0));
  if (keep) for (const seat of [0, 1, 2]) by(e, seat, [{ type: 'keep', seat }]);
  return { e, behaviourOf: catalog.behaviourOf };
}
const why = (m?: ServerMessage) => (m?.t === 'reject' ? m.reason : null);
const by = (e: TableEngine, seat: number, events: TableEvent[]) => why(e.handle(seat, { kind: 'events', events }).messages.get(seat));
const rules = (e: TableEngine, seat: number, action: RulesAction) => why(e.handle(seat, { kind: 'rules', action }).messages.get(seat));
const concede = (seat: number): TableEvent => ({ type: 'player_lost', seat, reason: 'conceded' });

describe('before the first turn', () => {
  it('a player who concedes without keeping a hand does not hold the others', () => {
    for (const last of [true, false]) {
      const { e } = table({}, false);
      if (!last) expect(by(e, 2, [concede(2)])).toBeNull();
      for (const seat of [0, 1]) expect(by(e, seat, [{ type: 'keep', seat }])).toBeNull();
      if (last) expect(by(e, 2, [concede(2)])).toBeNull();
      expect(e.state.phase).toBe('playing');
      expect(rules(e, 0, { kind: 'start' })).toBeNull();
      expect(snapshotOf(e.state)!.stack.seats).toEqual([0, 1]);
    }
  });

  it('a player who is away: after the wait the host keeps their hand for them, and the cards they owe go to the bottom', () => {
    const away: Record<number, number> = {};
    const { e } = table(away, false);
    for (const seat of [0, 1]) by(e, seat, [{ type: 'keep', seat }]);
    // Cara takes three hands (two cards to put back) and closes the app.
    for (let i = 0; i < 3; i++) expect(by(e, 2, [{ type: 'mulligan', seat: 2, order: [] }])).toBeNull();
    expect(rules(e, 0, { kind: 'act_for', seat: 0, for: 2 })).toMatch(/Cara is at the table/);
    away[2] = GONE;
    expect(rules(e, 1, { kind: 'act_for', seat: 1, for: 2 })).toMatch(/Only the table host/);
    const seen = e.handle(0, { kind: 'rules', action: { kind: 'act_for', seat: 0, for: 2 } }).messages;
    expect(why(seen.get(0))).toBeNull();
    expect(e.state.phase).toBe('playing');
    expect(e.state.players[2].zones.hand).toHaveLength(5);
    // The host never learns which cards.
    for (const iid of [...e.state.players[2].zones.hand, ...e.state.players[2].zones.library]) expect(e.view(0).cards[iid]).toBeUndefined();
    expect(rules(e, 0, { kind: 'start' })).toBeNull();
  });
});

describe('the host is gone', () => {
  it('before the rules engine started: the next player at the table starts it, once the host has been away long enough', () => {
    const away: Record<number, number> = {};
    const { e } = table(away);
    expect(rules(e, 1, { kind: 'start' })).toMatch(/Only the table host/);
    away[0] = NOW - 1000;
    expect(rules(e, 1, { kind: 'start' })).toMatch(/Only the table host/);
    away[0] = GONE;
    expect(rules(e, 2, { kind: 'start' })).toMatch(/Only the table host/); // Ana comes first
    expect(rules(e, 1, { kind: 'start' })).toBeNull();
    expect(snapshotOf(e.state)).not.toBeNull();
  });

  it('with the game waiting on the host: the next player at the table moves it on for them', () => {
    const away: Record<number, number> = {};
    const { e } = table(away);
    rules(e, 0, { kind: 'start' });
    expect(snapshotOf(e.state)!.stack.priority).toBe(0);
    expect(rules(e, 1, { kind: 'act_for', seat: 1, for: 0 })).toMatch(/Only the table host/);
    away[0] = GONE;
    expect(rules(e, 2, { kind: 'act_for', seat: 2, for: 0 })).toMatch(/Only the table host/);
    expect(rules(e, 1, { kind: 'act_for', seat: 1, for: 0 })).toBeNull();
    expect(snapshotOf(e.view(2))!.notes.join('\n')).toMatch(/Ana passed priority for Gabo, who is away/);
    // Ana leaves too: Cara is next, for whichever of them the table waits on.
    away[1] = GONE;
    const seat = snapshotOf(e.state)!.stack.priority ?? e.state.activeSeat;
    expect([0, 1]).toContain(seat);
    expect(rules(e, 2, { kind: 'act_for', seat: 2, for: seat })).toBeNull();
  });
});

describe('the engine off', () => {
  it('Next turn never goes to a player who is out', () => {
    const { e } = table({});
    expect(by(e, 1, [concede(1)])).toBeNull();
    expect(by(e, 0, [{ type: 'next_turn', seat: 0 }])).toBeNull();
    expect(e.state.activeSeat).toBe(2);
  });
  it('the player whose turn it is left: anybody may pass the turn on', () => {
    const { e } = table({});
    expect(by(e, 1, [{ type: 'next_turn', seat: 1 }])).toMatch(/Only the active player/);
    expect(by(e, 0, [concede(0)])).toBeNull();
    expect(by(e, 2, [{ type: 'next_turn', seat: 2 }])).toBeNull();
    expect(e.state.activeSeat).toBe(1);
  });
  it('the player whose turn it is is away: the host passes the turn on for them', () => {
    const away: Record<number, number> = { };
    const { e } = table(away);
    by(e, 0, [{ type: 'next_turn', seat: 0 }]);
    expect(e.state.activeSeat).toBe(1);
    away[1] = GONE;
    expect(rules(e, 0, { kind: 'act_for', seat: 0, for: 1 })).toBeNull();
    expect(e.state.activeSeat).toBe(2);
  });
});

const CARDS: Record<string, CardSpec> = { Forest: ['Basic Land — Forest', '({T}: Add {G}.)'], Bear: ['Creature — Bear', '', ['2', '2'], 2, '{0}'], Study: ['Sorcery', 'Draw two cards, then discard a card.', undefined, 0, '{0}'], Zap: ['Instant', 'Zap deals 3 damage to any target.', undefined, 0, '{0}'] };

it('the last opponent leaves while you are being asked: the game is over and the question goes', () => {
  const g = new LiveTable(CARDS, [['Study'], ['Bear']]).act({ kind: 'start' });
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Study'), pay: { self: true } });
  for (let i = 0; i < 4 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  expect(g.snap.pending?.seat).toBe(0);
  g.act({ kind: 'manual', seat: 1, events: [{ type: 'player_lost', seat: 1, reason: 'conceded' }] });
  expect(g.snap.pending).toBeUndefined();
  expect(g.snap.private).toEqual({});
});

it('everybody holds every priority: each pass still moves the game on', () => {
  const g = new LiveTable(CARDS, [['Zap'], ['Zap'], ['Zap']]).act({ kind: 'start', flow: 'auto' });
  const turn = g.t.turn;
  for (let i = 0; i < 400 && g.t.turn < turn + 3; i++) {
    for (const seat of [0, 1, 2]) if (!g.snap.pending && !g.snap.holdAll?.includes(seat)) g.refusal({ kind: 'hold', seat, mode: 'all' });
    const way = wayForward(g.t, g.behaviourOf);
    if (way?.by !== 'engine') throw new Error('nobody can act');
    g.act(way.action.kind === 'pass' ? { ...way.action, keep: true } : way.action);
  }
  expect(g.t.turn).toBe(turn + 3);
});
