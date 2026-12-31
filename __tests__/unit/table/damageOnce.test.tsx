/** A creature's damage is said once: by the show when it tells the fight, by the number floating up from the card when it does not (combatLook.tsx, BoardShow.tsx `saidBy`). */
import { act, render, screen } from '@testing-library/react-native';
import { memo } from 'react';
import { Text } from 'react-native';

import { type Places, sceneOf, type Shown, saidBy, useBoardShow } from '@/components/table/BoardShow';
import { FloatingHits, useHit } from '@/components/table/combatLook';
import type { TableState } from '@/game';
import type { BoardShowMode } from '@/services/labs/boardShow';

jest.mock('@/rules/engine/live', () => ({ ...jest.requireActual('@/rules/engine/live'), snapshotOf: (s: { rules?: unknown }) => s.rules ?? null }));

const BOX = { x: 100, y: 200, width: 50, height: 70 };
const places: Places = { strip: 300, board: () => ({ x: 0, y: 0, width: 390, height: 600 }), card: () => BOX };
const S = (seq: number, dealt: [string, string, number][]) => ({
  seq, turn: 1, phase: 'playing', activeSeat: 1, defs: {}, cards: Object.fromEntries(['a', 'b', 'c'].map((iid) => [iid, { iid, defId: iid, controller: iid === 'b' ? 0 : 1 }])),
  players: [0, 1, 2].map((seat) => ({ seat, name: `P${seat}`, life: 40, zones: { battlefield: seat === 0 ? ['b'] : seat === 1 ? ['a', 'c'] : [], graveyard: [] } })),
  rules: { stack: { items: [], history: [], priority: null }, overlay: {
    memory: { turn: 1, events: dealt.map(([from, to, amount]) => ({ kind: 'damage', combat: true, amount, source: { iid: from, controller: 1 }, toObj: { iid: to } })) },
    combat: { attackingSeat: 1, dealt: dealt.map(([from, to, amount]) => ({ from, to: { iid: to }, amount })) } } },
}) as never as TableState;

const drawn: Record<string, number> = {};
const Card = memo(function Card({ id }: { id: string }) { drawn[id] = (drawn[id] ?? 0) + 1; const h = useHit(id); return <Text testID={id}>{h ? `−${h.n}` : 'calm'}</Text>; });
const cards = <><Card id="a" /><Card id="b" /><Card id="c" /></>;
function Table({ s, mode, hold = false, lane = false }: { s: TableState; mode: BoardShowMode; hold?: boolean; lane?: boolean }) {
  const show = useBoardShow(s, places, { on: mode !== 'off', mode, hold, lane });
  return <FloatingHits state={s} on show={mode} said={show.said}>{cards}</FloatingHits>;
}
const says = () => ['a', 'b', 'c'].map((i) => screen.getByTestId(i).props.children);
const one: [string, string, number][] = [['a', 'b', 6], ['b', 'a', 6]];
const after = (p: Partial<Parameters<typeof Table>[0]> & { mode: BoardShowMode }) => { const r = render(<Table s={S(1, [])} {...p} />); r.rerender(<Table s={S(2, one)} {...p} />); return r; };

it('the show tells the fight: no number floats beside it, and no card is drawn for it', () => {
  for (const mode of ['all', 'stops'] as const) {
    for (const k of Object.keys(drawn)) delete drawn[k];
    const r = after({ mode });
    expect(says()).toEqual(['calm', 'calm', 'calm']);
    expect(drawn).toEqual({ a: 1, b: 1, c: 1 });
    r.unmount();
  }
});

it('the show is off, or kept quiet by something open, or another tells the fight: the number floats', () => {
  for (const p of [{ mode: 'off' }, { mode: 'all', hold: true }, { mode: 'all', lane: true }] as const) {
    const r = after(p);
    expect(says()).toEqual(['−6', '−6', 'calm']);
    r.unmount();
  }
});

it('a second step of the same fight while the first is still told: once too; and nothing comes up late', () => {
  const r = after({ mode: 'all' });
  r.rerender(<Table s={S(3, [...one, ['c', 'b', 2]])} mode="all" />);
  expect(says()).toEqual(['calm', 'calm', 'calm']);
  r.rerender(<Table s={S(4, [...one, ['c', 'b', 2]])} mode="all" />);
  act(() => {});
  expect(says()).toEqual(['calm', 'calm', 'calm']);
});

type Strike = { from: string; to: string; n: number };
const table = { players: [], cards: {} } as never as TableState;
const fight = (strikes: Strike[], over: object = {}): Shown => ({ moment: { id: 'm', kind: 'combat', sources: [], name: '', by: 1, times: 1, items: [], life: [], hits: [], dies: [], leaves: [], aims: [], aimsAt: [], strikes, ...over } as never, before: table, after: table });
/** What the show writes at each creature, off the picture it draws. */
const written = (s: Shown, p = places) => {
  const at = { x: 0, y: 0, width: 390, height: 600 }, to = new Map<string, number>();
  for (const a of sceneOf(s, p, new Map(), { root: at, table: at, boxes: new Map(), bottom: 0 }).arrows) { const iid = /^k.*>(.*)$/.exec(a.key)?.[1]; if (iid) to.set(iid, (to.get(iid) ?? 0) + a.n!); }
  return to;
};
const said = (s: Shown, p = places) => { const it = saidBy([s], p, new Map()); expect(it).toEqual(written(s, p)); return it; };
const each = (ns: number[]) => ns.map((n, i) => ({ from: `f${i}`, to: `t${i}`, n }));

it('more hits than the show draws: the six largest are said, and the others keep their own number', () => {
  expect([...said(fight(each([1, 2, 3, 4, 5, 6, 9])))]).toEqual([['t1', 2], ['t2', 3], ['t3', 4], ['t4', 5], ['t5', 6], ['t6', 9]]);
  // A hit on a player takes one of the six places.
  const hurt = fight(each([1, 2, 3, 4, 5, 6]), { sources: [{ iid: 'x', gone: false }], hits: [{ iid: 'x', seat: 0, n: 8 }], life: [{ seat: 0, n: -8 }] });
  expect([...said(hurt).keys()]).toEqual(['t1', 't2', 't3', 't4', 't5']);
});

it('a creature that struck twice: all it dealt is said, and it counts as one', () => {
  expect(said(fight([{ from: 'a', to: 'b', n: 2 }, { from: 'c', to: 'b', n: 1 }, { from: 'a', to: 'b', n: 2 }])).get('b')).toBe(5);
  // Its two strikes together are among the largest, each alone would not be.
  const twice = said(fight([...each([3, 3, 3, 3, 3, 3]), { from: 'a', to: 'b', n: 2 }, { from: 'a', to: 'b', n: 2 }]));
  expect(twice.get('b')).toBe(4);
  expect(twice.has('t5')).toBe(false);
});

it('what has no place on the table has no arrow, and is not said', () => {
  const p: Places = { ...places, card: (i) => (i === 't6' ? null : BOX) };
  expect([...said(fight(each([1, 2, 3, 4, 5, 6, 9])), p).keys()]).toEqual(['t0', 't1', 't2', 't3', 't4', 't5']);
});

it('only a fight says it', () => {
  expect(saidBy([fight([{ from: 'a', to: 'b', n: 3 }], { kind: 'spell' })], places, new Map()).size).toBe(0);
});
