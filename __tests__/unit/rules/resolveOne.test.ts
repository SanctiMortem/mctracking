/**
 * "Resolve one" (Gabo, 2026-12-22: Scion of the Ur-Dragon, "stack two activated abilities and then resolve
 * them while holding priority on each"). At a table with the auto-pass, a plain Pass let the whole stack go:
 * after the first item resolved, the active player got priority (117.3b) and the table passed for him at
 * once, so the second item resolved before he could act. `pass` with `one` stops for him again at his next
 * priority while the stack isn't empty, so each tap resolves exactly one item (117.4) and he can act between.
 * Scion's council record by name; the Dragons are made up.
 */
import { apply } from '@/game';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { swapSnapshotSeats } from '@/rules/engine/live';
import { LiveTable, type CardSpec } from './liveTable';

const RECORDS = require('@/rules/data/records.json') as Record<string, { name: string; faces: CardBehaviour['faces'] }>;
const SCION = 'Scion of the Ur-Dragon';
const record = Object.values(RECORDS).find((r) => r.name === SCION)!;

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  [SCION]: ['Legendary Creature — Dragon Avatar', '', ['4', '4']],
  'Ember Wyrm': ['Creature — Dragon', 'Flying\n{R}: Ember Wyrm gets +1/+0 until end of turn.', ['5', '5']],
  'Rot Wyrm': ['Creature — Dragon', 'Flying, infect', ['4', '4']],
  Heal: ['Instant', 'You gain 5 life.'],
  Mend: ['Instant', 'You gain 3 life.'],
};

function table(flow: 'auto' | null = 'auto', theirs: string[] = []) {
  const g = new LiveTable(CARDS, [[SCION, 'Ember Wyrm', 'Rot Wyrm'], theirs], { [SCION]: { name: SCION, faces: record.faces } as CardBehaviour });
  g.put(0, SCION);
  g.t = apply(g.t, { type: 'move', seat: 0, iids: [g.hand('Ember Wyrm'), g.hand('Rot Wyrm')], to: 'library', where: 'top' });
  g.start = g.t;
  g.act({ kind: 'start', ...(flow ? { flow } : {}) });
  return { g, scion: g.field(SCION)[0] };
}
const ability = (g: LiveTable, iid: string) => g.behaviourOf(g.t.cards[iid].copyOf ?? g.t.cards[iid].defId)!.faces[0].abilities.findIndex((a) => a.kind === 'activated' && !a.isManaAbility);
const pick = (g: LiveTable, name: string) => {
  const q = g.question as { kind: string; among: string[] };
  expect(q.kind).toBe('search');
  g.act({ kind: 'answer', seat: 0, answer: [q.among.find((i) => g.t.defs[g.t.cards[i].defId].name === name)!] });
};
const copied = (g: LiveTable, iid: string) => (g.t.cards[iid].copyOf ? g.t.defs[g.t.cards[iid].copyOf!].name : null);

describe('Resolve one: two Scion activations, one resolution per tap (117.3b, 117.3c, 117.4)', () => {
  it('a plain Pass still lets the whole stack go when nobody stops (the fast path, unchanged)', () => {
    const { g, scion } = table();
    g.act({ kind: 'activate', seat: 0, iid: scion, index: ability(g, scion), pay: { self: true } });
    g.act({ kind: 'activate', seat: 0, iid: scion, index: ability(g, scion), pay: { self: true } });
    g.act({ kind: 'pass', seat: 0 });
    pick(g, 'Ember Wyrm');
    // The second one is resolving already: its search is asked without a stop in between.
    expect(g.snap.stack.items).toHaveLength(1);
    expect(g.snap.pending?.kind).toBe('resolve');
  });

  it('Resolve one: after each resolution the active player is stopped with the rest still on the stack, and can act', () => {
    const { g, scion } = table();
    g.act({ kind: 'activate', seat: 0, iid: scion, index: ability(g, scion), pay: { self: true } });
    g.act({ kind: 'activate', seat: 0, iid: scion, index: ability(g, scion), pay: { self: true } });
    expect(g.snap.stack.items.map((i) => i.controller)).toEqual([0, 0]);
    g.act({ kind: 'pass', seat: 0, one: true });
    expect(g.snap.stopAfter).toEqual([0]);
    pick(g, 'Ember Wyrm');
    // 117.3b: priority is his again, the second activation still waits.
    expect(g.snap.stack.items).toHaveLength(1);
    expect(g.snap.stack.priority).toBe(0);
    expect(g.snap.pending).toBeUndefined();
    expect(g.snap.stopAfter).toBeUndefined();
    expect(copied(g, scion)).toBe('Ember Wyrm');
    // He pumps with the copied Dragon's ability, then resolves only the pump.
    g.act({ kind: 'activate', seat: 0, iid: scion, index: ability(g, scion), pay: { self: true } });
    expect(g.snap.stack.items).toHaveLength(2);
    g.act({ kind: 'pass', seat: 0, one: true });
    expect(g.snap.stack.items).toHaveLength(1);
    expect(g.snap.stack.priority).toBe(0);
    expect(copied(g, scion)).toBe('Ember Wyrm');
    // The last one: an ordinary Pass (one item left: there is nothing after it to stop for).
    g.act({ kind: 'pass', seat: 0, one: true });
    pick(g, 'Rot Wyrm');
    expect(g.snap.stack.items).toHaveLength(0);
    expect(copied(g, scion)).toBe('Rot Wyrm');
    expect(g.snap.stopAfter).toBeUndefined();
    // His main phase, empty stack: his stop as usual.
    expect(g.snap.stack.priority).toBe(0);
  });

  it('a player who is not active: the active player is passed for in between, the stop is hers', () => {
    const { g } = table('auto', ['Heal', 'Mend']);
    // Ana raises her hand for this turn's next priority, then casts two instants on Gabo's turn.
    g.act({ kind: 'hold', seat: 1, mode: 'next' });
    g.act({ kind: 'pass', seat: 0 }); // Gabo moves on; Ana's raised hand stops her
    expect(g.snap.stack.priority).toBe(1);
    g.act({ kind: 'cast', seat: 1, iid: g.hand('Heal', 1), pay: { self: true } });
    g.act({ kind: 'cast', seat: 1, iid: g.hand('Mend', 1), pay: { self: true } });
    g.act({ kind: 'pass', seat: 1, one: true });
    // Mend resolved; Gabo (active, 117.3b) was passed for; Ana stops with Heal still there.
    expect(g.t.players[1].life).toBe(43);
    expect(g.snap.stack.items.map((i) => i.source.name)).toEqual(['Heal']);
    expect(g.snap.stack.priority).toBe(1);
    g.act({ kind: 'pass', seat: 1 });
    expect(g.t.players[1].life).toBe(48);
    expect(g.snap.stack.items).toHaveLength(0);
  });

  it('Resolve one with a single item never leaves a stop behind (it ends with the stack)', () => {
    const { g } = table('auto', ['Heal']);
    g.act({ kind: 'hold', seat: 1, mode: 'next' });
    g.act({ kind: 'pass', seat: 0 });
    g.act({ kind: 'cast', seat: 1, iid: g.hand('Heal', 1), pay: { self: true } });
    g.act({ kind: 'pass', seat: 1, one: true });
    expect(g.snap.stack.items).toHaveLength(0);
    expect(g.snap.stopAfter).toBeUndefined();
    expect(g.snap.stack.priority).toBe(0);
  });

  it('without the table auto-pass, every player passing in succession resolves one item, then the active player has priority (117.4)', () => {
    const { g, scion } = table(null);
    g.act({ kind: 'activate', seat: 0, iid: scion, index: ability(g, scion), pay: { self: true } });
    g.act({ kind: 'activate', seat: 0, iid: scion, index: ability(g, scion), pay: { self: true } });
    g.act({ kind: 'pass', seat: 0 });
    // 117.3d: Ana gets priority (APNAP order), nothing resolved yet.
    expect(g.snap.stack.priority).toBe(1);
    expect(g.snap.stack.items).toHaveLength(2);
    g.act({ kind: 'pass', seat: 1 });
    pick(g, 'Rot Wyrm');
    expect(g.snap.stack.items).toHaveLength(1);
    expect(g.snap.stack.priority).toBe(0);
  });

  it("a phone's view puts its own raised hand, pass setting and Resolve one at seat 0", () => {
    const { g } = table('auto', ['Heal', 'Mend']);
    g.act({ kind: 'hold', seat: 1, mode: 'all' });
    g.act({ kind: 'pass_level', seat: 1, level: 'casts' });
    const mine = swapSnapshotSeats({ ...g.snap, stopAfter: [1], justActed: 1 }, 1, 0);
    expect(mine.holdAll).toEqual([0]);
    expect(mine.passLevel).toEqual({ 0: 'casts' });
    expect(mine.stopAfter).toEqual([0]);
    expect(mine.justActed).toBe(0);
  });
});
