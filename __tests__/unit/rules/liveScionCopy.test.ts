/**
 * "Becomes a copy of that card until end of turn", activated twice with both on the stack (Gabo's
 * Scion of the Ur-Dragon combo, 2026-12-11). Scion's council record by name; the Dragons are made up.
 *   - 707.2: while a copy it has the copied card's abilities, not its own; the second activation
 *     still resolves although the permanent no longer has that ability (113.7a);
 *   - the copied Dragon's own ability can be used between the two resolutions (priority comes back);
 *   - 903.3: being a commander isn't copied: the card stays the commander;
 *   - at cleanup it is Scion again, not the first Dragon (two copy effects ending together);
 *   - an opponent's view carries the copied card, so their phone can draw it.
 */
import { apply, viewFor } from '@/game';
import { shownDef } from '@/game/faceDown';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec } from './liveTable';

const RECORDS = require('@/rules/data/records.json') as Record<string, { name: string; faces: CardBehaviour['faces'] }>;
const SCION = 'Scion of the Ur-Dragon';
const record = Object.values(RECORDS).find((r) => r.name === SCION)!;

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  [SCION]: ['Legendary Creature — Dragon Avatar', '', ['4', '4']],
  'Ember Wyrm': ['Creature — Dragon', 'Flying\n{R}: Ember Wyrm gets +1/+0 until end of turn.', ['5', '5']],
  'Rot Wyrm': ['Creature — Dragon', 'Flying, infect', ['4', '4']],
  'Gray Ox': ['Creature — Ox', '', ['2', '4']],
};

function table(flow?: 'auto') {
  const g = new LiveTable(CARDS, [[SCION, 'Ember Wyrm', 'Rot Wyrm'], ['Gray Ox']], { [SCION]: { name: SCION, faces: record.faces } as CardBehaviour });
  g.put(0, SCION);
  // The two Dragons go into the library (the search finds them there); Scion is the commander.
  g.t = apply(g.t, { type: 'move', seat: 0, iids: [g.hand('Ember Wyrm'), g.hand('Rot Wyrm')], to: 'library', where: 'top' });
  const scion = g.field(SCION)[0];
  g.t = { ...g.t, cards: { ...g.t.cards, [scion]: { ...g.t.cards[scion], commander: true } } };
  g.start = g.t;
  g.act({ kind: 'start', ...(flow ? { flow } : {}) });
  return { g, scion };
}

const activateIndex = (g: LiveTable, iid: string) => g.behaviourOf(g.t.cards[iid].copyOf ?? g.t.cards[iid].defId)!.faces[0].abilities.findIndex((a) => a.kind === 'activated' && !a.isManaAbility);
const passRound = (g: LiveTable) => { for (let k = 0; k < 2 && !g.snap.pending && g.snap.stack.priority !== null; k++) g.act({ kind: 'pass', seat: g.snap.stack.priority }); };
const pick = (g: LiveTable, name: string) => {
  const q = g.question as { kind: string; among: string[] };
  expect(q.kind).toBe('search');
  g.act({ kind: 'answer', seat: 0, answer: [q.among.find((i) => g.t.defs[g.t.cards[i].defId].name === name)!] });
};
const chars = (g: LiveTable, iid: string) => {
  const { charsFor } = require('@/rules/engine/characteristics') as typeof import('@/rules/engine/characteristics');
  return charsFor({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf)(iid)!;
};

describe('Scion of the Ur-Dragon: two copies in a row (707.2, 113.7a)', () => {
  it('stack two activations; A resolves, A\'s ability twice, then B; end of turn: Scion again', () => {
    const { g, scion } = table();
    const own = activateIndex(g, scion);
    g.act({ kind: 'activate', seat: 0, iid: scion, index: own, pay: { self: true } });
    g.act({ kind: 'activate', seat: 0, iid: scion, index: own, pay: { self: true } });
    expect(g.snap.stack.items).toHaveLength(2);

    passRound(g);
    pick(g, 'Ember Wyrm');
    const ember = g.t.cards[scion].copyOf!;
    expect(g.t.defs[ember].name).toBe('Ember Wyrm');
    // Priority comes back to Gabo with the second activation still on the stack (117.3b).
    expect(g.snap.stack.items).toHaveLength(1);
    expect(g.snap.stack.priority).toBe(0);
    expect(chars(g, scion)).toMatchObject({ power: 5, toughness: 5 });

    // Now it has the Wyrm's ability (and not Scion's): it pumps twice.
    const pump = activateIndex(g, scion);
    expect(g.behaviourOf(ember)!.faces[0].abilities[pump]).toMatchObject({ kind: 'activated' });
    for (let k = 0; k < 2; k++) {
      g.act({ kind: 'activate', seat: 0, iid: scion, index: pump, pay: { self: true } });
      passRound(g);
    }
    expect(chars(g, scion).power).toBe(7);
    expect(g.snap.stack.items).toHaveLength(1);

    // The second activation resolves (113.7a): it becomes the other Dragon; the pumps stay.
    passRound(g);
    pick(g, 'Rot Wyrm');
    expect(g.t.defs[g.t.cards[scion].copyOf!].name).toBe('Rot Wyrm');
    expect(chars(g, scion)).toMatchObject({ power: 6, toughness: 4 });
    expect(chars(g, scion).keywords).toEqual(expect.arrayContaining(['infect']));
    // 903.3: still the commander (not a copiable value).
    expect(g.t.cards[scion].commander).toBe(true);

    // End of turn: back to Scion, not to the first Dragon.
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    for (let k = 0; k < 10 && g.t.activeSeat !== 0; k++) {
      if (g.snap.pending) { g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: [] }); continue; }
      if (g.snap.stack.priority === null) break;
      if (g.t.activeSeat === 1) g.act({ kind: 'advance', seat: 1, until: 'next_turn' }); else g.act({ kind: 'pass', seat: g.snap.stack.priority });
    }
    expect(g.t.cards[scion].copyOf).toBeUndefined();
    expect(chars(g, scion)).toMatchObject({ power: 4, toughness: 4, name: SCION });
  });

  it("an opponent's view carries the copied card's def, so their phone draws it (and knows it's a copy)", () => {
    const { g, scion } = table();
    const own = activateIndex(g, scion);
    g.act({ kind: 'activate', seat: 0, iid: scion, index: own, pay: { self: true } });
    passRound(g);
    pick(g, 'Ember Wyrm');
    const theirs = viewFor(g.t, 1);
    expect(theirs.cards[scion].copyOf).toBe(g.t.cards[scion].copyOf);
    expect(shownDef(theirs, theirs.cards[scion])?.name).toBe('Ember Wyrm');
    expect(theirs.defs[theirs.cards[scion].defId].name).toBe(SCION);
    // A face-down card never shows a copied def.
    expect(shownDef(theirs, { ...theirs.cards[scion], faceDown: true })?.name).toBe(SCION);
  });

  // With the table's auto-pass (AUTO_PASS_DESIGN §9) the opponent is passed for throughout.
  it.each([['All', 'all'], ['Next', 'next']] as const)('with the table\'s auto-pass and Hold %s and a plain Pass: priority comes back between the two copies', (_label, mode) => {
    const { g, scion } = table('auto');
    const own = activateIndex(g, scion);
    if (mode === 'all') g.act({ kind: 'hold', seat: 0, mode: 'all' });
    g.act({ kind: 'activate', seat: 0, iid: scion, index: own, pay: { self: true } });
    g.act({ kind: 'activate', seat: 0, iid: scion, index: own, pay: { self: true } });
    expect(g.snap.stack.priority).toBe(0); // 117.3c: he keeps priority after activating
    if (mode === 'next') g.act({ kind: 'hold', seat: 0, mode: 'next' });
    g.act({ kind: 'pass', seat: 0 });
    pick(g, 'Ember Wyrm');
    expect(g.snap.stack.items).toHaveLength(1);
    expect(g.snap.stack.priority).toBe(0);
    const pump = activateIndex(g, scion);
    g.act({ kind: 'activate', seat: 0, iid: scion, index: pump, pay: { self: true } });
    g.act({ kind: 'activate', seat: 0, iid: scion, index: pump, pay: { self: true } });
    // Both pumps resolve before the second copy (last in, first out); a plain Pass lets it all go.
    g.act({ kind: 'pass', seat: 0 });
    for (let k = 0; k < 4 && !g.snap.pending && g.snap.stack.items.length; k++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    pick(g, 'Rot Wyrm');
    expect(g.snap.stack.items).toHaveLength(0);
    expect(chars(g, scion)).toMatchObject({ power: 6, toughness: 4 });
    expect(g.snap.holdAll).toEqual(mode === 'all' ? [0] : undefined);
  });
});
