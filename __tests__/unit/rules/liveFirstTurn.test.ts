/**
 * The start of a game on the phone path (made-up cards):
 *  - 103.1: at a table of two or more, a roll decides who takes the first turn (a d20 each, a tie
 *    for the highest rolls again among the tied seats); everyone reads the result; turn order
 *    goes on from the winner. A solo table doesn't roll.
 *  - 103.8: the first turn is a turn like any other (untap, upkeep, draw step). 103.8a: at a
 *    two-player table the starting player skips that draw; 103.8c: with more players nobody
 *    does; a solo table draws too. Draw-step triggers and draw replacements apply to that draw.
 */
import { apply } from '@/game';
import { fixedRolls } from '@/game/actions';
import { describe as words } from '@/game/describe';
import { validate } from '@/game/validate';
import { swapEventSeats } from '@/game/view';
import type { TableEvent } from '@/game/types';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { firstRollWords } from '@/components/table/firstRoll';
import { swapSnapshotSeats } from '@/rules/engine/live';
import { LiveTable, type CardSpec } from './liveTable';

/** The Sieve's record, as the council writes one: its draw replacement. */
const SIEVE = { name: 'Sieve', typeLine: 'Enchantment', faces: [{ name: 'Sieve', abilities: [
  { kind: 'replacement', effect: { kind: 'instead', event: { on: 'draws', who: 'you' }, effects: [{ kind: 'draw', who: 'you', amount: 2 }] } },
] }], source: 'council' } as unknown as CardBehaviour;

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  // "At the beginning of your draw step" and "whenever you draw": both see the first turn's draw.
  Almanac: ['Artifact', 'At the beginning of your draw step, you gain 2 life.\nWhenever you draw a card, each opponent loses 1 life.'],
  // A replacement effect on a draw (614): the first turn's draw is replaced like any other.
  Sieve: ['Enchantment', 'If you would draw a card, draw two cards instead.'],
};
const table = (seats: number, ...rolls: number[]) => {
  const g = new LiveTable(CARDS, Array.from({ length: seats }, () => ['Bear'])).opening();
  if (rolls.length) g.rng = fixedRolls(...rolls);
  return g;
};
const roll = (g: LiveTable) => g.log.find((e) => e.type === 'starting_player') as Extract<TableEvent, { type: 'starting_player' }> | undefined;
const hands = (g: LiveTable) => g.t.players.map((p) => p.zones.hand.length);
const steps = (g: LiveTable) => g.log.flatMap((e) => (e.type === 'step' ? [e.step] : e.type === 'draw' ? ['(draw)'] : []));
const endTurn = (g: LiveTable) => { for (let k = 0; k < 40 && g.t.turn === turn0(g); k++) { const p = g.snap.stack.priority; if (g.question) throw new Error(g.question.text); g.act(p === null || p === g.t.activeSeat ? { kind: 'advance', seat: g.t.activeSeat, until: 'next_turn' } : { kind: 'pass', seat: p }); } };
let t0 = 0;
const turn0 = (g: LiveTable) => t0 || (t0 = g.t.turn);

describe('who goes first (103.1)', () => {
  it('two seats: each rolls a d20, the higher takes the first turn; both read it; no draw for the starting player (103.8a)', () => {
    const g = table(2, 7, 15).act({ kind: 'start' });
    expect(roll(g)).toEqual({ type: 'starting_player', seat: 1, rounds: [[[0, 7], [1, 15]]] });
    expect(g.t).toMatchObject({ turn: 1, activeSeat: 1, step: 'main1' });
    expect(g.snap.stack.priority).toBe(1);
    expect(g.snap.firstRoll).toEqual({ seat: 1, rounds: [[[0, 7], [1, 15]]] });
    // What each phone shows (a phone is always seat 0 on its own board): Gabo reads Ana's name, Ana reads "You".
    expect(firstRollWords(g.t, g.snap.firstRoll!)).toBe('Ana goes first. Rolls: Ana 15, Gabo 7.');
    const anas = swapSnapshotSeats(g.snap, 1, 0);
    expect(firstRollWords({ ...g.t, players: [g.t.players[1], g.t.players[0]] }, anas.firstRoll!)).toBe('You go first. Rolls: Ana 15, Gabo 7.');
    // The table's log line says the same.
    expect(words(g.start, roll(g)!)).toBe('Ana goes first. Rolls: Ana 15, Gabo 7.');
    // Two players: the starting player skips the first draw step; the turn still walked its steps.
    expect(hands(g)).toEqual([1, 1]);
    expect(steps(g)).toEqual(['untap', 'upkeep', 'draw', 'main1']);
    // Gabo can't move Ana's turn on; replaying the log rebuilds the same table (sync, undo).
    expect(g.refusal({ kind: 'advance', seat: 0, until: 'next_turn' })).toMatch(/active player/);
    expect(g.replayed()).toEqual(g.t);
  });

  it('four seats with a tie: the tied seats roll again; the winner draws on turn 1 (103.8c); turn order goes on from them', () => {
    // Gabo 12, Ana 18, Cara 18, Dani 3; then Ana 4, Cara 9.
    const g = table(4, 12, 18, 18, 3, 4, 9).act({ kind: 'start' });
    expect(roll(g)).toEqual({ type: 'starting_player', seat: 2, rounds: [[[0, 12], [1, 18], [2, 18], [3, 3]], [[1, 4], [2, 9]]] });
    expect(firstRollWords(g.t, g.snap.firstRoll!)).toBe('Cara goes first. Rolls: Ana 18, Cara 18, Gabo 12, Dani 3. Tie, rolled again: Cara 9, Ana 4.');
    expect(words(g.start, roll(g)!)).toBe('Cara goes first. Rolls: Ana 18, Cara 18, Gabo 12, Dani 3. Tie, rolled again: Cara 9, Ana 4.');
    expect(g.t).toMatchObject({ turn: 1, activeSeat: 2, step: 'main1' });
    expect(hands(g)).toEqual([1, 1, 2, 1]);
    expect(steps(g)).toEqual(['untap', 'upkeep', 'draw', '(draw)', 'main1']);
    t0 = 0; endTurn(g);
    expect(g.t).toMatchObject({ turn: 2, activeSeat: 3 });
    t0 = 0; endTurn(g);
    expect(g.t).toMatchObject({ turn: 3, activeSeat: 0 });
    expect(hands(g)).toEqual([2, 1, 2, 2]);
  });

  it('three seats tied on the same roll again and again still ends with one starting player', () => {
    const g = table(3, 9, 9, 9, 11, 11, 2, 6, 5).act({ kind: 'start' });
    expect(roll(g)!.rounds).toEqual([[[0, 9], [1, 9], [2, 9]], [[0, 11], [1, 11], [2, 2]], [[0, 6], [1, 5]]]);
    expect(g.t.activeSeat).toBe(0);
  });

  it('a solo table has nobody to roll against', () => {
    const g = table(1).act({ kind: 'start' });
    expect(roll(g)).toBeUndefined();
    expect(g.snap.firstRoll).toBeUndefined();
    expect(g.t).toMatchObject({ turn: 1, activeSeat: 0, step: 'main1' });
  });

  it('no roll when the game is already under way: cards were played by hand, or the engine is switched on mid-game', () => {
    // Something was played by hand before the engine came on: the turn stays with who began it.
    const late = table(3, 1, 20, 1).put(0, 'Bear').act({ kind: 'start' });
    expect(roll(late)).toBeUndefined();
    expect(late.t.activeSeat).toBe(0);
    // A table set up mid-game (no opening hands kept): straight to the main phase, as before.
    const mid = new LiveTable(CARDS, [['Bear'], ['Bear'], ['Bear']]);
    mid.rng = fixedRolls(1, 20, 1);
    mid.act({ kind: 'start' });
    expect(roll(mid)).toBeUndefined();
    expect(mid.t).toMatchObject({ activeSeat: 0, step: 'main1' });
    expect(steps(mid)).toEqual(['main1']);
  });

  it("the roll is the engine's: a phone can't send it, and it can't come after the first turn began", () => {
    const g = table(2, 7, 15);
    const e: TableEvent = { type: 'starting_player', seat: 0, rounds: [] };
    expect(validate(g.t, e, 0)).toMatch(/rules engine/);
    g.act({ kind: 'start' });
    expect(() => apply(g.t, e)).toThrow(/before the first turn/);
    // A phone shows itself as seat 0: the rolls swap with the seats.
    expect(swapEventSeats(roll(g)!, 1, 0)).toEqual({ type: 'starting_player', seat: 0, rounds: [[[1, 7], [0, 15]]] });
  });
});

describe("the first turn's draw (103.8, 504.1)", () => {
  it('solo: turn 1 draws a card by itself, through the untap, upkeep and draw steps', () => {
    const g = table(1).act({ kind: 'start' });
    expect(hands(g)).toEqual([2]);
    expect(steps(g)).toEqual(['untap', 'upkeep', 'draw', '(draw)', 'main1']);
    expect(g.snap.stack.priority).toBe(0);
    expect(g.replayed()).toEqual(g.t);
  });

  it('three seats: the starting player draws on turn 1, and so does each player on their own first turn', () => {
    const g = table(3, 2, 19, 5).act({ kind: 'start' });
    expect(g.t.activeSeat).toBe(1);
    expect(hands(g)).toEqual([1, 2, 1]);
    t0 = 0; endTurn(g);
    expect(g.t.activeSeat).toBe(2);
    expect(hands(g)).toEqual([1, 2, 2]);
  });

  it('two seats: the starting player skips it, the second player draws on turn 2', () => {
    const g = table(2, 20, 1).act({ kind: 'start' });
    expect(hands(g)).toEqual([1, 1]);
    t0 = 0; endTurn(g);
    expect(g.t).toMatchObject({ turn: 2, activeSeat: 1 });
    expect(hands(g)).toEqual([1, 2]);
  });

  it('"at the beginning of your draw step" and "whenever you draw" trigger on the first draw', () => {
    const g = new LiveTable(CARDS, [['Almanac'], ['Bear'], ['Bear']]).opening().put(0, 'Almanac').act({ kind: 'start' });
    for (let k = 0; k < 12 && (g.snap.stack.items.length || g.t.step !== 'main1'); k++) {
      // (Both wait for the same priority: their player orders them, 603.3b.)
      const q = g.question;
      if (q?.kind === 'order_items') g.act({ kind: 'answer', seat: 0, answer: q.items.map((x) => x.id) });
      else g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    }
    expect(g.t).toMatchObject({ turn: 1, step: 'main1', activeSeat: 0 });
    expect(g.t.players[0].zones.hand).toHaveLength(1); // drew a Forest
    expect(g.t.players.map((p) => p.life)).toEqual([42, 39, 39]);
  });

  it('a replacement effect replaces the first draw (solo)', () => {
    const g = new LiveTable(CARDS, [['Sieve']], { Sieve: SIEVE }).opening().put(0, 'Sieve').act({ kind: 'start' });
    expect(g.t.step).toBe('main1');
    expect(g.t.players[0].zones.hand).toHaveLength(2);
    expect(steps(g)).toEqual(['untap', 'upkeep', 'draw', '(draw)', 'main1']);
  });
});
