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

  it('two players: an opponent who can\'t act is passed for; one holding an instant gets the stop', () => {
    const g = new LiveTable(CARDS, [['Divination'], ['Divination']]).act({ kind: 'start' });
    g.act({ kind: 'pass', seat: 0 });
    expect(g.t.step).toBe('main2');
    const h = new LiveTable(CARDS, [['Divination'], ['Heal']]).act({ kind: 'start' });
    h.act({ kind: 'pass', seat: 0 });
    expect(h.t.step).toBe('main1');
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
