/**
 * The board's own sheets (card menu, zone browser, stack list, player sheet) count as blocking sheets for a
 * question (council audit 2026-12-22, A-14), the way the engine's sheets do (`promptBlocked`, SHEET_SETTLE_MS in
 * hooks/useRulesEngine.ts): tap Unearth in the graveyard browser and the browser closes in the same moment the
 * engine's target question opens; iOS drops a Modal presented while another is being dismissed (the iPad bug of
 * 2026-12-12). So a question that appears while a board sheet is closing waits until the close has settled.
 *
 * Worked out during render (the sheet state and the question are both known there), so the question's sheet is
 * never presented and pulled back in the same moment. A question that was already up before the sheet closed is
 * left alone: it was presented, not being presented.
 */
import { useEffect, useRef, useState } from 'react';

import { SHEET_SETTLE_MS } from '@/hooks/useRulesEngine';

/** Pure: whether the question waits now. `closedAt`: when a board sheet last closed; `askedAt`: when this question appeared. */
export function sheetHolds(now: number, open: boolean, closedAt: number, askedAt: number | null, settleMs = SHEET_SETTLE_MS): boolean {
  if (open || askedAt === null) return false;
  // (Closed later than now: the phone's clock was set back. It doesn't wait for the clock to catch up.)
  return now >= closedAt && now < closedAt + settleMs && askedAt >= closedAt - settleMs;
}

/** True while the pending question (`questionKey`, null when none) should wait for a board sheet's close to settle. */
export function useSheetSettle(open: boolean, questionKey: string | null, settleMs = SHEET_SETTLE_MS): boolean {
  const wasOpen = useRef(open);
  const closedAt = useRef(-Infinity);
  const asked = useRef<{ key: string | null; at: number }>({ key: null, at: 0 });
  const now = Date.now();
  if (wasOpen.current && !open) closedAt.current = now;
  wasOpen.current = open;
  if (asked.current.key !== questionKey) asked.current = { key: questionKey, at: now };
  const holds = sheetHolds(now, open, closedAt.current, questionKey ? asked.current.at : null, settleMs);
  const [, tick] = useState(0);
  const left = holds ? closedAt.current + settleMs - now : 0;
  useEffect(() => {
    if (!left) return;
    const t = setTimeout(() => tick((n) => n + 1), left + 10);
    return () => clearTimeout(t);
  }, [left]);
  return holds;
}
