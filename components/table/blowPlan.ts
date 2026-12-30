/**
 * The damage of one beat as arrows in order (docs/design/combat/ARROWS_CONTRACT.md, "C · In order"): which arrows there
 * are, one after another, when each lands, and what waits for it: a card shows what became of it, a life counts down, as
 * the last arrow aimed at it lands. Pure; where they lie is stageArrows.ts.
 */
import type { TableState } from '@/game';

import type { Beat, Stroke } from './combatBlow';
import { BLOW_LINES, COMBAT_TIMES } from './combatTimes';
import type { StageCardInfo, StageModel } from './stageModel';

const SEAT = 0;

export interface PlannedArrow {
  key: string;
  /** The card of the lane it leaves; null: many attackers at one player share it. */
  from: string | null;
  /** The attackers it stands for. */
  crowd?: string[];
  /** The card it is aimed at; null: the player `seat`. A planeswalker out of sight: `seat` is whose it is. */
  to: string | null;
  seat?: number;
  n: number;
  /** At you or yours. */
  red: boolean;
  /** Its number is said. */
  says: boolean;
  /** Another one comes the other way: each a little to its own right. */
  pair: boolean;
}
export interface BeatPlan {
  arrows: PlannedArrow[];
  step: number;
  /** After how many landed arrows each creature shows what became of it. One that is not here: with the last. */
  cards: ReadonlyMap<string, number>;
  /** By player: what each landing takes off their life (its place among the arrows, from 1). */
  lives: ReadonlyMap<number, { at: number; n: number }[]>;
}

/** One starts this long after the one before. Before another beat the last must land within 800 ms. */
export const stepOf = (n: number, last: boolean): number => (last || n <= 6 ? COMBAT_TIMES.arrowStep : n === 7 ? 100 : 85);
/** When the arrow at this place lands, from the start of its beat. */
export const landsAt = (i: number, step: number): number => i * step + COMBAT_TIMES.arrow;

/** The card a creature stands as; one that blocks two stands in front of each. */
function cardOf(cards: readonly StageCardInfo[], iid: string, by: string): StageCardInfo | undefined {
  const all = cards.filter((c) => c.iids.includes(iid));
  return all.find((c) => c.of !== undefined && cards.some((x) => x.key === c.of && x.iids.includes(by))) ?? all.find((c) => c.role !== 'picture') ?? all[0];
}

type Hit = PlannedArrow & { attack: boolean; rank: number; iids: Set<string>; sources: Set<string> };

export function planOf(beat: Beat, model: StageModel, before: TableState, last: boolean): BeatPlan {
  const cards = [...model.cards.values()];
  // Attackers as they stand from left to right, each with its blockers from left to right.
  const fights = [...model.input.parts.flatMap((p) => p.groups.flatMap((g) => g.fights)), ...(model.input.foes ?? [])];
  const place = new Map<string, number>();
  for (const f of fights) for (const k of [f.key, ...f.blockers]) place.set(k, place.size);
  const at = (key: string | null | undefined) => (key ? place.get(key) ?? 1e3 : 1e3);
  const mine = (iid: string) => before.cards[iid]?.controller === SEAT;

  // What one card deals to one target is one arrow, with the sum.
  const hits = new Map<string, Hit>();
  const put = (s: Stroke) => {
    const from = cardOf(cards, s.from, s.to), aimed = s.seat === undefined ? cardOf(cards, s.to, s.from) : undefined;
    if (!from) return;
    const seat = s.seat ?? (s.planeswalker ? before.cards[s.to]?.controller : undefined);
    if (!aimed && seat === undefined) return;
    const to = aimed?.key ?? null, key = `${from.key}>${to ?? `p${seat}`}`, had = hits.get(key);
    const red = s.seat !== undefined ? s.seat === SEAT : mine(s.to);
    if (had) { had.n += s.n; had.iids.add(s.to); had.sources.add(s.from); return; }
    hits.set(key, {
      key, from: from.key, to, ...(seat !== undefined ? { seat } : {}), n: s.n, red, pair: false, attack: s.attack, iids: new Set([s.to]), sources: new Set([s.from]),
      says: s.seat !== undefined || !!s.planeswalker || (aimed?.iids.length ?? 1) > 1,
      // (Its own blockers first, then what it does to the player.)
      rank: s.attack ? at(from.key) * 1e3 + (aimed?.of ? at(to) : 999) : 1e7 + at(from.key),
    });
  };
  beat.strokes.forEach(put);
  let list = [...hits.values()];
  for (const h of list) {
    if (h.attack && h.to && h.seat === undefined && list.filter((x) => x.attack && x.from === h.from && x.to && x.seat === undefined).length > 1) h.says = true;
    h.pair = !!h.to && list.some((x) => x.from === h.to && x.to === h.from);
  }
  // More than three attackers at one player: one arrow for all of them, before the others.
  for (const seat of new Set(list.flatMap((h) => (h.attack && !h.to && beat.strokes.some((s) => s.seat === h.seat) ? [h.seat!] : [])))) {
    const all = list.filter((h) => h.attack && !h.to && h.seat === seat && [...h.iids].some((x) => x === `p${seat}`));
    if (all.reduce((n, h) => n + h.sources.size, 0) <= 3) continue;
    const one: Hit = { ...all[0], key: `all>p${seat}`, from: null, crowd: all.map((h) => h.from!), n: all.reduce((n, h) => n + h.n, 0), rank: -1e3 + model.input.parts.findIndex((p) => p.seat === seat), sources: new Set(all.flatMap((h) => [...h.sources])), iids: new Set([`p${seat}`]) };
    list = [...list.filter((h) => !all.includes(h)), one];
  }
  list.sort((a, b) => a.rank - b.rank);
  // The largest stay; between equals the attacking side's, then from left to right (the order they are in).
  const kept = new Set([...list].sort((a, b) => b.n - a.n).slice(0, BLOW_LINES)), shown = list.filter((h) => kept.has(h));

  const seen = new Map<string, number>(), lives = new Map<number, { at: number; n: number }[]>();
  // (A hit with no arrow, or a creature nobody aimed at: with the last.)
  for (const h of list) {
    const k = shown.indexOf(h), i = k < 0 ? shown.length : k + 1;
    for (const x of h.iids) {
      if (x === `p${h.seat}`) lives.set(h.seat!, [...(lives.get(h.seat!) ?? []), { at: i, n: h.n }]);
      else seen.set(x, Math.max(seen.get(x) ?? 0, i));
    }
  }
  return { arrows: shown.map(({ attack: _a, rank: _r, iids: _i, sources: _s, ...a }) => a), step: stepOf(shown.length, last), cards: seen, lives };
}
