import {
  biggestHit,
  groupIntoNights,
  lastPlayerStanding,
  nightScore,
  nightWinner,
  tableTime,
} from '@/services/playNight';

const m = (id: string, start: string, end: string | null, groupId: string | null = 'pod') => ({
  id,
  groupId,
  createdAt: `2026-12-${start}Z`,
  endedAt: end ? `2026-12-${end}Z` : null,
});

describe('groupIntoNights', () => {
  it('puts games with short breaks together, over midnight too, newest first', () => {
    const nights = groupIntoNights([
      m('b', '24T23:30:00', '25T00:40:00'),
      m('old', '18T20:00:00', '18T21:00:00'),
      m('a', '24T21:00:00', '24T22:00:00'),
      m('c', '25T01:00:00', '25T02:00:00'),
    ]);
    expect(nights.map((n) => n.matches.map((x) => x.id))).toEqual([['c', 'b', 'a'], ['old']]);
    expect(nights[0]).toMatchObject({ key: 'pod:a', groupId: 'pod', startedAt: '2026-12-24T21:00:00.000Z' });
  });

  it('splits at exactly six hours between an end and the next start', () => {
    const first = m('a', '24T10:00:00', '24T12:00:00');
    expect(groupIntoNights([first, m('b', '24T18:00:00', '24T19:00:00')])).toHaveLength(2);
    expect(groupIntoNights([first, m('b', '24T17:59:59', '24T19:00:00')])).toHaveLength(1);
  });

  it('keeps pods apart, and games without a pod', () => {
    const nights = groupIntoNights([
      m('a', '24T20:00:00', '24T21:00:00', 'x'),
      m('b', '24T21:00:00', '24T22:00:00', 'y'),
      m('c', '24T21:30:00', '24T22:00:00', 'x'),
      m('d', '24T22:00:00', '24T23:00:00', null),
    ]);
    expect(nights.map((n) => [n.groupId, n.matches.map((x) => x.id)])).toEqual([
      [null, ['d']],
      ['x', ['c', 'a']],
      ['y', ['b']],
    ]);
  });

  it('does not let a game left open for days swallow the next night', () => {
    expect(
      groupIntoNights([m('a', '17T20:00:00', '19T20:00:00'), m('b', '19T20:05:00', '19T21:00:00')]),
    ).toHaveLength(2);
  });

  it('accepts dates, a missing end and an empty list', () => {
    expect(groupIntoNights([])).toEqual([]);
    expect(groupIntoNights([{ id: 'a', createdAt: new Date('2026-12-24T20:00:00Z') }])[0]).toMatchObject({
      groupId: null,
      startedAt: '2026-12-24T20:00:00.000Z',
    });
  });
});

const played = (results: Record<string, 'win' | 'lose' | 'draw' | null>) => ({
  participations: Object.entries(results).map(([name, result]) => ({ playerId: name, result, player: { name } })),
});

describe('nightScore and nightWinner', () => {
  it('counts wins and lists everybody who played', () => {
    const score = nightScore([
      played({ Marco: 'lose', Ana: 'win' }),
      played({ Ana: 'win', Diego: 'lose' }),
      played({ Diego: 'win', Ana: 'lose' }),
    ]);
    expect(score.map((r) => [r.name, r.wins])).toEqual([['Ana', 2], ['Diego', 1], ['Marco', 0]]);
    expect(nightWinner(score)?.name).toBe('Ana');
  });

  it('names nobody on a tie, on draws only, or with no games', () => {
    expect(nightWinner(nightScore([played({ A: 'win', B: 'lose' }), played({ A: 'lose', B: 'win' })]))).toBeNull();
    expect(nightWinner(nightScore([played({ A: 'draw', B: 'draw' })]))).toBeNull();
    expect(nightWinner([])).toBeNull();
  });
});

describe('biggestHit', () => {
  const participations = [
    { id: 'p1', player: { name: 'Ana' }, commander: { id: 'c1', name: "Atraxa, Praetors' Voice" }, commander2: null },
    { id: 'p2', player: { name: 'Diego' }, commander: { id: 'c2', name: 'Tana' }, commander2: { id: 'c3', name: 'Tymna, the Weaver' } },
  ];
  const e = (participationId: string, eventType: string, delta: number, commanderIdSource: string | null = null, isUndone = false) =>
    ({ participationId, eventType, delta, commanderIdSource, isUndone });

  it('prefers the hit with a known source when amounts are equal, in either order', () => {
    const events = [e('p1', 'life_change', -14), e('p1', 'commander_damage', 14, 'c3')];
    const expected = { amount: 14, target: 'Ana', source: 'Tymna' };
    expect(biggestHit([{ participations, events }])).toEqual(expected);
    expect(biggestHit([{ participations, events: [...events].reverse() }])).toEqual(expected);
  });

  it('names no source for a plain loss of life; skips undone events, gains and poison', () => {
    const events = [
      e('p2', 'life_change', -9),
      e('p2', 'life_change', -30, null, true),
      e('p2', 'life_change', 40),
      e('p2', 'poison_change', 10),
    ];
    expect(biggestHit([{ participations, events }])).toEqual({ amount: 9, target: 'Diego', source: null });
    expect(biggestHit([{ participations, events: [] }])).toBeNull();
  });
});

describe('lastPlayerStanding', () => {
  const died = (participationId: string, isUndone = false) => ({ participationId, eventType: 'player_died', isUndone });

  it('is the only one alive', () => {
    expect(lastPlayerStanding(['a', 'b', 'c'], [died('a'), died('c')])).toBe('b');
  });

  it('is nobody while two are alive, when all are dead, or when a death was undone', () => {
    expect(lastPlayerStanding(['a', 'b', 'c'], [died('a')])).toBeNull();
    expect(lastPlayerStanding(['a', 'b'], [died('a'), died('b')])).toBeNull();
    expect(lastPlayerStanding(['a', 'b'], [died('a', true)])).toBeNull();
    expect(lastPlayerStanding([], [])).toBeNull();
  });
});

it('tableTime', () => {
  expect([52 * 60, 251 * 60, 125 * 60, 0].map(tableTime)).toEqual(['52 min', '4 h 11', '2 h 05', '0 min']);
});
