/** Where a card stood in the combat lane, once it is gone (laneSpots.ts, BoardShow.tsx): never over another card. */
import { type Places, sceneOf } from '@/components/table/BoardShow';
import { clearOf } from '@/components/table/laneSpots';
import type { Moment } from '@/components/table/moments';
import type { TableState } from '@/game';

const TABLE = { x: 0, width: 375 };
const box = (x: number, y = 100) => ({ x, y, width: 34, height: 48 });
const over = (a: ReturnType<typeof box>, b: ReturnType<typeof box>) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

it('nothing there: exactly where it stood; another row does not count', () => {
  expect(clearOf(box(100), [], TABLE)).toEqual(box(100));
  expect(clearOf(box(100), [box(100, 200), box(140)], TABLE)).toEqual(box(100));
});

it('the others closed up into its place: just beside them, on the nearer side, and on the table', () => {
  expect(clearOf(box(100), [box(118)], TABLE).x).toBe(118 - 34 - 3);
  expect(clearOf(box(100), [box(82)], TABLE).x).toBe(82 + 34 + 3);
  // (No room at the edge: the other side.)
  expect(clearOf(box(4), [box(12)], TABLE).x).toBe(12 + 34 + 3);
  // (Another player's side is not crossed into.)
  expect(clearOf(box(100), [box(82)], { x: 0, width: 140 }).x).toBe(82 - 34 - 3);
  const row = [box(60), box(97), box(134)];
  expect(row.some((o) => over(clearOf(box(100), row, TABLE), o))).toBe(false);
});

it('the lane closed with it (the last attacker): beside whatever lies there now; summed up later it is counted, not drawn', () => {
  const t = (field: string[]) => ({ cards: { x: { iid: 'x' }, y: { iid: 'y' } }, players: [{ seat: 0, name: 'Me', zones: { battlefield: field } }, { seat: 1, name: 'Ana', zones: { battlefield: [] } }] }) as unknown as TableState;
  let open = false;
  const lies = box(100), places: Places = { strip: 300, board: (s) => ({ x: 0, y: s ? 0 : 300, width: 375, height: 300 }), card: () => null, lane: () => open, all: () => [lies] };
  const at = { root: { x: 0, y: 0, width: 375, height: 700 }, table: { x: 0, y: 0, width: 375, height: 600 }, boxes: new Map(), bottom: 0 };
  const m = (kind: Moment['kind']): Moment => ({ id: 'm', kind, sources: [], name: '', by: 1, times: 1, items: [], life: [], hits: [], dies: ['x'], leaves: [], aims: [], aimsAt: [] });
  const scene = (kind: Moment['kind']) => sceneOf({ moment: m(kind), before: t(['x', 'y']), after: t(['y']) }, places, new Map([['x', { ...box(110), lane: { x: 0, width: 375 } }]]), at);
  const [ghost] = scene('deaths').looks;
  expect([ghost.as, ghost.box.y, over(ghost.box as never, lies)]).toEqual(['dead', 100, false]);
  expect([scene('turn').looks, scene('turn').tallies.map((w) => w.n)]).toEqual([[], [1]]);
  open = true;
  expect(scene('turn').looks).toHaveLength(1);
});
