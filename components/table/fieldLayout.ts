/**
 * Virtual table — where each card is DRAWN on its mat (Gabo, 2026-12-24: cards "too small and too far apart",
 * "lands from creatures are too far", land stacks "should go downwards, not sideways").
 *
 * A card's saved position (game/layout.ts, the same on every phone and the server) says which line it is on and
 * its order along it, no longer the exact spot: this phone packs what is there for its own screen.
 *  - Three bands, creatures / other permanents / lands (land side toward the player); an empty band takes no room.
 *  - A long band wraps into lines. How many cards a line holds is picked so the cards come out as large as the
 *    screen allows (`view`): about five across on a phone held upright, more on a wide screen.
 *  - Copies of the same land are one pile, fanned downward with each title showing, a count on it; its tapped
 *    copies lie turned in a second pile right beside it, so the next untapped one is always on top.
 *  - Creatures grow away from the middle of the mat and everything else toward the player, so a new land
 *    doesn't move the creatures.
 *
 * Pure: same table and view, same picture.
 */
import { creatureNow } from './creatureNow';
import type { PtEngine } from './pt';
import { CARD_WIDTH, ROWS, STACK_MAX, STACK_OFFSET, type SeatId, type TableState } from '@/game';
import { isLand } from '@/game/layout';
import { tokenApart, tokenGroups } from '@/game/tokenGroups';

import { attachmentsByHost, drawnWithHost } from './attachments';
import type { Box, MatRect } from './tableLayout';
import { CARD_H, CARD_W } from './tableSizes';

/** The room the camera has for one player's cards, in screen points, and the widest a card may get on it. */
export interface FieldView { width: number; height: number; maxCard: number }
/** A 375 pt phone held upright (tests, and until the screen is known). */
export const PHONE_VIEW: FieldView = { width: 375, height: 500, maxCard: 92 };

export interface Spot {
  /** Top-left of the card before it is turned, in world units. */
  x: number;
  y: number;
  /** The front card of a pile: how many are in it. */
  count?: number;
  /** In a pile (a land with copies): one tap taps or untaps it. */
  piled?: boolean;
}

export type Band = 0 | 1 | 2;
interface Line { band: Band; /** Centre of its cards. */ cy: number; slots: { x: number; ids: string[] }[] }

export interface Field {
  spots: Map<string, Spot>;
  /** Back to front. */
  order: string[];
  lines: Line[];
  /** The drawn cards, turned ones and attachments included, no margin; null on an empty battlefield. */
  bounds: Box | null;
}

/** One card and the gap to the next: a turned card just clears an upright neighbour. */
export const STEP = CARD_W * 1.22;
/** What a pile's tapped copies take: a turned card and the gap. */
const TURNED_STEP = CARD_H + CARD_W * 0.18;
/** The same when lines are short of room: the tapped copies lie partly behind the untapped ones, this much showing. */
const TUCKED_STEP = CARD_W * 0.8;
/** Between two lines of a band, and between bands. */
export const LINE_GAP = CARD_W * 0.1;
export const BAND_GAP = CARD_W * 0.18;
/** How much of each covered card in a pile shows: its title. */
export const PILE_STEP = CARD_W * 0.19;
/** Cards of a pile that are drawn; the count says the rest. */
export const PILE_SHOWN = 4;
/** An attachment peeking out from behind its host. */
export const PEEK = CARD_W * 0.3;
/** Cards along a line: the choices, narrowest first. */
const PER_LINE = [4, 5, 6, 7, 8, 9] as const;
/** The frame around the cards, and the least it shows. */
export const MARGIN_X = CARD_W * 0.12;
export const MARGIN_Y = CARD_W * 0.2;

/** The line of game/layout.ts a saved height belongs to. */
const rowOf = (y: number) => ROWS.reduce((best, r, i) => (Math.abs(r - y) < Math.abs(ROWS[best] - y) ? i : best), 0);
const BAND_OF_ROW: Band[] = [0, 0, 1, 2, 2];
/** Overflow lines come after the home line. */
const RANK_OF_ROW = [1, 0, 0, 0, 1];
const HOME_ROW: Record<Band, number> = { 0: ROWS[1], 1: ROWS[2], 2: ROWS[3] };

/** Same land (or, engine off, the same token) with nothing of its own on it: may share a pile. Null: stands alone. */
function pileKey(state: TableState, id: string, hosts: Set<string>, grouped: Set<string>, engine?: PtEngine): string | null {
  const c = state.cards[id];
  if (c.faceDown || c.attachedTo || hosts.has(id) || grouped.has(id)) return null;
  if (!c.isToken && !isLand(state.defs[c.copyOf ?? c.defId], c.faceIndex ?? 0)) return null;
  if (Object.values(c.counters).some((n) => n)) return null;
  if ((state.rules as { overlay?: { hidden?: Record<string, string> } } | undefined)?.overlay?.hidden?.[id]) return null;
  return [c.defId, c.copyOf ?? '', c.isToken ? `t${tokenApart(state, id)}` : '', c.controller, c.faceIndex ?? 0,
    // A land that is a creature now (Life and Limb) never lies in a pile of plain ones.
    creatureNow(state, id, engine)?.key ?? ''].join('|');
}

interface Item { up: string[]; turned: string[]; peek: number }

type Sorted = { seat: SeatId; tokensGrouped: boolean; engine?: PtEngine; bands: Item[][] };
/** A board is measured (how tall it wants to be) and then placed, from the same table: its cards are sorted into piles once. */
const sortedNow = new WeakMap<TableState, Sorted[]>();
function itemsOf(state: TableState, seat: SeatId, tokensGrouped: boolean, engine?: PtEngine): Item[][] {
  let done = sortedNow.get(state);
  if (!done) sortedNow.set(state, (done = []));
  const had = done.find((d) => d.seat === seat && d.tokensGrouped === tokensGrouped && d.engine === engine);
  if (had) return had.bands;
  const bands = sortItems(state, seat, tokensGrouped, engine);
  done.push({ seat, tokensGrouped, engine, bands });
  // (The engine's look changes with the table: more than a few would be a caller that makes a new one every time.)
  if (done.length > 8) done.shift();
  return bands;
}

/** The bands' items in order: each a card, or a pile with its tapped copies. */
function sortItems(state: TableState, seat: SeatId, tokensGrouped: boolean, engine?: PtEngine): Item[][] {
  const zones = state.players[seat]?.zones;
  const all = zones ? [...zones.battlefield, ...(zones.phased ?? [])] : [];
  const phased = new Set(zones?.phased ?? []);
  const groups = tokensGrouped ? [...tokenGroups(state, seat).values(), ...(phased.size ? tokenGroups(state, seat, 'phased').values() : [])] : [];
  const covered = new Set(groups.flatMap((g) => g.slice(1)));
  const grouped = new Set(groups.map((g) => g[0]));
  const ids = all.filter((id) => state.cards[id]?.pos && !covered.has(id) && !(state.cards[id].attachedTo && drawnWithHost(state, id)));
  const attached = attachmentsByHost(state, ids);
  const hosts = new Set(attached.keys());
  const sorted = ids
    .map((id, i) => ({ id, i, row: rowOf(state.cards[id].pos!.y), x: state.cards[id].pos!.x }))
    .sort((a, b) => BAND_OF_ROW[a.row] - BAND_OF_ROW[b.row] || RANK_OF_ROW[a.row] - RANK_OF_ROW[b.row] || a.x - b.x || a.i - b.i);
  const bands: Item[][] = [[], [], []];
  const piles: { key: string; row: number; x: number; item: Item }[] = [];
  for (const { id, row, x } of sorted) {
    const key = phased.has(id) ? null : pileKey(state, id, hosts, grouped, engine);
    const c = state.cards[id];
    // One pile only while they were put together (autoPlace's own rule): a copy dragged away stays apart.
    const pile = key ? piles.find((p) => p.key === key && p.row === row && x - p.x <= STACK_OFFSET * STACK_MAX + 0.002) : undefined;
    const item = pile?.item ?? { up: [], turned: [], peek: attached.get(id)?.length ?? 0 };
    (c.tapped ? item.turned : item.up).push(id);
    if (pile) continue;
    bands[BAND_OF_ROW[row]].push(item);
    if (key) piles.push({ key, row, x, item });
  }
  return bands;
}

const turnedWidth = (it: Item, tuck: boolean) => (!it.turned.length ? 0 : it.up.length + it.turned.length === 1 ? STEP : tuck && it.up.length ? TUCKED_STEP : TURNED_STEP);
const widthOf = (it: Item, tuck: boolean) => (it.up.length ? STEP : 0) + turnedWidth(it, tuck);
const fanOf = (n: number) => (Math.min(n, PILE_SHOWN) - 1) * PILE_STEP;

function place(bands: Item[][], mat: MatRect, perLine: number, tuck: boolean): Field {
  const spots = new Map<string, Spot>();
  const order: string[] = [];
  const lines: Line[] = [];
  const cx = mat.x + mat.width / 2;
  // Each band as lines, first line first; heights with their peeks (attachments) and fans (piles).
  const made = bands.map((items) => {
    const out: { items: Item[]; w: number; above: number; below: number }[] = [];
    for (const it of items) {
      const w = widthOf(it, tuck);
      let line = out[out.length - 1];
      if (!line || line.w + w > perLine * STEP + 1) out.push(line = { items: [], w: 0, above: 0, below: 0 });
      line.items.push(it);
      line.w += w;
      const fan = Math.max(0, fanOf(it.up.length));
      if (mat.mirrored) line.below = Math.max(line.below, it.peek * PEEK, fan);
      else { line.above = Math.max(line.above, it.peek * PEEK); line.below = Math.max(line.below, fan); }
    }
    return out;
  });
  // Down the screen: mine, creatures (overflow first) then others then lands; another player's, the other way up.
  const down = mat.mirrored
    ? [...made[2].map((l) => ({ l, band: 2 as Band })).reverse(), ...made[1].map((l) => ({ l, band: 1 as Band })).reverse(), ...made[0].map((l) => ({ l, band: 0 as Band }))]
    : [...made[0].map((l) => ({ l, band: 0 as Band })).reverse(), ...made[1].map((l) => ({ l, band: 1 as Band })), ...made[2].map((l) => ({ l, band: 2 as Band }))];
  let y = 0;
  let middle: number | null = null;
  const tops = down.map(({ l, band }, i) => {
    if (i > 0) y += down[i - 1].band === band ? LINE_GAP : BAND_GAP;
    // The middle of the mat runs between the creatures and everything else.
    if (middle === null && i > 0 && (down[i - 1].band === 0) !== (band === 0)) middle = y - BAND_GAP / 2;
    const top = y + l.above;
    y = top + CARD_H + l.below;
    return top;
  });
  const creaturesOnly = down.length > 0 && down.every((d) => d.band === 0);
  middle ??= down.length === 0 ? 0 : creaturesOnly !== mat.mirrored ? y : 0;
  // Never off the mat, however much there is on one side.
  let from = mat.y + mat.height / 2 - middle;
  from = Math.max(mat.y, Math.min(from, mat.y + mat.height - y));

  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  const see = (ax: number, ay: number, bx: number, by: number) => { x0 = Math.min(x0, ax); y0 = Math.min(y0, ay); x1 = Math.max(x1, bx); y1 = Math.max(y1, by); };
  down.forEach(({ l, band }, i) => {
    const top = from + tops[i];
    const line: Line = { band, cy: top + CARD_H / 2, slots: [] };
    let left = cx - l.w / 2;
    for (const it of l.items) {
      const pile = it.up.length + it.turned.length > 1;
      const front: string[] = [];
      if (it.up.length) {
        const x = left + (STEP - CARD_W) / 2;
        const shown = it.up.slice(-PILE_SHOWN);
        shown.forEach((id, k) => {
          spots.set(id, { x, y: top + k * PILE_STEP, ...(pile ? { piled: true } : {}), ...(k === shown.length - 1 && it.up.length > 1 ? { count: it.up.length } : {}) });
          front.push(id);
        });
        see(x, top - (mat.mirrored ? 0 : it.peek * PEEK), x + CARD_W, top + CARD_H + Math.max(fanOf(it.up.length), mat.mirrored ? it.peek * PEEK : 0));
        line.slots.push({ x: x + CARD_W / 2, ids: it.up });
        left += STEP;
      }
      if (it.turned.length) {
        const w = turnedWidth(it, tuck);
        const behind = w === TUCKED_STEP;
        const x = behind ? left + w - (STEP - CARD_W) / 2 - CARD_H / 2 - CARD_W / 2 : left + (w - CARD_W) / 2;
        const shown = it.turned.slice(-3);
        shown.forEach((id, k) => {
          // Turned cards lie on each other almost squarely: the edge of the ones under it shows above.
          spots.set(id, { x, y: top + k * CARD_W * 0.07, ...(pile ? { piled: true } : {}), ...(k === shown.length - 1 && it.turned.length > 1 ? { count: it.turned.length } : {}) });
          order.push(id);
        });
        const mid = { x: x + CARD_W / 2, y: top + CARD_H / 2 };
        see(mid.x - CARD_H / 2, mid.y - CARD_W / 2 - (mat.mirrored ? 0 : it.peek * PEEK), mid.x + CARD_H / 2, mid.y + CARD_W / 2 + (mat.mirrored ? it.peek * PEEK : 0));
        line.slots.push({ x: behind ? left + w / 2 : mid.x, ids: it.turned });
        left += w;
      }
      order.push(...front);
    }
    lines.push(line);
  });
  return { spots, order, lines, bounds: x0 === Infinity ? null : { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } };
}

/** What the camera frames for drawn cards: a small margin, and never so little that a card passes `maxCard`. */
export function frame(bounds: Box | null, mat: MatRect, view: FieldView): Box {
  const b = bounds ?? { x: mat.x + mat.width / 2 - CARD_W / 2, y: mat.y + mat.height / 2 - CARD_H / 2, width: CARD_W, height: CARD_H };
  const width = Math.max(b.width + MARGIN_X * 2, (view.width / view.maxCard) * CARD_W);
  const height = b.height + MARGIN_Y * 2;
  return { x: b.x + b.width / 2 - width / 2, y: b.y + b.height / 2 - height / 2, width, height };
}

/** How wide a card is on the screen, in points, when `box` fills the view. */
export const cardPoints = (box: Box, view: FieldView) => Math.min(view.width / box.width, view.height / box.height) * CARD_W;

/** One player's battlefield as it is drawn for `view`. `tokensGrouped`: identical tokens are one card with a count. */
export function arrangeField(state: TableState, mat: MatRect, view: FieldView = PHONE_VIEW, tokensGrouped = true, engine?: PtEngine): Field {
  const bands = itemsOf(state, mat.seat, tokensGrouped, engine);
  let best: Field | null = null;
  let size = 0;
  let tucked = false;
  // Piles side by side first; tucked behind each other, or a longer line, only when it really makes the cards bigger.
  const piles = bands.some((b) => b.some((it) => it.up.length && it.turned.length));
  for (const tuck of piles ? [false, true] : [false]) for (const n of PER_LINE) {
    const f = place(bands, mat, n, tuck);
    const s = cardPoints(frame(f.bounds, mat, view), view) * (f.bounds && f.bounds.height > mat.height ? 0.5 : 1);
    if (!best || s > size * (tuck && !tucked ? 1.08 : 1.03)) { best = f; size = s; tucked = tuck; }
  }
  return best!;
}

/**
 * The cards still there, each where it lay in `was` (a pile whose first card is gone: where the pile lay), so nothing
 * changes places yet. Null when one of them has no place there, or two would share one. `heads`: the first card of each pile then. `fallen`: where one lay that was
 * drawn with a card that is gone (its Equipment).
 */
export function keptPlaces(now: Field, was: Field, heads: Map<string, string>, fallen?: ReadonlyMap<string, Spot>): Field | null {
  const spots = new Map<string, Spot>(), used = new Set<string>();
  for (const id of now.order) {
    const lay = was.spots.has(id) ? undefined : fallen?.get(id);
    if (lay) { spots.set(id, lay); continue; }
    const from = was.spots.has(id) ? id : heads.get(id), s = from ? was.spots.get(from) : undefined;
    if (!s || used.has(from!)) return null;
    used.add(from!);
    spots.set(id, s);
  }
  return { ...now, spots, bounds: was.bounds };
}

const round = (n: number) => Math.round(n * 10000) / 10000;

/**
 * The saved position for a card dropped at a point (world units): the line under the finger, between its
 * neighbours there. `band`: its own line wherever it lands (a card coming from the hand).
 */
export function dropPosition(state: TableState, field: Field, mat: MatRect, iid: string, at: { x: number; y: number }, band?: Band): { x: number; y: number } {
  const free = { x: round(Math.min(Math.max((at.x - mat.x) / mat.width - CARD_WIDTH / 2, 0), 1 - CARD_WIDTH)), y: 0 };
  let lines = field.lines.map((l) => ({ ...l, slots: l.slots.map((s) => ({ ...s, ids: s.ids.filter((id) => id !== iid) })).filter((s) => s.ids.length) })).filter((l) => l.slots.length);
  let want = band;
  if (want === undefined) {
    if (!lines.length) return { x: free.x, y: HOME_ROW[0] };
    const near = lines.reduce((a, b) => (Math.abs(b.cy - at.y) < Math.abs(a.cy - at.y) ? b : a));
    // Well past the outermost line: the band beyond it (a creature pulled above a board of lands).
    const past = (at.y - near.cy) * (mat.mirrored ? -1 : 1);
    want = Math.abs(past) <= CARD_H * 0.62 ? near.band : past < 0 ? 0 : 2;
  }
  lines = lines.filter((l) => l.band === want);
  if (!lines.length) return { x: free.x, y: HOME_ROW[want] };
  const line = lines.reduce((a, b) => (Math.abs(b.cy - at.y) < Math.abs(a.cy - at.y) ? b : a));
  const pos = (id: string) => state.cards[id].pos!;
  // Right on a pile of the same land: it joins it.
  const me = state.cards[iid];
  const on = line.slots.find((s) => Math.abs(s.x - at.x) < CARD_W * 0.4);
  const twin = on?.ids.find((id) => state.cards[id].defId === me.defId && !state.cards[id].faceDown);
  if (twin && !me.faceDown && isLand(state.defs[me.defId], me.faceIndex ?? 0)) return { ...pos(twin) };
  const left = line.slots.filter((s) => s.x <= at.x).pop();
  const right = line.slots.find((s) => s.x > at.x);
  const xs = (s: { ids: string[] }) => s.ids.map((id) => pos(id).x);
  const lx = left ? Math.max(...xs(left)) : null;
  const y = pos((left ?? right)!.ids[0]).y;
  const rx = right && pos(right.ids[0]).y === y ? Math.min(...xs(right)) : null;
  // Far enough from a copy of itself not to be taken for its pile again.
  const apart = STACK_OFFSET * (STACK_MAX + 1.5);
  let x = lx !== null && rx !== null ? (lx + rx) / 2 : lx !== null ? lx + 0.0525 : rx! - 0.0525;
  if (left && lx !== null && left.ids.some((id) => state.cards[id].defId === me.defId)) x = Math.max(x, Math.min(...xs(left)) + apart);
  return { x: round(Math.min(Math.max(x, 0), 1 - CARD_WIDTH)), y };
}
