/**
 * Acting on, and reading about, another seat's cards when every seat has names of its own for them (game/alias.ts): what the
 * table smoke test checks between two phones, through the same gate. Each phone knows only what it was sent. Made-up cards.
 */
import type { CardDef, TableDeck, TableEvent } from '@/game';
import { fixedRolls } from '@/game/actions';
import { AliasedTable } from '@/game/alias';
import { TableEngine, type ServerMessage } from '@/game/engine';
import type { TableState } from '@/game/types';
import { applyPatch } from '@/game/view';
import { rngOf } from '@/rules/ai/types';
import { buildCatalog } from '@/rules/engine/catalog';
import { snapshotOf, type RulesAction } from '@/rules/engine/live';
import { rulesPlug } from '@/rules/engine/server';

const card = (name: string, typeLine: string, oracleText = '', more: Partial<CardDef> = {}): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: [], power: '2', toughness: '2', ...more });
const COBRA = card('Cobra', 'Creature — Snake', 'Haste');
const WALL = card('Wall', 'Creature — Wall', '', { power: '3', toughness: '3' });
const ROOM = card('Quiet Study // Grand Hall', 'Enchantment — Room // Enchantment — Room', 'When you unlock this door, you gain 3 life.\n//\nCreatures you control get +1/+1.', { manaCost: '{1}{G} // {2}{G}', power: null, toughness: null });
const ROGUE = card('Sly Rogue // Quick Theft', 'Creature — Faerie Rogue // Sorcery — Adventure', 'Flying\n//\nYou gain 3 life.', { manaCost: '{1}{G}{G} // {G}' });
const SLIVER = card('Dull Sliver', 'Creature — Sliver', 'Morph {2}', { manaCost: '{3}{G}' });

type Welcome = Extract<ServerMessage, { t: 'welcome' }>;
class Two {
  gate: AliasedTable;
  views: TableState[];
  constructor(mine: CardDef[], theirs: CardDef[]) {
    const deck = (defs: CardDef[], s: number): TableDeck => ({ deckId: `d${s}`, name: `D${s}`, commanders: [], library: defs.map((def) => ({ def, quantity: 40 })) });
    const e = TableEngine.create([{ name: 'Gabo', deck: deck(mine, 0) }, { name: 'Ana', deck: deck(theirs, 1) }], rngOf(5), rulesPlug(buildCatalog([{ seat: 0, defs: mine }, { seat: 1, defs: theirs }], {}), fixedRolls(20, 1)));
    e.start(new Date(0));
    this.gate = new AliasedTable(e, rngOf(9));
    this.views = [0, 1].map((s) => (this.gate.welcome(s) as Welcome).view);
    for (const s of [0, 1]) this.send(s, { kind: 'events', events: [{ type: 'keep', seat: s }] });
    this.act(0, { kind: 'start' });
  }
  send(seat: number, action: Parameters<AliasedTable['handle']>[1]): string | null {
    const { messages } = this.gate.handle(seat, action, 'x');
    for (const [v, m] of messages) if (v !== null && m.t === 'update') this.views[v] = applyPatch(this.views[v], JSON.parse(JSON.stringify(m.patch)));
    const m = messages.get(seat)!;
    return m.t === 'reject' ? m.reason : null;
  }
  try = (seat: number, action: RulesAction) => this.send(seat, { kind: 'rules', action });
  act(seat: number, action: RulesAction) { const why = this.try(seat, action); if (why) throw new Error(why); }
  manual = (seat: number, ...events: TableEvent[]) => this.act(seat, { kind: 'manual', seat, events });
  byHand = (seat: number, ...events: TableEvent[]) => this.act(seat, { kind: 'by_hand', seat, events });
  snap = (v: number) => snapshotOf(this.views[v])!;
  /** What seat `v` calls the only card in that zone of seat `of`. */
  on(v: number, of: number, zone: string): string {
    const list = (this.views[v].players[of].zones as unknown as Record<string, string[]>)[zone] ?? [];
    expect(list).toHaveLength(1);
    expect(this.views[v].cards[list[0]]).toBeDefined();
    return list[0];
  }
  inHand = (s: number, name: string) => this.views[s].players[s].zones.hand.find((i) => this.views[s].defs[this.views[s].cards[i].defId].name === name)!;
  put(seat: number, name: string) { this.manual(seat, { type: 'move', seat, iids: [this.inHand(seat, name)], to: 'battlefield' }); }
  /** Priority round until something asks, or the stack is empty. */
  pass(until: () => boolean) { for (let k = 0; k < 12 && !until(); k++) { const who = this.snap(0).stack.priority; if (who === null) break; this.act(who, { kind: 'pass', seat: who }); } }
}

test("one seat acts by hand on another's permanent, by its own name for it, and the owner sees it on theirs", () => {
  const g = new Two([COBRA], [WALL]);
  g.put(0, 'Cobra');
  const [mine, hers] = [g.on(0, 0, 'battlefield'), g.on(1, 0, 'battlefield')];
  expect(hers).not.toBe(mine);
  g.byHand(1, { type: 'tap', seat: 1, iids: [hers], tapped: true }, { type: 'counter', seat: 1, iid: hers, kind: '-1/-1', delta: 1 });
  expect(g.views[0].cards[mine]).toMatchObject({ tapped: true, counters: { '-1/-1': 1 } });
  g.act(1, { kind: 'by_hand', seat: 1, edit: { what: 'control', iid: hers, to: 1, until: 'end_of_turn' } });
  for (const [v, x] of [[0, mine], [1, hers]] as const) expect(g.views[v].cards[x].controller).toBe(1);
  g.byHand(1, { type: 'move', seat: 1, iids: [hers], to: 'graveyard' });
  expect([g.on(0, 0, 'graveyard'), g.on(1, 0, 'graveyard')]).toEqual([mine, hers]);
  // The other seat's name for a card is no name here, nor is anything in a hand.
  g.put(0, 'Cobra');
  expect(g.try(1, { kind: 'by_hand', seat: 1, events: [{ type: 'tap', seat: 1, iids: [g.on(0, 0, 'battlefield')], tapped: true }] })).toBe('That card is not at the table');
  for (const iid of [g.views[0].players[0].zones.hand[0], g.views[1].players[0].zones.hand[0]]) expect(g.try(1, { kind: 'by_hand', seat: 1, events: [{ type: 'move', seat: 1, iids: [iid], to: 'graveyard' }] })).not.toBeNull();
});

test('phased out and in, and a chosen type: the same card on both phones, each by its own name', () => {
  const g = new Two([COBRA], [WALL]);
  g.put(0, 'Cobra');
  const names = [g.on(0, 0, 'battlefield'), g.on(1, 0, 'battlefield')];
  g.manual(0, { type: 'choose', seat: 0, iid: names[0], key: 'creature_type', value: 'Elf' });
  g.manual(0, { type: 'phase', seat: 0, iids: [names[0]], out: true });
  expect([g.on(0, 0, 'phased'), g.on(1, 0, 'phased')]).toEqual(names);
  expect(g.try(1, { kind: 'manual', seat: 1, events: [{ type: 'phase', seat: 1, iids: [names[1]], out: false }] })).toBe('That card is not yours');
  g.byHand(1, { type: 'phase', seat: 1, iids: [names[1]], out: false });
  expect([g.on(0, 0, 'battlefield'), g.on(1, 0, 'battlefield')]).toEqual(names);
  for (const v of [0, 1]) expect(g.views[v].cards[names[v]].chosen?.creature_type).toBe('Elf');
});

test('who attacks and who blocks, in the names of whoever reads it', () => {
  const g = new Two([COBRA], [WALL]);
  g.put(0, 'Cobra'); g.put(1, 'Wall');
  const cobra = [g.on(0, 0, 'battlefield'), g.on(1, 0, 'battlefield')], wall = [g.on(0, 1, 'battlefield'), g.on(1, 1, 'battlefield')];
  g.pass(() => !!g.snap(0).pending);
  g.act(0, { kind: 'answer', seat: 0, answer: [cobra[0]] });
  g.pass(() => !!g.snap(0).pending);
  for (const v of [0, 1]) expect(g.snap(v).overlay.combat!.attackers.map((a) => a.iid)).toEqual([cobra[v]]);
  // (The attacker holds priority: nobody divides this damage, so it would be dealt at once.)
  g.act(0, { kind: 'hold', seat: 0, on: true });
  g.act(1, { kind: 'answer', seat: 1, answer: [wall[1]] });
  for (const v of [0, 1]) {
    expect(g.snap(v).overlay.combat!.attackers[0].blockedBy).toEqual([wall[v]]);
    expect(g.snap(v).overlay.combat!.blockers).toEqual({ [wall[v]]: [cobra[v]] });
  }
});

test("a Room's doors, a card on an adventure, a face-down creature turned up", () => {
  const g = new Two([ROOM, ROGUE, SLIVER], [WALL]);
  while (![ROOM, ROGUE, SLIVER].every((c) => g.inHand(0, c.name))) g.manual(0, { type: 'draw', seat: 0, count: 1 });
  const done = () => !g.snap(0).stack.items.length || !!g.snap(0).pending;
  g.act(0, { kind: 'cast', seat: 0, iid: g.inHand(0, ROOM.name), info: { half: 0 }, pay: { self: true } });
  g.pass(done); g.pass(done);
  const room = [g.on(0, 0, 'battlefield'), g.on(1, 0, 'battlefield')];
  for (const v of [0, 1]) { expect(g.views[v].cards[room[v]].chosen).toMatchObject({ door0: '1' }); expect(g.views[v].cards[room[v]].chosen?.door1).toBeUndefined(); }
  g.act(0, { kind: 'unlock', seat: 0, iid: room[0], door: 1, pay: { self: true } });
  for (const v of [0, 1]) expect(g.views[v].cards[room[v]].chosen).toMatchObject({ door0: '1', door1: '1' });
  g.pass(done);
  g.manual(0, { type: 'move', seat: 0, iids: [room[0]], to: 'graveyard' });

  g.act(0, { kind: 'cast', seat: 0, iid: g.inHand(0, ROGUE.name), info: { half: 1 }, pay: { self: true } });
  g.pass(done);
  for (const v of [0, 1]) expect((g.snap(v) as unknown as { adventures?: string[] }).adventures).toEqual([g.on(v, 0, 'exile')]);

  g.act(0, { kind: 'cast', seat: 0, iid: g.inHand(0, SLIVER.name), info: { faceDown: 'morph' }, pay: { self: true } });
  g.pass(done);
  const down = [g.on(0, 0, 'battlefield'), g.on(1, 0, 'battlefield')];
  expect(g.views[1].cards[down[1]]).toMatchObject({ faceDown: true, defId: 'hidden' });
  expect(JSON.stringify([g.views[1].cards[down[1]], g.views[1].rules])).not.toContain('Dull');
  g.act(0, { kind: 'turn_face_up', seat: 0, iid: down[0], pay: { self: true } });
  expect([g.on(0, 0, 'battlefield'), g.on(1, 0, 'battlefield')]).toEqual(down);
  expect(g.views[1].cards[down[1]].defId).toBe('Dull Sliver');
});
