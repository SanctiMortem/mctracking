/** 800.4a, 800.4c, 400.7: a permanent exiled because the player it would go back to has left leaves nothing of itself behind. */
import type { TableState } from '@/game/types';
import { snapshotOf } from '@/rules/engine/live';
import { stageWatch } from '@/rules/scripts/audit/stage';
import { load, playScene } from '@/rules/scripts/seams/suite';

it('exiled as the control effect over it ends: the control effect of the player who left goes with it', () => {
  let last: TableState | null = null;
  stageWatch.step = (_s, _before, _a, _events, after) => { last = after; };
  try { expect(playScene(load(['S-PL-02'])[0]).bad).toEqual([]); } finally { delete stageWatch.step; }
  expect(last!.players[1].zones.exile).toHaveLength(1);
  expect(snapshotOf(last!)!.overlay.effects ?? []).toEqual([]);
});
