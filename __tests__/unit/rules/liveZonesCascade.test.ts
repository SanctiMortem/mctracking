/**
 * Cascade (702.85) and discover (701.57) at a table with several phones (ids are reminted as cards
 * go back to the library): the cards exiled are public, the hit may be cast for free (it is cast:
 * its own cast triggers happen, and it can cascade again), and EVERY card not cast — the hit too,
 * when it's declined or can't be cast — goes to the bottom of the library in a random order that is
 * recorded, never to the graveyard and never left in exile.
 *
 * Made-up cards; records given directly.
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { board, cast, type CardSpec, etb, expectReplays, kw, life, names, nameOf, notes, rec, settle, setup, spell, table, type LiveTable, type Q } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Raider: ['Creature — Elf Berserker', '', ['3', '2'], 4, '{2}{R}{G}'],
  Agent: ['Creature — Human Rogue', '', ['2', '2'], 3, '{1}{G}{U}'],
  Storm: ['Sorcery', '', undefined, 7, '{5}{R}{R}'],
  Greeter: ['Creature — Cleric', '', ['1', '1'], 1, '{W}'],
  Bolt: ['Instant', '', undefined, 1, '{R}'],
  Snipe: ['Instant', '', undefined, 1, '{B}'],
  Fireball: ['Sorcery', '', undefined, 1, '{X}{R}'],
  Giant: ['Creature — Giant', '', ['7', '7'], 7, '{5}{G}{G}'],
  Herald: ['Creature — Naga', '', ['3', '1'], 5, '{3}{G}{U}'],
  Scout: ['Creature — Scout', '', ['1', '1'], 2, '{1}{G}'],
  Watchtower: ['Enchantment', '', undefined, 2, '{1}{U}'],
};
const records: Record<string, CardBehaviour> = {
  Raider: rec('Raider', [kw('cascade'), kw('haste')]),
  Agent: rec('Agent', [kw('cascade')]),
  // Cascade, cascade.
  Storm: rec('Storm', [kw('cascade'), kw('cascade'), { kind: 'spell', effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }]),
  Greeter: rec('Greeter', [etb([{ kind: 'gain_life', who: 'you', amount: 1 }])]),
  Bolt: spell('Bolt', [{ kind: 'damage', to: 'any_target', amount: 3 }]),
  // "Destroy target creature an opponent controls."
  Snipe: spell('Snipe', [{ kind: 'destroy', what: { quantifier: 'target', types: ['creature'], controller: 'opponent' } }]),
  // "Fireball deals X damage to each opponent."
  Fireball: spell('Fireball', [{ kind: 'damage', to: 'each_opponent', amount: 'X' }]),
  // "Spells you cast with mana value 6 or greater have cascade."
  Herald: rec('Herald', [{ kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'each', noun: 'spell', controller: 'you', stat: { stat: 'mana_value', op: '>=', value: 6 } }, keywords: ['cascade'], layer: '6' } }]),
  // "Discover 3" on entering.
  Scout: rec('Scout', [etb([{ kind: 'keyword_action', name: 'discover', param: '3' }])]),
  // "Whenever you cast a spell, you gain 1 life."
  Watchtower: rec('Watchtower', [{ kind: 'triggered', event: { on: 'cast', what: { quantifier: 'a', noun: 'spell' }, who: 'you' }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }]),
};

/** Put these cards from seat 0's hand on top of the library, the first one on top. */
function stack(g: LiveTable, ...top: string[]) {
  for (const n of [...top].reverse()) setup(g, { type: 'move', seat: 0, iids: [g.hand(n)], to: 'library', where: 'top' });
  return g;
}
const lib = (g: LiveTable, seat = 0) => names(g, 'library', seat);
/** Answers: cast the cascade hit (or not), first legal choice otherwise; remembers every question's words. */
const answering = (g: LiveTable, castIt: boolean, asked: string[] = []) => (q: Q): unknown => {
  asked.push(q.text);
  if (q.kind === 'choose_objects' && /cascade|discover/i.test(q.text)) return castIt ? q.among.slice(0, 1) : [];
  if (q.kind === 'choose_objects') return q.among.slice(0, Math.max(1, q.min));
  if (q.kind === 'order_items') return q.items.map((i) => i.id);
  if (q.kind === 'number') return 0;
  return true;
};

describe('cascade at a table with several seats', () => {
  it('casts the hit for free; the cards exiled on the way all go to the bottom of the library, none stay in exile or go to the graveyard', () => {
    const g = table(CARDS, [['Raider', 'Forest', 'Giant', 'Forest', 'Greeter'], ['Bear']], records);
    stack(g, 'Forest', 'Giant', 'Forest', 'Greeter');
    g.put(1, 'Bear').act({ kind: 'start' });
    const size = g.t.players[0].zones.library.length;
    cast(g, 'Raider');
    expect(g.snap.stack.items.map((i) => `${i.source.name}:${i.kind}`)).toEqual(['Raider:spell', 'Raider:triggered']);
    const asked: string[] = [];
    settle(g, answering(g, true, asked));
    expect(asked[0]).toMatch(/cascade \(mana value less than 4\) exiled 4 cards \(Forest, Giant, Forest, then Greeter\)/);
    // The Greeter was cast (it entered: +1 life), then the Raider resolved.
    expect(board(g)).toEqual([{ battlefield: ['Greeter 1/1', 'Raider 3/2 cascade haste'] }, { battlefield: ['Bear 2/2'] }]);
    expect(life(g)).toEqual([41, 40]);
    expect(g.t.players[0].zones.library.length).toBe(size - 1);
    expect(lib(g).slice(-3).sort()).toEqual(['Forest', 'Forest', 'Giant']);
    expect(notes(g)).not.toMatch(/by hand/);
    expectReplays(g);
    expect(g.replayed().players[0].zones.library).toEqual(g.t.players[0].zones.library);
  });

  it('declining the cast: the hit goes to the bottom with the rest', () => {
    const g = table(CARDS, [['Raider', 'Forest', 'Greeter'], []], records);
    stack(g, 'Forest', 'Greeter');
    g.act({ kind: 'start' });
    const size = g.t.players[0].zones.library.length;
    cast(g, 'Raider'); settle(g, answering(g, false));
    expect(board(g)).toEqual([{ battlefield: ['Raider 3/2 cascade haste'] }, {}]);
    expect(g.t.players[0].zones.library.length).toBe(size);
    expect(lib(g).slice(-2).sort()).toEqual(['Forest', 'Greeter']);
    expect(life(g)).toEqual([40, 40]);
    expectReplays(g);
  });

  it('a hit that can\'t be cast (no legal target) goes to the bottom too: it is never left in exile', () => {
    const g = table(CARDS, [['Raider', 'Snipe'], []], records);
    stack(g, 'Snipe');
    g.act({ kind: 'start' });
    const size = g.t.players[0].zones.library.length;
    cast(g, 'Raider'); settle(g, answering(g, true));
    expect(board(g)).toEqual([{ battlefield: ['Raider 3/2 cascade haste'] }, {}]);
    expect(g.t.players[0].zones.library.length).toBe(size);
    expect(lib(g).at(-1)).toBe('Snipe');
    expectReplays(g);
  });

  it('no nonland card with a lesser mana value: the whole library is exiled and put back (nothing is lost)', () => {
    const g = table(CARDS, [['Agent', 'Giant'], []], records);
    stack(g, 'Giant');
    g.act({ kind: 'start' });
    const before = [...lib(g)].sort();
    cast(g, 'Agent'); settle(g, answering(g, true));
    expect(board(g)).toEqual([{ battlefield: ['Agent 2/2 cascade'] }, {}]);
    expect([...lib(g)].sort()).toEqual(before);
    expectReplays(g);
  });

  it('an empty library: cascade does nothing', () => {
    const g = table(CARDS, [['Agent'], []], records);
    setup(g, { type: 'move', seat: 0, iids: [...g.t.players[0].zones.library], to: 'exile' });
    g.act({ kind: 'start' });
    cast(g, 'Agent'); settle(g, answering(g, true));
    expect(board(g)[0].battlefield).toEqual(['Agent 2/2 cascade']);
    expect(lib(g)).toEqual([]);
    expectReplays(g);
  });

  it('a chain: the card cast by cascade has cascade and cascades again, each with its own limit; cast triggers see each cast', () => {
    const g = table(CARDS, [['Raider', 'Agent', 'Forest', 'Greeter', 'Watchtower'], []], records);
    stack(g, 'Agent', 'Forest', 'Greeter');
    g.put(0, 'Watchtower').act({ kind: 'start' });
    const size = g.t.players[0].zones.library.length;
    const asked: string[] = [];
    cast(g, 'Raider'); settle(g, answering(g, true, asked));
    expect(asked.filter((t) => /cascade/.test(t)).map((t) => t.match(/less than (\d)/)?.[1])).toEqual(['4', '3']);
    expect(board(g)[0].battlefield).toEqual(['Agent 2/2 cascade', 'Greeter 1/1', 'Raider 3/2 cascade haste', 'Watchtower']);
    // Three casts seen by the Watchtower (+3), the Greeter's own +1.
    expect(life(g)).toEqual([44, 40]);
    expect(g.t.players[0].zones.library.length).toBe(size - 2);
    expect(lib(g).at(-1)).toBe('Forest');
    expectReplays(g);
  });

  it('two cascade instances on one spell: two triggers, each resolved separately', () => {
    const g = table(CARDS, [['Storm', 'Greeter', 'Bolt'], ['Bear']], records);
    stack(g, 'Greeter', 'Bolt');
    g.put(1, 'Bear').act({ kind: 'start' });
    cast(g, 'Storm');
    expect(g.snap.stack.items.map((i) => i.kind)).toEqual(['spell', 'triggered', 'triggered']);
    settle(g, (q) => (q.kind === 'choose_objects' && !/cascade/.test(q.text) && q.among.includes('p1') ? ['p1'] : answering(g, true)(q)));
    // Greeter cast (+1), Bolt cast (3 to seat 1), Storm resolved (+1).
    expect(board(g)).toEqual([{ battlefield: ['Greeter 1/1'], graveyard: ['Bolt', 'Storm'] }, { battlefield: ['Bear 2/2'] }]);
    expect(life(g)).toEqual([42, 37]);
    expectReplays(g);
  });

  it('a spell with {X} cast by cascade has X = 0', () => {
    const g = table(CARDS, [['Raider', 'Fireball'], []], records);
    stack(g, 'Fireball');
    g.act({ kind: 'start' });
    const asked: string[] = [];
    cast(g, 'Raider'); settle(g, answering(g, true, asked));
    expect(asked.filter((t) => /\bX\b/.test(t) && !/cascade/.test(t))).toEqual([]);
    expect(life(g)).toEqual([40, 40]);
    expect(board(g)[0]).toEqual({ battlefield: ['Raider 3/2 cascade haste'], graveyard: ['Fireball'] });
    expectReplays(g);
  });

  it('cascade given by another permanent ("spells you cast with mana value 6 or greater have cascade")', () => {
    const g = table(CARDS, [['Giant', 'Herald', 'Greeter', 'Bear'], []], records);
    stack(g, 'Greeter');
    g.put(0, 'Herald').act({ kind: 'start' });
    cast(g, 'Giant');
    expect(g.snap.stack.items.map((i) => `${i.source.name}:${i.kind}`)).toEqual(['Giant:spell', 'Giant:triggered']);
    settle(g, answering(g, true));
    expect(board(g)[0].battlefield).toEqual(['Giant 7/7', 'Greeter 1/1', 'Herald 3/1']);
    // A spell with a lesser mana value gets nothing.
    cast(g, 'Bear');
    expect(g.snap.stack.items.map((i) => `${i.source.name}:${i.kind}`)).toEqual(['Bear:spell']);
    settle(g);
    expectReplays(g);
  });
});

describe('discover (701.57)', () => {
  it('cast it free, or put it into your hand; the rest go to the bottom', () => {
    for (const castIt of [true, false]) {
      const g = table(CARDS, [['Scout', 'Giant', 'Forest', 'Greeter'], []], records);
      stack(g, 'Giant', 'Forest', 'Greeter');
      g.act({ kind: 'start' });
      const size = g.t.players[0].zones.library.length;
      cast(g, 'Scout'); settle(g, answering(g, castIt));
      expect(board(g)[0]).toEqual(castIt ? { battlefield: ['Greeter 1/1', 'Scout 1/1'] } : { battlefield: ['Scout 1/1'], hand: ['Greeter'] });
      expect(g.t.players[0].zones.library.length).toBe(size - 1);
      expect(lib(g).slice(-2).sort()).toEqual(['Forest', 'Giant']);
      expect(g.t.players[0].zones.exile).toEqual([]);
      expectReplays(g);
    }
  });
});
void nameOf;
