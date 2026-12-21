/**
 * Leaderboards — the pure calculations in services/stats2/leaderboards.ts.
 */
import { buildLeaderboards, matchFacts, type LeaderEvent, type LeaderMatch } from '@/services/stats2/leaderboards';
import type { EventKind } from '@/services/stats2/types';

let seq = 0;
const T0 = Date.UTC(2026, 0, 1, 20);

type Ev = [seat: string, kind: EventKind, second: number, delta?: number, extra?: Partial<LeaderEvent>];

function match(seats: string[], winner: string | null, events: Ev[] = []): LeaderMatch {
  const id = `m${++seq}`;
  return {
    id,
    groupId: 'g',
    createdBy: 'u',
    createdAt: new Date(T0),
    endedAt: new Date(T0 + 3_600_000),
    isDraw: false,
    winnerParticipationId: winner ? `${id}-${winner}` : null,
    participations: seats.map((s) => ({
      id: `${id}-${s}`,
      playerId: `player-${s}`,
      deckId: `deck-${s}`,
      commanderIds: [`cmd-${s}`],
      colors: ['C'],
      result: winner ? (s === winner ? 'win' : 'lose') : null,
      lifeTotal: 40,
      poisonCounters: 0,
      commanderDamage: {},
    })),
    events: events.map(([seat, type, sec, delta = 0, extra], i) => ({
      id: `${id}-e${String(i).padStart(3, '0')}`,
      participationId: `${id}-${seat}`,
      type,
      delta,
      at: new Date(T0 + sec * 1000),
      commanderIdSource: null,
      killerParticipationId: null,
      deathCause: null,
      turnDurationSeconds: type === 'turn_passed' ? 60 : null,
      ...extra,
    })),
  };
}

describe('leaderboards', () => {
  // A turn_passed marks the START of its owner's turn (turn 1 included).
  it('credits life loss to the player whose turn it is; the win turn is the winner\'s Nth turn', () => {
    const m = match(['a', 'b', 'c'], 'a', [
      ['a', 'turn_passed', 1], // a's turn 1
      ['b', 'life_change', 5, -7],
      ['b', 'turn_passed', 10], // b's turn 1
      ['c', 'life_change', 15, -3],
      ['c', 'turn_passed', 20],
      ['a', 'turn_passed', 30], // a's turn 2
      ['c', 'life_change', 35, -40],
    ]);
    const f = matchFacts(m);
    expect(f.seats.get(`${m.id}-a`)!.damageDealt).toBe(47);
    expect(f.seats.get(`${m.id}-a`)!.biggestHit).toBe(40);
    expect(f.seats.get(`${m.id}-b`)!.damageDealt).toBe(3);
    expect(f.seats.get(`${m.id}-a`)!.winTurn).toBe(2);
  });

  it('never credits a hit taken on your own turn, nor one before the first turn', () => {
    const m = match(['a', 'b'], null, [
      ['b', 'life_change', 2, -5], // before anyone's turn started
      ['a', 'turn_passed', 3],
      ['a', 'life_change', 5, -10],
    ]);
    const f = matchFacts(m);
    expect(f.seats.get(`${m.id}-a`)!.damageDealt).toBeUndefined();
    expect(f.seats.get(`${m.id}-b`)!.damageDealt).toBeUndefined();
  });

  it('no win turn when the winner never had a recorded turn', () => {
    const m = match(['a', 'b'], 'a', [['b', 'turn_passed', 1]]);
    expect(matchFacts(m).seats.get(`${m.id}-a`)!.winTurn).toBeUndefined();
  });

  it('a turn duration belongs to the player whose turn just ended', () => {
    const m = match(['a', 'b'], null, [
      ['a', 'turn_passed', 1, 0, { turnDurationSeconds: null }],
      ['b', 'turn_passed', 90, 0, { turnDurationSeconds: 89 }],
      ['a', 'turn_passed', 120, 0, { turnDurationSeconds: 30 }],
    ]);
    const f = matchFacts(m);
    expect(f.seats.get(`${m.id}-a`)!.turnSeconds).toBe(89);
    expect(f.seats.get(`${m.id}-b`)!.turnSeconds).toBe(30);
    expect(f.seats.get(`${m.id}-a`)!.timedTurns).toBe(1);
  });

  it('most kills counts only marked kills; estimated kills counts all, with the marked share', () => {
    const m = match(['a', 'b', 'c'], null, [
      ['a', 'turn_passed', 1],
      ['b', 'player_died', 5, 0, { deathCause: 'opponent' }],
      ['c', 'player_died', 6],
    ]);
    m.events[1].killerParticipationId = `${m.id}-a`;
    const r = buildLeaderboards([m]);
    expect(r.decks.most_kills).toEqual([{ id: 'deck-a', value: 1, sample: 1 }]);
    expect(r.decks.estimated_kills).toEqual([{ id: 'deck-a', value: 2, sample: 1, marked: 1 }]);
  });

  it('kill order: marked killer, then 21 commander damage, then the active player', () => {
    const m = match(['a', 'b', 'c', 'd'], null, [
      ['a', 'turn_passed', 1],
      ['b', 'turn_passed', 10], // b's turn
      ['c', 'player_died', 12, 0, { killerParticipationId: 'X', deathCause: 'opponent' }],
      ['d', 'commander_damage', 13, 21, { commanderIdSource: 'cmd-a' }],
      ['d', 'player_died', 14],
    ]);
    m.events[2].killerParticipationId = `${m.id}-a`;
    const f = matchFacts(m);
    expect(f.seats.get(`${m.id}-a`)!.kills).toBe(2); // marked + commander lethal
    expect(f.seats.get(`${m.id}-b`)!.kills).toBeUndefined();
    expect(f.killsMarked).toBe(1);
    expect(f.seats.get(`${m.id}-c`)!.diedFirst).toBe(true);
    expect(f.seats.get(`${m.id}-a`)!.biggestCmdHit).toBe(21);
  });

  it('a self-inflicted death is nobody’s kill; losers still alive go to the winner', () => {
    const m = match(['a', 'b', 'c'], 'a', [
      ['a', 'turn_passed', 1],
      ['b', 'turn_passed', 10],
      ['b', 'player_died', 12, 0, { deathCause: 'self' }],
      ['c', 'turn_passed', 15],
      ['a', 'turn_passed', 20], // a's turn 2: the game ends here
    ]);
    const f = matchFacts(m);
    expect(f.kills).toBe(1);
    expect(f.seats.get(`${m.id}-a`)!.kills).toBe(1); // c, at the end
    expect(f.seats.get(`${m.id}-a`)!.firstKillTurn).toBe(2);
  });

  it('ranks fastest win ascending and honours the minimum sample', () => {
    const fast = (n: number) =>
      match(['a', 'b'], 'a', Array.from({ length: n }, (_, i) => [i % 2 ? 'b' : 'a', 'turn_passed', i * 10] as Ev));
    const slow = (n: number) =>
      match(['b', 'a'], 'b', Array.from({ length: n }, (_, i) => [i % 2 ? 'a' : 'b', 'turn_passed', i * 10] as Ev));
    const r = buildLeaderboards([fast(4), fast(6), slow(12), slow(14), slow(2)]);
    const rows = r.decks.fastest_win;
    expect(rows.map((x) => x.id)).toEqual(['deck-a', 'deck-b']);
    expect(rows[0].value).toBe(2.5); // a's 2nd and 3rd turn_passed
    expect(r.decks.win_rate).toEqual([{ id: 'deck-a', value: 40, sample: 5 }, { id: 'deck-b', value: 60, sample: 5 }].sort((x, y) => y.value - x.value));
  });

  it('matches without events produce no NaN and only count games and wins', () => {
    const r = buildLeaderboards([match(['a', 'b'], 'a'), match(['a', 'b'], 'b')]);
    expect(r.coverage).toEqual({ matches: 2, with_events: 0, with_turns: 0, kills: 0, kills_marked: 0 });
    expect(r.decks.most_kills).toEqual([]);
    expect(r.decks.most_played.map((x) => x.value)).toEqual([2, 2]);
    for (const rows of Object.values(r.players)) for (const row of rows) expect(Number.isFinite(row.value)).toBe(true);
  });
});
