/**
 * What dies has a skull, never a dagger or a cross (the owner, 2026-12-28, asked twice: one was left where the live
 * show draws, as lines and not as a letter, so no search for the sign found it).
 */
const mockRoot = { x: 0, y: 0, width: 390, height: 700 };
jest.mock('@/components/table/showSpots', () => ({ ...jest.requireActual('@/components/table/showSpots'), measured: async () => mockRoot, playerBox: async () => ({ x: 10, y: 10, width: 80, height: 40 }) }));
jest.mock('@/hooks/useReduceMotion', () => ({ useReduceMotion: () => true }));
jest.mock('@/components/table/BoardCard', () => ({ BoardCard: () => null, CARD_RATIO: 1.4 }));

import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { act, render, screen } from '@testing-library/react-native';
import { useRef } from 'react';
import type { View } from 'react-native';
import { Path } from 'react-native-svg';

import { aimOf, BoardShow, type Places } from '@/components/table/BoardShow';
import { SKULL } from '@/components/table/skull';

it('a creature that dies of a hit: a skull on the card itself, once its arrow has landed, read out as "it dies"', async () => {
  jest.useFakeTimers();
  const cards = ['a', 'b'];
  const state = { seq: 2, turn: 1, cards: Object.fromEntries(cards.map((i) => [i, { iid: i, defId: i, controller: 1 }])), defs: Object.fromEntries(cards.map((i) => [i, { id: i, name: i }])), players: [{ seat: 0, name: 'Me', zones: { battlefield: [] } }, { seat: 1, name: 'A', zones: { battlefield: cards } }] };
  const places: Places = { strip: 300, board: () => ({ x: 0, y: 300, width: 390, height: 300 }), card: (iid) => ({ x: iid === 'a' ? 20 : 200, y: iid === 'a' ? 60 : 420, width: 50, height: 70 }) };
  const moment = { id: 'm', kind: 'combat', sources: [], name: 'A', by: 1, times: 1, items: [], life: [], hits: [], dies: ['b'], leaves: [], aims: [], aimsAt: [], strikes: [{ from: 'a', to: 'b', n: 3 }] };
  const show = { now: { moment, before: state, after: state }, store: { subscribe: () => () => {}, version: () => 0 }, done: () => {}, gone: new Map([['b', places.card('b')]]), aim: null, aimKey: 0 } as never;
  function Table() { const r = useRef<View>(null); return <BoardShow show={show} places={places} tableRef={r} bottom={60} />; }
  render(<Table />);
  await act(async () => { jest.advanceTimersByTime(300); for (let i = 0; i < 6; i++) await Promise.resolve(); });
  // On the card alone (its dark edge, then itself): none at the arrow's tip (BOWED_ARROWS_CONTRACT.md, 2026-12-30).
  expect(screen.UNSAFE_getAllByType(Path as never).filter((n) => n.props.d === SKULL)).toHaveLength(2);
  expect(screen.getAllByTestId('on-landing').map((n) => n.props.at)).toEqual([140, 140, 140]); // (the red pool under it, its fade, its skull)
  expect(screen.getByTestId('show-mark-dies').props.accessibilityLabel).toBe('it dies');
  jest.useRealTimers();
});

it.each([['destroy', 'show-mark-dies'], ['damage', null]])('stopped before a spell that says %s: the mark on its target is %s', async (kind, mark) => {
  jest.useFakeTimers();
  const state = { seq: 2, turn: 1, cards: { a: { iid: 'a', defId: 'a', controller: 0 }, z: { iid: 'z', defId: 'z', controller: 1 } }, defs: { a: { id: 'a', name: 'A' }, z: { id: 'z', name: 'Z' } }, players: [{ seat: 0, name: 'Me', zones: { battlefield: ['a'] } }, { seat: 1, name: 'Ana', zones: { battlefield: [] } }] };
  const item = { id: 's1', kind: 'spell', controller: 1, source: { iid: 'z', oracleId: null, name: 'Z' }, ability: null, effects: [{ kind, what: 'target', amount: 3 }], targets: { t0: [{ iid: 'a' }] }, text: 'Z', origin: 'engine' };
  const show = { now: aimOf({ item, why: 'card', iid: 'a' } as never, state as never), store: { subscribe: () => () => {}, version: () => 0 }, done: () => {}, gone: new Map(), aim: null, aimKey: 0 } as never;
  const places: Places = { strip: 300, board: () => ({ x: 0, y: 300, width: 390, height: 300 }), card: (iid) => (iid === 'a' ? { x: 200, y: 420, width: 50, height: 70 } : null) };
  function Table() { const r = useRef<View>(null); return <BoardShow show={show} places={places} tableRef={r} bottom={60} />; }
  render(<Table />);
  await act(async () => { jest.advanceTimersByTime(300); for (let i = 0; i < 6; i++) await Promise.resolve(); });
  expect(screen.getByTestId('show-hit-a')).toBeTruthy();
  expect(screen.queryAllByTestId(/^show-mark-/).map((n) => n.props.testID)).toEqual(mark ? [mark] : []);
  jest.useRealTimers();
});

it('no dagger or cross as a letter, in the app or in its words', () => {
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.(tsx?|json)$/.test(e.name) ? [join(dir, e.name)] : []));
  const root = join(__dirname, '../../..');
  const found = ['app', 'components', 'hooks', 'locales', 'game', 'services'].flatMap((d) => files(join(root, d))).filter((f) => /[\u2020\u2021\u271D-\u271F\u2626\u2628]|DAGGER/.test(readFileSync(f, 'utf8')));
  expect(found).toEqual([]);
});
