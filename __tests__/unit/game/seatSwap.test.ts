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
import { landsFor, thisTurn } from '@/components/table/playerInfo';
import { spellCost } from '@/rules/engine/costs';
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

/** P4: what happened this turn was read by the server's seat numbers, so a guest's phone showed the host's turn. */
describe('what this turn held, on a guest’s phone', () => {
  const INSIGHT = 'Bloodsoaked Insight // Sanguine Morass'; // {1} less for each life your opponents lost this turn
  const onPhone = (g: JudgeTable, seat: number): TableState => { const v = g.view(seat); return { ...swapSeats(v, seat, 0), rules: swapSnapshotSeats(snapshotOf(v)!, seat, 0) as unknown as TableState['rules'] }; };

  it('life lost, lands left and a cost reduction are the guest’s own, as the server has them', () => {
    const g = new JudgeTable({ [INSIGHT]: ['Sorcery', '{5}{B}{B}'] }, [{}, { hand: [INSIGHT] }]);
    g.manual(0, [{ type: 'life', seat: 0, delta: -3 }]);
    const phone = onPhone(g, 1);
    expect(thisTurn(phone, 0)?.lost).toBe(0);
    expect(thisTurn(phone, 1)?.lost).toBe(3);
    const iid = g.t.players[1].zones.hand.find((i) => g.t.defs[g.t.cards[i].defId].name === INSIGHT)!;
    const at = (t: TableState, seat: number) => spellCost({ table: t, overlay: snapshotOf(t)!.overlay }, g.catalog.behaviourOf, seat, iid)?.total;
    expect(at(g.t, 1)).toBe(4);
    expect(at(phone, 0)).toBe(4);
  });

  it('a land the guest played counts for the guest', () => {
    const g = new JudgeTable({}, [{}, { hand: ['Forest'] }]);
    const land = g.t.players[1].zones.hand.find((i) => g.t.defs[g.t.cards[i].defId].name === 'Forest')!;
    for (let i = 0; i < 40 && !(g.t.activeSeat === 1 && g.t.step === 'main1'); i++) { if (g.snap.pending) g.answer([]); else g.act(g.snap.stack.priority ?? g.t.activeSeat, { kind: 'pass', seat: g.snap.stack.priority ?? g.t.activeSeat }); }
    expect(landsFor(onPhone(g, 1), g.catalog.behaviourOf, 0)?.left).toBe(1);
    g.act(1, { kind: 'play_land', seat: 1, iid: land } as never);
    expect(landsFor(onPhone(g, 1), g.catalog.behaviourOf, 0)?.left).toBe(0);
    expect(landsFor(onPhone(g, 1), g.catalog.behaviourOf, 1)?.left).toBe(1);
  });

  it('swapped twice it is the same, and a card hidden from the guest stays hidden', () => {
    const g = new JudgeTable({}, [{}, {}, {}]);
    g.manual(0, [{ type: 'draw', seat: 0, count: 1 }, { type: 'life', seat: 1, delta: -2 }]);
    const v = snapshotOf(g.view(1))!;
    const delayed = [{ controller: 1, player: 0 }] as unknown as typeof v.overlay.delayed;
    const w = { ...v, overlay: { ...v.overlay, delayed } };
    const once = swapSnapshotSeats(w, 1, 0);
    expect(once.overlay.delayed?.[0]).toMatchObject({ controller: 0, player: 1 });
    expect(swapSnapshotSeats(once, 1, 0)).toEqual(w);
    const hidden = g.t.players[0].zones.hand;
    expect(hidden.length).toBeGreaterThan(0);
    for (const iid of hidden) expect(JSON.stringify(once.overlay.memory)).not.toContain(`"${iid}"`);
  });
});
