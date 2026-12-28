/**
 * What a seat may call a card (game/alias.ts): no phone reads the table's own ids, and a card that was somewhere a seat
 * can't see comes back to it under a new name (400.7, 406.3, 708.2).
 */
import type { CardDef, TableDeck, TableEvent } from '@/game';
import { AliasedTable, mapIds } from '@/game/alias';
import { TableEngine, type ServerMessage } from '@/game/engine';
import type { TableState } from '@/game/types';
import { applyPatch } from '@/game/view';
import { rngOf } from '@/rules/ai/types';
import { files, readFile } from '@/rules/scripts/replay/library';

const card = (name: string): CardDef => ({ id: name, name, typeLine: 'Creature — Bear', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: '2', toughness: '2' });
const deck = (n: number): TableDeck => ({ deckId: `d${n}`, name: `D${n}`, commanders: [], library: ['Bear', 'Ox', 'Elk', 'Cat'].map((x) => ({ def: card(`${x} ${n}`), quantity: 10 })) });
type Welcome = Extract<ServerMessage, { t: 'welcome' }>;

class Phones {
  gate: AliasedTable;
  views: TableState[];
  constructor(seats = 3) {
    const e = TableEngine.create(Array.from({ length: seats }, (_, i) => ({ name: 'ABC'[i], deck: deck(i) })), rngOf(5));
    e.start(new Date(0));
    this.gate = new AliasedTable(e, rngOf(9));
    this.views = Array.from({ length: seats }, (_, s) => (this.gate.welcome(s) as Welcome).view);
    for (let s = 0; s < seats; s++) this.do(s, { type: 'keep', seat: s });
  }
  send(seat: number, action: Parameters<AliasedTable['handle']>[1]): ServerMessage {
    const { messages } = this.gate.handle(seat, action, 'x');
    for (const [v, m] of messages) if (v !== null && m.t === 'update') this.views[v] = applyPatch(this.views[v], JSON.parse(JSON.stringify(m.patch)));
    this.last = messages;
    return messages.get(seat)!;
  }
  last = new Map<number | null, ServerMessage>();
  do(seat: number, ...events: TableEvent[]) {
    const m = this.send(seat, { kind: 'events', events });
    if (m.t === 'reject') throw new Error(m.reason);
  }
  hand = (s: number, k = 0) => this.views[s].players[s].zones.hand[k];
  field = (v: number, s: number) => this.views[v].players[s].zones.battlefield;
  play = (s: number, iid: string, faceDown?: true) => this.do(s, { type: 'move', seat: s, iids: [iid], to: 'battlefield', ...(faceDown ? { faceDown } : {}) });
}

test('a creature returned to a hand and played face down is not to be recognised', () => {
  const p = new Phones();
  p.play(0, p.hand(0));
  const [open] = p.field(1, 0);
  p.do(0, { type: 'move', seat: 0, iids: [p.field(0, 0)[0]], to: 'hand' });
  const real = p.gate.engine.state.players[0].zones.hand.at(-1)!, mine = p.hand(0, 6), counter = p.views[1].nextIid;
  p.play(0, mine, true);
  // The table's own id is the one everybody could count to; nobody reads it.
  expect(p.gate.engine.state.players[0].zones.battlefield).toEqual([real]);
  expect(real).toBe(`c${counter - 1}`);
  for (const v of [1, 2]) {
    const [down] = p.field(v, 0);
    expect(p.views[v].cards[down]).toMatchObject({ faceDown: true, defId: 'hidden' });
    expect([real, open, mine]).not.toContain(down);
    expect(JSON.stringify([...p.last].filter(([s]) => s === v))).not.toMatch(new RegExp(`"${real}"`));
  }
  expect(p.field(1, 0)).not.toEqual(p.field(2, 0));
  // Its owner followed it all along: the same card, the same name.
  expect(p.field(0, 0)).toEqual([mine]);
});

test('a hand shown and hidden again: what comes out of it face down is none of the cards that were seen', () => {
  const p = new Phones(2);
  p.do(0, { type: 'hand_shown', seat: 0, to: [1] } as unknown as TableEvent);
  const seen = [...p.views[1].players[0].zones.hand];
  expect(seen.every((i) => p.views[1].cards[i])).toBe(true);
  p.do(0, { type: 'hand_shown', seat: 0, to: [] } as unknown as TableEvent);
  p.play(0, p.hand(0), true);
  expect(seen).not.toContain(p.field(1, 0)[0]);
});

test('the names stay while a card can be followed, over a new connection and a restart, and the order of the cards says nothing', () => {
  const p = new Phones(2);
  p.play(0, p.hand(0));
  const [x] = p.field(1, 0);
  p.do(0, { type: 'tap', seat: 0, iids: p.field(0, 0), tapped: true });
  p.do(0, { type: 'move', seat: 0, iids: p.field(0, 0), to: 'graveyard' });
  expect(p.views[1].players[0].zones.graveyard).toEqual([x]);
  p.gate = new AliasedTable(p.gate.engine, rngOf(1), JSON.parse(JSON.stringify(p.gate.book)));
  const again = (p.gate.welcome(1) as Welcome).view;
  expect(again).toEqual(p.views[1]);
  const keys = Object.keys(again.cards);
  expect(keys).toEqual([...keys].sort());
  // The step taken back and done again: it was in the hand between, and nobody saw which one it was.
  p.play(0, p.hand(0), true);
  const [down] = p.field(1, 0);
  p.send(0, { kind: 'undo' });
  p.play(0, p.hand(0), true);
  expect(p.field(1, 0)[0]).not.toBe(down);
});

test('a refusal names the card as the seat knows it', () => {
  const p = new Phones(2);
  p.play(0, p.hand(0), true);
  const [down] = p.field(1, 0), [real] = p.gate.engine.state.players[0].zones.battlefield;
  p.do(0, { type: 'move', seat: 0, iids: p.field(0, 0), to: 'exile', faceDown: true });
  p.play(1, p.hand(1));
  const m = p.send(1, { kind: 'events', events: [{ type: 'attach', seat: 1, iid: p.field(1, 1)[0], to: p.views[1].players[0].zones.exile[0] }] });
  expect(m.t).toBe('reject');
  expect(JSON.stringify(m)).not.toMatch(new RegExp(`\\b${real}\\b`));
  expect(p.views[1].players[0].zones.exile).toEqual([down]);
});

test("the table's own ids are no names: trying them tells nothing", () => {
  const p = new Phones(2);
  p.play(0, p.hand(0), true);
  const [real] = p.gate.engine.state.players[0].zones.battlefield, [down] = p.field(1, 0);
  const why = (to: string) => { const m = p.send(1, { kind: 'events', events: [{ type: 'attach', seat: 1, iid: p.hand(1), to }] }); return m.t === 'reject' ? m.reason : 'done'; };
  expect(why(real)).toBe(why('c77777'));
  // …but what a phone counted itself, playing on before the answer came, is its own card.
  p.play(1, p.hand(1));
  const own = p.gate.engine.state.players[1].zones.battlefield[0];
  p.do(1, { type: 'tap', seat: 1, iids: [own], tapped: true });
  expect(p.views[1].cards[p.field(1, 1)[0]].tapped).toBe(true);
  expect(down).not.toBe(real);
});

test('everything a phone ever asked for in the replay library comes back to the card it named', () => {
  const kinds = new Set<string>();
  let ids = 0;
  for (const f of files()) for (const g of readFile(f)) for (const e of g.entries as unknown as { a?: { kind?: string } }[]) {
    if (!e.a) continue;
    kinds.add(e.a.kind ?? 'events');
    const names = new Map<string, string>(), back = new Map<string, string>();
    const told = mapIds(e.a, (i) => { if (!names.has(i)) { const n = `c${100000000 + names.size * 7919}`; names.set(i, n); back.set(n, i); } return names.get(i)!; });
    ids += names.size;
    // No id is left standing in a form the gate doesn't know…
    expect(JSON.stringify(told).replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, '')).not.toMatch(/(?<![A-Za-z0-9])c\d{1,7}(?!\d)/);
    // …and each finds its card again.
    expect(mapIds(told, (n) => back.get(n) ?? 'c0')).toEqual(e.a);
  }
  expect(ids).toBeGreaterThan(1000);
  expect(kinds.size).toBeGreaterThan(8);
  console.info([...kinds].sort().join(' '), ids);
});
