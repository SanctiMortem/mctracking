/**
 * "Sacrifice a creature" with a pile of identical tokens on the table (a two-phone game, 2026-12-27: both tokens of a
 * pile of two went when one was asked for). Exactly one leaves, however the player gives it up: answering the question,
 * or moving a token to the graveyard by hand while the question is open (that is the answer, never one more on top).
 */
import { Stage } from '../../../rules/scripts/audit/stage';
import type { CardDef, TableEvent } from '../../../game/types';
import { apply } from '../../../game/core';
import { answerProblem, type RulesAction } from '../../../rules/engine/live';
import { rulesPlug } from '../../../rules/engine/server';
import type { Question } from '../../../rules/stack/resolve';

jest.setTimeout(120000);
let quiet: jest.SpyInstance;
beforeAll(() => { quiet = jest.spyOn(console, 'log').mockImplementation(() => undefined); });
afterAll(() => quiet.mockRestore());

const saproling = { id: 'token:saproling', name: 'Saproling', typeLine: 'Token Creature — Saproling', oracleText: '', manaCost: '', manaValue: 0, colors: ['G'], power: '1', toughness: '1', imageNormal: null, imageSmall: null, faces: null } as unknown as CardDef;

/** Seat 0 makes each player sacrifice a creature; seat 1 has a pile of `n` Saprolings (and a Bear) and is being asked. */
function asked(n = 2, others: string[] = ['Lab Bear']) {
  const s = new Stage('pile', [{ hand: ['Fleshbag Marauder'] }, { battlefield: others }]);
  s.setup({ type: 'token_create', seat: 1, def: saproling, count: n });
  s.put('Fleshbag Marauder', 0, {}, { pay: 'self', hold: true });
  for (let i = 0; i < 12 && s.snap?.pending?.seat !== 1; i++) { if (s.snap?.pending) s.reply(); else s.act({ kind: 'pass', seat: s.snap!.stack.priority! }); }
  expect(s.question).toMatchObject({ kind: 'choose_objects', seat: 1, min: 1, max: 1 });
  return s;
}
const pile = (s: Stage) => s.t.players[1].zones.battlefield.filter((x) => s.t.cards[x].isToken);
const bears = (s: Stage) => s.t.players[1].zones.battlefield.length - pile(s).length;
const byHand = (iids: string[], sacrifice = true): TableEvent[] => [{ type: 'move', seat: 1, iids, to: 'graveyard', ...(sacrifice ? { sacrifice: true } : {}) }];

describe('one creature is asked for, a pile of two is tapped', () => {
  it('the answer a tap on the pile gives: one of it', () => {
    const s = asked();
    expect(s.act({ kind: 'answer', seat: 1, answer: [pile(s)[0]] })).toBe(true);
    expect([pile(s).length, bears(s), s.snap?.pending]).toEqual([1, 1, undefined]);
  });
  it('the whole pile, the same one twice, or none: refused, nothing leaves, and the question stays open', () => {
    const s = asked();
    for (const answer of [pile(s), [pile(s)[0], pile(s)[0]], []]) {
      expect(s.act({ kind: 'answer', seat: 1, answer })).toBe(false);
      expect([pile(s).length, bears(s), s.question?.kind]).toEqual([2, 1, 'choose_objects']);
    }
    expect(s.act({ kind: 'answer', seat: 1, answer: [pile(s)[1]] })).toBe(true);
    expect(pile(s)).toHaveLength(1);
  });
});

describe('given up by hand while the question is open', () => {
  it.each([['dragged to the graveyard', false], ['"Sacrifice some…", one', true]])('%s: that was the sacrifice, no second one is asked for', (_what, sacrifice) => {
    const s = asked();
    expect(s.act({ kind: 'manual', seat: 1, events: byHand([pile(s)[0]], sacrifice) })).toBe(true);
    expect([pile(s).length, bears(s), s.snap?.pending]).toEqual([1, 1, undefined]);
  });
  it('with nothing but the pile too', () => {
    const s = asked(2, []);
    s.act({ kind: 'manual', seat: 1, events: byHand([pile(s)[0]]) });
    if (s.snap?.pending) s.reply();
    expect(pile(s)).toHaveLength(1);
  });
  it('the whole pile at once: refused with how many are asked for, and the question stays open', () => {
    const s = asked();
    expect(s.act({ kind: 'manual', seat: 1, events: byHand(pile(s)) })).toBe(false);
    expect(s.errors.at(-1)).toContain('asked to sacrifice 1, not 2');
    expect([pile(s).length, s.question?.kind]).toEqual([2, 'choose_objects']);
  });
});

describe('what is said, and what stays a move by hand', () => {
  it('the log says how many of the pile', () => {
    const s = asked(3);
    s.act({ kind: 'answer', seat: 1, answer: [pile(s)[0]] });
    expect(s.lines.join('\n')).toContain('Saproling was sacrificed (1 of 3)');
  });
  it('a move by hand about something else stays a move by hand, and the question stays', () => {
    const s = asked();
    expect(s.act({ kind: 'manual', seat: 1, events: [{ type: 'move', seat: 1, iids: [pile(s)[0]], to: 'exile' }] })).toBe(true);
    expect(s.question?.kind).toBe('choose_objects');
  });
});

/** Every kind of question that takes objects keeps to its number, whoever sends the answer. */
describe('answers with too many, too few or the same object twice are refused', () => {
  const base = { seat: 0, text: 'Gabo: which?' };
  const objects = (min: number, max: number) => ({ ...base, kind: 'choose_objects', among: ['a', 'b', 'c'], min, max }) as Question;
  const refused = (q: Question, a: unknown, asked: 'replay' | 'resolve' | 'targets' | 'step' | 'combat' = 'resolve') => answerProblem(q, a as never, asked as never) !== null;
  it.each(['resolve', 'replay', 'targets', 'step', 'combat'] as const)('choose_objects (%s)', (asked) => {
    const two = objects(2, 2);
    expect([['a'], ['a', 'a'], ['a', 'b', 'c'], ['a', 'x'], ['a', 'b']].map((a) => refused(two, a, asked))).toEqual([true, true, true, true, false]);
    expect([[], ['a'], ['a', 'b']].map((a) => refused(objects(0, 1), a, asked))).toEqual([false, false, true]);
  });
  it('choose_objects, all or none (conspire)', () => {
    const q = { ...objects(0, 2), allOrNone: true } as Question;
    expect([[], ['a'], ['a', 'b'], ['a', 'b', 'c']].map((a) => refused(q, a))).toEqual([false, true, false, true]);
  });
  it('search', () => {
    const q = { ...base, kind: 'search', among: ['a', 'b'], unsure: ['c'], max: 1, to: 'hand' } as unknown as Question;
    expect([[], ['c'], ['a', 'b'], ['a', 'a'], ['x']].map((a) => refused(q, a))).toEqual([false, false, true, true, true]);
  });
  it('dig (look at the top N, take some)', () => {
    const q = { ...base, kind: 'dig', cards: ['a', 'b', 'c'], fit: ['a', 'b'], min: 1, max: 1, to: 'hand', rest: 'graveyard' } as unknown as Question;
    const take = (...top: string[]) => ({ top, away: ['a', 'b', 'c'].filter((x) => !top.includes(x)) });
    expect([take('a'), take(), take('a', 'b'), take('a', 'a'), take('c')].map((a) => refused(q, a))).toEqual([false, true, true, true, true]);
  });
  it('order_library, order_items', () => {
    const scry = { ...base, kind: 'order_library', cards: ['a', 'b'], away: 'bottom' } as unknown as Question;
    expect([{ top: ['a'], away: ['b'] }, { top: ['a', 'a'], away: ['b'] }, { top: ['x'], away: [] }].map((a) => refused(scry, a))).toEqual([false, true, true]);
    const order = { ...base, kind: 'order_items', items: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] } as Question;
    expect([['b', 'a'], ['a'], ['a', 'a'], ['a', 'b', 'a']].map((a) => refused(order, a))).toEqual([false, true, true, true]);
  });
  it('divide (damage, counters, a pile between players)', () => {
    const q = { ...base, kind: 'divide', total: 3, least: 1, parts: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], preset: [2, 1] } as unknown as Question;
    expect([[2, 1], [3, 0], [3, 1], [1, 1], [3]].map((a) => refused(q, a))).toEqual([false, true, true, true, true]);
  });
});

it('a pile of Treasures pays with only what the cost needs', () => {
  const s = new Stage('treasures', [{ hand: ['Lab Bear'] }, {}]);
  const treasure = { ...saproling, id: 'token:treasure', name: 'Treasure', typeLine: 'Token Artifact — Treasure', oracleText: '{T}, Sacrifice this token: Add one mana of any color.' } as CardDef;
  s.setup({ type: 'token_create', seat: 0, def: treasure, count: 5 });
  const cost = s.t.defs[s.t.cards[s.t.players[0].zones.hand[0]].defId].manaValue;
  expect(cost).toBeGreaterThan(0);
  expect(s.put('Lab Bear')).toBe(true);
  expect(s.t.players[0].zones.battlefield.filter((x) => s.t.cards[x].isToken)).toHaveLength(5 - cost!);
});

it('the table server says the same to a phone, whatever its version sends', () => {
  const s = asked();
  const step = (a: RulesAction) => rulesPlug({ behaviourOf: s.behaviourOf } as never).step(s.t, a, 1, a.kind === 'manual' ? a.events : []);
  expect(step({ kind: 'answer', seat: 1, answer: pile(s) })).toMatchObject({ events: [], error: expect.stringContaining('Choose 1') });
  expect(step({ kind: 'manual', seat: 1, events: byHand(pile(s)) })).toMatchObject({ events: [], error: expect.stringContaining('asked to sacrifice 1') });
  const one = step({ kind: 'manual', seat: 1, events: byHand([pile(s)[0]]) });
  const after = (one.events as TableEvent[]).reduce(apply, s.t);
  expect(after.players[1].zones.battlefield.filter((x) => after.cards[x].isToken)).toHaveLength(1);
  expect((after.rules as { pending?: unknown }).pending).toBeUndefined();
});
