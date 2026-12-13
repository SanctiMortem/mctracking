/**
 * The table's auto-pass (docs/AUTO_PASS_DESIGN.md §9, Gabo's request of 2026-12-11), for table games
 * started with `flow: 'auto'`: the engine passes for every player on every cast, ability and trigger
 * and stops for a player only on their own turn's main phases, when attacked, when something asks
 * them, right after they cast or activate (117.3c), or when they hold (Next / All). Every pass is a
 * real pass in turn order. Made-up cards.
 */
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Heal: ['Instant', 'You gain 5 life.'],
  Spark: ['Instant', 'Spark deals 2 damage to any target.'],
  Divination: ['Sorcery', 'Draw two cards.'],
  'Grizzly Bears': ['Creature — Bear', '', ['2', '2']],
  'Wisp Caller': ['Creature — Spirit', 'When Wisp Caller enters, you gain 2 life.', ['1', '1']],
  'Bolt Hound': ['Creature — Dog', 'When Bolt Hound enters, Bolt Hound deals 1 damage to any target.', ['1', '1']],
};

const start = (seats: string[][]) => new LiveTable(CARDS, seats).act({ kind: 'start', flow: 'auto' });
const passes = (g: LiveTable) => g.snap.stack.history.length;

describe('default: the table passes for you on casts and triggers', () => {
  it('a trigger that needs no choice goes on the stack and resolves without stopping anyone', () => {
    const g = start([['Wisp Caller'], ['Heal']]);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Wisp Caller'), pay: { self: true } });
    // 117.3c: Gabo keeps priority after casting (he may add more).
    expect(g.snap.stack.priority).toBe(0);
    g.act({ kind: 'pass', seat: 0 });
    // Ana (holding an instant) was passed for; the creature and its trigger both resolved.
    expect(g.snap.stack.items).toHaveLength(0);
    expect(g.t.players[0].life).toBe(42);
    expect(g.t.step).toBe('main1');
    expect(g.snap.stack.priority).toBe(0);
    expect(passes(g)).toBe(2);
  });

  it('stops for a choice: a trigger of mine that needs a target asks me, then the game goes on', () => {
    const g = start([['Bolt Hound'], []]);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Bolt Hound'), pay: { self: true } });
    g.act({ kind: 'pass', seat: 0 });
    expect(g.snap.pending).toMatchObject({ seat: 0 });
    g.act({ kind: 'answer', seat: 0, answer: ['p1'] });
    // It targets the other player: by default they get a stop (pass until something targets me), then it resolves.
    expect(g.snap.stack.priority).toBe(1);
    g.act({ kind: 'pass', seat: 1 });
    expect(g.snap.stack.items).toHaveLength(0);
    expect(g.t.players[1].life).toBe(39);
  });

  it('an opponent casting on my turn: I am passed for (my hand is never looked at)', () => {
    const g = start([['Divination'], ['Heal', 'Spark']]);
    g.act({ kind: 'pass', seat: 0 }); // no creatures: to main 2
    expect(g.t.step).toBe('main2');
    // Ana gets no stop on Gabo's turn without holding (the hand isn't read: no timing tells).
    expect(g.snap.stack.priority).toBe(0);
  });

  it('stops for blocks when attacked: the defender holding cards gets the stop before blocks, then the blockers question', () => {
    const g = start([['Grizzly Bears'], ['Heal', 'Grizzly Bears']]).put(0, 'Grizzly Bears').put(1, 'Grizzly Bears');
    g.act({ kind: 'pass', seat: 0 });
    g.act({ kind: 'answer', seat: 0, answer: g.field('Grizzly Bears') });
    expect(g.t.step).toBe('declare_attackers');
    expect(g.snap.stack.priority).toBe(1);
    g.act({ kind: 'pass', seat: 1 });
    expect(g.snap.pending).toMatchObject({ seat: 1 });
  });

  it('with an empty hand and nothing to use the defender goes straight to the blockers question', () => {
    const g = start([['Grizzly Bears'], ['Grizzly Bears']]).put(0, 'Grizzly Bears').put(1, 'Grizzly Bears');
    g.act({ kind: 'pass', seat: 0 });
    g.act({ kind: 'answer', seat: 0, answer: g.field('Grizzly Bears') });
    expect(g.snap.pending).toMatchObject({ seat: 1 });
  });
});

describe('Hold', () => {
  it('Next: stops at the very next priority, once, then back to the default by itself', () => {
    const g = start([['Heal', 'Heal'], []]);
    g.act({ kind: 'hold', seat: 1, mode: 'next' });
    const [a, b] = g.t.players[0].zones.hand.filter((i) => g.t.defs[g.t.cards[i].defId].name === 'Heal');
    g.act({ kind: 'cast', seat: 0, iid: a, pay: { self: true } });
    g.act({ kind: 'pass', seat: 0 });
    expect(g.snap.stack.priority).toBe(1); // Ana's hand was raised
    g.act({ kind: 'pass', seat: 1 });
    expect(g.snap.stack.items).toHaveLength(0);
    expect(g.snap.holds).toBeUndefined();
    g.act({ kind: 'cast', seat: 0, iid: b, pay: { self: true } });
    g.act({ kind: 'pass', seat: 0 });
    expect(g.snap.stack.items).toHaveLength(0); // passed for this time
    expect(g.t.players[0].life).toBe(50);
  });

  it('All: stops at every priority (a pass with keep holds on); a plain Pass ends it, with one more stop (Next)', () => {
    const g = start([['Heal', 'Heal', 'Heal'], []]);
    g.act({ kind: 'hold', seat: 1, mode: 'all' });
    const heals = g.t.players[0].zones.hand.filter((i) => g.t.defs[g.t.cards[i].defId].name === 'Heal');
    for (const iid of heals.slice(0, 2)) {
      g.act({ kind: 'cast', seat: 0, iid, pay: { self: true } });
      g.act({ kind: 'pass', seat: 0 });
      expect(g.snap.stack.priority).toBe(1);
      g.act({ kind: 'pass', seat: 1, keep: true });
      expect(g.snap.holdAll).toEqual([1]);
    }
    // A plain Pass: back to the default.
    g.act({ kind: 'cast', seat: 0, iid: heals[2], pay: { self: true } });
    g.act({ kind: 'pass', seat: 0 });
    g.act({ kind: 'pass', seat: 1 });
    expect(g.snap.holdAll).toBeUndefined();
    expect(g.snap.holds).toEqual([1]); // one more stop, then the default
    expect(g.snap.stack.items).toHaveLength(0);
    expect(g.t.players[0].life).toBe(55);
  });

  it('All is public; lowering the hand ends it', () => {
    const g = start([[], []]);
    g.act({ kind: 'hold', seat: 1, mode: 'all' });
    expect(g.snap.holdAll).toEqual([1]);
    g.act({ kind: 'hold', seat: 1, on: false });
    expect(g.snap.holdAll).toBeUndefined();
    expect(g.snap.holds).toBeUndefined();
  });
});

describe('Pass level: until something targets me', () => {
  it('stops when a spell targets me, not otherwise', () => {
    const g = start([['Heal', 'Spark'], []]);
    g.act({ kind: 'pass_level', seat: 1, level: 'targeted' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Heal'), pay: { self: true } });
    g.act({ kind: 'pass', seat: 0 });
    expect(g.snap.stack.items).toHaveLength(0); // not targeted: passed for
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Spark'), pay: { self: true } });
    if (g.snap.pending) g.act({ kind: 'answer', seat: 0, answer: ['p1'] });
    g.act({ kind: 'pass', seat: 0 });
    expect(g.snap.stack.priority).toBe(1); // Ana is targeted: her stop
    g.act({ kind: 'pass', seat: 1 });
    expect(g.t.players[1].life).toBe(38);
    // Back to the default level.
    g.act({ kind: 'pass_level', seat: 1, level: 'casts' });
    expect(g.snap.passLevel).toEqual({ 1: 'casts' });
  });
});

describe('solo and older tables keep the old behaviour', () => {
  it('without flow nothing on the stack is passed for', () => {
    const g = new LiveTable(CARDS, [['Heal'], []]).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Heal'), pay: { self: true } });
    g.act({ kind: 'pass', seat: 0 });
    expect(g.snap.stack.items).toHaveLength(1);
    expect(g.snap.stack.priority).toBe(1);
  });

  it('a solo table never gets the flow', () => {
    const g = new LiveTable(CARDS, [['Heal']]).act({ kind: 'start', flow: 'auto' });
    expect(g.snap.flow).toBeUndefined();
  });
});
