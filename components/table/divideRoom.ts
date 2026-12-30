/**
 * Whether the lane has room to divide damage in: identical blockers, one card with a count until then, stand one by one,
 * each with its number (laneModel.ts `apart`). Too many for the width, too close for a finger, or into a part of the lane
 * that holds cards (another opponent's fights): the question's own list asks instead (DivideBody), where each has a row. Pure: the lane's own model and layout, worked out once per question.
 */
import type { TableState } from '@/game';
import type { RulesSnapshot } from '@/rules/engine/live';

import type { DivideAsk } from './damageAsk';
import { PAST_W, stageLayout } from './stageLayout';
import { type StageLook, stageModel } from './stageModel';

/** The least from the middle of one number to the next, for a finger. (Two blockers of one attacker stand 27 apart on the lowest phone.) */
const LEAST = 24;

export function roomToDivide(state: TableState, snap: RulesSnapshot, ask: DivideAsk, width: number, height: number): boolean {
  const apart = new Set(ask.rows.flatMap((r) => (r.iid ? [r.iid] : [])));
  return roomApart(state, snap, { pick: { ask: null, active: false, pairs: new Map(), sent: false, follows: false }, damage: () => 0, tramples: (iid: string) => ask.rows.some((r) => r.iid === iid && r.parts.some((x) => x.past)) }, apart, width, height);
}

/** Whether the blockers of these attackers can stand one by one here. */
export function roomApart(state: TableState, snap: RulesSnapshot, look: StageLook, apart: ReadonlySet<string>, width: number, height: number): boolean {
  // (Nothing piled among them: as it always stood.)
  const piled = [...stageModel(state, snap, look).fights.values()].some((f) => apart.has(f.attacker.key) && f.blockers.some((b) => b.iids.length > 1));
  if (!piled) return true;
  const m = stageModel(state, snap, { ...look, apart }), at = stageLayout({ ...m.input, width, height, line: height / 2 });
  const xs: number[] = [];
  // What each fight's blockers take of the lane's far row, the tile for what goes past them included.
  const rows = [...m.input.parts.map((p, part) => ({ part, fights: p.groups.flatMap((g) => g.fights) })), { part: -1, fights: m.input.foes ?? [] }].flatMap(({ part, fights }) => fights.map((f) => {
    const on = f.blockers.flatMap((b) => { const s = at.spots.get(b); return s ? [s] : []; }), c = at.columns.get(f.key);
    const ends = [...on.flatMap((s) => [s.x, s.x + s.w]), ...(c && f.past ? [c.past - PAST_W / 2, c.past + PAST_W / 2] : [])];
    if (apart.has(f.key)) xs.push(...on.map((s) => s.x + s.w / 2));
    return { part, mine: apart.has(f.key), left: Math.min(...ends), right: Math.max(...ends) };
  }));
  const over = (a: { left: number; right: number }, left: number, right: number) => a.left < right && a.right > left;
  for (const r of rows) {
    if (!r.mine || r.right < r.left) continue;
    if (r.left < 0 || r.right > width) return false;
    // Out of its own part only where the lane is empty: never into a part somebody is fought in, nor over another fight of its own.
    if (m.input.parts.some((p, i) => i !== r.part && p.groups.some((g) => g.fights.length) && over(r, at.geo.dx[i], at.geo.dx[i] + at.geo.dw[i]))) return false;
    if (rows.some((o) => o !== r && o.part === r.part && o.right > o.left && over(r, o.left, o.right))) return false;
  }
  xs.sort((a, b) => a - b);
  return xs.every((x, i) => !i || x - xs[i - 1] >= LEAST);
}
