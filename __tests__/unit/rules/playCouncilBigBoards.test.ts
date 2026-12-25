/**
 * PC-16: big boards. One landfall with hundreds of triggers resolves them all in one step, each one working the
 * layers out again: the work about one moment is kept (rules/engine/viewCache.ts), and automatic passing stops
 * between two resolutions before the step runs out of time, instead of the engine giving up. Made-up cards.
 */
import { oncePerMoment } from '@/rules/engine/viewCache';
import { computeChars } from '@/rules/engine/characteristics';
import type { BehaviourOf, EngineView } from '@/rules/engine/run';
import { emptyOverlay, type RulesOverlay } from '@/rules/state/overlay';
import type { TableState } from '@/game/types';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  'Meadow Sprite': ['Creature — Faerie', 'Whenever a land you control enters, you gain 1 life.', ['1', '1']],
  'Oak Banner': ['Enchantment', 'Creatures you control get +1/+1.'],
};
const SPRITES = 12;
function table() {
  const g = new LiveTable(CARDS, [[...Array(SPRITES).fill('Meadow Sprite'), 'Forest', 'Oak Banner'], []]);
  for (let i = 0; i < SPRITES; i++) g.put(0, 'Meadow Sprite');
  g.start = g.t;
  g.act({ kind: 'start', flow: 'auto' });
  return g;
}

describe('automatic passing stops between resolutions before the time is up', () => {
  const real = Date.now;
  afterEach(() => { Date.now = real; });

  test('with time to spare, one land drop resolves every trigger', () => {
    const g = table();
    const life = g.t.players[0].life;
    g.act({ kind: 'play_land', seat: 0, iid: g.hand('Forest') });
    g.act({ kind: 'pass', seat: 0 }); // 116.3: they had priority after the land
    expect(g.t.players[0].life).toBe(life + SPRITES);
  });

  test('on a slow phone it stops with the rest on the stack, not stuck, and passing goes on to the same end', () => {
    const g = table();
    const life = g.t.players[0].life;
    // Every look at the clock is 400 ms later than the last: the step's 8 seconds go by within a few resolutions.
    let now = real();
    Date.now = () => (now += 400);
    g.act({ kind: 'play_land', seat: 0, iid: g.hand('Forest') });
    g.act({ kind: 'pass', seat: 0 }); // 116.3: they had priority after the land
    const s = () => g.t.rules as unknown as { stuck?: unknown; pending?: unknown; stack: { items: unknown[]; priority: number }; notes: string[] };
    expect(s().stuck).toBeUndefined();
    const left = s().stack.items.length;
    expect(left).toBeGreaterThan(0);
    expect(left).toBeLessThan(SPRITES);
    expect(g.t.players[0].life).toBe(life + SPRITES - left);
    expect(s().notes.at(-1)).toContain(`${left} more on the stack`);
    let taps = 0;
    while (s().stack.items.length && taps++ < 20) g.act({ kind: 'pass', seat: s().stack.priority });
    expect(taps).toBeLessThan(20);
    expect(s().stuck).toBeUndefined();
    expect(g.t.players[0].life).toBe(life + SPRITES);
  });
});

describe('work about one moment is done once, and again as soon as something it read is different', () => {
  const behaviourOf: BehaviourOf = () => null;
  const t = {} as TableState;
  const view = (o: Partial<RulesOverlay>, tb = t): EngineView => ({ table: tb, overlay: { ...emptyOverlay(), ...o } });

  test('a field nobody read changes nothing; one that was read, or another table, does', () => {
    let done = 0;
    const work = oncePerMoment((v) => { done++; return Object.keys(v.overlay.damage).length; });
    expect(work(view({ damage: { a: 1 } }), behaviourOf)).toBe(1);
    expect(work(view({ damage: { a: 1 }, seq: 9 }), behaviourOf)).toBe(1);
    expect(done).toBe(1);
    expect(work(view({ damage: { a: 1, b: 2 } }), behaviourOf)).toBe(2);
    expect(done).toBe(2);
    work(view({ damage: { a: 1 } }, {} as TableState), behaviourOf);
    expect(done).toBe(3);
    work(view({ damage: { a: 1 } }), () => null);
    expect(done).toBe(4);
  });

  test('what inner work read counts for the outer one, also when the inner answer was already there', () => {
    const inner = oncePerMoment((v) => v.overlay.seq);
    const outer = oncePerMoment((v, b) => inner(v, b) * 10);
    expect(inner(view({ seq: 1 }), behaviourOf)).toBe(1);
    expect(outer(view({ seq: 1 }), behaviourOf)).toBe(10);
    expect(outer(view({ seq: 2 }), behaviourOf)).toBe(20);
  });

  test('an overlay copied whole is only ever the same moment as itself', () => {
    let done = 0;
    const work = oncePerMoment((v) => { done++; return { ...v.overlay }.seq; });
    const v = view({ seq: 1 });
    work(v, behaviourOf); work(v, behaviourOf);
    expect(done).toBe(1);
    work(view({ seq: 1 }), behaviourOf);
    expect(done).toBe(2);
  });
});

test('the layers follow a pump and a counter made on the same board', () => {
  const g = table();
  const iid = g.field('Meadow Sprite')[0];
  const overlay = (g.t.rules as unknown as { overlay: RulesOverlay }).overlay;
  const power = (o: RulesOverlay, t = g.t) => computeChars({ table: t, overlay: o }, g.behaviourOf).of(iid)?.power;
  expect(power(overlay)).toBe(1);
  expect(power({ ...overlay, pumps: [{ iid, power: 3, toughness: 0, until: 'end_of_turn', seq: 1 }] })).toBe(4);
  expect(power(overlay)).toBe(1);
  const t = { ...g.t, cards: { ...g.t.cards, [iid]: { ...g.t.cards[iid], counters: { '+1/+1': 2 } } } };
  expect(power(overlay, t)).toBe(3);
});
