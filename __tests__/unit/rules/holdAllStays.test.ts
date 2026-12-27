/**
 * "Hold every priority" stays on until the player turns it off (Gabo, 2026-12-26): their own Pass passes that one
 * priority only, and End turn, a shortcut for this turn, rests it for the turn without lowering it. Made-up cards.
 */
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Heal: ['Instant', 'You gain 5 life.', undefined, 0, '{0}'],
  Zap: ['Instant', 'Zap deals 3 damage to any target.', undefined, 0, '{0}'],
  Bell: ['Artifact', 'At the beginning of your end step, you gain 1 life.'],
};
const start = (hands: string[][]) => new LiveTable(CARDS, hands).act({ kind: 'start', flow: 'auto' });
const heals = (g: LiveTable, seat = 0) => g.t.players[seat].zones.hand.filter((i) => g.t.cards[i].defId === g.t.cards[g.hand('Heal', seat)].defId);

describe('their own Pass', () => {
  it('passes that priority only: the next one stops too, spell after spell', () => {
    const g = start([['Heal', 'Heal', 'Heal', 'Heal'], []]);
    g.act({ kind: 'hold', seat: 1, mode: 'all' });
    for (const iid of [...heals(g)]) {
      g.act({ kind: 'cast', seat: 0, iid, pay: { self: true } });
      g.act({ kind: 'pass', seat: 0 });
      expect([g.snap.stack.priority, g.snap.stack.items.length]).toEqual([1, 1]);
      g.act({ kind: 'pass', seat: 1 });
      expect(g.snap.stack.items).toHaveLength(0);
      expect(g.snap.holdAll).toEqual([1]);
      expect(g.snap.holds).toBeUndefined();
    }
    expect(g.t.players[0].life).toBe(60);
  });

  it('"Resolve one" passes keep it as well', () => {
    const g = start([['Heal', 'Heal'], []]);
    g.act({ kind: 'hold', seat: 0, mode: 'all' });
    for (const iid of [...heals(g)]) g.act({ kind: 'cast', seat: 0, iid, pay: { self: true } });
    g.act({ kind: 'pass', seat: 0, one: true });
    expect([g.snap.stack.priority, g.snap.stack.items.length]).toEqual([0, 1]);
    g.act({ kind: 'pass', seat: 0 });
    expect(g.snap.holdAll).toEqual([0]);
  });

  it('turn after turn, with everybody holding everything, plain passes move the game on and nobody loses the hold', () => {
    const g = start([['Heal'], ['Heal'], ['Heal']]);
    for (const seat of [0, 1, 2]) g.act({ kind: 'hold', seat, mode: 'all' });
    const turn = g.t.turn;
    const stopped = new Set<number>();
    for (let i = 0; i < 400 && g.t.turn < turn + 4; i++) {
      if (g.snap.pending) { g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: [] }); continue; }
      const seat = g.snap.stack.priority!;
      if (seat !== g.t.activeSeat) stopped.add(seat);
      g.act({ kind: 'pass', seat });
    }
    expect(g.t.turn).toBe(turn + 4);
    expect([...stopped].sort()).toEqual([0, 1, 2]);
    expect([...g.snap.holdAll!].sort()).toEqual([0, 1, 2]);
  });

  it('only their own choice ends it: lowering it, or Hold next in its place', () => {
    const g = start([[], []]);
    g.act({ kind: 'hold', seat: 1, mode: 'all' });
    g.act({ kind: 'hold', seat: 1, mode: 'next' });
    expect([g.snap.holdAll, g.snap.holds]).toEqual([undefined, [1]]);
    g.act({ kind: 'hold', seat: 1, mode: 'all' });
    g.act({ kind: 'hold', seat: 1, on: false });
    expect([g.snap.holdAll, g.snap.holds]).toEqual([undefined, undefined]);
  });
});

describe('End turn', () => {
  it('goes to the end of the turn past their own stops (a trigger of theirs too), and then holds again by itself', () => {
    const g = new LiveTable(CARDS, [['Heal', 'Bell'], []]).put(0, 'Bell').act({ kind: 'start', flow: 'auto' });
    g.act({ kind: 'hold', seat: 0, mode: 'all' });
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    expect(g.t.players[0].life).toBe(41); // the Bell rang and resolved without a tap
    expect(g.t.activeSeat).toBe(1);
    expect(g.snap.holdAll).toEqual([0]);
    expect(g.snap.stack.priority).toBe(0); // the other player's upkeep: held
  });

  it('something aimed at them on the way still stops them', () => {
    const g = start([['Heal'], ['Zap']]);
    g.act({ kind: 'hold', seat: 0, mode: 'all' });
    g.act({ kind: 'hold', seat: 1, mode: 'next' });
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    expect([g.t.activeSeat, g.snap.stack.priority]).toEqual([0, 1]);
    g.act({ kind: 'cast', seat: 1, iid: g.hand('Zap', 1), targets: { t0: [{ seat: 0 }] }, pay: { self: true } });
    g.act({ kind: 'pass', seat: 1 });
    expect([g.snap.stack.priority, g.snap.stack.items.length]).toEqual([0, 1]);
    expect(g.snap.holdAll).toEqual([0]);
  });
});
