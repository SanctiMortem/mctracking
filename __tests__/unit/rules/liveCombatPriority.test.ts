/**
 * J40 (508.2, 509.2): after attackers are declared, and after blockers (none included), players get
 * priority. Someone holding a Fog gets a stop there; with nothing to do, combat flows on by itself.
 */
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Cobra: ['Creature — Snake', '', ['3', '3']],
  Fog: ['Instant', 'Prevent all combat damage that would be dealt this turn.', undefined, 1, '{G}'],
};

function attack(anaHand: string[]) {
  const g = new LiveTable(CARDS, [['Cobra'], anaHand]).put(0, 'Cobra').act({ kind: 'start' });
  if (anaHand.includes('Forest')) g.put(1, 'Forest');
  for (let i = 0; i < 8 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  g.act({ kind: 'answer', seat: 0, answer: g.field('Cobra') });
  return g;
}

describe('priority in combat', () => {
  it('Ana holding Fog gets priority after attackers are declared (508.2) and can cast it', () => {
    const g = attack(['Fog', 'Forest']);
    expect(g.t.step).toBe('declare_attackers');
    expect(g.snap.stack.priority).toBe(1);
    g.act({ kind: 'cast', seat: 1, iid: g.hand('Fog', 1), pay: { sources: [{ iid: g.field('Forest', 1)[0], index: 0 }] } });
    expect(g.stackNames()).toEqual(['Fog']);
  });

  it('after no blocks she gets priority again (509.2)', () => {
    const g = attack(['Fog', 'Forest']);
    g.act({ kind: 'pass', seat: 1 }); // Ana passes after attackers
    // No blockers (Ana has none): straight to the declare blockers step's priority.
    if (g.question?.kind === 'choose_objects') g.act({ kind: 'answer', seat: 1, answer: [] });
    expect(g.t.step).toBe('declare_blockers');
    expect(g.snap.stack.priority).toBe(1);
  });

  it('with nothing to respond with, combat runs to damage by itself', () => {
    const g = attack([]);
    for (let i = 0; i < 6 && g.t.step !== 'main2'; i++) {
      if (g.question) g.act({ kind: 'answer', seat: g.question.seat, answer: g.question.kind === 'choose_objects' ? [] : 0 });
      else break;
    }
    expect(g.t.players[1].life).toBe(37);
  });
});
