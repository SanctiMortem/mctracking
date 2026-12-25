/** The story of a match: life totals over time, the moments, the log lines and the chart's geometry. */
import {
  buildStory,
  logEntries,
  minuteTicks,
  nearestPoint,
  openingMoment,
  placeLabels,
  startingLife,
  stepPath,
  lifeCeiling,
} from '@/services/matchStory';
import { logLine, momentLine } from '@/components/match/story/words';
import en from '@/locales/en.json';
import es from '@/locales/es.json';

const T0 = '2026-12-24T20:00:00.000Z';
const at = (min: number) => new Date(new Date(T0).getTime() + min * 60_000).toISOString();

const seat = (id: string, name: string, lifeTotal: number) => ({
  id, lifeTotal, player: { name }, commander: { id: `c-${id}`, name: `Commander of ${name}` }, commander2: null,
});
let n = 0;
const ev = (min: number, participationId: string, eventType: string, delta: number, extra = {}) => ({
  id: `e${String(++n).padStart(3, '0')}`, participationId, eventType, delta, commanderIdSource: null, isUndone: false, createdAt: at(min), ...extra,
});
const story = (seats: ReturnType<typeof seat>[], events: ReturnType<typeof ev>[], winnerId: string | null = null, seconds: number | null = 3600) => {
  const s = buildStory({ createdAt: T0, seconds, seats, events, winnerId });
  if (s.status !== 'ok') throw new Error(s.reason);
  return s;
};
const words = (locale: object) =>
  ((key: string, values: Record<string, unknown> = {}) => {
    const text = key.split('.').reduce<any>((o, k) => o[k], locale) as string;
    return text.replace(/{{(\w+)}}/g, (_, k) => String(values[k]));
  }) as never;

describe('buildStory', () => {
  const seats = [seat('a', 'Ana', 27), seat('b', 'Beto', -4)];
  const events = [
    ev(5, 'a', 'life_change', -5),
    ev(6, 'a', 'life_change', -10, { isUndone: true }),
    ev(10, 'b', 'commander_damage', 21, { commanderIdSource: 'c-a' }),
    ev(12, 'a', 'life_change', -8),
    ev(12, 'a', 'poison_change', 2),
    ev(20, 'b', 'life_change', -23),
    ev(20, 'b', 'player_died', 0),
    ev(21, 'a', 'turn_passed', 0),
  ];

  it('starts at the starting life, skips undone events and ends at the recorded life', () => {
    const s = story(seats, events, 'a');
    expect(s.startLife).toBe(40);
    expect(s.series[0].steps).toEqual([{ at: 0, life: 40 }, { at: 300, life: 35 }, { at: 720, life: 27 }]);
    for (const line of s.series) expect(line.steps[line.steps.length - 1].life).toBe(line.finalLife);
  });

  it('commander damage lowers life; the line of a dead player stops at the death', () => {
    const beto = story(seats, events, 'a').series[1];
    expect(beto.steps.map((p) => p.life)).toEqual([40, 19, -4]);
    expect(beto.diedAt).toBe(1200);
    expect(beto.endAt).toBe(1200);
  });

  it('works for other starting lives', () => {
    expect(startingLife([seat('a', 'Ana', 20), seat('b', 'Beto', 25)], [ev(1, 'a', 'life_change', -10), ev(2, 'b', 'life_change', -5)])).toBe(30);
  });

  it('no chart when seats disagree about the start, or when no life was recorded', () => {
    const run = (e: ReturnType<typeof ev>[]) => buildStory({ createdAt: T0, seconds: 60, seats, events: e });
    expect(run([ev(1, 'a', 'life_change', -5)])).toEqual({ status: 'none', reason: 'mismatch' });
    expect(run([ev(1, 'a', 'turn_passed', 0), ev(1, 'a', 'life_change', -13, { isUndone: true })])).toEqual({ status: 'none', reason: 'no_life' });
  });

  it('events saved together are one moment', () => {
    const s = story([seat('a', 'Ana', 30), seat('b', 'Beto', 40)], [ev(3, 'a', 'life_change', -3), ev(3, 'a', 'commander_damage', 7, { commanderIdSource: 'c-b' })]);
    expect(s.moments).toHaveLength(1);
    expect(s.moments[0]).toMatchObject({ delta: -10, before: 40, after: 30, source: null });
  });

  it('marks a player who ended at 0 or less without the Dead button, never the winner', () => {
    const s = story([seat('a', 'Ana', -1), seat('b', 'Beto', 0)], [ev(4, 'a', 'life_change', -41), ev(8, 'b', 'life_change', -40)], 'a');
    expect(s.moments.filter((m) => m.kind === 'died').map((m) => m.name)).toEqual(['Beto']);
    expect(s.series[1].diedAt).toBe(480);
  });

  it('opens on the first death, else on the biggest loss', () => {
    const s = story(seats, events, 'a');
    expect(s.moments[openingMoment(s.moments)]).toMatchObject({ kind: 'died', name: 'Beto' });
    const quiet = story([seat('a', 'Ana', 24), seat('b', 'Beto', 40)], [ev(1, 'a', 'life_change', -4), ev(2, 'a', 'life_change', -12)]);
    expect(quiet.moments[openingMoment(quiet.moments)].delta).toBe(-12);
  });
});

describe('log lines', () => {
  const seats = [seat('a', 'Ana', 27), seat('b', 'Beto', 40)];
  const entries = logEntries(seats, [
    ev(1, 'a', 'life_change', -8), ev(2, 'a', 'life_change', -5), ev(3, 'a', 'turn_passed', 0), ev(4, 'a', 'life_change', 3, { isUndone: true }),
    ev(5, 'b', 'poison_change', 2),
  ]);
  const lines = (locale: object) => entries.map((e) => logLine(e, words(locale)));

  it('read well in both languages', () => {
    expect(lines(en)).toEqual(['Ana −8 (40 → 32)', 'Ana −5 (32 → 27)', "Ana's turn", 'Ana +3', 'Beto +2 poison']);
    expect(lines(es)).toEqual(['Ana −8 (40 → 32)', 'Ana −5 (32 → 27)', 'Turno de Ana', 'Ana +3', 'Beto +2 de veneno']);
  });

  it('leave the totals out when the match does not add up', () => {
    const [line] = logEntries([seat('a', 'Ana', 27), seat('b', 'Beto', 12)], [ev(1, 'a', 'life_change', -5)]);
    expect(logLine(line, words(en))).toBe('Ana −5');
  });

  it('name the commander, and the first to fall only when it says something', () => {
    const s = story([seat('a', 'Ana', 40), seat('b', 'Beto', 19)], [ev(1, 'b', 'commander_damage', 21, { commanderIdSource: 'c-a' }), ev(2, 'b', 'player_died', 0)]);
    expect(momentLine(s.moments[0], words(en))).toBe('Beto −21 (40 → 19), commander damage from Commander of Ana');
    expect(momentLine(s.moments[1], words(en))).toBe('Beto is out, at 19 life.');
  });
});

describe('geometry', () => {
  it('labels keep their gap and stay inside', () => {
    const out = placeLabels([200, 198, 10, 205], 18, 12, 220);
    const sorted = [...out].sort((a, b) => a - b);
    sorted.slice(1).forEach((y, i) => expect(y - sorted[i]).toBeGreaterThanOrEqual(18));
    expect(Math.max(...out)).toBeLessThanOrEqual(220);
    expect(Math.min(...out)).toBeGreaterThanOrEqual(12);
    expect(out[1]).toBeLessThan(out[0]);
  });

  it('ticks, ceiling, steps and touches', () => {
    expect(minuteTicks(71 * 60)).toEqual([0, 30, 60]);
    expect(minuteTicks(30)).toEqual([0]);
    const s = story([seat('a', 'Ana', 1_000_040), seat('b', 'Beto', 40)], [ev(1, 'a', 'life_change', 1_000_000)]);
    expect(lifeCeiling(s)).toBe(80);
    expect(stepPath({ ...s.series[0], steps: [{ at: 0, life: 40 }, { at: 10, life: 30 }], endAt: 20 }, (v) => v, (v) => v)).toBe('M0 40H10V30H20');
    expect(nearestPoint([{ x: 0, y: 0 }, { x: 50, y: 90 }, { x: 52, y: 10 }], 50, 12)).toBe(2);
  });
});
