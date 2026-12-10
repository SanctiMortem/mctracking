/**
 * Play council (docs/PLAY_COUNCIL.md), game 1007: the number of targets of an X spell, a count read after the same
 * resolution created something, a dies trigger counting "the counters on it", triggers during a payment, and a
 * second delayed "return it". Made-up cards; records are given directly.
 */
import type { CardBehaviour, Effect } from '@/rules/behaviour/types';
import { cast, chars, expectReplays, life, names, notes, picking, rec, settle, setup, spell, table, type CardSpec, type LiveTable } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)', undefined, 0],
  Purge: ['Sorcery', '', undefined, 1, '{X}{G}'],
  Volley: ['Sorcery', '', undefined, 1, '{X}{G}'],
  Smith: ['Creature — Dwarf', '', ['2', '2'], 3],
  Coil: ['Creature — Snake', '', ['1', '1'], 2],
  Trinket: ['Artifact — Treasure', '{T}, Sacrifice this artifact: Add one mana of any color.'],
  Miser: ['Enchantment', '', undefined, 2],
  Device: ['Artifact', '', undefined, 2],
  Lesson: ['Sorcery', '', undefined, 2, '{2}'],
  Quake: ['Sorcery', '', undefined, 1],
};
const RECORDS: Record<string, CardBehaviour> = {
  // Destroy up to X target artifacts.
  Purge: spell('Purge', [{ kind: 'destroy', what: { quantifier: 'up_to_target', count: 'X', types: ['artifact'] } } as Effect]),
  // Destroy X target artifacts.
  Volley: spell('Volley', [{ kind: 'destroy', what: { quantifier: 'target', count: 'X', types: ['artifact'] } } as Effect]),
  // {2}: Create a Gear token (an artifact). Then this gets +X/+0 until end of turn, where X is the number of artifacts you control.
  Smith: rec('Smith', [{ kind: 'activated', isManaAbility: false, costs: [{ kind: 'mana', mana: '{2}' }], effects: [
    { kind: 'create_token', who: 'you', amount: 1, token: { name: 'Gear', types: ['artifact', 'Gear'] } },
    { kind: 'pump', what: { quantifier: 'this' }, power: { countOf: { quantifier: 'each', types: ['artifact'], controller: 'you' } }, toughness: 0, duration: 'end_of_turn' },
  ] as Effect[] }]),
  // When this dies, manifest a number of cards from the top of your library equal to the number of counters on it.
  Coil: rec('Coil', [{ kind: 'triggered', event: { on: 'dies', what: { quantifier: 'this' } }, effects: [
    { kind: 'keyword_action', name: 'manifest', who: 'you', amount: { counters: 'any', on: { quantifier: 'this' } }, what: { quantifier: 'a', noun: 'card', zone: 'library', controller: 'you', position: 'top' }, rule: '701.40' },
  ] as Effect[] }]),
  // Whenever you sacrifice a Treasure, you gain 1 life.
  Miser: rec('Miser', [{ kind: 'triggered', event: { on: 'sacrifices', who: 'you', what: { quantifier: 'a', subtypes: ['Treasure'] } }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] } as never]),
  // {2}: Each opponent loses 1 life.
  Device: rec('Device', [{ kind: 'activated', isManaAbility: false, costs: [{ kind: 'mana', mana: '{2}' }], effects: [{ kind: 'lose_life', who: 'each_opponent', amount: 1 }] as Effect[] }]),
  // Each opponent loses 1 life.
  Lesson: spell('Lesson', [{ kind: 'lose_life', who: 'each_opponent', amount: 1 } as Effect]),
  // Earthbend 2.
  Quake: spell('Quake', [{ kind: 'keyword_action', name: 'earthbend', param: '2', rule: '701.66' } as Effect]),
};

describe('PC-41: "up to X target …" may have as many targets as the X announced for the spell (601.2b, 601.2c)', () => {
  const start = (name: string, x: number) => {
    const g = table(CARDS, [[name, 'Relic', 'Relic', 'Relic', 'Relic', 'Relic']], RECORDS);
    g.put(0, 'Relic', 'Relic', 'Relic', 'Relic', 'Relic').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand(name), info: { x }, pay: { self: true } });
    return g;
  };

  it('X = 3: up to three of the five are offered, and the three chosen are destroyed', () => {
    const g = start('Purge', 3);
    expect(g.question).toMatchObject({ kind: 'choose_objects', min: 0, max: 3 });
    expect(g.question?.kind === 'choose_objects' && g.question.among).toHaveLength(5);
    const picks = g.field('Relic').slice(0, 3);
    g.act({ kind: 'answer', seat: 0, answer: picks as never });
    settle(g);
    expect(names(g, 'battlefield').filter((n) => n === 'Relic')).toHaveLength(2);
    expect(names(g, 'graveyard').filter((n) => n === 'Relic')).toHaveLength(3);
    expect(notes(g)).not.toMatch(/by hand/);
    expectReplays(g);
  });

  it('X = 3, choosing fewer is allowed ("up to")', () => {
    const g = start('Purge', 3);
    g.act({ kind: 'answer', seat: 0, answer: g.field('Relic').slice(0, 1) as never });
    settle(g);
    expect(names(g, 'battlefield').filter((n) => n === 'Relic')).toHaveLength(4);
  });

  it('"X target artifacts" with X = 2 asks for exactly two', () => {
    const g = start('Volley', 2);
    expect(g.question).toMatchObject({ kind: 'choose_objects', min: 2, max: 2 });
    g.act({ kind: 'answer', seat: 0, answer: g.field('Relic').slice(0, 2) as never });
    settle(g);
    expect(names(g, 'battlefield').filter((n) => n === 'Relic')).toHaveLength(3);
  });
});

describe('PC-42: "create a token. Then this gets +X/+0, where X is the number of artifacts you control" counts the token just made (608.2c, 608.2h)', () => {
  it('two artifacts before, the new token is the third: +3/+0', () => {
    const g = table(CARDS, [['Smith', 'Relic', 'Relic']], RECORDS);
    g.put(0, 'Smith', 'Relic', 'Relic').act({ kind: 'start' });
    const smith = g.field('Smith')[0];
    g.act({ kind: 'activate', seat: 0, iid: smith, index: 0, pay: { self: true } });
    settle(g);
    expect(names(g, 'battlefield').filter((n) => n === 'Gear')).toHaveLength(1);
    expect(chars(g, smith)!.power).toBe(5);
    expect(notes(g)).toMatch(/\+3\/\+0/);
    // A second time: four artifacts now.
    g.act({ kind: 'activate', seat: 0, iid: smith, index: 0, pay: { self: true } });
    settle(g);
    expect(chars(g, smith)!.power).toBe(9);
    expect(notes(g)).not.toMatch(/by hand/);
    expectReplays(g);
  });
});

describe('PC-43: "when this dies, manifest a card for each counter on it" uses the counters it had as it last was on the battlefield (603.10a, 608.2h, 701.40a)', () => {
  it('two +1/+1 counters and a charge counter: three cards are manifested', () => {
    const g = table({ ...CARDS }, [['Coil', 'Murder']], RECORDS);
    g.put(0, 'Coil');
    const coil = g.field('Coil')[0];
    setup(g, { type: 'counter', seat: 0, iid: coil, kind: '+1/+1', delta: 2 }, { type: 'counter', seat: 0, iid: coil, kind: 'charge', delta: 1 });
    g.act({ kind: 'start' });
    const library = names(g, 'library').length;
    cast(g, 'Murder', 0, [coil]);
    settle(g, picking(g));
    expect(names(g, 'graveyard').sort()).toEqual(['Coil', 'Murder']);
    const down = g.t.players[0].zones.battlefield.filter((i) => g.t.cards[i].faceDown);
    expect(down).toHaveLength(3);
    for (const i of down) { const c = chars(g, i)!; expect([c.power, c.toughness]).toEqual([2, 2]); }
    expect(names(g, 'library')).toHaveLength(library - 3);
    expect(notes(g)).not.toMatch(/by hand/);
    expectReplays(g);
  });

  it('no counters: nothing is manifested', () => {
    const g = table({ ...CARDS }, [['Coil', 'Murder']], RECORDS);
    g.put(0, 'Coil').act({ kind: 'start' });
    cast(g, 'Murder', 0, [g.field('Coil')[0]]);
    settle(g, picking(g));
    expect(g.t.players[0].zones.battlefield.filter((i) => g.t.cards[i].faceDown)).toHaveLength(0);
  });
});

describe('PC-44: abilities that trigger while a cost is paid go on the stack above the spell or ability being paid for (603.3b, 601.2h, 117.5)', () => {
  const start = (hand: string[]) => {
    const g = table(CARDS, [['Miser', 'Device', 'Trinket', 'Trinket', ...hand], []], RECORDS);
    g.put(0, 'Miser', 'Device', 'Trinket', 'Trinket').act({ kind: 'start' });
    return g;
  };
  const sources = (g: LiveTable) => g.field('Trinket').map((iid) => ({ iid, index: 0 }));
  /** Pass priority once around (nobody is asked anything here). */
  const resolveTop = (g: LiveTable) => { const n = g.snap.stack.items.length; for (let i = 0; i < 6 && g.snap.stack.items.length === n; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); };

  it('an ability paid for with two Treasures: the two "whenever you sacrifice a Treasure" triggers are above it and resolve first', () => {
    const g = start([]);
    g.act({ kind: 'activate', seat: 0, iid: g.field('Device')[0], index: 0, pay: { sources: sources(g) } });
    expect(g.snap.pending).toBeUndefined();
    // The bottom of the stack first.
    expect(g.stackNames()).toEqual(['Device', 'Miser', 'Miser']);
    expect(names(g, 'battlefield').filter((n) => n === 'Trinket')).toHaveLength(0);
    resolveTop(g); resolveTop(g);
    expect(g.stackNames()).toEqual(['Device']);
    expect(life(g)).toEqual([42, 40]);
    resolveTop(g);
    expect(life(g)).toEqual([42, 39]);
    expectReplays(g);
  });

  it('a spell paid for with two Treasures: the same', () => {
    const g = start(['Lesson']);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Lesson'), pay: { sources: sources(g) } });
    expect(g.stackNames()).toEqual(['Lesson', 'Miser', 'Miser']);
    resolveTop(g); resolveTop(g);
    expect(g.stackNames()).toEqual(['Lesson']);
    expect(life(g)).toEqual([42, 40]);
    settle(g);
    expect(life(g)).toEqual([42, 39]);
  });

  it('a Treasure sacrificed for mana on its own (nothing being paid for): its trigger goes on the stack at once', () => {
    const g = start([]);
    g.act({ kind: 'activate', seat: 0, iid: g.field('Trinket')[0], index: 0, color: 'G' });
    expect(g.stackNames()).toEqual(['Miser']);
  });
});

describe('PC-45: a land earthbent twice: the second "return it" trigger does nothing to the land the first already returned (603.7c, 400.7)', () => {
  it('it comes back once, tapped; the second trigger moves and taps nothing', () => {
    const g = table(CARDS, [['Quake', 'Quake', 'Murder', 'Forest']], RECORDS);
    g.put(0, 'Forest').act({ kind: 'start' });
    const land = g.field('Forest')[0];
    for (let k = 0; k < 2; k++) { cast(g, 'Quake'); settle(g, (q) => (q.kind === 'choose_objects' ? [land] : true)); }
    expect(g.t.cards[land].counters['+1/+1']).toBe(4);
    const from = g.log.length;
    cast(g, 'Murder', 0, [land]);
    // Both delayed triggers trigger; they resolve one at a time.
    let sawTwo = false;
    for (let i = 0; i < 40; i++) {
      const s = g.snap;
      if (s.stack.items.filter((x) => /delayed/.test(x.source.name)).length === 2) sawTwo = true;
      if (s.pending) { g.act({ kind: 'answer', seat: s.pending.seat, answer: picking(g)(g.question!) as never }); continue; }
      if (!s.stack.items.length) break;
      g.act({ kind: 'pass', seat: s.stack.priority ?? 0 });
    }
    expect(sawTwo).toBe(true);
    const log = g.log.slice(from);
    const back = g.field('Forest');
    expect(back).toHaveLength(1);
    expect(g.t.cards[back[0]].tapped).toBe(true);
    expect(g.t.cards[back[0]].counters['+1/+1'] ?? 0).toBe(0);
    // One entry onto the battlefield, one tap: the second trigger touched nothing.
    expect(log.filter((e) => e.type === 'move' && e.to === 'battlefield')).toHaveLength(1);
    expect(log.filter((e) => e.type === 'tap').length + log.filter((e) => e.type === 'move' && e.to === 'battlefield' && (e as { tapped?: boolean }).tapped).length).toBe(1);
    expect(names(g, 'graveyard').sort()).toEqual(['Murder', 'Quake', 'Quake']);
    expect(notes(g)).not.toMatch(/by hand/);
    expectReplays(g);
  });
});
