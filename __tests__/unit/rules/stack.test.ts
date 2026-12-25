import { apply, createTable, replay, type CardDef, type TableDeck, type TableState } from '@/game';
import { readCard } from '@/rules/behaviour/read';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { keywordMatcher } from '@/rules/oracle/analyze';
import { resolveItem, stackItemFrom, targetSlots } from '@/rules/stack/resolve';
import { applyStack, emptyStack, replayStack, shouldResolve, StackError, topItem, type StackEvent, type StackState } from '@/rules/stack/stack';

const ctx = { keywords: keywordMatcher(['Flying']) };
const behaviour = (name: string, text: string, type: string): CardBehaviour =>
  readCard({ oracle_id: name, name, oracle_text: text, type_line: type }, ctx);

const BOLT = behaviour('Lightning Bolt', 'Lightning Bolt deals 3 damage to any target.', 'Instant');
const COUNTER = behaviour('Counterspell', 'Counter target spell.', 'Instant');
const DOOM = behaviour('Murder', 'Destroy target creature.', 'Instant');
// Colour restrictions ("nonblack") aren't in the vocabulary yet, so the reader refuses Doom Blade rather than guess.
const DOOM_BLADE = behaviour('Doom Blade', 'Destroy target nonblack creature.', 'Instant');
const ZULAPORT = behaviour('Zulaport Cutthroat', 'Whenever a creature you control dies, each opponent loses 1 life and you gain 1 life.', 'Creature — Human Rogue');
const SOUL = behaviour('Soul Warden', 'Whenever another creature enters, you gain 1 life.', 'Creature — Human Cleric');
const DIVINATION = behaviour('Divination', 'Draw two cards.', 'Sorcery');
const SPAWN = behaviour('Raise the Alarm', 'Create two 1/1 white Soldier creature tokens.', 'Instant');

function def(id: string, typeLine: string): CardDef {
  return { id, name: id, typeLine, oracleText: null, imageNormal: null, imageSmall: null, faces: null, colors: [] };
}
const deck = (c: string): TableDeck => ({
  deckId: c, name: c, commanders: [def(c, 'Legendary Creature — Elf')],
  library: [{ def: def('Bear', 'Creature — Bear'), quantity: 10 }, { def: def('Forest', 'Basic Land — Forest'), quantity: 10 }],
});

/** Two seats, each with a Bear on the battlefield. */
function table(): TableState {
  let t = createTable([{ name: 'Gabo', deck: deck('Ezuri') }, { name: 'Ana', deck: deck('Atraxa') }]);
  const bear = (seat: number) => t.players[seat].zones.library.find((iid) => t.cards[iid].defId === 'Bear')!;
  t = apply(t, { type: 'move', seat: 0, iids: [bear(0)], to: 'battlefield' });
  t = apply(t, { type: 'move', seat: 1, iids: [bear(1)], to: 'battlefield' });
  return t;
}
const bearOf = (t: TableState, seat: number) => t.players[seat].zones.battlefield[0];

describe('priority and resolution (117, 405)', () => {
  it('cast → both pass → resolves; priority returns to the active player', () => {
    let s = emptyStack(0, [0, 1]);
    s = applyStack(s, { type: 'push', seat: 0, item: stackItemFrom({ behaviour: DIVINATION, index: 0, sourceIid: null, controller: 0 }) });
    expect(s.priority).toBe(0); // 117.3c
    s = applyStack(s, { type: 'pass', seat: 0 });
    expect(s.priority).toBe(1); // 117.3d
    expect(shouldResolve(s)).toBe(false);
    s = applyStack(s, { type: 'pass', seat: 1 });
    expect(shouldResolve(s)).toBe(true);

    const r = resolveItem(table(), topItem(s)!);
    expect(r).toEqual({ outcome: 'resolved', tableEvents: [{ type: 'draw', seat: 0, count: 2 }], overlayEvents: [], stackEvents: [], manual: [] });
    s = applyStack(s, { type: 'resolve', id: topItem(s)!.id, outcome: r.outcome as 'resolved' });
    expect(s.items).toEqual([]);
    expect(s.priority).toBe(0); // 117.3b
  });

  it('all pass on an empty stack ends the step', () => {
    let s = emptyStack(1, [0, 1]);
    s = applyStack(s, { type: 'pass', seat: 1 });
    s = applyStack(s, { type: 'pass', seat: 0 });
    expect(s.stepEnded).toBe(true);
  });

  it('only the player with priority acts, and only the top resolves', () => {
    const s = emptyStack(0, [0, 1]);
    expect(() => applyStack(s, { type: 'pass', seat: 1 })).toThrow(StackError);
    const one = applyStack(s, { type: 'push', seat: 0, item: stackItemFrom({ behaviour: DIVINATION, index: 0, sourceIid: null, controller: 0 }) });
    const two = applyStack(one, { type: 'push', seat: 0, item: stackItemFrom({ behaviour: DIVINATION, index: 0, sourceIid: null, controller: 0 }) });
    expect(() => applyStack(two, { type: 'resolve', id: two.items[0].id, outcome: 'resolved' })).toThrow(/top/);
  });
});

describe('a real exchange: Bolt, Counterspell in response', () => {
  it('Counterspell resolves first and counters Bolt; nothing happens to the Bear', () => {
    const t = table();
    const target = bearOf(t, 1);
    let s = emptyStack(0, [0, 1]);
    const bolt = stackItemFrom({ behaviour: BOLT, index: 0, sourceIid: null, controller: 0, targets: { t0: [{ iid: target }] } });
    expect(targetSlots(bolt.effects)).toEqual([{ slot: 't0', effectIndex: 0, kind: 'any', min: 1, max: 1 }]);
    s = applyStack(s, { type: 'push', seat: 0, item: bolt });
    s = applyStack(s, { type: 'pass', seat: 0 });
    const boltId = s.items[0].id;
    s = applyStack(s, { type: 'push', seat: 1, item: stackItemFrom({ behaviour: COUNTER, index: 0, sourceIid: null, controller: 1, targets: { t0: [{ stackId: boltId }] } }) });
    s = applyStack(s, { type: 'pass', seat: 1 });
    s = applyStack(s, { type: 'pass', seat: 0 });
    expect(shouldResolve(s)).toBe(true);

    const r = resolveItem(t, topItem(s)!, { onStack: s.items.map((i) => i.id) });
    expect(r.stackEvents).toEqual([{ type: 'counter', id: boltId, by: 1, with: 'Counterspell' }]);
    s = applyStack(s, { type: 'resolve', id: topItem(s)!.id, outcome: r.outcome as 'resolved' });
    for (const e of r.stackEvents) s = applyStack(s, e);
    expect(s.items).toEqual([]);
    expect(s.history.map((h) => `${h.item.source.name}:${h.outcome}`)).toEqual(['Counterspell:resolved', 'Lightning Bolt:countered']);
  });

  it('Bolt to a player becomes a life event; Bolt to a creature marks damage in the rules overlay', () => {
    const t = table();
    const face = stackItemFrom({ behaviour: BOLT, index: 0, sourceIid: null, controller: 0, targets: { t0: [{ seat: 1 }] } });
    expect(resolveItem(t, { ...face, id: 'x', edited: false }).tableEvents).toEqual([{ type: 'life', seat: 1, delta: -3 }]);
    const creature = stackItemFrom({ behaviour: BOLT, index: 0, sourceIid: null, controller: 0, targets: { t0: [{ iid: bearOf(t, 1) }] } });
    const r = resolveItem(t, { ...creature, id: 'y', edited: false });
    expect(r.manual).toEqual([]);
    expect(r.overlayEvents).toEqual([{ type: 'damage', iid: bearOf(t, 1), amount: 3 }]);
  });
});

describe('targets on resolution (608.2b)', () => {
  it('fizzles when its only target left the battlefield, and the proposed move is valid for game/core', () => {
    let t = table();
    const target = bearOf(t, 1);
    const blade = { ...stackItemFrom({ behaviour: DOOM, index: 0, sourceIid: null, controller: 0, targets: { t0: [{ iid: target }] } }), id: 's1', edited: false };
    const r = resolveItem(t, blade);
    expect(r.tableEvents).toEqual([{ type: 'move', seat: 1, iids: [target], to: 'graveyard', destroy: true, destroyBy: 0 }]);
    expect(replay(t, r.tableEvents).players[1].zones.graveyard).toEqual([target]);

    t = apply(t, { type: 'move', seat: 1, iids: [target], to: 'hand' }); // bounced in response
    expect(resolveItem(t, blade)).toEqual({ outcome: 'fizzled', tableEvents: [], overlayEvents: [], stackEvents: [], manual: [] });
  });

  it('respects the target description: a creature spell can\'t hit a land, a counterspell can\'t hit a card', () => {
    expect(DOOM_BLADE.faces[0].abilities[0]).toEqual({ kind: 'spell', effects: [{ kind: 'unparsed', text: 'Destroy target nonblack creature.' }] });
    const t = table();
    const land = t.players[1].zones.library.find((iid) => t.cards[iid].defId === 'Forest')!;
    const t2 = apply(t, { type: 'move', seat: 1, iids: [land], to: 'battlefield' });
    const wrong = { ...stackItemFrom({ behaviour: DOOM, index: 0, sourceIid: null, controller: 0, targets: { t0: [{ iid: land }] } }), id: 'a', edited: false };
    expect(resolveItem(t2, wrong).outcome).toBe('fizzled');
    const cs = { ...stackItemFrom({ behaviour: COUNTER, index: 0, sourceIid: null, controller: 1, targets: { t0: [{ iid: land }] } }), id: 'b', edited: false };
    expect(resolveItem(t2, cs).outcome).toBe('fizzled');
  });
});

describe('simultaneous triggers (603.3b)', () => {
  it('each player orders their own; the non-active player\'s go on top and resolve first', () => {
    let s = emptyStack(0, [0, 1]);
    const z = (seat: number) => stackItemFrom({ behaviour: ZULAPORT, index: 0, sourceIid: null, controller: seat });
    const w = (seat: number) => stackItemFrom({ behaviour: SOUL, index: 0, sourceIid: null, controller: seat });
    s = applyStack(s, { type: 'trigger', items: [z(0), w(0), z(1)] });
    expect(s.mustOrder).toEqual([0]); // seat 1 has only one trigger: nothing to choose
    expect(s.priority).toBeNull();
    const [a, b] = s.pendingTriggers.filter((x) => x.controller === 0).map((x) => x.id);
    s = applyStack(s, { type: 'order_triggers', seat: 0, ids: [b, a] });
    expect(s.items.map((x) => `${x.controller}:${x.source.name}`)).toEqual(['0:Soul Warden', '0:Zulaport Cutthroat', '1:Zulaport Cutthroat']);
    expect(topItem(s)!.controller).toBe(1);
    expect(s.priority).toBe(0);

    const r = resolveItem(table(), topItem(s)!);
    // (As the table log keeps them: the marks that tell two instructions apart, rules/stack/parts.ts, are symbols.)
    expect(JSON.parse(JSON.stringify(r.tableEvents))).toEqual([{ type: 'life', seat: 0, delta: -1 }, { type: 'life', seat: 1, delta: 1 }]);
  });

  it('a token spell resolves into a token the table can create', () => {
    const item = { ...stackItemFrom({ behaviour: SPAWN, index: 0, sourceIid: null, controller: 0 }), id: 'z', edited: false };
    const r = resolveItem(table(), item);
    expect(r.tableEvents).toEqual([expect.objectContaining({ type: 'token_create', seat: 0, count: 2 })]);
    const after = replay(table(), r.tableEvents);
    expect(after.players[0].zones.battlefield).toHaveLength(3);
  });
});

describe('fixing the stack by hand', () => {
  function busy(): StackState {
    let s = emptyStack(0, [0, 1]);
    s = applyStack(s, { type: 'push', seat: 0, item: stackItemFrom({ behaviour: DIVINATION, index: 0, sourceIid: null, controller: 0 }) });
    s = applyStack(s, { type: 'push', seat: 0, item: stackItemFrom({ behaviour: BOLT, index: 0, sourceIid: null, controller: 0, targets: { t0: [{ seat: 1 }] } }) });
    return s;
  }

  it('remove, move, retarget, change controller and edit effects are logged, marked and give everyone a new chance to respond', () => {
    let s = busy();
    s = applyStack(s, { type: 'pass', seat: 0 });
    const [div, bolt] = s.items.map((x) => x.id);
    s = applyStack(s, { type: 'fix_targets', seat: 1, id: bolt, targets: { t0: [{ seat: 0 }] }, reason: 'Bolt was aimed at Gabo' });
    expect(s.passed).toEqual([]);
    expect(s.priority).toBe(1);
    s = applyStack(s, { type: 'fix_move', seat: 1, id: div, to: 1, reason: 'cast after Bolt' });
    expect(s.items.map((x) => x.id)).toEqual([bolt, div]);
    s = applyStack(s, { type: 'fix_effects', seat: 0, id: div, effects: [{ kind: 'draw', who: 'you', amount: 3 }], text: 'Divination (draw 3)', reason: 'it was Concentrate' });
    s = applyStack(s, { type: 'fix_controller', seat: 0, id: bolt, controller: 1, reason: 'Ana cast it' });
    s = applyStack(s, { type: 'fix_remove', seat: 0, id: div, reason: 'never cast' });
    expect(s.items.map((x) => [x.id, x.controller, x.edited])).toEqual([[bolt, 1, true]]);
    expect(s.history.at(-1)).toEqual(expect.objectContaining({ outcome: 'removed', by: 0, reason: 'never cast' }));
    expect(s.fixes.map((f) => f.by)).toEqual([1, 1, 0, 0, 0]);
    expect(s.fixes[0].what).toContain('Bolt was aimed at Gabo');
  });

  it('add a forgotten trigger under the current top', () => {
    let s = busy();
    s = applyStack(s, { type: 'fix_add', seat: 1, at: 1, reason: 'Soul Warden should have triggered', item: stackItemFrom({ behaviour: SOUL, index: 0, sourceIid: null, controller: 1 }) });
    expect(s.items.map((x) => x.source.name)).toEqual(['Divination', 'Soul Warden', 'Lightning Bolt']);
    expect(s.items[1]).toEqual(expect.objectContaining({ edited: true, controller: 1 }));
  });

  it('give priority back ("wait, I wanted to respond")', () => {
    let s = busy();
    s = applyStack(s, { type: 'pass', seat: 0 });
    s = applyStack(s, { type: 'pass', seat: 1 });
    expect(shouldResolve(s)).toBe(true);
    s = applyStack(s, { type: 'fix_priority', seat: 1, to: 1, reason: 'missed the window' });
    expect(shouldResolve(s)).toBe(false);
    expect(s.priority).toBe(1);
  });

  it('undo a fix = replay the log without it', () => {
    const start = emptyStack(0, [0, 1]);
    const log: StackEvent[] = [
      { type: 'push', seat: 0, item: stackItemFrom({ behaviour: BOLT, index: 0, sourceIid: null, controller: 0, targets: { t0: [{ seat: 1 }] } }) },
      { type: 'fix_remove', seat: 1, id: 's1', reason: 'mistake' },
    ];
    expect(replayStack(start, log).items).toEqual([]);
    expect(replayStack(start, log.slice(0, 1)).items.map((x) => x.source.name)).toEqual(['Lightning Bolt']);
  });
});
