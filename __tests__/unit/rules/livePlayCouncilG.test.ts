/**
 * Play council (docs/PLAY_COUNCIL.md), games 1008 and 1009: what is a legal "any target" now, who
 * controls a copy another player makes, what "from your hand" holds while a spell resolves, what a
 * search says and asks, and a cost the named mana doesn't cover.
 * Made-up cards; records are given directly. The lines each seat reads are the table server's own.
 */
import { apply } from '@/game';
import { TableEngine, type RulesPlug } from '@/game/engine';
import type { TableEvent } from '@/game/types';
import type { CardBehaviour, Effect } from '@/rules/behaviour/types';
import { cast, life, nameOf, notes, offered, rec, settle, spell, table, type CardSpec, type LiveTable } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)', undefined, 0],
  Plains: ['Basic Land — Plains', '({T}: Add {W}.)', undefined, 0],
  Swamp: ['Basic Land — Swamp', '({T}: Add {B}.)', undefined, 0],
  'Bog Den': ['Land — Swamp', '({T}: Add {B}.)', undefined, 0],
  Bear: ['Creature — Bear', '', ['2', '2'], 2],
  Ogre: ['Creature — Ogre', '', ['4', '4'], 4],
  Shock: ['Instant', 'Shock deals 2 damage to any target.', undefined, 1],
  Idol: ['Legendary Enchantment Creature — God', '', ['6', '5'], 4, '{3}{R}'],
  Chain: ['Sorcery', '', undefined, 1],
  Surge: ['Instant', '', undefined, 2],
  Slow: ['Instant', '', undefined, 1],
  Shrine: ['Enchantment', '', undefined, 2],
  'Quiet Shrine': ['Enchantment', '', undefined, 2],
  'Secret Ward': ['Enchantment', '', undefined, 3],
  Survey: ['Sorcery', '', undefined, 1],
  Banner: ['Enchantment', '', undefined, 4, '{2}{G}{W}'],
};
const onTopSearch = (reveal: boolean): Effect => ({ kind: 'search_library', who: 'you', what: { quantifier: 'a', noun: 'card', types: ['enchantment'] }, to: 'library_top', shuffle: true, ...(reveal ? { reveal: true } : {}) }) as Effect;
const RECORDS: Record<string, CardBehaviour> = {
  // "As long as your devotion to red is less than five, this isn't a creature."
  Idol: rec('Idol', [{ kind: 'static', effect: { kind: 'animate', what: { quantifier: 'this' }, removeTypes: ['creature'], layer: '4' }, condition: { kind: 'compare', left: { devotion: ['red'] }, op: '<', right: 5 } } as never]),
  // "This deals 3 damage to any target. Then that player or that permanent's controller may pay {R}{R}.
  // If the player does, they may copy this spell and may choose a new target for that copy."
  Chain: spell('Chain', [
    { kind: 'damage', to: 'any_target', amount: 3 } as Effect,
    { kind: 'may', who: 'controller_of_target', effects: [{ kind: 'pay', who: 'controller_of_target', costs: [{ kind: 'mana', mana: '{R}{R}' }] }], ifDo: [{ kind: 'may', who: 'controller_of_target', effects: [{ kind: 'copy_spell', what: { quantifier: 'this' }, newTargets: true }] }] } as Effect,
  ]),
  // "You gain 1 life. You may cast a spell from your hand without paying its mana cost."
  Surge: spell('Surge', [
    { kind: 'gain_life', who: 'you', amount: 1 } as Effect,
    { kind: 'cast_free', who: 'you', what: { quantifier: 'a', noun: 'spell', zone: 'hand', controller: 'you' }, mode: 'cast', optional: true } as Effect,
  ]),
  Slow: spell('Slow', [{ kind: 'gain_life', who: 'you', amount: 1 } as Effect]),
  // "Sacrifice this: search your library for an enchantment card, [reveal it,] then shuffle and put that card on top."
  Shrine: rec('Shrine', [{ kind: 'activated', costs: [{ kind: 'sacrifice', what: { quantifier: 'this' } }], effects: [onTopSearch(true)], isManaAbility: false }]),
  'Quiet Shrine': rec('Quiet Shrine', [{ kind: 'activated', costs: [{ kind: 'sacrifice', what: { quantifier: 'this' } }], effects: [onTopSearch(false)], isManaAbility: false }]),
  // "Search your library for a basic Swamp, Mountain, or Forest card, put it onto the battlefield tapped, then shuffle."
  Survey: spell('Survey', [{ kind: 'search_library', who: 'you', what: { quantifier: 'a', noun: 'card', supertypes: ['basic'], subtypes: ['Swamp', 'Mountain', 'Forest'] }, to: 'battlefield', tapped: true, shuffle: true } as Effect]),
};

/** The log lines each phone was sent for everything that happened at `g` (game/engine.ts), by seat and `spectator`. */
function phoneLines(g: LiveTable): Record<string, string>[] {
  let batch: TableEvent[] = [];
  const plug: RulesPlug = { manualEvents: () => [], step: () => ({ events: batch }) };
  const seats = g.start.players.map((p) => ({ seat: p.seat, name: p.name, deckName: 'd', commanderDefIds: [] }));
  const engine = new TableEngine({ initial: g.start, log: [], seats }, () => 0.5, plug);
  for (const e of g.log) {
    batch = [e];
    const r = engine.handle(0, { kind: 'rules', action: {} } as never);
    const rej = [...r.messages.values()].find((m) => m.t === 'reject');
    if (rej) throw new Error(JSON.stringify(rej));
  }
  return engine.log.map((l) => l.text);
}
const seen = (g: LiveTable, viewer: number | 'spectator') => phoneLines(g).map((t) => t[String(viewer)]).filter(Boolean);
/** Put cards from Gabo's hand into his library before the game starts (nobody saw them). */
function intoLibrary(g: LiveTable, ...cards: string[]) {
  for (const n of cards) g.t = apply(g.t, { type: 'move', seat: 0, iids: [g.hand(n)], to: 'library', where: 'top' });
  g.start = g.t;
  return g;
}
const onField = (g: LiveTable, seat: number, ...cards: string[]) => { for (const n of cards) g.put(seat, n); return g; };

describe('PC-47: a permanent that is not a creature right now is no "any target" (115.4, 613.1d)', () => {
  const run = (records: Record<string, CardBehaviour>) => {
    const g = table(CARDS, [['Shock'], ['Idol', 'Bear']], records);
    onField(g, 1, 'Idol', 'Bear');
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Shock'), pay: { self: true } });
    return g;
  };

  it('the God whose own static makes it a noncreature is not offered; the creature and the players are', () => {
    const g = run(RECORDS);
    const idol = g.field('Idol', 1)[0];
    expect(offered(g)).not.toContain(idol);
    expect(offered(g).sort()).toEqual([g.field('Bear', 1)[0], 'p0', 'p1'].sort());
    // Named anyway: refused like on the phone.
    expect(g.refusal({ kind: 'answer', seat: 0, answer: [idol] as never })).toBeTruthy();
  });

  it('the same card without that static is a creature, and is offered', () => {
    const g = run({ ...RECORDS, Idol: rec('Idol', []) });
    expect(offered(g)).toContain(g.field('Idol', 1)[0]);
  });
});

describe('PC-48: "that player may pay; if they do, they may copy this spell": the copy is theirs, and they pick its new target (707.10, 707.10c)', () => {
  it('the player who paid controls the copy and is the one asked for its target', () => {
    const g = table({ ...CARDS, Mountain: ['Basic Land — Mountain', '({T}: Add {R}.)', undefined, 0] }, [['Chain'], ['Ogre', 'Mountain', 'Mountain'], []], RECORDS);
    onField(g, 1, 'Ogre');
    g.put(1, 'Mountain', 'Mountain');
    g.act({ kind: 'start' });
    cast(g, 'Chain', 0, [g.field('Ogre', 1)[0]]);
    const asked: { seat: number; kind: string; text: string }[] = [];
    // Resolve Gabo's Chain: Ana pays, copies, and aims the copy at Gabo.
    for (let i = 0; i < 12 && !g.snap.stack.items.some((it) => it.copy); i++) {
      const q = g.question;
      if (!q) { g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); continue; }
      asked.push({ seat: q.seat, kind: q.kind, text: q.text });
      g.act({ kind: 'answer', seat: q.seat, answer: (q.kind === 'choose_objects' ? ['p0'] : true) as never });
    }
    // Every question of the "may pay … may copy … new target" part went to Ana, none to Gabo.
    expect(asked.map((a) => a.seat)).toEqual(asked.map(() => 1));
    expect(asked.at(-1)).toMatchObject({ seat: 1, kind: 'choose_objects' });
    expect(asked.at(-1)!.text).toMatch(/^Ana: new target for the copy of Chain\? \(707\.10c\)$/);
    const copy = g.snap.stack.items.find((it) => it.copy)!;
    expect(copy.controller).toBe(1);
    expect(copy.targets.t0).toEqual([{ seat: 0 }]);
    // The copy resolves: 3 damage to Gabo; he is "that player" now and declines to pay.
    settle(g, () => false);
    expect(life(g)).toEqual([37, 40, 40]);
  });

  it('a spell that copies itself for its own controller still does (no "may" of another player)', () => {
    const recs = { ...RECORDS, Chain: spell('Chain', [{ kind: 'damage', to: 'any_target', amount: 3 } as Effect, { kind: 'copy_spell', what: { quantifier: 'this' } } as Effect]) };
    const g = table(CARDS, [['Chain'], []], recs);
    g.act({ kind: 'start' });
    cast(g, 'Chain', 0, [{ seat: 1 }]);
    for (let i = 0; i < 6 && !g.snap.stack.items.some((it) => it.copy); i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(g.snap.stack.items.find((it) => it.copy)!.controller).toBe(0);
  });
});

describe('PC-49: "cast a spell from your hand" while a spell resolves: that spell, and any other on the stack, is not in the hand (601.2a, 608.2n)', () => {
  it('the resolving spell and the spell under it are not offered; the card really in hand is', () => {
    const g = table(CARDS, [['Surge', 'Slow', 'Bear'], []], RECORDS);
    g.act({ kind: 'start' });
    cast(g, 'Slow');
    cast(g, 'Surge');
    expect(g.stackNames()).toEqual(['Slow', 'Surge']);
    for (let i = 0; i < 6 && !g.question; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    const q = g.question!;
    expect(q.text).toMatch(/cast one of these without paying its mana cost\?/);
    expect(q.kind === 'choose_objects' && q.among.map((i) => nameOf(g, i))).toEqual(['Bear']);
  });

  it('with nothing else in hand, nothing is asked at all', () => {
    const g = table(CARDS, [['Surge'], []], RECORDS);
    g.act({ kind: 'start' });
    cast(g, 'Surge');
    for (let i = 0; i < 6 && g.stackNames().length; i++) {
      expect(g.question).toBeUndefined();
      g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    expect(g.stackNames()).toEqual([]);
    expect(life(g)).toEqual([41, 40]);
  });
});

describe('PC-50: a search that puts the card on top after the shuffle found it: never "found nothing"; revealed, it is named on every phone (701.20a, 701.19)', () => {
  const run = (shrine: string) => {
    const g = intoLibrary(table(CARDS, [[shrine, 'Secret Ward'], ['Bear'], ['Ogre']], RECORDS), 'Secret Ward');
    onField(g, 0, shrine);
    g.act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field(shrine)[0], index: 0, pay: { self: true } });
    for (let i = 0; i < 6 && !g.question; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    const q = g.question!;
    if (q.kind !== 'search') throw new Error(`no search asked: ${JSON.stringify(q)}`);
    g.act({ kind: 'answer', seat: 0, answer: q.among.filter((i) => nameOf(g, i) === 'Secret Ward') as never });
    settle(g);
    return g;
  };

  it('"reveal it, then shuffle and put that card on top": every seat and the spectator read its name', () => {
    const g = run('Shrine');
    expect(nameOf(g, g.t.players[0].zones.library[0])).toBe('Secret Ward');
    for (const v of [0, 1, 2, 'spectator'] as const) {
      const lines = seen(g, v);
      expect(lines.join('\n')).not.toMatch(/found nothing/);
      expect(lines).toContain('Searched their library for Secret Ward (to library)');
    }
  });

  it('no "reveal": it goes on top all the same, unnamed on the other phones, and still not "found nothing"', () => {
    const g = run('Quiet Shrine');
    expect(nameOf(g, g.t.players[0].zones.library[0])).toBe('Secret Ward');
    for (const v of [1, 2, 'spectator'] as const) {
      const lines = seen(g, v);
      expect(lines.join('\n')).not.toMatch(/found nothing/);
      expect(lines).toContain('Searched their library and put 1 card into their library');
      expect(lines.join('\n')).not.toMatch(/Secret Ward/);
    }
  });

  it('finding nothing (701.19b) still says so', () => {
    const g = intoLibrary(table(CARDS, [['Shrine', 'Secret Ward'], ['Bear']], RECORDS), 'Secret Ward');
    onField(g, 0, 'Shrine');
    g.act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Shrine')[0], index: 0, pay: { self: true } });
    for (let i = 0; i < 6 && !g.question; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    g.act({ kind: 'answer', seat: 0, answer: [] as never });
    settle(g);
    expect(seen(g, 1)).toContain('Searched their library and found nothing');
  });
});

describe('PC-51: the search question names the land types the card asks for, and only those cards are offered (701.19, 205.3i)', () => {
  it('"a basic Swamp, Mountain or Forest card": no basic of another type, no nonbasic of those types', () => {
    const g = intoLibrary(table(CARDS, [['Survey', 'Plains', 'Swamp', 'Bog Den'], []], RECORDS), 'Plains', 'Swamp', 'Bog Den');
    g.act({ kind: 'start' });
    cast(g, 'Survey');
    for (let i = 0; i < 6 && !g.question; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    const q = g.question!;
    expect(q.kind).toBe('search');
    expect(q.text).toBe('Gabo: Survey — search your library for a basic Swamp, Mountain or Forest card and put it onto the battlefield tapped');
    const names = (q.kind === 'search' ? q.among : []).map((i) => nameOf(g, i));
    expect([...new Set(names)].sort()).toEqual(['Forest', 'Swamp']);
  });
});

describe('PC-52: a cost and the mana named for it (601.2g-h, 106.4): named sources plus floating mana pay it; a short payment is left by hand, said to everyone', () => {
  const run = () => {
    const g = table(CARDS, [['Banner', 'Forest', 'Forest', 'Forest', 'Forest', 'Plains'], []], RECORDS);
    for (let i = 0; i < 4; i++) g.put(0, 'Forest');
    g.put(0, 'Plains');
    g.act({ kind: 'start' });
    return g;
  };
  const pool = (g: LiveTable) => g.snap.pool?.['0'] ?? {};

  it('green floating plus the Plains named for the white: paid in full, no note, the Plains is tapped', () => {
    const g = run();
    for (const f of g.field('Forest').slice(0, 3)) g.act({ kind: 'activate', seat: 0, iid: f, index: 0 });
    expect(pool(g)).toEqual({ G: 3 });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Banner'), pay: { sources: [{ iid: g.field('Plains')[0], index: 0 }] } });
    expect(g.stackNames()).toEqual(['Banner']);
    expect(notes(g)).not.toMatch(/doesn't cover/);
    expect(g.t.cards[g.field('Plains')[0]].tapped).toBe(true);
    expect(Object.values(pool(g)).reduce((a, b) => a + (b ?? 0), 0)).toBe(0);
  });

  it('only green named for {2}{G}{W}: the engine taps nothing more by itself (the pool is a helper, not a gate) and says what is not covered', () => {
    const g = run();
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Banner'), pay: { sources: g.field('Forest').map((iid) => ({ iid, index: 0 })) } });
    expect(g.stackNames()).toEqual(['Banner']);
    expect(notes(g)).toMatch(/Banner: the floating mana \(.*\) doesn't cover \{2\}\{G\}\{W\}; pay it by hand/);
    // Never a guess: the Plains is not tapped for the player.
    expect(g.t.cards[g.field('Plains')[0]].tapped).toBe(false);
  });
});
