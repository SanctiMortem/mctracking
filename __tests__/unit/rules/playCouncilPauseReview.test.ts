/**
 * Review of PC-16 (2026-12-24): a pause in automatic passing (rules/engine/live.ts `pausesHere`) says itself once a
 * step, holds for the whole step, and never drops an answer a player already gave. Made-up cards.
 */
import { BUDGET } from '@/rules/engine/budget';
import { defaultAnswer } from '@/rules/engine/sandbox';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  'Meadow Sprite': ['Creature — Faerie', 'Whenever a land you control enters, you gain 1 life.', ['1', '1']],
  'Reading Sprite': ['Creature — Faerie', 'Whenever a land you control enters, draw a card.', ['1', '1']],
  'Inky Nymph': ['Creature — Nymph', 'Whenever you draw a card, you gain 10 life.', ['1', '1']],
  'Dusty Nymph': ['Creature — Nymph', 'Whenever you draw a card, each opponent loses 1 life.', ['1', '1']],
};

type S = { stuck?: unknown; pending?: { seat: number; kind: string }; stack: { items: unknown[]; priority: number }; notes: string[] };
const s = (g: LiveTable) => g.t.rules as unknown as S;
function board(n: number, more: string[] = []) {
  const field = [...more, ...Array(n).fill('Meadow Sprite')] as string[];
  const g = new LiveTable(CARDS, [[...field, 'Forest'], []]);
  g.put(0, ...field);
  g.start = g.t;
  g.act({ kind: 'start', flow: 'auto' });
  return g;
}

/** Play the Forest and pass once: who played a land has priority with the triggers on the stack (116.3). */
const landfall = (g: LiveTable) => { g.act({ kind: 'play_land', seat: 0, iid: g.hand('Forest') }); if (!g.question) g.act({ kind: 'pass', seat: s(g).stack.priority }); };

const said = (g: LiveTable) => s(g).notes.filter((n) => /more on the stack/.test(n));

describe('a pause in automatic passing', () => {
  const real = Date.now;
  afterEach(() => { Date.now = real; });
  const slow = (ms: number) => { let now = real(); Date.now = () => (now += ms); };
  test('says it once a step, with the number that is left', () => {
    const g = board(24);
    slow(400);
    landfall(g);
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
    const pass = () => g.act({ kind: 'pass', seat: s(g).stack.priority });
    // The land's triggers are put in order (the draw resolves last), then, resolving them, the two about the draw.
    landfall(g);
    expect(ordering()).toBe(true);
    answer();
    pass();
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

describe('a pause without a clock: on the table server the time may stand still while code runs', () => {
  const real = Date.now;
  const { work } = BUDGET;
  beforeEach(() => { const now = real(); Date.now = () => now; });
  afterEach(() => { Date.now = real; BUDGET.work = work; });

  test('it stops at half of the work, once a step, and passing goes on to the same end', () => {
    const g = board(12);
    const life = g.t.players[0].life;
    // 13 permanents with the Forest: five resolutions are 65, over half of 120.
    BUDGET.work = 120;
    landfall(g);
    expect(s(g).stack.items).toHaveLength(7);
    expect(said(g)).toEqual(['7 more on the stack: pass to go on resolving']);
    g.act({ kind: 'pass', seat: s(g).stack.priority });
    expect(s(g).stack.items).toHaveLength(2);
    expect(said(g)).toHaveLength(2);
    g.act({ kind: 'pass', seat: s(g).stack.priority });
    expect(s(g).stack.items).toHaveLength(0);
    expect(s(g).stuck).toBeUndefined();
    expect(g.t.players[0].life).toBe(life + 12);
  });

  test('an answer waiting further on is used before it stops', () => {
    const g = board(6, ['Reading Sprite', 'Inky Nymph', 'Dusty Nymph']);
    const life = g.t.players[0].life;
    const ordering = () => /order your triggers/.test(g.question?.text ?? '');
    const answer = () => g.act({ kind: 'answer', seat: 0, answer: defaultAnswer(g.question!) });
    const pass = () => g.act({ kind: 'pass', seat: s(g).stack.priority });
    // Seven resolutions of 10 permanents come before the second question; the eighth is past the half.
    BUDGET.work = 145;
    landfall(g);
    answer();
    pass();
    expect(ordering()).toBe(true);
    answer();
    expect(said(g).length).toBeLessThanOrEqual(1);
    for (let i = 0; i < 20 && (s(g).stack.items.length || g.question); i++) {
      expect(ordering()).toBe(false);
      g.act({ kind: 'pass', seat: s(g).stack.priority });
    }
    expect(g.t.players[0].life).toBe(life + 6 + 10);
  });

  test('a big ordinary turn is under it: 120 triggers on a board of 121', () => {
    expect(120 * 121).toBeLessThan(BUDGET.work / 2);
    const g = board(40);
    const life = g.t.players[0].life;
    landfall(g);
    expect(g.t.players[0].life).toBe(life + 40);
    expect(said(g)).toEqual([]);
  });

  test('a script can switch it off', () => {
    const g = board(12);
    BUDGET.work = Infinity;
    landfall(g);
    expect(s(g).stack.items).toHaveLength(0);
    expect(said(g)).toEqual([]);
  });
});
