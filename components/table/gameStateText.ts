/**
 * "Copy game state" (the game log sheet): the exact position as text, to send when a game misbehaves
 * (Gabo's iPad, 2026-12-12). The whole table state (it can be loaded back for a test), the computer's
 * watchdog reports, who the table waits on, and the last log lines. Local games only: nothing here is
 * hidden from the player who copies it that the phone doesn't already hold.
 */
import type { TableState } from '@/game';
import type { LogLine } from '@/hooks/useGoldfish';
import { aiStalls } from '@/hooks/useAiOpponent';
import { stallReport } from '@/rules/ai/driver';
import { touchReports } from './touchWatch';

export function gameStateText(state: TableState, log: LogLine[], aiSeat: number | null): string {
  const head = {
    kind: 'sliver-table-state',
    copiedAt: new Date().toISOString(),
    waiting: stallReport(state, aiSeat ?? 1, null),
    stalls: aiStalls(),
    touches: touchReports(),
    log: log.slice(-40).map((l) => `T${l.turn} ${l.text}`),
  };
  return JSON.stringify({ ...head, state });
}

/** Copy to the clipboard; false when it can't (then the caller shares it instead). */
export async function copyText(text: string): Promise<boolean> {
  try {
    const Clipboard = await import('expo-clipboard');
    await Clipboard.setStringAsync(text);
    return true;
  } catch {
    return false;
  }
}
