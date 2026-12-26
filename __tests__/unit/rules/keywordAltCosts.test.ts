/**
 * Keywords that are other ways of casting (118.9): flashback (702.34), retrace (702.81), aftermath
 * (702.127), warp (702.185), impending (702.176), cleave (702.148), madness (702.35), disturb (702.146).
 * Each is cast from the phone the way the card menu does it (`info.alt`), and the card ends where the rule says.
 */
import type { CardDef } from '@/game';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { withKeywordAbilities } from '@/rules/engine/catalog';
import { altCosts } from '@/rules/engine/altCosts';
import { spellCost } from '@/rules/engine/costs';
import { LiveTable, type CardSpec } from './liveTable';
import { chars, names, passUntil, resolveStack } from './keywordHelpers';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  'Bears': ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  'Second Wind': ['Sorcery', 'You gain 4 life.\nFlashback {3}{W}', undefined, 2, '{1}{W}'],
  'No': ['Instant', 'Counter target spell.', undefined, 2, '{U}{U}'],
  'Wild Recall': ['Sorcery', 'You gain 2 life.\nRetrace', undefined, 1, '{G}'],
  'Star Herder': ['Creature — Angel', 'Flying\nWarp {1}{W}', ['3', '2'], 5, '{3}{W}{W}'],
  'Tide Overlord': ['Enchantment Creature — Avatar Horror', 'Impending 4—{1}{U}{U}\nFlying', ['5', '3'], 5, '{3}{U}{U}'],
  'Unearth Truth': ['Sorcery', '', undefined, 1, '{G}'],
  'Hot Temper': ['Instant', 'Hot Temper deals 3 damage to any target.\nMadness {R}', undefined, 3, '{1}{R}{R}'],
  'Rummage': ['Sorcery', 'Discard a card.', undefined, 1, '{R}'],
  'Far Sight': ['Sorcery', 'Foretell {1}{U}', undefined, 5, '{3}{U}{U}'],
};
const TRUTH = withKeywordAbilities({ oracleId: 'Unearth Truth', name: 'Unearth Truth', source: 'council', version: 1, schema: 1, faces: [{ name: 'Unearth Truth', abilities: [
  { kind: 'keyword', name: 'cleave', param: '{1}{B}{B}{G}' },
  { kind: 'spell', effects: [{ kind: 'if', condition: { kind: 'cleave_paid' }, then: [{ kind: 'gain_life', who: 'you', amount: 10 }], else: [{ kind: 'gain_life', who: 'you', amount: 1 }] }] },
] }] } as unknown as CardBehaviour);
/** What the pay sheet charges for casting it that way. */
const costOf = (g: LiveTable, iid: string, alt: string) => {
  const view = { table: g.t, overlay: g.snap.overlay };
  return spellCost(view, g.behaviourOf, 0, iid, 0, altCosts(view, g.behaviourOf, 0, iid).find((a) => a.alt === alt))?.total;
};
// "Foretell {1}{U}. Draw a card. If this spell was foretold, draw two cards instead."
const FAR_SIGHT = withKeywordAbilities({ oracleId: 'Far Sight', name: 'Far Sight', source: 'council', version: 1, schema: 1, faces: [{ name: 'Far Sight', abilities: [
  { kind: 'keyword', name: 'foretell', param: '{1}{U}' },
  { kind: 'spell', effects: [{ kind: 'if', condition: { kind: 'foretold' }, then: [{ kind: 'gain_life', who: 'you', amount: 7 }], else: [{ kind: 'gain_life', who: 'you', amount: 1 }] }] },
] }] } as unknown as CardBehaviour);
const alts = (g: LiveTable, iid: string, seat = 0) => altCosts({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf, seat, iid).map((a) => a.alt);

describe('keywords that are other ways to cast', () => {
  it('flashback (702.34a): cast from the graveyard for its flashback cost, exiled as it resolves', () => {
    const g = new LiveTable(CARDS, [['Second Wind']]).act({ kind: 'start' });
    expect(alts(g, g.hand('Second Wind'))).toEqual([]);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Second Wind'), pay: { self: true } });
    resolveStack(g);
    expect(names(g, 'graveyard')).toEqual(['Second Wind']);
    const card = g.find(0, 'Second Wind', 'graveyard');
    expect(alts(g, card)).toEqual(['flashback']);
    expect(costOf(g, card, 'flashback')).toBe(4);
    g.act({ kind: 'cast', seat: 0, iid: card, info: { alt: 'flashback' }, pay: { self: true } });
    expect(g.snap.stack.items[0].cast).toMatchObject({ alt: 'flashback', from: 'graveyard' });
    resolveStack(g);
    expect(g.t.players[0].life).toBe(48);
    expect(names(g, 'graveyard')).toEqual([]);
    expect(names(g, 'exile')).toEqual(['Second Wind']);
  });

  it('a countered flashback spell is exiled too', () => {
    const g = new LiveTable(CARDS, [['Second Wind'], ['No']]).act({ kind: 'start' });
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.hand('Second Wind')], to: 'graveyard' }] });
    g.act({ kind: 'cast', seat: 0, iid: g.find(0, 'Second Wind', 'graveyard'), info: { alt: 'flashback' }, pay: { self: true } });
    g.act({ kind: 'pass', seat: 0 });
    g.act({ kind: 'cast', seat: 1, iid: g.hand('No', 1), targets: { t0: [{ stackId: g.snap.stack.items[0].id }] }, pay: { self: true } });
    resolveStack(g);
    expect(g.t.players[0].life).toBe(40);
    expect(names(g, 'exile')).toEqual(['Second Wind']);
    expect(names(g, 'graveyard')).toEqual([]);
  });

  it('retrace (702.81a): cast from the graveyard by also discarding a land card; it goes back to the graveyard', () => {
    const g = new LiveTable(CARDS, [['Wild Recall', 'Forest', 'Bears']]).act({ kind: 'start' });
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.hand('Wild Recall')], to: 'graveyard' }] });
    const card = g.find(0, 'Wild Recall', 'graveyard');
    expect(alts(g, card)).toEqual(['retrace']);
    g.act({ kind: 'cast', seat: 0, iid: card, info: { alt: 'retrace' }, pay: { self: true } });
    // One land in hand: it is the one discarded (the Bear can't pay for it).
    expect(names(g, 'graveyard').sort()).toEqual(['Forest', 'Wild Recall']);
    expect(names(g, 'hand')).toEqual(['Bears']);
    resolveStack(g);
    expect(g.t.players[0].life).toBe(42);
    expect(names(g, 'graveyard').sort()).toEqual(['Forest', 'Wild Recall']);
    // With no land card in hand it can't be retraced.
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.find(0, 'Wild Recall', 'graveyard'), info: { alt: 'retrace' }, pay: { self: true } })).toMatch(/not enough cards to discard/);
  });

  it('warp (702.185a): cast for the warp cost, exiled at the beginning of the next end step', () => {
    const g = new LiveTable(CARDS, [['Star Herder']]).act({ kind: 'start' });
    expect(costOf(g, g.hand('Star Herder'), 'warp')).toBe(2);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Star Herder'), info: { alt: 'warp' }, pay: { self: true } });
    expect(g.snap.stack.items[0].cast).toMatchObject({ alt: 'warp' });
    resolveStack(g);
    expect(g.field('Star Herder')).toHaveLength(1);
    passUntil(g, 'end');
    resolveStack(g);
    expect(g.field('Star Herder')).toHaveLength(0);
    expect(names(g, 'exile')).toEqual(['Star Herder']);
    // Cast normally, it stays.
    const h = new LiveTable(CARDS, [['Star Herder']]).act({ kind: 'start' });
    h.act({ kind: 'cast', seat: 0, iid: h.hand('Star Herder'), pay: { self: true } });
    resolveStack(h);
    h.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    expect(h.field('Star Herder')).toHaveLength(1);
  });

  it('impending 4 (702.176a): enters with four time counters, not a creature until they are gone; one comes off each end step', () => {
    const g = new LiveTable(CARDS, [['Tide Overlord']]).act({ kind: 'start' });
    expect(costOf(g, g.hand('Tide Overlord'), 'impending')).toBe(3);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Tide Overlord'), info: { alt: 'impending' }, pay: { self: true } });
    resolveStack(g);
    const lord = g.field('Tide Overlord')[0];
    expect(g.t.cards[lord].counters.time).toBe(4);
    expect(chars(g, lord)?.typeLine).toBe('Enchantment'); // 205.1a: not a creature, so no creature types (judges layers-06)
    passUntil(g, 'end');
    resolveStack(g);
    expect(g.t.cards[lord].counters.time).toBe(3);
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'counter', seat: 0, iid: lord, kind: 'time', delta: -3 }] });
    expect(chars(g, lord)?.typeLine).toMatch(/Enchantment Creature/);
    // Cast for its mana cost it is a creature at once, with no counters.
    const h = new LiveTable(CARDS, [['Tide Overlord']]).act({ kind: 'start' });
    h.act({ kind: 'cast', seat: 0, iid: h.hand('Tide Overlord'), pay: { self: true } });
    resolveStack(h);
    expect(h.t.cards[h.field('Tide Overlord')[0]].counters.time ?? 0).toBe(0);
    expect(chars(h, h.field('Tide Overlord')[0])?.typeLine).toMatch(/Creature/);
  });

  it('cleave (702.148a): the spell knows whether its cleave cost was paid', () => {
    const g = new LiveTable(CARDS, [['Unearth Truth', 'Unearth Truth']], { 'Unearth Truth': TRUTH }).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Unearth Truth'), pay: { self: true } });
    resolveStack(g);
    expect(g.t.players[0].life).toBe(41);
    expect(costOf(g, g.hand('Unearth Truth'), 'cleave')).toBe(4);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Unearth Truth'), info: { alt: 'cleave' }, pay: { self: true } });
    resolveStack(g);
    expect(g.t.players[0].life).toBe(51);
  });

  it('madness (702.35a): discarded, its owner may cast it for the madness cost; declined, it goes to the graveyard', () => {
    /** Cast the discard spell and play on until the madness question. */
    const toMadness = () => {
      const t = new LiveTable(CARDS, [['Hot Temper', 'Rummage'], ['Forest']]).act({ kind: 'start' });
      t.act({ kind: 'cast', seat: 0, iid: t.hand('Rummage'), pay: { self: true } });
      t.t = { ...t.t, rules: { ...t.snap, pool: { 0: { R: 1 } } } as never };
      for (let i = 0; i < 8 && t.question?.kind !== 'pay'; i++) {
        if (t.question?.kind === 'choose_objects') t.act({ kind: 'answer', seat: 0, answer: [t.hand('Hot Temper')] });
        else t.act({ kind: 'pass', seat: t.snap.stack.priority! });
      }
      return t;
    };
    const g = toMadness();
    expect(g.question).toMatchObject({ kind: 'pay', seat: 0 });
    expect(names(g, 'exile')).toEqual(['Hot Temper']);
    g.act({ kind: 'answer', seat: 0, answer: true });
    expect(g.snap.pool?.['0']?.R ?? 0).toBe(0);
    // It is a spell now: choose its target and let it resolve.
    if (g.question?.kind === 'choose_objects') g.act({ kind: 'answer', seat: 0, answer: ['p1'] });
    expect(g.stackNames()).toContain('Hot Temper');
    expect(g.snap.stack.items.find((i) => i.source.name === 'Hot Temper')?.cast).toMatchObject({ alt: 'madness' });
    resolveStack(g);
    expect(g.t.players[1].life).toBe(37);
    expect(names(g, 'graveyard').sort()).toEqual(['Hot Temper', 'Rummage']);

    const h = toMadness();
    h.act({ kind: 'answer', seat: 0, answer: false });
    resolveStack(h);
    expect(h.t.players[1].life).toBe(40);
    expect(h.snap.stack.items).toHaveLength(0);
    expect(names(h, 'graveyard').sort()).toEqual(['Hot Temper', 'Rummage']);
  });
});

describe('foretell (702.143)', () => {
  it('pay {2} to exile it face down on your turn (no stack); cast it later for the foretell cost, and it knows it was foretold', () => {
    const g = new LiveTable(CARDS, [['Far Sight'], ['Forest']], { 'Far Sight': FAR_SIGHT }).act({ kind: 'start' });
    const idx = FAR_SIGHT.faces[0].abilities.findIndex((a) => a.kind === 'activated' && a.keyword === 'foretell');
    g.act({ kind: 'activate', seat: 0, iid: g.hand('Far Sight'), index: idx, pay: { self: true } });
    expect(g.snap.stack.items).toHaveLength(0);
    const card = g.t.players[0].zones.exile[0];
    expect(g.t.cards[card].faceDown).toBe(true);
    // Nobody else is told which card it is.
    expect(g.snap.notes.join(' ')).not.toMatch(/Far Sight/);
    expect(g.snap.notes.join(' ')).toMatch(/foretold a card/);
    // 702.143a: only after the turn it was foretold has ended (rules council B13c-05).
    expect(alts(g, card)).toEqual([]);
    for (let i = 0; i < 80 && !(g.t.turn === 3 && g.t.step === 'main1'); i++) {
      if (g.snap.pending) g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: (g.question!.kind === 'choose_objects' ? [] : true) as never });
      else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? g.t.activeSeat });
    }
    expect(alts(g, card)).toEqual(['foretell']);
    expect(costOf(g, card, 'foretell')).toBe(2);
    g.act({ kind: 'cast', seat: 0, iid: card, info: { alt: 'foretell' }, pay: { self: true } });
    expect(g.t.cards[card].faceDown).toBe(false);
    expect(g.snap.stack.items[0].cast).toMatchObject({ alt: 'foretell', from: 'exile' });
    resolveStack(g);
    expect(g.t.players[0].life).toBe(47);
    expect(names(g, 'graveyard')).toEqual(['Far Sight']);
  });

  it('not on another player\'s turn', () => {
    const g = new LiveTable(CARDS, [['Forest'], ['Far Sight']], { 'Far Sight': FAR_SIGHT }).act({ kind: 'start' });
    const idx = FAR_SIGHT.faces[0].abilities.findIndex((a) => a.kind === 'activated' && a.keyword === 'foretell');
    g.act({ kind: 'pass', seat: 0 });
    expect(g.snap.stack.priority).toBe(1);
    expect(g.refusal({ kind: 'activate', seat: 1, iid: g.hand('Far Sight', 1), index: idx, pay: { self: true } })).toMatch(/only during your own turn/);
  });
});

describe('aftermath and disturb (two-faced cards)', () => {
  const def = (over: Partial<CardDef> & { id: string; name: string }): CardDef => ({ typeLine: '', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: null, toughness: null, ...over });
  /** A LiveTable whose first card is replaced by a hand-built definition (split and double-faced cards). */
  function tableWith(d: CardDef, extra: string[] = []) {
    const g = new LiveTable({ ...CARDS, [d.name]: [d.typeLine ?? '', d.oracleText ?? '', undefined, d.manaValue ?? 0, d.manaCost ?? ''] }, [[d.name, ...extra]]);
    g.t = { ...g.t, defs: { ...g.t.defs, [d.name]: { ...d, id: d.name } } };
    g.start = g.t;
    return g;
  }

  it('aftermath (702.127): the second half is cast only from the graveyard, and exiled afterwards', () => {
    const d = def({ id: 'Rise // Fall', name: 'Rise // Fall', typeLine: 'Sorcery // Sorcery', manaCost: '{1}{W} // {2}{B}', manaValue: 5,
      oracleText: 'You gain 2 life.\n//\nAftermath\nEach opponent loses 3 life.' });
    const g = tableWith(d);
    g.behaviours[d.name] = (jest.requireActual('@/rules/engine/catalog') as typeof import('@/rules/engine/catalog')).behaviourFor({ ...d, id: d.name }, {});
    g.act({ kind: 'start' });
    const card = g.hand(d.name);
    // From the hand the aftermath half is refused; the first half resolves and goes to the graveyard.
    expect(g.refusal({ kind: 'cast', seat: 0, iid: card, info: { half: 1 }, pay: { self: true } })).toMatch(/only from your graveyard/);
    g.act({ kind: 'cast', seat: 0, iid: card, info: { half: 0 }, pay: { self: true } });
    resolveStack(g);
    expect(g.t.players[0].life).toBe(42);
    expect(names(g, 'graveyard')).toEqual([d.name]);
    g.act({ kind: 'cast', seat: 0, iid: g.find(0, d.name, 'graveyard'), info: { half: 1 }, pay: { self: true } });
    expect(g.snap.stack.items[0].cast).toMatchObject({ alt: 'aftermath', from: 'graveyard' });
    resolveStack(g);
    expect(g.snap.overlay.goldfish?.life).toBe(37);
    expect(names(g, 'exile')).toEqual([d.name]);
  });

  it('disturb (702.146a): cast from the graveyard for the disturb cost, it enters transformed', () => {
    const d = def({ id: 'Faithful Shade', name: 'Faithful Shade', typeLine: 'Creature — Human Cleric', manaCost: '{1}{W}', manaValue: 2, power: '2', toughness: '2', oracleText: 'Disturb {2}{W}',
      faces: [
        { name: 'Faithful Shade', typeLine: 'Creature — Human Cleric', oracleText: 'Disturb {2}{W}', power: '2', toughness: '2', manaCost: '{1}{W}', imageNormal: null, imageSmall: null },
        { name: 'Restless Shade', typeLine: 'Creature — Spirit Cleric', oracleText: 'Flying', power: '3', toughness: '1', manaCost: null, imageNormal: null, imageSmall: null },
      ] as unknown as CardDef['faces'] });
    const g = tableWith(d);
    g.behaviours[d.name] = (jest.requireActual('@/rules/engine/catalog') as typeof import('@/rules/engine/catalog')).behaviourFor({ ...d, id: d.name }, {});
    g.act({ kind: 'start' });
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.hand(d.name)], to: 'graveyard' }] });
    const card = g.find(0, d.name, 'graveyard');
    expect(alts(g, card)).toEqual(['disturb']);
    expect(costOf(g, card, 'disturb')).toBe(3);
    g.act({ kind: 'cast', seat: 0, iid: card, info: { alt: 'disturb' }, pay: { self: true } });
    resolveStack(g);
    const shade = g.t.players[0].zones.battlefield[0];
    expect(g.t.cards[shade].faceIndex).toBe(1);
    expect(chars(g, shade)?.keywords).toContain('flying');
    expect(chars(g, shade)?.typeLine).toMatch(/Spirit/);
  });

  it('disturb with an Aura on the back: it is cast targeting what it will enchant, and enters attached', () => {
    const d = def({ id: 'Loyal Ghost', name: 'Loyal Ghost', typeLine: 'Creature — Human', manaCost: '{W}', manaValue: 1, power: '1', toughness: '1', oracleText: 'Disturb {1}{W}',
      faces: [
        { name: 'Loyal Ghost', typeLine: 'Creature — Human', oracleText: 'Disturb {1}{W}', imageNormal: null, imageSmall: null },
        { name: 'Ghostly Grip', typeLine: 'Enchantment — Aura', oracleText: 'Enchant creature\nEnchanted creature gets +2/+2.', imageNormal: null, imageSmall: null },
      ] });
    const g = tableWith(d, ['Bears']);
    g.behaviours[d.name] = (jest.requireActual('@/rules/engine/catalog') as typeof import('@/rules/engine/catalog')).behaviourFor({ ...d, id: d.name }, {});
    g.put(0, 'Bears').act({ kind: 'start' });
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.hand(d.name)], to: 'graveyard' }] });
    const bears = g.field('Bears')[0];
    g.act({ kind: 'cast', seat: 0, iid: g.find(0, d.name, 'graveyard'), info: { alt: 'disturb' }, pay: { self: true } });
    if (g.question?.kind === 'choose_objects') g.act({ kind: 'answer', seat: 0, answer: [bears] });
    resolveStack(g);
    const aura = g.t.players[0].zones.battlefield.find((i) => i !== bears)!;
    expect(g.t.cards[aura].faceIndex).toBe(1);
    expect(g.t.cards[aura].attachedTo).toBe(bears);
    expect(chars(g, bears)?.power).toBe(4);
  });
});
