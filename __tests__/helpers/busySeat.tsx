/**
 * The phone of one seat at a table game without a renderer: each message through JSON, the patch applied, the seats
 * swapped so that its own is 0 (as useSharedTable does), and the board as a component. The render counts
 * (helpers/busyPhone.tsx) and the stopwatch (scripts/perf/table-bench.tsx) both draw this one.
 */
import { memo } from 'react';

import { type BoardGame, TableBoard } from '@/components/table/GoldfishTable';
import { AliasedTable } from '@/game/alias';
import type { ServerMessage } from '@/game/engine';
import type { TableState } from '@/game/types';
import { applyPatch, swapSeats } from '@/game/view';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { rngOf } from '@/rules/ai/types';
import { type RulesAction, snapshotOf, swapSnapshotSeats } from '@/rules/engine/live';
import type { JudgeTable } from '../unit/rules/judgeSimTable';

const DECK = { name: 'D', commanders: [] };
const none = async () => [];
const undo = () => {};
const sent = () => true;
const LOG: BoardGame['log'] = [];

export function busySeat(t: JudgeTable, me = 1) {
  const gate = new AliasedTable(t.engine, rngOf(9));
  for (const p of t.t.players) if (p.seat !== me) gate.welcome(p.seat);
  let view = JSON.parse(JSON.stringify((gate.welcome(me) as Extract<ServerMessage, { t: 'welcome' }>).view)) as TableState;
  const shown = (): TableState => {
    const s = swapSeats(view, me, 0), snap = snapshotOf(s);
    return snap ? { ...s, rules: swapSnapshotSeats(snap, me, 0) as unknown as TableState['rules'] } : s;
  };
  // (Made once per message, as useSharedTable keeps it.)
  let state = shown();
  const Phone = memo(function Phone({ at }: { /** Which message: another number draws the table again. */ at: number }) {
    void at;
    const game: BoardGame = { state, log: LOG, canUndo: false, undo, dispatch: sent, rules: sent };
    const { game: wrapped, rules } = useRulesEngine(game, t.catalog);
    return <TableBoard game={wrapped} deck={DECK} onExit={undo} searchTokens={none} rules={rules} />;
  });
  return {
    Phone,
    state: () => state,
    /** One action of `seat`, in the table's own ids: the server's message for this phone, as it comes over the line. */
    message(seat: number, action: RulesAction): string {
      const names = gate.book[String(seat)];
      const { messages } = gate.handle(seat, JSON.parse(JSON.stringify({ kind: 'rules', action }).replace(/"(c\d+)"/g, (_m, id: string) => `"${names[id]?.name ?? id}"`)));
      const m = messages.get(me);
      if (!m || m.t !== 'update') throw new Error(JSON.stringify(messages.get(seat)));
      return JSON.stringify(m.patch);
    },
    /** The phone has heard it: `state` is the new table. Draw `Phone` with another `at`. */
    hear(line: string) { view = applyPatch(view, JSON.parse(line)); state = shown(); },
  };
}
