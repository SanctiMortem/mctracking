/** A spell's arrows, bowed clear of the lit cards (docs/design/combat/SPELL_ARROWS_CONTRACT.md): which way each takes (ShowStage.tsx `arrowsOf`), and how they come and go (bowArrows.tsx, the real one). */
import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

jest.unmock('@/components/table/bowArrows');
jest.unmock('@/components/table/stageBlow');
const mockValues: { value: number }[] = [];
const mockAsked: { to: number; ms: number; reduceMotion?: string }[] = [];
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: require('react-native').View, Text: require('react-native').Text },
  Easing: { linear: 'linear', bezierFn: () => (x: number) => x }, ReduceMotion: { System: 'system', Always: 'always', Never: 'never' },
  useSharedValue: (v: number) => { const { useState } = require('react'); return useState(() => { const s = { value: v }; mockValues.push(s); return s; })[0]; },
  useAnimatedStyle: (f: () => object) => f(), withDelay: (_: number, v: number) => v,
  withTiming: (to: number, o: { duration: number; reduceMotion?: string }) => { mockAsked.push({ to, ms: o.duration, reduceMotion: o.reduceMotion }); return to; },
}));

import { CARD_RATIO } from '@/components/table/BoardCard';
import type { Places, Shown } from '@/components/table/BoardShow';
import { BowArrows, SpellArrows } from '@/components/table/bowArrows';
import { type Bow, bowOf } from '@/components/table/bowPaths';
import type { Moment } from '@/components/table/moments';
import { arrowsOf } from '@/components/table/ShowStage';
import { type Lit, type Stage, stageOf } from '@/components/table/showPlaces';
import { SHOW } from '@/components/table/showTimes';
import type { TableState } from '@/game';

type Box = { x: number; y: number; width: number; height: number };
const W = 40, H = W * CARD_RATIO;
const lit = (iid: string, cx: number, cy: number, grow = 1, w = W): Lit => ({ iid, box: { x: cx - w / 2, y: cy - (w * CARD_RATIO) / 2, width: w, height: w * CARD_RATIO }, grow, lane: false, from: 'after', fate: 'here' });
const SPOT = { x: 139.5, y: 200, width: 96, height: 134 };
type Line = { iid?: string; seat?: number; x?: number; y?: number; red?: boolean; n?: number | null };
const stage = (cards: Lit[], lines: Line[], over: Partial<Stage> = {}): Stage => ({
  dim: { x: 0, y: 60, width: 375, height: 640 }, spot: SPOT, spell: 'bolt', home: { x: 0, y: 0 }, source: null, lit: cards, scale: 1, nums: [],
  plate: { y: 343, left: 8, width: 359, foot: null }, lines: lines.map(({ x = 0, y = 0, red = false, n = null, ...l }) => ({ x1: 0, y1: 0, x2: x, y2: y, red, n, ...l })), ...over,
});
const PLATE = { width: 200, height: 31 };
const ways = (s: Stage, o: { up?: number; bottom?: number; turned?: (k: Lit) => boolean; plate?: typeof PLATE | null } = {}) => arrowsOf(s, o.plate === undefined ? PLATE : o.plate, o.up ?? 0, o.bottom ?? 0, o.turned ?? (() => false));
const on = ({ from: a, ctl: c, to: b }: Bow, t: number) => ({ x: (1 - t) ** 2 * a.x + 2 * (1 - t) * t * c.x + t * t * b.x, y: (1 - t) ** 2 * a.y + 2 * (1 - t) * t * c.y + t * t * b.y });
const along = (w: Bow) => Array.from({ length: 23 }, (_, k) => on(w, (k + 1) / 24));
/** How far its middle stands off the straight way. */
const off = (w: Bow) => { const m = on(w, 0.5); return Math.hypot(m.x - (w.from.x + w.to.x) / 2, m.y - (w.from.y + w.to.y) / 2); };
const crosses = (w: Bow, b: Box, by = 2) => along(w).some((p) => p.x > b.x - by && p.x < b.x + b.width + by && p.y > b.y - by && p.y < b.y + b.height + by);

describe('its curve', () => {
  it('nothing in the way: the plain arc from the plate, its tip 7 inside the card as it is drawn (grown)', () => {
    const [a] = ways(stage([lit('x', 187.5, 600, 1.2)], [{ iid: 'x' }]));
    expect([a.bow.from, a.bow.to]).toEqual([{ x: expect.closeTo(187.5), y: expect.closeTo(371) }, { x: expect.closeTo(187.5), y: expect.closeTo(600 - (H * 1.2) / 2 + 7) }]);
    // (The bend is 0.13 of the way, 26 at the most; the curve's middle is half of that off it.)
    expect(off(a.bow)).toBeCloseTo(13);
    const [near] = ways(stage([lit('x', 187.5, 500)], [{ iid: 'x' }]));
    expect(off(near.bow)).toBeCloseTo((0.13 * (near.bow.to.y - near.bow.from.y)) / 2);
    expect(a.n).toBeNull();
  });
  it('right or left, up: it lifts over its straight way', () => {
    for (const x of [60, 320]) { const [a] = ways(stage([lit('x', x, 130)], [{ iid: 'x' }], { source: lit('me', 187.5, 500), spell: null })), m = on(a.bow, 0.5); expect(m.y).toBeLessThan((a.bow.from.y + a.bow.to.y) / 2); }
  });
  it('a lit card between: it passes beside it, 2 clear; dimmed cards, the spell and the plate are not in the way', () => {
    const between = lit('y', 187.5, 480), [a, b] = ways(stage([lit('x', 187.5, 620), between], [{ iid: 'x' }, { iid: 'y' }]));
    expect(crosses(a.bow, between.box)).toBe(false);
    expect(off(a.bow)).toBeGreaterThan(13);
    // (To the one between there is nothing in the way.)
    expect(off(b.bow)).toBeLessThan(13);
    // From the spell to a player under it: straight through the plate's place, on the plain arc.
    const [p] = ways(stage([], [{ seat: 0, x: 187.5, y: 640 }]));
    expect(off(p.bow)).toBeLessThanOrEqual(13);
  });
  it('no way is clear: the plain arc, across the card', () => {
    const wall = Array.from({ length: 9 }, (_, i) => lit(`w${i}`, 21 + i * 42, 480)), to = lit('x', 187.5, 620, 1.2);
    const [a] = ways(stage([to, ...wall], [{ iid: 'x' }])), [free] = ways(stage([to], [{ iid: 'x' }]));
    expect(a.bow).toEqual(free.bow);
    expect(wall.some((w) => crosses(a.bow, w.box, 0))).toBe(true);
  });
  it('it is the recap\'s way of bowing: the same curve but for how far in its tip ends', () => {
    const from = lit('me', 60, 600).box, to = lit('x', 300, 200).box, way = [lit('y', 180, 400).box], T = { x: 0, y: 60, width: 375, height: 640 };
    expect(bowOf(from, to, way, T, false, way, { out: 3, into: 5 })).toEqual(bowOf(from, to, way, T));
    const [a] = ways(stage([lit('x', 300, 200), lit('y', 180, 400)], [{ iid: 'x' }], { source: lit('me', 60, 600), spell: null }));
    expect(a.bow).toEqual(bowOf(from, to, way, T, false, way, { out: 3, into: 7 }));
  });
  it('it stays inside the dimmed table, not over the event line; towards a player it may leave it', () => {
    // The way below the card between would lie on the event line.
    const s = stage([lit('x', 330, 560), lit('y', 187.5, 560)], [{ iid: 'x' }], { source: lit('me', 45, 560), spell: null });
    for (const bottom of [0, 60, 110]) for (const p of along(ways(s, { bottom })[0].bow)) expect(p.y).toBeLessThanOrEqual(700 - bottom - 3);
    const [a] = ways(stage([], [{ seat: 1, x: 60, y: 50 }]));
    expect(a.bow.to).toEqual({ x: 60, y: 50 });
  });
  it('a card on its side is met, and gone round, as it lies', () => {
    const turned = (k: Lit) => k.iid === 'x', [a] = ways(stage([lit('x', 187.5, 600)], [{ iid: 'x' }]), { turned });
    expect(a.bow.to.y).toBeCloseTo(600 - W / 2 + 7);
  });
});

describe('where they leave from, and when', () => {
  it('to a card from the plate after it went up, to a player from the spell; no words: all from the spell; an ability: from its card', () => {
    const cards = [lit('x', 187.5, 600)], lines = [{ iid: 'x' }, { seat: 1, x: 187.5, y: 70 }];
    const [c, p] = ways(stage(cards, lines), { up: 17 });
    expect([c.bow.from.y, p.bow.from.y]).toEqual([expect.closeTo(343 - 17 + 31 - 3), expect.closeTo(200 - 17 + 3)]);
    expect(ways(stage(cards, lines), { plate: null })[0].bow.from.y).toBeCloseTo(334 - 3);
    for (const a of ways(stage(cards, lines, { source: lit('me', 187.5, 400), spell: null }))) expect(Math.abs(a.bow.from.y - 400)).toBeCloseTo(H / 2 - 3);
  });
  it('120 apart from the start, six of them 90; on a tablet everything is 1.7 times as large', () => {
    const many = (n: number) => { const l = Array.from({ length: n }, (_, i) => lit(`c${i}`, 30 + i * 60, 600)); return stage(l, l.map((k) => ({ iid: k.iid }))); };
    expect(ways(many(5)).map((a) => a.at)).toEqual([0, 120, 240, 360, 480]);
    expect(ways(many(6)).map((a) => a.at)).toEqual([0, 90, 180, 270, 360, 450]);
    const [a] = ways({ ...stage([lit('x', 187.5, 600)], [{ iid: 'x' }]), scale: 1.7 });
    expect([a.k, a.bow.from.y, a.bow.to.y]).toEqual([1.7, expect.closeTo(374 - 5.1), expect.closeTo(600 - H / 2 + 11.9)]);
  });
  it('a number lies under neither the spell nor the plate', () => {
    // From the spell down to you: at 0.56 it would be under the plate.
    const s = stage([], [{ seat: 0, x: 187.5, y: 420, n: 3, red: true }]), [a] = ways(s), plate = { x: 8 + (359 - 200) / 2, y: 343, ...PLATE };
    const clear = (b: Box) => a.says.x + 8 <= b.x - 2 || a.says.x - 8 >= b.x + b.width + 2 || a.says.y + 8 <= b.y - 2 || a.says.y - 8 >= b.y + b.height + 2;
    expect([clear(plate), clear(SPOT)]).toEqual([true, true]);
    expect(a.says).not.toEqual(on(a.bow, 0.56));
  });
});

describe('more than six lit', () => {
  const ids = Array.from({ length: 8 }, (_, i) => `c${i}`), AT = { x: 0, y: 0, width: 375, height: 700 };
  const table = { seq: 1, turn: 1, defs: {}, cards: Object.fromEntries(ids.map((iid) => [iid, { iid, defId: iid, controller: 1, owner: 1 }])), players: [0, 1].map((seat) => ({ seat, name: 'P', life: 40, zones: { battlefield: seat ? ids : [], hand: [] } })) } as never as TableState;
  const places: Places = { strip: 350, board: (s) => ({ x: 0, y: s ? 60 : 360, width: 375, height: 290 }), card: (i) => ({ x: 4 + ids.indexOf(i) * 46, y: 200, width: W, height: H }) };
  const told = (over: Partial<Moment>): Shown => ({ moment: { id: 'm', kind: 'spell', sources: [], name: 'S', by: 1, times: 1, items: [], life: [{ seat: 0, n: -2 }, { seat: 1, n: 2 }], hits: [], dies: [], leaves: [], aims: [], aimsAt: [], strikes: ids.map((to) => ({ from: 'spell', to, n: 1 })), ...over } as never, before: table, after: table });
  const keys = (s: Shown) => ways(stageOf(s, places, new Map(), { root: AT, table: AT, boxes: new Map([[0, null], [1, null]]) })).map((a) => a.key);
  it('no arrow to a card, those to the players stay', () => { expect(keys(told({}))).toEqual(['p0', 'p1']); });
  it('a card it was aimed at keeps its own', () => { expect(keys(told({ aims: ['c3'] }))).toEqual(['c3', 'p0', 'p1']); });
  it('six: one each, and no more than six in all', () => { expect(keys(told({ strikes: ids.slice(0, 6).map((to) => ({ from: 'spell', to, n: 1 })) } as never))).toEqual(ids.slice(0, 6)); });
});

describe('how they come and go', () => {
  const arrows = ways(stage([lit('x', 60, 600), lit('y', 187.5, 600), lit('z', 310, 600)], [{ iid: 'x' }, { iid: 'y' }, { seat: 0, x: 187.5, y: 690, n: 3 }]));
  const at = (t: number, calm: boolean, all = arrows) => render(<BowArrows arrows={all} t={{ value: t } as never} calm={calm} />);
  const style = (id: string, i: number) => StyleSheet.flatten(screen.getAllByTestId(id)[i].props.style) as { opacity: number; width: number; transform: Record<string, number>[] };
  beforeEach(() => { mockValues.length = 0; mockAsked.length = 0; });

  it('five views each, seven with a number', () => {
    const count = (n: { type: string; children: unknown[] | null } | string | null): number => (!n || typeof n === 'string' ? 0 : (/^(View|Text|RNSVGSvgView)$/.test(n.type) ? 1 : 0) + ((n.children ?? []) as never[]).reduce((s: number, c) => s + count(c), 0));
    const views = (all: typeof arrows) => { const r = at(1000, false, all), n = ([] as never[]).concat(r.toJSON() as never).reduce((s: number, x) => s + count(x), 0); r.unmount(); return n; };
    expect([views(arrows.slice(0, 1)), views(arrows.slice(2)), views(arrows)]).toEqual([5, 7, 17]);
  });
  it('less motion: each stands whole where it ends and fades in over 120 at its own time; the phone\'s setting does not end the clock at once', () => {
    at(180, true);
    expect([0, 1, 2].map((i) => style('bow-line', i).opacity)).toEqual([1, 0.5, 0]);
    expect([0, 1, 2].map((i) => style('bow-line', i).transform.find((x) => 'translateX' in x)!.translateX)).toEqual([0, 0, 0].map((n) => expect.closeTo(n)));
    expect(style('bow-head', 1).opacity).toBe(0.5);
    screen.unmount();
    render(<SpellArrows arrows={arrows} leaving={false} calm />);
    expect(mockAsked.map((a) => a.reduceMotion)).toEqual(['never']);
  });
  it('less motion: they leave in the 120 the show leaves in, not after it', () => {
    const r = render(<SpellArrows arrows={arrows} leaving={false} calm />);
    mockAsked.length = 0;
    r.rerender(<SpellArrows arrows={arrows} leaving calm />);
    expect(mockAsked).toEqual([{ to: 0, ms: 120, reduceMotion: 'never' }]);
    expect(SHOW.still).toBe(120);
  });
  it('none before the result; as the show starts back they fade as one in 200; under a finger they are gone; what comes while it leaves is not seen', () => {
    const r = render(<SpellArrows arrows={null} leaving={false} calm={false} />);
    expect([r.toJSON(), mockAsked]).toEqual([null, []]);
    r.rerender(<SpellArrows arrows={arrows} leaving={false} calm={false} />);
    expect(screen.getAllByTestId('bow-line')).toHaveLength(3);
    r.rerender(<SpellArrows arrows={arrows} leaving calm={false} />);
    expect(mockAsked.at(-1)).toMatchObject({ to: 0, ms: 200 });
    r.rerender(<SpellArrows arrows={null} leaving={false} calm={false} />);
    expect(r.toJSON()).toBeNull();
    r.unmount();
    const late = render(<SpellArrows arrows={null} leaving calm={false} />);
    late.rerender(<SpellArrows arrows={arrows} leaving calm={false} />);
    expect((StyleSheet.flatten(screen.getByTestId('spell-arrows').props.style) as { opacity: number }).opacity).toBe(0);
  });
});
