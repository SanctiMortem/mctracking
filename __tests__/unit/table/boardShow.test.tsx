/** The live show (BoardShow.tsx): when it runs, when it keeps quiet, and where things are drawn. */
import { act, renderHook } from '@testing-library/react-native';

import { momentWords, type Places, sceneOf, useBoardShow } from '@/components/table/BoardShow';
import type { Moment } from '@/components/table/moments';
import type { TableState } from '@/game';
import en from '@/locales/en.json';
import es from '@/locales/es.json';
import { getBoardShow, nextBoardShow, setBoardShow } from '@/services/labs/boardShow';

const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => mockStore.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => { mockStore.set(k, v); },
  deleteItemAsync: async (k: string) => { mockStore.delete(k); },
}));
const mockBetween = jest.fn();
jest.mock('@/components/table/moments', () => ({ ...jest.requireActual('@/components/table/moments'), momentsBetween: (...a: unknown[]) => mockBetween(...a) }));

const CARD = { x: 100, y: 200, width: 50, height: 70 };
const places: Places = { strip: 300, board: (seat) => (seat < 3 ? { x: 0, y: seat ? 0 : 300, width: 390, height: 300 } : null), card: (iid) => (iid === 'far' ? null : CARD) };
const at = (seq: number, field: string[] = ['a', 'b'], turn = 1) => ({
  seq, turn, cards: Object.fromEntries([...field, 'dead'].map((i) => [i, { iid: i, defId: i }])), defs: Object.fromEntries([...field, 'dead'].map((i) => [i, { id: i, name: i.toUpperCase() }])),
  players: [{ seat: 0, name: 'Me', zones: { battlefield: [] } }, { seat: 1, name: 'Ana', zones: { battlefield: field } }, { seat: 2, name: 'Beto', zones: { battlefield: [] } }],
}) as unknown as TableState;
const M = (over: Partial<Moment> = {}): Moment => ({ id: 'm', kind: 'triggered', sources: [{ iid: 'a', gone: false }], name: 'A', by: 1, times: 1, items: [], life: [{ seat: 0, n: -2 }], hits: [], dies: [], leaves: [], aims: [], aimsAt: [], ...over });
type P = { s: TableState; on: boolean; hold: boolean };
const mount = (p: Partial<P> = {}) => renderHook(({ s, on, hold }: P) => useBoardShow(s, places, { on, hold }), { initialProps: { s: at(1), on: true, hold: false, ...p } });

beforeEach(() => { mockBetween.mockReset().mockReturnValue([]); mockStore.clear(); });

it('shows nothing until switched on, and remembers the setting; a phone that had it on keeps seeing things', async () => {
  expect(await getBoardShow()).toBe('off');
  for (const m of ['all', 'off', 'stops'] as const) { await setBoardShow(m); expect(await getBoardShow()).toBe(m); }
  mockStore.set('labs_board_show', 'on');
  expect(await getBoardShow()).toBe('stops');
  expect([nextBoardShow('stops'), nextBoardShow('all'), nextBoardShow('off')]).toEqual(['all', 'off', 'stops']);
});

it('plays what happened one by one; a touch or an undo ends it', () => {
  const { result, rerender } = mount();
  mockBetween.mockReturnValue([M({ id: '1' }), M({ id: '2' })]);
  rerender({ s: at(2), on: true, hold: false });
  expect(result.current.now?.moment.id).toBe('1');
  act(() => result.current.done('1'));
  expect(result.current.now?.moment.id).toBe('2');
  act(() => result.current.stop());
  expect(result.current.now).toBeNull();
  rerender({ s: at(3), on: true, hold: false });
  expect(result.current.now).not.toBeNull();
  rerender({ s: at(2), on: true, hold: false });
  expect(result.current.now).toBeNull();
});

it('says nothing while off, or while something is open; what it missed is not played later', () => {
  mockBetween.mockReturnValue([M()]);
  const { result, rerender } = mount({ on: false });
  rerender({ s: at(2), on: false, hold: false });
  expect(result.current.now).toBeNull();
  rerender({ s: at(3), on: true, hold: true });
  expect(result.current.now).toBeNull();
  rerender({ s: at(3), on: true, hold: false });
  expect(result.current.now).toBeNull();
  rerender({ s: at(4), on: true, hold: false });
  expect(result.current.now).not.toBeNull();
  rerender({ s: at(4), on: true, hold: true });
  expect(result.current.now).toBeNull();
});

it('remembers where a card stood before it left', () => {
  const { result, rerender } = mount();
  mockBetween.mockReturnValue([M({ dies: ['b'] })]);
  rerender({ s: at(2, ['a']), on: true, hold: false });
  expect(result.current.gone.get('b')).toEqual(CARD);
});

const screen = { root: { x: 0, y: 0, width: 390, height: 800 }, table: { x: 0, y: 60, width: 390, height: 600 }, bottom: 60, boxes: new Map([[0, { x: 300, y: 10, width: 60, height: 40 }], [2, { x: 420, y: 10, width: 80, height: 40 }]]) };
const scene = (m: Moment, gone = new Map([['dead', { x: 20, y: 400, width: 50, height: 70 }]])) => sceneOf({ moment: m, before: at(1, ['a', 'b', 'dead']), after: at(2) }, places, gone, screen);

it('draws the card over its place, an arrow and the number at the player, and crosses out what died', () => {
  const s = scene(M({ life: [{ seat: 0, n: -2 }, { seat: 1, n: 2 }], dies: ['dead'], times: 3 }));
  expect(s.looks.map((l) => [l.iid, l.as, l.times])).toEqual([['dead', 'dead', undefined], ['a', 'did', 3]]);
  const did = s.looks[1].box;
  expect([did.x + did.width / 2, did.y + did.height / 2]).toEqual([125, 295]);
  // (The arrow says the damage, its tip under the player's box; the life gained has its number there: name and life stay readable.)
  expect(s.arrows.map((a) => [a.n, a.red, a.bow.to])).toEqual([[2, true, { x: 312, y: 51 }]]);
  expect(s.nums).toEqual([expect.objectContaining({ key: 'n1', n: 2 })]);
  expect(s.lines.map((l) => l.tone)).toEqual(['bad', 'bad', 'good']);
});

it('a number goes to a player’s board when their box is scrolled away; one nobody can place is left out', () => {
  const s = scene(M({ life: [{ seat: 2, n: 1 }, { seat: 3, n: 1 }] }));
  expect(s.nums).toEqual([expect.objectContaining({ key: 'n2', x: 195, y: 210 })]);
});

it('a spell, or cards out of sight, are shown once by their player’s board; the words keep off the cards', () => {
  const s = scene(M({ kind: 'spell', sources: [{ iid: 'far', gone: false }, { iid: 'far', gone: false }], life: [] }));
  expect(s.looks).toHaveLength(1);
  const { box } = s.looks[0];
  expect(box.x).toBeGreaterThanOrEqual(0);
  const low = sceneOf({ moment: M(), before: at(1), after: at(2) }, { ...places, card: () => ({ x: 170, y: 270, width: 50, height: 70 }) }, new Map(), screen);
  const b = low.looks[0].box;
  // (Near the line between the boards, and off the card but for a sliver of its edge.)
  expect(low.strip.y + 20 <= b.y + 6 || low.strip.y - 20 >= b.y + b.height - 6).toBe(true);
});

it('a card the small boards don’t draw is shown on its player’s board, so the arrow has an end', () => {
  const s = scene(M({ life: [], leaves: ['dead'] }), new Map());
  expect(s.looks.map((l) => [l.iid, l.as])).toEqual([['dead', 'left'], ['a', 'did']]);
  expect(s.lines).toHaveLength(1);
});

it('says whose it was and what came of it, and both languages have every word', () => {
  const s = { before: at(1, ['a', 'dead']), after: at(2) };
  expect(momentWords(M({ times: 9 }), s).name).toBe('A ×9 (Ana)');
  expect(Object.keys(es.table.show)).toEqual(Object.keys(en.table.show));
  const flat = (o: object, pre = ''): [string, string][] => Object.entries(o).flatMap(([k, v]) => (typeof v === 'string' ? [[pre + k, v] as [string, string]] : flat(v, `${pre}${k}.`)));
  const spanish = new Map(flat(es.table.show));
  expect([...spanish.keys()]).toEqual(flat(en.table.show).map(([k]) => k));
  for (const [k, v] of flat(en.table.show)) expect((spanish.get(k)!.match(/{{\w+}}/g) ?? []).sort()).toEqual((v.match(/{{\w+}}/g) ?? []).sort());
});

it('a card whose place is not known is as wide as its board’s cards now, never under 42 nor over 120, side by side', () => {
  const at3 = { ...screen, root: { x: 0, y: 0, width: 1024, height: 1366 }, table: { x: 0, y: 60, width: 1024, height: 1200 } };
  const drawn = (widths: Record<string, [number, boolean?]>, dies = ['dead']) => {
    const P: Places = { strip: 600, board: () => ({ x: 0, y: 0, width: 800, height: 600 }), card: (iid) => (widths[iid] ? { x: 0, y: 0, width: widths[iid][0], height: 1, ...(widths[iid][1] ? { lane: 'top' as never } : {}) } : null) };
    return sceneOf({ moment: M({ kind: 'deaths', sources: [], life: [], dies }), before: at(1, ['a', 'b', 'dead', 'dead2']), after: at(2) }, P, new Map(), at3).looks.map((l) => l.box);
  };
  expect(([[94], [35], [300]] as [number][]).map((w) => drawn({ a: w })[0].width)).toEqual([94, 42, 120]);
  // The board's own before one standing in the lane; the lane's when there is no other; nobody left: the least.
  expect([drawn({ a: [60, true], b: [94] }), drawn({ a: [60, true] }), drawn({})].map((b) => b[0].width)).toEqual([94, 60, 42]);
  const [one, two] = drawn({ a: [94] }, ['dead', 'dead2']).sort((x, y) => x.x - y.x);
  expect(two.x - one.x).toBeCloseTo(98);
  expect(drawn({ a: [94] })[0].x + 47).toBe(400);
  // On a phone, as it was.
  expect(drawn({ a: [41] })[0]).toEqual({ x: 379, y: 60 + 300 - (42 * drawn({ a: [41] })[0].height) / 84, width: 42, height: drawn({ a: [41] })[0].height });
});
