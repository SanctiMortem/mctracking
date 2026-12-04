/**
 * Steps fire their triggers at the live table (CR 503.1a, 504.2, 505.1, 507.1, 513.1, 603.3b):
 * moving to a step puts every "at the beginning of …" trigger on the stack; a player with
 * several at once orders them; identical ones aren't asked about.
 */
import { LiveTable, type CardSpec } from './liveTable';

const cr = (life: number) => `you gain ${life} life.`;
const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  'Upkeep Healer': ['Creature — Cleric', `At the beginning of your upkeep, ${cr(1)}`, ['1', '1']],
  'Upkeep Scholar': ['Creature — Wizard', 'At the beginning of your upkeep, draw a card.', ['1', '1']],
  'Draw Healer': ['Creature — Cleric', `At the beginning of your draw step, ${cr(2)}`, ['1', '1']],
  'Main Healer': ['Creature — Cleric', `At the beginning of your precombat main phase, ${cr(3)}`, ['1', '1']],
  'Combat Healer': ['Creature — Cleric', `At the beginning of combat on your turn, ${cr(4)}`, ['1', '1']],
  'End Healer': ['Creature — Cleric', `At the beginning of your end step, ${cr(5)}`, ['1', '1']],
  'Opponent Upkeep': ['Creature — Cleric', `At the beginning of each opponent's upkeep, ${cr(6)}`, ['1', '1']],
};

/** Pass priority (resolving the stack) until `step` starts, answering any order question with the order given. */
function passTo(g: LiveTable, step: string, seat = 0) {
  for (let i = 0; i < 40 && g.t.step !== step; i++) {
    // Nobody attacks in these tests.
    if (g.snap.pending && g.question?.kind === 'choose_objects') { g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: [] }); continue; }
    const s = g.snap.stack.priority ?? seat;
    g.act({ kind: 'pass', seat: s });
  }
  expect(g.t.step).toBe(step);
}

describe('step triggers at the live table', () => {
  it('each step fires its own triggers when the table moves there', () => {
    const g = new LiveTable(CARDS, [['Draw Healer', 'Main Healer', 'Combat Healer', 'End Healer']]).put(0, 'Draw Healer', 'Main Healer', 'Combat Healer', 'End Healer').act({ kind: 'start' });
    const life = () => g.t.players[0].life;
    passTo(g, 'beginning_of_combat');
    expect(g.stackNames()).toEqual(['Combat Healer']);
    g.act({ kind: 'pass', seat: 0 });
    expect(life()).toBe(44);
    passTo(g, 'end');
    expect(g.stackNames()).toEqual(['End Healer']);
    g.act({ kind: 'pass', seat: 0 });
    expect(life()).toBe(49);
    // Next turn: draw step, then precombat main.
    passTo(g, 'draw');
    expect(g.stackNames()).toEqual(['Draw Healer']);
    g.act({ kind: 'pass', seat: 0 });
    passTo(g, 'main1');
    expect(g.stackNames()).toEqual(['Main Healer']);
    g.act({ kind: 'pass', seat: 0 });
    expect(life()).toBe(54);
  });

  it('two different upkeep triggers: the controller orders them (603.3b)', () => {
    const g = new LiveTable(CARDS, [['Upkeep Healer', 'Upkeep Scholar']]).put(0, 'Upkeep Healer', 'Upkeep Scholar').act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    expect(g.question).toMatchObject({ kind: 'order_items', seat: 0 });
    const items = (g.question as { items: { id: string; label: string }[] }).items;
    expect(items).toHaveLength(2);
    // Put the Scholar first: the Healer is on top and resolves first.
    const order = [...items.filter((i) => /Scholar/.test(i.label)), ...items.filter((i) => !/Scholar/.test(i.label))].map((i) => i.id);
    g.act({ kind: 'answer', seat: 0, answer: order });
    expect(g.t.step).toBe('upkeep');
    expect(g.stackNames()).toEqual(['Upkeep Scholar', 'Upkeep Healer']);
    expect(g.replayed()).toEqual(g.t);
  });

  it('two identical triggers are not asked about', () => {
    const g = new LiveTable(CARDS, [['Upkeep Healer']]).act({ kind: 'start' });
    const healer = g.hand('Upkeep Healer');
    g.put(0, 'Upkeep Healer');
    void healer;
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    expect(g.snap.pending).toBeUndefined();
    expect(g.stackNames()).toEqual(['Upkeep Healer']);
  });

  it("APNAP: the active player's triggers go on the stack first, the opponent's resolve first", () => {
    const g = new LiveTable(CARDS, [['Upkeep Healer'], ['Opponent Upkeep']]).put(0, 'Upkeep Healer').put(1, 'Opponent Upkeep');
    g.t = { ...g.t, activeSeat: 1 };
    g.act({ kind: 'start' });
    // Seat 1 ends their turn; seat 0's upkeep: both trigger.
    for (let i = 0; i < 40 && g.t.activeSeat !== 0; i++) {
      if (g.snap.pending) g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: [] });
      else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 1 });
    }
    passTo(g, 'upkeep');
    expect(g.stackNames()).toEqual(['Upkeep Healer', 'Opponent Upkeep']);
  });

  it('a step chosen by hand walks the engine there, firing the steps on the way', () => {
    const g = new LiveTable(CARDS, [['Combat Healer', 'End Healer']]).put(0, 'Combat Healer', 'End Healer').act({ kind: 'start' });
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'step', seat: 0, step: 'end' }] });
    expect(g.t.step).toBe('beginning_of_combat'); // stopped: a trigger needs the stack
    expect(g.stackNames()).toEqual(['Combat Healer']);
  });
});
