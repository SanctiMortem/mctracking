/**
 * The owner's priority options (2026-12-27; AUTO_PASS_DESIGN §9.3): one standing choice at a time (until something targets
 * me, everything, when I could answer, every priority), "Hold next priority (once)" on top of it, and apart from those
 * "Hold before the turn ends", once or always. Seat 0 is Gabo, seat 1 Ana, who chooses. Made-up cards.
 */
import { snapshotOf, swapSnapshotSeats, type RulesAction } from '@/rules/engine/live';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Heal: ['Instant', 'You gain 5 life.', undefined, 0, '{0}'],
  Zap: ['Instant', 'Zap deals 3 damage to any target.', undefined, 0, '{0}'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Hound: ['Creature — Dog', 'When Hound enters, Hound deals 1 damage to target creature.', ['1', '1'], 0, '{0}'],
  Bell: ['Artifact', 'At the beginning of your end step, you gain 1 life.'],
  Leech: ['Artifact', 'At the beginning of each end step, target opponent loses 1 life.'],
};
const start = (hands: string[][], field: string[][] = []) => {
  const g = new LiveTable(CARDS, hands.map((h, i) => [...h, ...(field[i] ?? [])]));
  field.forEach((names, seat) => g.put(seat, ...names));
  return g.act({ kind: 'start', flow: 'auto' });
};
const level = (g: LiveTable, l: 'casts' | 'targeted', seat = 1) => g.act({ kind: 'pass_level', seat, level: l });
const end = (g: LiveTable, when: 'once' | 'always' | 'off', seat = 1) => g.act({ kind: 'hold_end', seat, when });
/** Gabo casts it and passes: does the game stop for Ana with it on the stack? */
function stopsOn(g: LiveTable, name: string, targets?: Record<string, object[]>) {
  g.act({ kind: 'cast', seat: 0, iid: g.hand(name), pay: { self: true }, ...(targets ? { targets } : {}) } as RulesAction);
  g.act({ kind: 'pass', seat: 0 });
  return g.snap.stack.priority === 1 && g.snap.stack.items.length > 0;
}
/** Goes on (plain passes, nobody attacks or blocks) until this turn is over; every stop as "seat@step". */
function playTurn(g: LiveTable, upTo = g.t.turn + 1) {
  const seen: string[] = [];
  for (let i = 0; i < 200 && g.t.turn < upTo; i++) {
    const q = g.question;
    if (q) { g.act({ kind: 'answer', seat: q.seat, answer: (q.kind === 'choose_option' ? 0 : []) as never }); continue; }
    const seat = g.snap.stack.priority!;
    seen.push(`${seat}@${g.t.step}${g.snap.stack.items.length ? '+' : ''}`);
    g.act({ kind: 'pass', seat });
  }
  expect(g.t.turn).toBe(upTo);
  return seen;
}
const atEnd = (seen: string[], seat = 1) => seen.filter((x) => x === `${seat}@end`).length;
/** Gabo attacks Ana with his Bear; the steps where she gets priority, and whether she was asked to block. */
function attack(g: LiveTable) {
  g.act({ kind: 'pass', seat: 0 });
  g.act({ kind: 'answer', seat: 0, answer: g.field('Bear') });
  const stops: string[] = []; let blocks = false;
  for (let i = 0; i < 30 && g.t.step !== 'main2'; i++) {
    const q = g.question;
    if (q) { if (q.seat === 1) blocks = true; g.act({ kind: 'answer', seat: q.seat, answer: (q.kind === 'choose_option' ? 0 : []) as never }); continue; }
    const seat = g.snap.stack.priority!;
    if (seat === 1) stops.push(g.t.step!);
    g.act({ kind: 'pass', seat });
  }
  return { stops, blocks };
}

describe('Pass until something targets me (the default)', () => {
  it('an unrelated spell goes by; one aimed at her, or a trigger aimed at her creature, stops', () => {
    expect(stopsOn(start([['Heal'], ['Heal']]), 'Heal')).toBe(false);
    expect(stopsOn(start([['Zap'], ['Heal']]), 'Zap', { t0: [{ seat: 1 }] })).toBe(true);
    const g = start([['Hound'], ['Heal']], [[], ['Bear']]);
    expect(stopsOn(g, 'Hound')).toBe(false); // the creature itself is not aimed at her
    g.act({ kind: 'answer', seat: 0, answer: [g.field('Bear', 1)[0]] });
    expect([g.snap.stack.priority, g.snap.stack.items.length]).toEqual([1, 1]);
  });
  it('attacked: before and after blocks, and the blocks are asked', () => {
    expect(attack(start([[], ['Heal']], [['Bear'], ['Bear']]))).toEqual({ stops: ['declare_attackers', 'declare_blockers'], blocks: true });
  });
});

describe('Pass everything, even aimed at me', () => {
  it('spells and triggers aimed at her or her things go by', () => {
    expect(stopsOn(level(start([['Zap'], ['Heal']]), 'casts'), 'Zap', { t0: [{ seat: 1 }] })).toBe(false);
    const g = level(start([['Hound'], ['Heal']], [[], ['Bear']]), 'casts');
    stopsOn(g, 'Hound');
    g.act({ kind: 'answer', seat: 0, answer: [g.field('Bear', 1)[0]] });
    expect(g.snap.stack.items).toHaveLength(0);
  });
  it('attacked: no stop to respond, but the blocks are still hers to choose', () => {
    const g = level(start([[], ['Heal']], [['Bear'], ['Bear']]), 'casts');
    expect(attack(g)).toEqual({ stops: [], blocks: true });
    expect(g.t.players[1].life).toBe(38);
  });
  it('a target she must choose herself is asked, and her own main phase still stops', () => {
    const g = level(start([[], ['Hound']], [['Bear'], []]), 'casts');
    playTurn(g);
    while (g.t.step !== 'main1') g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    expect([g.t.activeSeat, g.snap.stack.priority]).toEqual([1, 1]);
    g.act({ kind: 'cast', seat: 1, iid: g.hand('Hound', 1), pay: { self: true } });
    g.act({ kind: 'pass', seat: 1 });
    expect(g.snap.pending?.seat).toBe(1);
  });
  it('picked before a standing hold, it no longer counts under it: one choice at a time', () => {
    const g = level(start([['Zap'], []]), 'casts');
    g.act({ kind: 'hold', seat: 1, mode: 'could' }); // she has nothing to answer with
    expect(stopsOn(g, 'Zap', { t0: [{ seat: 1 }] })).toBe(true);
    // Lowered the way an older app does it, she is back on what she had picked.
    g.act({ kind: 'hold', seat: 1, on: false });
    expect(g.snap.passLevel).toEqual({ 1: 'casts' });
  });
});

describe('Hold next priority (once), on top of the standing choice', () => {
  it.each(['all', 'could'] as const)('over "%s": used at its stop, and the standing hold is still on', (mode) => {
    const g = start([['Heal'], ['Heal']]);
    g.act({ kind: 'hold', seat: 1, mode });
    g.act({ kind: 'hold', seat: 1, mode: 'next' });
    const standing = () => (mode === 'all' ? g.snap.holdAll : g.snap.holdCould);
    expect([g.snap.holds, standing()]).toEqual([[1], [1]]);
    expect(stopsOn(g, 'Heal')).toBe(true);
    expect([g.snap.holds, standing()]).toEqual([undefined, [1]]);
  });
  it('over "pass everything": one stop, then everything goes by again', () => {
    const g = level(start([['Heal', 'Zap'], []]), 'casts');
    g.act({ kind: 'hold', seat: 1, mode: 'next' });
    expect(stopsOn(g, 'Heal')).toBe(true);
    g.act({ kind: 'pass', seat: 1 });
    expect(stopsOn(g, 'Zap', { t0: [{ seat: 1 }] })).toBe(false);
  });
  it('taken back by itself (mode next), or with everything as an older app does (no mode)', () => {
    const g = start([[], []]);
    g.act({ kind: 'hold', seat: 1, mode: 'all' }).act({ kind: 'hold', seat: 1, mode: 'next' });
    g.act({ kind: 'hold', seat: 1, on: false, mode: 'next' });
    expect([g.snap.holds, g.snap.holdAll]).toEqual([undefined, [1]]);
    g.act({ kind: 'hold', seat: 1, mode: 'next' });
    g.act({ kind: 'hold', seat: 1, on: false, mode: 'all' });
    expect([g.snap.holds, g.snap.holdAll]).toEqual([[1], undefined]);
    g.act({ kind: 'hold', seat: 1, mode: 'could' }).act({ kind: 'hold', seat: 1, on: false });
    expect([g.snap.holds, g.snap.holdAll, g.snap.holdCould]).toEqual([undefined, undefined, undefined]);
  });
});

describe('Hold before the turn ends', () => {
  it.each(['targeted', 'casts'] as const)('once, over "%s": the end step of this turn, and no other', (l) => {
    const g = end(level(start([[], []]), l), 'once');
    expect(atEnd(playTurn(g))).toBe(1);
    expect([g.snap.holdEnd, g.snap.endStop]).toEqual([undefined, undefined]);
    expect(atEnd(playTurn(g, g.t.turn + 2))).toBe(0);
  });
  it("always: every player's end step, her own too, until she turns it off", () => {
    const g = end(start([[], [], []]), 'always');
    expect(atEnd(playTurn(g, g.t.turn + 6))).toBe(6);
    expect(g.snap.holdEnd).toEqual({ 1: 'always' });
    end(g, 'off');
    expect(g.snap.holdEnd).toBeUndefined();
    expect(atEnd(playTurn(g))).toBe(0);
  });
  it('the stop is after the "beginning of the end step" triggers, with nothing on the stack', () => {
    const g = end(start([[], []], [['Bell'], []]), 'once');
    const seen = playTurn(g);
    expect(g.t.players[0].life).toBe(41);
    expect(seen.filter((x) => x.startsWith('1@'))).toEqual(['1@end']);
  });
  it('a trigger there aimed at her stops as the standing choice says, and this one comes after it', () => {
    const g = end(start([[], []], [['Leech'], []]), 'once');
    expect(playTurn(g).filter((x) => x.startsWith('1@'))).toEqual(['1@end+', '1@end']);
  });
  it('she casts there and gets the same end step again afterwards; "once" is over when the step is', () => {
    const g = end(start([[], ['Heal', 'Heal']]), 'once');
    while (!(g.t.step === 'end' && g.snap.stack.priority === 1)) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    for (let i = 0; i < 2; i++) {
      g.act({ kind: 'cast', seat: 1, iid: g.hand('Heal', 1), pay: { self: true } });
      g.act({ kind: 'pass', seat: 1 });
      expect([g.t.step, g.snap.stack.items.length]).toEqual(['end', 0]);
      expect(g.snap.stack.priority).toBe(1);
    }
    expect(g.t.players[1].life).toBe(50);
    g.act({ kind: 'pass', seat: 1 });
    expect(g.t.turn).toBe(2);
    expect(g.snap.holdEnd).toBeUndefined();
  });
  it("another player's End turn still stops for her; her own goes past it, and a \"once\" waits for the next end step", () => {
    const g = end(start([[], []]), 'once', 0);
    end(g, 'once', 1);
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    expect([g.t.step, g.snap.stack.priority, g.t.activeSeat]).toEqual(['end', 1, 0]);
    g.act({ kind: 'pass', seat: 1 });
    expect(g.t.activeSeat).toBe(1);
    expect(g.snap.holdEnd).toEqual({ 0: 'once' });
    expect(atEnd(playTurn(g), 0)).toBe(1);
  });
  it('picked at the very stop it gives, "once" is for the next end step', () => {
    const g = end(start([[], []]), 'always');
    while (!(g.t.step === 'end' && g.snap.stack.priority === 1)) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    end(g, 'once');
    g.act({ kind: 'pass', seat: 1 });
    expect(g.t.turn).toBe(2);
    expect(g.snap.holdEnd).toEqual({ 1: 'once' });
    expect(atEnd(playTurn(g))).toBe(1);
    expect(g.snap.holdEnd).toBeUndefined();
  });
  it('everybody holding at every end step: passes still end the turn, and replaying the log gives the same table', () => {
    const g = start([['Heal'], ['Heal'], []]);
    for (const seat of [0, 1, 2]) end(g, 'always', seat);
    const seen = playTurn(g, g.t.turn + 3);
    expect([0, 1, 2].map((s) => atEnd(seen, s))).toEqual([3, 3, 3]);
    expect(snapshotOf(g.replayed())!.holdEnd).toEqual({ 0: 'always', 1: 'always', 2: 'always' });
  });
  it('older tables without the auto-pass have it too', () => {
    const g = end(new LiveTable(CARDS, [[], []]).act({ kind: 'start' }), 'once');
    expect(atEnd(playTurn(g))).toBe(1);
  });
  it("each phone reads its own at seat 0; a word it doesn't know is refused", () => {
    const g = end(start([[], []]), 'once');
    expect(swapSnapshotSeats({ ...g.snap, endStop: [1] }, 1, 0)).toMatchObject({ holdEnd: { 0: 'once' }, endStop: [0] });
    expect(g.refusal({ kind: 'hold_end', seat: 1, when: 'never' } as never)).toMatch(/No such hold/);
  });
  it('may be set while attackers are being asked, and the question stays', () => {
    const g = start([[], []], [['Bear'], []]);
    g.act({ kind: 'pass', seat: 0 });
    const q = g.question;
    end(g, 'once');
    expect(g.question).toEqual(q);
    expect(g.snap.pending?.seat).toBe(0);
  });
});
