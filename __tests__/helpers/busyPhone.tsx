/** busySeat drawn, and what each event draws. (Import helpers/renders first; mock what needs the native side in the test.) */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import type { TableEvent } from '@/game/types';
import type { RulesAction } from '@/rules/engine/live';
import type { JudgeTable } from '../unit/rules/judgeSimTable';
import { busySeat } from './busySeat';
import { type Drawn, drawn } from './renders';

export function busyPhone(t: JudgeTable, me = 1) {
  const { Phone, message, hear, state } = busySeat(t, me);
  let n = 0;
  const s = render(<Phone at={n} />);
  return {
    t, screen, state,
    async settle() { await act(async () => {}); fireEvent(screen.getByTestId('table-wrap'), 'layout', { nativeEvent: { layout: { height: 640, width: 390, x: 0, y: 0 } } }); },
    /** One action of `seat`, in the table's own ids: what this phone draws for it. */
    say(seat: number, action: RulesAction): Drawn {
      const line = message(seat, action);
      return drawn(() => act(() => { hear(line); s.rerender(<Phone at={++n} />); }));
    },
    step(seat: number, ...events: TableEvent[]): Drawn { return this.say(seat, { kind: 'manual', seat, events }); },
    /** Something done on this phone alone. */
    here: (fn: () => void): Drawn => drawn(() => act(fn)),
  };
}
