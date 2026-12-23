/**
 * Goro-Goro deck playtest (2026-12-22): the engine faults the council found playing the deck's real cards, pinned
 * with made-up cards (no printed card text is committed).
 */
import { chars, type CardSpec, names, notes, rec, settle, setup, table, where, type LiveTable } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Lurker: ['Creature — Ninja', 'Sneak {1}', ['3', '1'], 4, '{3}{B}'],
  Smith: ['Creature — Human', '', ['3', '3'], 4, '{3}{R}'],
  Drake: ['Creature — Drake', 'Flying', ['3', '3'], 3, '{2}{U}'],
  Demon: ['Creature — Demon', '', ['2', '2'], 2, '{1}{B}'],
};
const RECORDS = {
  // Orthion-like: "{T}: create a token that's a copy of another target creature you control. It gains haste."
  Smith: rec('Smith', [{ kind: 'activated', costs: [{ kind: 'tap' }], effects: [
    { kind: 'create_token', who: 'you', amount: 1, token: { name: 'copy', types: [], copyOf: { quantifier: 'another_target', types: ['creature'], controller: 'you' } } },
    { kind: 'grant', what: { quantifier: 'that' }, keywords: ['haste'], duration: 'permanent' },
  ] } as never]),
  // Balrog-like: "When this dies, you may exile it. When you do, for each opponent, exile up to one target creature that player controls."
  Demon: rec('Demon', [{ kind: 'triggered', event: { on: 'dies', what: { quantifier: 'this' } }, effects: [
    { kind: 'may', who: 'you', effects: [{ kind: 'exile', what: { quantifier: 'this' } }], ifDo: [{ kind: 'reflexive', effects: [{ kind: 'for_each', of: 'each_opponent', effects: [{ kind: 'exile', what: { quantifier: 'up_to_target', count: 1, types: ['creature'], controller: 'that_player' } }] }] }] },
  ] } as never]),
};
const field = (g: LiveTable, name: string, seat = 0) => g.t.players[seat].zones.battlefield.filter((i) => g.t.defs[g.t.cards[i].defId]?.name === name);

describe('sneak with two unblocked attackers: the one the player picks goes back, asked once (702.190a)', () => {
  it('picking the second attacker returns it, not the first', () => {
    const g = table(CARDS, [['Lurker', 'Bear', 'Elf'], []], {}, false);
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Bear'), g.hand('Elf')], to: 'battlefield' });
    g.act({ kind: 'start' });
    const [bear, elf] = [g.find(0, 'Bear', 'battlefield'), g.find(0, 'Elf', 'battlefield')];
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: bear, defender: 1 }, { iid: elf, defender: 1 }] } as never);
    g.act({ kind: 'hold', seat: 0 } as never);
    for (let i = 0; i < 20 && !(g.t.step === 'declare_blockers' && !g.snap.pending && !g.snap.stack.items.length); i++) {
      if (g.snap.pending) g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: [] as never });
      else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Lurker'), info: { alt: 'sneak' }, pay: { self: true } } as never);
    expect(g.question?.kind).toBe('choose_objects');
    expect(g.snap.pending?.text).toMatch(/return which unblocked attacker/);
    g.act({ kind: 'answer', seat: 0, answer: [elf] as never });
    expect(g.snap.pending).toBeFalsy();
    expect(names(g, 'hand')).toContain('Elf');
    expect(names(g, 'hand')).not.toContain('Bear');
    expect(names(g, 'battlefield')).toContain('Bear');
  });
});

describe('"create a token that\'s a copy of target creature. It gains haste.": the token gains haste, not its original (707.2, 611.2)', () => {
  it('the copy has haste; the original does not', () => {
    const g = table(CARDS, [['Smith', 'Drake'], []], RECORDS, false);
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Smith'), g.hand('Drake')], to: 'battlefield' });
    g.act({ kind: 'start' });
    const drake = g.find(0, 'Drake', 'battlefield');
    g.act({ kind: 'activate', seat: 0, iid: g.find(0, 'Smith', 'battlefield'), index: 0, pay: { self: true }, targets: { t0: [{ iid: drake }] } } as never);
    settle(g, (q) => (q.kind === 'choose_objects' ? [drake] : true));
    const drakes = field(g, 'Drake');
    expect(drakes).toHaveLength(2);
    const token = drakes.find((i) => i !== drake)!;
    expect(chars(g, token)?.keywords).toContain('haste');
    expect(chars(g, drake)?.keywords).not.toContain('haste');
  });
});

describe('"when this dies, you may exile it; when you do …": it finds the card in the graveyard (400.7e, 603.12)', () => {
  const dieWith = (answer: boolean) => {
    const g = table(CARDS, [['Demon'], ['Drake']], RECORDS, false);
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Demon')], to: 'battlefield' }, { type: 'move', seat: 1, iids: [g.hand('Drake', 1)], to: 'battlefield' });
    g.act({ kind: 'start' });
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.find(0, 'Demon', 'battlefield')], to: 'graveyard' }] } as never);
    settle(g, (q) => (q.kind === 'may' ? answer : q.kind === 'choose_objects' ? q.among.slice(0, 1) : true));
    return g;
  };
  it('yes: the card is exiled from the graveyard and the opponent\'s creature is exiled', () => {
    const g = dieWith(true);
    expect(where(g, 'Demon')?.zone).toBe('exile');
    expect(where(g, 'Drake')?.zone).toBe('exile');
    expect(notes(g)).not.toMatch(/by hand/);
  });
  it('no: it stays in the graveyard, nothing is exiled', () => {
    const g = dieWith(false);
    expect(where(g, 'Demon')?.zone).toBe('graveyard');
    expect(where(g, 'Drake')?.zone).toBe('battlefield');
  });
});
