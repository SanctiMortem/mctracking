/**
 * The human's phone in a game against the computer: the hooks and the board as the solo screen puts them together, on a
 * position made with JudgeTable. The phone starts the engine itself (its own stops), holds the whole game, and the board is
 * given seat 0's view of it. The computer's plays are the test's. (Mock what needs the native side in the test.)
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { TableBoard } from '@/components/table/GoldfishTable';
import { useSeatView } from '@/components/table/seatView';
import type { TableState } from '@/game/types';
import { useGoldfish } from '@/hooks/useGoldfish';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import type { RulesAction, RulesSnapshot } from '@/rules/engine/live';
import type { JudgeTable } from '../unit/rules/judgeSimTable';

const DECK = { deckId: 'd0', name: 'D', commanders: [], library: [] };
const none = async () => [];
const nop = () => {};

export async function soloPhone(t: JudgeTable) {
  const { rules: _r, step: _s, ...start } = t.t;
  const saved = { v: 1 as const, deckId: 'd0', savedAt: '', state: start as TableState, log: [] };
  let full!: TableState, seen!: TableState, rules!: NonNullable<ReturnType<typeof useRulesEngine>['rules']>;
  function Phone() {
    const game = useGoldfish(DECK, 'Gabo', { deckId: 'd0', saved });
    const engine = useRulesEngine(game, t.catalog);
    const seat = useSeatView(engine.game, engine.rules, true);
    full = game.state; seen = seat.game.state; rules = engine.rules!;
    return <TableBoard game={seat.game} deck={DECK} onExit={nop} searchTokens={none} rules={seat.rules} />;
  }
  render(<Phone />);
  const settle = async () => { await act(async () => {}); fireEvent(screen.getByTestId('table-wrap'), 'layout', { nativeEvent: { layout: { height: 640, width: 390, x: 0, y: 0 } } }); };
  await settle();
  const snap = () => full.rules as unknown as RulesSnapshot;
  if (snap().flow !== 'auto' || snap().passLevel?.['0'] !== 'respond') throw new Error('Not the solo screen\'s own start');
  return {
    settle, snap, state: () => full, phone: () => seen,
    /** What this phone offers for a card, as its buttons do. */
    actions: (iid: string) => rules.cardActions(iid),
    /** Null: it happened. (The engine's reason, when it says one.) */
    refused(a: RulesAction): string | null { let ok = false; act(() => { ok = rules.act(a); }); return ok ? null : rules.error ?? 'refused'; },
    say(_seat: number, a: RulesAction) { const no = this.refused(a); if (no) throw new Error(`${no}: ${JSON.stringify(a)}`); },
  };
}
