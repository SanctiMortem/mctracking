/** Where the live show's story stands (showPlaces.ts), part by part of its contract. */
import type { Places, Shown, Stood } from '@/components/table/BoardShow';
import type { Moment } from '@/components/table/moments';
import { stageOf } from '@/components/table/showPlaces';
import type { TableState } from '@/game';

const ALL = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const table = (field: string[], over: { hand?: string[]; effects?: unknown[]; targets?: string[] } = {}) => ({
  seq: 1, turn: 1, cards: Object.fromEntries([...ALL, 'spell'].map((i) => [i, { iid: i, defId: i, owner: i === 'spell' ? 1 : 0, controller: 0 }])), defs: {},
  players: [0, 1, 2, 3].map((seat) => ({ seat, name: `P${seat}`, zones: { battlefield: seat ? [] : field, hand: seat ? [] : over.hand ?? [] } })),
  rules: { v: 1, stack: { items: [{ id: 's1', kind: 'spell', controller: 1, source: { iid: 'spell', name: 'Spell' }, effects: over.effects ?? [], targets: { t0: (over.targets ?? []).map((iid) => ({ iid })) } }] } },
}) as unknown as TableState;
const M = (over: Partial<Moment> = {}): Moment => ({ id: 'm', kind: 'spell', sources: [{ iid: 'spell', gone: true }], items: ['s1'], name: 'Spell', by: 1, times: 1, life: [], hits: [], dies: [], leaves: [], aims: [], aimsAt: [], ...over });
const boxes = new Map([[0, { x: 300, y: 10, width: 60, height: 40 }], [1, { x: 10, y: 10, width: 80, height: 40 }], [2, { x: 100, y: 10, width: 80, height: 40 }], [3, { x: 190, y: 10, width: 80, height: 40 }]]);
const at = (width = 375, height = 560) => ({ root: { x: 0, y: 0, width, height: height + 200 }, table: { x: 0, y: 60, width, height }, boxes });
const spots = new Map(ALL.map((i, k) => [i, { x: 10 + k * 40, y: 400, width: 34, height: 48 }]));
const places = (over: Partial<Places> = {}): Places => ({ strip: 300, board: () => ({ x: 0, y: 300, width: 375, height: 260 }), card: (i) => spots.get(i) ?? null, ...over });
const show = (m: Moment, after = table(ALL), before = table(ALL)): Shown => ({ moment: m, before, after });
const stop = (m: Moment): Shown => ({ ...show(m), aim: { item: { id: 's1', targets: {}, effects: [] } } as never });

it('one place, 96 wide: its foot 56 above the gold line; the same at the result', () => {
  const s = stageOf(stop(M({ aims: ['a'] })), places(), new Map(), at());
  expect([s.spot.width, s.spot.x + 48, s.spot.y + s.spot.height]).toEqual([96, 187.5, 60 + 300 - 56]);
  expect(s.plate.y).toBe(s.spot.y + s.spot.height + 9);
  expect(s.plate.foot).toBe(60 + 300 - 8);
  expect(stageOf(show(M({ dies: ['a'] })), places({ strip: 200 }), new Map(), at(), s).spot).toEqual(s.spot);
});

it('the lane open: spell and plate never on it: over it when both fit there whole with two lines of words, else below the gold line', () => {
  const lane = (top: number, strip = 300, bottom = 58, height = 700) => stageOf(stop(M()), places({ strip, laneTop: () => top }), new Map(), { ...at(375, height), bottom });
  // Track and all: the lane's top edge less 10; the plate's foot 8 over that.
  const high = lane(260, 460);
  expect(high.plate.y + 31).toBeCloseTo(60 + 260 - 10 - 8);
  expect(high.plate.foot).toBe(60 + 260 - 10 - 8);
  expect(high.spot.y - 17).toBeGreaterThanOrEqual(60);
  const low = lane(112);
  expect(low.spot.y).toBe(60 + 300 + 12);
  expect([low.plate.y, low.plate.foot, low.spot.width]).toEqual([low.spot.y + low.spot.height + 9, null, high.spot.width]);
  // A low screen: up to the gold line and no further, so the words clear the line of what is happening.
  const tight = lane(112, 300, 58, 530);
  expect(tight.spot.y).toBeLessThan(60 + 312);
  expect(tight.spot.y).toBeGreaterThanOrEqual(60 + 300);
});

it('what it sweeps: yours, then each board that fits whole in the sixteen, the large one first; never half a board; a pile once', () => {
  const ids = Array.from({ length: 24 }, (_, i) => `x${i}`), of = (a: number, b: number) => ids.slice(a, b);
  // Seat 1's board is a small one, seat 2's the large one; yours has a pile of three.
  const t = { ...table([]), cards: Object.fromEntries(ids.map((i) => [i, { iid: i, defId: i }])), players: [of(0, 6), of(6, 14), of(14, 24), []].map((battlefield, seat) => ({ seat, name: '', zones: { battlefield, hand: [] } })) } as unknown as TableState;
  const p = places({ board: (seat) => ({ x: 0, y: 0, width: seat === 1 ? 100 : 300, height: 200 }), card: (i) => { const k = Number(i.slice(1)); return { x: (k < 3 ? 0 : k) * 20, y: 0, width: 18, height: 25 }; } });
  const s = stageOf({ ...stop(M({ aims: ids })), before: t, after: t, swept: true }, p, new Map(), at());
  // (Yours are 4 on the table, the large board 10: the small one, 8, would not fit whole.)
  expect(s.lit.map((k) => k.iid)).toEqual(['x0', ...of(3, 6), ...of(14, 24)]);
  // The large one does not fit: it stays dim, a small one that does is lit.
  const more = { ...t, players: t.players.map((q) => (q.seat === 1 ? { ...q, zones: { ...q.zones, battlefield: ['y1', 'y2'] } } : q.seat === 0 ? { ...q, zones: { ...q.zones, battlefield: of(3, 13) } } : q)) } as unknown as TableState;
  const crowd = stageOf({ ...stop(M({ aims: [...of(3, 24), 'y1', 'y2'] })), before: more, after: more, swept: true }, { ...p, card: (i) => (i[0] === 'y' ? { x: 0, y: Number(i[1]) * 40, width: 18, height: 25 } : p.card(i)) }, new Map(), at());
  expect(crowd.lit.map((k) => k.iid)).toEqual([...of(3, 13), 'y1', 'y2']);
});

it('by the table\'s own scale: 0.84 on the small phone, 1.7 on a tablet', () => {
  expect(stageOf(stop(M()), places(), new Map(), at(375, 380)).spot.width).toBeCloseTo(96 * 0.84);
  expect(stageOf(stop(M()), places({ strip: 500 }), new Map(), at(1024, 900)).spot.width).toBeCloseTo(96 * 1.7);
});

it('from the box of whoever casts it, each their own; yours from your hand', () => {
  const home = (by: number) => stageOf(stop(M({ by })), places(), new Map(), at()).home;
  expect([1, 2, 3].map(home)).toEqual([{ x: 50, y: 30 }, { x: 140, y: 30 }, { x: 230, y: 30 }]);
  expect(home(0)).toEqual({ x: 187.5, y: 60 + 560 - 58 * 0.45 - 2 });
});

it('up to five it is aimed at, one step larger; what it sweeps, up to sixteen, at its own size', () => {
  expect(stageOf(stop(M({ aims: ALL })), places(), new Map(), at()).lit.map((k) => k.grow)).toEqual([1.2, 1.2, 1.2, 1.2, 1.2]);
  expect(stageOf({ ...stop(M({ aims: ALL })), swept: true }, places(), new Map(), at()).lit.map((k) => k.grow)).toEqual(ALL.map(() => 1));
});

it('the result: a line from the spell\'s foot to each, up to six; none before it happened', () => {
  const first = stageOf(stop(M({ aims: ['a'] })), places(), new Map(), at());
  expect(first.lines).toEqual([]);
  const s = stageOf(show(M({ dies: ['a'] }), table(ALL.slice(1)), table(ALL, { targets: ['a'] })), places(), new Map([['a', spots.get('a') as Stood]]), at(), first);
  expect(s.lines).toEqual([{ x1: 187.5, y1: 60 + 300 - 56, x2: 27, y2: 60 + 424 }]);
  expect(s.lit.map((k) => [k.iid, k.fate, k.box])).toEqual([['a', 'dead', first.lit[0].box]]);
  expect(stageOf(show(M({ aims: ['a', 'b', 'c'], life: [{ seat: 0, n: -3 }, { seat: 2, n: -3 }, { seat: 3, n: -3 }, { seat: 1, n: 3 }] })), places(), new Map(), at()).lines).toHaveLength(6);
});

it('a spell that hits a player: the line goes to their box, with the number', () => {
  const s = stageOf(show(M({ life: [{ seat: 2, n: -3 }], aimsAt: [2] })), places(), new Map(), at());
  expect(s.lit).toEqual([]);
  expect([s.lines.length, s.lines[0].x2, s.nums]).toEqual([1, 140, [expect.objectContaining({ n: -3, x: 140 })]]);
});

it('bounced: to its owner\'s hand; exiled: only pale; a creature that stays is said to', () => {
  const lost = (effects: unknown[], hand: string[] = []) => stageOf(show(M({ leaves: ['a'] }), table(ALL.slice(1), { hand }), table(ALL, { targets: ['a'], effects })), places(), new Map([['a', spots.get('a') as Stood]]), at()).lit[0];
  expect(lost([{ kind: 'bounce', what: 'target' }])).toMatchObject({ fate: 'hand', to: { x: 187.5, y: 60 + 560 - 58 * 0.45 - 2 } });
  expect(lost([], ['a']).fate).toBe('hand');
  expect(lost([{ kind: 'exile', what: 'target' }])).toMatchObject({ fate: 'gone', grow: 1.2 });
  expect(stageOf(show(M({ aims: ['a'] })), places(), new Map(), at()).lit[0].fate).toBe('here');
});
