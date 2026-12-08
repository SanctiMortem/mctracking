/**
 * The rules engine on the table server, in process: a real TableEngine (what the Durable Object
 * wraps) with the rules plug. Priority goes round the seats; a seat acts only for itself; a
 * question's library cards are shown to the asked seat alone; the snapshot's private part never
 * reaches another phone.
 */
import { fixedRolls } from '@/game/actions';
import type { CardDef, TableDeck } from '@/game';
import { TableEngine, type ServerMessage } from '@/game/engine';
import { buildCatalog } from '@/rules/engine/catalog';
import { snapshotOf, swapActionSeats, swapSnapshotSeats, type RulesAction } from '@/rules/engine/live';
import { rulesPlug } from '@/rules/engine/server';

function seeded(seed = 3) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2 ** 31;
    return s / 2 ** 31;
  };
}
const card = (name: string, typeLine: string, oracleText: string, pt?: [string, string]): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null });
const CARDS = [
  card('Opt', 'Instant', 'Scry 1.\nDraw a card.'),
  card('Shock', 'Instant', 'Shock deals 2 damage to any target.'),
  card('Grizzly Bears', 'Creature — Bear', '', ['2', '2']),
];
const deck = (seat: number): TableDeck => ({ deckId: `d${seat}`, name: `D${seat}`, commanders: [], library: CARDS.map((def) => ({ def, quantity: 10 })) });

function table() {
  const catalog = buildCatalog([{ seat: 0, defs: CARDS }, { seat: 1, defs: CARDS }], {});
  const e = TableEngine.create([{ name: 'Gabo', deck: deck(0) }, { name: 'Ana', deck: deck(1) }], seeded(), rulesPlug(catalog, fixedRolls(20, 1, 1, 1)));
  e.start(new Date(0));
  for (const seat of [0, 1]) e.handle(seat, { kind: 'events', events: [{ type: 'keep', seat }] });
  return e;
}
const act = (e: TableEngine, seat: number, action: RulesAction) => {
  const { messages } = e.handle(seat, { kind: 'rules', action });
  const mine = messages.get(seat) as ServerMessage;
  if (mine.t === 'reject') throw new Error(mine.reason);
  return messages;
};
const named = (e: TableEngine, seat: number, name: string) => e.state.players[seat].zones.hand.find((i) => e.state.defs[e.state.cards[i].defId].name === name)!;

describe('rules engine on the table server', () => {
  it('only the host switches it on; a seat acts only for itself; priority goes round', () => {
    const e = table();
    expect(() => act(e, 1, { kind: 'start' })).toThrow(/host/);
    act(e, 0, { kind: 'start' });
    expect(snapshotOf(e.state)).not.toBeNull();
    const shock = named(e, 0, 'Shock');
    expect(() => act(e, 1, { kind: 'cast', seat: 0, iid: shock })).toThrow(/not your seat/);
    act(e, 0, { kind: 'cast', seat: 0, iid: shock, targets: { t0: [{ seat: 1 }] } });
    act(e, 0, { kind: 'pass', seat: 0 });
    // Ana has priority now: Gabo's Shock hasn't resolved yet.
    expect(e.state.players[1].life).toBe(40);
    expect(() => act(e, 0, { kind: 'pass', seat: 0 })).toThrow(/priority/);
    act(e, 1, { kind: 'pass', seat: 1 });
    expect(e.state.players[1].life).toBe(38);
  });

  it('a question shows its library cards to the asked seat only; the other phone gets no private part', () => {
    const e = table();
    act(e, 0, { kind: 'start' });
    act(e, 0, { kind: 'cast', seat: 0, iid: named(e, 0, 'Opt') });
    act(e, 0, { kind: 'pass', seat: 0 });
    const messages = act(e, 1, { kind: 'pass', seat: 1 });
    const snap = snapshotOf(e.state)!;
    expect(snap.pending).toMatchObject({ kind: 'resolve', seat: 0 });
    const top = e.state.players[0].zones.library[0];
    // Gabo sees the card he's scrying; Ana's view has no private question and no card.
    expect(e.view(0).cards[top]).toBeDefined();
    expect(e.view(1).cards[top]).toBeUndefined();
    expect((snapshotOf(e.view(1))!.private as Record<string, unknown>)['0']).toBeUndefined();
    expect((snapshotOf(e.view(0))!.private as Record<string, { question: { kind: string } }>)['0'].question.kind).toBe('order_library');
    // The patch Ana's phone got carries the snapshot without it.
    const ana = messages.get(1) as Extract<ServerMessage, { t: 'update' }>;
    expect(JSON.stringify(ana.patch.rules ?? {})).not.toContain(top);
    act(e, 0, { kind: 'answer', seat: 0, answer: { top: [], away: [top] } });
    expect(snapshotOf(e.state)!.pending).toBeUndefined();
    expect(e.state.players[0].zones.library[e.state.players[0].zones.library.length - 1]).toBe(top);
  });

  it('moves by hand go through the engine and are checked as the seat\'s own', () => {
    const e = table();
    act(e, 0, { kind: 'start' });
    const bears = named(e, 1, 'Grizzly Bears');
    expect(() => act(e, 0, { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [bears], to: 'battlefield' }] })).toThrow(/not yours/);
    act(e, 1, { kind: 'manual', seat: 1, events: [{ type: 'move', seat: 1, iids: [bears], to: 'battlefield' }] });
    expect(e.state.players[1].zones.battlefield).toContain(bears);
  });

  it('a phone sees its own seat as 0: snapshot and actions swap seats both ways', () => {
    const e = table();
    act(e, 0, { kind: 'start' });
    act(e, 0, { kind: 'cast', seat: 0, iid: named(e, 0, 'Shock'), targets: { t0: [{ seat: 1 }] } });
    const onAna = swapSnapshotSeats(snapshotOf(e.view(1))!, 1, 0);
    expect(onAna.stack.items[0]).toMatchObject({ controller: 1, targets: { t0: [{ seat: 0 }] } });
    act(e, 0, { kind: 'pass', seat: 0 });
    // Ana's phone passes as its seat 0; sent as seat 1.
    act(e, 1, swapActionSeats({ kind: 'pass', seat: 0 }, 0, 1));
    expect(e.state.players[1].life).toBe(38);
  });

  it('replaying the log (a Durable Object waking up) gives the same game', () => {
    const e = table();
    act(e, 0, { kind: 'start' });
    act(e, 0, { kind: 'cast', seat: 0, iid: named(e, 0, 'Shock'), targets: { t0: [{ seat: 1 }] } });
    const again = new TableEngine(e.data, seeded(), rulesPlug(buildCatalog([{ seat: 0, defs: CARDS }, { seat: 1, defs: CARDS }], {})));
    expect(again.state).toEqual(e.state);
    expect(again.view(1)).toEqual(e.view(1));
  });

  it("the newer seat actions are checked like the old ones: no modify / turn face up / unlock for another seat", () => {
    const e = table();
    act(e, 0, { kind: 'start' });
    const bears = named(e, 0, 'Grizzly Bears');
    act(e, 0, { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [bears], to: 'battlefield' }] });
    expect(() => act(e, 1, { kind: 'modify', seat: 0, iids: [bears], power: 3, toughness: 3, until: 'permanent' })).toThrow(/not your seat/);
    expect(() => act(e, 1, { kind: 'turn_face_up', seat: 0, iid: bears })).toThrow(/not your seat/);
    expect(() => act(e, 1, { kind: 'unlock', seat: 0, iid: bears, door: 0 })).toThrow(/not your seat/);
    expect(() => act(e, 1, { kind: 'nonsense', seat: 1 } as unknown as RulesAction)).toThrow(/Not a rules action/);
    // The seat itself may: its own creature gets +3/+3 by hand, through the server.
    act(e, 0, { kind: 'modify', seat: 0, iids: [bears], power: 3, toughness: 3, until: 'end_of_turn' });
    expect(snapshotOf(e.state)!.overlay.pumps).toHaveLength(1);
  });
});
