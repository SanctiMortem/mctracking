/**
 * Dividing combat damage on the lane instead of in a sheet (docs/design/combat step 6; Gabo's pick, direction A's
 * "tap who should get one more"). Pure: what the open question asks, as rows the lane can draw under its attackers,
 * a tap's effect on a row, whether a row may be sent, and the answer in the shape the engine wants.
 *
 * Works with today's question (one creature at a time: `total`, `parts`, `preset`) and with the engine session's
 * "all at once" (`all`: one entry per creature of the player, answered by number[][]): a row per entry either way.
 * Nothing here decides the rules: the parts, the lethal amounts and the first division are the engine's.
 */
import type { SeatId, TableState } from '@/game';
import { damagePlan } from '@/rules/engine/combat';
import type { RulesSnapshot } from '@/rules/engine/live';
import type { BehaviourOf } from '@/rules/engine/run';
import type { Question } from '@/rules/stack/resolve';

export interface DividePart { id: string; label: string; /** What kills it, on every creature part, trample or not (it can be 0: others already kill it). Only a trampler MUST give it first (`row.trample`). */ need?: number; /** Past the blockers: the player or planeswalker it attacks. */ past?: boolean }
/** One creature's damage to divide. `iid`: the creature dealing it, when it can be told (the lane draws the row under it). */
export interface DivideRow { iid: string | null; name: string; total: number; parts: DividePart[]; preset: number[]; trample: boolean; /** Why what was sent wasn't allowed. */ problem?: string }
export interface DivideAsk { key: string; rows: DivideRow[]; /** The engine asks for all rows in one answer. */ together: boolean }

type Divide = Extract<Question, { kind: 'divide' }> & { all?: { iid: string; name: string; total: number; parts: DividePart[]; preset: number[]; trample?: true; problem?: string; was?: number[] }[] };
const DAMAGE = new Set(['divideDamage', 'divideTrample', 'divideFree']);

/** The combat damage this seat is asked to divide now; null: not that kind of question (a pile to split, a spell's division). */
export function readDivide(state: TableState, snap: RulesSnapshot, behaviourOf: BehaviourOf | undefined, seat: SeatId = 0): DivideAsk | null {
  const p = snap.pending;
  const q = p?.seat === seat ? (snap.private[String(seat)]?.question as Divide | undefined) : undefined;
  if (!p || p.kind !== 'combat' || q?.kind !== 'divide' || q.split || !DAMAGE.has(p.ask?.key ?? '')) return null;
  const key = `${state.turn}|${p.answers?.length ?? 0}|${q.text}`;
  if (q.all?.length) return { key, together: true, rows: q.all.map((r) => ({ iid: r.iid, name: r.name, total: r.total, parts: r.parts, preset: r.was ?? r.preset, trample: !!r.trample, ...(r.problem ? { problem: r.problem } : {}) })) };
  // One creature, not named by its id: the first of this seat's undivided choices that has exactly these parts.
  let iid: string | null = null;
  try {
    const ids = q.parts.map((x) => x.id).join();
    iid = (behaviourOf ? damagePlan({ table: state, overlay: snap.overlay }, behaviourOf).choices : []).find((c) => c.seat === seat && c.power === q.total && c.options.map((to) => ('seat' in to ? `p${to.seat}` : to.iid)).join() === ids)?.iid ?? null;
  } catch { /* drawn without its creature: the bar still names it */ }
  const name = String((p.ask?.p as { card?: string } | undefined)?.card ?? '');
  return { key, together: false, rows: [{ iid, name, total: q.total, parts: q.parts, preset: q.preset, trample: p.ask?.key === 'divideTrample' }] };
}

/**
 * One more for part `k`: taken from what lies past the blockers first, then from the part with the most over what
 * kills it, then from the largest. Unchanged when there is nothing to take. A point not given to anybody goes first.
 */
export function oneMore(row: DivideRow, amounts: readonly number[], k: number): number[] {
  // A point given to nobody yet (the sheet was left half done): it goes here, nothing is taken.
  if (amounts.reduce((x, y) => x + y, 0) < row.total) return amounts.map((n, i) => (i === k ? n + 1 : n));
  const over = (i: number) => amounts[i] - (row.parts[i].need ?? 0);
  const from = amounts.map((n, i) => i).filter((i) => i !== k && amounts[i] > 0)
    .sort((a, b) => Number(!!row.parts[b].past) - Number(!!row.parts[a].past) || over(b) - over(a) || amounts[b] - amounts[a])[0];
  if (from === undefined) return [...amounts];
  return amounts.map((n, i) => (i === k ? n + 1 : i === from ? n - 1 : n));
}

/** Why this row can't be sent as it stands, in the lane's few words; null: it can. (The engine still judges it.) */
export function rowProblem(row: DivideRow, amounts: readonly number[]): 'sum' | 'lethal' | null {
  if (amounts.length !== row.parts.length || amounts.reduce((a, b) => a + b, 0) !== row.total || amounts.some((n) => n < 0)) return 'sum';
  // Trample: nothing goes past until each blocker has what kills it (702.19b).
  if (row.trample && row.parts.some((x, i) => x.past && amounts[i] > 0) && row.parts.some((x, i) => x.need !== undefined && amounts[i] < x.need)) return 'lethal';
  return null;
}

/** The answer: one row of numbers per creature when the engine asks for all, else the one row. */
export const divideAnswer = (ask: DivideAsk, amounts: readonly (readonly number[])[]): number[] | number[][] => (ask.together ? amounts.map((r) => [...r]) : [...amounts[0]]);
