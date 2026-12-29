/**
 * Whether the lane has room to divide damage in: identical blockers, one card with a count until then, stand one by one,
 * each with its number (laneModel.ts `apart`). Too many for the width, or too close for a finger: the question's own list
 * asks instead (DivideBody), where each has a row. Pure: the lane's own model and layout, worked out once per question.
 */
import type { TableState } from '@/game';
import type { RulesSnapshot } from '@/rules/engine/live';

import type { DivideAsk } from './damageAsk';
import { PAST_W, stageLayout } from './stageLayout';
import { stageModel } from './stageModel';

/** The least from the middle of one number to the next, for a finger. (Two blockers of one attacker stand 27 apart on the lowest phone.) */
const LEAST = 24;

export function roomToDivide(state: TableState, snap: RulesSnapshot, ask: DivideAsk, width: number, height: number): boolean {
  const apart = new Set(ask.rows.flatMap((r) => (r.iid ? [r.iid] : [])));
  const look = { pick: { ask: null, active: false, pairs: new Map(), sent: false, follows: false }, damage: () => 0, tramples: (iid: string) => ask.rows.some((r) => r.iid === iid && r.parts.some((x) => x.past)) };
  // (Nothing piled among them: as it always stood.)
  const piled = [...stageModel(state, snap, look).fights.values()].some((f) => apart.has(f.attacker.key) && f.blockers.some((b) => b.iids.length > 1));
  if (!piled) return true;
  const m = stageModel(state, snap, { ...look, apart }), at = stageLayout({ ...m.input, width, height, line: height / 2 });
  const xs: number[] = [];
  for (const f of m.fights.values()) if (apart.has(f.attacker.key)) for (const b of f.blockers) {
    const s = at.spots.get(b.key);
    if (!s || s.x < 0 || s.x + s.w > width) return false;
    xs.push(s.x + s.w / 2);
  }
  xs.sort((a, b) => a - b);
  // (And the tile for what goes past them, on the screen too.)
  return xs.every((x, i) => !i || x - xs[i - 1] >= LEAST) && [...m.fights.values()].every((f) => { const c = at.columns.get(f.attacker.key); return !c || !f.blockers.length || !look.tramples(f.attacker.key) || c.past + PAST_W / 2 <= width; });
}
