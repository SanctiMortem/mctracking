/**
 * Item 14: only the active player moves the turn on (the engine and the table server refuse it from
 * anyone else); End turn passes the active player through the rest of the turn, while an opponent
 * who could act still gets a real stop.
 */
import { validate } from '@/game/validate';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Heal: ['Instant', 'You gain 5 life.'],
  Divination: ['Sorcery', 'Draw two cards.'],
  'End Healer': ['Creature — Cleric', 'At the beginning of your end step, you gain 5 life.', ['1', '1']],
};

describe('ending the turn', () => {
  it('a non-active seat is refused by the engine and by the table server', () => {
    const g = new LiveTable(CARDS, [['Divination'], ['Divination']]).act({ kind: 'start' });
    expect(g.refusal({ kind: 'advance', seat: 1, until: 'next_turn' })).toMatch(/Only the active player/);
    expect(validate(g.t, { type: 'next_turn', seat: 1 }, 1)).toMatch(/Only the active player ends the turn/);
    expect(validate(g.t, { type: 'next_turn', seat: 1 }, 0)).toBeNull();
  });

  it('End turn: step triggers still fire, and an opponent holding an instant still gets a stop; then the turn carries on', () => {
    const g = new LiveTable(CARDS, [['End Healer', 'Divination'], ['Heal']]).put(0, 'End Healer').act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    // Ana can respond: the table waits for her in main 1 (the first step she gets priority).
    expect(g.snap.stack.priority).toBe(1);
    expect(g.t.turn).toBe(1);
    g.act({ kind: 'pass', seat: 1 });
    // … end step: Gabo's trigger fires on its own and waits on the stack.
    for (let i = 0; i < 6 && !g.snap.stack.items.length && g.t.turn === 1; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    expect(g.t.step).toBe('end');
    expect(g.stackNames()).toEqual(['End Healer']);
    g.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 });
    expect(g.t.players[0].life).toBe(45);
    for (let i = 0; i < 6 && g.t.turn === 1; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    expect(g.t.turn).toBe(2);
    expect(g.t.activeSeat).toBe(1);
  });
});
