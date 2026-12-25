/**
 * Review of PC-16 (2026-12-24): a pause in automatic passing (rules/engine/live.ts `pausesHere`) says itself once a
 * step, holds for the whole step, and never drops an answer a player already gave. Made-up cards.
 */
import { defaultAnswer } from '@/rules/engine/sandbox';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  'Meadow Sprite': ['Creature — Faerie', 'Whenever a land you control enters, you gain 1 life.', ['1', '1']],
  'Reading Sprite': ['Creature — Faerie', 'Whenever a land you control enters, draw a card.', ['1', '1']],
  'Inky Nymph': ['Creature — Nymph', 'Whenever you draw a card, you gain 10 life.', ['1', '1']],
  'Dusty Nymph': ['Creature — Nymph', 'Whenever you draw a card, each opponent loses 1 life.', ['1', '1']],
};

describe('a pause in automatic passing', () => {
  const real = Date.now;
  afterEach(() => { Date.now = real; });
  type S = { stuck?: unknown; pending?: { seat: number; kind: string }; stack: { items: unknown[]; priority: number }; notes: string[] };
  const s = (g: LiveTable) => g.t.rules as unknown as S;
  const slow = (ms: number) => { let now = real(); Date.now = () => (now += ms); };
  function board(n: number, more: string[] = []) {
    const field = [...more, ...Array(n).fill('Meadow Sprite')] as string[];
    const g = new LiveTable(CARDS, [[...field, 'Forest'], []]);
    g.put(0, ...field);
    g.start = g.t;
    g.act({ kind: 'start', flow: 'auto' });
    return g;
  }

  const said = (g: LiveTable) => s(g).notes.filter((n) => /more on the stack/.test(n));

  test('says it once a step, with the number that is left', () => {
    const g = board(12);
    slow(400);
    g.act({ kind: 'play_land', seat: 0, iid: g.hand('Forest') });
    expect(said(g)).toEqual([`${s(g).stack.items.length} more on the stack: pass to go on resolving`]);
    // A pass has automatic passing after it twice: the pause holds for the whole step.
    const before = s(g).stack.items.length;
    g.act({ kind: 'pass', seat: s(g).stack.priority });
    expect(s(g).stack.items.length).toBeLessThan(before);
    expect(s(g).stack.items.length).toBeGreaterThan(0);
    expect(said(g)).toHaveLength(2);
    expect(said(g)[1]).toBe(`${s(g).stack.items.length} more on the stack: pass to go on resolving`);
  });

  test('an answer given to a question further on is used, though the way there is slower the second time', () => {
    const g = board(6, ['Reading Sprite', 'Inky Nymph', 'Dusty Nymph']);
    const life = g.t.players[0].life;
    const ordering = () => /order your triggers/.test(g.question?.text ?? '');
    const answer = () => g.act({ kind: 'answer', seat: 0, answer: defaultAnswer(g.question!) });
    // The land's triggers are put in order (the draw resolves last), then, resolving them, the two about the draw.
    g.act({ kind: 'play_land', seat: 0, iid: g.hand('Forest') });
    expect(ordering()).toBe(true);
    answer();
    expect(ordering()).toBe(true);
    expect(s(g).pending?.kind).toBe('replay');
    // The step runs again from its start, slower now: the pause would come before the question.
    slow(450);
    answer();
    expect(s(g).stuck).toBeUndefined();
    for (let i = 0; i < 20 && (s(g).stack.items.length || g.question); i++) {
      expect(ordering()).toBe(false);
      g.act({ kind: 'pass', seat: s(g).stack.priority });
    }
    expect(g.t.players[0].life).toBe(life + 6 + 10);
    expect(g.t.players[1].life).toBe(39);
  });
});
