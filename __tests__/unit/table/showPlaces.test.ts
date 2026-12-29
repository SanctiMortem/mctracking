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

it('one place, 96 wide: its foot 56 above the gold line; with the lane open 44 above the lane, never nearer the top than 44; the same at the result', () => {
  const s = stageOf(stop(M({ aims: ['a'] })), places(), new Map(), at());
  expect([s.spot.width, s.spot.x + 48, s.spot.y + s.spot.height]).toEqual([96, 187.5, 60 + 300 - 56]);
  expect(s.plate.y).toBe(s.spot.y + s.spot.height + 9);
  const lane = stageOf(stop(M()), places({ laneTop: () => 260 }), new Map(), at());
  expect(lane.spot.y + lane.spot.height).toBeCloseTo(60 + 260 - 44);
  expect(stageOf(stop(M()), places({ laneTop: () => 150 }), new Map(), at()).spot.y).toBe(60 + 44);
  expect(stageOf(show(M({ dies: ['a'] })), places({ strip: 200 }), new Map(), at(), s).spot).toEqual(s.spot);
});

it('by the table\'s own scale: 0.84 on the small phone, 1.7 on a tablet', () => {
  expect(stageOf(stop(M()), places(), new Map(), at(375, 380)).spot.width).toBeCloseTo(96 * 0.84);
  expect(stageOf(stop(M()), places({ strip: 500 }), new Map(), at(1024, 900)).spot.width).toBeCloseTo(96 * 1.7);
});

it('from the box of whoever casts it, each their own; yours from your hand', () => {
  const home = (by: number) => stageOf(stop(M({ by })), places(), new Map(), at()).home;
  expect([1, 2, 3].map(home)).toEqual([{ x: 50, y: 30 }, { x: 140, y: 30 }, { x: 230, y: 30 }]);
  expect(home(0)).toEqual({ x: 187.5, y: 620 });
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
  expect(lost([{ kind: 'bounce', what: 'target' }])).toMatchObject({ fate: 'hand', to: { x: 187.5, y: 620 } });
  expect(lost([], ['a']).fate).toBe('hand');
  expect(lost([{ kind: 'exile', what: 'target' }])).toMatchObject({ fate: 'gone', grow: 1.2 });
  expect(stageOf(show(M({ aims: ['a'] })), places(), new Map(), at()).lit[0].fate).toBe('here');
});
