/**
 * Auto-pass, phase 1 (docs/AUTO_PASS_DESIGN.md, defaults only): a step where nothing triggers,
 * the stack is empty and nobody can usefully act passes by itself; combat with no possible
 * attacker is skipped; any player who could act keeps a real stop. The active player always stops
 * in their main phases, and stack items never resolve on their own.
 */
import { canAct } from '@/rules/engine/autopass';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Divination: ['Sorcery', 'Draw two cards.'],
  Heal: ['Instant', 'You gain 5 life.'],
  'Grizzly Bears': ['Creature — Bear', '', ['2', '2']],
  'Prodigal Pyro': ['Creature — Human Wizard', '{T}: This creature deals 1 damage to any target.', ['1', '1']],
  'Sorcerous Engine': ['Artifact', '{2}: You gain 1 life. Activate only as a sorcery.'],
  Clockwork: ['Artifact', 'Weird thing: frob the knob.'],
};

describe('auto-pass (phase 1 defaults)', () => {
  it('nothing can act and nothing can attack: Next step in main 1 goes to main 2 (combat skipped, no prompt)', () => {
    const g = new LiveTable(CARDS, [['Divination']]).act({ kind: 'start' });
    g.act({ kind: 'pass', seat: 0 });
    expect(g.snap.pending).toBeUndefined();
    expect(g.t.step).toBe('main2');
  });

  it('a creature that can attack: Next step in main 1 goes straight to "who attacks?"', () => {
    const g = new LiveTable(CARDS, [['Grizzly Bears']]).put(0, 'Grizzly Bears').act({ kind: 'start' });
    g.act({ kind: 'pass', seat: 0 });
    expect(g.question).toMatchObject({ kind: 'choose_objects', among: g.field('Grizzly Bears') });
    expect(g.t.step).toBe('beginning_of_combat');
  });

  it('an instant in hand keeps the real stop at the beginning of combat', () => {
    const g = new LiveTable(CARDS, [['Heal']]).act({ kind: 'start' });
    g.act({ kind: 'pass', seat: 0 });
    expect(g.t.step).toBe('beginning_of_combat');
    expect(g.snap.stack.priority).toBe(0);
  });

  it('main 2 → the next turn\'s main 1 in one tap when nothing can happen in between', () => {
    const g = new LiveTable(CARDS, [['Divination']]).act({ kind: 'start' });
    g.act({ kind: 'pass', seat: 0 }); // → main 2
    g.act({ kind: 'pass', seat: 0 }); // end step, cleanup, untap, upkeep, draw: nothing → main 1
    expect(g.t.turn).toBe(2);
    expect(g.t.step).toBe('main1');
  });

  it('two players: an opponent who can\'t act is passed for; one holding an instant gets the stop at beginning of combat, not in the main phase', () => {
    const g = new LiveTable(CARDS, [['Divination'], ['Divination']]).act({ kind: 'start' });
    g.act({ kind: 'pass', seat: 0 });
    expect(g.t.step).toBe('main2');
    const h = new LiveTable(CARDS, [['Divination'], ['Heal']]).act({ kind: 'start' });
    h.act({ kind: 'pass', seat: 0 });
    expect(h.t.step).toBe('beginning_of_combat');
    expect(h.snap.stack.priority).toBe(1);
  });

  it('the stack is never resolved by auto-pass', () => {
    const g = new LiveTable(CARDS, [['Heal', 'Divination']]).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Heal') });
    expect(g.stackNames()).toEqual(['Heal']);
  });

  it('could act: instant-speed abilities yes, sorcery-speed or tapped no, unreadable yes', () => {
    const check = (names: string[], tap = false) => {
      const g = new LiveTable(CARDS, [names]).put(0, ...names).act({ kind: 'start' });
      if (tap) g.act({ kind: 'manual', seat: 0, events: [{ type: 'tap', seat: 0, iids: g.t.players[0].zones.battlefield, tapped: true }] });
      return canAct({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf, 0);
    };
    expect(check(['Prodigal Pyro'])).toBe(true);
    expect(check(['Prodigal Pyro'], true)).toBe(false);
    expect(check(['Sorcerous Engine'])).toBe(false);
    expect(check(['Clockwork'])).toBe(true);
    expect(check(['Grizzly Bears'])).toBe(false);
  });
});

describe("other players' stops on your turn: beginning of combat, attacks against them, end step; and a raised hand", () => {
  it('an opponent who could act is asked at beginning of combat and in the end step, never in your main phases', () => {
    const g = new LiveTable(CARDS, [['Divination'], ['Heal']]).act({ kind: 'start' });
    g.act({ kind: 'pass', seat: 0 });
    expect([g.t.step, g.snap.stack.priority]).toEqual(['beginning_of_combat', 1]);
    // Nothing attacks: on to main 2, where only the active player stops.
    g.act({ kind: 'pass', seat: 1 });
    expect([g.t.step, g.snap.stack.priority]).toEqual(['main2', 0]);
    g.act({ kind: 'pass', seat: 0 });
    expect([g.t.step, g.snap.stack.priority]).toEqual(['end', 1]);
  });

  it('an opponent who is attacked and could act gets the window before blocks; one who is not attacked does not', () => {
    const g = new LiveTable(CARDS, [['Grizzly Bears'], ['Heal'], ['Heal']]).put(0, 'Grizzly Bears').act({ kind: 'start' });
    g.act({ kind: 'pass', seat: 0 });
    // Beginning of combat first: both opponents could act.
    for (let i = 0; i < 4 && g.t.step === 'beginning_of_combat' && g.snap.stack.priority !== null && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority });
    expect(g.question?.kind).toBe('choose_objects');
    g.act({ kind: 'answer', seat: 0, answer: g.field('Grizzly Bears') });
    if (g.question?.kind === 'choose_option') g.act({ kind: 'answer', seat: 0, answer: 0 });
    // Attacking Ana (seat 1): after attackers are declared she gets the stop; Cara (seat 2) is passed for.
    expect(g.t.step).toBe('declare_attackers');
    const seen: number[] = [];
    for (let i = 0; i < 6 && g.t.step === 'declare_attackers' && g.snap.stack.priority !== null && !g.snap.pending; i++) { seen.push(g.snap.stack.priority); g.act({ kind: 'pass', seat: g.snap.stack.priority }); }
    expect(seen).toContain(1);
    expect(seen).not.toContain(2);
  });

  it('a raised hand: a player with nothing to cast gets a real stop at their next priority, once; everyone sees the hand', () => {
    const g = new LiveTable(CARDS, [['Divination'], ['Divination']]).act({ kind: 'start' });
    g.act({ kind: 'hold', seat: 1 });
    expect(g.snap.holds).toEqual([1]);
    expect(g.snap.notes.join('\n')).toMatch(/Ana asks to hold their next priority/);
    g.act({ kind: 'pass', seat: 0 });
    // Her next priority: the main phase, where she would have been passed for.
    expect([g.t.step, g.snap.stack.priority]).toEqual(['main1', 1]);
    // Used up: her next pass goes on as usual (she can't act, so the turn moves to main 2).
    expect(g.snap.holds).toBeUndefined();
    g.act({ kind: 'pass', seat: 1 });
    expect([g.t.step, g.snap.stack.priority]).toEqual(['main2', 0]);
  });

  it('a raised hand stops "End turn" too, and can be lowered', () => {
    const g = new LiveTable(CARDS, [['Divination'], ['Divination']]).act({ kind: 'start' });
    g.act({ kind: 'hold', seat: 1 }).act({ kind: 'hold', seat: 1, on: false });
    expect(g.snap.holds).toBeUndefined();
    g.act({ kind: 'hold', seat: 1 });
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    expect(g.t.turn).toBe(1);
    expect(g.snap.stack.priority).toBe(1);
    expect(g.snap.holds).toBeUndefined();
  });
});
