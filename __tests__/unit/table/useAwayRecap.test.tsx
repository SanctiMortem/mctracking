/** Leaving and coming back (useAwayRecap.ts) together with the live show: what plays, what waits for the button. */
import { act, renderHook } from '@testing-library/react-native';

import type { Places } from '@/components/table/BoardShow';
import { useBoardShow } from '@/components/table/BoardShow';
import { setBookmarkStore } from '@/components/table/tableBookmark';
import { OFFER_MS, useAwayRecap, useVisit } from '@/components/table/useAwayRecap';
import type { TableState } from '@/game';

const files = new Map<string, string>();
const places: Places = { strip: 300, board: (seat) => ({ x: 0, y: seat * 100, width: 390, height: 100 }), card: (iid) => ({ x: iid.length, y: 0, width: 50, height: 70 }) };
const at = (seq: number, life = 40, field = ['bear']) => ({
  seq, turn: 3, phase: 'playing', activeSeat: 1, cards: { bear: { iid: 'bear', defId: 'bear', controller: 0 } }, defs: { bear: { id: 'bear', name: 'Bear', typeLine: 'Creature' } },
  players: [{ seat: 0, name: 'Me', life, lost: null, zones: { battlefield: field, graveyard: [] } }, { seat: 1, name: 'Ana', life: 40, lost: null, zones: { battlefield: [], graveyard: [] } }],
}) as unknown as TableState;
interface P { s: TableState; here: boolean; busy: boolean; on: boolean }
const clearFeed = jest.fn();
const mount = (p: Partial<P> = {}, seat = 1) => renderHook(({ s, here, busy, on }: P) => {
  const v = useVisit(s, places, { id: 'game', here }, seat);
  const show = useBoardShow(s, places, { on: false, hold: busy || v.catching });
  return { v, show, ...useAwayRecap(s, places, v.back, { on, hold: busy, show, clearFeed }) };
}, { initialProps: { s: at(1), here: true, busy: false, on: true, ...p } });
const pass = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  jest.useFakeTimers();
  files.clear(); clearFeed.mockClear();
  setBookmarkStore({ read: async (k) => files.get(k) ?? null, write: (k, v) => { files.set(k, v); }, remove: (k) => { files.delete(k); } });
});
afterEach(() => { jest.useRealTimers(); setBookmarkStore(undefined); });
const base = { here: true, busy: false, on: true };

it('plays once the table has caught up, and not again', async () => {
  const { result, rerender } = mount();
  await pass(0);
  rerender({ ...base, s: at(1), here: false });
  expect(result.current.v.catching).toBe(true);
  await pass(60_000);
  // It comes in pieces: one recap of all of it.
  rerender({ ...base, s: at(4, 37) });
  await pass(300);
  rerender({ ...base, s: at(5, 33, []) });
  await pass(300);
  expect(result.current.show.now).toBeNull();
  await pass(500);
  expect(result.current.show.now?.moment).toMatchObject({ kind: 'away', life: [{ seat: 0, n: -7 }], leaves: ['bear'] });
  expect(result.current.show.gone.get('bear')).toEqual({ x: 4, y: 0, width: 50, height: 70 });
  expect(clearFeed).toHaveBeenCalledTimes(1);
  expect(result.current.offer).toBeNull();
  act(() => { result.current.show.now!.end!(); result.current.show.done(result.current.show.now!.moment.id); });
  expect(result.current.show.now).toBeNull();
  expect(result.current.offer).toBeNull();
});

it('a glance elsewhere: nothing, and the line under the board keeps its plays', async () => {
  const { result, rerender } = mount();
  await pass(0);
  rerender({ ...base, s: at(1), here: false });
  await pass(3000);
  rerender({ ...base, s: at(2, 30) });
  await pass(3000);
  expect(result.current.show.now).toBeNull();
  expect(result.current.offer).toBeNull();
  expect(result.current.v.catching).toBe(false);
  expect(clearFeed).not.toHaveBeenCalled();
});

it('a question waits: the button starts it; cut short, the button is back; then it is old', async () => {
  const { result, rerender } = mount();
  await pass(0);
  rerender({ ...base, s: at(1), here: false });
  await pass(60_000);
  rerender({ ...base, s: at(2, 30), busy: true });
  await pass(1000);
  expect(result.current.show.now).toBeNull();
  act(() => result.current.offer!());
  expect(result.current.show.now?.moment.kind).toBe('away');
  act(() => result.current.show.stop());
  expect(result.current.offer).not.toBeNull();
  await pass(OFFER_MS);
  expect(result.current.offer).toBeNull();
});

it('switched off: the board as it is', async () => {
  const { result, rerender } = mount({ on: false });
  await pass(0);
  rerender({ ...base, on: false, s: at(1), here: false });
  await pass(60_000);
  rerender({ ...base, on: false, s: at(2, 30) });
  await pass(1000);
  expect(result.current.show.now).toBeNull();
  expect(result.current.offer).toBeNull();
});

it('the screen closed and opened again: from where it was left; another seat on this phone gets nothing', async () => {
  const a = mount();
  await pass(0);
  a.unmount();
  await pass(60_000);
  const other = mount({ s: at(6, 20) }, 0);
  await pass(0);
  await pass(1000);
  expect(other.result.current.show.now).toBeNull();
  const b = mount({ s: at(6, 20) });
  await pass(0);
  await pass(1000);
  expect(b.result.current.show.now?.moment.life).toEqual([{ seat: 0, n: -20 }]);
});
