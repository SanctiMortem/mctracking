/**
 * Rules council, block B03 (parts of a card 200-213, card types 300-315): what the review found
 * wrong, pinned on the phone path with made-up cards.
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { halfManaValue } from '@/rules/engine/halves';
import { cast, type CardSpec, kw, life, names, notes, offered, picking, printed, rec, settle, setup, table, type LiveTable } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  'Tree Hut': ['Land Creature — Forest Dryad', '', ['1', '1']],
  'Iron Yard': ['Artifact Land', '{T}: Add {C}.'],
  'Vine Coat': ['Enchantment — Aura', 'Enchant creature\nEnchanted creature gets +2/+0.', undefined, 1, '{G}'],
  'Dig Up': ['Sorcery', 'Return target permanent card from your graveyard to the battlefield.', undefined, 1, '{W}'],
  Unpack: ['Sorcery', 'You may put an enchantment card from your hand onto the battlefield.', undefined, 1, '{W}'],
  Warden: ['Creature — Human Knight', 'Protection from green', ['2', '2'], 2],
  'Shy One': ['Creature — Elf', 'Hexproof', ['1', '1'], 1],
  Watcher: ['Enchantment', 'Whenever another enchantment you control enters, you gain 3 life.', undefined, 2],
  'New Face': ['Enchantment — Aura', '', undefined, 1, '{U}'],
  King: ['Legendary Creature — Human Noble', '', ['3', '3'], 3],
  Queen: ['Legendary Creature — Human Noble', '', ['3', '3'], 3],
  March: ['Enchantment', '', undefined, 3],
};
const RECORDS: Record<string, CardBehaviour> = {
  // An Aura that gives the creature it is on another name and takes its abilities.
  'New Face': rec('New Face', [kw('enchant', 'creature'), { kind: 'static', effect: { kind: 'animate', what: { quantifier: 'enchanted', types: ['creature'] }, setTypes: ['creature'], setSubtypes: ['Citizen'], power: 1, toughness: 1, loseAbilities: true, name: 'Plain Citizen', layer: '4' } } as never]),
  // "Each noncreature enchantment is a 2/2 creature in addition to its other types."
  March: rec('March', [{ kind: 'static', effect: { kind: 'animate', what: { quantifier: 'each', types: ['enchantment'], notTypes: ['creature'] }, addTypes: ['creature'], power: 2, toughness: 2, layer: '4' } } as never]),
};
const mk = (mine: string[], theirs: string[] = []) => printed(table(CARDS, [mine, theirs], RECORDS), 'Vine Coat', { colors: ['G'] });
const bin = (g: LiveTable, name: string) => setup(g, { type: 'move', seat: 0, iids: [g.hand(name)], to: 'graveyard' });
const toQuestion = (g: LiveTable) => { for (let i = 0; i < 12 && !g.snap.pending && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); return g; };

describe('B03-01: a land card is played, never cast (305.9, 300.2a)', () => {
  it('the cast action refuses a land, also one with another card type; playing it works', () => {
    const g = mk(['Tree Hut', 'Iron Yard', 'Forest']);
    g.act({ kind: 'start' });
    for (const n of ['Tree Hut', 'Iron Yard', 'Forest']) expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand(n), pay: { self: true } } as never)).toMatch(/is a land: play it, don't cast it \(305\.9\)/);
    expect(g.snap.stack.items).toHaveLength(0);
    g.act({ kind: 'play_land', seat: 0, iid: g.hand('Tree Hut') } as never);
    expect(names(g, 'battlefield')).toEqual(['Tree Hut']);
  });
});

describe('B03-02: an Aura put onto the battlefield without being cast (303.4f, 303.4g)', () => {
  it('offers what it can enchant: not a creature with protection from it, but one with hexproof; nothing is no answer', () => {
    const g = mk(['Dig Up', 'Vine Coat', 'Bear'], ['Warden', 'Shy One']);
    g.put(0, 'Bear').put(1, 'Warden', 'Shy One');
    bin(g, 'Vine Coat');
    g.act({ kind: 'start' });
    cast(g, 'Dig Up', 0, [g.find(0, 'Vine Coat', 'graveyard')]);
    toQuestion(g);
    expect(g.question?.text).toMatch(/303\.4f/);
    expect(offered(g).map((i) => g.t.defs[g.t.cards[i].defId].name).sort()).toEqual(['Bear', 'Shy One']);
    expect(g.question).toMatchObject({ kind: 'choose_objects', min: 1, max: 1 });
    expect((g.question as { none?: string }).none).toBeUndefined();
    settle(g, picking(g, 'Shy One'));
    const coat = g.field('Vine Coat')[0];
    expect(g.t.cards[coat].attachedTo).toBe(g.field('Shy One', 1)[0]);
  });

  it('with only a protected creature it stays in the graveyard and never enters (no enters trigger)', () => {
    const g = mk(['Dig Up', 'Vine Coat', 'Watcher'], ['Warden']);
    g.put(0, 'Watcher').put(1, 'Warden');
    bin(g, 'Vine Coat');
    g.act({ kind: 'start' });
    const before = life(g)[0];
    cast(g, 'Dig Up', 0, [g.find(0, 'Vine Coat', 'graveyard')]);
    settle(g, picking(g));
    expect(names(g, 'graveyard')).toContain('Vine Coat');
    expect(names(g, 'battlefield')).toEqual(['Watcher']);
    expect(life(g)[0]).toBe(before);
    expect(notes(g)).toMatch(/Vine Coat: there is nothing it can enchant, so it stays where it is instead of entering the battlefield \(303\.4g\)/);
  });

  it('from the hand with no creature anywhere it stays in the hand, and the note does not name it', () => {
    const g = mk(['Unpack', 'Vine Coat', 'Watcher']);
    g.put(0, 'Watcher');
    g.act({ kind: 'start' });
    const before = life(g)[0];
    cast(g, 'Unpack');
    settle(g, picking(g, 'Vine Coat'));
    expect(names(g, 'hand')).toEqual(['Vine Coat']);
    expect(life(g)[0]).toBe(before);
    expect(notes(g)).toMatch(/An Aura: there is nothing it can enchant.*\(303\.4g\)/);
    expect(notes(g)).not.toMatch(/Vine Coat: there is nothing/);
  });
});

describe('B03-04: the legend rule compares the names the permanents have now (201.2a, 704.5j)', () => {
  const attach = (g: LiveTable, aura: string, to: string) => setup(g, { type: 'attach', seat: 0, iid: aura, to });

  it('two different legends given the same name by an effect: keep one', () => {
    const g = mk(['King', 'Queen', 'New Face', 'New Face']);
    g.put(0, 'King', 'Queen', 'New Face');
    attach(g, g.field('New Face')[0], g.field('King')[0]);
    g.act({ kind: 'start' });
    cast(g, 'New Face', 0, [g.field('Queen')[0]]);
    toQuestion(g);
    expect(g.question?.text).toMatch(/legend rule \(704\.5j\).*Plain Citizen/);
    settle(g, picking(g, 'King'));
    expect(names(g, 'battlefield').sort()).toEqual(['King', 'New Face']);
    expect(names(g, 'graveyard').sort()).toEqual(['New Face', 'Queen']);
  });

  it('a renamed legend and a second card with its printed name do not share a name', () => {
    const g = mk(['King', 'King', 'New Face']);
    g.put(0, 'King', 'New Face');
    attach(g, g.field('New Face')[0], g.field('King')[0]);
    g.act({ kind: 'start' });
    cast(g, 'King');
    settle(g, () => { throw new Error('no question expected'); });
    expect(g.field('King')).toHaveLength(2);
  });
});

describe('B03-03: an Aura that is also a creature cannot enchant anything (303.4d, 704.5m)', () => {
  it('goes to its owner\'s graveyard when it becomes a creature', () => {
    const g = mk(['Vine Coat', 'Bear', 'March']);
    g.put(0, 'Bear', 'Vine Coat');
    setup(g, { type: 'attach', seat: 0, iid: g.field('Vine Coat')[0], to: g.field('Bear')[0] });
    g.act({ kind: 'start' });
    cast(g, 'March');
    settle(g, picking(g));
    expect(names(g, 'graveyard')).toEqual(['Vine Coat']);
    expect(names(g, 'battlefield').sort()).toEqual(['Bear', 'March']);
  });
});

describe('B03-07: a hybrid symbol counts its largest part in a mana value (202.3f)', () => {
  it('a two-generic hybrid symbol is 2, a two-colour one 1', () => {
    expect(halfManaValue('{2/B}{2/B}{2/B}')).toBe(6);
    expect(halfManaValue('{1}{W/U}{W/U}')).toBe(3);
    expect(halfManaValue('{1}{W/P}{W/P}')).toBe(3);
    expect(halfManaValue('{X}{2}{R}')).toBe(3);
  });
});
