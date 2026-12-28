/**
 * "As this enters, you may reveal a Forest or Swamp card from your hand. If you don't, it enters
 * tapped" (614.12, 701.20) at a live table: only fitting cards can be picked, none is allowed, the
 * revealed card is public for that moment (every phone's view names it), then stays in hand.
 * The choice is made as the land enters: nothing uses the stack.
 */
import { swapSeats, viewFor } from '@/game/view';
import type { TableState } from '@/game';
import { snapshotOf, swapSnapshotSeats } from '@/rules/engine/live';
import { describeEvent } from '@/game';
import { playsBetween } from '@/components/table/PlayFeed';
import { revealBetween } from '@/components/table/reveals';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Swamp: ['Basic Land — Swamp', '({T}: Add {B}.)'],
  Island: ['Basic Land — Island', '({T}: Add {U}.)'],
  Grove: ['Land', "As this land enters, you may reveal a Forest or Swamp card from your hand. If you don't, this land enters tapped.\n{T}: Add {B} or {G}."],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Seer: ['Creature — Human', 'Reveal a Forest card from your hand: You gain 1 life.', ['1', '1'], 1, '{G}'],
};

/** What Ana's phone holds: her view of the table, with her as seat 0. */
const anaPhone = (t: TableState): TableState => { const s = swapSeats(viewFor(t, 1), 1, 0); const snap = snapshotOf(s); return snap ? { ...s, rules: swapSnapshotSeats(snap, 1, 0) as unknown as TableState['rules'] } : s; };

const setup = (hand: string[]) => new LiveTable(CARDS, [['Grove', ...hand], ['Bear']]).act({ kind: 'start' });

describe('reveal lands at a live table', () => {
  it('asks with only the fitting cards; revealing one lets it enter untapped, and everyone sees which card', () => {
    const g = setup(['Swamp', 'Island', 'Bear']);
    g.act({ kind: 'play_land', seat: 0, iid: g.hand('Grove') });
    const q = g.question;
    expect(q).toMatchObject({ kind: 'choose_objects', seat: 0, min: 0, max: 1, reveal: true, none: "Don't reveal (it enters tapped)" });
    expect(q && q.kind === 'choose_objects' && q.among).toEqual([g.hand('Swamp')]);
    expect(g.snap.stack.items).toHaveLength(0);
    const before = g.t;
    g.act({ kind: 'answer', seat: 0, answer: [g.hand('Swamp')] });
    const grove = g.field('Grove')[0];
    expect(g.t.cards[grove].tapped).toBe(false);
    expect(g.t.players[0].zones.hand).toContain(g.hand('Swamp'));
    expect(g.log.some((e) => e.type === 'reveal' && e.iids[0] === g.hand('Swamp'))).toBe(true);
    // Public for that moment: Ana's view names the Swamp though it's in Gabo's hand.
    expect(g.snap.revealed).toMatchObject({ seat: 0, iids: [g.hand('Swamp')] });
    const ana = viewFor(g.t, 1);
    expect(ana.cards[g.hand('Swamp')]).toBeDefined();
    expect(ana.players[0].zones.hand.every((i) => i.startsWith('?'))).toBe(true);
    expect(describeEvent(g.t, { type: 'reveal', seat: 0, iids: [g.hand('Swamp')] })).toBe('Revealed Swamp');
    // Ana's phone: one reveal entry by the play feed (reveals.tsx), kept until she dismisses it; on her phone she's seat 0 and Gabo is seat 1.
    const shown = revealBetween(anaPhone(before), anaPhone(g.t));
    expect(shown).toMatchObject({ who: 'Gabo', cards: [expect.objectContaining({ iid: g.hand('Swamp') })] });
    expect(shown?.cards[0].def?.name).toBe('Swamp');
    expect(playsBetween(anaPhone(before), anaPhone(g.t)).some((p) => /revealed/.test(p.caption))).toBe(false);
    // The next engine step forgets it: the card is hidden again.
    g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(g.snap.revealed).toBeUndefined();
    expect(viewFor(g.t, 1).cards[g.hand('Swamp')]).toBeUndefined();
  });

  it('choosing none: it enters tapped', () => {
    const g = setup(['Forest']);
    g.act({ kind: 'play_land', seat: 0, iid: g.hand('Grove') });
    g.act({ kind: 'answer', seat: 0, answer: [] });
    expect(g.t.cards[g.field('Grove')[0]].tapped).toBe(true);
    expect(g.snap.revealed).toBeUndefined();
  });

  it('no Forest or Swamp in hand: asked all the same (nobody can tell), enters tapped; not asked of a player who skips', () => {
    const g = setup(['Island']);
    const skips = setup(['Island']).act({ kind: 'ask_setting', seat: 0, skip: true });
    g.act({ kind: 'play_land', seat: 0, iid: g.hand('Grove') });
    expect(g.question).toMatchObject({ kind: 'choose_objects', among: [], min: 0 });
    g.act({ kind: 'answer', seat: 0, answer: [] });
    skips.act({ kind: 'play_land', seat: 0, iid: skips.hand('Grove') });
    for (const x of [g, skips]) {
      expect(x.snap.pending).toBeUndefined();
      expect(x.t.cards[x.field('Grove')[0]].tapped).toBe(true);
    }
  });

  it('"Reveal a Forest card from your hand" as an activation cost: only Forests, the card stays in hand', () => {
    const g = new LiveTable(CARDS, [['Seer', 'Forest', 'Island'], []]).put(0, 'Seer').act({ kind: 'start' });
    const seer = g.field('Seer')[0];
    g.act({ kind: 'activate', seat: 0, iid: seer, index: 0 });
    const q = g.question;
    expect(q && q.kind === 'choose_objects' && q.among).toEqual([g.hand('Forest')]);
    g.act({ kind: 'answer', seat: 0, answer: [g.hand('Forest')] });
    expect(g.stackNames()).toEqual(['Seer']);
    expect(g.snap.revealed?.iids).toEqual([g.hand('Forest')]);
    expect(g.t.players[0].zones.hand).toContain(g.hand('Forest'));
  });

  it("can't pay it with no fitting card in hand", () => {
    const g = new LiveTable(CARDS, [['Seer', 'Island'], []]).put(0, 'Seer').act({ kind: 'start' });
    expect(g.refusal({ kind: 'activate', seat: 0, iid: g.field('Seer')[0], index: 0 })).toMatch(/no Forest card in hand/);
  });
});
