/**
 * Combat at a table with real seats (CR 506–511): once attackers are declared, empty combat steps
 * pass by themselves; a defender who can't block isn't asked; combat damage happens on its own and
 * its triggers go on the stack; attacks can be split between opponents.
 */
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Cobra: ['Creature — Snake', 'Whenever this creature deals combat damage to a player, you gain 1 life.', ['2', '2']],
  Bird: ['Creature — Bird', 'Flying', ['1', '1']],
  Squire: ['Creature — Human', '', ['1', '1']],
  Grizzly: ['Creature — Bear', '', ['2', '2']],
};

/** Both phones pass in main 1 and at the beginning of combat; then the attack question. */
function toAttack(g: LiveTable) {
  for (let i = 0; i < 6 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0 });
}

describe('combat at a table', () => {
  it("Cobra attacks, nobody can block: declare → damage → trigger, no one taps through empty steps", () => {
    const g = new LiveTable(CARDS, [['Cobra'], []]).put(0, 'Cobra').act({ kind: 'start' });
    toAttack(g);
    g.act({ kind: 'answer', seat: 0, answer: g.field('Cobra') });
    // Straight to combat damage: Ana took 2, Cobra's trigger waits on the stack.
    expect(g.t.step).toBe('combat_damage');
    expect(g.t.players[1].life).toBe(38);
    expect(g.stackNames()).toEqual(['Cobra']);
    g.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 });
    // Resolved; combat finishes by itself.
    expect(g.t.players[0].life).toBe(41);
    expect(g.t.step).toBe('main2');
    expect(g.replayed()).toEqual(g.t);
  });

  it('the defender can block: asked once, "No blocks" lets damage through', () => {
    const g = new LiveTable(CARDS, [['Cobra'], ['Squire']]).put(0, 'Cobra').put(1, 'Squire').act({ kind: 'start' });
    toAttack(g);
    g.act({ kind: 'answer', seat: 0, answer: g.field('Cobra') });
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 1, min: 0, none: 'No blocks' });
    g.act({ kind: 'answer', seat: 1, answer: [] });
    expect(g.t.step).toBe('combat_damage');
    expect(g.t.players[1].life).toBe(38);
  });

  it('a defender whose creatures can\'t block (flying attacker) is not asked', () => {
    const g = new LiveTable(CARDS, [['Bird'], ['Squire']]).put(0, 'Bird').put(1, 'Squire').act({ kind: 'start' });
    toAttack(g);
    g.act({ kind: 'answer', seat: 0, answer: g.field('Bird') });
    expect(g.snap.pending).toBeUndefined();
    expect(g.t.step).toBe('main2');
    expect(g.t.players[1].life).toBe(39);
  });

  it('a block: damage between the creatures, the attacker dies', () => {
    const g = new LiveTable(CARDS, [['Squire'], ['Grizzly']]).put(0, 'Squire').put(1, 'Grizzly').act({ kind: 'start' });
    toAttack(g);
    g.act({ kind: 'answer', seat: 0, answer: g.field('Squire') });
    g.act({ kind: 'answer', seat: 1, answer: g.field('Grizzly', 1) });
    // Blocks are on the table before damage: Gabo is shown the plan and deals it.
    expect(g.question).toMatchObject({ kind: 'choose_option', seat: 0, text: 'Combat damage: Squire deals 1 to Grizzly · Grizzly deals 2 to Squire' });
    g.act({ kind: 'answer', seat: 0, answer: 0 });
    expect(g.field('Squire')).toHaveLength(0);
    expect(g.t.players[1].life).toBe(40);
    expect(g.t.step).toBe('main2');
  });

  it('three players: the attackers split between the two opponents', () => {
    const g = new LiveTable(CARDS, [['Cobra', 'Grizzly'], [], []]).put(0, 'Cobra', 'Grizzly').act({ kind: 'start' });
    for (let i = 0; i < 9 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    const [cobra, bear] = [g.field('Cobra')[0], g.field('Grizzly')[0]];
    g.act({ kind: 'answer', seat: 0, answer: [cobra, bear] });
    expect(g.question).toMatchObject({ kind: 'choose_option', options: ['All attack Ana', 'All attack Cara', 'Split them up'] });
    g.act({ kind: 'answer', seat: 0, answer: 2 });
    expect(g.question?.text).toMatch(/attacks whom/);
    g.act({ kind: 'answer', seat: 0, answer: 0 }); // Cobra → Ana
    g.act({ kind: 'answer', seat: 0, answer: 1 }); // Bear → Cara
    expect(g.t.players.map((p) => p.life)).toEqual([40, 38, 38]);
  });
});
