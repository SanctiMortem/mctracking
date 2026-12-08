/**
 * Conditions and amounts at the live table (judge-sim R17): a condition the engine can't evaluate is
 * asked of the controller, never taken as true (603.4); the party (700.8), the turn's memory
 * ("times this ability has resolved this turn", opponents attacked), cards counted in a graveyard,
 * and "if it's a creature card" about a face-down card (the hidden card's real type, no name shown).
 * Made-up cards, records written in the engine's vocabulary.
 */
import type { Ability, CardBehaviour, Condition, Effect } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec } from './liveTable';

const record = (name: string, ...abilities: Ability[]): CardBehaviour => ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] }) as CardBehaviour;
const spell = (name: string, ...effects: Effect[]) => record(name, { kind: 'spell', effects });
const gain = (amount: Extract<Effect, { kind: 'gain_life' }>['amount']): Effect => ({ kind: 'gain_life', who: 'you', amount });
const iff = (condition: Condition, n = 5): Effect => ({ kind: 'if', condition, then: [gain(n)] });

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Cleric: ['Creature — Human Cleric', '', ['1', '1']],
  Rogue: ['Creature — Human Rogue', '', ['1', '1']],
  Warrior: ['Creature — Human Warrior', '', ['1', '1']],
  Wizard: ['Creature — Human Wizard', '', ['1', '1']],
  'Rogue Wizard': ['Creature — Human Rogue Wizard', '', ['1', '1']],
  Bear: ['Creature — Bear', '', ['2', '2']],
  Rite: ['Sorcery', ''],
  Shrine: ['Enchantment', ''],
  Idol: ['Artifact', ''],
};
const life = (g: LiveTable) => g.t.players[0].life;
const castAndResolve = (g: LiveTable, name: string) => { g.act({ kind: 'cast', seat: 0, iid: g.hand(name) }); if (!g.snap.pending) g.act({ kind: 'pass', seat: 0 }); return g; };

describe('the party (700.8)', () => {
  const RITE = spell('Rite', iff({ kind: 'full_party' }), gain({ ref: 'party_size' }));
  it('a Cleric and a Wizard are not a full party: the "if" does nothing and nobody is asked', () => {
    const g = new LiveTable(CARDS, [['Cleric', 'Wizard', 'Rite']], { Rite: RITE }).put(0, 'Cleric', 'Wizard').act({ kind: 'start' });
    castAndResolve(g, 'Rite');
    expect(g.question).toBeUndefined();
    expect(life(g)).toBe(42);
  });
  it('one of each is a full party; a Rogue Wizard fills whichever place is free', () => {
    const g = new LiveTable(CARDS, [['Cleric', 'Rogue', 'Warrior', 'Rogue Wizard', 'Rite']], { Rite: RITE }).put(0, 'Cleric', 'Rogue', 'Warrior', 'Rogue Wizard').act({ kind: 'start' });
    castAndResolve(g, 'Rite');
    expect(life(g)).toBe(40 + 5 + 4);
  });
});

describe('a condition the engine can\'t evaluate is asked, never assumed (603.4, R17)', () => {
  it('an "if" effect: the controller answers; "no" means it does nothing', () => {
    const g = new LiveTable(CARDS, [['Rite', 'Rite']], { Rite: spell('Rite', iff({ kind: 'suspected' })) }).act({ kind: 'start' });
    castAndResolve(g, 'Rite');
    expect(g.question).toMatchObject({ kind: 'may' });
    expect(g.question?.text).toMatch(/is it true that suspected/);
    g.act({ kind: 'answer', seat: 0, answer: false });
    expect(life(g)).toBe(40);
    castAndResolve(g, 'Rite');
    g.act({ kind: 'answer', seat: 0, answer: true });
    expect(life(g)).toBe(45);
  });

  it('an intervening "if" in words on a trigger: asked as it resolves', () => {
    const shrine = record('Shrine', { kind: 'triggered', event: { on: 'enters', what: { quantifier: 'a', types: ['creature'] } }, condition: { kind: 'text', text: 'the moon is full' }, effects: [gain(3)] });
    const g = new LiveTable(CARDS, [['Shrine', 'Bear', 'Bear']], { Shrine: shrine }).put(0, 'Shrine').act({ kind: 'start' });
    castAndResolve(g, 'Bear');
    g.act({ kind: 'pass', seat: 0 });
    expect(g.question?.text).toMatch(/is it true that the moon is full\? \(603\.4\)/);
    g.act({ kind: 'answer', seat: 0, answer: false });
    expect(life(g)).toBe(40);
    castAndResolve(g, 'Bear');
    g.act({ kind: 'pass', seat: 0 });
    g.act({ kind: 'answer', seat: 0, answer: true });
    expect(life(g)).toBe(43);
  });
});

describe('plain conditions left in words, and a trigger\'s own count', () => {
  it('"this is on the battlefield" is answered from the table, not asked', () => {
    const shrine = record('Shrine', { kind: 'triggered', event: { on: 'enters', what: { quantifier: 'a', types: ['creature'] } }, condition: 'this is on the battlefield', effects: [gain(3)] });
    const g = new LiveTable(CARDS, [['Shrine', 'Bear']], { Shrine: shrine }).put(0, 'Shrine').act({ kind: 'start' });
    castAndResolve(g, 'Bear');
    g.act({ kind: 'pass', seat: 0 });
    expect(g.question).toBeUndefined();
    expect(life(g)).toBe(43);
  });

  it('"for each card discarded this way" on a discard trigger is the number its event counted', () => {
    const shrine = record('Shrine', { kind: 'triggered', event: { on: 'discards', who: 'you', what: { quantifier: 'one_or_more', noun: 'card' } }, effects: [gain({ multiply: { ref: 'cards_discarded_this_way' }, by: 2 })] });
    const g = new LiveTable(CARDS, [['Shrine', 'Bear', 'Bear', 'Bear']], { Shrine: shrine }).put(0, 'Shrine').act({ kind: 'start' });
    const bears = g.t.players[0].zones.hand.filter((i) => g.t.defs[g.t.cards[i].defId].name === 'Bear');
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: bears, to: 'graveyard' }] });
    g.act({ kind: 'pass', seat: 0 });
    expect(life(g)).toBe(46);
  });
});

describe('amounts from the turn and from other zones', () => {
  it('"the number of times this ability has resolved this turn" counts this time too, and starts again next turn', () => {
    const idol = record('Idol', { kind: 'activated', costs: [], effects: [gain({ ref: 'times_resolved_this_turn' })], isManaAbility: false });
    const g = new LiveTable(CARDS, [['Idol']], { Idol: idol }).put(0, 'Idol').act({ kind: 'start' });
    const [iid] = g.field('Idol');
    g.act({ kind: 'activate', seat: 0, iid, index: 0 }).act({ kind: 'pass', seat: 0 });
    expect(life(g)).toBe(41);
    g.act({ kind: 'activate', seat: 0, iid, index: 0 }).act({ kind: 'pass', seat: 0 });
    expect(life(g)).toBe(43);
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    g.act({ kind: 'activate', seat: 0, iid, index: 0 }).act({ kind: 'pass', seat: 0 });
    expect(life(g)).toBe(44);
  });

  it('"creature cards in your graveyard" counts the graveyard, not the battlefield', () => {
    const rite = spell('Rite', gain({ countOf: { quantifier: 'a', types: ['creature'], noun: 'card', zone: 'graveyard', controller: 'you' } }));
    const g = new LiveTable(CARDS, [['Bear', 'Bear', 'Cleric', 'Rite']], { Rite: rite }).put(0, 'Bear', 'Bear', 'Cleric').act({ kind: 'start' });
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: g.field('Bear'), to: 'graveyard' }] });
    castAndResolve(g, 'Rite');
    expect(life(g)).toBe(42);
  });
});

describe('"if it\'s a creature card" about a face-down card (708.2, 701.40b)', () => {
  // "Tap target permanent. If it's a creature card, you gain 5 life."
  const RITE = spell('Rite', { kind: 'tap', what: { quantifier: 'target', noun: 'permanent' } }, iff({ kind: 'that_is', what: { quantifier: 'that', types: ['creature'], noun: 'card' } }));
  const down = (name: string) => {
    const g = new LiveTable(CARDS, [[name, 'Rite']], { Rite: RITE }).put(0, name).act({ kind: 'start' });
    const [iid] = g.field(name);
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'flip', seat: 0, iid, faceDown: true }] });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Rite') });
    if (g.question) g.act({ kind: 'answer', seat: 0, answer: [iid] });
    g.act({ kind: 'pass', seat: 0 });
    return g;
  };
  it('a face-down land is not a creature card (though face down it is a 2/2 creature)', () => {
    const g = down('Forest');
    expect(g.question).toBeUndefined();
    expect(life(g)).toBe(40);
  });
  it('a face-down creature card is; nothing shown names it', () => {
    const g = down('Bear');
    expect(life(g)).toBe(45);
    expect(g.snap.notes.join('\n')).not.toMatch(/Bear/);
  });
});
