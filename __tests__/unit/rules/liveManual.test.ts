/**
 * The escape hatch: "Put a trigger on the stack" from a permanent's menu (its record's ability,
 * resolved by the engine; or free text, resolved by the players), and moving stack items by hand.
 */
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  'Soul Warden': ['Creature — Human Cleric', 'Whenever another creature enters, you gain 1 life.', ['1', '1']],
  'Prodigal Pyro': ['Creature — Human Wizard', '{T}: This creature deals 1 damage to any target.', ['1', '1']],
  Opt: ['Instant', 'You gain 2 life.'],
  Heal: ['Instant', 'You gain 5 life.'],
  'Odd Card': ['Creature — Horror', 'Whenever the moon is full, something happens.', ['1', '1']],
};

describe('putting abilities on the stack by hand', () => {
  it("a record's trigger goes on the stack without its event and resolves through the engine", () => {
    const g = new LiveTable(CARDS, [['Soul Warden']]).put(0, 'Soul Warden').act({ kind: 'start' });
    const warden = g.field('Soul Warden')[0];
    g.act({ kind: 'put_ability', seat: 0, iid: warden, index: 0 });
    expect(g.snap.stack.items).toHaveLength(1);
    expect(g.snap.stack.items[0]).toMatchObject({ kind: 'triggered', origin: 'player' });
    g.act({ kind: 'pass', seat: 0 });
    expect(g.t.players[0].life).toBe(41);
  });

  it('an activated ability put on the stack by hand pays its cost first (602.2)', () => {
    const g = new LiveTable(CARDS, [['Prodigal Pyro']]).put(0, 'Prodigal Pyro').act({ kind: 'start' });
    const pyro = g.field('Prodigal Pyro')[0];
    g.act({ kind: 'put_ability', seat: 0, iid: pyro, index: 0 });
    expect(g.t.cards[pyro].tapped).toBe(true);
    expect(g.snap.stack.items[0]).toMatchObject({ kind: 'activated', origin: 'player' });
  });

  it('free text: a manual item the players resolve, with a note', () => {
    const g = new LiveTable(CARDS, [['Odd Card']]).put(0, 'Odd Card').act({ kind: 'start' });
    g.act({ kind: 'put_ability', seat: 0, iid: g.field('Odd Card')[0], text: 'draw a card' });
    expect(g.snap.stack.items[0]).toMatchObject({ kind: 'manual', text: 'Odd Card: draw a card' });
    g.act({ kind: 'pass', seat: 0 });
    expect(g.snap.stack.items).toHaveLength(0);
    expect(g.snap.notes.join('\n')).toMatch(/Odd Card: draw a card — do it by hand/);
  });

  it('stack items move by hand (fix_move): the moved one resolves in its new place', () => {
    const g = new LiveTable(CARDS, [['Opt', 'Heal']]).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Opt') }).act({ kind: 'cast', seat: 0, iid: g.hand('Heal') });
    expect(g.stackNames()).toEqual(['Opt', 'Heal']);
    const heal = g.snap.stack.items[1].id;
    g.act({ kind: 'fix', seat: 0, event: { type: 'fix_move', seat: 0, id: heal, to: 0, reason: 'moved down by hand' } });
    expect(g.stackNames()).toEqual(['Heal', 'Opt']);
    g.act({ kind: 'pass', seat: 0 });
    expect(g.t.players[0].life).toBe(42);
  });
});
