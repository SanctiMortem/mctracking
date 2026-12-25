/**
 * Table games: the other players' plays come up on the line above the buttons ("Ana cast", "Ana played", "Ana's
 * trigger"), one card each (a spell resolving isn't shown twice), face-down cards by words only.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { EventLine } from '@/components/table/EventLine';
import { playsBetween, usePlayFeed } from '@/components/table/PlayFeed';
import type { TableState } from '@/game';
import { apply } from '@/game';
import { LiveTable } from '../rules/liveTable';

const CARDS = {
  Forest: ['Basic Land — Forest', ''] as [string, string],
  Heal: ['Instant', 'You gain 5 life.'] as [string, string],
  Bear: ['Creature — Bear', '', ['2', '2']] as [string, string, [string, string]],
};

describe('what the other players just did', () => {
  it('a spell cast, then resolving: one pop-up; a land played; a face-down card in words only', () => {
    const g = new LiveTable(CARDS, [[], ['Heal', 'Bear', 'Forest']]);
    g.t = { ...g.t, activeSeat: 1 }; // Ana's turn
    g.act({ kind: 'start' });
    const t0 = g.t;
    g.act({ kind: 'cast', seat: 1, iid: g.hand('Bear', 1) });
    expect(playsBetween(t0, g.t).map((p) => p.caption)).toEqual(['Ana cast Bear']);
    const t1 = g.t;
    g.act({ kind: 'pass', seat: 1 }).act({ kind: 'pass', seat: 0 });
    expect(g.field('Bear', 1)).toHaveLength(1);
    expect(playsBetween(t1, g.t)).toEqual([]); // the Bear resolving: already shown when cast
    const t2 = g.t;
    g.t = apply(g.t, { type: 'move', seat: 1, iids: [g.hand('Forest', 1)], to: 'battlefield' });
    expect(playsBetween(t2, g.t).map((p) => p.caption)).toEqual(['Ana played Forest']);
    const t3 = g.t;
    g.t = apply(g.t, { type: 'flip', seat: 1, iid: g.field('Bear', 1)[0], faceDown: true });
    g.t = apply(g.t, { type: 'move', seat: 1, iids: [g.hand('Heal', 1)], to: 'battlefield', faceDown: true });
    expect(playsBetween(t3, g.t)).toEqual([{ id: expect.any(String), iid: null, caption: 'Ana played a face-down card' }]);
  });

  it('on the line above the buttons; tapping it opens the card; another turn and it is no longer the news', () => {
    jest.useFakeTimers();
    const g = new LiveTable(CARDS, [[], ['Bear']]);
    g.t = { ...g.t, activeSeat: 1 };
    g.act({ kind: 'start' });
    const before = g.t;
    g.act({ kind: 'cast', seat: 1, iid: g.hand('Bear', 1) });
    const after = g.t;
    const open = jest.fn();
    function Harness({ state }: { state: TableState }) {
      const [plays, drop] = usePlayFeed(state, true);
      return <EventLine state={state} plays={plays} onPlayDone={drop} onCard={open} onStack={() => {}} onLog={() => {}} onCombat={() => {}} />;
    }
    const { rerender } = render(<Harness state={before} />);
    rerender(<Harness state={after} />);
    fireEvent.press(screen.getByLabelText(/^Ana cast Bear\./));
    expect(open).toHaveBeenCalled();
    act(() => { jest.advanceTimersByTime(3200); });
    rerender(<Harness state={{ ...after, activeSeat: 0, turn: after.turn + 1 }} />);
    for (const ms of [800, 300]) act(() => { jest.advanceTimersByTime(ms); });
    expect(screen.queryByText('Ana cast Bear')).toBeNull();
    jest.useRealTimers();
  });
});
