/**
 * Interactions council, second playing round (decks with graveyards, Treasures and mana creatures), through the phone path.
 *
 *  P2-01  400.7e, 603.6c: "whenever a creature dies, exile it" finds the card in the graveyard it went to, and only that one.
 *  P2-02  118.12, 608.2d: "you may do this. If you do, …": nothing to do it with, nothing asked and nothing gained.
 *  P2-03  608.2c, 614.4: a replacement effect applies only while it is there, instruction by instruction.
 *  P2-04  305.6: a land that is several basic land types pays any of their colours.
 *  P2-05  702.81a: retrace given to cards in a graveyard.
 *  P2-06  106.3, 605.1b: mana a triggered mana ability adds isn't produced by the creature that was tapped.
 *  P2-07  603.4: what mana paid for the spell is known, not asked.
 */
import { type CardDef } from '@/game';
import type { Ability, CardBehaviour } from '@/rules/behaviour/types';
import { behaviourFor } from '@/rules/engine/catalog';
import { altCosts } from '@/rules/engine/altCosts';
import { parseCost, suggestSources } from '@/rules/engine/mana';
import { autoPayment, manaCover, sourcesFor } from '@/rules/engine/manaSources';
import { conditionWords, specWords } from '@/rules/stack/words';
import { conditionEs, effectsEs } from '@/components/table/askSpanish';
import { LiveTable, type CardSpec } from './liveTable';

type Rec = { name: string; faces: CardBehaviour['faces'] };
const RECORDS = require('@/rules/data/records.json') as Record<string, Rec>;
const council = (name: string): Rec => Object.values(RECORDS).find((r) => r.name === name)!;
const defOf = (name: string, [typeLine, , pt]: CardSpec) => ({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null }) as CardDef;
/** The council's record of these cards (their words stay out of this file), and made-up ones. */
const table = (cards: Record<string, CardSpec>, seats: string[][], real: string[], made: Record<string, Ability[]> = {}) => new LiveTable(cards, seats, Object.fromEntries([
  ...real.map((n) => [n, behaviourFor(defOf(n, cards[n]), { [n]: council(n) })!]),
  ...Object.entries(made).map(([n, abilities]) => [n, behaviourFor(defOf(n, cards[n]), { [n]: { name: n, faces: [{ name: n, abilities }] } })!]),
]) as Record<string, CardBehaviour>);

const names = (g: LiveTable, seat: number, zone: 'hand' | 'graveyard' | 'exile' | 'battlefield') => g.t.players[seat].zones[zone].map((i) => g.t.defs[g.t.cards[i].copyOf ?? g.t.cards[i].defId].name);
const by = (g: LiveTable, seat: number, ...events: unknown[]) => g.act({ kind: 'manual', seat, events } as never);
const dies = (g: LiveTable, seat: number, iid: string) => by(g, seat, { type: 'move', seat, iids: [iid], to: 'graveyard' });
const view = (g: LiveTable) => ({ table: g.t, overlay: g.snap.overlay });
const asked: string[] = [];
/** Pass priority until the stack is empty, answering each question with `answer` (noted in `asked`). */
const settle = (g: LiveTable, answer: unknown = true) => {
  asked.length = 0;
  for (let i = 0; i < 40; i++) {
    const p = g.snap.pending;
    if (p) { asked.push(g.question!.text); g.act({ kind: 'answer', seat: p.seat, answer } as never); continue; }
    if (!g.snap.stack.items.length) return g;
    g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
  }
  return g;
};

const BASE: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Swamp: ['Basic Land — Swamp', '({T}: Add {B}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Elf: ['Creature — Elf', '', ['1', '1'], 1, '{G}'],
};

describe('P2-01: "whenever … dies, exile it" (400.7e, 603.6c)', () => {
  const CARDS = { ...BASE, "Serpent's Soul-Jar": ['Artifact', '', undefined, 3, '{2}{B}'] as CardSpec, 'Mari, the Killing Quill': ['Legendary Creature — Vampire Assassin', '', ['3', '2'], 3, '{1}{B}{B}'] as CardSpec, Pump: ['Artifact', '', undefined, 1, '{1}'] as CardSpec };
  const jar = () => table(CARDS, [['Forest', "Serpent's Soul-Jar", 'Elf', 'Elf'], ['Bear']], ["Serpent's Soul-Jar"]).put(0, 'Forest', "Serpent's Soul-Jar", 'Elf').act({ kind: 'start' });

  it('the card is exiled from the graveyard, linked to the permanent that exiled it, and can be cast from there', () => {
    const g = jar();
    const elf = g.field('Elf')[0];
    settle(dies(g, 0, elf));
    expect(names(g, 0, 'graveyard')).toEqual([]);
    expect(names(g, 0, 'exile')).toEqual(['Elf']);
    g.act({ kind: 'activate', seat: 0, iid: g.field("Serpent's Soul-Jar")[0], index: 1 });
    settle(g);
    expect(g.t.players[0].life).toBe(38);
    g.act({ kind: 'cast', seat: 0, iid: elf, pay: { self: true } });
    settle(g);
    expect(g.field('Elf')).toEqual([elf]);
  });

  it('not when the card left the graveyard while the trigger waited, even if it is back there (400.7)', () => {
    const g = jar();
    const elf = g.field('Elf')[0];
    dies(g, 0, elf);
    by(g, 0, { type: 'move', seat: 0, iids: [elf], to: 'hand' });
    by(g, 0, { type: 'move', seat: 0, iids: [elf], to: 'graveyard' });
    settle(g);
    expect(names(g, 0, 'graveyard')).toEqual(['Elf']);
    expect(names(g, 0, 'exile')).toEqual([]);
  });

  it('exiled with a counter on it: the counter is on the card in exile', () => {
    const g = table(CARDS, [['Mari, the Killing Quill'], ['Bear', 'Forest']], ['Mari, the Killing Quill']).put(0, 'Mari, the Killing Quill').put(1, 'Bear').act({ kind: 'start' });
    const bear = g.field('Bear', 1)[0];
    settle(dies(g, 1, bear));
    expect(names(g, 1, 'exile')).toEqual(['Bear']);
    expect(g.t.cards[bear].counters).toEqual({ hit: 1 });
  });

  it('"whenever … dies, return it to its owner\'s hand" works the same way; a token is nowhere to be found', () => {
    const back: Ability[] = [{ kind: 'triggered', event: { on: 'dies', what: { quantifier: 'a', types: ['creature'], controller: 'you' } }, effects: [{ kind: 'bounce', what: { quantifier: 'that' }, to: 'hand' }] }];
    const g = table(CARDS, [['Pump', 'Bear'], []], [], { Pump: back }).put(0, 'Pump', 'Bear').act({ kind: 'start' });
    settle(dies(g, 0, g.field('Bear')[0]));
    expect(names(g, 0, 'hand')).toContain('Bear');
    expect(names(g, 0, 'graveyard')).toEqual([]);
  });
});

describe('P2-02: "you may … . If you do" (118.12, 608.2d)', () => {
  const draw: Ability['kind'] = 'triggered';
  const mayTake = (what: object, amount = 1): Ability[] => [{ kind: draw, event: { on: 'cast', what: { quantifier: 'a', noun: 'spell' }, who: 'you' }, effects: [{ kind: 'may', who: 'you', effects: [{ kind: 'remove_counters', what, counter: 'hit', amount }], ifDo: [{ kind: 'gain_life', who: 'you', amount: 5 }] }] } as Ability];
  const CARDS = { ...BASE, Quill: ['Artifact', '', undefined, 1, '{1}'] as CardSpec, Tooth: ['Artifact', '', undefined, 1, '{1}'] as CardSpec };
  const cast = (g: LiveTable) => settle(g.act({ kind: 'cast', seat: 0, iid: g.hand('Elf'), pay: { self: true } }));

  it('no card with such a counter: not asked, nothing gained', () => {
    const g = table(CARDS, [['Quill', 'Elf', 'Bear'], []], [], { Quill: mayTake({ quantifier: 'chosen', noun: 'card', zone: 'exile', owner: 'you', hasCounter: 'hit' }) }).put(0, 'Quill').act({ kind: 'start' });
    cast(g);
    expect(asked).toEqual([]);
    expect(g.t.players[0].life).toBe(40);
  });

  it('with one: asked, the counter comes off, and what follows happens', () => {
    const g = table(CARDS, [['Quill', 'Elf', 'Bear'], []], [], { Quill: mayTake({ quantifier: 'chosen', noun: 'card', zone: 'exile', owner: 'you', hasCounter: 'hit' }) }).put(0, 'Quill').act({ kind: 'start' });
    const bear = g.hand('Bear');
    by(g, 0, { type: 'move', seat: 0, iids: [bear], to: 'exile' }, { type: 'counter', seat: 0, iid: bear, kind: 'hit', delta: 1 });
    cast(g);
    expect(asked).toHaveLength(1);
    expect(g.t.cards[bear].counters.hit ?? 0).toBe(0);
    expect(g.t.players[0].life).toBe(45);
  });

  it('two counters asked for, one there: not done', () => {
    const g = table(CARDS, [['Quill', 'Elf'], []], [], { Quill: mayTake({ quantifier: 'this' }, 2) }).put(0, 'Quill').act({ kind: 'start' });
    by(g, 0, { type: 'counter', seat: 0, iid: g.field('Quill')[0], kind: 'hit', delta: 1 });
    cast(g);
    expect(asked).toEqual([]);
    expect(g.t.players[0].life).toBe(40);
    expect(g.t.cards[g.field('Quill')[0]].counters.hit).toBe(1);
  });

  it('"return another creature you control": with no other, not asked and no "if you do"', () => {
    const bounce = [{ kind: 'triggered', event: { on: 'cast', what: { quantifier: 'a', noun: 'spell' }, who: 'you' }, effects: [{ kind: 'may', who: 'you', effects: [{ kind: 'bounce', what: { quantifier: 'another', controller: 'you', types: ['creature'] }, to: 'hand' }], ifDo: [{ kind: 'gain_life', who: 'you', amount: 5 }] }] }] as Ability[];
    const g = table({ ...CARDS, Tooth: ['Creature — Cat', '', ['4', '3'], 4, '{2}{G}{G}'] }, [['Tooth', 'Elf'], ['Bear']], [], { Tooth: bounce }).put(0, 'Tooth').put(1, 'Bear').act({ kind: 'start' });
    cast(g);
    expect(asked).toEqual([]);
    expect(g.t.players[0].life).toBe(40);
  });

  it('the question says where the card is and whose, in both languages', () => {
    const what = { quantifier: 'chosen', noun: 'card', zone: 'exile', owner: 'that_player', hasCounter: 'hit' } as const;
    expect(specWords(what)).toBe('a card that player owns in exile with a hit counter on it');
    expect(effectsEs({ effects: [{ kind: 'remove_counters', what, counter: 'hit', amount: 1 }] })).toBe('quitar un contador hit de una carta del exilio propiedad de ese jugador con un contador hit');
  });
});

describe('P2-03: a replacement effect is there or it isn\'t, instruction by instruction (608.2c, 614.4)', () => {
  const CARDS = {
    ...BASE, 'Blood Money': ['Sorcery', '', undefined, 7, '{5}{B}{B}'] as CardSpec, Xorn: ['Creature — Elemental', '', ['3', '2'], 3, '{2}{R}'] as CardSpec,
    'Mondrak, Glory Dominus': ['Legendary Creature — Phyrexian Horror', '', ['4', '4'], 4, '{2}{W}{W}'] as CardSpec,
    Ring: ['Artifact', '', undefined, 3, '{3}'] as CardSpec, Sweep: ['Sorcery', '', undefined, 4, '{2}{R}{R}'] as CardSpec,
  };
  const doubler = (what: string): Ability[] => [{ kind: 'replacement', effect: { kind: 'multiply', what, factor: 2, who: 'you' } } as Ability];
  const cast = (g: LiveTable, name: string) => settle(g.act({ kind: 'cast', seat: 0, iid: g.hand(name), pay: { self: true } }));
  const treasures = (g: LiveTable) => names(g, 0, 'battlefield').filter((n) => n === 'Treasure').length;

  it.each([['Xorn', 2], ['Mondrak, Glory Dominus', 2]])('%s destroyed by the spell doesn\'t change the tokens it makes next', (name, n) => {
    const g = table(CARDS, [[name, 'Blood Money'], ['Bear']], [name, 'Blood Money']).put(0, name).put(1, 'Bear').act({ kind: 'start' });
    cast(g, 'Blood Money');
    expect(treasures(g)).toBe(n);
  });

  it('one that stays there still does', () => {
    const g = table(CARDS, [['Ring', 'Blood Money'], ['Bear']], ['Blood Money'], { Ring: doubler('tokens') }).put(0, 'Ring').put(1, 'Bear').act({ kind: 'start' });
    cast(g, 'Blood Money');
    expect(treasures(g)).toBe(2);
  });

  const sweep = (...then: object[]): Ability[] => [{ kind: 'spell', effects: [{ kind: 'destroy', what: { quantifier: 'each', types: ['creature'] } }, ...then] } as Ability];
  it.each([
    ['life', { kind: 'gain_life', who: 'you', amount: 3 }, (g: LiveTable) => g.t.players[0].life, 43, 'life_gain'],
    ['damage', { kind: 'damage', to: 'each_opponent', amount: 3 }, (g: LiveTable) => g.t.players[1].life, 37, 'damage'],
    ['counters', { kind: 'add_counters', what: { quantifier: 'each', types: ['land'], controller: 'you' }, counter: '+1/+1', amount: 1 }, (g: LiveTable) => g.t.cards[g.field('Forest')[0]].counters['+1/+1'], 1, 'counters'],
  ] as [string, object, (g: LiveTable) => number, number, string][])('%s: what a doubler that just died would have changed', (_, effect, read, expected, what) => {
    const g = table(CARDS, [['Forest', 'Xorn', 'Sweep'], ['Bear']], [], { Xorn: doubler(what), Sweep: sweep(effect) }).put(0, 'Forest', 'Xorn').put(1, 'Bear').act({ kind: 'start' });
    cast(g, 'Sweep');
    expect(read(g)).toBe(expected);
  });

  it('and the other way round: a doubler this spell put there first counts for what it makes next', () => {
    const effects = [{ kind: 'move', what: { quantifier: 'each', types: ['creature'], zone: 'graveyard', controller: 'you' }, from: 'graveyard', to: 'battlefield' }, { kind: 'create_token', who: 'you', amount: 1, token: { name: 'Treasure', types: ['artifact', 'Treasure'] } }];
    const g = table(CARDS, [['Xorn', 'Sweep'], []], [], { Xorn: doubler('tokens'), Sweep: [{ kind: 'spell', effects } as Ability] }).act({ kind: 'start' });
    by(g, 0, { type: 'move', seat: 0, iids: [g.hand('Xorn')], to: 'graveyard' });
    cast(g, 'Sweep');
    expect(names(g, 0, 'battlefield')).toContain('Xorn');
    expect(treasures(g)).toBe(2);
  });
});

describe('P2-04: every colour a land makes from its land types pays (305.6)', () => {
  const CARDS = {
    ...BASE, 'Dryad of the Ilysian Grove': ['Enchantment Creature — Nymph Dryad', '', ['2', '4'], 3, '{2}{G}'] as CardSpec,
    'Yavimaya, Cradle of Growth': ['Legendary Land', '', undefined, 0] as CardSpec, Bog: ['Legendary Land', '', undefined, 0] as CardSpec,
    Spell: ['Creature — Zombie', '', ['3', '3'], 4, '{1}{B}{R}{G}'] as CardSpec, Mint: ['Artifact', '', undefined, 1, '{1}'] as CardSpec, Box: ['Artifact — Treasure', '{T}, Sacrifice this artifact: Add one mana of any color.', undefined, 0] as CardSpec,
  };
  const dryad = (forests: number, ...more: string[]) => table(CARDS, [['Dryad of the Ilysian Grove', ...Array(forests).fill('Forest'), ...more, 'Spell'], []], ['Dryad of the Ilysian Grove']).put(0, 'Dryad of the Ilysian Grove', ...Array(forests).fill('Forest'), ...more).act({ kind: 'start' });

  it.each([['{B}{G}', 2], ['{1}{B}{R}{G}', 4], ['{W}{U}{B}{R}{G}', 5], ['{2}{U/R}', 3]])('Forests that are every basic land type pay %s', (cost, n) => {
    const g = dryad(5);
    expect(autoPayment(view(g), g.behaviourOf, 0, parseCost(cost), {})).toHaveLength(n);
    expect(manaCover(view(g), g.behaviourOf, 0, cost, {})).toBe('covered');
    // The phone's sheet: the same list, and what it suggests is one ability of each land.
    const sheet = suggestSources(undefined, parseCost(cost), sourcesFor(view(g), g.behaviourOf, 0, parseCost(cost), undefined))!;
    expect(new Set(sheet.map((s) => s.iid)).size).toBe(n);
  });

  it('not more than it has', () => {
    const g = dryad(3);
    expect(autoPayment(view(g), g.behaviourOf, 0, parseCost('{1}{B}{R}{G}'), {})).toBeNull();
  });

  it('a Treasure is kept while the lands can do it', () => {
    const g = dryad(2, 'Box');
    expect(autoPayment(view(g), g.behaviourOf, 0, parseCost('{B}{G}'), {})!.map((s) => s.iid).sort()).toEqual([...g.field('Forest')].sort());
    expect(autoPayment(view(g), g.behaviourOf, 0, parseCost('{B}{G}{R}'), {})).toHaveLength(3);
  });

  it('casting it with those sources spends exactly them', () => {
    const g = dryad(4);
    const sources = autoPayment(view(g), g.behaviourOf, 0, parseCost('{1}{B}{R}{G}'), {})!.map((s) => ({ iid: s.iid, index: s.index }));
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Spell'), pay: { sources } });
    settle(g);
    expect(names(g, 0, 'battlefield')).toContain('Spell');
    expect(g.field('Forest').every((x) => g.t.cards[x].tapped)).toBe(true);
    expect(Object.values(g.snap.pool?.['0'] ?? {}).reduce((x: number, y) => x + (y ?? 0), 0)).toBe(0);
  });

  const swamps: Ability[] = [{ kind: 'static', effect: { kind: 'add_types', what: { quantifier: 'each', types: ['land'] }, subtypes: ['Swamp'], layer: '4' } }];
  it.each([['Yavimaya, Cradle of Growth', 'Swamp', '{B}{G}{G}'], ['Bog', 'Forest', '{B}{B}{G}']])('%s: each land has one more land type', (name, land, cost) => {
    const g = table(CARDS, [[name, land, land, land], []], name === 'Bog' ? [] : [name], name === 'Bog' ? { Bog: swamps } : {}).put(0, name, land, land, land).act({ kind: 'start' });
    expect(autoPayment(view(g), g.behaviourOf, 0, parseCost(cost), {})).toHaveLength(3);
  });
});

describe('P2-05: retrace given to cards in your graveyard (702.81a)', () => {
  const CARDS = { ...BASE, Six: ['Legendary Creature — Treefolk', '', ['2', '4'], 3, '{2}{G}'] as CardSpec, Zap: ['Instant', '', undefined, 1, '{G}'] as CardSpec, Sigil: ['Artifact', '', undefined, 1, '{1}'] as CardSpec };
  const setup = (hand: string[]) => {
    const g = table(CARDS, [['Six', 'Elf', 'Zap', ...hand], []], ['Six'], { Zap: [{ kind: 'spell', effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] } as Ability] }).put(0, 'Six').act({ kind: 'start' });
    by(g, 0, { type: 'move', seat: 0, iids: [g.hand('Elf'), g.hand('Zap')], to: 'graveyard' });
    return g;
  };
  const offered = (g: LiveTable, name: string) => altCosts(view(g), g.behaviourOf, 0, g.find(0, name, 'graveyard')).map((a) => a.alt);

  it('a permanent card is offered it, an instant isn\'t; it costs a land card discarded besides its mana', () => {
    const g = setup(['Forest', 'Bear']);
    expect(offered(g, 'Elf')).toEqual(['retrace']);
    expect(offered(g, 'Zap')).toEqual([]);
    const forests = names(g, 0, 'hand').filter((n) => n === 'Forest').length;
    g.act({ kind: 'cast', seat: 0, iid: g.find(0, 'Elf', 'graveyard'), info: { alt: 'retrace' }, pay: { self: true } });
    settle(g, [g.hand('Forest')]);
    expect(names(g, 0, 'battlefield')).toContain('Elf');
    expect(names(g, 0, 'hand').filter((n) => n === 'Forest')).toHaveLength(forests - 1);
    expect(names(g, 0, 'graveyard').sort()).toEqual(['Forest', 'Zap']);
  });

  it('not without a land card to discard, nor on another player\'s turn', () => {
    const g = setup(['Bear']);
    const lands = g.t.players[0].zones.hand.filter((x) => g.t.defs[g.t.cards[x].defId].name === 'Forest');
    if (lands.length) by(g, 0, { type: 'move', seat: 0, iids: lands, to: 'library' });
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.find(0, 'Elf', 'graveyard'), info: { alt: 'retrace' }, pay: { self: true } })).toMatch(/discard|land/);
    const other = { ...view(g), table: { ...g.t, activeSeat: 1 } };
    expect(altCosts(other, g.behaviourOf, 0, g.find(0, 'Elf', 'graveyard'))).toEqual([]);
  });

  it('given to instant and sorcery cards: those only', () => {
    const give = [{ kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'each', noun: 'card', anyTypes: ['instant', 'sorcery'], zone: 'graveyard', controller: 'you' }, keywords: ['retrace'], layer: '6' } }] as Ability[];
    const g = table(CARDS, [['Sigil', 'Elf', 'Zap', 'Forest'], []], [], { Sigil: give }).put(0, 'Sigil').act({ kind: 'start' });
    by(g, 0, { type: 'move', seat: 0, iids: [g.hand('Elf'), g.hand('Zap')], to: 'graveyard' });
    expect(offered(g, 'Zap')).toEqual(['retrace']);
    expect(offered(g, 'Elf')).toEqual([]);
  });
});

describe('P2-06: who produced the mana (106.3, 113.7, 605.1b)', () => {
  const CARDS = {
    ...BASE, Dork: ['Creature — Elf Druid', '{T}: Add {G}.', ['1', '1'], 1, '{G}'] as CardSpec, 'Leyline of Abundance': ['Enchantment', '', undefined, 4, '{2}{G}{G}'] as CardSpec,
    'Nyxbloom Ancient': ['Enchantment Creature — Elemental', '', ['5', '5'], 7, '{4}{G}{G}{G}'] as CardSpec, 'Tyvar the Bellicose': ['Legendary Creature — Elf Warrior', '', ['5', '4'], 4, '{2}{B}{G}'] as CardSpec,
  };
  const tap = (...others: string[]) => {
    const g = table(CARDS, [['Dork', 'Tyvar the Bellicose', ...others], []], ['Tyvar the Bellicose', ...others]).put(0, 'Dork', 'Tyvar the Bellicose', ...others).act({ kind: 'start' });
    const dork = g.field('Dork')[0];
    g.act({ kind: 'activate', seat: 0, iid: dork, index: 0 });
    const pool = g.snap.pool?.['0']?.G ?? 0;
    settle(g);
    return [pool, g.t.cards[dork].counters['+1/+1'] ?? 0];
  };
  it('mana another permanent\'s triggered mana ability adds is that permanent\'s', () => expect(tap('Leyline of Abundance')).toEqual([2, 1]));
  it('mana multiplied by a replacement effect is the creature\'s own (106.12b)', () => expect(tap('Nyxbloom Ancient')).toEqual([3, 3]));
  it('a creature whose mana\'s colour waits for the cost it pays has produced it all the same', () => {
    const cards = { ...CARDS, Bird: ['Creature — Bird', '{T}: Add one mana of any color.', ['0', '1'], 1, '{G}'] as CardSpec };
    const g = table(cards, [['Bird', 'Tyvar the Bellicose', 'Elf'], []], ['Tyvar the Bellicose']).put(0, 'Bird', 'Tyvar the Bellicose').act({ kind: 'start' });
    const bird = g.field('Bird')[0];
    settle(g.act({ kind: 'cast', seat: 0, iid: g.hand('Elf'), pay: { sources: [{ iid: bird, index: 0 }] } }));
    expect(names(g, 0, 'battlefield')).toContain('Elf');
    expect(g.t.cards[bird].counters['+1/+1']).toBe(1);
  });
});

describe('P2-07: "if mana from a Treasure was spent to cast it" is known (603.4, 601.2h)', () => {
  const CARDS = { ...BASE, Coin: ['Artifact — Treasure', '{T}, Sacrifice this artifact: Add one mana of any color.', undefined, 0] as CardSpec, Lab: ['Enchantment', '', undefined, 2, '{1}{R}'] as CardSpec };
  const lab = [{ kind: 'triggered', event: { on: 'cast', what: { quantifier: 'a', noun: 'spell' }, who: 'you' }, condition: { kind: 'mana_spent_from', what: { quantifier: 'a', subtypes: ['Treasure'] } }, effects: [{ kind: 'gain_life', who: 'you', amount: 5 }] }] as Ability[];
  const setup = () => table(CARDS, [['Lab', 'Coin', 'Forest', 'Forest', 'Bear'], []], [], { Lab: lab }).put(0, 'Lab', 'Coin', 'Forest', 'Forest').act({ kind: 'start' });
  const cast = (g: LiveTable, from: string[]) => settle(g.act({ kind: 'cast', seat: 0, iid: g.hand('Bear'), pay: { sources: from.map((iid) => ({ iid, index: 0, color: 'G' as const })) } }));

  it('lands only: no trigger and no question', () => {
    const g = setup();
    cast(g, g.field('Forest'));
    expect(asked).toEqual([]);
    expect(g.t.players[0].life).toBe(40);
  });
  it('a Treasure among them: it triggers without a question', () => {
    const g = setup();
    cast(g, [g.field('Forest')[0], g.field('Coin')[0]]);
    expect(asked).toEqual([]);
    expect(g.t.players[0].life).toBe(45);
  });
  it('paid by hand: only the player knows, asked in plain words', () => {
    const g = setup();
    settle(g.act({ kind: 'cast', seat: 0, iid: g.hand('Bear'), pay: { self: true } }));
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain('mana from a Treasure was spent to cast it');
    expect(conditionWords(lab[0].kind === 'triggered' ? lab[0].condition! : 'x' as never)).toBe('mana from a Treasure was spent to cast it');
    expect(conditionEs({ kind: 'mana_spent_from', what: { quantifier: 'a', subtypes: ['Treasure'] } })).toMatch(/^se gastó maná de un .*Treasure para lanzarlo$/);
  });
});

describe('"if a card would be put into your graveyard this turn, exile it instead" (614.1a, 614.6)', () => {
  const CARDS = { ...BASE, Seal: ['Sorcery', '', undefined, 1, '{B}'] as CardSpec, Zap: ['Instant', '', undefined, 1, '{G}'] as CardSpec };
  const sealed = () => {
    const g = table(CARDS, [['Seal', 'Zap', 'Bear', 'Forest'], ['Bear']], [], {
      Seal: [{ kind: 'spell', effects: [{ kind: 'exile_not_graveyard', what: { quantifier: 'a', noun: 'card', owner: 'you' }, duration: 'end_of_turn' }] } as Ability],
      Zap: [{ kind: 'spell', effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] } as Ability],
    }).put(0, 'Bear').put(1, 'Bear').act({ kind: 'start' });
    return settle(g.act({ kind: 'cast', seat: 0, iid: g.hand('Seal'), pay: { self: true } }));
  };

  it('a creature that dies, a spell that resolves, a card discarded: yours only, and this turn only', () => {
    const g = sealed();
    settle(dies(g, 0, g.field('Bear')[0]));
    settle(dies(g, 1, g.field('Bear', 1)[0]));
    settle(g.act({ kind: 'cast', seat: 0, iid: g.hand('Zap'), pay: { self: true } }));
    expect(names(g, 0, 'graveyard').filter((n) => n !== 'Seal')).toEqual([]);
    expect(names(g, 0, 'exile')).toEqual(expect.arrayContaining(['Bear', 'Zap']));
    expect(names(g, 1, 'graveyard')).toEqual(['Bear']);
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' } as never);
    settle(g);
    by(g, 0, { type: 'move', seat: 0, iids: [g.hand('Forest')], to: 'graveyard' });
    expect(names(g, 0, 'graveyard')).toContain('Forest');
  });

  it('the council\'s record of the Room door that says it has nothing left by hand', () => {
    const cellar = Object.values(RECORDS).find((r) => r.faces.some((f) => f.name === 'Forgotten Cellar'))!;
    expect(JSON.stringify(cellar.faces)).not.toContain('unparsed');
  });
});
