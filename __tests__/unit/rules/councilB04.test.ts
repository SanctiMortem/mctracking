/**
 * Rules council, block B04 (CR 400-408 zones, 500-514 turn structure outside combat, 703, 725): each
 * finding the review agreed with, pinned on the phone path with made-up cards.
 */
import { cast, type CardSpec, names, notes, picking, settle, table, type LiveTable, type Q } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Warp: ['Instant', 'Target player takes an extra turn after this one.', undefined, 0],
};

const quiet = (g: LiveTable) => (q: Q): unknown => (q.kind === 'may' ? false : q.kind === 'choose_objects' ? q.among.slice(0, q.min) : picking(g)(q));
/** The seats of the next `n` turns, the current one first: every player passes, nobody attacks. */
function turns(g: LiveTable, n: number, answer: (q: Q) => unknown = quiet(g)): number[] {
  const out = [g.t.activeSeat];
  let last = g.t.turn;
  for (let i = 0; i < 400 && out.length < n; i++) {
    const s = g.snap;
    if (g.t.turn !== last) { last = g.t.turn; out.push(g.t.activeSeat); continue; }
    if (s.pending) { g.act({ kind: 'answer', seat: s.pending.seat, answer: answer(g.question!) as never }); continue; }
    if (s.stack.items.length || (s.stack.priority ?? g.t.activeSeat) !== g.t.activeSeat) { g.act({ kind: 'pass', seat: s.stack.priority ?? 0 }); continue; }
    g.act({ kind: 'advance', seat: g.t.activeSeat, until: 'next_turn' });
  }
  return out;
}
const four = (hand: string[]) => table(CARDS, [hand, hand, hand, hand]);

describe('B04: extra turns (500.7)', () => {
  it('B04-01: after an extra turn given to another player, the order carries on after the player whose turn it was', () => {
    const g = four(['Warp']);
    g.act({ kind: 'start' });
    cast(g, 'Warp', 0, [{ seat: 2 }]);
    settle(g);
    expect(turns(g, 6)).toEqual([0, 2, 1, 2, 3, 0]);
    expect(g.snap.overlay.orderFrom).toBeUndefined();
  });

  it('B04-01: an extra turn made on another player\'s turn does not give that player a second turn', () => {
    const g = four(['Warp']);
    g.act({ kind: 'start' });
    expect(turns(g, 2)).toEqual([0, 1]);
    g.act({ kind: 'hold', seat: 0, on: true } as never);
    for (let i = 0; i < 30 && !(g.snap.stack.priority === 0 && g.t.activeSeat === 1); i++) {
      const s = g.snap;
      if (s.pending) g.act({ kind: 'answer', seat: s.pending.seat, answer: quiet(g)(g.question!) as never });
      else g.act({ kind: 'pass', seat: s.stack.priority ?? 0 });
    }
    expect(g.t.activeSeat).toBe(1);
    cast(g, 'Warp', 0, [{ seat: 0 }]);
    settle(g);
    expect(turns(g, 4)).toEqual([1, 0, 2, 3]);
  });

  it('B04-01: two extra turns: the newest first, then the other, then the normal order', () => {
    const g = four(['Warp']);
    g.act({ kind: 'start' });
    cast(g, 'Warp', 0, [{ seat: 0 }]);
    g.act({ kind: 'pass', seat: 0 });
    cast(g, 'Warp', 1, [{ seat: 1 }]);
    settle(g);
    expect(g.snap.overlay.extraTurns).toEqual([0, 1]);
    expect(turns(g, 6)).toEqual([0, 0, 1, 1, 2, 3]);
  });

  it('B04-02: the extra turn of a player who left is dropped; the other extra turn is taken once', () => {
    const g = four(['Warp', 'Warp']);
    g.act({ kind: 'start' });
    cast(g, 'Warp', 0, [{ seat: 0 }]);
    settle(g);
    cast(g, 'Warp', 0, [{ seat: 1 }]);
    settle(g);
    expect(g.snap.overlay.extraTurns).toEqual([1, 0]);
    g.act({ kind: 'manual', seat: 1, events: [{ type: 'player_lost', seat: 1, reason: 'conceded' }] });
    expect(turns(g, 5)).toEqual([0, 0, 2, 3, 0]);
    expect(g.snap.overlay.extraTurns ?? []).toEqual([]);
  });
});

void names; void notes;
