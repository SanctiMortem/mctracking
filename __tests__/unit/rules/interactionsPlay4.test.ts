/**
 * Interactions council 2026-12-24, area play-4: the confirmed findings, as regression tests.
 * Made-up cards, or council records by name; no printed card text.
 */
import RECORDS from '@/rules/data/records.json';
import type { Ability, CardBehaviour, Effect } from '@/rules/behaviour/types';
import { parseCost, sourcesCover } from '@/rules/engine/mana';
import { sourcesFor } from '@/rules/engine/manaSources';
import { type CardSpec, type LiveTable, type Q, cast, chars, etb, life, names, notes, picking, rec, setup, settle, spell, table, toStep } from './liveZonesKit';

const record = (name: string) => Object.values(RECORDS as unknown as Record<string, CardBehaviour>).find((r) => r?.name === name)!;
const E = (...xs: unknown[]) => xs as Effect[];
const THAT = { quantifier: 'that' };
const haste = { kind: 'grant', what: THAT, keywords: ['haste'], duration: 'end_of_turn' };
/** Every "you may" and every card offered taken, objects by name first. */
const taking = (g: LiveTable, ...prefer: string[]) => (q: Q): unknown => (q.kind === 'may' ? true : picking(g, ...prefer)(q));
const start = (g: LiveTable) => { g.act({ kind: 'start' }); return g; };
const kws = (g: LiveTable, iid: string) => chars(g, iid)!.keywords;
const pool = (g: LiveTable): Record<string, number> => Object.fromEntries(Object.entries(((g.snap as unknown as { pool?: Record<string, Record<string, number>> }).pool ?? {})['0'] ?? {}).filter(([, n]) => n > 0));

// ─── IC-P4-02 / IC-P4-04: "it", "that creature" ──────────────────────────────

const land: CardSpec = ['Land', ''];
const CARDS: Record<string, CardSpec> = {
  Dragon: ['Creature — Dragon', '', ['5', '5'], 5],
  Hulk: ['Creature — Construct', '', ['4', '4'], 6],
  Farragut: ['Legendary Artifact — Spacecraft', '', undefined, 6],
  Coralhelm: ['Enchantment', '', undefined, 3],
  Wasp: ['Legendary Creature — Human Hero', '', ['2', '2'], 3],
  Caller: ['Creature — Wizard', '', ['1', '1'], 3],
  Forge: ['Enchantment', '', undefined, 3],
  Mire: land,
};
const landfall = (effects: Effect[]): Ability => ({ kind: 'triggered', event: { on: 'landfall', who: 'you' }, effects }) as Ability;
const playForest = (g: LiveTable) => { g.act({ kind: 'play_land', seat: 0, iid: g.hand('Forest') }); return g; };

describe('IC-P4-02/04: "it" is what the ability itself moved or targeted, not what set it off (608.2c)', () => {
  it('a creature put onto the battlefield by a landfall trigger: that creature gains haste, not the land (U.S.S. Farragut)', () => {
    const g = start(table(CARDS, [['Farragut', 'Bear', 'Forest'], []], { Farragut: record('U.S.S. Farragut, Bold Explorer') }));
    cast(g, 'Farragut'); settle(g);
    playForest(g); settle(g, taking(g, 'Bear'));
    expect(kws(g, g.field('Bear')[0])).toContain('haste');
    expect(kws(g, g.field('Forest')[0])).not.toContain('haste');
    toStep(g, 'end', taking(g)); settle(g, taking(g));
    expect(names(g, 'battlefield')).not.toContain('Bear');
    expect(g.t.players[0].zones.battlefield).toContain(g.field('Forest')[0]);
  });
  it('"tap or untap target creature" by a landfall trigger: the creature, not the land (Retreat to Coralhelm)', () => {
    const g = start(table(CARDS, [['Coralhelm', 'Bear', 'Forest'], []], { Coralhelm: record('Retreat to Coralhelm') }));
    cast(g, 'Coralhelm'); settle(g); cast(g, 'Bear'); settle(g);
    const bear = g.field('Bear')[0];
    setup(g, { type: 'tap', seat: 0, iids: [bear], tapped: true });
    playForest(g);
    settle(g, (q) => (q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /^untap/i.test(o))) : taking(g, 'Bear')(q)));
    expect(g.t.cards[bear].tapped).toBe(false);
  });
  it('a value of the permanent destroyed by the ability, not of the permanent that entered', () => {
    const hulk = etb(E({ kind: 'destroy', what: { quantifier: 'target', types: ['creature'], notThis: true } }, { kind: 'gain_life', who: 'you', amount: { stat: 'toughness', of: THAT } }));
    const g = start(table(CARDS, [['Hulk'], ['Dragon']], { Hulk: rec('Hulk', [hulk]) }));
    setup(g, { type: 'move', seat: 1, iids: [g.hand('Dragon', 1)], to: 'battlefield' });
    cast(g, 'Hulk'); settle(g, picking(g, 'Dragon'));
    expect(names(g, 'graveyard', 1)).toEqual(['Dragon']);
    expect(life(g)).toEqual([45, 40]);
  });
  it('a value of the creature sacrificed by the ability', () => {
    const eat = etb(E({ kind: 'sacrifice', who: 'you', what: { quantifier: 'another', types: ['creature'] } }, { kind: 'gain_life', who: 'you', amount: { stat: 'power', of: THAT } }));
    const g = start(table(CARDS, [['Dragon', 'Caller'], []], { Caller: rec('Caller', [eat]) }));
    cast(g, 'Dragon'); settle(g); cast(g, 'Caller'); settle(g, picking(g, 'Dragon'));
    expect(names(g, 'graveyard')).toEqual(['Dragon']);
    expect(life(g)[0]).toBe(45);
  });
  it('"up to one target": with none chosen there is no "that creature"; the source keeps its own abilities (The Wondrous Wasp)', () => {
    const g = start(table(CARDS, [['Wasp'], ['Dragon']], { Wasp: record('The Wondrous Wasp') }));
    cast(g, 'Wasp');
    settle(g, (q) => (q.kind === 'choose_objects' ? [] : true));
    expect(kws(g, g.field('Wasp')[0])).toContain('flying');
  });
  it('a token created by a trigger set off by something else: the token gains haste', () => {
    const forge = landfall(E({ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Golem', power: '3', toughness: '3', colors: [], types: ['artifact', 'creature', 'Golem'] } }, haste));
    const g = start(table(CARDS, [['Forge', 'Forest'], []], { Forge: rec('Forge', [forge]) }));
    cast(g, 'Forge'); settle(g); playForest(g); settle(g);
    const golem = g.t.players[0].zones.battlefield.find((i) => g.t.cards[i].isToken)!;
    expect(kws(g, golem)).toContain('haste');
  });
  it('with nothing of its own named before, "that creature" is still the one that set the ability off', () => {
    const watch: Ability = { kind: 'triggered', event: { on: 'enters', what: { quantifier: 'another', types: ['creature'], controller: 'you' } }, effects: E({ kind: 'draw', who: 'you', amount: 1 }, haste) } as Ability;
    const g = start(table(CARDS, [['Forge', 'Bear'], []], { Forge: rec('Forge', [watch]) }));
    cast(g, 'Forge'); settle(g); cast(g, 'Bear'); settle(g);
    expect(kws(g, g.field('Bear')[0])).toContain('haste');
  });
});

// ─── IC-P4-01: a copy exception that gives the power and toughness by a count ─

describe('IC-P4-01: a copy with its own power-and-toughness ability (707.9a, 707.9d, 604.3)', () => {
  const C: Record<string, CardSpec> = {
    Master: ['Creature — Giant', '', ['0', '0'], 6],
    Mirror: ['Creature — Shapeshifter', '', ['0', '0'], 4],
    Dragon: ['Legendary Creature — Dragon', '', ['5', '5'], 5],
    Seven: ['Creature — Shapeshifter', '', ['0', '0'], 5],
    Star: ['Creature — Lhurgoyf', '', ['*', '*'], 5],
    Island: ['Basic Land — Island', ''],
  };
  const count = (what: object) => ({ countOf: what });
  const enters = (exceptions?: object) => ({ kind: 'replacement', effect: { kind: 'enters_as_copy', of: { quantifier: 'a', types: ['creature'], zone: 'battlefield' }, optional: true, ...(exceptions ? { exceptions } : {}) } }) as unknown as Ability;
  const R = { Seven: rec('Seven', [enters({ power: 7, toughness: 7 })]), Master: record('Colossal Clone Master'), Mirror: rec('Mirror', [enters()]), Star: rec('Star', [{ kind: 'static', effect: { kind: 'set_pt', what: { quantifier: 'this' }, power: count({ quantifier: 'each', types: ['creature'] }), toughness: count({ quantifier: 'each', types: ['creature'] }), layer: '7a' } } as unknown as Ability]) };
  const lands = (g: LiveTable) => setup(g, { type: 'move', seat: 0, iids: [g.hand('Forest'), g.hand('Island')], to: 'battlefield' });

  it('copying a 5/5: the size is the number of differently named lands, and it follows the lands', () => {
    const g = start(table(C, [['Master', 'Dragon', 'Forest', 'Island'], []], R));
    cast(g, 'Dragon'); settle(g); cast(g, 'Master');
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Forest')], to: 'battlefield' });
    settle(g, picking(g, 'Dragon'));
    const m = g.t.players[0].zones.battlefield.find((i) => g.t.cards[i].defId === 'Master' || (chars(g, i)?.power === 1))!;
    expect(chars(g, m)).toMatchObject({ power: 1, toughness: 1 });
    expect(chars(g, m)!.typeLine).toMatch(/Dragon/);
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Island')], to: 'battlefield' });
    expect(chars(g, m)).toMatchObject({ power: 2, toughness: 2 });
    expect(names(g, 'battlefield').filter((n) => n === 'Dragon' || n === 'Master')).toHaveLength(2);
  });
  it('copying a creature with a size ability of its own: that ability is not copied', () => {
    const g = start(table(C, [['Master', 'Star', 'Forest', 'Island', 'Bear', 'Elf', 'Ogre'], []], R));
    lands(g); setup(g, { type: 'move', seat: 0, iids: ['Star', 'Bear', 'Elf', 'Ogre'].map((n) => g.hand(n)), to: 'battlefield' });
    cast(g, 'Master'); settle(g, picking(g, 'Star'));
    const sizes = g.t.players[0].zones.battlefield.map((i) => chars(g, i)?.power);
    expect(sizes.sort()).toEqual([1, 2, 2, 4, 5, undefined, undefined]); // Elf, Bear, Master, Ogre, Star, two lands
  });
  it.each([['Mirror', 2, 'has the ability too'], ['Seven', 7, 'that sets its own numbers does not have it']])('a copy of the copy, %s (size %i): %s (707.3, 707.9d)', (copier, size) => {
    const g = start(table(C, [['Master', copier, 'Dragon', 'Forest', 'Island'], []], R));
    lands(g); cast(g, 'Dragon'); settle(g); cast(g, 'Master'); settle(g, picking(g, 'Dragon'));
    const m = g.t.players[0].zones.battlefield.at(-1)!;
    cast(g, copier); settle(g, (q) => (q.kind === 'choose_objects' ? [m] : true));
    const c = g.t.players[0].zones.battlefield.at(-1)!;
    expect(c).not.toBe(m);
    expect(chars(g, c)).toMatchObject({ power: size, toughness: size });
  });
});

// ─── IC-P4-03: "one mana of any type that land produced" ─────────────────────

describe('IC-P4-03: extra mana of a type the land produced (106.12a, 106.1b)', () => {
  const C: Record<string, CardSpec> = {
    Turf: land, Triome: ['Land — Forest Island Mountain', ''],
    Wake: ['Enchantment', '', undefined, 5],
    Blue: ['Sorcery', '', undefined, 1], Pair: ['Sorcery', '', undefined, 2], Growth: ['Sorcery', '', undefined, 2],
  };
  const tapFor = (more: object): Ability => ({ kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', amount: 1, ...more }], isManaAbility: true }) as unknown as Ability;
  const boost = (more: object): Ability => ({ kind: 'triggered', event: { on: 'tapped_for_mana', what: { quantifier: 'a', types: ['land'], ...more } }, effects: [{ kind: 'add_mana', produces: [], amount: 1, choice: 'that_land_produced', ...(more && 'controller' in more ? {} : { who: 'that_player' }) }] }) as unknown as Ability;
  const ENGINES: Record<string, CardBehaviour> = { mine: rec('Wake', [boost({ controller: 'you' })]), everyone: rec('Wake', [boost({})]), Vorinclex: record('Vorinclex, Voice of Hunger') };
  const costs: Record<string, string> = { Blue: '{U}', Pair: '{G}{U}', Growth: '{1}{G}' };
  const setupTable = (lands: string[], engine: string, sp: string) => {
    const g = table(C, [[...lands, 'Wake', sp], []], { Turf: rec('Turf', [tapFor({ produces: ['R', 'G'] })]), Triome: rec('Triome', [tapFor({ produces: ['G', 'U', 'R'], choice: 'one_of' })]), Wake: ENGINES[engine], [sp]: spell(sp, E({ kind: 'gain_life', who: 'you', amount: 1 })) });
    for (const n of [sp]) { g.t = { ...g.t, defs: { ...g.t.defs, [n]: { ...g.t.defs[n], manaCost: costs[n] } } }; g.start = { ...g.start, defs: { ...g.start.defs, [n]: { ...g.start.defs[n], manaCost: costs[n] } } }; }
    start(g);
    const ids = g.t.players[0].zones.hand.filter((i) => [...lands, 'Wake'].includes(g.t.defs[g.t.cards[i].defId!]?.name ?? ''));
    setup(g, { type: 'move', seat: 0, iids: ids, to: 'battlefield' });
    setup(g, { type: 'tap', seat: 0, iids: ids, tapped: false });
    return g;
  };
  const manaIndex = (g: LiveTable, iid: string) => g.behaviourOf(g.t.cards[iid].defId!)!.faces[0].abilities.findIndex((a) => a.kind === 'activated' && a.isManaAbility);
  const pay = (g: LiveTable, sp: string, lands: string[]) => { g.act({ kind: 'cast', seat: 0, iid: g.hand(sp), pay: { sources: lands.map((iid) => ({ iid, index: manaIndex(g, iid) })) } } as never); settle(g, picking(g)); return g; };

  it.each(['mine', 'everyone', 'Vorinclex'])('%s: a land that made {R}{G} adds a third mana that is red or green, and its controller chooses', (engine) => {
    const g = setupTable(['Turf'], engine, 'Blue');
    const turf = g.field('Turf')[0];
    g.act({ kind: 'activate', seat: 0, iid: turf, index: manaIndex(g, turf) } as never);
    expect(g.question).toMatchObject({ kind: 'choose_option', options: ['{R}', '{G}'] });
    g.act({ kind: 'answer', seat: 0, answer: 1 as never });
    expect(pool(g)).toEqual({ R: 1, G: 2 });
  });
  it('that mana does not pay a blue cost', () => {
    const g = setupTable(['Turf'], 'mine', 'Blue');
    pay(g, 'Blue', [g.field('Turf')[0]]);
    expect(notes(g)).toMatch(/doesn't cover \{U\}/);
  });
  it('the payment sheet does not count one such land as {G}{U}, and counts two', () => {
    const covers = (lands: string[], cost: string) => { const g = setupTable(lands, 'mine', 'Pair'); const c = parseCost(cost); return sourcesCover(undefined, c, sourcesFor({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf, 0, c, undefined)); };
    expect([covers(['Triome'], '{G}{U}'), covers(['Triome'], '{G}{G}'), covers(['Triome', 'Triome'], '{G}{U}'), covers(['Turf'], '{U}')]).toEqual([false, true, true, false]);
  });
  it('one land for {G} or {U} with the extra mana: both of one type, so it does not pay {G}{U} alone; two such lands do', () => {
    const one = setupTable(['Triome'], 'mine', 'Pair');
    pay(one, 'Pair', [one.field('Triome')[0]]);
    expect(notes(one)).toMatch(/doesn't cover \{G\}\{U\}/);
    const two = setupTable(['Triome', 'Triome'], 'mine', 'Pair');
    pay(two, 'Pair', two.field('Triome'));
    expect(notes(two)).not.toMatch(/doesn't cover/);
    expect(Object.values(pool(two)).reduce((a, b) => a + b, 0)).toBe(2);
    const cheap = setupTable(['Triome'], 'mine', 'Growth');
    pay(cheap, 'Growth', [cheap.field('Triome')[0]]);
    expect(notes(cheap)).not.toMatch(/doesn't cover/);
    expect(pool(cheap)).toEqual({});
  });
});

// ─── IC-P4-05 / IC-P4-06: found while re-checking the area ───────────────────

describe('IC-P4-05: "you may cast it … if you don\'t, put it into your hand" (608.2c, 608.2d; Rashmi)', () => {
  const C: Record<string, CardSpec> = { Rashmi: ['Legendary Creature — Elf Druid', '', ['2', '3'], 4], Dragon: ['Creature — Dragon', '', ['5', '5'], 5] };
  const play = (top: string, yes: boolean) => {
    const g = start(table(C, [['Rashmi', 'Ogre', top], []], { Rashmi: record('Rashmi, Eternities Crafter') }));
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Rashmi')], to: 'battlefield' }, { type: 'move', seat: 0, iids: [g.hand(top)], to: 'library', position: 'top' } as never);
    let asked = 0;
    cast(g, 'Ogre'); settle(g, (q) => { if (q.kind === 'may') asked++; return q.kind === 'may' ? yes : picking(g)(q); });
    return { g, asked };
  };
  it('asked once; cast, or put into the hand', () => {
    const a = play('Bear', true), b = play('Bear', false);
    expect([a.asked, b.asked]).toEqual([1, 1]);
    expect(names(a.g, 'battlefield')).toContain('Bear');
    expect(names(b.g, 'hand')).toContain('Bear');
  });
  it('a card that cannot be cast this way is not asked about, and goes to the hand', () => {
    for (const top of ['Forest', 'Dragon']) { const { g, asked } = play(top, true); expect(asked).toBe(0); expect(names(g, 'hand')).toContain(top); }
  });
});

describe('IC-P4-06: "a spell was warped this turn" (702.185; Elegy Acolyte)', () => {
  const C: Record<string, CardSpec> = { Acolyte: ['Creature — Human Cleric', '', ['4', '4'], 4], Ardent: ['Creature — Kavu', 'Warp {R}', ['2', '3'], 3] };
  const play = (alt?: 'warp') => {
    // (The Acolyte's trigger resolves before the warped creature is exiled: nothing has left the battlefield yet.)
    const answer = (g: LiveTable) => (q: Q): unknown => (q.kind === 'order_items' ? [...q.items].sort((a, b) => Number(/Acolyte/.test(a.label)) - Number(/Acolyte/.test(b.label))).map((i) => i.id) : picking(g)(q));
    const g = start(table(C, [['Acolyte', 'Ardent'], []], { Acolyte: record('Elegy Acolyte'), Ardent: rec('Ardent', [{ kind: 'keyword', name: 'warp', param: '{R}' }]) }));
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Acolyte')], to: 'battlefield' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Ardent'), pay: { self: true }, ...(alt ? { info: { alt } } : {}) } as never); settle(g, picking(g));
    toStep(g, 'end', answer(g)); settle(g, answer(g));
    return names(g, 'battlefield').filter((n) => n === 'Robot').length;
  };
  it('a warped spell makes the token, the same spell cast normally does not', () => {
    expect([play('warp'), play()]).toEqual([1, 0]);
  });
});
