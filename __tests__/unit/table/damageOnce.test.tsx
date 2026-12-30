/** A creature's damage is said once: by the show when it tells the fight, by the number floating up from the card when it does not (combatLook.tsx, BoardShow.tsx `saidBy`). */
import { act, render, screen } from '@testing-library/react-native';
import { memo } from 'react';
import { Text } from 'react-native';

import { type Shown, saidBy, useBoardShow, type Places } from '@/components/table/BoardShow';
import { FloatingHits, useHit } from '@/components/table/combatLook';
import type { TableState } from '@/game';
import type { BoardShowMode } from '@/services/labs/boardShow';

jest.mock('@/rules/engine/live', () => ({ ...jest.requireActual('@/rules/engine/live'), snapshotOf: (s: { rules?: unknown }) => s.rules ?? null }));

const places: Places = { strip: 300, board: () => null, card: () => null };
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

it('what the show draws no number for still has its own', () => {
  const shown = (strikes: { from: string; to: string; n: number }[]) => saidBy([{ moment: { kind: 'combat', strikes } } as never as Shown]);
  expect(shown([1, 2, 3, 4, 5, 6, 7].map((n) => ({ from: `f${n}`, to: `t${n}`, n }))).has('t7')).toBe(false);
  // The same pair twice in one step is one stroke with the first number: not all of it is said.
  expect(shown([{ from: 'a', to: 'b', n: 2 }, { from: 'a', to: 'b', n: 2 }]).get('b')).toBe(2);
  expect(saidBy([{ moment: { kind: 'spell', strikes: [{ from: 'a', to: 'b', n: 3 }] } } as never as Shown]).size).toBe(0);
});
