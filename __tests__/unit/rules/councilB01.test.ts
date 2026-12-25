/**
 * Rules council, block B01 (game concepts I, 100–110), on the phone path with made-up cards:
 *  - 103.6a: after the mulligans, from the starting player round, each player is asked about a card in the
 *    opening hand that may begin the game on the battlefield; only its owner reads its name.
 *  - 104.4b: the same triggers resolving again and again with nothing between: the table is told what the
 *    rule says (a note, never a result).
 *  - 104.2b / 101.2: a win that can't happen is said plainly, with nothing to do by hand.
 */
import { fixedRolls } from '@/game/actions';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec } from './liveTable';

/** A council-style record: may begin the game on the battlefield. */
const WARD = { name: 'Dawn Ward', typeLine: 'Enchantment', faces: [{ name: 'Dawn Ward', abilities: [
  { kind: 'replacement', effect: { kind: 'opening_hand', optional: true } },
] }], source: 'council' } as unknown as CardBehaviour;

const rec = (name: string, typeLine: string, abilities: unknown[]) => ({ oracleId: name, name, typeLine, faces: [{ name, abilities }], source: 'council', version: 1, schema: 1 }) as unknown as CardBehaviour;
/** Council-style records for words the reader leaves alone. */
const RECORDS = {
  Font: rec('Font', 'Enchantment', [{ kind: 'triggered', event: { on: 'loses_life', who: 'opponent' }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }]),
  Triumph: rec('Triumph', 'Sorcery', [{ kind: 'spell', effects: [{ kind: 'win_game', who: 'you' }] }]),
  Denial: rec('Denial', 'Enchantment', [{ kind: 'static', effect: { kind: 'cant', who: 'each_opponent', action: 'win' } }]),
};

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  'Dawn Ward': ['Enchantment', '', undefined, 4, '{2}{U}{U}'],
  Sip: ['Sorcery', 'You gain 1 life.', undefined, 0, '{0}'],
  Leech: ['Enchantment', 'Whenever you gain life, each opponent loses 1 life.'],
  Font: ['Enchantment', 'Whenever an opponent loses life, you gain 1 life.'],
  Triumph: ['Sorcery', 'You win the game.', undefined, 0, '{0}'],
  Denial: ['Enchantment', "Your opponents can't win the game."],
};
const notes = (g: LiveTable) => g.snap.notes.join('\n');
const onField = (g: LiveTable, seat: number) => g.field('Dawn Ward', seat).length;

describe('opening-hand cards (103.6a)', () => {
  const table = () => { const g = new LiveTable(CARDS, [['Dawn Ward', 'Bear'], ['Dawn Ward'], ['Bear']], { 'Dawn Ward': WARD }).opening(); g.rng = fixedRolls(3, 18, 5); return g; };

  it('asks the starting player first, then the next in turn order, before the first turn; a yes puts it onto the battlefield', () => {
    const g = table().act({ kind: 'start' });
    // Ana won the roll: she is asked first, and the first turn hasn't begun.
    expect(g.snap.pending).toMatchObject({ seat: 1 });
    expect(g.question).toMatchObject({ kind: 'may', seat: 1 });
    expect(g.question!.text).toContain('Dawn Ward');
    // The others read no card name (it is still in a hand).
    expect(g.snap.pending!.text).not.toContain('Dawn Ward');
    expect(g.t.step).toBeUndefined();
    g.act({ kind: 'answer', seat: 1, answer: true });
    // Then Gabo (the player without one is never asked).
    expect(g.snap.pending).toMatchObject({ seat: 0 });
    expect(g.snap.pending!.text).not.toContain('Dawn Ward');
    g.act({ kind: 'answer', seat: 0, answer: true });
    expect(g.snap.pending).toBeUndefined();
    expect([onField(g, 0), onField(g, 1)]).toEqual([1, 1]);
    // The roll made before the questions is the one kept: Ana takes turn 1.
    expect(g.t).toMatchObject({ turn: 1, activeSeat: 1, step: 'main1' });
    expect(g.log.filter((e) => e.type === 'starting_player')).toHaveLength(1);
    expect(notes(g)).toContain('Ana begins the game with Dawn Ward on the battlefield (103.6a)');
    expect(g.replayed()).toEqual(g.t);
  });

  it('a no leaves it in the hand and nothing is said about it', () => {
    const g = table().act({ kind: 'start' }).act({ kind: 'answer', seat: 1, answer: false }).act({ kind: 'answer', seat: 0, answer: true });
    expect([onField(g, 0), onField(g, 1)]).toEqual([1, 0]);
    expect(g.t.players[1].zones.hand).toContain(g.hand('Dawn Ward', 1));
    expect(notes(g)).not.toContain('Ana begins');
    expect(notes(g)).toContain('Gabo begins the game with Dawn Ward on the battlefield (103.6a)');
    expect(g.t.step).toBe('main1');
  });

  it('the roll is not made again when the dice would now fall otherwise', () => {
    const g = table().act({ kind: 'start' });
    g.rng = fixedRolls(20, 1, 1);
    g.act({ kind: 'answer', seat: 1, answer: true }).act({ kind: 'answer', seat: 0, answer: false });
    expect(g.t.activeSeat).toBe(1);
    expect(g.snap.firstRoll?.seat).toBe(1);
  });

  it('a table where nobody has such a card starts as before', () => {
    const g = new LiveTable(CARDS, [['Bear'], ['Bear']]).opening().act({ kind: 'start' });
    expect(g.snap.pending).toBeUndefined();
    expect(g.t.step).toBe('main1');
  });
});

describe('a loop of triggers (104.4b)', () => {
  it('after the same two triggers resolved 30 times running the table is told it may be a draw; nothing is decided for it', () => {
    const g = new LiveTable(CARDS, [['Sip', 'Leech', 'Font'], ['Bear']], RECORDS);
    g.put(0, 'Leech', 'Font').act({ kind: 'start' }).act({ kind: 'cast', seat: 0, iid: g.hand('Sip') });
    let said = -1;
    for (let k = 0; k < 400 && said < 0; k++) {
      if (g.question) throw new Error(g.question.text);
      const p = g.snap.stack.priority;
      if (p === null || !g.snap.stack.items.length) break;
      g.act({ kind: 'pass', seat: p });
      if (notes(g).includes('This may be a loop')) said = g.snap.stack.history.length;
    }
    expect(said).toBeGreaterThanOrEqual(30);
    expect(notes(g)).toContain('The game is a draw only if the loop would never end by itself and nobody can stop it (104.4b)');
    // Not before 30 trigger resolutions, and the game goes on: nobody lost, the next trigger waits on the stack.
    expect(g.t.players.every((p) => !p.lost)).toBe(true);
    expect(g.snap.stack.items.length).toBeGreaterThan(0);
  });

  it('a few triggers in a row say nothing', () => {
    const g = new LiveTable(CARDS, [['Sip', 'Leech'], ['Bear']]);
    g.put(0, 'Leech').act({ kind: 'start' }).act({ kind: 'cast', seat: 0, iid: g.hand('Sip') });
    for (let k = 0; k < 20 && g.snap.stack.items.length; k++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    expect(g.t.players[1].life).toBe(39);
    expect(notes(g)).not.toContain('loop');
  });
});

describe("a win that can't happen (104.2b, 101.2)", () => {
  it('nobody loses and the note asks for nothing by hand', () => {
    const g = new LiveTable(CARDS, [['Triumph'], ['Denial']], RECORDS);
    g.put(1, 'Denial').act({ kind: 'start' }).act({ kind: 'cast', seat: 0, iid: g.hand('Triumph') });
    for (let k = 0; k < 6 && g.snap.stack.items.length; k++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    expect(g.t.players.some((p) => p.lost)).toBe(false);
    const line = g.snap.notes.find((n) => n.includes("can't win the game"));
    expect(line).toBeDefined();
    expect(line).not.toContain('by hand');
  });
});
