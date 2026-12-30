/**
 * What the board shows under each pass setting (showRule.ts; Gabo, 2026-12-26): what the game stops you for, before it
 * happens and as it happens; everything that goes by without you, once, as the turn ends.
 */
import { act, renderHook } from '@testing-library/react-native';

import { aimOf, aimWords, momentWords, type Places, sceneOf, useBoardShow } from '@/components/table/BoardShow';
import { plain, type Moment } from '@/components/table/moments';
import { stageOf } from '@/components/table/showPlaces';
import { livesNow, type ShowMode, type Stop, stopOf, turnChanges, willDo } from '@/components/table/showRule';
import type { TableState } from '@/game';
import { HIDDEN_DEF_ID } from '@/game/view';
import i18n from '@/constants/i18n';
import type { StackItem } from '@/rules/stack/stack';

const mockBetween = jest.fn();
jest.mock('@/components/table/moments', () => ({ ...jest.requireActual('@/components/table/moments'), momentsBetween: (...a: unknown[]) => mockBetween(...a) }));
beforeEach(() => mockBetween.mockReset().mockReturnValue([]));
afterEach(async () => { await i18n.changeLanguage('en'); });

const item = (over: Partial<StackItem> = {}): StackItem => ({ id: 's1', kind: 'spell', controller: 1, source: { iid: 'bolt', oracleId: null, name: 'Bolt' }, ability: null, effects: [{ kind: 'damage', to: 'any_target', amount: 3 }] as never, targets: {}, text: 'Bolt', origin: 'engine', edited: false, ...over });
type Rules = { items?: StackItem[]; priority?: number | null; pending?: unknown; holds?: number[]; holdAll?: number[]; holdCould?: number[]; handStop?: number; passLevel?: Record<string, string> };
/** Three players; seat 0 has a Bear ('bear'), Ana (1) an Elf ('elf'). */
const table = ({ seq = 1, turn = 4, active = 1, life = [40, 40, 40], gone = [] as string[], buried = [] as string[], added = [] as string[], out = [] as number[], rules = {} as Rules } = {}) => {
  const { items = [], priority = null, ...rest } = rules;
  const field = [['bear', 'rock'], ['elf'], ['wolf', ...added]].map((f) => f.filter((i) => !gone.includes(i)));
  return {
    seq, turn, activeSeat: active, phase: 'playing', step: 'main1',
    cards: Object.fromEntries([['bear', 0], ['rock', 0], ['elf', 1], ['wolf', 2], ['bolt', 1], ['new', 2]].map(([iid, controller]) => [iid, { iid, defId: iid, controller, owner: controller }])),
    defs: Object.fromEntries(['bear', 'rock', 'elf', 'wolf', 'bolt', 'new'].map((i) => [i, { id: i, name: i[0].toUpperCase() + i.slice(1), typeLine: i === 'rock' ? 'Artifact' : i === 'bolt' ? 'Instant' : 'Creature — Beast' }])),
    players: ['Me', 'Ana', 'Beto'].map((name, seat) => ({ seat, name, life: life[seat], lost: out.includes(seat) ? 'life' : null, zones: { battlefield: field[seat], graveyard: seat === 0 ? buried : [], hand: [], library: [], exile: [], command: [] } })),
    rules: { v: 1, stack: { items, priority, history: [], seq: 0 }, overlay: {}, private: {}, ...rest },
  } as unknown as TableState;
};
const aimedAt = (t: unknown) => item({ targets: { t0: [t] } as never });

describe('what the game stopped you for, and why', () => {
  const stop = (rules: Rules, passing = false) => stopOf(table({ rules: { priority: 0, ...rules } }), passing);
  it('aimed at you, at something of yours, at your spell: that is why, whatever else is set', () => {
    expect(stop({ items: [aimedAt({ seat: 0 })], holdAll: [0] })).toMatchObject({ why: 'you' });
    expect(stop({ items: [aimedAt({ iid: 'bear' })] })).toMatchObject({ why: 'card', iid: 'bear' });
    expect(stop({ items: [item({ id: 'mine', controller: 0 }), aimedAt({ stackId: 'mine' })] })).toMatchObject({ why: 'spell' });
  });
  it('else the setting that made it stop: you could answer, your next priority, every priority', () => {
    const other = aimedAt({ iid: 'wolf' });
    expect(stop({ items: [other], holdCould: [0], holdAll: [0] })?.why).toBe('could');
    expect(stop({ items: [other], passLevel: { 0: 'respond' } })?.why).toBe('could');
    expect(stop({ items: [other], handStop: 0, holdAll: [0] })?.why).toBe('next');
    expect(stop({ items: [other], holdAll: [0] })?.why).toBe('all');
    expect(stop({ items: [other] })?.why).toBe('priority');
  });
  it('nothing: no stop, your own item on top, a question, "Pass this turn" passing it, an empty stack, out of the game', () => {
    expect(stop({ items: [aimedAt({ seat: 0 })], priority: 1 })).toBeNull();
    expect(stop({ items: [item({ controller: 0 })] })).toBeNull();
    expect(stop({ items: [aimedAt({ seat: 0 })], pending: { seat: 0, kind: 'choice', text: '' } })).toBeNull();
    expect(stop({ items: [aimedAt({ iid: 'wolf' })] }, true)).toBeNull();
    expect(stop({ holdAll: [0] })).toBeNull();
    expect(stopOf(table({ out: [0], rules: { priority: 0, items: [aimedAt({ seat: 0 })] } }))).toBeNull();
  });
});

describe('what it is about to do, in a word', () => {
  const will = (effects: unknown[], targets: unknown[] = [{ iid: 'bear' }]) => willDo(item({ effects: effects as never, targets: targets.length ? { t0: targets } as never : {} }));
  it('names the effect, with its number when it is printed; harm, help or neither', () => {
    expect(will([{ kind: 'damage', to: 'any_target', amount: 3 }])).toMatchObject({ word: 'damage', n: 3, tone: 'bad' });
    expect(will([{ kind: 'exile', what: {} }, { kind: 'search_library' }])).toMatchObject({ word: 'exile', tone: 'bad' });
    expect(will([{ kind: 'pump', what: {}, power: 3, toughness: 3 }])).toMatchObject({ word: 'pump', tone: 'good' });
    expect(will([{ kind: 'damage', to: {}, amount: { ref: 'x' } }])).toEqual({ word: 'damage', tone: 'bad', each: undefined });
    expect(will([{ kind: 'keyword_action', name: 'earthbend' }])).toMatchObject({ word: 'kw:earthbend', tone: 'aim' });
  });
  it('a change with a negative number is harm, with its size; a pump that only adds is help', () => {
    const minus = (power: unknown, toughness: unknown) => { const w = will([{ kind: 'pump', what: {}, power, toughness }])!; return [w.tone, w.shrinks?.what, w.shrinks?.toughness]; };
    expect(minus(-3, -3)).toEqual(['bad', '−3/−3', 3]);
    expect(minus(-1, 0)).toEqual(['bad', '−1/−0', 0]);
    expect(minus({ multiply: 'X', by: -1 }, { multiply: 'X', by: -1 })).toEqual(['bad', '−X/−X', 0]);
    expect(minus(3, 0)).toEqual(['good', undefined, undefined]);
    expect(will([{ kind: 'add_counters', what: {}, counter: '-1/-1', amount: 2 }])).toMatchObject({ tone: 'bad', shrinks: { what: '−2/−2', toughness: 2 } });
    expect(will([{ kind: 'add_counters', what: {}, counter: '+1/+1', amount: 2 }])!.tone).toBe('good');
  });
  it('an effect it has no word for: "Targets" when it has one, nothing when it has none; no target says who is in it', () => {
    expect(will([{ kind: 'rule' }])).toEqual({ word: 'targets', tone: 'aim' });
    expect(will([{ kind: 'rule' }], [])).toBeNull();
    expect(will([{ kind: 'damage', to: { quantifier: 'each', types: ['creature'] }, amount: 13 }], [])).toMatchObject({ n: 13, each: 'creature' });
    expect(will([{ kind: 'lose_life', who: 'each_opponent', amount: 2 }], [])).toMatchObject({ word: 'lose_life', n: 2, each: 'opponent' });
  });
  it('the words on the board, in both languages; a face-down target is not named', async () => {
    const s = table({ rules: { priority: 0, items: [aimedAt({ iid: 'bear' })] } });
    // One sentence (the parts between stars are set bold), and why the game stopped.
    expect(aimWords(stopOf(s)!, s)).toEqual({ text: "Ana's *Bolt* will deal 3 damage to your *Bear*", will: '3 damage', tone: 'bad', dies: false, why: 'Stopped for you: it targets your card' });
    const wide = table({ rules: { priority: 0, holdCould: [0], items: [item({ effects: [{ kind: 'damage', to: { quantifier: 'each', types: ['creature'] }, amount: 13 }] as never })] } });
    expect(aimWords(stopOf(wide)!, wide)).toMatchObject({ text: "Ana's *Bolt* will deal 13 damage to each creature", why: 'Stopped for you: you could answer' });
    // An effect with no words of its own: the item and what it does in a word, never a made-up sentence.
    const odd = table({ rules: { priority: 0, holdAll: [0], items: [item({ effects: [{ kind: 'draw', who: 'you', amount: 2 }] as never })] } });
    expect(aimWords(stopOf(odd)!, odd)).toMatchObject({ text: "Ana's *Bolt* · Draw 2", why: 'Stopped for you: you hold every priority' });
    const down = table({ rules: { priority: 0, holdAll: [0], items: [aimedAt({ iid: 'wolf' })] } });
    const hidden = { ...down, cards: { ...down.cards, wolf: { ...down.cards.wolf, faceDown: true, defId: HIDDEN_DEF_ID } } } as TableState; // as this seat's view has it
    expect(aimWords(stopOf(hidden)!, hidden).text).not.toMatch(/Wolf/);
    await i18n.changeLanguage('es');
    expect(aimWords(stopOf(s)!, s)).toMatchObject({ text: '*Bolt* de Ana hará 3 de daño a tu *Bear*', will: '3 de daño', why: 'Se detuvo para ti: hace objetivo a tu carta' });
  });
  it('the picture: the item and each thing it is aimed at, left in the light', () => {
    const s = table({ rules: { priority: 0, items: [item({ source: { iid: 'elf', oracleId: null, name: 'Elf' }, kind: 'activated', targets: { t0: [{ iid: 'bear' }, { seat: 2 }] } as never })] } });
    const shown = aimOf(stopOf(s)!, s);
    expect(shown.moment).toMatchObject({ kind: 'activated', by: 1, sources: [{ iid: 'elf', gone: false }], aims: ['bear'], aimsAt: [2], items: ['s1'] });
    const places: Places = { strip: 300, board: () => ({ x: 0, y: 0, width: 360, height: 300 }), card: (iid) => (iid === 'bear' ? { x: 200, y: 400, width: 50, height: 70 } : { x: 50, y: 100, width: 50, height: 70 }) };
    const at = { root: { x: 0, y: 0, width: 360, height: 640 }, table: { x: 0, y: 60, width: 360, height: 460 }, boxes: new Map([[2, { x: 200, y: 10, width: 70, height: 40 }]]) };
    const stage = stageOf(shown, places, new Map(), at);
    // Its card is on the table: lit where it lies, at its own size, and no large one; what it is aimed at one step larger.
    expect([stage.spell, stage.source?.iid, stage.source?.grow, stage.lit.map((k) => [k.iid, k.grow])]).toEqual([null, 'elf', 1, [['bear', 1.2]]]);
  });
});

const M = (over: Partial<Moment> = {}): Moment => ({ id: 'm', kind: 'triggered', sources: [{ iid: 'elf', gone: false }], items: [], name: 'Elf', by: 1, times: 1, life: [], hits: [], dies: [], leaves: [], aims: [], aimsAt: [], ...over });

describe('acted out now, or left for the turn\'s recap', () => {
  const now = (m: Moment, mode: ShowMode = 'stops', seen: string[] = []) => livesNow(m, table(), { mode, seen: new Set(seen) });
  it('what you were stopped for, what is yours, a fight you are in', () => {
    expect(now(M({ items: ['s1'] }), 'stops', ['s1'])).toBe(true);
    expect(now(M({ by: 0 }))).toBe(true);
    expect(now(M({ kind: 'combat', by: 1, life: [{ seat: 0, n: -3 }] }))).toBe(true);
    expect(now(M({ kind: 'combat', by: 2, sources: [{ iid: 'wolf', gone: false }], dies: ['bear'] }))).toBe(true);
  });
  it('not what went by: someone else\'s trigger, even one that hurt you; a fight between two others', () => {
    expect(now(M({ life: [{ seat: 0, n: -2 }] }))).toBe(false);
    expect(now(M({ items: ['s2'] }), 'stops', ['s1'])).toBe(false);
    expect(now(M({ kind: 'combat', by: 1, life: [{ seat: 2, n: -3 }] }))).toBe(false);
  });
  it('"everything, one by one" acts out all of it; off, none', () => {
    expect(now(M(), 'all')).toBe(true);
    expect(now(M({ by: 0 }), 'off')).toBe(false);
  });
});

describe('a turn as one picture', () => {
  it('each life, what died and what left on every board, what is new on the others\'; a land or nothing at all is no news', () => {
    const sum = turnChanges(table(), table({ seq: 9, turn: 5, life: [38, 40, 43], gone: ['bear', 'wolf'], buried: ['bear'], added: ['new'] }))!;
    expect(sum).toMatchObject({ kind: 'turn', turnOf: 1, life: [{ seat: 0, n: -2 }, { seat: 2, n: 3 }], dies: ['bear'], leaves: ['wolf'], arrives: ['new'], out: [] });
    expect(turnChanges(table(), table({ seq: 9, turn: 5 }))).toBeNull();
    expect(momentWords(sum, { before: table(), after: table({ seq: 9 }) })).toEqual({ name: "Ana's turn:", rest: 'you lost Bear · Wolf leaves the table · 1 new on the table' });
  });
  it('my own turn is not told back to me: only what was done to me in it; life alone needs no words', () => {
    // I hit Beto and his Wolf died, a card of his arrived: I did that, and saw it.
    expect(turnChanges(table({ active: 0 }), table({ seq: 9, active: 1, life: [40, 40, 34], gone: ['wolf'], added: ['new'] }))).toBeNull();
    // In my turn somebody drained me and my Bear died: that is told.
    const hurt = turnChanges(table({ active: 0 }), table({ seq: 9, active: 1, life: [38, 40, 40], gone: ['bear'], buried: ['bear'] }))!;
    expect(momentWords(hurt, { before: table({ active: 0 }), after: table({ seq: 9 }) })).toEqual({ name: 'Your turn:', rest: 'you lost Bear' });
    // Only life moved in Ana's turn: the numbers stand by each life, and there is no "Ana's turn:" with nothing after it.
    const life = turnChanges(table(), table({ seq: 9, life: [38, 40, 42] }))!;
    expect(life.life).toEqual([{ seat: 0, n: -2 }, { seat: 2, n: 2 }]);
    expect(momentWords(life, { before: table(), after: table({ seq: 9, life: [38, 40, 42] }) })).toEqual({ name: '', rest: '' });
  });
  it('less what was acted out already; a player who went out is said in two words, not card by card', () => {
    expect(turnChanges(table(), table({ seq: 9, life: [38, 40, 40], gone: ['bear'], buried: ['bear'] }), { life: new Map([[0, -2]]), gone: new Set(['bear']) })).toBeNull();
    expect(turnChanges(table(), table({ seq: 9, gone: ['wolf'], out: [2] }))).toMatchObject({ out: [2], dies: [], leaves: [] });
  });
});

describe('on the board, under each pass setting', () => {
  const places: Places = { strip: 300, board: () => ({ x: 0, y: 0, width: 360, height: 300 }), card: () => ({ x: 100, y: 200, width: 50, height: 70 }) };
  type P = { s: TableState; mode?: ShowMode; hold?: boolean; quiet?: boolean; passing?: boolean };
  const mount = (first: P) => {
    const h = renderHook(({ s, mode = 'stops', hold = false, quiet = false, passing = false }: P) => useBoardShow(s, places, { on: mode !== 'off', mode, hold, quiet, stop: stopOf(s, passing) }), { initialProps: first });
    return { now: () => h.result.current, go: (p: P) => h.rerender(p) };
  };
  const bolt = (over: Rules = {}) => ({ priority: 0, items: [aimedAt({ iid: 'bear' })], ...over });
  const played = (h: ReturnType<typeof mount>) => { const ids: string[] = []; while (h.now().now) { const id = h.now().now!.moment.id; ids.push(id.includes(':') ? id.split(':')[1] : id); act(() => h.now().done(id)); } return ids; };

  it('hold every priority: each thing is shown before it happens, then its result; nothing is left for a recap', () => {
    const h = mount({ s: table({ rules: { holdAll: [0] } }) });
    h.go({ s: table({ seq: 2, rules: { holdAll: [0], priority: 0, items: [aimedAt({ iid: 'wolf' })] } }) });
    expect(h.now().aim).toMatchObject({ aim: { why: 'all' } });
    mockBetween.mockReturnValue([M({ id: 'r1', items: ['s1'], dies: ['wolf'] })]);
    h.go({ s: table({ seq: 3, gone: ['wolf'], rules: { holdAll: [0] } }) });
    expect(h.now().aim).toBeNull();
    expect(played(h)).toEqual(['r1']);
    mockBetween.mockReturnValue([]);
    h.go({ s: table({ seq: 4, turn: 5, active: 2, gone: ['wolf'] }) });
    expect(h.now().now).toBeNull();
  });

  it('until something targets me: only the one that stopped the game is acted out; the rest is one recap as the turn ends', () => {
    const h = mount({ s: table() });
    // A trigger of Ana's goes by: two life from everyone. Not acted out.
    mockBetween.mockReturnValue([M({ id: 'drain', items: ['s0'], life: [{ seat: 0, n: -2 }, { seat: 2, n: -2 }] })]);
    h.go({ s: table({ seq: 2, life: [38, 40, 38] }) });
    expect(h.now().now).toBeNull();
    // Then one aimed at my Bear: the game stops, and that one is shown, with why.
    mockBetween.mockReturnValue([]);
    h.go({ s: table({ seq: 3, life: [38, 40, 38], rules: bolt() }) });
    expect(h.now().aim).toMatchObject({ aim: { why: 'card', iid: 'bear' }, moment: { aims: ['bear'] } });
    // It resolves: its result is played.
    mockBetween.mockReturnValue([M({ id: 'hit', items: ['s1'], dies: ['bear'] })]);
    h.go({ s: table({ seq: 4, life: [38, 40, 38], gone: ['bear'], buried: ['bear'] }) });
    expect(played(h)).toEqual(['hit']);
    // The turn ends: one picture of what went by, without the Bear, which was shown.
    mockBetween.mockReturnValue([]);
    h.go({ s: table({ seq: 5, turn: 5, active: 2, life: [38, 40, 38], gone: ['bear'], buried: ['bear'] }) });
    expect(h.now().now).toMatchObject({ moment: { kind: 'turn', turnOf: 1, life: [{ seat: 0, n: -2 }, { seat: 2, n: -2 }], dies: [] } });
    expect(played(h)).toEqual(['turn']);
    // Once: the next turn starts clean.
    h.go({ s: table({ seq: 6, turn: 6, active: 0, life: [38, 40, 38], gone: ['bear'], buried: ['bear'] }) });
    expect(h.now().now).toBeNull();
  });

  it('pass this turn, or out of the game and watching: nothing one by one, the whole turn as one recap', () => {
    for (const out of [[], [0]]) {
      const h = mount({ s: table({ out, rules: { priority: 0, items: [aimedAt({ iid: 'wolf' })] } }), passing: true });
      expect(h.now().aim).toBeNull();
      mockBetween.mockReturnValue([M({ id: 'r', items: ['s1'], dies: ['wolf'] })]);
      h.go({ s: table({ seq: 2, out, gone: ['wolf'] }), passing: true });
      expect(h.now().now).toBeNull();
      mockBetween.mockReturnValue([]);
      h.go({ s: table({ seq: 3, turn: 5, active: 2, out, gone: ['wolf'], life: [40, 40, 35] }) });
      expect(h.now().now).toMatchObject({ moment: { kind: 'turn', leaves: ['wolf'], life: [{ seat: 2, n: -5 }] } });
      mockBetween.mockReset().mockReturnValue([]);
    }
  });

  it('"everything, one by one" (the watcher\'s other choice): each as it happens, no recap', () => {
    const h = mount({ s: table({ out: [0] }), mode: 'all' });
    mockBetween.mockReturnValue([M({ id: 'r', dies: ['wolf'] })]);
    h.go({ s: table({ seq: 2, out: [0], gone: ['wolf'] }), mode: 'all' });
    expect(played(h)).toEqual(['r']);
    mockBetween.mockReturnValue([]);
    h.go({ s: table({ seq: 3, turn: 5, out: [0], gone: ['wolf'] }), mode: 'all' });
    expect(h.now().now).toBeNull();
  });

  it('never over a question: the recap waits for it, and is dropped if the turn moved on; an undo forgets the turn', () => {
    const h = mount({ s: table() });
    mockBetween.mockReturnValue([M({ id: 'drain', life: [{ seat: 0, n: -2 }] })]);
    h.go({ s: table({ seq: 2, life: [38, 40, 40] }) });
    mockBetween.mockReturnValue([]);
    const next = table({ seq: 3, turn: 5, life: [38, 40, 40] });
    h.go({ s: next, hold: true });
    expect(h.now().now).toBeNull();
    h.go({ s: next });
    expect(played(h)).toEqual(['turn']);
    mockBetween.mockReturnValue([M({ id: 'drain', life: [{ seat: 0, n: -2 }] })]);
    h.go({ s: table({ seq: 4, turn: 5, life: [36, 40, 40] }) });
    mockBetween.mockReturnValue([]);
    h.go({ s: table({ seq: 3, turn: 5, life: [38, 40, 40] }) }); // undone
    h.go({ s: table({ seq: 4, turn: 6, life: [38, 40, 40] }) });
    expect(h.now().now).toBeNull();
  });

  it('back from away: catching up is no news here (the away recap tells it); a touch hides the stop until the board rests', () => {
    jest.useFakeTimers();
    const h = mount({ s: table(), quiet: true });
    mockBetween.mockReturnValue([M({ id: 'drain', life: [{ seat: 0, n: -2 }] })]);
    h.go({ s: table({ seq: 2, turn: 5, life: [38, 40, 40] }), quiet: true });
    h.go({ s: table({ seq: 3, turn: 6, life: [38, 40, 40] }) });
    expect(h.now().now).toBeNull();
    mockBetween.mockReturnValue([]);
    h.go({ s: table({ seq: 4, turn: 6, rules: bolt() }) });
    expect(h.now().aim).not.toBeNull();
    act(() => h.now().touch());
    expect(h.now().aim).toBeNull();
    act(() => { h.now().rest(); jest.advanceTimersByTime(1000); });
    expect(h.now()).toMatchObject({ aim: { aim: { why: 'card' } }, aimKey: 1 });
    jest.useRealTimers();
  });
});

it('a fight says who hit whom for how much', () => {
  const s = { before: table(), after: table({ seq: 2 }) };
  expect(momentWords(M({ kind: 'combat', name: '', by: 2, life: [{ seat: 0, n: -12 }] }), s)).toEqual({ name: 'Beto', rest: 'hits you for 12' });
  expect(momentWords(M({ kind: 'combat', name: 'Wolf', by: 2, life: [{ seat: 1, n: -3 }] }), s)).toEqual({ name: 'Wolf (Beto)', rest: 'hits Ana for 3' });
  expect(momentWords(M({ kind: 'combat', name: '', by: 0, life: [{ seat: 1, n: -3 }], dies: ['elf'] }), s)).toEqual({ name: 'You', rest: 'hit Ana for 3 · Elf dies' });
});

it('a turn summed up: what died where its board still stands is a ghost in its place; on a board drawn elsewhere now it is counted', () => {
  const places: Places = { strip: 300, board: (seat) => (seat === 2 ? { x: 250, y: 40, width: 100, height: 140 } : { x: 0, y: seat ? 0 : 300, width: 360, height: 300 }), card: () => null };
  const sum = turnChanges(table(), table({ seq: 9, turn: 5, gone: ['bear', 'wolf'], buried: ['bear', 'wolf'] }))!;
  const scene = sceneOf({ moment: sum, before: table(), after: table({ seq: 9, turn: 5 }) }, places, new Map([['bear', { x: 100, y: 400, width: 50, height: 70 }]]), { root: { x: 0, y: 0, width: 360, height: 640 }, table: { x: 0, y: 0, width: 360, height: 600 }, boxes: new Map(), bottom: 60 });
  expect(scene.looks.map((l) => [l.iid, l.as])).toEqual([['bear', 'dead']]);
  expect(scene.tallies).toEqual([{ key: 'w2', seat: 2, n: 1, x: 300, y: 84 }]);
});

it('before it happens a skull stands only on what would die: harm of another kind has none', () => {
  const says = (kind: string) => { const t = table({ rules: { priority: 0, items: [item({ effects: [{ kind, what: 'target' }] as never, targets: { t0: [{ iid: 'bear' }] } as never })] } }); const w = aimWords(stopOf(t)!, t); return [w.tone, w.dies]; };
  for (const k of ['destroy', 'sacrifice']) expect([k, ...says(k)]).toEqual([k, 'bad', true]);
  for (const k of ['tap', 'return_to_hand', 'exile', 'damage']) expect([k, ...says(k)]).toEqual([k, 'bad', false]);
});

describe('damage is drawn as the lane\'s arrow, bowed (the owner\'s pick, 2026-12-30)', () => {
  const places: Places = {
    strip: 300, board: (seat) => ({ x: 0, y: seat ? 0 : 300, width: 360, height: 300 }),
    card: (iid) => (iid === 'bear' ? { x: 200, y: 400, width: 50, height: 70 } : iid === 'wolf' ? { x: 60, y: 100, width: 50, height: 70 } : iid === 'elf' ? { x: 250, y: 100, width: 50, height: 70 } : null),
  };
  const at = { root: { x: 0, y: 0, width: 360, height: 640 }, table: { x: 0, y: 60, width: 360, height: 460 }, boxes: new Map([[1, { x: 100, y: 10, width: 70, height: 40 }], [0, { x: 300, y: 10, width: 50, height: 40 }]]), bottom: 60 };
  const of = (m: Moment, p = places, gone = new Map<string, never>() as never) => sceneOf({ moment: m, before: table(), after: table({ seq: 9 }) }, p, gone, at);
  it('a fight: each creature to the one it hit, the two of a pair bowing apart, one after another; the one that dies waits for its arrow', () => {
    const m = M({ kind: 'combat', by: 0, name: '', sources: [], strikes: [{ from: 'bear', to: 'wolf', n: 4 }, { from: 'wolf', to: 'bear', n: 2 }], dies: ['wolf'] });
    const scene = sceneOf({ moment: m, before: table(), after: table({ seq: 9, gone: ['wolf'] }) }, places, new Map([['wolf', { x: 60, y: 40, width: 50, height: 70 }]]), at);
    expect(scene.arrows.map((q) => [q.key, q.n, q.at, q.red])).toEqual([['kbear>wolf', 4, 140, false], ['kwolf>bear', 2, 260, true]]);
    expect(scene.looks.find((l) => l.iid === 'wolf')).toMatchObject({ as: 'dead', falls: 140 });
    // Each ends inside the card it hits; the bends lie on two sides of the way between them.
    const [a, b] = scene.arrows;
    expect(a.bow.to.y).toBeCloseTo(165);
    expect(b.bow.to.y).toBeCloseTo(465);
    const over = (p: { x: number; y: number }) => Math.sign((85 - 225) * (p.y - 495) - (135 - 495) * (p.x - 225));
    expect(over(a.bow.ctl)).toBe(-over(b.bow.ctl));
    // A fight between two creatures in which nobody died is still a moment, and yours to see when one of them is yours.
    expect(plain(M({ kind: 'combat', strikes: [{ from: 'bear', to: 'wolf', n: 1 }] }))).toBe(false);
    expect(livesNow(M({ kind: 'combat', by: 2, sources: [], strikes: [{ from: 'wolf', to: 'bear', n: 1 }] }), table(), { mode: 'stops', seen: new Set() })).toBe(true);
    expect(livesNow(M({ kind: 'combat', by: 2, sources: [], strikes: [{ from: 'wolf', to: 'elf', n: 1 }] }), table(), { mode: 'stops', seen: new Set() })).toBe(false);
  });
  it('one that struck twice: one arrow with all it dealt', () => {
    expect(of(M({ kind: 'combat', strikes: [{ from: 'bear', to: 'elf', n: 2 }, { from: 'bear', to: 'elf', n: 2 }] })).arrows.map((q) => q.n)).toEqual([4]);
  });
  it('a creature that hits a player: its tip just under their box, its number on it and not by the box; nothing for a stop nor a turn summed up', () => {
    const hit = M({ kind: 'combat', by: 1, sources: [{ iid: 'elf', gone: false }], hits: [{ iid: 'elf', seat: 0, n: 3 }], life: [{ seat: 0, n: -3 }] });
    const scene = of(hit);
    expect(scene.arrows.map((q) => [q.key, q.n, q.red, q.bow.to])).toEqual([['q0:0', 3, true, { x: 312, y: 51 }]]);
    expect(scene.nums).toEqual([]);
    // What no arrow says stays by the box: more lost than it dealt, a hit nobody can place, life gained.
    expect(of(M({ ...hit, life: [{ seat: 0, n: -5 }] })).nums).toMatchObject([{ n: -2 }]);
    expect(of(M({ ...hit, sources: [] })).nums).toMatchObject([{ n: -3 }]);
    const gain = of(M({ kind: 'triggered', sources: [{ iid: 'elf', gone: false }], life: [{ seat: 1, n: 2 }] }));
    expect([gain.arrows.length, gain.strokes.map((q) => q.key), gain.nums[0].n]).toEqual([0, ['q1:0'], 2]);
    const s = table({ rules: { priority: 0, items: [item({ source: { iid: 'elf', oracleId: null, name: 'Elf' }, kind: 'activated', targets: { t0: [{ seat: 0 }] } as never })] } });
    expect(stageOf(aimOf(stopOf(s)!, s), places, new Map(), at).lines).toEqual([]);
    const sum = turnChanges(table(), table({ seq: 9, turn: 5, life: [38, 40, 42] }))!, told = of(sum);
    expect([told.arrows, told.strokes]).toEqual([[], []]);
    expect(told.nums.length).toBeGreaterThan(0);
  });
  it('three attackers on one player share an arrow with the sum', () => {
    const m = M({ kind: 'combat', by: 1, sources: ['elf', 'wolf', 'bear'].map((iid) => ({ iid, gone: false })), hits: ['elf', 'wolf', 'bear'].map((iid, k) => ({ iid, seat: 0, n: k + 1 })), life: [{ seat: 0, n: -6 }] });
    expect(of(m).arrows.map((q) => [q.key, q.n])).toEqual([['q0:0', 6]]);
  });
  it('more than six hits: the six largest, in their order, closer together; the others only show what they did', () => {
    const p: Places = { ...places, card: (iid) => { const k = Number(iid.slice(1)); return { x: 10 + (k % 8) * 42, y: k < 8 ? 100 : 400, width: 30, height: 42 }; } };
    const m = M({ kind: 'combat', strikes: Array.from({ length: 8 }, (_, k) => ({ from: `c${k}`, to: `c${k + 8}`, n: k === 0 || k === 3 ? 1 : 5 })) });
    const { arrows } = of(m, p);
    expect(arrows.map((q) => q.key)).toEqual([1, 2, 4, 5, 6, 7].map((k) => `kc${k}>c${k + 8}`));
    expect(arrows.map((q) => q.at)).toEqual([140, 230, 320, 410, 500, 590]);
  });
});
