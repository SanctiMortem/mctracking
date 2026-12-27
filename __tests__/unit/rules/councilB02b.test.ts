/**
 * Rules council, block B02b (costs 118, life 119, damage 120, drawing 121, counters 122), on the
 * phone path with made-up cards:
 *  - 120.3f / 119.9 / 510.2: one lifelink source = one life gain for all the damage it deals at once.
 *  - 113.7a / 608.2h: an ability whose source left deals damage with the source's last deathtouch and lifelink.
 *  - 608.2b / 702.16b: a targeted player who gained protection from everything is no longer a legal target.
 *  - 122.5: counters that can't be put on the second permanent aren't moved; "any number … onto other creatures" may be split.
 *  - 119.4: "you may pay N life" during resolution isn't offered with less life than N.
 *  - 118.6: a card with no mana cost can't be cast by paying one.
 *  - 118.9: a permanent's alternative cost for its controller's spells is offered.
 *  - 122.1c / 122.1i: shield and rad counters are said to be by hand.
 */
import type { Ability, CardBehaviour, Effect } from '@/rules/behaviour/types';
import { cast, type CardSpec, life, names, notes, printed, rec, settle, setup, spell, table, type Q } from './liveZonesKit';

type G = ReturnType<typeof table>;
const answer = (g: G, a: unknown) => g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: a as never });
const nameOf = (g: G, iid: string) => g.t.defs[g.t.cards[iid]?.defId ?? '']?.name ?? iid;
const counters = (g: G, name: string, seat = 0) => g.t.cards[g.field(name, seat)[0]].counters;

/** "Whenever you gain life, each opponent loses 1 life": counts the life-gain events. */
const WATCH: Ability = { kind: 'triggered', event: { on: 'gains_life', who: 'you' }, effects: [{ kind: 'lose_life', who: 'each_opponent', amount: 1 }] } as never;

/** Attack with `attackers`, block with `blockers`, and play the combat out to the second main phase. */
function fight(g: G, attackers: string[], blockers: string[]) {
  g.act({ kind: 'advance', seat: 0, until: 'beginning_of_combat' } as never);
  for (let i = 0; i < 80 && g.t.step !== 'main2'; i++) {
    const s = g.snap;
    if (s.pending) {
      const q = g.question as Q;
      const text = s.pending.text ?? '';
      const a = q.kind === 'choose_objects' ? q.among.filter((x) => (/attack/.test(text) ? attackers : /block/.test(text) ? blockers : []).includes(nameOf(g, x))).slice(0, q.max)
        : q.kind === 'divide' ? q.preset : q.kind === 'order_items' ? q.items.map((x) => x.id) : true;
      answer(g, q.kind === 'choose_objects' && !(a as string[]).length ? q.among.slice(0, q.min) : a);
      continue;
    }
    g.act({ kind: 'pass', seat: s.stack.priority ?? g.t.activeSeat });
  }
  return g;
}

describe('120.3f / 119.9: the lifelink of one source is one life gain for all the damage it deals at once', () => {
  const CARDS: Record<string, CardSpec> = {
    Crusher: ['Creature — Beast', 'Lifelink, trample', ['5', '5'], 5],
    Angel: ['Creature — Angel', 'Lifelink', ['5', '5'], 5],
    Cleric: ['Creature — Cleric', 'Lifelink', ['2', '2'], 2],
    Rampart: ['Creature — Wall', '', ['0', '2'], 2],
    Bastion: ['Creature — Wall', '', ['0', '3'], 2],
    Ledger: ['Enchantment', '', undefined, 2],
    Flare: ['Sorcery', '', undefined, 3, '{2}{R}'],
  };
  const records: Record<string, CardBehaviour> = {
    Ledger: rec('Ledger', [WATCH]),
    // "Target creature you control deals damage equal to its power to each other creature and each opponent."
    Flare: spell('Flare', [
      { kind: 'damage', source: { quantifier: 'target', types: ['creature'], controller: 'you' }, to: { quantifier: 'each', types: ['creature'], notThat: true }, amount: { stat: 'power', of: { quantifier: 'that' } } } as Effect,
      { kind: 'damage', source: { quantifier: 'that' }, to: 'each_opponent', amount: { stat: 'power', of: { quantifier: 'that' } } } as Effect,
    ]),
  };

  it('a trampler blocked by a small creature: damage to the blocker and to the player, one gain', () => {
    const g = table(CARDS, [['Crusher', 'Ledger'], ['Rampart']], records);
    g.put(0, 'Crusher', 'Ledger'); g.put(1, 'Rampart');
    g.act({ kind: 'start' });
    fight(g, ['Crusher'], ['Rampart']);
    // 2 to the blocker, 3 to the player; +5 in one event: one trigger.
    expect(life(g)).toEqual([45, 36]);
  });

  it('a double-blocked creature: one gain; two lifelink sources at once: two gains', () => {
    const g = table(CARDS, [['Angel', 'Ledger'], ['Rampart', 'Bastion']], records);
    g.put(0, 'Angel', 'Ledger'); g.put(1, 'Rampart', 'Bastion');
    g.act({ kind: 'start' });
    fight(g, ['Angel'], ['Rampart', 'Bastion']);
    expect(life(g)).toEqual([45, 39]);

    const h = table(CARDS, [['Angel', 'Cleric', 'Ledger'], []], records);
    h.put(0, 'Angel', 'Cleric', 'Ledger');
    h.act({ kind: 'start' });
    fight(h, ['Angel', 'Cleric'], []);
    // 7 damage, +7 life, and each source is its own gain: two triggers.
    expect(life(h)).toEqual([47, 31]);
  });

  it('one effect making a lifelink creature deal damage to creatures and a player: one gain', () => {
    const g = table(CARDS, [['Angel', 'Ledger', 'Flare'], ['Rampart', 'Bastion']], records);
    g.put(0, 'Angel', 'Ledger'); g.put(1, 'Rampart', 'Bastion');
    g.act({ kind: 'start' });
    cast(g, 'Flare', 0, [g.field('Angel')[0]]);
    settle(g);
    // 5 to each Wall and 5 to the opponent: +15 in one event, one trigger.
    expect(life(g)).toEqual([55, 34]);
    expect(names(g, 'graveyard', 1).sort()).toEqual(['Bastion', 'Rampart']);
  });
});

describe('113.7a / 608.2h: damage from an ability whose source left uses the source\'s last deathtouch and lifelink', () => {
  const CARDS: Record<string, CardSpec> = {
    Stinger: ['Creature — Insect', 'Deathtouch, lifelink\n{T}: This creature deals 1 damage to target creature.', ['1', '1'], 2],
    Martyr: ['Creature — Cleric', 'Lifelink', ['1', '1'], 2],
    Ledger: ['Enchantment', '', undefined, 2],
  };
  const records: Record<string, CardBehaviour> = {
    Ledger: rec('Ledger', [WATCH]),
    // "Lifelink. When this dies, it deals 2 damage to any target."
    Martyr: rec('Martyr', [{ kind: 'keyword', name: 'Lifelink' } as Ability, { kind: 'triggered', event: { on: 'dies', what: { quantifier: 'this' } }, effects: [{ kind: 'damage', to: 'any_target', amount: 2 }] } as Ability]),
  };

  it('the source is destroyed in response: the creature it damaged dies and its controller gains the life', () => {
    const g = table(CARDS, [['Stinger', 'Ledger'], ['Ogre', 'Murder']], records);
    g.put(0, 'Stinger', 'Ledger'); g.put(1, 'Ogre');
    g.act({ kind: 'start' });
    const stinger = g.field('Stinger')[0];
    g.act({ kind: 'activate', seat: 0, iid: stinger, index: g.behaviours.Stinger!.faces[0].abilities.findIndex((a) => a.kind === 'activated') });
    answer(g, [g.field('Ogre', 1)[0]]);
    g.act({ kind: 'pass', seat: 0 });
    cast(g, 'Murder', 1, [stinger]);
    settle(g);
    expect(names(g, 'graveyard', 0)).toEqual(['Stinger']);
    expect(names(g, 'graveyard', 1).sort()).toEqual(['Murder', 'Ogre']);
    expect(life(g)).toEqual([41, 39]);
  });

  it('a lifelink creature\'s own "when this dies, it deals damage": its controller gains that much', () => {
    const g = table(CARDS, [['Martyr'], ['Murder']], records);
    g.put(0, 'Martyr');
    g.act({ kind: 'start' });
    g.act({ kind: 'pass', seat: 0 });
    cast(g, 'Murder', 1, [g.field('Martyr')[0]]);
    settle(g, (q) => (q.kind === 'choose_objects' ? ['p1'] : true));
    expect(life(g)).toEqual([42, 38]);
  });
});

describe('608.2b / 702.16b: a targeted player who gained protection from everything', () => {
  const CARDS: Record<string, CardSpec> = {
    Grind: ['Sorcery', '', undefined, 2, '{1}{U}'],
    Aegis: ['Instant', '', undefined, 3, '{2}{W}'],
  };
  const records: Record<string, CardBehaviour> = {
    Grind: spell('Grind', [{ kind: 'mill', who: 'target_player', amount: 2 } as Effect]),
    // "You gain protection from everything until your next turn."
    Aegis: spell('Aegis', [{ kind: 'grant_player', who: 'you', keywords: ['protection from everything'], duration: 'until_your_next_turn' } as Effect]),
  };

  it('the spell does nothing to that player (its only target is illegal as it resolves)', () => {
    const g = table(CARDS, [['Grind'], ['Aegis']], records);
    g.act({ kind: 'start' });
    cast(g, 'Grind', 0, [{ seat: 1 }]);
    g.act({ kind: 'pass', seat: 0 });
    cast(g, 'Aegis', 1);
    settle(g);
    expect(names(g, 'graveyard', 1)).toEqual(['Aegis']);
    expect(notes(g)).toMatch(/Grind: fizzled, no legal targets \(608\.2b\)/);
  });

  it('without the protection the player is milled (control)', () => {
    const g = table(CARDS, [['Grind'], []], records);
    g.act({ kind: 'start' });
    cast(g, 'Grind', 0, [{ seat: 1 }]);
    settle(g);
    expect(names(g, 'graveyard', 1).length).toBe(2);
  });
});

describe('122.5: moving counters', () => {
  const CARDS: Record<string, CardSpec> = {
    Vault: ['Artifact', '', undefined, 1],
    Warden: ['Creature — Angel', '', ['3', '3'], 5],
    Elder: ['Creature — Elemental', '', ['0', '3'], 4],
  };
  const records: Record<string, CardBehaviour> = {
    // "At the beginning of combat on your turn, you may move all counters from this onto target creature."
    Vault: rec('Vault', [{ kind: 'triggered', event: { on: 'step', step: 'combat', whose: 'your' }, optional: true, effects: [{ kind: 'move_counters', from: { quantifier: 'this' }, to: { quantifier: 'target', types: ['creature'] }, counter: 'any', amount: 'all' }] } as Ability]),
    // "Creatures you control can't have -1/-1 counters put on them."
    Warden: rec('Warden', [{ kind: 'static', effect: { kind: 'cant', what: { quantifier: 'each', types: ['creature'], controller: 'you' }, action: 'have_counters_put', counter: '-1/-1' } } as never]),
    // "At the beginning of your upkeep, you may move any number of +1/+1 counters from this onto other creatures."
    Elder: rec('Elder', [{ kind: 'triggered', event: { on: 'step', step: 'upkeep', whose: 'your' }, optional: true, effects: [{ kind: 'move_counters', from: { quantifier: 'this' }, to: { quantifier: 'chosen', types: ['creature'], notThis: true }, counter: '+1/+1', amount: 'any_number' }] } as Ability]),
  };

  it('counters that can\'t be put on the second permanent stay on the first', () => {
    const g = table(CARDS, [['Vault'], ['Warden', 'Bear']], records);
    g.put(0, 'Vault'); g.put(1, 'Warden', 'Bear');
    setup(g, { type: 'counter', seat: 0, iid: g.field('Vault')[0], kind: '-1/-1', delta: 2 });
    g.act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'beginning_of_combat' } as never);
    settle(g, (q) => (q.kind === 'choose_objects' ? [g.field('Bear', 1)[0]] : true));
    expect(counters(g, 'Vault')['-1/-1']).toBe(2);
    expect(counters(g, 'Bear', 1)['-1/-1'] ?? 0).toBe(0);
    expect(notes(g)).toMatch(/none are moved, they stay on Vault \(122\.5\)/);
  });

  it('a kind that may be put there is moved as before (control)', () => {
    const g = table(CARDS, [['Vault'], ['Warden', 'Bear']], records);
    g.put(0, 'Vault'); g.put(1, 'Warden', 'Bear');
    setup(g, { type: 'counter', seat: 0, iid: g.field('Vault')[0], kind: '+1/+1', delta: 2 });
    g.act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'beginning_of_combat' } as never);
    settle(g, (q) => (q.kind === 'choose_objects' ? [g.field('Bear', 1)[0]] : true));
    expect(counters(g, 'Vault')['+1/+1'] ?? 0).toBe(0);
    expect(counters(g, 'Bear', 1)['+1/+1']).toBe(2);
  });

  it('"any number of counters onto other creatures" may be split among several', () => {
    const g = table(CARDS, [['Elder', 'Bear', 'Elf']], records);
    g.put(0, 'Elder', 'Bear', 'Elf');
    setup(g, { type: 'counter', seat: 0, iid: g.field('Elder')[0], kind: '+1/+1', delta: 4 });
    g.act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' } as never);
    g.act({ kind: 'advance', seat: 0, until: 'upkeep' } as never);
    const order = ['Bear', 'Elf'];
    const amounts = [3, 1];
    settle(g, (q) => (q.kind === 'choose_objects' ? [g.field(order.shift()!)[0]] : q.kind === 'number' ? amounts.shift() : true));
    expect(counters(g, 'Elder')['+1/+1'] ?? 0).toBe(0);
    expect(counters(g, 'Bear')['+1/+1']).toBe(3);
    expect(counters(g, 'Elf')['+1/+1']).toBe(1);
  });
});

describe('119.4: "you may pay N life" during resolution', () => {
  const CARDS: Record<string, CardSpec> = {
    Broker: ['Creature — Demon', '', ['2', '2'], 3, '{2}{B}'],
  };
  const records: Record<string, CardBehaviour> = {
    // "When this enters, you may pay 3 life. If you do, draw a card."
    Broker: rec('Broker', [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects: [{ kind: 'may', who: 'you', effects: [{ kind: 'pay', who: 'you', costs: [{ kind: 'pay_life', amount: 3 }] }], ifDo: [{ kind: 'draw', who: 'you', amount: 1 }] }] } as Ability]),
  };
  const game = (lifeNow: number) => {
    const g = table(CARDS, [['Broker'], []], records, false);
    setup(g, { type: 'life', seat: 0, delta: lifeNow - 40 });
    g.act({ kind: 'start' });
    cast(g, 'Broker');
    return g;
  };

  it('with less life than N it is not offered and "if you do" is false', () => {
    const g = game(2);
    const asked: string[] = [];
    settle(g, (q) => { asked.push(q.kind); return true; });
    expect(asked).toEqual([]);
    expect(life(g)[0]).toBe(2);
    expect(names(g, 'hand')).toEqual([]);
    expect(g.t.players[0].lost).toBeFalsy();
  });

  it('with exactly N life it is offered and may be paid', () => {
    const g = game(3);
    const asked: string[] = [];
    settle(g, (q) => { asked.push(q.kind); return true; });
    expect(asked).toEqual(['pay']);
    expect(life(g)[0]).toBe(0);
  });
});

describe('118.6 / 118.9: no mana cost, and an alternative cost a permanent gives', () => {
  const CARDS: Record<string, CardSpec> = {
    Vision: ['Sorcery', 'Draw three cards.'],
    Trinket: ['Artifact', '', undefined, 0, '{0}'],
    Prism: ['Artifact', '', undefined, 3],
    Wurm: ['Creature — Wurm', '', ['6', '6'], 6, '{4}{G}{G}'],
  };
  const records: Record<string, CardBehaviour> = {
    // "You may pay {W}{U}{B}{R}{G} rather than pay the mana cost for spells you cast."
    Prism: rec('Prism', [{ kind: 'static', effect: { kind: 'alt_cost', costs: [{ kind: 'mana', mana: '{W}{U}{B}{R}{G}' }], what: { quantifier: 'each', noun: 'spell', controller: 'you' } } } as never]),
  };

  it('a card known to have no mana cost can\'t be cast by paying one; a {0} card can', () => {
    const g = table(CARDS, [['Vision', 'Trinket'], []], records, false);
    printed(g, 'Vision', { manaCost: '', manaValue: 0 });
    g.act({ kind: 'start' });
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Vision'), pay: { self: true } })).toMatch(/no mana cost.*118\.6/);
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Trinket'), pay: { self: true } })).toBeNull();
  });

  it('with the permanent\'s alternative cost, the card with no mana cost can be cast for it (118.6a)', () => {
    const g = table(CARDS, [['Vision', 'Prism'], []], records, false);
    printed(g, 'Vision', { manaCost: '', manaValue: 0 });
    g.put(0, 'Prism');
    g.act({ kind: 'start' });
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Vision'), info: { alt: 'other' }, pay: { self: true } } as never)).toBeNull();
  });

  it('the alternative cost is offered for its controller\'s spells only', () => {
    const g = table(CARDS, [['Wurm', 'Prism'], ['Wurm']], records, false);
    g.put(0, 'Prism');
    g.act({ kind: 'start' });
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Wurm'), info: { alt: 'other', altCost: '{W}{U}{B}{R}{G}' }, pay: { self: true } } as never)).toBeNull();
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Wurm'), info: { alt: 'other', altCost: '{W}{U}{B}{R}{G}' }, pay: { self: true } } as never);
    expect(g.stackNames()).toEqual(['Wurm']);
    settle(g);
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' } as never);
    expect(g.refusal({ kind: 'cast', seat: 1, iid: g.hand('Wurm', 1), info: { alt: 'other' }, pay: { self: true } } as never)).toMatch(/can't be cast that way/);
  });
});

describe('122.1c / 122.1i: counters with a rule of their own that the engine doesn\'t run are said', () => {
  const CARDS: Record<string, CardSpec> = {
    Ward: ['Sorcery', '', undefined, 1, '{W}'],
    Fallout: ['Sorcery', '', undefined, 1, '{G}'],
  };
  const records: Record<string, CardBehaviour> = {
    Ward: spell('Ward', [{ kind: 'add_counters', what: { quantifier: 'target', types: ['creature'] }, counter: 'shield', amount: 1 } as Effect]),
    Fallout: spell('Fallout', [{ kind: 'add_counters', what: 'target_player', counter: 'rad', amount: 2 } as Effect]),
  };

  it('a shield counter put by an effect: nothing to do by hand (the engine applies it)', () => {
    const g = table(CARDS, [['Ward', 'Bear'], []], records, false);
    g.put(0, 'Bear');
    g.act({ kind: 'start' });
    cast(g, 'Ward', 0, [g.field('Bear')[0]]);
    settle(g);
    expect(counters(g, 'Bear').shield).toBe(1);
    expect(notes(g)).not.toMatch(/shield counter.*by hand/);
  });

  it('rad counters given by an effect: a by-hand note', () => {
    const g = table(CARDS, [['Fallout'], []], records);
    g.act({ kind: 'start' });
    cast(g, 'Fallout', 0, [{ seat: 1 }]);
    settle(g);
    expect(notes(g)).toMatch(/Ana got rad counters.*by hand \(729\.1\)/);
  });
});
