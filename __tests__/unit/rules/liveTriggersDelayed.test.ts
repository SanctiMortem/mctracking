/**
 * Delayed triggers (603.7, judge-sim R10): "whenever THAT creature deals combat damage to a player
 * this turn" is about the creature the effect named and no other, triggers each time until the turn
 * ends, and is gone after cleanup (603.7b-c). Made-up cards, records written in the engine's vocabulary.
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2']],
  Wolf: ['Creature — Wolf', '', ['3', '3']],
  Howl: ['Instant', ''],
};
const HOWL = { oracleId: 'Howl', name: 'Howl', source: 'council', version: 1, schema: 1, faces: [{ name: 'Howl', abilities: [{ kind: 'spell', effects: [
  { kind: 'pump', what: { quantifier: 'target', types: ['creature'] }, power: 1, toughness: 0, duration: 'end_of_turn' },
  { kind: 'delayed', event: { on: 'deals_combat_damage_to_player', what: { quantifier: 'that' } }, effects: [{ kind: 'gain_life', who: 'you', amount: 5 }], repeatsUntil: 'end_of_turn' },
] }] }] } as unknown as CardBehaviour;

const life = (g: LiveTable) => g.t.players[0].life;
function attackWith(g: LiveTable, iids: string[]) {
  for (let i = 0; i < 6 && g.t.step !== 'beginning_of_combat' && !g.snap.pending; i++) g.act({ kind: 'pass', seat: 0 });
  g.act({ kind: 'answer', seat: 0, answer: iids });
  for (let i = 0; i < 30 && g.t.step !== 'main2' && !g.snap.pending; i++) g.act({ kind: 'pass', seat: 0 });
}

describe('delayed triggers are about their own objects and end with the turn (R10)', () => {
  it('only the named creature sets it off, once per hit, and not on a later turn', () => {
    const g = new LiveTable(CARDS, [['Bear', 'Wolf', 'Howl']], { Howl: HOWL }).put(0, 'Bear', 'Wolf').act({ kind: 'start' });
    const [bear] = g.field('Bear');
    const [wolf] = g.field('Wolf');
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Howl') });
    if (g.question) g.act({ kind: 'answer', seat: 0, answer: [bear] });
    g.act({ kind: 'pass', seat: 0 });
    expect(g.snap.overlay.delayed).toHaveLength(1);
    // Both attack and both connect: the trigger is the Bear's alone (not one per creature).
    attackWith(g, [bear, wolf]);
    expect(g.snap.overlay.goldfish?.life).toBe(40 - 3 - 3);
    expect(life(g)).toBe(45);
    // 603.7c: "this turn" is over at cleanup; next turn the Bear's hit does nothing more.
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    expect(g.snap.overlay.delayed ?? []).toHaveLength(0);
    attackWith(g, [bear]);
    expect(g.snap.overlay.goldfish?.life).toBe(40 - 6 - 2);
    expect(life(g)).toBe(45);
  });

  it("another creature's hit never sets it off", () => {
    const g = new LiveTable(CARDS, [['Bear', 'Wolf', 'Howl']], { Howl: HOWL }).put(0, 'Bear', 'Wolf').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Howl') });
    if (g.question) g.act({ kind: 'answer', seat: 0, answer: g.field('Bear') });
    g.act({ kind: 'pass', seat: 0 });
    attackWith(g, g.field('Wolf'));
    expect(g.snap.overlay.goldfish?.life).toBe(37);
    expect(life(g)).toBe(40);
  });
});
