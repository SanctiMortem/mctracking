/**
 * Temporary P/T changes count everywhere: a 7/7 whose power and toughness are doubled is 14/14
 * until end of turn (701.10d-e: +X/+X, X its current values), the breakdown names the source, and
 * combat damage uses it.
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { ptOf } from '@/components/table/pt';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Wurm: ['Creature — Wurm', '', ['7', '7']],
  Growth: ['Instant', "Double target creature's power and toughness until end of turn.", undefined, 0, '{0}'],
};
const growth = { name: 'Growth', faces: [{ name: 'Growth', abilities: [{ kind: 'spell', effects: [{ kind: 'double', what: 'power_and_toughness', of: { quantifier: 'target', types: ['creature'] }, duration: 'end_of_turn' }] }] }] } as unknown as CardBehaviour;

describe('doubling power and toughness', () => {
  it('a 7/7 doubled is 14/14 until end of turn, with its source in the breakdown, and deals 14', () => {
    const g = new LiveTable(CARDS, [['Wurm', 'Growth'], []], { Growth: growth }).put(0, 'Wurm').act({ kind: 'start' });
    const wurm = g.field('Wurm')[0];
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Growth'), targets: { t0: [{ iid: wurm }] } });
    while (g.snap.stack.items.length) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    const engine = { overlay: g.snap.overlay, behaviourOf: g.behaviourOf };
    const pt = ptOf(g.t, wurm, engine)!;
    expect([pt.power, pt.toughness, pt.tone]).toEqual([14, 14, 'up']);
    expect(pt.lines).toEqual(['printed 7/7', '+7/+7 from Growth · until end of turn', '= 14/14']);
    // Attack: Ana takes 14.
    for (let i = 0; i < 6 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    g.act({ kind: 'answer', seat: 0, answer: [wurm] });
    for (let i = 0; i < 12 && g.t.step !== 'end_of_combat' && g.t.step !== 'main2'; i++) {
      const q = g.question;
      if (q) g.act({ kind: 'answer', seat: q.seat, answer: q.kind === 'choose_objects' ? [] : q.kind === 'divide' ? q.preset : 0 });
      else g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    }
    expect(g.t.players[1].life).toBe(40 - 14);
    // Cleanup: back to 7/7.
    while (g.t.turn === 1) {
      const q = g.question;
      if (q) g.act({ kind: 'answer', seat: q.seat, answer: q.kind === 'choose_objects' ? [] : 0 });
      else g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    }
    const after = ptOf(g.t, wurm, { overlay: g.snap.overlay, behaviourOf: g.behaviourOf })!;
    expect([after.power, after.toughness]).toEqual([7, 7]);
  });
});
