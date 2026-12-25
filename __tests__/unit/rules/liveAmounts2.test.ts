/**
 * Amounts, "each player who did" and filters the vocabulary gained (docs/ENGINE_VOCAB_GAPS.md 2.4),
 * at the live table: the greatest number one player discarded, each player's own "did" for a later
 * loop, opponents for whom something holds, counters a player has, a computed "up to X", discarded
 * cards of a kind, the colours of a commander's identity, card types shared with exiled cards;
 * filters: same name, not named / different names, printed mana cost, kept permanents with a total
 * power, a card you didn't control, tokens created with this, face-up, attached with.
 * Made-up cards; records are given directly in the engine's vocabulary.
 */
import { apply } from '@/game';
import type { Ability, CardBehaviour, Effect } from '@/rules/behaviour/types';
import { validateFaces } from '@/rules/behaviour/validate';
import { spellCost } from '@/rules/engine/costs';
import { fitsObject, rememberTable } from '@/rules/engine/objects';
import { costTotal } from '@/rules/engine/mana';
import { LiveTable, type CardSpec } from './liveTable';

const rec = (name: string, abilities: Ability[]): CardBehaviour => {
  const b = { oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] } as CardBehaviour;
  const problems = validateFaces(b.faces);
  if (problems.length) throw new Error(`${name}: ${problems.join('; ')}`);
  return b;
};
const spell = (name: string, effects: Effect[]) => rec(name, [{ kind: 'spell', effects }]);
const gain = (amount: Extract<Effect, { kind: 'gain_life' }>['amount']): Effect => ({ kind: 'gain_life', who: 'you', amount });

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Ogre: ['Creature — Ogre', '', ['4', '4'], 4, '{3}{R}'],
  Elf: ['Creature — Elf Druid', '', ['1', '1'], 1, '{G}'],
  Chief: ['Legendary Creature — Human', '', ['3', '3'], 3, '{1}{G}{W}'],
  Relic: ['Artifact', '', undefined, 1, '{1}'],
  Bauble: ['Artifact', '', undefined, 0, '{0}'],
  Tome: ['Artifact', '', undefined, 3, '{3}'],
  Spell: ['Sorcery', ''],
  Trick: ['Instant', ''],
  Watcher: ['Enchantment', ''],
  Blade: ['Artifact — Equipment', 'Equip {1}'],
};

function settle(g: LiveTable, answer: (q: NonNullable<LiveTable['question']>) => unknown = () => true) {
  for (let i = 0; i < 60; i++) {
    const s = g.snap;
    if (s.pending) { g.act({ kind: 'answer', seat: s.pending.seat, answer: answer(g.question!) as never }); continue; }
    if (!s.stack.items.length) return g;
    g.act({ kind: 'pass', seat: s.stack.priority ?? 0 });
  }
  throw new Error('did not settle');
}
const cast = (g: LiveTable, name: string, seat = 0) => g.act({ kind: 'cast', seat, iid: g.hand(name, seat), pay: { self: true } });
const byHand = (g: LiveTable, ...events: Parameters<typeof apply>[1][]) => g.act({ kind: 'manual', seat: 0, events });
const life = (g: LiveTable, seat = 0) => g.t.players[seat].life;
const hand = (g: LiveTable, seat = 0) => g.t.players[seat].zones.hand.length;
const names = (g: LiveTable, zone: 'battlefield' | 'graveyard' | 'hand' | 'exile', seat = 0) => g.t.players[seat].zones[zone].map((i) => g.t.defs[g.t.cards[i].defId].name);

describe('what each player did as it resolved', () => {
  it('"each player discards their hand, then draws cards equal to the greatest number a player discarded this way"', () => {
    const WHEEL = spell('Spell', [{ kind: 'discard', who: 'each_player', amount: 'hand' }, { kind: 'draw', who: 'each_player', amount: { ref: 'greatest_discarded_this_way' } }]);
    const g = new LiveTable(CARDS, [['Spell', 'Bear'], ['Bear', 'Ogre', 'Elf']], { Spell: WHEEL }).act({ kind: 'start' });
    cast(g, 'Spell');
    settle(g);
    // Gabo discarded one card (the spell itself isn't in the hand), Ana three: each draws three.
    expect(hand(g, 0)).toBe(3);
    expect(hand(g, 1)).toBe(3);
    expect(names(g, 'graveyard', 1).sort()).toEqual(['Bear', 'Elf', 'Ogre']);
  });

  it('"each player may discard their hand and draw two. Then 5 damage to each opponent who did": only those who chose to', () => {
    const SNORT = spell('Spell', [
      { kind: 'for_each', of: 'each_player', effects: [{ kind: 'may', who: 'that_player', effects: [{ kind: 'discard', who: 'that_player', amount: 'hand' }, { kind: 'draw', who: 'that_player', amount: 2 }] }] },
      { kind: 'for_each', of: 'each_opponent', effects: [{ kind: 'if', condition: { kind: 'did' }, then: [{ kind: 'lose_life', who: 'that_player', amount: 5 }] }] },
    ]);
    const g = new LiveTable(CARDS, [['Spell', 'Bear'], ['Bear'], ['Ogre']], { Spell: SNORT }).act({ kind: 'start' });
    cast(g, 'Spell');
    // Gabo: no. Ana: yes. Cara: no.
    settle(g, (q) => (q.kind === 'may' ? q.seat === 1 : true));
    expect(life(g, 1)).toBe(35);
    expect(life(g, 2)).toBe(40);
    expect(life(g, 0)).toBe(40);
    expect(hand(g, 1)).toBe(2);
    expect(hand(g, 2)).toBe(1);
  });

  it('"discard two cards, then gain life for each nonland card discarded this way"', () => {
    const LOOT = spell('Spell', [{ kind: 'discard', who: 'you', amount: 2 }, gain({ ref: 'cards_discarded_this_way', of: { quantifier: 'a', noun: 'card', notTypes: ['land'] } })]);
    const g = new LiveTable(CARDS, [['Spell', 'Bear', 'Forest']], { Spell: LOOT }).act({ kind: 'start' });
    cast(g, 'Spell');
    settle(g);
    expect(names(g, 'graveyard').sort()).toEqual(['Bear', 'Forest', 'Spell']);
    expect(life(g)).toBe(41);
  });
});

describe('players as amounts', () => {
  it('"for each opponent who lost life this turn"', () => {
    const TEYSA = spell('Spell', [gain({ countPlayers: 'opponents', where: { kind: 'compare', left: { ref: 'life_lost_this_turn', of: 'that_player' }, op: '>=', right: 1 } })]);
    const g = new LiveTable(CARDS, [['Spell'], [], [], []], { Spell: TEYSA }).act({ kind: 'start' });
    byHand(g, { type: 'life', seat: 1, delta: -3 }, { type: 'life', seat: 3, delta: -1 }, { type: 'life', seat: 2, delta: 4 });
    cast(g, 'Spell');
    settle(g);
    expect(life(g)).toBe(42);
  });

  it('"the number of experience counters you have" (and poison)', () => {
    const TOPH = spell('Spell', [gain({ counters: 'experience', on: 'you' }), { kind: 'lose_life', who: 'each_opponent', amount: { counters: 'poison', on: 'that_player' } }]);
    const g = new LiveTable(CARDS, [['Spell'], []], { Spell: TOPH }).act({ kind: 'start' });
    byHand(g, { type: 'player_counter', seat: 0, kind: 'experience', delta: 3 });
    cast(g, 'Spell');
    settle(g);
    expect(life(g)).toBe(43);
  });

  it('"the number of colors in your commanders\' color identity"', () => {
    const WAR = spell('Spell', [gain({ ref: 'commander_identity_colors' })]);
    const g = new LiveTable(CARDS, [['Spell', 'Chief']], { Spell: WAR });
    const chief = g.hand('Chief');
    g.t = { ...g.t, cards: { ...g.t.cards, [chief]: { ...g.t.cards[chief], commander: true } } };
    g.act({ kind: 'start' });
    cast(g, 'Spell');
    settle(g);
    expect(life(g)).toBe(42); // {1}{G}{W}: green and white
  });
});

describe('a computed "up to X"', () => {
  it('"put up to X land cards from your hand onto the battlefield, where X is the number of creatures you control"', () => {
    const RAMP = spell('Spell', [{ kind: 'move', what: { quantifier: 'up_to', noun: 'card', types: ['land'], zone: 'hand', controller: 'you', countAmount: { countOf: { quantifier: 'each', types: ['creature'], controller: 'you' } } }, from: 'hand', to: 'battlefield', tapped: true }]);
    const g = new LiveTable(CARDS, [['Spell', 'Forest', 'Forest', 'Forest', 'Bear', 'Elf']], { Spell: RAMP }).put(0, 'Bear', 'Elf').act({ kind: 'start' });
    cast(g, 'Spell');
    g.act({ kind: 'pass', seat: 0 });
    expect(g.question).toMatchObject({ kind: 'choose_objects', min: 0, max: 2 });
    const lands = g.question!.kind === 'choose_objects' ? g.question!.among : [];
    expect(lands).toHaveLength(3);
    g.act({ kind: 'answer', seat: 0, answer: lands.slice(0, 2) });
    expect(names(g, 'battlefield').filter((n) => n === 'Forest')).toHaveLength(2);
    // With no creature, X is 0: nothing is asked or moved.
    const h = new LiveTable(CARDS, [['Spell', 'Forest']], { Spell: RAMP }).act({ kind: 'start' });
    cast(h, 'Spell');
    settle(h);
    expect(names(h, 'hand')).toEqual(['Forest']);
  });
});

describe('card types shared with exiled cards', () => {
  // "Whenever this enters, exile a card from a graveyard. Spells you cast cost {1} less for each card type they share with cards exiled with this."
  const PROWLER = rec('Watcher', [
    { kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects: [{ kind: 'exile', what: { quantifier: 'a', noun: 'card', zone: 'graveyard' } }] },
    { kind: 'static', effect: { kind: 'cost_change', what: { quantifier: 'each', noun: 'spell' }, delta: '-{1}', who: 'you', per: { sharedCardTypes: { with: { quantifier: 'each', noun: 'card', zone: 'exile', exiledWith: 'this' } } } } },
  ]);

  it('the card it exiled is noted as exiled with it: a spell sharing a card type costs {1} less', () => {
    const g = new LiveTable(CARDS, [['Watcher', 'Bear', 'Ogre', 'Relic', 'Elf']], { Watcher: PROWLER }).act({ kind: 'start' });
    byHand(g, { type: 'move', seat: 0, iids: [g.hand('Bear')], to: 'graveyard' });
    cast(g, 'Watcher');
    settle(g, (q) => (q.kind === 'choose_objects' ? [q.among[0]] : true));
    expect(names(g, 'exile')).toEqual(['Bear']);
    const total = (name: string) => costTotal(spellCost({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf, 0, g.hand(name), 0)!.parts);
    expect(total('Ogre')).toBe(3); // a creature, like the exiled Bear: {3}{R} costs 3
    expect(total('Relic')).toBe(1); // an artifact shares nothing
    // Another card exiled by hand isn't "exiled with" it.
    byHand(g, { type: 'move', seat: 0, iids: [g.hand('Elf')], to: 'exile' });
    expect(total('Relic')).toBe(1);
  });
});

describe('filters', () => {
  it('"if it doesn\'t have the same name as another creature you control or a creature card in your graveyard"', () => {
    const PROJECT = rec('Watcher', [{
      kind: 'triggered', event: { on: 'enters', what: { quantifier: 'a', types: ['creature'], is: ['nontoken'], controller: 'you' } },
      condition: { kind: 'not', of: { kind: 'or', of: [
        { kind: 'controls', who: 'you', what: { quantifier: 'a', types: ['creature'], sameNameAs: 'that', notThat: true }, atLeast: 1 },
        { kind: 'controls', who: 'you', what: { quantifier: 'a', noun: 'card', types: ['creature'], zone: 'graveyard', sameNameAs: 'that' }, atLeast: 1 },
      ] } },
      effects: [gain(1)],
    }]);
    const g = new LiveTable(CARDS, [['Watcher', 'Bear', 'Bear', 'Ogre', 'Elf', 'Elf']], { Watcher: PROJECT }).put(0, 'Watcher').act({ kind: 'start' });
    const bears = g.t.players[0].zones.hand.filter((i) => g.t.defs[g.t.cards[i].defId].name === 'Bear');
    const elves = g.t.players[0].zones.hand.filter((i) => g.t.defs[g.t.cards[i].defId].name === 'Elf');
    byHand(g, { type: 'move', seat: 0, iids: [bears[0]], to: 'battlefield' });
    settle(g);
    expect(life(g)).toBe(41);
    // A second Bear: same name as another creature you control.
    byHand(g, { type: 'move', seat: 0, iids: [bears[1]], to: 'battlefield' });
    expect(g.stackNames()).toEqual([]);
    // An Elf while another Elf is in your graveyard.
    byHand(g, { type: 'move', seat: 0, iids: [elves[0]], to: 'graveyard' });
    byHand(g, { type: 'move', seat: 0, iids: [elves[1]], to: 'battlefield' });
    expect(g.stackNames()).toEqual([]);
    byHand(g, { type: 'move', seat: 0, iids: [g.hand('Ogre')], to: 'battlefield' });
    settle(g);
    expect(life(g)).toBe(42);
  });

  it('"search for up to three creature cards not named Bear that each have different names"', () => {
    const TIAMAT = spell('Spell', [{ kind: 'search_library', who: 'you', what: { quantifier: 'a', noun: 'card', types: ['creature'], count: 3, notNamed: ['Bear'], differentNames: true }, to: 'hand', upTo: true, reveal: true, shuffle: true }]);
    const g = new LiveTable(CARDS, [['Spell', 'Bear', 'Ogre', 'Elf', 'Elf']], { Spell: TIAMAT });
    // Put the creatures back into the library.
    for (const n of ['Bear', 'Ogre', 'Elf', 'Elf']) { const e = { type: 'move' as const, seat: 0, iids: [g.hand(n)], to: 'library' as const }; g.t = apply(g.t, e); g.log.push(e); }
    g.act({ kind: 'start' });
    cast(g, 'Spell');
    g.act({ kind: 'pass', seat: 0 });
    const q = g.question!;
    expect(q.kind).toBe('search');
    const among = q.kind === 'search' ? q.among : [];
    expect(among.map((i) => g.t.defs[g.t.cards[i].defId].name).sort()).toEqual(['Elf', 'Elf', 'Ogre']);
    // Both Elves share a name: that choice can't be made (608.2d); the question stays and one of them is found.
    expect(g.refusal({ kind: 'answer', seat: 0, answer: among })).toMatch(/different names/);
    g.act({ kind: 'answer', seat: 0, answer: among.filter((i, k) => among.findIndex((j) => g.t.cards[j].defId === g.t.cards[i].defId) === k) });
    expect(names(g, 'hand').sort()).toEqual(['Elf', 'Ogre']);
  });

  it('"an artifact card with mana cost {0} or {1}": the printed cost, not the mana value (a land has none)', () => {
    const SAGA = spell('Spell', [{ kind: 'search_library', who: 'you', what: { quantifier: 'a', noun: 'card', types: ['artifact'], manaCostIn: ['{0}', '{1}'] }, to: 'battlefield', shuffle: true }]);
    const g = new LiveTable(CARDS, [['Spell', 'Relic', 'Bauble', 'Tome']], { Spell: SAGA });
    for (const n of ['Relic', 'Bauble', 'Tome']) { const e = { type: 'move' as const, seat: 0, iids: [g.hand(n)], to: 'library' as const }; g.t = apply(g.t, e); g.log.push(e); }
    g.act({ kind: 'start' });
    cast(g, 'Spell');
    g.act({ kind: 'pass', seat: 0 });
    const q = g.question!;
    expect((q.kind === 'search' ? q.among : []).map((i) => g.t.defs[g.t.cards[i].defId].name).sort()).toEqual(['Bauble', 'Relic']);
    expect(fitsObject({ quantifier: 'a', manaCostIn: ['{0}'] }, { controller: 0, typeLine: 'Land', manaCost: '' }, { controller: 0 })).toBe(false);
  });

  it('"each player chooses any number of creatures they control with total power 4 or less, then sacrifices all other creatures they control"', () => {
    const SLAUGHTER = spell('Spell', [{ kind: 'sacrifice_rest', who: 'each_player', among: { quantifier: 'each', types: ['creature'] }, keep: [{ quantifier: 'any_number', types: ['creature'], totalPower: { op: '<=', value: 4 } }] }]);
    const g = new LiveTable(CARDS, [['Spell', 'Bear', 'Elf', 'Ogre', 'Relic'], ['Ogre', 'Ogre']], { Spell: SLAUGHTER }).put(0, 'Bear', 'Elf', 'Ogre', 'Relic').put(1, 'Ogre', 'Ogre').act({ kind: 'start' });
    cast(g, 'Spell');
    g.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 });
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0, min: 0 });
    expect(g.question!.text).toMatch(/total power 4 or less/);
    g.act({ kind: 'answer', seat: 0, answer: [g.field('Bear')[0], g.field('Elf')[0]] });
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 1 });
    g.act({ kind: 'answer', seat: 1, answer: [g.field('Ogre', 1)[0]] });
    expect(names(g, 'battlefield').sort()).toEqual(['Bear', 'Elf', 'Relic']);
    expect(names(g, 'battlefield', 1)).toEqual(['Ogre']);
  });

  it('keeping more than the total allows is refused and asked again (608.2d)', () => {
    const SLAUGHTER = spell('Spell', [{ kind: 'sacrifice_rest', who: 'you', among: { quantifier: 'each', types: ['creature'] }, keep: [{ quantifier: 'any_number', types: ['creature'], totalPower: { op: '<=', value: 4 } }] }]);
    const g = new LiveTable(CARDS, [['Spell', 'Bear', 'Ogre']], { Spell: SLAUGHTER }).put(0, 'Bear', 'Ogre').act({ kind: 'start' });
    cast(g, 'Spell');
    g.act({ kind: 'pass', seat: 0 });
    expect(g.refusal({ kind: 'answer', seat: 0, answer: [g.field('Bear')[0], g.field('Ogre')[0]] })).toMatch(/total power 4 or less/);
    g.act({ kind: 'answer', seat: 0, answer: [g.field('Bear')[0]] });
    expect(names(g, 'battlefield')).toEqual(['Bear']);
  });

  it('"tokens created with this": only the tokens its own ability made', () => {
    const STAIRS = rec('Watcher', [
      { kind: 'activated', isManaAbility: false, costs: [], effects: [{ kind: 'create_token', who: 'you', amount: 2, token: { name: 'Zombie', power: '2', toughness: '2', types: ['creature', 'Zombie'] } }] },
      { kind: 'activated', isManaAbility: false, costs: [], effects: [{ kind: 'destroy', what: { quantifier: 'each', noun: 'token', createdWith: 'this' }, noRegenerate: true }] },
    ]);
    const MAKER = spell('Spell', [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Zombie', power: '2', toughness: '2', types: ['creature', 'Zombie'] } }]);
    const g = new LiveTable(CARDS, [['Watcher', 'Spell']], { Watcher: STAIRS, Spell: MAKER }).put(0, 'Watcher').act({ kind: 'start' });
    cast(g, 'Spell');
    settle(g);
    g.act({ kind: 'activate', seat: 0, iid: g.field('Watcher')[0], index: 0 });
    settle(g);
    expect(g.t.players[0].zones.battlefield.filter((i) => g.t.cards[i].isToken)).toHaveLength(3);
    g.act({ kind: 'activate', seat: 0, iid: g.field('Watcher')[0], index: 1 });
    settle(g);
    // The spell's Zombie stays.
    expect(g.t.players[0].zones.battlefield.filter((i) => g.t.cards[i].isToken)).toHaveLength(1);
    expect(g.replayed()).toEqual(g.t);
  });

  it('face-up creatures; a card you didn\'t control; creatures with an Equipment attached', () => {
    const g = new LiveTable(CARDS, [['Bear', 'Elf', 'Blade'], ['Ogre']]).put(0, 'Bear', 'Elf', 'Blade').put(1, 'Ogre').act({ kind: 'start' });
    const [bear] = g.field('Bear'), [elf] = g.field('Elf'), [blade] = g.field('Blade');
    byHand(g, { type: 'flip', seat: 0, iid: elf, faceDown: true }, { type: 'attach', seat: 0, iid: blade, to: bear });
    const FACE_UP = spell('Trick', [{ kind: 'tap', what: { quantifier: 'each', types: ['creature'], is: ['face_up'], controller: 'you' } }]);
    const h = new LiveTable({ ...CARDS }, [['Trick', 'Bear', 'Elf']], { Trick: FACE_UP }).put(0, 'Bear', 'Elf').act({ kind: 'start' });
    byHand(h, { type: 'flip', seat: 0, iid: h.field('Elf')[0], faceDown: true });
    cast(h, 'Trick');
    settle(h);
    expect(h.t.cards[h.field('Bear')[0]].tapped).toBe(true);
    expect(h.t.players[0].zones.battlefield.filter((i) => h.t.cards[i].faceDown && h.t.cards[i].tapped)).toHaveLength(0);
    // The matcher itself, on the first table.
    rememberTable(g.t);
    const info = (iid: string, controller: number) => ({ iid, controller, typeLine: 'Creature', name: 'x' });
    expect(fitsObject({ quantifier: 'a', notController: 'you' }, info(g.field('Ogre', 1)[0], 1), { controller: 0 })).toBe(true);
    expect(fitsObject({ quantifier: 'a', notController: 'you' }, info(bear, 0), { controller: 0 })).toBe(false);
    expect(fitsObject({ quantifier: 'a', attachedWith: { quantifier: 'a', subtypes: ['Equipment'] } }, info(bear, 0), { controller: 0 })).toBe(true);
    expect(fitsObject({ quantifier: 'a', attachedWith: { quantifier: 'a', subtypes: ['Equipment'] } }, info(elf, 0), { controller: 0 })).toBe(false);
    expect(fitsObject({ quantifier: 'a', is: ['equipped'] }, info(bear, 0), { controller: 0 })).toBe(true);
    expect(fitsObject({ quantifier: 'a', is: ['enchanted'] }, info(bear, 0), { controller: 0 })).toBe(false);
  });
});

describe('a computed number of targets', () => {
  it('"tap up to that many target creatures": the number comes from the trigger', () => {
    const WARD = rec('Watcher', [{ kind: 'triggered', event: { on: 'gains_life', who: 'you' }, effects: [{ kind: 'tap', what: { quantifier: 'up_to_target', types: ['creature'], countAmount: { ref: 'that_much' } } }] }]);
    const g = new LiveTable(CARDS, [['Watcher', 'Bear', 'Ogre', 'Elf']], { Watcher: WARD }).put(0, 'Watcher', 'Bear', 'Ogre', 'Elf').act({ kind: 'start' });
    byHand(g, { type: 'life', seat: 0, delta: 2 });
    expect(g.question).toMatchObject({ kind: 'choose_objects', min: 0, max: 2 });
    g.act({ kind: 'answer', seat: 0, answer: [g.field('Bear')[0], g.field('Ogre')[0]] });
    settle(g);
    expect(g.t.cards[g.field('Bear')[0]].tapped).toBe(true);
    expect(g.t.cards[g.field('Ogre')[0]].tapped).toBe(true);
    expect(g.t.cards[g.field('Elf')[0]].tapped).toBe(false);
  });
});
