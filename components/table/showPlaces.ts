/**
 * "Show what happens" as a story (Gabo, 2026-12-29; combat-show-contract.md): where everything of it stands. The table steps
 * back; the spell has one place, whatever it does and to whom; the cards it is about are lit where they really are; the
 * words lie on a plate under the spell. ShowStage.tsx draws and moves it. Pure.
 */
import type { TableState } from '@/game';
import { viewerName } from '@/game/faceDown';
import { snapshotOf } from '@/rules/engine/live';

import { CARD_RATIO } from './BoardCard';
import { placer, type Places, type Shown, type Stood } from './BoardShow';
import { willDo } from './showRule';
import { SHOW } from './showTimes';
import { scales } from './stageLayout';
import type { Box } from './tableLayout';
import { tw } from './words';

const MAX_AIMED = 5, MAX_SWEPT = 16, MAX_LINES = 6;

/** What became of a card in the result. */
export type Fate = 'dead' | 'hand' | 'gone' | 'here';
export interface Lit { iid: string; /** As it is drawn on the table. */ box: Box; grow: number; /** In the lane it stands upright, whatever it is. */ lane: boolean; from: 'before' | 'after'; fate: Fate; /** Bounced: where it goes. */ to?: { x: number; y: number } }
export interface Stage {
  dim: Box;
  /** Where a spell stands: also what the plate hangs from when there is none. */
  spot: Box;
  spell: string | null;
  /** The middle of where it comes from and goes back to. */
  home: { x: number; y: number };
  /** An ability: its card, lit where it lies. */
  source: Lit | null;
  lit: Lit[];
  /** `foot`: no lower than this; with two lines spell and plate go up together. Null: nothing is under it. */
  plate: { y: number; left: number; width: number; foot: number | null };
  /** One arrow each, in order: middle to middle; ShowStage gives them their ends. `iid`: the lit card it is at; else the player `seat`. `n`: said on it. */
  lines: { x1: number; y1: number; x2: number; y2: number; iid?: string; seat?: number; red: boolean; n: number | null }[];
  /** The table's scale. */
  scale: number;
  nums: { key: string; n: number; x: number; y: number }[];
}

/**
 * What came of it, of the one card it was about, as far as the two tables say it: "Bear takes 2 damage", "Bear is tapped".
 * '': they don't (or it was several, or it died: momentWords says that).
 */
export function cameWords(s: Shown): string {
  const { moment: m, before, after } = s, cards = [...m.aims, ...m.leaves, ...m.dies];
  if (cards.length !== 1 || m.dies.length) return '';
  const iid = cards[0], was = before.cards[iid], is = after.cards[iid];
  const name = viewerName(is ? after : before, iid).split(' // ')[(is ?? was)?.faceIndex ?? 0] ?? '';
  const does = itemOf(s)?.effects as { kind: string; power?: unknown; toughness?: unknown }[] | undefined;
  if (m.leaves.length) { const w = willOf(s)?.word; return w === 'return_to_hand' ? tw('show.cameHand', { name }) : w === 'exile' ? tw('show.cameExiled', { name }) : ''; }
  const hurt = (m.strikes ?? []).reduce((n, x) => n + (x.to === iid ? x.n : 0), 0);
  if (hurt) return tw('show.cameDamage', { name, n: hurt });
  if (was && is && !was.tapped && is.tapped) return tw('show.cameTapped', { name });
  const signed = (n: number) => `${n < 0 ? '−' : '+'}${Math.abs(n)}`;
  const pump = does?.length === 1 && does[0].kind === 'pump' ? does[0] : null;
  if (pump && typeof pump.power === 'number' && typeof pump.toughness === 'number') return tw('show.cameGets', { name, what: willOf(s)?.shrinks?.what || `${signed(pump.power)}/${signed(pump.toughness)}` });
  const more = (kind: string) => (is?.counters?.[kind] ?? 0) - (was?.counters?.[kind] ?? 0), up = more('+1/+1'), down = more('-1/-1');
  return up > 0 ? tw('show.cameGets', { name, what: `+${up}/+${up}` }) : down > 0 ? tw('show.cameGets', { name, what: `−${down}/−${down}` }) : '';
}

const mid = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

/** What it does to what it is about, as the stack said it before it resolved. */
const itemOf = (s: Shown) => s.aim?.item ?? snapshotOf(s.before)?.stack.items.find((i) => s.moment.items.includes(i.id));
export function willOf(s: Shown) {
  const item = itemOf(s);
  return item ? willDo(item) : null;
}

export function stageOf(s: Shown, places: Places, stood: Map<string, Stood>, at: { root: Box; table: Box; boxes: Map<number, Box | null>; /** What the event line covers of the table's foot. */ bottom?: number }, before: Stage | null = null): Stage {
  const { moment: m } = s, P = placer(s, places, stood, at);
  const { f, v } = scales(at.table.width, at.table.height), width = SHOW.spell * f * v, height = width * CARD_RATIO;
  const lane = !!places.lane?.();
  // Over the gold line; with the lane open below it, over your own rows: never on the fight.
  const rest = at.table.height - (at.bottom ?? 0), both = height + SHOW.plate + SHOW.oneLine;
  const high = places.strip - SHOW.overLine - height;
  const y = lane ? Math.min(places.strip + SHOW.under, Math.max(places.strip, rest - both - SHOW.line)) : Math.max(SHOW.top, high);
  const spot = before?.spot ?? { x: P.ox + (at.table.width - width) / 2, y: P.oy + y, width, height };
  // (Held down by the table's top there is no room to go up.)
  const foot = before ? before.plate.foot : !lane && y === high ? P.oy + places.strip - SHOW.clear : null;
  const on = (t: TableState, iid: string) => t.players.some((p) => p.zones.battlefield.includes(iid));

  const src = m.sources[0]?.iid ?? null, lies = src && on(s.after, src) && m.kind !== 'spell' ? places.card(src) : null;
  const box = at.boxes.get(m.by ?? -1);
  // The middle of your hand's row, which rides on the event line (GoldfishTable Hand: its cards' size).
  const hand = { x: P.ox + at.table.width / 2, y: P.oy + rest - Math.min(110, Math.max(58, at.table.width * 0.15)) * 0.45 - 2 };
  // (An opponent whose box is scrolled out of sight: from the nearest edge of the row. Yours comes from your hand.)
  const home = m.by === 0 || !box ? m.by === 0 ? hand : { x: P.ox + at.table.width / 2, y: 0 }
    : { x: Math.max(0, Math.min(at.root.width, mid(box).x - at.root.x)), y: mid(box).y - at.root.y };

  const buried = (iid: string) => m.dies.includes(iid), will = willOf(s);
  const fateOf = (iid: string): Fate => (s.aim || on(s.after, iid) ? 'here' : buried(iid) ? 'dead' : m.leaves.includes(iid) ? (will?.word === 'return_to_hand' || s.after.players.some((p) => p.zones.hand.includes(iid)) ? 'hand' : 'gone') : 'here');
  const hands = (iid: string) => {
    const owner = s.before.cards[iid]?.owner ?? 0, b = at.boxes.get(owner);
    return owner === 0 || !b ? hand : { x: mid(b).x - at.root.x, y: mid(b).y - at.root.y };
  };
  const lit: Lit[] = (before?.lit ?? []).map((k) => { const fate = fateOf(k.iid); return { ...k, from: fate === 'here' ? k.from : 'before', fate, ...(fate === 'hand' ? { to: hands(k.iid) } : {}) }; });
  const has = new Set(lit.map((k) => k.iid));
  // What it was aimed at, one step larger; what it reaches without aiming stays its own size: they may stand side by side.
  const aimed = (s.swept ? m.aims : m.aims.slice(0, MAX_AIMED)), reached = s.aim ? [] : [...new Set([...m.dies, ...m.leaves, ...(m.strikes ?? []).map((x) => x.to)])];
  const meant = new Set([...aimed, ...Object.values(itemOf(s)?.targets ?? {}).flat().flatMap((t) => ('iid' in t && t.iid ? [t.iid] : []))]);
  const litOf = (iid: string, among: Lit[]): Lit | null => {
    const grow = !s.swept && meant.has(iid) ? SHOW.lit : 1;
    if (has.has(iid) || iid === src) return null;
    // (Asked for an instant, and it has resolved before this looked: it stands no more where the stop says it does, but where it was is known.)
    const here = on(s.after, iid), was = (here ? places.card(iid) : null) ?? P.stood(iid), b = s.swept ? P.out(was) : P.stands(iid, was, here ? s.after : s.before);
    // (A pile is one card on the table: lit once.)
    if (!b || (grow === 1 && [...lit, ...among].some((k) => Math.abs(k.box.x - b.x) < 1 && Math.abs(k.box.y - b.y) < 1))) return null;
    const fate = fateOf(iid);
    return { iid, box: b, grow, lane: !!was && !!(was as Stood).lane, from: here ? 'after' : 'before', fate, ...(fate === 'hand' ? { to: hands(iid) } : {}) };
  };
  const add = (all: Lit[]) => { for (const k of all) { has.add(k.iid); lit.push(k); } };
  const group = (ids: string[]) => ids.reduce<Lit[]>((all, iid) => { const k = litOf(iid, all); return k ? [...all, k] : all; }, []);
  if (!s.swept) add(group(aimed));
  // What it reaches without aiming, board by board, the nearest first (yours, the large one, the small ones): each is lit
  // whole or not at all, never half a row. Yours always is.
  const seatOf = (iid: string) => (s.before.players.find((p) => p.zones.battlefield.includes(iid)) ?? s.after.players.find((p) => p.zones.battlefield.includes(iid)))?.seat ?? -1;
  const bySeat = new Map<number, string[]>();
  for (const iid of s.swept ? aimed : reached) { const seat = seatOf(iid), l = bySeat.get(seat); if (l) l.push(iid); else bySeat.set(seat, [iid]); }
  const size = (seat: number) => { const b = seat === 0 ? null : places.board(seat); return seat === 0 ? Infinity : b ? b.width * b.height : 0; };
  for (const [seat, ids] of [...bySeat].sort(([a], [b]) => (size(b) > size(a) ? 1 : size(b) < size(a) ? -1 : 0))) {
    const all = group(ids);
    if (seat === 0 || lit.length + all.length <= MAX_SWEPT) add(all);
  }
  const source: Lit | null = before?.source ?? (lies ? { iid: src!, box: P.out(lies)!, grow: 1, lane: !!lies.lane, from: 'after', fate: 'here' } : null);

  // From the spell's foot (an ability: from its card) to each it did something to.
  const start = source ? mid(source.box) : { x: spot.x + spot.width / 2, y: spot.y + spot.height };
  const lines: Stage['lines'] = [], nums: Stage['nums'] = [];
  if (!s.aim) {
    // Red: at you or yours, and it is harm. Everything else is gold.
    const hurts = will?.tone === 'bad', struck = new Set((m.strikes ?? []).map((x) => x.to)), deals = JSON.stringify(itemOf(s)?.effects ?? []).includes('"kind":"damage"');
    const mine = (iid: string) => (s.before.cards[iid] ?? s.after.cards[iid])?.controller === 0;
    const go = (p: { x: number; y: number }, o: { iid?: string; seat?: number; red: boolean; n?: number }) => { if (lines.length < MAX_LINES) lines.push({ x1: start.x, y1: start.y, x2: p.x, y2: p.y, n: null, ...o }); };
    for (const k of lit) if (k.grow > 1 || lit.length <= MAX_LINES) go(mid(k.box), { iid: k.iid, red: mine(k.iid) && (hurts || struck.has(k.iid) || k.fate !== 'here') });
    for (const { seat, n } of m.life) { const l = P.landing(seat); if (!l) continue; nums.push({ key: `n${seat}`, n, ...l.num }); go(l.tip, { seat, red: seat === 0 && n < 0, ...(n < 0 && deals ? { n: -n } : {}) }); }
    for (const seat of m.aimsAt) { if (m.life.some((l) => l.seat === seat)) continue; const l = P.landing(seat); if (l) go(l.tip, { seat, red: seat === 0 && hurts }); }
  }
  return {
    dim: { x: P.ox, y: P.oy, width: at.table.width, height: at.table.height }, spot, spell: source ? null : src, home, source, lit, lines, nums, scale: f,
    plate: { y: spot.y + spot.height + SHOW.plate, left: P.ox + 8, width: at.table.width - 16, foot },
  };
}
