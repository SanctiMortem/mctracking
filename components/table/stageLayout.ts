/**
 * Where everything stands while a combat is on the table (the approved board, docs/design/combat/play.html: "the line
 * opens, face to face"): the far half divided by opponent, each with their creatures as small pictures and under them
 * their part of the lane; yours always nearest you, theirs beyond. Pure: the board's own layout with its own numbers
 * (__tests__/unit/table/stageLayout.test.ts holds it against what the board draws, scene by scene).
 *
 * Points from the corner of the table. `line`: where the gold line lies, which is the lane's near edge: your half
 * begins there and never moves.
 */
export const CARD_TALL = 1.41;
/** A table lower than this draws everything at 0.84 (the small phone). */
const SHORT = 560;
export const WIDE = 700;
/** The lane's height with one row of cards, and with two. */
export const LANE_ROWS = [114, 182] as const;
/** "Whole table": all that is left of it, a strip for the step track. */
export const FOLD_H = 28;

export interface StageFight {
  /** The attacker (a pile: its first). */
  key: string;
  /** Who stands in front of it. */
  blockers: readonly string[];
  /** A tile beside its blockers for what goes past them. */
  past?: boolean;
}
export interface StageGroup { key: string; fights: readonly StageFight[] }
/** One opponent: the pictures of their creatures that don't fight, and who fights in their part of the lane. */
export interface StagePart { seat: number; pictures: readonly string[]; groups: readonly StageGroup[] }
export interface StageInput {
  width: number;
  height: number;
  line: number;
  /** `attack`: yours are sent at them. `defend`: the lane is one, the attackers at you stand in it. `watch`: somebody else's combat. */
  kind: 'attack' | 'defend' | 'watch';
  /** Two rows (blocks are known, or it is not your attack). */
  two: boolean;
  /** "Whole table": folded to the strip, nothing stands in it. */
  fold?: boolean;
  /** Attackers are declared: each part takes the room its fights need. */
  sent?: boolean;
  parts: readonly StagePart[];
  /** `attack`: this opponent's part has the whole width; the others wait as names along the top. */
  wide?: number;
  /** … and how much of that top "All" takes (laneNames.ts). */
  all?: number;
  /** `defend`: the attackers at you. */
  foes?: readonly StageFight[];
  /** `defend`: attackers at somebody else, by whom they attack. */
  others?: readonly { key: string; ids: readonly string[] }[];
}

export interface Spot { x: number; y: number; w: number; z: number }
/** A fight's column: its middle, and the tops of its rows and marks. */
export interface Column { x: number; /** Top of the empty place, or of the number that gets through. */ place: number; placeW: number; /** Under the attacker: "needs 2", the refusal's word. */ word: number; /** Under each blocker: its number. */ number: number; /** The tile for what goes past: its middle. */ past: number; pastTop: number; near: number; far: number }
export interface StageGeo { /** Folded to the strip. */ fold: boolean; f: number; v: number; far: number; near: number; lane: number; dx: number[]; dw: number[]; attacker: number; blocker: number }
export interface StageLayout {
  geo: StageGeo;
  spots: Map<string, Spot>;
  /** Pictures there is no room for: "+3" at the end of their row (its middle). */
  more: { seat: number; ids: string[]; x: number; y: number }[];
  columns: Map<string, Column>;
  /** Names, by part. */
  doors: { seat: number; x: number; y: number; width: number }[];
  /** One part wide: the names along the top instead, first everybody (null). */
  names: { seat: number | null; x: number; y: number; width: number }[];
  /** Totals, by group (`defend`: 'you'). */
  totals: Map<string, { x: number; y: number }>;
  /** Attackers at somebody else, in words. */
  asides: Map<string, { x: number; y: number }>;
  track: { x: number; y: number };
  note: { x: number; y: number };
}

/**
 * The least the line needs above it: the names, one row of pictures and the lane, with one row of cards and once blocks
 * stand in it with two. One answer for the whole combat: your half never moves in it.
 */
export const leastLine = (width: number, height: number): number => {
  const { f, v } = scales(width, height);
  const top = width >= WIDE ? 62 * f : 60;
  return Math.ceil(Math.max(LANE_ROWS[0] * f * v + top + 15 + 28 * f * v * CARD_TALL, LANE_ROWS[1] * f * v + top + 20 + 22 * f * v * CARD_TALL));
};
/** No picture is smaller than this, on a phone and on a tablet: too many for the room above the lane overlap instead. */
const LEAST_PICTURE = 15, LEAST_PICTURE_WIDE = 22;
/** The tile for what goes past the blockers: this wide whatever it says (a long name is cut). */
export const PAST_W = 54;
/**
 * How wide a number under a blocker may be while damage is divided (`x`: its middle): 2 clear of the numbers beside it
 * (`others`: their middles) and of every "past them" tile (`tiles`: theirs).
 */
export const pillRoom = (x: number, others: readonly number[], tiles: readonly number[]): number =>
  Math.min(...others.filter((o) => o !== x).map((o) => Math.abs(o - x) - 2), ...tiles.map((t) => 2 * (Math.abs(t - x) - PAST_W / 2 - 2)), 60);
/** The room of the number at the end of a row that holds no more. */
const MORE_W = 19;
/** One part wide: an attacker is never drawn narrower than this to have room beside the others (at scale 1). */
const LEAST_ATTACKER = 26;
export const scales = (width: number, height: number) => ({ f: width >= WIDE ? 1.7 : 1, v: height < SHORT ? 0.84 : 1 });

/** The parts' widths: equal while you choose (a target must not move under the finger), then by what stands in them. */
function widths(o: StageInput, f: number): number[] {
  const n = o.parts.length;
  if (!n) return [];
  if (o.wide !== undefined) return o.parts.map((p) => (p.seat === o.wide ? o.width : 0));
  if (o.kind !== 'attack' || !o.sent || n < 2) return o.parts.map(() => o.width / n);
  const wt = o.parts.map((p) => 0.9 + p.groups.reduce((t, g) => t + g.fights.reduce((s, x) => s + Math.max(1, x.blockers.length * 0.8) + (x.blockers.length && x.past ? 0.9 : 0), 0), 0));
  const min = 86 * f, sum = wt.reduce((a, b) => a + b, 0);
  const dw = wt.map((x) => (o.width * x) / sum);
  const small = dw.filter((x) => x < min).length, big = dw.filter((x) => x >= min).reduce((a, b) => a + b, 0);
  return big ? dw.map((x) => (x < min ? min : (x * (o.width - small * min)) / big)) : o.parts.map(() => o.width / n);
}

export function stageLayout(o: StageInput): StageLayout {
  const { f, v } = scales(o.width, o.height);
  const near = o.line, lane = o.fold ? FOLD_H : LANE_ROWS[o.two ? 1 : 0] * v * f, far = near - lane;
  const dw = widths(o, f), dx = dw.map((_, i) => (o.wide !== undefined ? (dw[i] ? 0 : o.width) : dw.slice(0, i).reduce((a, b) => a + b, 0)));
  /** Out of sight while another part is wide. */
  const waits = (p: StagePart) => o.wide !== undefined && p.seat !== o.wide;
  const aw = 40 * f * v, ah = aw * CARD_TALL, nearY = near - 10 * v - ah;
  const bw = 34 * f * v, bh = bw * CARD_TALL, farY = far + 32 * v;
  const spots = new Map<string, Spot>(), columns = new Map<string, Column>(), totals: StageLayout['totals'] = new Map(), asides: StageLayout['asides'] = new Map();
  const wide = o.width >= WIDE, more: StageLayout['more'] = [];

  /** A wide part with more fights than fit at full size: its cards are smaller, so none covers the next one's numbers. */
  const roomy = (p: StagePart, full: number) => {
    const fights = p.groups.flatMap((g) => g.fights);
    const need = (k: number) => fights.reduce((t, q) => t + Math.max(aw * k, q.blockers.length * (bw * k * (q.blockers.length > 1 ? 0.86 : 1) + 3) - 3 + (q.blockers.length && q.past ? PAST_W + 14 : 0)), 0) + (fights.length - 1);
    let k = 1;
    if (o.wide !== undefined && fights.length > 1 && need(1) + 5 * (fights.length - 1) > full) while (aw * k > LEAST_ATTACKER * f * v && need(k) > full) k -= 0.01;
    return { aw: aw * k, bw: bw * k };
  };

  // Their creatures, as large as fits between the name and the lane: smaller pictures before a row runs into it.
  const top = wide ? 62 * f : 60, room = far - top - 15;
  o.parts.forEach((p, j) => {
    if (waits(p)) return;
    const least = wide ? LEAST_PICTURE_WIDE : LEAST_PICTURE;
    let cw = (o.wide !== undefined ? 38 : o.two ? 22 : 28) * f * v, per = 1, fits = false;
    for (; cw >= least; cw -= 1) {
      per = Math.max(1, Math.floor((dw[j] - 14 + 5) / (cw + 5)));
      if (Math.ceil(p.pictures.length / per) * (cw * CARD_TALL + 5) <= room) { fits = true; break; }
    }
    let step = cw + 5, lastStep = step, shown = p.pictures.length;
    if (!fits) {
      // Too many: they overlap, at least half of each in sight, and those past that are a number at the end of the row.
      // (A table too low even for one row of the least size: as high as the room is.)
      cw = Math.max(8, Math.min(least, room / CARD_TALL));
      const rows = Math.max(1, Math.floor(room / (cw * CARD_TALL + 5))), free = dw[j] - 14 - cw;
      const holds = (w: number) => Math.max(1, Math.floor(w / (cw / 2)) + 1), stepIn = (w: number, k: number) => (k > 1 ? Math.min(cw + 5, w / (k - 1)) : cw + 5);
      per = Math.ceil(shown / rows);
      if (per > holds(free)) {
        per = holds(free);
        const inLast = holds(free - MORE_W);
        shown = (rows - 1) * per + inLast;
        lastStep = stepIn(free - MORE_W, inLast);
      }
      step = stepIn(free, per);
      if (shown === p.pictures.length) lastStep = step;
    }
    const left = p.pictures.length - shown, lastRow = Math.ceil(shown / per) - 1;
    p.pictures.forEach((id, i) => {
      // (Those not shown wait, unseen, where the last one lies.)
      const at = Math.min(i, shown - 1), r = Math.floor(at / per), nr = Math.min(per, shown - r * per), c = at - r * per, by = r === lastRow ? lastStep : step;
      const wide = cw + (nr - 1) * by + (left && r === lastRow ? MORE_W : 0), x = dx[j] + dw[j] / 2 - wide / 2 + c * by, y = top + r * (cw * CARD_TALL + 5);
      spots.set(id, { x, y, w: cw, z: 1 });
      if (left && i === shown) more.push({ seat: p.seat, ids: p.pictures.slice(shown), x: x + cw + MORE_W / 2 + 1, y: y + (cw * CARD_TALL) / 2 });
    });
  });

  if (o.kind !== 'defend') o.parts.forEach((p, j) => {
    if (waits(p)) return;
    const { aw, bw } = roomy(p, dw[j] - 8), ah = aw * CARD_TALL, bh = bw * CARD_TALL, nearY = near - 10 * v - ah;
    // Each fight is a column as wide as what stands in it; a part too full closes its columns up from the left.
    const fights = p.groups.flatMap((g) => g.fights), k = fights.length;
    const wOf = (x: StageFight) => (o.kind === 'attack' && x.blockers.length > 1 ? bw * 0.86 : bw);
    const tile = (x: StageFight) => (x.blockers.length && x.past ? PAST_W + 2 : 0);
    const cols = fights.map((x) => Math.max(aw, x.blockers.length * (wOf(x) + 3) - 3 + tile(x)));
    // From one fight to the next: a tile (it reaches 2 past its column) keeps 10 clear of the next fight's card and its number, or it
    // reads as part of that one; the others close up first.
    const steps = fights.slice(0, -1).map((q, i) => cols[i] + (tile(q) ? 18 : 6)), last = cols[k - 1] ?? 0;
    const all = steps.reduce((a, b) => a + b, 0), kept = steps.reduce((a, b, i) => a + (tile(fights[i]) ? b : 0), 0);
    const need = all + last, full = dw[j] - 8, room = full - last;
    const loose = need <= full ? 1 : all > kept ? (room - kept) / (all - kept) : 0;
    // (Not enough even so: all of them close up alike.)
    const stepOf = (i: number) => steps[i] * (loose < 0.4 ? room / all : tile(fights[i]) ? 1 : loose);
    let x = dx[j] + dw[j] / 2 - Math.min(need, full) / 2;
    fights.forEach((q, i) => {
      const w = wOf(q), all = q.blockers.length * (w + 3) - 3, mid = x + (cols[i] - tile(q)) / 2;
      spots.set(q.key, { x: mid - aw / 2, y: nearY, w: aw, z: 5 + i });
      q.blockers.forEach((b, n) => spots.set(b, { x: mid - all / 2 + n * (w + 3), y: farY, w, z: 6 }));
      columns.set(q.key, { x: mid, place: farY + bh * 0.3, placeW: bw, word: nearY + ah + 2, number: farY + bh + 4, past: mid + all / 2 + 4 + PAST_W / 2, pastTop: farY + bh * 0.1, near: nearY, far: farY });
      if (i < k - 1) x += stepOf(i);
    });
    const y = far + 13 * v;
    if (p.groups.length < 2) totals.set(p.groups[0]?.key ?? `p${p.seat}`, { x: dx[j] + dw[j] / 2, y });
    else for (const g of p.groups) {
      // (A player and their planeswalker: each total over its own.)
      const xs = g.fights.map((q) => columns.get(q.key)!.x);
      if (xs.length) totals.set(g.key, { x: (Math.min(...xs) + Math.max(...xs)) / 2, y });
    }
  });
  else {
    const foes = o.foes ?? [], k = foes.length, others = o.others ?? [];
    const width = o.width - 24 - (others.length ? 62 * f : 0), step = k > 1 ? Math.min(aw + 30 * f, (width - aw) / (k - 1)) : 0;
    const x0 = 12 + (width - (aw + (k - 1) * step)) / 2;
    foes.forEach((q, i) => {
      const x = x0 + i * step, mid = x + aw / 2, n = q.blockers.length;
      spots.set(q.key, { x, y: farY, w: aw, z: 5 });
      const w = n > 1 ? bw * 0.9 : bw * 1.06, y = near - 10 * v - w * CARD_TALL;
      q.blockers.forEach((b, m) => spots.set(b, { x: mid - (n * w + (n - 1) * 3) / 2 + m * (w + 3), y, w, z: 6 }));
      columns.set(q.key, { x: mid, place: near - 10 * v - bw * 1.06 * CARD_TALL, placeW: bw * 1.06, word: farY + ah + 2, number: y + w * CARD_TALL + 4, past: mid, pastTop: y, near: near - 10 * v - bw * 1.06 * CARD_TALL, far: farY });
    });
    totals.set('you', { x: 12 + width / 2, y: far + 13 * v });
    others.forEach((a, i) => {
      const y = farY + 4 + i * 54 * f * v;
      a.ids.forEach((id, n) => spots.set(id, { x: o.width - 50 * f + n * Math.min(8, 16 / a.ids.length), y, w: 26 * f * v, z: 4 }));
      asides.set(a.key, { x: o.width - 37 * f, y: y - 4 + 44 * f * v });
    });
  }
  return {
    geo: { fold: !!o.fold, f, v, far, near, lane, dx, dw, attacker: aw, blocker: bw }, spots, more, columns, totals, asides,
    names: o.wide === undefined ? [] : [null, ...o.parts.map((p) => p.seat)].map((seat, i, all) => {
      const own = o.all ?? (o.width - 24) / all.length, each = (o.width - 24 - own) / (all.length - 1);
      return { seat, x: 12 + (i ? own + each * (i - 0.5) : own / 2), y: wide ? 28 * f : 31, width: i ? each : own };
    }),
    doors: o.wide !== undefined ? [] : o.parts.map((p, j) => ({ seat: p.seat, x: dx[j] + dw[j] / 2, y: wide ? 28 * f : 29, width: dw[j] })),
    track: { x: o.width / 2, y: far - 10 }, note: { x: o.width / 2, y: (far + near) / 2 - 18 },
  };
}

/** Which part of the far half is under this x. */
export function partAt(dx: readonly number[], x: number): number {
  // (One part wide: the others lie past the edge.)
  const only = dx.indexOf(0);
  if (only > 0) return only;
  let i = dx.length - 1;
  while (i > 0 && x < dx[i]) i--;
  return i;
}
/** The fight whose column is nearest this x (a line let go in the lane). */
export function fightAt(columns: ReadonlyMap<string, Column>, x: number): string | null {
  let best: string | null = null, d = Infinity;
  for (const [k, c] of columns) if (Math.abs(c.x - x) < d) { d = Math.abs(c.x - x); best = k; }
  return best;
}
