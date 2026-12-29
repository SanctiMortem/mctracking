/**
 * Where a card is drawn while the combat lane is open: its copy in the lane, or its small picture above it. The lane is
 * the only one that knows (which side is wide, whether it is folded), so whoever asks "where is this card now" asks here
 * first and the boards after (GoldfishTable `places`): the live show, what is carried by a finger.
 */
import { CARD_RATIO } from './BoardCard';
import type { StageLayout } from './stageLayout';
import type { StageCardInfo, StageModel } from './stageModel';
import type { Box } from './tableLayout';

export interface LaneView {
  /** Null: it does not stand in the lane, nor as a picture over it. */
  card: (iid: string) => Box | null;
  /** From where to where the side it stands in goes (the whole width where the lane is one). */
  side: (iid: string) => { x: number; width: number };
  /** An opponent's side of it: their board is out of sight meanwhile. */
  board: (seat: number) => Box | null;
  /** Its top edge. */
  top: number;
  /** Every card in sight in it. */
  all: () => Box[];
}

/** The top of a side: under the names. */
export const SIDE_TOP = 30;

const infoOf = (m: StageModel, iid: string): StageCardInfo | undefined => {
  // (Or the key of one: a blocker of two stands twice.)
  const own = m.cards.get(iid), all = [...(own ? [own] : []), ...[...m.cards.values()].filter((c) => c.iids.includes(iid))];
  return all.find((c) => c.role !== 'picture') ?? all[0];
};
/** In whose part of the lane it stands (null: it doesn't, or the lane is one). */
export function seatOfCard(m: StageModel, iid: string): number | null {
  const key = infoOf(m, iid)?.key;
  if (key === undefined) return null;
  return m.input.parts.find((p) => p.pictures.includes(key) || p.groups.some((g) => g.fights.some((f) => f.key === key || f.blockers.includes(key))))?.seat ?? null;
}

/** `opened`: the lane with nobody's side wide. What waits out of sight is where it comes back to. Null: closed, or folded (whoever fights is at home). */
export function laneView(model: StageModel | null, layout: StageLayout | null, opened: StageLayout | null): LaneView | null {
  if (!model || !layout || layout.geo.fold) return null;
  const unseen = new Set(layout.more.flatMap((q) => q.ids));
  const boxOf = (s: { x: number; y: number; w: number } | undefined): Box | null => (s ? { x: s.x, y: s.y, width: s.w, height: s.w * CARD_RATIO } : null);
  const board = (seat: number): Box | null => {
    const i = model.input.parts.findIndex((p) => p.seat === seat), { geo } = i >= 0 && !layout.geo.dw[i] && opened ? opened : layout;
    return i < 0 ? null : { x: geo.dx[i], y: SIDE_TOP, width: geo.dw[i], height: Math.max(1, geo.far - 14 - SIDE_TOP) };
  };
  return {
    card: (iid) => { const key = infoOf(model, iid)?.key; return key === undefined ? null : boxOf(layout.spots.get(key) ?? opened?.spots.get(key)); },
    side: (iid) => { const seat = seatOfCard(model, iid), b = seat === null || model.kind === 'defend' ? null : board(seat); return b ? { x: b.x, width: b.width } : { x: 0, width: layout.track.x * 2 }; },
    board,
    top: layout.geo.far,
    all: () => [...model.cards.keys()].flatMap((key) => { const b = unseen.has(key) ? null : boxOf(layout.spots.get(key)); return b ? [b] : []; }),
  };
}

/** Its place, moved sideways just clear of the cards that closed up into it since (within `side`): a little if that is enough, and not at all if nothing lies there. */
export function clearOf(box: Box, others: readonly Box[], side: { x: number; width: number }): Box {
  const near = others.filter((o) => o.y < box.y + box.height && o.y + o.height > box.y);
  const over = (x: number) => near.reduce((n, o) => n + (Math.max(0, Math.min(x + box.width, o.x + o.width) - Math.max(x, o.x)) * Math.max(0, Math.min(box.y + box.height, o.y + o.height) - Math.max(box.y, o.y))) / (box.width * box.height), 0);
  const cost = (x: number) => over(x) * 200 + Math.abs(x - box.x);
  const places = [box.x, ...near.flatMap((o) => [o.x - box.width - 3, o.x + o.width + 3])].filter((x) => x === box.x || (x >= side.x + 2 && x + box.width <= side.x + side.width - 2));
  const x = places.reduce((best, v) => (cost(v) < cost(best) ? v : best));
  return x === box.x ? box : { ...box, x };
}
