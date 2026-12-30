/**
 * Where the arrows of a blow lie, and the frame around each fight (docs/design/combat/ARROWS_CONTRACT.md, sections 1, 5
 * and "Seven answers"). Points of whatever they are drawn in. Pure; stageBlow.tsx and stageFrames.tsx draw them.
 */
import { CARD_RATIO } from './BoardCard';
import type { BeatPlan } from './blowPlan';
import type { StageLayout } from './stageLayout';
import type { Box } from './tableLayout';

/** An arrow at scale 1: how far inside the source's edge it begins, and inside the target's its tip ends; how far before the tip the head's drawing begins, and the shaft ends (0.4 behind the head's notch); how far each of a pair keeps to its own right. */
export const ARROW = { out: 3, into: 7, head: 8, tuck: 5.9, aside: 5, says: 0.56, walker: 0.25, under: 1, clear: 12, slant: 24 } as const;

export interface ArrowPath {
  /** Its start, its way (radians) and its length to the tip. */
  x: number; y: number; angle: number; length: number;
  /** The table's scale. */
  k: number;
  red: boolean;
  /** Said on it, and where. */
  n: number | null; nx: number; ny: number;
  /** The number's own scale, where its room is less than the arrow's. */
  s: number;
  /** Its shaft passes under the lane's cards. */
  under: boolean;
  /** Its shaft passes over the cards, under the step track and the skulls. */
  middle?: boolean;
  /** When it starts, in ms from the start of its beat. */
  at: number;
}
interface Point { x: number; y: number }

const mid = (b: Box): Point => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
/** Where the way from the middle of `b` towards `p` leaves it, this far inside its edge (less than nothing: outside). */
export function edge(b: Box, p: Point, inset = 0): Point {
  const c = mid(b), dx = p.x - c.x, dy = p.y - c.y;
  const k = Math.min(dx ? (b.width / 2 - inset) / Math.abs(dx) : Infinity, dy ? (b.height / 2 - inset) / Math.abs(dy) : Infinity, 1);
  return { x: c.x + dx * k, y: c.y + dy * k };
}

export function pathOf(from: Point, to: Point, o: { k: number; red: boolean; n: number | null; under?: boolean; at: number; pair?: boolean; says?: number }): ArrowPath {
  const dx = to.x - from.x, dy = to.y - from.y, length = Math.max(1, Math.hypot(dx, dy)), aside = o.pair ? ARROW.aside * o.k : 0;
  const says = o.says ?? ARROW.says, x = from.x - (dy / length) * aside, y = from.y + (dx / length) * aside;
  return { x, y, angle: Math.atan2(dy, dx), length, k: o.k, red: o.red, n: o.n, nx: x + dx * says, ny: y + dy * says, s: o.k, under: !!o.under, at: o.at };
}
/** From one card to another. */
export const between = (a: Box, b: Box, k: number): [Point, Point] => [edge(a, mid(b), ARROW.out * k), edge(b, mid(a), ARROW.into * k)];

/** What stands at the top of a player's part of the lane, name and life over the lands (CombatStage's `Door`), is this high at the phone's own letter size. The step track reaches this far into the lane (`track`). A number has this much height kept for it at scale 1 (its bead is 16), stands this clear of what is around it, and is never at a smaller scale than this (nine-point figures). */
const NAME_H = 28, TRACK_H = 10, SAID_H = 18, CLEAR = 2, LEAST = 0.9;

/** The arrows of this beat in the lane as it stands. One whose card has no place is left out (its result still shows). */
export function laneArrows(plan: BeatPlan, l: StageLayout, /** How much larger than drawn its words are. */ letters = 1): ArrowPath[] {
  const k = l.geo.f, hidden = new Set(l.more.flatMap((x) => x.ids));
  const box = (key: string | null): Box | null => { const s = key && !hidden.has(key) ? l.spots.get(key) : undefined; return s ? { x: s.x, y: s.y, width: s.w, height: s.w * CARD_RATIO } : null; };
  /** Under a player's name in their part, or for yourself the gold line: at this x. */
  const player = (seat: number, x: number | null): Point | null => {
    const i = l.doors.findIndex((d) => d.seat === seat), d = l.doors[i];
    if (!d) return seat === 0 ? { x: x ?? l.totals.get('you')?.x ?? l.track.x, y: l.geo.near } : null;
    const room = ARROW.clear * k, half = Math.max(0, d.width / 2 - room);
    return { x: x === null ? d.x : Math.max(d.x - half, Math.min(d.x + half, x)), y: d.y + NAME_H * letters + ARROW.under };
  };
  /** An arrow never slants across another player's part: with the name too far to the side it goes straight up, to the lane's top line. */
  const reach = (from: Point, to: Point): Point => (to.y < from.y && Math.abs(to.x - from.x) > ARROW.slant * k ? { x: from.x, y: l.geo.far } : to);
  // The number of an arrow to a player: in the gap between the step track and the lane's top row.
  const row = Math.min(...[...l.columns.values()].map((c) => c.far), l.geo.far + 32 * l.geo.v), top = l.geo.far + TRACK_H, gap = row - top;
  const s = Math.max(LEAST, Math.min(k, (gap - 2 * CLEAR) / SAID_H)), sayY = top + gap / 2;
  /** (Where its way does not pass there, it stays on the shaft as any other.) */
  const said = (p: ArrowPath): ArrowPath => { const dy = Math.sin(p.angle) * p.length, at = (sayY - p.y) / dy; return at > 0 && at < 1 ? { ...p, nx: p.x + Math.cos(p.angle) * p.length * at, ny: sayY, s } : p; };
  return plan.arrows.flatMap((a, i) => {
    const o = { k, red: a.red, n: a.says ? a.n : null, at: i * plan.step };
    if (a.crowd) {
      // (It leaves from where the lane's total stood, which is gone by now: its sum takes that place. Those small ones at the lane's edge have their total under them: it leaves from them.)
      const key = `p${a.seat}`, edgeOf = l.asides.get(key), at = l.totals.get(key) ?? edgeOf ?? (a.seat === 0 ? l.totals.get('you') : undefined), aim = player(a.seat!, null);
      if (!at || !aim) return [];
      const foot = { x: at.x, y: edgeOf ? Math.min(...a.crowd.flatMap((c) => box(c)?.y ?? [])) : sayY }, to = reach(foot, aim);
      if (edgeOf) return Number.isFinite(foot.y) ? [said({ ...pathOf(foot, to, o), middle: true })] : [];
      const far = Math.hypot(to.x - foot.x, to.y - foot.y) || 1, room = Math.min(1, ((SAID_H / 2) * s + CLEAR) / far);
      return [{ ...pathOf({ x: foot.x + (to.x - foot.x) * room, y: foot.y + (to.y - foot.y) * room }, to, o), nx: foot.x, ny: foot.y, s, middle: true }];
    }
    const from = box(a.from), aimed = box(a.to);
    if (!from) return [];
    // (Those to a planeswalker, a card with a seat, meet at it: their numbers stand near the attackers, where the shafts are apart.)
    if (aimed) return [pathOf(...between(from, aimed, k), { ...o, pair: a.pair, ...(a.seat !== undefined ? { says: ARROW.walker } : {}) })];
    const aim = a.seat === undefined ? null : player(a.seat, mid(from).x), to = aim && reach(mid(from), aim);
    return to ? [said(pathOf(edge(from, to, ARROW.out * k), to, { ...o, under: true }))] : [];
  });
}

export interface Frame { key: string; x: number; y: number; width: number; height: number }
const PAD = 4, APART = 2, INSIDE = 2;
/**
 * Around each fight that is blocked: the attacker and all in front of it, with room around. Two fights side by side keep
 * theirs 2 apart; where the lane is so full that their cards themselves are nearer than that, each ends in the middle
 * between them (under the cards, where they lie over each other).
 */
export function framesOf(fights: readonly { key: string; blockers: readonly string[] }[], l: StageLayout): Frame[] {
  const k = l.geo.f, all = fights.flatMap((f) => {
    const spots = [f.key, ...f.blockers].flatMap((x) => l.spots.get(x) ?? []);
    if (!spots.length || !l.spots.has(f.key)) return [];
    const x0 = Math.min(...spots.map((s) => s.x)), x1 = Math.max(...spots.map((s) => s.x + s.w)), y0 = Math.min(...spots.map((s) => s.y)), y1 = Math.max(...spots.map((s) => s.y + s.w * CARD_RATIO));
    return [{ key: f.key, on: f.blockers.some((b) => l.spots.has(b)), x0, x1, y0, y1 }];
  }).filter((f) => f.on).sort((a, b) => a.x0 + a.x1 - b.x0 - b.x1);
  const gap = (i: number) => (all[i] && all[i + 1] ? all[i + 1].x0 - all[i].x1 : Infinity);
  const pad = all.map((_, i) => Math.max(1, Math.min(PAD * k, (Math.min(gap(i - 1), gap(i)) - APART) / 2)));
  return all.map((f, i) => {
    const between = (a: number) => (all[a].x1 + all[a + 1].x0) / 2;
    const x0 = i && gap(i - 1) < pad[i - 1] + pad[i] + APART ? between(i - 1) + APART / 2 : f.x0 - pad[i];
    const x1 = i < all.length - 1 && gap(i) < pad[i] + pad[i + 1] + APART ? between(i) - APART / 2 : f.x1 + pad[i];
    const left = Math.max(INSIDE, x0), right = Math.min(l.track.x * 2 - INSIDE, x1);
    return { key: f.key, x: left, y: f.y0 - pad[i], width: Math.max(1, right - left), height: f.y1 - f.y0 + 2 * pad[i] };
  });
}
