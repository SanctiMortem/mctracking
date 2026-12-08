/**
 * A phone shows its own seat as seat 0 (useSharedTable swaps the server's numbering). Everything
 * the phone reads by seat must be swapped with it, or a player who isn't the host is shown the
 * wrong thing: the monarch, who goaded a creature, and in the engine's overlay the "you may play
 * it" grants (the card menu offers Cast only for seat 0's grants), effects on players, skipped
 * steps, the city's blessing, extra turns.
 */
import type { TableState } from '@/game/types';
import { swapSeats } from '@/game/view';
import { snapshotOf, swapSnapshotSeats } from '@/rules/engine/live';
import { playerBadges } from '@/components/table/playerStatus';
import { JudgeTable } from '../rules/judgeSimTable';

it('seat 1’s phone: the monarch, a goad, a play grant and the effects on players are theirs as seat 0', () => {
  const g = new JudgeTable({ Bear: ['Creature — Bear', '{1}{G}', ['2', '2'], ''] }, [{ battlefield: ['Bear'] }, { battlefield: ['Bear'] }, {}]);
  const bear0 = g.field(0, 'Bear');
  g.manual(1, [{ type: 'designation', seat: 1, which: 'monarch' }, { type: 'goad', seat: 1, iids: [bear0] }]);
  const server = g.view(1);
  const snap = snapshotOf(server)!;
  const exiled = 'c999';
  const withOverlay = { ...snap, overlay: { ...snap.overlay,
    mayPlay: [{ iids: [exiled], seat: 1, mode: 'cast' as const, until: 'end_of_turn' as const, by: 1 }],
    playerEffects: [{ seat: 1, until: 'end_of_turn' as const, seq: 1, keywords: ['hexproof'] }],
    skips: [{ seat: 2, what: 'draw' as const }], cityBlessing: { 1: true as const }, extraTurns: [1, 2],
  } };
  const phone: TableState = { ...swapSeats(server, 1, 0), rules: swapSnapshotSeats(withOverlay, 1, 0) as unknown as TableState['rules'] };
  expect(phone.monarch).toBe(0);
  expect(phone.cards[bear0].goadedBy).toEqual([0]);
  expect(phone.cards[bear0].controller).toBe(1); // Gabo's Bear sits at seat 1 on Ana's phone
  const o = snapshotOf(phone)!.overlay;
  expect(o.mayPlay).toEqual([{ iids: [exiled], seat: 0, mode: 'cast', until: 'end_of_turn', by: 0 }]);
  expect(o.playerEffects?.[0].seat).toBe(0);
  expect(o.skips).toEqual([{ seat: 2, what: 'draw' }]);
  expect(o.cityBlessing).toEqual({ 0: true });
  expect(o.extraTurns).toEqual([0, 2]);
  expect(playerBadges(phone, 0).map((b) => b.key)).toEqual(expect.arrayContaining(['monarch', 'city', 'turns']));
  // Swapping back gives the server's numbering again.
  expect(swapSeats(swapSeats(server, 1, 0), 1, 0)).toEqual(server);
});
