/**
 * A question asked in the middle of an action runs that action again from its start with the answer. What chance gave
 * it before the question (a library shuffled, then its top card) has to come out the same: the question was about it.
 * Found by the stability games: "pay 2 life to have <a land> enter untapped?", and another card entered. Made-up cards.
 */
import { apply } from '@/game';
import { viewFor } from '@/game/view';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec } from './liveTable';

const GARDENS = Array.from({ length: 12 }, (_, i) => `Sore Garden ${'ABCDEFGHIJKL'[i]}`);
const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Giant: ['Creature — Giant', '', ['4', '4']],
  Swirl: ['Instant', '', undefined, 3, '{2}{R}'],
  ...Object.fromEntries(GARDENS.map((n) => [n, ['Land', 'As this land enters, you may pay 2 life. If you don\'t, it enters tapped.\n{T}: Add {G}.'] as CardSpec])),
};
const SWIRL = {
  v: 1, name: 'Swirl', faces: [{ name: 'Swirl', typeLine: 'Instant', abilities: [{ kind: 'spell', effects: [
    { kind: 'shuffle', who: 'owner_of_target', what: { quantifier: 'target', noun: 'permanent' } },
    { kind: 'reveal', who: 'owner_of_target', what: 'top_of_library' },
    { kind: 'if', condition: { kind: 'that_is', what: { quantifier: 'that', noun: 'card', anyTypes: ['creature', 'land'] } }, then: [{ kind: 'move', what: { quantifier: 'that' }, from: 'library', to: 'battlefield', underControlOf: 'owner_of_target' }] },
  ] }] }],
} as unknown as CardBehaviour;

function asked(seed: number) {
  const g = new LiveTable(CARDS, [['Swirl'], ['Giant', ...GARDENS]], { Swirl: SWIRL });
  let x = seed;
  g.rng = () => { x = (x * 48271) % 2147483647; return x / 2147483647; };
  const put = (iids: string[], to: 'exile' | 'library') => { g.t = apply(g.t, { type: 'move', seat: 1, iids, to }); };
  put(g.t.players[1].zones.library, 'exile');
  put(GARDENS.map((n) => g.hand(n, 1)), 'library');
  g.start = g.t;
  g.put(1, 'Giant').act({ kind: 'start' });
  if (g.snap.stack.priority !== 0) throw new Error('seat 0 begins');
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Swirl'), targets: { t0: [{ iid: g.field('Giant', 1)[0] }] }, pay: { self: true } });
  for (let i = 0; i < 6 && !g.question && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  return g;
}

test('the land the question named is the land that enters', () => {
  let questions = 0;
  for (let seed = 11; seed < 23; seed++) {
    const g = asked(seed);
    if (!g.question) continue; // (the Giant came back by itself)
    questions++;
    const named = GARDENS.find((n) => g.question!.text.includes(n))!;
    expect(named).toBeTruthy();
    // How the library was shuffled is told to nobody, the seat asked included.
    expect((g.snap.pending as { rolls?: number[] }).rolls!.length).toBeGreaterThan(0);
    for (const v of [0, 1, null]) expect(JSON.stringify(viewFor(g.t, v))).not.toContain('"rolls"');
    g.act({ kind: 'answer', seat: 1, answer: true });
    expect(g.field(named, 1)).toHaveLength(1);
    expect(g.t.players[1].life).toBe(38);
    expect(g.snap.private).toEqual({});
  }
  expect(questions).toBeGreaterThan(5);
});
