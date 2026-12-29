/**
 * Play council (2026-12-24), engine health: defects that full computer-against-computer games ran into (PC-17 to PC-19)
 * and the referee's hidden-information check. Made-up cards with records written like the council's; council cards by name.
 */
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));

import { act, renderHook } from '@testing-library/react-native';

import type { CardDef, TableDeck, TableEvent } from '@/game';
import { logTextFor } from '@/game/logText';
import { viewFor } from '@/game/view';
import { useGoldfish } from '@/hooks/useGoldfish';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import type { Ability, Effect } from '@/rules/behaviour/types';
import councilRecords from '@/rules/data/records.json';
import { buildCatalog, type CouncilRecords } from '@/rules/engine/catalog';
import { publicWords, snapshotOf } from '@/rules/engine/live';
import { withoutFollowUps } from '@/rules/engine/run';
import { leakedNames } from '@/rules/scripts/judge-sim/referee';
import { cast, names, printed, rec, settle, setup, spell, table, type CardSpec, type LiveTable } from './liveZonesKit';

const notes = (g: LiveTable) => (g.snap.notes ?? []).join('\n');
const replays = (g: LiveTable) => expect(JSON.stringify(g.replayed())).toBe(JSON.stringify(g.t));

describe('PC-17: a card that can\'t enter the battlefield isn\'t tapped or given counters either (400.4a, 303.4g, 101.3)', () => {
  const CARDS: Record<string, CardSpec> = {
    // A double-faced card: a sorcery in front, a land behind.
    Regrow: ['Sorcery', ''],
    Quake: ['Sorcery', ''],
    Fetch: ['Instant', ''],
    Raise: ['Sorcery', ''],
    Shackles: ['Enchantment — Aura', 'Enchant creature', undefined, 2],
  };
  const RECORDS = {
    Regrow: rec('Regrow', [{ kind: 'spell', effects: [{ kind: 'draw', who: 'you', amount: 1 }] }] as Ability[], [{ name: 'Regrowing Grove', abilities: [{ kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['{G}'] }], isManaAbility: true }] as Ability[] }]),
    Quake: spell('Quake', [{ kind: 'keyword_action', name: 'earthbend', param: '2', rule: '701.66' } as Effect]),
    // Sacrifice a land, then search for a basic land (tapped).
    Fetch: spell('Fetch', [
      { kind: 'sacrifice', who: 'you', what: { quantifier: 'a', types: ['land'] } },
      { kind: 'search_library', who: 'you', what: { quantifier: 'a', count: 2, noun: 'card', supertypes: ['basic'], types: ['land'] }, shuffle: true, upTo: true, to: 'battlefield', tapped: true },
    ] as Effect[]),
    Raise: spell('Raise', [{ kind: 'move', what: { quantifier: 'each', noun: 'card', zone: 'graveyard', controller: 'you', notTypes: ['instant'] }, to: 'battlefield', tapped: true, withCounters: { counter: '+1/+1', amount: 1 } }] as unknown as Effect[]),
    Shackles: rec('Shackles', [{ kind: 'keyword', name: 'enchant', param: 'creature' }] as Ability[]),
  };
  const grove = (hand: string[], field: string[] = []) => {
    const g = table(CARDS, [[...hand, 'Regrow', ...field], []], RECORDS);
    printed(g, 'Regrow', { faces: [{ name: 'Regrow', typeLine: 'Sorcery', oracleText: '' }, { name: 'Regrowing Grove', typeLine: 'Land', oracleText: '' }] as never });
    g.put(0, 'Regrow', ...field);
    setup(g, { type: 'transform', seat: 0, iid: g.field('Regrow')[0] } as TableEvent);
    g.act({ kind: 'start' });
    return g;
  };

  it('an earthbent land whose front is a sorcery, sacrificed: the return trigger resolves, the card stays in the graveyard', () => {
    const g = grove(['Quake', 'Fetch']);
    const land = g.field('Regrow')[0];
    cast(g, 'Quake', 0, [land]);
    settle(g);
    expect(g.t.cards[land].counters).toEqual({ '+1/+1': 2 });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Fetch'), pay: { self: true } });
    settle(g, (q) => (q.kind === 'search' ? q.among.slice(0, q.max) : q.kind === 'choose_objects' ? q.among.slice(0, 1) : true));
    expect(g.snap.stuck).toBeUndefined();
    expect(names(g, 'graveyard').sort()).toEqual(['Fetch', 'Quake', 'Regrow']);
    expect(names(g, 'battlefield').filter((n) => n === 'Forest')).toHaveLength(2);
    expect(notes(g)).toMatch(/Regrow is a sorcery card: it can't be put onto the battlefield and stays where it is \(400\.4a\)/);
    // Said once for each try, not again by the tap.
    expect(notes(g).match(/400\.4a/g)).toHaveLength(1);
    replays(g);
  });

  it('put back tapped with a counter: the creature enters so; the sorcery and the Aura with nothing to enchant stay, untouched', () => {
    const g = table(CARDS, [['Raise', 'Shackles', 'Relic', 'Quake'], []], RECORDS);
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Shackles'), g.hand('Relic'), g.hand('Quake')], to: 'graveyard' });
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Raise'), pay: { self: true } });
    settle(g);
    const relic = g.field('Relic')[0];
    expect(g.t.cards[relic]).toMatchObject({ tapped: true, counters: { '+1/+1': 1 } });
    expect(names(g, 'graveyard').sort()).toEqual(['Quake', 'Raise', 'Shackles']);
    expect(g.t.cards[g.find(0, 'Shackles', 'graveyard')]).toMatchObject({ tapped: false, counters: {} });
    replays(g);
  });

  it('only the rest of an entry that didn\'t happen is dropped: what happened to the card before it left is kept', () => {
    const g = table(CARDS, [['Relic', 'Ogre'], []], RECORDS).put(0, 'Relic', 'Ogre');
    const [relic] = g.field('Relic'), [ogre] = g.field('Ogre');
    const tap = (iids: string[]): TableEvent => ({ type: 'tap', seat: 0, iids, tapped: true });
    const move = (to: 'exile' | 'battlefield'): TableEvent => ({ type: 'move', seat: 0, iids: [relic], to });
    const counter: TableEvent = { type: 'counter', seat: 0, iid: relic, kind: '+1/+1', delta: 1 };
    const attach: TableEvent = { type: 'attach', seat: 0, iid: ogre, to: relic };
    const asked = [tap([relic]), move('exile'), move('battlefield'), tap([relic, ogre]), counter, attach];
    expect(withoutFollowUps(asked, asked.filter((e) => e !== asked[2]), g.t)).toEqual([tap([relic]), move('exile'), tap([ogre])]);
    expect(withoutFollowUps(asked, asked, g.t)).toBe(asked);
  });
});

describe('PC-18: a cast is paid with a permanent for the mana ability it has now, not one it lost (305.7, 613.1f)', () => {
  const def = (name: string, typeLine: string, manaCost = ''): CardDef => ({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: null, toughness: null, manaCost, manaValue: manaCost ? 1 : 0 });
  const ALL = [def('Quarry', 'Land'), def('Overgrowth', 'Enchantment', '{2}'), def('Sprout', 'Sorcery', '{G}'), def('Pebble', 'Sorcery', '{C}')];
  const RECORDS: CouncilRecords = {
    Quarry: { name: 'Quarry', faces: [{ name: 'Quarry', abilities: [{ kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['{C}'] }], isManaAbility: true }] }] },
    // Each nonbasic land is a Forest (and nothing else).
    Overgrowth: { name: 'Overgrowth', faces: [{ name: 'Overgrowth', abilities: [{ kind: 'static', effect: { kind: 'animate', what: { quantifier: 'each', types: ['land'], notSupertypes: ['basic'] }, setTypes: ['land'], setSubtypes: ['Forest'], loseAbilities: true, layer: '4' } }] }] },
    Sprout: { name: 'Sprout', faces: [{ name: 'Sprout', abilities: [{ kind: 'spell', effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }] }] },
    Pebble: { name: 'Pebble', faces: [{ name: 'Pebble', abilities: [{ kind: 'spell', effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }] }] },
  } as never;

  /** Your main phase with the Quarry as the only land (a Forest now, when `grown`) and these spells in hand. */
  function start(grown: boolean, ...spells: string[]) {
    const catalog = buildCatalog([{ seat: 0, defs: ALL }], RECORDS);
    const deck: TableDeck = { deckId: 'd', name: 'X', commanders: [], library: ALL.map((d) => ({ def: d, quantity: 8 })) };
    const h = renderHook(() => useRulesEngine(useGoldfish(deck, 'You'), catalog));
    const g = () => h.result.current.game, r = () => h.result.current.rules!;
    act(() => { g().dispatch({ type: 'keep', seat: 0 }); });
    // Turn 1 draws a card (504.1): it goes back on top, so nothing is discarded at the end of the turn.
    act(() => { const hand = g().state.players[0].zones.hand; g().dispatch({ type: 'move', seat: 0, iids: [hand[hand.length - 1]], to: 'library' }); });
    const take = (name: string) => { const s = g().state; return [...s.players[0].zones.library, ...s.players[0].zones.hand].find((x) => s.defs[s.cards[x].defId].name === name)!; };
    const quarry = take('Quarry');
    act(() => { g().dispatch({ type: 'move', seat: 0, iids: [quarry, ...(grown ? [take('Overgrowth')] : [])], to: 'battlefield' }); });
    act(() => { g().dispatch({ type: 'next_turn', seat: 0 }); });
    const cards = spells.map(take);
    act(() => { g().dispatch({ type: 'move', seat: 0, iids: cards, to: 'hand' }); });
    return { g, r, quarry, cards };
  }
  // (The Quarry's own {T}: Add {C} is ability 0; the {G} of the Forest it became is another number.)
  const OWN = 0;

  // One way to pay: it is paid at once, no sheet (hooks/payAtOnce.ts).
  it.each([[true, 'Sprout', '{G}'], [false, 'Pebble', '{C}']])('the land made a Forest (%s): %s, for %s, is paid at once with what the land makes now', (grown, spell) => {
    const { g, r, quarry, cards } = start(grown, spell);
    act(() => { r().castOrActivate({ kind: 'cast', iid: cards[0] }); });
    expect(r().payAsk).toBeNull();
    expect(r().error).toBeNull();
    // On the stack, and the land tapped for it: the engine takes no other mana for that cost.
    expect(r().snap.stack.items.map((i) => i.source.name)).toEqual([spell]);
    expect(g().state.cards[quarry].tapped).toBe(true);
  });

  it.each([[true, 'Pebble', 'G'], [false, 'Sprout', 'C']])('the land made a Forest (%s): %s can\'t be paid with the mana it does not make: the sheet opens on a land that makes {%s}, and nothing is tapped', (grown, spell, colour) => {
    const { g, r, quarry, cards } = start(grown, spell);
    act(() => { r().castOrActivate({ kind: 'cast', iid: cards[0] }); });
    expect(r().payAsk!.sources.find((s) => s.iid === quarry)!.makes).toEqual({ [colour]: 1 });
    expect(r().payAsk!.suggested).toBeNull();
    expect(g().state.cards[quarry].tapped).toBe(false);
    expect(r().snap.stack.items).toEqual([]);
  });

  it.each([[true, 0], [false, 1]])('the land made a Forest (%s): named by its number, its own ability puts %i spells on the stack: the engine refuses one it lost', (grown, cast) => {
    const { g, r, quarry, cards } = start(grown, 'Pebble');
    act(() => { r().act({ kind: 'cast', seat: 0, iid: cards[0], pay: { sources: [{ iid: quarry, index: OWN }] } }); });
    expect(r().snap.stack.items).toHaveLength(cast);
    expect(g().state.cards[quarry].tapped).toBe(cast > 0);
  });
});

describe('PC-19: what the other seats read of a question keeps its rules words and hides only card names', () => {
  const CARDS: Record<string, CardSpec> = {
    Swamp: ['Basic Land — Swamp', ''], Island: ['Basic Land — Island', ''], Opt: ['Instant', ''], 'Volcanic Island': ['Land — Island Mountain', ''],
    Snarl: ['Land', ''],
  };
  const RECORDS = { Snarl: rec('Snarl', [{ kind: 'replacement', effect: { kind: 'enters_tapped', unlessPays: [{ kind: 'reveal', what: { quantifier: 'a', zone: 'hand', controller: 'you', subtypes: ['Swamp', 'Forest'], noun: 'card' } }] } }] as unknown as Ability[]) };

  it('"reveal a Swamp or Forest card …": the same words for everyone, with those cards hidden in a hand', () => {
    const g = table(CARDS, [['Snarl', 'Swamp', 'Forest'], []], RECORDS);
    g.act({ kind: 'start' });
    g.act({ kind: 'play_land', seat: 0, iid: g.hand('Snarl') });
    const words = 'Gabo: reveal a Swamp or Forest card from your hand so Snarl enters untapped?';
    expect(g.question).toMatchObject({ kind: 'choose_objects', text: words });
    expect(g.snap.pending!.text).toBe(words);
    // The other seat isn't told which cards could be shown.
    expect(snapshotOf(viewFor(g.t, 1))!.private).toEqual({});
  });

  it('card names are hidden, whole words only, their article with them; public names and land types stay', () => {
    const g = table(CARDS, [['Swamp', 'Opt', 'Volcanic Island', 'Island'], []], RECORDS).put(0, 'Volcanic Island');
    const said = (text: string) => publicWords(g.t, null, text);
    expect(said('Gabo: put Swamp onto the battlefield?')).toBe('Gabo: put a card onto the battlefield?');
    expect(said('Reveal a Swamp? An Island, then Opt')).toBe('Reveal a card? A card, then a card');
    expect(said('Gabo: Option 1 or Optimize')).toBe('Gabo: Option 1 or Optimize');
    expect(said('Tap Volcanic Island, not Island')).toBe('Tap Volcanic Island, not a card');
    expect(said('Search for a basic Swamp land card, an Island or Swamp card, or Swamp')).toBe('Search for a basic Swamp land card, an Island or Swamp card, or a card');
    expect(said('Plaza Swamp')).toBe('Plaza a card');
    expect(said('Search for a card named Opt: Opt')).toBe('Search for a card named Opt: a card');
  });
});

describe('The referee: the 17 hidden-info flags of the council\'s games were rules words and revealed cards', () => {
  const secret = new Set(['Plains', 'Swamp']);
  it('"search for a basic Plains land card" names no card; a hidden card named is still flagged', () => {
    expect(leakedNames(['Cara: search for a basic Plains land card', 'Ana: search for a Plains, Island, Swamp or Mountain land card'], secret, [])).toEqual([]);
    expect(leakedNames(['Searched their library for Plains (to hand)'], secret, [])).toEqual(['Plains']);
    const ship = new Set(['Star Barge']);
    expect(leakedNames(['Gabo: Captain — search your library for a basic land card or a card named Star Barge and put it into your hand'], ship, [])).toEqual([]);
    expect(leakedNames(['Gabo: Captain — search for a card named Star Barge and put it into your hand\nAna drew Star Barge'], ship, [])).toEqual(['Star Barge']);
  });

  it.each(['Captain Kirk, Boldly Going', 'Cultivate'])('%s reveals what it finds, so every seat may read its name (701.20a)', (name) => {
    const r = Object.values(councilRecords as unknown as Record<string, { name: string; faces: unknown }>).find((x) => x.name === name)!;
    expect(JSON.stringify(r.faces)).toMatch(/"kind":"search_library".*"reveal":true/);
  });

  it.each([[true, 'Searched their library for Forest (to hand)'], [false, 'Searched their library and put a card into their hand']])('a card found and put into a hand, revealed (%s): the other seat reads "%s"', (reveal, line) => {
    const g = table({ Tutor: ['Sorcery', ''] }, [['Tutor'], []], { Tutor: spell('Tutor', [{ kind: 'search_library', who: 'you', what: { quantifier: 'a', noun: 'card' }, to: 'hand', shuffle: true, ...(reveal ? { reveal: true } : {}) }] as Effect[]) }, false);
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Tutor'), pay: { self: true } });
    for (let i = 0; i < 4 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(g.question?.kind).toBe('search');
    // While it is asked, the other seat sees neither the question nor the library's cards.
    const other = viewFor(g.t, 1);
    const among = (g.question as { among: string[] }).among;
    expect(snapshotOf(other)!.private).toEqual({});
    expect(among.some((iid) => JSON.stringify(other).includes(`"${iid}"`))).toBe(false);
    const before = g.t;
    g.act({ kind: 'answer', seat: 0, answer: [among[0]] as never });
    const found = g.log.find((e) => e.type === 'search_library')!;
    expect(logTextFor(before, g.t, found, 1).replace('1 card ', 'a card ')).toBe(line);
  });
});
