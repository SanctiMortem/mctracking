/**
 * 401.4: cards one instruction puts into a library together lie there in an order only the player who arranged them knows. Every other
 * seat's log, events and table are the same whatever that order is (the check `orderSecret` compares them to the letter).
 */
import { apply } from '../../../game/core';
import { logTextFor } from '../../../game/logText';
import { redact, viewFor } from '../../../game/view';
import { Stage, stageWatch } from '../../../rules/scripts/audit/stage';
import { Watch } from '../../../rules/scripts/invariants';
import { LAB } from '../../../rules/scripts/seams/kit';
import { orderSecret } from '../../../rules/scripts/invariants/twin';

/** A leak planted on purpose: the line of a move into a library says the order its owner chose. */
let mockPlanted = false;
jest.mock('../../../game/logText', () => {
  const real = jest.requireActual('../../../game/logText');
  return { ...real, logTextFor: (t: never, n: { cards: Record<string, { defId: string }>; players: { zones: { library: string[] } }[] }, e: { type: string; to?: string }, p: never) => real.logTextFor(t, n, e, p) + (mockPlanted && e.type === 'move' && e.to === 'library' ? ` ${n.players.map((x) => x.zones.library.map((c) => n.cards[c].defId))}` : '') };
});
jest.setTimeout(120000);
beforeAll(() => { jest.spyOn(console, 'log').mockImplementation(() => undefined); });
afterAll(() => { jest.restoreAllMocks(); });

describe('the order cards go into a library in (401.4)', () => {
  /** Seat 0 attacks with three; seat 1 sends all attackers to their owner's library, top or bottom as seat 0 says. */
  function spouts(order: (l: string[]) => string[], top: boolean, boss = false) {
    const s = new Stage('t', [{ battlefield: ['Lab Bear', 'Lab Elf', 'Lab Dragon', ...(boss ? ['Talrand, Sky Summoner'] : [])], ...(boss ? { command: ['Talrand, Sky Summoner'] } : {}) }, { battlefield: Array(5).fill('Island'), hand: ['Aetherspouts'] }, {}]);
    s.will(/./, (q) => (q.kind === 'choose_objects' ? (top ? q.among : []) : q.kind === 'order_items' ? order(q.items.map((x) => x.id)) : q.kind === 'may' ? true : false), 0, true);
    return s;
  }
  const run = (order: (l: string[]) => string[], top: boolean, boss = false, tokens: string[] = []) => {
    const s = spouts(order, top, boss), w = new Watch(s.behaviourOf, [orderSecret]), found: string[] = [], logs: Record<number, string[]> = { 0: [], 1: [], 2: [] };
    stageWatch.step = (_s, before, action, events, after) => {
      found.push(...w.step(before, action, events, after).map((v) => v.what));
      let t = before; for (const e of events) { const n = apply(t, e); if (e.type === 'move' && e.to === 'library') for (const p of [0, 1, 2]) logs[p].push(logTextFor(t, n, e, p)); t = n; }
    };
    try {
      if (boss) { const x = s.find('Talrand, Sky Summoner', 0, 'battlefield')!; s.t = { ...s.t, cards: { ...s.t.cards, [x]: { ...s.t.cards[x], commander: true } } }; }
      for (const n of tokens) { const x = s.find(n, 0, 'battlefield')!; s.t = { ...s.t, cards: { ...s.t.cards, [x]: { ...s.t.cards[x], isToken: true } } }; }
      s.attack(['Lab Bear', 'Lab Elf', 'Lab Dragon', ...(boss ? ['Talrand, Sky Summoner'] : [])], 1);
      s.put('Aetherspouts', 1, {}, { pay: Array(5).fill('Island') }); s.resolveTop();
    } finally { delete stageWatch.step; }
    const lib = s.t.players[0].zones.library;
    return { found, logs, pile: (top ? lib.slice(0, 3) : lib.slice(-3)).map((x) => s.name(x))};
  };
  it.each([true, false])('is what its owner said, and nobody else can read it (top: %s)', (top) => {
    const a = run((l) => l, top), b = run((l) => [...l].reverse(), top);
    expect(a.pile).toEqual([...b.pile].reverse());
    for (const p of [1, 2]) { expect(a.logs[p]).toEqual(b.logs[p]); expect(a.logs[p].join()).toMatch(/Lab Bear, Lab Dragon(?:,| and) Lab Elf/); }
    expect(a.found).toEqual([]);
  });
  it.each([false, true])('the check finds it when the log tells the order, also when a question comes before the cards move (a commander among them: %s)', (boss) => {
    mockPlanted = true;
    try { expect(run((l) => l, true, boss).found.join()).toMatch(/with the other order/); } finally { mockPlanted = false; }
  });
  it('an order among fewer than two cards that stay cards tells nothing: beside tokens one card is none, two are one (111.7, R8b-181)', () => {
    mockPlanted = true;
    try {
      const one = run((l) => l, true, false, ['Lab Elf', 'Lab Dragon']), two = run((l) => l, true, false, ['Lab Elf']);
      // (The line names all three either way, in the order chosen: what differs is only how many of them are still cards.)
      expect(one.logs[1].join()).toMatch(/Lab Elf/);
      expect(one.found).toEqual([]);
      expect(two.found.join()).toMatch(/with the other order/);
    } finally { mockPlanted = false; }
  });
  it.each([true, false])('nor when a commander among them goes to the command zone instead (903.9b; top: %s)', (top) => {
    const said: string[][] = [], a = run((l) => { said.push(l); return l; }, top, true), b = run((l) => [...l].reverse(), top, true);
    expect(a.pile).toHaveLength(3); expect(a.pile.join()).not.toMatch(/Talrand/);
    expect(a.pile).toEqual([...b.pile].reverse());
    for (const p of [1, 2]) { expect(a.logs[p]).toEqual(b.logs[p]); expect(a.logs[p]).toHaveLength(1); }
    expect([...a.found, ...b.found]).toEqual([]);
  });
});

describe('every way cards go into a library together', () => {
  type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
  const NAMES = ['Lab Dragon', 'Lab Bear', 'Lab Ox', 'Lab Elf'], creature = { quantifier: 'a', types: ['creature'], noun: 'card' };
  const shapes: [string, Any[], ('same' | 'random')?][] = [
    ['looked at, the rest on the bottom', [{ kind: 'dig', who: 'you', amount: 4, take: { upTo: 1, to: 'hand' }, rest: 'bottom_any_order' }]],
    ['revealed, the rest on the bottom', [{ kind: 'dig', who: 'you', amount: 4, reveal: true, take: { upTo: 1, to: 'hand' }, rest: 'bottom_any_order' }]],
    ['looked at and put back on top', [{ kind: 'dig', who: 'you', amount: 4, rest: 'top_any_order' }]],
    ['revealed and put back on top', [{ kind: 'dig', who: 'you', amount: 4, reveal: true, rest: 'top_any_order' }]],
    ['revealed until one fits, the rest on the bottom', [{ kind: 'reveal_until', who: 'you', until: { quantifier: 'a', types: ['land'], noun: 'card' }, to: 'hand', rest: 'bottom_any_order' }]],
    ['scry', [{ kind: 'scry', who: 'you', amount: 4 }]],
    ['from the hand to the top', [{ kind: 'draw', who: 'you', amount: 4 }, { kind: 'move', what: { quantifier: 'chosen', count: 2, noun: 'card', zone: 'hand', controller: 'you' }, from: 'hand', to: 'library_top' }]],
    ['from the hand to the bottom', [{ kind: 'draw', who: 'you', amount: 4 }, { kind: 'move', what: { quantifier: 'chosen', count: 2, noun: 'card', zone: 'hand', controller: 'you' }, from: 'hand', to: 'library_bottom' }]],
    ['creatures of several players to the top', [{ kind: 'bounce', what: { quantifier: 'each', types: ['creature'] }, to: 'library_top' }]],
    ['creatures of several players to the bottom', [{ kind: 'bounce', what: { quantifier: 'each', types: ['creature'] }, to: 'library_bottom' }]],
    ['revealed, the rest on the bottom in a random order', [{ kind: 'dig', who: 'you', amount: 4, reveal: true, take: { upTo: 1, what: creature, to: 'hand' }, rest: 'bottom_random' }], 'random'],
  ];
  /** What each seat (null: a spectator) is told and sent about the cards that went into a library. */
  const play = (effects: Any[], turned: boolean) => {
    const id = 'mk-order', way = (l: string[]) => (turned ? [...l].reverse() : l);
    const s = new Stage('t', [{ hand: ['Try Order'], library: NAMES, battlefield: NAMES }, { battlefield: ['Lab Ox', 'Lab Dragon', 'Lab Bear'] }, {}], {
      extra: [...LAB, { id, name: 'Try Order', typeLine: 'Sorcery', manaCost: '{0}', manaValue: 0, colors: [], oracleText: '(made up)', imageNormal: null, imageArt: null } as Any],
      behaviours: { 'Try Order': { oracleId: id, name: 'Try Order', source: 'council', version: 1, schema: 1, faces: [{ name: 'Try Order', abilities: [{ kind: 'spell', effects }] }] } as Any },
    } as Any);
    let asked = 0;
    s.will(/./, ((q: Any) => {
      if (q.kind === 'order_items') { asked++; return way(q.items.map((x: Any) => x.id)); }
      if (q.kind === 'order_library') { asked++; return { top: way(q.cards.slice(0, 2)), away: way(q.cards.slice(2)) }; }
      if (q.kind === 'dig') { asked++; const top = q.fit.slice(0, q.max && Number.isFinite(q.max) ? Math.min(1, q.max) : 0); return { top, away: (q.rest === 'top_any_order' ? (l: string[]) => l : way)(q.cards.filter((x: string) => !top.includes(x))) }; }
      if (q.kind === 'choose_objects') { asked++; return way(q.among.slice(0, q.min || 1)); }
      return false;
    }) as Any, undefined, true);
    const sent: Record<string, string[]> = { 0: [], 1: [], 2: [], null: [] }, hidden = new Set<string>(), w = new Watch(s.behaviourOf, [orderSecret]), found: string[] = [], order: string[] = [];
    stageWatch.step = (_s, before, action, events, after) => {
      found.push(...w.step(before, action, events, after).map((v) => v.what));
      let t = before;
      for (const e of events) {
        const n = apply(t, e);
        if (e.type === 'move' && e.to === 'library') { order.push(...e.iids); hidden.add(String(e.random)); for (const v of [0, 1, 2, null]) sent[String(v)].push(logTextFor(t, n, e, v), JSON.stringify(redact(e, v, t))); }
        t = n;
      }
      // (Seat 1 arranges cards itself in two of these: what it is sent before its own answer mustn't tell seat 0's.)
      for (const v of [1, 2, null]) sent[String(v)].push(JSON.stringify(viewFor(after, v)));
    };
    try { s.put('Try Order', 0, {}); s.resolveTop(); } finally { delete stageWatch.step; }
    return { sent, found, order, asked, random: hidden.has('true'), libraries: s.t.players.map((p) => p.zones.library) };
  };
  /** The first place where two seats' tellings part (whole tables are too long to print), or null. */
  const where = (a: string[], b: string[]): string | null => {
    const k = a.findIndex((x, n) => x !== b[n]);
    if (k < 0) return a.length === b.length ? null : 'one more event';
    let i = 0; while (i < a[k].length && a[k][i] === b[k][i]) i++;
    return a[k].slice(Math.max(0, i - 160), i + 60);
  };
  it.each(shapes.map((x) => ({ name: x[0], effects: x[1], kind: x[2] })))('$name', ({ effects, kind }) => {
    const a = play(effects, false), b = play(effects, true);
    expect(a.order.length).toBeGreaterThan(1);
    if (kind === 'random') { expect(a.random).toBe(true); for (const v of ['0', '1', 'null']) expect(a.sent[v].join()).not.toContain(JSON.stringify(a.order)); return; }
    expect(a.asked).toBeGreaterThan(0);
    // Turned round, the cards lie differently, and only the players who arranged them can tell.
    expect(JSON.stringify(a.libraries) === JSON.stringify(b.libraries)).toBe(false);
    for (const v of ['1', '2', 'null']) if (!(v === '1' && effects[0].kind === 'bounce')) expect([v, where(a.sent[v], b.sent[v])]).toEqual([v, null]);
    expect([...a.found, ...b.found]).toEqual([]);
  });
});
