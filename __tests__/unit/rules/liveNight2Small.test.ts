/**
 * Night 2, five small vocabulary gaps, at the live table. Made-up cards only.
 *
 *  - 118.9: "if the … cost was paid": the spell was cast for the card's own alternative cost (`alt_cost_paid`).
 *  - 208 / 613.4: a filter on a creature's power and toughness added together (`stat: 'power_and_toughness'`).
 *  - 614.12: "enters with a counter if you cast it from your hand / if it was cast this way" (`condition` on
 *    `enters_with_counters`, `cast_this_way`).
 *  - 615.12: "damage can't be prevented this turn" (a `cant` rule, `have_damage_prevented`).
 *  - 614.1c, 614.12: "lands you control enter tapped this turn" (`enter_tapped`, with a duration).
 */
import { apply, type CardDef } from '@/game';
import type { Ability, CardBehaviour } from '@/rules/behaviour/types';
import { behaviourFor } from '@/rules/engine/catalog';
import { LiveTable, type CardSpec } from './liveTable';

const notes = (g: LiveTable) => (g.snap.recent ?? []).join('\n');
/** A made-up card's record, as the table's catalog builds it (keywords expanded into their abilities). */
const rec = (name: string, typeLine: string, abilities: Ability[], pt?: [string, string]): CardBehaviour =>
  behaviourFor({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null } as CardDef, { [name]: { name, faces: [{ name, abilities }] } })!;
/** Pass priority round the table until the stack is empty (answers nothing). */
const settle = (g: LiveTable) => { for (let i = 0; i < 20 && g.snap.stack.items.length && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); };
const handSize = (g: LiveTable, seat: number) => g.t.players[seat].zones.hand.length;

const BASE: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
};

describe('"if the … cost was paid" (118.9)', () => {
  const CARDS = {
    ...BASE,
    Bargain: ['Instant', '', undefined, 4, '{3}{B}'] as CardSpec,
  };
  const records = {
    Bargain: rec('Bargain', 'Instant', [
      { kind: 'static', effect: { kind: 'alt_cost', costs: [{ kind: 'mana', mana: '{1}{B}' }] }, zone: 'stack' },
      { kind: 'spell', effects: [
        { kind: 'if', condition: { kind: 'alt_cost_paid' }, then: [{ kind: 'choose', who: 'you', choice: 'opponent' }, { kind: 'draw', who: 'chosen_player', amount: 1 }] },
        { kind: 'exile', what: { quantifier: 'target', anyTypes: ['creature', 'planeswalker'] } },
      ] },
    ]),
  };
  const setup = (...extra: string[]) => new LiveTable(CARDS, [['Bargain', ...extra], ['Bear']], records).put(0, ...extra).put(1, 'Bear').act({ kind: 'start' });
  const bear = (g: LiveTable) => [{ iid: g.field('Bear', 1)[0] }];

  it('cast for its mana cost: the opponent draws nothing', () => {
    const g = setup();
    const before = handSize(g, 1);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Bargain'), targets: { t1: bear(g) }, pay: { self: true } });
    settle(g);
    expect(g.field('Bear', 1)).toHaveLength(0);
    expect(handSize(g, 1)).toBe(before);
  });

  it('cast for the cheaper cost: an opponent draws a card, then the exile', () => {
    const g = setup();
    const before = handSize(g, 1);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Bargain'), targets: { t1: bear(g) }, info: { alt: 'other' }, pay: { self: true } });
    settle(g);
    expect(g.field('Bear', 1)).toHaveLength(0);
    expect(handSize(g, 1)).toBe(before + 1);
  });

  it("a phone can't claim it: the engine notes the cost itself", () => {
    const g = setup();
    const before = handSize(g, 1);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Bargain'), targets: { t1: bear(g) }, info: { ownAlt: true }, pay: { self: true } });
    settle(g);
    expect(handSize(g, 1)).toBe(before);
  });

  it('with three players the caster is asked which opponent', () => {
    const g = new LiveTable(CARDS, [['Bargain'], ['Bear'], ['Bear']], records).put(1, 'Bear').act({ kind: 'start' });
    const before = handSize(g, 2);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Bargain'), targets: { t1: bear(g) }, info: { alt: 'other' }, pay: { self: true } });
    settle(g);
    expect(g.snap.pending?.seat).toBe(0);
    g.act({ kind: 'answer', seat: 0, answer: ['p2'] });
    settle(g);
    expect(handSize(g, 2)).toBe(before + 1);
    expect(g.field('Bear', 1)).toHaveLength(0);
  });
});

describe('a filter on power and toughness added together', () => {
  const CARDS = {
    ...BASE,
    Snip: ['Instant', 'Destroy target creature with total power and toughness 5 or less.', undefined, 1, '{B}'] as CardSpec,
    Ogre: ['Creature — Ogre', '', ['3', '3'], 3, '{2}{R}'] as CardSpec,
    Swell: ['Instant', 'Target creature gets +1/+1 until end of turn.', undefined, 1, '{G}'] as CardSpec,
  };
  const setup = () => new LiveTable(CARDS, [['Snip', 'Snip'], ['Bear', 'Ogre', 'Swell']]).put(1, 'Bear', 'Ogre').act({ kind: 'start' });

  it('the reader keeps it as one filter', () => {
    const a = setup().behaviourOf('Snip')!.faces[0].abilities[0];
    expect(a.kind === 'spell' && a.effects).toEqual([{ kind: 'destroy', what: { quantifier: 'target', types: ['creature'], stat: { stat: 'power_and_toughness', op: '<=', value: 5 } } }]);
  });

  it('a 2/2 (4) is a legal target and dies; a 3/3 (6) is not a legal target', () => {
    const g = setup();
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Snip'), pay: { self: true } });
    const q = g.question;
    expect(q?.kind === 'choose_objects' && q.among).toEqual([g.field('Bear', 1)[0]]);
    g.act({ kind: 'answer', seat: 0, answer: [g.field('Bear', 1)[0]] });
    settle(g);
    expect(g.field('Bear', 1)).toHaveLength(0);
    expect(g.field('Ogre', 1)).toHaveLength(1);
  });

  it('grown to 3/3 in response, it is no longer a legal target as the spell resolves (608.2b)', () => {
    const g = setup();
    const bear = g.field('Bear', 1)[0];
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Snip'), targets: { t0: [{ iid: bear }] }, pay: { self: true } });
    g.act({ kind: 'pass', seat: 0 });
    g.act({ kind: 'cast', seat: 1, iid: g.hand('Swell', 1), targets: { t0: [{ iid: bear }] }, pay: { self: true } });
    settle(g);
    expect(g.field('Bear', 1)).toHaveLength(1);
    expect(g.find(0, 'Snip', 'graveyard')).toBeDefined();
  });
});

describe('enters with a counter only when it was cast a certain way (614.12)', () => {
  const CARDS = {
    ...BASE,
    Titan: ['Legendary Creature — Spirit', 'This creature enters with an indestructible counter on it if you cast it from your hand.', ['7', '4'], 8, '{5}{R}{R}{R}'] as CardSpec,
    Raise: ['Sorcery', 'Return target creature card from your graveyard to the battlefield.', undefined, 1, '{B}'] as CardSpec,
    Runner: ['Creature — Zombie', '', ['2', '2'], 2, '{B}{R}'] as CardSpec,
    Zap: ['Instant', 'Destroy target creature.', undefined, 1, '{B}'] as CardSpec,
    Open: ['Enchantment', '', undefined, 1, '{B}'] as CardSpec,
  };
  const records = {
    Runner: rec('Runner', 'Creature — Zombie', [
      { kind: 'static', effect: { kind: 'play_from', who: 'you', what: { quantifier: 'this' }, zone: 'graveyard', mode: 'cast' }, condition: { kind: 'this_turn', event: { on: 'dies', what: { quantifier: 'a', types: ['creature'], notSubtypes: ['Zombie'] } } }, zone: 'graveyard' },
      { kind: 'replacement', effect: { kind: 'enters_with_counters', counter: '+1/+1', amount: 1, condition: { kind: 'cast_this_way' } } },
    ], ['2', '2']),
    Open: rec('Open', 'Enchantment', [{ kind: 'static', effect: { kind: 'play_from', who: 'you', what: { quantifier: 'each', types: ['creature'], noun: 'card' }, zone: 'graveyard', mode: 'cast' } }]),
  };
  const counters = (g: LiveTable, name: string) => g.t.cards[g.field(name)[0]].counters;
  /** Setup only: a card from the hand to its owner's graveyard, outside the engine. */
  const bury = (g: LiveTable, name: string) => { const e = { type: 'move' as const, seat: 0, iids: [g.hand(name)], to: 'graveyard' as const }; g.t = apply(g.t, e); g.log.push(e); return g; };

  it('the reader keeps "if you cast it from your hand" on the replacement', () => {
    const g = new LiveTable(CARDS, [['Titan']]);
    expect(g.behaviourOf('Titan')!.faces[0].abilities[0]).toEqual({ kind: 'replacement', effect: { kind: 'enters_with_counters', counter: 'indestructible', amount: 1, condition: { kind: 'cast_from_hand' } } });
  });

  it('cast from the hand: it has the counter', () => {
    const g = new LiveTable(CARDS, [['Titan'], ['Bear']]).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Titan'), pay: { self: true } });
    settle(g);
    expect(counters(g, 'Titan')).toEqual({ indestructible: 1 });
  });

  it('put onto the battlefield without being cast: no counter', () => {
    const g = bury(new LiveTable(CARDS, [['Titan', 'Raise'], ['Bear']]), 'Titan').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Raise'), targets: { t0: [{ iid: g.find(0, 'Titan', 'graveyard') }] }, pay: { self: true } });
    settle(g);
    expect(g.field('Titan')).toHaveLength(1);
    expect(counters(g, 'Titan')).toEqual({});
  });

  it('cast from the graveyard (another card allows it): no counter', () => {
    const g = bury(new LiveTable(CARDS, [['Titan', 'Open'], ['Bear']], records).put(0, 'Open'), 'Titan').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.find(0, 'Titan', 'graveyard'), pay: { self: true } });
    settle(g);
    expect(g.field('Titan')).toHaveLength(1);
    expect(counters(g, 'Titan')).toEqual({});
  });

  const afterDeath = (...extra: string[]) => {
    const g = bury(new LiveTable(CARDS, [['Runner', 'Zap', 'Bear', ...extra], ['Bear']], records).put(0, 'Bear', ...extra), 'Runner').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Zap'), targets: { t0: [{ iid: g.field('Bear')[0] }] }, pay: { self: true } });
    settle(g);
    expect(g.field('Bear')).toHaveLength(0);
    return g;
  };

  it('cast from the graveyard through its own permission: it enters with the counter', () => {
    const g = afterDeath();
    g.act({ kind: 'cast', seat: 0, iid: g.find(0, 'Runner', 'graveyard'), pay: { self: true } });
    expect(g.snap.stack.items[0].cast?.ownPermission).toBe(true);
    settle(g);
    expect(counters(g, 'Runner')).toEqual({ '+1/+1': 1 });
  });

  it('cast from the hand: no counter', () => {
    const g = new LiveTable(CARDS, [['Runner'], ['Bear']], records).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Runner'), info: { ownPermission: true }, pay: { self: true } });
    settle(g);
    expect(counters(g, 'Runner')).toEqual({});
  });

  it('cast from the graveyard when its own permission is closed (nothing died): no counter', () => {
    const g = bury(new LiveTable(CARDS, [['Runner', 'Open'], ['Bear']], records).put(0, 'Open'), 'Runner').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.find(0, 'Runner', 'graveyard'), pay: { self: true } });
    settle(g);
    expect(counters(g, 'Runner')).toEqual({});
  });

  it('when another card would allow the cast too, the engine says which way it took', () => {
    const g = afterDeath('Open');
    g.act({ kind: 'cast', seat: 0, iid: g.find(0, 'Runner', 'graveyard'), pay: { self: true } });
    expect(notes(g)).toMatch(/its own permission.*Open/);
    settle(g);
    expect(counters(g, 'Runner')).toEqual({ '+1/+1': 1 });
  });
});

describe("damage can't be prevented this turn (615.12)", () => {
  const CARDS = {
    ...BASE,
    Mist: ['Instant', '', undefined, 1, '{G}'] as CardSpec,
    Roar: ['Sorcery', "Damage can't be prevented this turn.", undefined, 1, '{R}'] as CardSpec,
    Bolt: ['Instant', 'This spell deals 3 damage to any target.', undefined, 1, '{R}'] as CardSpec,
    Blaze: ['Sorcery', 'Blaze deals 2 damage to each creature.', undefined, 2, '{1}{R}'] as CardSpec,
    Warded: ['Creature — Kor', '', ['1', '4'], 2, '{1}{W}'] as CardSpec,
    Hulk: ['Artifact Creature — Construct', "When this creature enters, other creatures you control get +2/+2 until end of turn. Damage can't be prevented this turn.", ['7', '7'], 6, '{2}{R}{R}{G}{G}'] as CardSpec,
  };
  const records = {
    Mist: rec('Mist', 'Instant', [{ kind: 'spell', effects: [{ kind: 'prevent_damage', amount: 'all', duration: 'end_of_turn' }] }]),
    Warded: rec('Warded', 'Creature — Kor', [{ kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'this' }, keywords: ['protection from red'], layer: '6' } }], ['1', '4']),
  };
  const table = (mine: string[], theirs: string[]) => {
    const g = new LiveTable(CARDS, [mine, theirs], records);
    // (The made-up burn spells are red, for protection from red.)
    for (const n of ['Bolt', 'Blaze']) if (g.t.defs[n]) g.t.defs[n].colors = ['R'];
    return g;
  };

  it('the reader keeps the sentence as a rule for the turn', () => {
    const a = table(['Roar', 'Hulk'], ['Bear']).behaviourOf('Roar')!.faces[0].abilities[0];
    expect(a.kind === 'spell' && a.effects).toEqual([{ kind: 'rule', rule: { kind: 'cant', action: 'have_damage_prevented' }, duration: 'end_of_turn' }]);
    const t = table(['Roar', 'Hulk'], ['Bear']).behaviourOf('Hulk')!.faces[0].abilities[0];
    expect(t.kind === 'triggered' && t.effects[t.effects.length - 1]).toEqual({ kind: 'rule', rule: { kind: 'cant', action: 'have_damage_prevented' }, duration: 'end_of_turn' });
  });

  it('a prevention effect stops the damage without it, and not with it', () => {
    const run = (roar: boolean) => {
      const g = table(['Mist', 'Roar', 'Bolt'], ['Bear']).act({ kind: 'start' });
      g.act({ kind: 'cast', seat: 0, iid: g.hand('Mist'), pay: { self: true } }); settle(g);
      if (roar) { g.act({ kind: 'cast', seat: 0, iid: g.hand('Roar'), pay: { self: true } }); settle(g); }
      g.act({ kind: 'cast', seat: 0, iid: g.hand('Bolt'), targets: { t0: [{ seat: 1 }] }, pay: { self: true } }); settle(g);
      return g.t.players[1].life;
    };
    expect(run(false)).toBe(40);
    expect(run(true)).toBe(37);
  });

  it('protection from the colour no longer prevents the damage (702.16e is prevention)', () => {
    const run = (roar: boolean) => {
      const g = table(['Roar', 'Blaze'], ['Warded']).put(1, 'Warded').act({ kind: 'start' });
      if (roar) { g.act({ kind: 'cast', seat: 0, iid: g.hand('Roar'), pay: { self: true } }); settle(g); }
      g.act({ kind: 'cast', seat: 0, iid: g.hand('Blaze'), pay: { self: true } }); settle(g);
      return g.snap.overlay.damage[g.field('Warded', 1)[0]] ?? 0;
    };
    expect(run(false)).toBe(0);
    expect(run(true)).toBe(2);
  });

  it('it ends with the turn', () => {
    const g = table(['Roar'], ['Bear']).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Roar'), pay: { self: true } }); settle(g);
    expect(g.snap.overlay.playerEffects).toHaveLength(1);
    for (let i = 0; i < 40 && g.t.turn === 1; i++) {
      if (g.snap.pending) g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: [] });
      else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    expect(g.t.turn).toBe(2);
    expect(g.snap.overlay.playerEffects ?? []).toHaveLength(0);
  });
});

describe('"lands you control enter tapped this turn" (614.1c, 614.12)', () => {
  const CARDS = {
    ...BASE,
    Quake: ['Sorcery', 'You may play two additional lands this turn. Lands you control enter tapped this turn.', undefined, 2, '{R}{R}'] as CardSpec,
    Reshape: ['Sorcery', '', undefined, 2, '{X}{R}{R}'] as CardSpec,
    Cog: ['Artifact', '', undefined, 1, '{1}'] as CardSpec,
  };
  const records = {
    Reshape: rec('Reshape', 'Sorcery', [{ kind: 'spell', effects: [
      { kind: 'sacrifice', who: 'you', what: { quantifier: 'a', count: 'X', types: ['land'] } },
      { kind: 'draw', who: 'you', amount: { ref: 'sacrificed_this_way' } },
      { kind: 'repeat', times: 'X', effects: [{ kind: 'extra_land', who: 'you', amount: 1, duration: 'end_of_turn' }] },
      { kind: 'enter_tapped', what: { quantifier: 'each', types: ['land'], controller: 'you' }, duration: 'end_of_turn' },
    ] }]),
  };
  const tappedOf = (g: LiveTable, iid: string) => g.t.cards[iid].tapped;
  const playForest = (g: LiveTable, seat = 0) => { const iid = g.hand('Forest', seat); g.act({ kind: 'play_land', seat, iid }); return iid; };

  it('the reader keeps the sentence as an effect with a duration', () => {
    const a = new LiveTable(CARDS, [['Quake']]).behaviourOf('Quake')!.faces[0].abilities[0];
    expect(a.kind === 'spell' && a.effects[a.effects.length - 1]).toEqual({ kind: 'enter_tapped', what: { quantifier: 'each', types: ['land'], controller: 'you' }, duration: 'end_of_turn' });
  });

  it('lands played afterwards this turn enter tapped; other permanents do not', () => {
    const g = new LiveTable(CARDS, [['Quake', 'Forest', 'Forest', 'Cog'], ['Bear']]).act({ kind: 'start' });
    const first = playForest(g);
    expect(tappedOf(g, first)).toBe(false);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Quake'), pay: { self: true } }); settle(g);
    const second = playForest(g);
    expect(tappedOf(g, second)).toBe(true);
    expect(tappedOf(g, first)).toBe(false);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Cog'), pay: { self: true } }); settle(g);
    expect(tappedOf(g, g.field('Cog')[0])).toBe(false);
  });

  it("it is over next turn, and it never touched the other player's lands", () => {
    const g = new LiveTable(CARDS, [['Quake'], ['Forest']]).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Quake'), pay: { self: true } }); settle(g);
    expect(g.snap.overlay.playerEffects?.some((e) => e.entersTapped)).toBe(true);
    for (let i = 0; i < 40 && g.t.turn === 1; i++) {
      if (g.snap.pending) g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: [] });
      else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    expect(g.t.turn).toBe(2);
    expect(g.snap.overlay.playerEffects?.some((e) => e.entersTapped) ?? false).toBe(false);
    for (let i = 0; i < 10 && g.t.step !== 'main1'; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(tappedOf(g, playForest(g, 1))).toBe(false);
  });

  it('the whole made-up spell: sacrifice X lands, draw that many, X more land plays, and they enter tapped', () => {
    const g = new LiveTable(CARDS, [['Reshape', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest'], ['Bear']], records).put(0, 'Forest', 'Forest').act({ kind: 'start' });
    const before = g.t.players[0].zones.hand.length;
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Reshape'), info: { x: 2 }, pay: { self: true } });
    for (let i = 0; i < 10 && (g.snap.stack.items.length || g.snap.pending); i++) {
      const p = g.snap.pending;
      if (p) { const q = g.question; g.act({ kind: 'answer', seat: p.seat, answer: q?.kind === 'choose_objects' ? q.among.slice(0, q.max) : [] }); }
      else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    expect(g.field('Forest')).toHaveLength(0);
    // The spell left the hand, two cards came.
    expect(g.t.players[0].zones.hand.length).toBe(before - 1 + 2);
    // Three land plays this turn (the usual one and two more), each entering tapped.
    for (let n = 0; n < 3; n++) expect(tappedOf(g, playForest(g))).toBe(true);
    expect(g.refusal({ kind: 'play_land', seat: 0, iid: g.hand('Forest') })).toBeTruthy();
  });
});
