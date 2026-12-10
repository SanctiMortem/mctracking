/**
 * Rules council, block B11a (707 copying, 708 face-down, 709 split cards and Rooms, 712 double-faced
 * cards): what the section check found, each pinned on the phone path with made-up cards.
 */
import { cast, chars, type CardSpec, life, names, notes, printed, settle, setup, table, type LiveTable, type Q } from './liveZonesKit';

const first = (q: Q): unknown => (q.kind === 'choose_objects' ? q.among.slice(0, Math.max(1, q.min)) : q.kind === 'choose_modes' ? ['0'] : q.kind === 'order_items' ? q.items.map((i) => i.id) : q.kind === 'choose_option' ? 0 : true);
const face = (name: string, typeLine: string, more: object = {}) => ({ name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, ...more });
const sorted = (xs: string[] | undefined) => [...(xs ?? [])].sort().join('');

describe('709.3b / 709.4d: a split spell is only the half being cast; fused, it is both', () => {
  const CARDS: Record<string, CardSpec> = {
    'Rend // Mend': ['Instant // Instant', 'You gain 1 life.\nFuse\n//\nYou gain 1 life.\nFuse', undefined, 3, '{1}{R} // {W}'],
    Watcher: ['Enchantment', 'Whenever you cast a red spell, each opponent loses 2 life.\nWhenever you cast a white spell, each opponent loses 10 life.\nWhenever you cast a spell with mana value 3 or greater, each opponent loses 5 life.'],
  };
  const game = (half: 0 | 1 | 'fuse') => {
    const g = table(CARDS, [['Rend // Mend', 'Watcher'], []], {});
    printed(g, 'Rend // Mend', { colors: ['R', 'W'] });
    g.put(0, 'Watcher');
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Rend // Mend'), info: { half } as never, pay: { self: true } });
    settle(g, first);
    return g;
  };

  it('the red half is a red spell with its own mana value: only the red trigger', () => {
    expect(life(game(0))[1]).toBe(38);
  });
  it('the white half is a white spell: only the white trigger', () => {
    expect(life(game(1))[1]).toBe(30);
  });
  it('fused it is red and white with the combined mana value: all three, once each', () => {
    expect(life(game('fuse'))[1]).toBe(40 - 2 - 10 - 5);
  });
});

describe('709.5: a Room is only its unlocked doors', () => {
  const CARDS: Record<string, CardSpec> = {
    'Attic // Cellar': ['Enchantment — Room // Enchantment — Room', 'When you unlock this door, you gain 1 life.\n//\nWhen you unlock this door, you gain 1 life.', undefined, 6, '{1}{W} // {3}{U}'],
    Blink: ['Instant', 'Exile target permanent you control, then return it to the battlefield under its owner\'s control.'],
  };

  it('one door: that half\'s name, mana value and colour; both: both; neither: none', () => {
    const g = table(CARDS, [['Attic // Cellar', 'Blink']], {});
    printed(g, 'Attic // Cellar', { colors: ['W', 'U'] });
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Attic // Cellar'), info: { half: 0 } as never, pay: { self: true } });
    settle(g, first);
    const room = g.field('Attic // Cellar')[0];
    expect(chars(g, room)).toMatchObject({ name: 'Attic', manaValue: 2, colors: ['W'] });
    g.act({ kind: 'unlock', seat: 0, iid: room, door: 1, pay: { self: true } } as never);
    settle(g, first);
    expect(chars(g, room)).toMatchObject({ name: 'Attic // Cellar', manaValue: 6 });
    expect(sorted(chars(g, room)!.colors)).toBe('UW');
    cast(g, 'Blink', 0, [room]);
    settle(g, first);
    const back = g.field('Attic // Cellar')[0];
    expect(chars(g, back)).toMatchObject({ name: '', manaValue: 0, colors: [] });
    expect(chars(g, back)!.typeLine).toBe('Enchantment — Room');
  });
});

describe('712.6: a back face that is up has its own colours, a modal one its own mana value', () => {
  const CARDS: Record<string, CardSpec> = {
    Mimic: ['Creature — Shapeshifter', '', ['2', '2'], 3, '{2}{U}'],
    Idol: ['Creature — God', '', ['1', '4'], 3, '{1}{G}{G}'],
    Wolfman: ['Creature — Human', 'Daybound', ['2', '2'], 4, '{2}{R}{R}'],
    Warden: ['Legendary Creature — God', 'When this dies, return it to the battlefield tapped and transformed under its owner\'s control.', ['6', '6'], 6, '{4}{W}{W}'],
  };
  const dfc = (g: LiveTable) => {
    printed(g, 'Mimic', { colors: ['U'], faces: [face('Mimic', 'Creature — Shapeshifter', { manaCost: '{2}{U}', colors: ['U'] }), face('Mimic Shore', 'Land', { manaCost: '', colors: [] })] });
    printed(g, 'Idol', { colors: ['G'], faces: [face('Idol', 'Creature — God', { manaCost: '{1}{G}{G}', power: '1', toughness: '4' }), face('Rainbow Road', 'Legendary Enchantment', { manaCost: '{W}{U}{B}{R}{G}' })] });
    printed(g, 'Wolfman', { colors: ['R'], faces: [face('Wolfman', 'Creature — Human', { manaCost: '{2}{R}{R}', power: '2', toughness: '2', oracleText: 'Daybound' }), face('Wolfbeast', 'Creature — Wolf', { power: '5', toughness: '5', colors: ['R', 'G'], oracleText: 'Nightbound' })] });
    printed(g, 'Warden', { colors: ['W'], faces: [face('Warden', 'Legendary Creature — God', { manaCost: '{4}{W}{W}', power: '6', toughness: '6', oracleText: 'transformed' }), face('Temple', 'Land', { oracleText: 'transform' })] });
    return g;
  };

  it('a modal land face is colourless with mana value 0; a modal spell face has its own cost', () => {
    const g = dfc(table(CARDS, [['Mimic', 'Idol']], {}));
    g.put(0, 'Mimic', 'Idol');
    const [mimic, idol] = [g.field('Mimic')[0], g.field('Idol')[0]];
    setup(g, { type: 'transform', seat: 0, iid: mimic }, { type: 'transform', seat: 0, iid: idol });
    g.act({ kind: 'start' });
    expect(chars(g, mimic)).toMatchObject({ name: 'Mimic Shore', manaValue: 0, colors: [] });
    expect(chars(g, idol)).toMatchObject({ name: 'Rainbow Road', manaValue: 5 });
    expect(sorted(chars(g, idol)!.colors)).toBe('BGRUW');
  });

  it('a transforming back face: its own colours (indicator, or none for a land), the front\'s mana value', () => {
    const g = dfc(table(CARDS, [['Wolfman', 'Warden']], {}));
    g.put(0, 'Wolfman', 'Warden');
    const [wolf, warden] = [g.field('Wolfman')[0], g.field('Warden')[0]];
    setup(g, { type: 'transform', seat: 0, iid: wolf }, { type: 'transform', seat: 0, iid: warden });
    g.act({ kind: 'start' });
    expect(chars(g, wolf)).toMatchObject({ name: 'Wolfbeast', manaValue: 4 });
    expect(sorted(chars(g, wolf)!.colors)).toBe('GR');
    expect(chars(g, warden)).toMatchObject({ name: 'Temple', manaValue: 6, colors: [] });
  });
});

void names; void notes;
