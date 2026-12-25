/**
 * The story of a match: the event list turned into life totals over time, the moments worth
 * reading, and the lines of the full log. Pure functions, no React and no database.
 *
 * The starting life is not stored. It is worked back from the recorded final life, and every seat
 * must give the same number: when they disagree the events do not add up and there is no chart.
 */
import { isComeback } from '@/services/comeback';
import { type OrderedEvent, sortEvents } from '@/services/undoGroups';

type StoryCommander = { id: string; name: string };

export type StorySeat = {
  id: string;
  lifeTotal: number;
  player: { name: string };
  commander: StoryCommander;
  commander2: StoryCommander | null;
};

export type LogEntry = {
  id: string;
  participationId: string;
  name: string;
  /** 'back': came back into the game after dying. */
  kind: 'life' | 'commander' | 'poison' | 'died' | 'back' | 'turn' | 'other';
  /** What it did to the counter it is about: life, or poison for kind 'poison'. */
  delta: number;
  /** Life before and after. Null when undone, not about life, or when the match does not add up. */
  before: number | null;
  after: number | null;
  /** The commander that dealt it (kind 'commander'). */
  source: string | null;
  isUndone: boolean;
  createdAt: Date;
};

export type StoryMoment = {
  /** Seconds since the match began. */
  at: number;
  participationId: string;
  name: string;
  kind: 'life' | 'died' | 'back';
  delta: number;
  before: number;
  after: number;
  /** Set when all of it was damage from one commander. */
  source: string | null;
  /** The first player to die in the match. */
  first: boolean;
};

export type StorySeries = {
  participationId: string;
  name: string;
  finalLife: number;
  steps: { at: number; life: number }[];
  diedAt: number | null;
  /** Where the line stops: the death, or the end of the match. */
  endAt: number;
};

export type MatchStory =
  | { status: 'ok'; startLife: number; end: number; series: StorySeries[]; moments: StoryMoment[] }
  | { status: 'none'; reason: 'no_life' | 'mismatch' };

/** Commander damage also lowers life (BR-TRACK-02), as in services/undoGroups counterDeltas. */
export function lifeEffect(e: Pick<OrderedEvent, 'eventType' | 'delta' | 'commanderIdSource'>): number {
  if (e.eventType === 'life_change') return e.delta;
  if (e.eventType === 'commander_damage' && e.commanderIdSource) return -e.delta;
  return 0;
}

/** The life everybody started from, or null when the events do not lead to the recorded life totals. */
export function startingLife(seats: readonly StorySeat[], events: readonly OrderedEvent[]): number | null {
  const starts = seats.map((s) =>
    events.reduce((life, e) => (e.participationId === s.id && !e.isUndone ? life - lifeEffect(e) : life), s.lifeTotal),
  );
  return starts.length > 0 && starts[0] > 0 && starts.every((s) => s === starts[0]) ? starts[0] : null;
}

const KINDS: Record<string, LogEntry['kind']> = {
  life_change: 'life',
  commander_damage: 'commander',
  poison_change: 'poison',
  player_died: 'died',
  turn_passed: 'turn',
};

/** Every event, oldest first, with the life total before and after it. */
export function logEntries(seats: readonly StorySeat[], events: readonly OrderedEvent[]): LogEntry[] {
  const start = startingLife(seats, events);
  const life = new Map(seats.map((s) => [s.id, start]));
  const names = new Map(seats.map((s) => [s.id, s.player.name]));
  const commanders = new Map(
    seats.flatMap((s) => [s.commander, s.commander2]).flatMap((c) => (c ? [[c.id, c.name] as const] : [])),
  );

  const entries = sortEvents([...events]).map((e): LogEntry => {
    const kind = isComeback(e) ? 'back' : KINDS[e.eventType] ?? 'other';
    const isLife = kind === 'life' || kind === 'commander';
    const before = e.isUndone ? null : (life.get(e.participationId) ?? null);
    const after = before === null ? null : before + lifeEffect(e);
    if (after !== null) life.set(e.participationId, after);
    return {
      id: e.id,
      participationId: e.participationId,
      name: names.get(e.participationId) ?? '?',
      kind,
      delta: isLife ? lifeEffect(e) : e.delta,
      before: isLife || kind === 'died' || kind === 'back' ? before : null,
      after: isLife || kind === 'died' || kind === 'back' ? after : null,
      source: kind === 'commander' ? (commanders.get(e.commanderIdSource ?? '') ?? null) : null,
      isUndone: e.isUndone,
      createdAt: new Date(e.createdAt),
    };
  });
  // A death somebody came back from did happen: it is not crossed out like a mistake.
  entries.forEach((e, i) => {
    if (e.kind !== 'back' || e.isUndone) return;
    const death = entries.slice(0, i).reverse().find((d) => d.kind === 'died' && d.participationId === e.participationId);
    if (death) death.isUndone = false;
  });
  return entries;
}

export function buildStory(input: {
  createdAt: string | Date;
  /** Length of play in seconds; null while the match is still open. */
  seconds: number | null;
  seats: readonly StorySeat[];
  events: readonly OrderedEvent[];
  winnerId?: string | null;
}): MatchStory {
  const { seats, events, winnerId } = input;
  if (!events.some((e) => !e.isUndone && lifeEffect(e) !== 0)) return { status: 'none', reason: 'no_life' };
  const startLife = startingLife(seats, events);
  if (startLife === null) return { status: 'none', reason: 'mismatch' };

  const zero = new Date(input.createdAt).getTime();
  const moments: StoryMoment[] = [];

  for (const e of logEntries(seats, events)) {
    if (e.before === null || e.after === null) continue;
    const at = Math.max(0, (e.createdAt.getTime() - zero) / 1000);
    if (e.kind === 'died') {
      const again = moments.findIndex((m) => m.kind === 'died' && m.participationId === e.participationId);
      if (again >= 0) moments.splice(again, 1);
      moments.push({ ...momentOf(e, at), kind: 'died' });
      continue;
    }
    if (e.kind === 'back') {
      moments.push({ ...momentOf(e, at), kind: 'back' });
      continue;
    }
    // One save of one player can hold several events: they happened together.
    const last = moments[moments.length - 1];
    if (last && last.kind === 'life' && last.participationId === e.participationId && last.at === at) {
      last.after = e.after;
      last.delta += e.delta;
      if (last.source !== e.source) last.source = null;
    } else {
      moments.push(momentOf(e, at));
    }
  }

  // At 0 or less until the end, without anybody pressing Dead: out from the change that took them there.
  for (const s of seats) {
    if (s.lifeTotal > 0 || s.id === winnerId) continue;
    const own = moments.filter((m) => m.participationId === s.id);
    if (own.some((m) => m.kind === 'died')) continue;
    const lastAlive = own.map((m) => m.before > 0 && m.after <= 0).lastIndexOf(true);
    if (lastAlive < 0) continue;
    const m = own[lastAlive];
    moments.splice(moments.indexOf(m) + 1, 0, { ...m, kind: 'died', delta: 0, before: m.after });
  }
  const firstDeath = moments.find((m) => m.kind === 'died');
  if (firstDeath) firstDeath.first = moments.filter((m) => m.kind === 'died').length > 1 || seats.length > 2;

  const end = Math.max(1, input.seconds ?? 0, ...moments.map((m) => m.at));
  const series = seats.map((s): StorySeries => {
    const own = moments.filter((m) => m.participationId === s.id);
    const steps = [{ at: 0, life: startLife }, ...own.filter((m) => m.kind === 'life').map((m) => ({ at: m.at, life: m.after }))];
    const diedAt = own.find((m) => m.kind === 'died')?.at ?? null;
    return {
      participationId: s.id,
      name: s.player.name,
      finalLife: s.lifeTotal,
      steps,
      diedAt,
      endAt: diedAt === null ? end : Math.max(diedAt, steps[steps.length - 1].at),
    };
  });
  return { status: 'ok', startLife, end, series, moments };
}

function momentOf(e: LogEntry, at: number): StoryMoment {
  return {
    at,
    participationId: e.participationId,
    name: e.name,
    kind: 'life',
    delta: e.delta,
    before: e.before!,
    after: e.after!,
    source: e.source,
    first: false,
  };
}

/** The moment shown before anybody taps: the first death, else the biggest loss of life. */
export function openingMoment(moments: readonly StoryMoment[]): number {
  const death = moments.findIndex((m) => m.kind === 'died');
  if (death >= 0) return death;
  return moments.reduce((best, m, i) => (m.delta < moments[best].delta ? i : best), 0);
}

// ─── Drawing ─────────────────────────────────────────────────────────────────

/** Top of the life axis. One combo for a million life must not flatten everything else. */
export function lifeCeiling(story: { startLife: number; series: readonly StorySeries[] }): number {
  const most = Math.max(...story.series.flatMap((s) => s.steps.map((p) => p.life)));
  return Math.max(story.startLife, Math.min(most, story.startLife * 2));
}

/** Minutes to write under the time axis: at most four, starting at 0. */
export function minuteTicks(endSeconds: number): number[] {
  const minutes = endSeconds / 60;
  const step = [1, 2, 5, 10, 15, 30, 60, 120, 240, 480].find((s) => minutes / s < 4) ?? Math.ceil(minutes / 3);
  return Array.from({ length: Math.floor(minutes / step) + 1 }, (_, i) => i * step);
}

/** A step line: life holds until the next change. */
export function stepPath(series: StorySeries, x: (at: number) => number, y: (life: number) => number): string {
  const n = (v: number) => Math.round(v * 10) / 10;
  const [first, ...rest] = series.steps;
  const moves = rest.map((p) => `H${n(x(p.at))}V${n(y(p.life))}`).join('');
  return `M${n(x(first.at))} ${n(y(first.life))}${moves}H${n(x(series.endAt))}`;
}

/** Moves labels apart so each has `gap` to itself, keeping their order and staying inside top..bottom. */
export function placeLabels(wanted: readonly number[], gap: number, top: number, bottom: number): number[] {
  const order = wanted.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y || a.i - b.i);
  const out: number[] = new Array(wanted.length);
  let floor = top;
  for (const o of order) {
    out[o.i] = Math.max(o.y, floor);
    floor = out[o.i] + gap;
  }
  let ceiling = bottom;
  for (const o of [...order].reverse()) {
    out[o.i] = Math.min(out[o.i], ceiling);
    ceiling = out[o.i] - gap;
  }
  return out;
}

/** The point closest to a touch; the time counts for more than the height. */
export function nearestPoint(points: readonly { x: number; y: number }[], x: number, y: number): number {
  const far = (p: { x: number; y: number }) => (p.x - x) ** 2 + ((p.y - y) * 0.4) ** 2;
  return points.reduce((best, p, i) => (far(p) < far(points[best]) ? i : best), 0);
}
