import { apply, createTable, type CardDef, type TableState } from '@/game';
import { readCard } from '@/rules/behaviour/read';
import { checkCommanderStateBasedActions } from '@/rules/sba/commander';
import { applyOverlay, currentPT, emptyOverlay, pruneOverlay } from '@/rules/state/overlay';
import { resolveItem, stackItemFrom } from '@/rules/stack/resolve';
import { keywordMatcher } from '@/rules/oracle/analyze';
import { advance, nextLiveSeat } from '@/rules/engine/turn';

const def = (id: string, typeLine: string, pt: [string, string] | null = null): CardDef =>
  ({ id, name: id, typeLine, oracleText: null, imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null });

function board(): { t: TableState; bear: string; wall: string } {
  let t = createTable([
    { name: 'Gabo', deck: { deckId: 'a', name: 'a', commanders: [], library: [{ def: def('Forest', 'Basic Land — Forest'), quantity: 5 }] } },
    { name: 'Ana', deck: { deckId: 'b', name: 'b', commanders: [], library: [{ def: def('Bear', 'Creature — Bear', ['2', '2']), quantity: 1 }, { def: def('Wall', 'Creature — Wall', ['0', '4']), quantity: 1 }] } },
  ]);
  t = { ...t, phase: 'playing' };
  const [bear, wall] = t.players[1].zones.library;
  t = apply(t, { type: 'move', seat: 1, iids: [bear, wall], to: 'battlefield' });
  return { t, bear, wall };
}

describe('rules overlay: damage and P/T changes', () => {
  it('pumps add up; cleanup ends "until end of turn" and removes damage (514.2)', () => {
    const { t, bear } = board();
    let o = applyOverlay(emptyOverlay(), { type: 'pump', iid: bear, power: 3, toughness: 3, until: 'end_of_turn' });
    o = applyOverlay(o, { type: 'damage', iid: bear, amount: 4 });
    expect(currentPT(t.cards[bear], t.defs.Bear, o)).toEqual({ power: 5, toughness: 5 });
    o = applyOverlay(o, { type: 'cleanup' });
    expect(o.damage).toEqual({});
    expect(currentPT(t.cards[bear], t.defs.Bear, o)).toEqual({ power: 2, toughness: 2 });
  });

  it('a permanent that leaves the battlefield loses its entries (400.7)', () => {
    const { t, bear } = board();
    const o = applyOverlay(emptyOverlay(), { type: 'damage', iid: bear, amount: 1 });
    const gone = apply(t, { type: 'move', seat: 1, iids: [bear], to: 'hand' });
    expect(pruneOverlay(o, gone).damage).toEqual({});
  });
});

describe('state-based actions with the overlay', () => {
  it('704.5g lethal damage, but not when indestructible; 704.5f toughness 0 even when indestructible', () => {
    const { t, bear, wall } = board();
    let o = applyOverlay(emptyOverlay(), { type: 'damage', iid: bear, amount: 2 });
    o = applyOverlay(o, { type: 'pump', iid: wall, power: 0, toughness: -4, until: 'end_of_turn' });
    const rules = (kw: string[]) => checkCommanderStateBasedActions(t, { overlay: o, keywordsOf: () => kw }).map((p) => p.rule).sort();
    expect(rules([])).toEqual(['704.5f', '704.5g']);
    expect(rules(['indestructible'])).toEqual(['704.5f']);
  });

  it('704.5h: any damage from a deathtouch source', () => {
    const { t, wall } = board();
    const o = applyOverlay(emptyOverlay(), { type: 'damage', iid: wall, amount: 1, deathtouch: true });
    expect(checkCommanderStateBasedActions(t, { overlay: o }).map((p) => p.rule)).toEqual(['704.5h']);
  });
});

describe('questions during resolution', () => {
  const ctx = { keywords: keywordMatcher([]) };
  const tithe = readCard({ oracle_id: 'r', name: 'Rhystic Thing', type_line: 'Enchantment', oracle_text: 'Whenever an opponent casts a spell, you may draw a card unless that player pays {1}.' }, ctx);

  it('stops with the question, then finishes with the answer; without answers it is a manual step', () => {
    const { t } = board();
    const ability = tithe.faces[0].abilities[0];
    if (ability.kind !== 'triggered') throw new Error('expected a trigger');
    const item = { ...stackItemFrom({ behaviour: tithe, index: 0, sourceIid: null, controller: 0, context: { player: 1 } }), id: 's1', edited: false };
    const first = resolveItem(t, item, { answers: [] });
    expect(first.outcome).toBe('needs_answer');
    expect(first.question?.seat).toBe(1); // "that player" is the caster
    const done = resolveItem(t, item, { answers: [false, true] }); // doesn't pay; Gabo chooses to draw
    expect(done.outcome).toBe('resolved');
    expect(done.tableEvents).toEqual([{ type: 'draw', seat: 0, count: 1 }]);
    expect(resolveItem(t, item, { answers: [true] }).tableEvents).toEqual([]);
    expect(resolveItem(t, item).manual.length).toBe(1);
  });
});

describe('turn structure (rules/engine/turn.ts)', () => {
  const three = (): TableState => {
    const deck = { deckId: 'd', name: 'd', commanders: [], library: [{ def: def('Forest', 'Basic Land — Forest'), quantity: 12 }] };
    const t = createTable([{ name: 'A', deck }, { name: 'B', deck }, { name: 'C', deck }]);
    return { ...t, phase: 'playing', turn: 1 };
  };

  it('multiplayer: the starting player draws on turn 1 (103.8a is two-player only)', () => {
    let t = apply(three(), { type: 'step', seat: 0, step: 'upkeep' });
    expect(advance(t).tableEvents).toEqual([{ type: 'step', seat: 0, step: 'draw' }, { type: 'draw', seat: 0, count: 1 }]);
    t = { ...t, players: t.players.slice(0, 2) };
    expect(advance(t).tableEvents).toEqual([{ type: 'step', seat: 0, step: 'draw' }]);
  });

  it('after cleanup the next player still in the game begins (lost players are skipped)', () => {
    let t = apply(three(), { type: 'player_lost', seat: 1, reason: 'conceded' });
    t = apply(t, { type: 'step', seat: 0, step: 'cleanup' });
    expect(nextLiveSeat(t, 0)).toBe(2);
    const a = advance(t);
    expect(a).toMatchObject({ step: 'untap', seat: 2, newTurn: true });
    expect(a.tableEvents).toEqual([{ type: 'begin_turn', seat: 2 }, { type: 'untap_all', seat: 2 }]);
    // 800.4m: what lasted until the departed player's next turn ends as that turn would have begun.
    // The turn that does begin is recorded for summoning sickness (302.6).
    expect(a.overlayEvents).toEqual([{ type: 'turn_started', seat: 1 }, { type: 'cleanup', seat: 1, turn: t.turn + 1 }, { type: 'turn_started', seat: 2, turn: t.turn + 1 }]);
  });

  it('cleanup asks the active player to discard down to 7 (514.1), then clears damage (514.2)', () => {
    let t = apply(three(), { type: 'draw', seat: 0, count: 9 });
    t = apply(t, { type: 'step', seat: 0, step: 'end' });
    const ask = advance(t);
    expect(ask.question).toMatchObject({ kind: 'choose_objects', seat: 0, min: 2, max: 2 });
    const hand = t.players[0].zones.hand;
    const done = advance(t, [[hand[0], hand[1]]]);
    expect(done.tableEvents).toEqual([
      { type: 'step', seat: 0, step: 'cleanup' },
      { type: 'move', seat: 0, iids: [hand[0]], to: 'graveyard' },
      { type: 'move', seat: 0, iids: [hand[1]], to: 'graveyard' },
    ]);
    expect(done.overlayEvents).toEqual([{ type: 'cleanup', seat: 0, turn: 1 }]);
  });

  it('"until your next turn" ends when its controller\'s turn begins, not another player\'s (611.2b)', () => {
    const { t, bear } = board();
    let o = applyOverlay(emptyOverlay(), { type: 'pump', iid: bear, power: 0, toughness: 2, until: 'until_your_next_turn', by: 0, turn: 1 });
    o = applyOverlay(o, { type: 'cleanup', seat: 0, turn: 1 });
    o = applyOverlay(o, { type: 'turn_started', seat: 1 });
    expect(currentPT(t.cards[bear], t.defs.Bear, o)?.toughness).toBe(4);
    o = applyOverlay(o, { type: 'turn_started', seat: 0 });
    expect(currentPT(t.cards[bear], t.defs.Bear, o)?.toughness).toBe(2);
  });
});

describe('trigger memory: first time each turn', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const T = require('@/rules/stack/triggers') as typeof import('@/rules/stack/triggers');
  it('only the first matching event of the turn counts, even if the next one is in another batch', () => {
    const behaviour = { oracleId: 'x', name: 'Watcher', source: 'council', version: 1, schema: 1, faces: [{ name: 'Watcher', abilities: [
      { kind: 'triggered', firstTimeEachTurn: true, event: { on: 'gains_life', who: 'you' }, effects: [{ kind: 'draw', who: 'you', amount: 1 }] },
    ] }] } as never;
    const l = [{ iid: 'w', controller: 0, zone: 'battlefield' as const, behaviour }];
    let memory = T.emptyMemory(1);
    const gain = [{ kind: 'life' as const, seat: 0, delta: 2 }];
    const a = T.detectTriggers(gain, l, l, { memory });
    expect(a.triggered).toHaveLength(1);
    memory = T.remember(memory, gain, a, 1);
    expect(T.detectTriggers(gain, l, l, { memory }).triggered).toHaveLength(0);
    expect(T.detectTriggers(gain, l, l, { memory: T.remember(memory, [], { fired: [], seen: {} }, 2) }).triggered).toHaveLength(1);
  });
});

describe('combat legality', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Sandbox } = require('@/rules/engine/sandbox') as typeof import('@/rules/engine/sandbox');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { declareAttackers } = require('@/rules/engine/combat') as typeof import('@/rules/engine/combat');
  const k = { keywords: keywordMatcher(['Haste', 'Defender']) };
  const card = (name: string, text: string, pt: [string, string]) => ({
    def: { ...def(name, 'Creature — Test', pt) },
    behaviour: readCard({ oracle_id: name, name, oracle_text: text, type_line: 'Creature — Test' }, k),
  });
  it('summoning sickness unless haste (302.6), defender, tapped', () => {
    const g = new Sandbox([{ name: 'Gabo', cards: [card('Slow', '', ['2', '2']), card('Fast', 'Haste', ['2', '2']), card('Wall', 'Defender', ['0', '4'])] }, { name: 'Ana', cards: [] }]);
    g.put(0, 'Wall');
    g.cast(0, 'Slow'); g.run();
    g.cast(0, 'Fast'); g.run();
    const p = (n: string) => declareAttackers(g.view, g.behaviourOf, [{ iid: g.find(0, n, 'battlefield'), defender: 1 }]).problems;
    expect(p('Slow')[0]).toMatch(/summoning sickness/);
    expect(p('Fast')).toEqual([]);
    expect(p('Wall')).toEqual(['Wall has defender']);
  });
});
