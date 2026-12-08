/**
 * Round 3, cards A (third file): gaps found behind the card lab's refusals (cards A–L), each on a
 * board where the card can actually work. Made-up cards only.
 */
import { LiveTable, type CardSpec } from './liveTable';
import { BASE, cast, names, notes, rec, settle, setup, spell } from './liveRound3Kit';

void rec; void setup;

/** Seat 1's first main phase, with seat 1 holding priority. */
function toOpponentsMain(g: LiveTable) {
  g.act({ kind: 'advance', seat: 0, until: 'next_turn' }); settle(g, () => []);
  for (let i = 0; i < 8 && !(g.t.step === 'main1' && g.snap.stack.priority === 1); i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
}

describe('a spell cast while another resolves, on someone else\'s turn (608.2g)', () => {
  const CARDS = { ...BASE, Denial: ['Instant', 'Cascade\nCounter target spell.', undefined, 5] as CardSpec, Rite: ['Sorcery', 'You gain 5 life.'] as CardSpec };

  it('cascade from an instant cast in an opponent\'s turn casts its hit; the active player then has priority', () => {
    const g = new LiveTable(CARDS, [['Denial', 'Elf'], ['Rite']]);
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Elf')], to: 'library', where: 'top' });
    g.act({ kind: 'start' });
    toOpponentsMain(g);
    cast(g, 'Rite', 1);
    g.act({ kind: 'pass', seat: 1 });
    cast(g, 'Denial');
    // Target for the counterspell, then the cascade trigger resolves first: cast the Elf.
    settle(g, (q) => (q.kind === 'choose_objects' ? q.among.slice(0, 1) : true));
    expect(notes(g)).not.toMatch(/isn't cast|by hand/);
    expect(names(g, 'battlefield', 0)).toEqual(['Elf']);
    expect(names(g, 'graveyard', 1)).toEqual(['Rite']);
    expect(g.t.players[1].life).toBe(40);
    expect(g.snap.stack.priority).toBe(1);
  });
});

describe('"its controller may draw … at the beginning of the next turn\'s upkeep" after countering a spell', () => {
  const CARDS = { ...BASE, Refusal: ['Instant', ''] as CardSpec, Rite: ['Sorcery', 'You gain 5 life.'] as CardSpec };
  const records = { Refusal: spell('Refusal', [
    { kind: 'counter_spell', what: { quantifier: 'target', noun: 'spell' } },
    { kind: 'delayed', event: { on: 'step', step: 'upkeep', whose: 'next' }, effects: [{ kind: 'may', who: 'its_controller', effects: [{ kind: 'draw', who: 'its_controller', amount: 2 }] }] },
    { kind: 'delayed', event: { on: 'step', step: 'upkeep', whose: 'next' }, effects: [{ kind: 'draw', who: 'you', amount: 1 }] },
  ]) };

  it('the countered spell\'s controller is the one asked, and the one who draws', () => {
    const g = new LiveTable(CARDS, [['Refusal'], ['Rite']], records);
    g.act({ kind: 'start' });
    toOpponentsMain(g);
    cast(g, 'Rite', 1);
    g.act({ kind: 'pass', seat: 1 });
    cast(g, 'Refusal');
    settle(g, (q) => (q.kind === 'choose_objects' ? q.among.slice(0, 1) : true));
    expect(names(g, 'graveyard', 1)).toEqual(['Rite']);
    const mine = g.t.players[0].zones.library.length, theirs = g.t.players[1].zones.library.length;
    // The next turn's upkeep (ours): both delayed triggers.
    g.act({ kind: 'advance', seat: 1, until: 'next_turn' });
    const asked: number[] = [];
    settle(g, (q) => { if (q.kind === 'may') asked.push(q.seat); return q.kind === 'choose_objects' ? [] : true; });
    expect(asked).toEqual([1]);
    expect(notes(g)).not.toMatch(/by hand/);
    // They drew two; we drew one for the spell and one for the turn.
    expect(g.t.players[1].zones.library.length).toBe(theirs - 2);
    expect(g.t.players[0].zones.library.length).toBe(mine - 2);
  });
});
