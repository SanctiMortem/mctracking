/**
 * Targets are chosen as an item goes on the stack (601.2c, 603.3d), "up to one" included;
 * a target gone by resolution fizzles it (608.2b); fight damage runs state-based actions and
 * death triggers. Kogla-style ETB fight uses its council record's shape.
 */
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  'Fight Ape': ['Creature — Ape', 'When this creature enters, it fights up to one target creature an opponent controls.', ['6', '6']],
  'Even Ape': ['Creature — Ape', 'When this creature enters, it fights up to one target creature an opponent controls.', ['3', '3']],
  'Grizzly Bears': ['Creature — Bear', '', ['2', '2']],
  'Big Bear': ['Creature — Bear', '', ['3', '3']],
  'Blood Artist': ['Creature — Vampire', 'Whenever Blood Artist or another creature dies, target player loses 1 life and you gain 1 life.', ['0', '1']],
  'Must Ape': ['Creature — Ape', "When this creature enters, it fights target creature you don't control.", ['4', '4']],
  Unsummon: ['Instant', 'Return target creature to its owner\'s hand.'],
};

/** Ana's board: given creatures; Gabo casts the Ape on his turn. */
function setup(gabo: string[], ana: string[], anaHand: string[] = []) {
  const g = new LiveTable(CARDS, [gabo, [...ana, ...anaHand]]);
  for (const n of ana) g.put(1, n);
  return g.act({ kind: 'start' });
}

describe('targets at trigger time, fizzles, fights', () => {
  it('an ETB "fights up to one target" asks the target as it triggers; the fight kills the Bear; Blood Artist sees it', () => {
    const g = setup(['Fight Ape', 'Blood Artist'], ['Grizzly Bears']);
    g.put(0, 'Blood Artist');
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Fight Ape') });
    g.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 }); // the Ape resolves; its trigger goes on the stack
    expect(g.stackNames()).toEqual(['Fight Ape']);
    const bear = g.field('Grizzly Bears', 1)[0];
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0, among: [bear], min: 0, max: 1 });
    g.act({ kind: 'answer', seat: 0, answer: [bear] });
    expect(g.snap.stack.items[0].targets.t0).toEqual([{ iid: bear }]);
    g.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 });
    // Blood Artist's "target player" may be Gabo himself: he's asked (115.1); he picks Ana.
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0, among: ['p0', 'p1'] });
    g.act({ kind: 'answer', seat: 0, answer: ['p1'] });
    expect(g.field('Grizzly Bears', 1)).toHaveLength(0);
    expect(g.snap.overlay.damage[g.field('Fight Ape')[0]]).toBe(2); // damage stays marked until cleanup
    expect(g.stackNames()).toEqual(['Blood Artist']); // the death trigger
  });

  it('"up to one" may choose none: the trigger resolves doing nothing', () => {
    const g = setup(['Fight Ape'], ['Grizzly Bears']);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Fight Ape') }).act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 });
    g.act({ kind: 'answer', seat: 0, answer: [] });
    g.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 });
    expect(g.field('Grizzly Bears', 1)).toHaveLength(1);
  });

  it('the target leaves before it resolves: the trigger fizzles (608.2b)', () => {
    const g = setup(['Fight Ape'], ['Grizzly Bears'], ['Unsummon']);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Fight Ape') }).act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 });
    const bear = g.field('Grizzly Bears', 1)[0];
    g.act({ kind: 'answer', seat: 0, answer: [bear] });
    g.act({ kind: 'pass', seat: 0 });
    g.act({ kind: 'cast', seat: 1, iid: g.hand('Unsummon', 1), targets: { t0: [{ iid: bear }] } });
    g.act({ kind: 'pass', seat: 1 }).act({ kind: 'pass', seat: 0 }); // Unsummon resolves
    g.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 }); // the fight: its target is gone
    expect(g.snap.stack.history.slice(-1)[0]).toMatchObject({ outcome: 'fizzled' });
    expect(g.snap.notes.join(' ')).toMatch(/fizzled, no legal targets \(608\.2b\)/);
    expect(g.snap.overlay.damage[g.field('Fight Ape')[0]] ?? 0).toBe(0);
  });

  it('a fight that kills both', () => {
    const g = setup(['Even Ape'], ['Big Bear']);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Even Ape') }).act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 });
    g.act({ kind: 'answer', seat: 0, answer: g.field('Big Bear', 1) });
    g.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 });
    expect(g.field('Even Ape')).toHaveLength(0);
    expect(g.field('Big Bear', 1)).toHaveLength(0);
  });

  it('no opposing creature: an "up to one" trigger just has no target', () => {
    const g = setup(['Fight Ape'], []);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Fight Ape') }).act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 });
    expect(g.snap.pending).toBeUndefined();
  });

  it('a required target with nothing legal: the trigger is removed from the stack (603.3d)', () => {
    const g = setup(['Must Ape'], []);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Must Ape') }).act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 });
    expect(g.field('Must Ape')).toHaveLength(1);
    expect(g.snap.stack.items).toHaveLength(0);
    expect(g.snap.notes.join(' ')).toMatch(/no legal target, so the trigger is removed \(603\.3d\)/);
  });
});
