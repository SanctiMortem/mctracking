/**
 * Dec 22 decks (Henzie, Galadriel, Atla Palani): casting, costs, combat and statics the council's checkers
 * found the engine missing. Made-up cards only, given as records in the vocabulary of rules/behaviour/types.ts.
 *
 *  - 702.152a blitz: printed, and given to creature spells by a permanent ("the blitz cost is its mana cost");
 *    601.2f a cost change that applies only to blitz costs, counted per commander cast (`onlyAlt`).
 */
import { apply, type CardDef } from '@/game';
import type { Ability, CardBehaviour } from '@/rules/behaviour/types';
import { altCosts } from '@/rules/engine/altCosts';
import { behaviourFor, recordNames } from '@/rules/engine/catalog';
import { charsFor } from '@/rules/engine/characteristics';
import { spellCost } from '@/rules/engine/costs';
import { attackChoices, blockRestriction, declareAttackers } from '@/rules/engine/combat';
import { playerBadges } from '@/components/table/playerStatus';
import { LiveTable, type CardSpec } from './liveTable';

const notes = (g: LiveTable) => [...(g.snap.notes ?? []), ...(g.snap.recent ?? [])].join('\n');
const rec = (name: string, typeLine: string, abilities: Ability[], pt?: [string, string]): CardBehaviour =>
  behaviourFor({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null } as CardDef, { [name]: { name, faces: [{ name, abilities }] } })!;
const answer = (g: LiveTable, a: unknown) => g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: a } as never);
/** Pass, answering every question the plain way (nothing chosen, "no"), until `done`. */
const run = (g: LiveTable, done: () => boolean) => {
  for (let i = 0; i < 300 && !done(); i++) {
    const q = g.question;
    if (q) answer(g, q.kind === 'choose_objects' ? [] : q.kind === 'divide' ? q.preset : q.kind === 'may' ? false : 0);
    else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
  }
};
const settle = (g: LiveTable) => run(g, () => !g.snap.stack.items.length && !g.snap.pending);
const zoneOf = (g: LiveTable, iid: string) => { for (const p of g.t.players) for (const [z, ids] of Object.entries(p.zones)) if ((ids as string[]).includes(iid)) return z; return null; };
const view = (g: LiveTable) => ({ table: g.t, overlay: g.snap.overlay });
const alts = (g: LiveTable, iid: string, seat = 0) => altCosts(view(g), g.behaviourOf, seat, iid);
const floating = (g: LiveTable, seat = 0) => Object.values(g.snap.pool?.[String(seat)] ?? {}).reduce((a: number, b) => a + (b as number), 0);
/** Tap `n` untapped Peaks for mana. */
const tap = (g: LiveTable, n: number, seat = 0) => { for (const iid of g.field('Peak', seat).filter((i) => !g.t.cards[i].tapped).slice(0, n)) g.act({ kind: 'activate', seat, iid, index: 0 }); };
const asCommander = (g: LiveTable, seat: number, name: string, casts: number) => {
  const iid = g.find(seat, name, 'battlefield') ?? g.hand(name, seat);
  g.t = { ...g.t, cards: { ...g.t.cards, [iid]: { ...g.t.cards[iid], commander: true } }, players: g.t.players.map((p) => (p.seat === seat ? { ...p, commanderCasts: { [g.t.cards[iid].defId]: casts } } : p)) };
  return iid;
};

describe('blitz (702.152a) and Henzie-style "blitz costs you pay cost {1} less per commander cast"', () => {
  const CARDS: Record<string, CardSpec> = {
    Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
    Peak: ['Basic Land — Mountain', '({T}: Add {R}.)'],
    Boss: ['Legendary Creature — Devil Rogue', '', ['2', '3'], 3, '{B}{R}{G}'],
    Brute: ['Creature — Ogre', '', ['5', '5'], 5, '{4}{R}'],
    Pup: ['Creature — Dog', '', ['3', '3'], 3, '{2}{R}'],
    Racer: ['Creature — Goblin', '', ['3', '1'], 3, '{2}{R}'],
  };
  const records = {
    // "Each creature spell you cast with mana value 4 or greater has blitz; its blitz cost is its mana cost."
    // "Blitz costs you pay cost {1} less for each time you've cast your commander from the command zone this game."
    Boss: rec('Boss', 'Legendary Creature — Devil Rogue', [
      { kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'each', noun: 'spell', types: ['creature'], controller: 'you', stat: { stat: 'mana_value', op: '>=', value: 4 } }, keywords: ['blitz'], keywordCost: 'its_mana_cost', layer: '6' } },
      { kind: 'static', effect: { kind: 'cost_change', what: { quantifier: 'each', noun: 'spell', controller: 'you' }, delta: '-{1}', per: { ref: 'commander_casts' }, who: 'you', onlyAlt: 'blitz' } },
    ], ['2', '3']),
    // Printed blitz {R}.
    Racer: rec('Racer', 'Creature — Goblin', [{ kind: 'keyword', name: 'blitz', param: '{R}' }], ['3', '1']),
  };
  const PEAKS = ['Peak', 'Peak', 'Peak', 'Peak', 'Peak', 'Peak'];
  const table = (mine: string[], casts = 0) => {
    const g = new LiveTable(CARDS, [['Boss', ...PEAKS, ...mine], ['Pup']], records);
    g.put(0, 'Boss', ...PEAKS);
    asCommander(g, 0, 'Boss', casts);
    return g.act({ kind: 'start' });
  };

  it('a creature spell of mana value 4+ has blitz for its mana cost; a smaller one does not', () => {
    const g = table(['Brute', 'Pup']);
    expect(alts(g, g.hand('Brute')).map((a) => a.label)).toEqual(['Blitz {4}{R} (Boss)']);
    expect(alts(g, g.hand('Pup'))).toEqual([]);
    // The opponent's creature spells don't.
    expect(alts(g, g.hand('Pup', 1), 1)).toEqual([]);
  });

  it('the blitz cost is {1} less per commander cast; the plain cast is not reduced', () => {
    for (const [casts, total] of [[0, 5], [1, 4], [2, 3]] as const) {
      const g = table(['Brute'], casts);
      const brute = g.hand('Brute');
      const blitz = alts(g, brute)[0];
      const c = spellCost(view(g), g.behaviourOf, 0, brute, 0, blitz)!;
      expect(c.total).toBe(total);
      if (casts) expect(c.lines).toContain(`− ${casts} (Boss)`);
      expect(spellCost(view(g), g.behaviourOf, 0, brute)!.total).toBe(5);
    }
  });

  it('cast with blitz after two commander casts: charged {2}{R}, haste, sacrificed at the end step, and its owner draws', () => {
    const g = table(['Brute'], 2);
    const brute = g.hand('Brute');
    tap(g, 3);
    g.act({ kind: 'cast', seat: 0, iid: brute, info: { alt: 'blitz' } });
    expect(floating(g)).toBe(0);
    expect(notes(g)).not.toMatch(/doesn't cover/);
    settle(g);
    expect(zoneOf(g, brute)).toBe('battlefield');
    expect(notes(g)).toMatch(/Brute was blitzed/);
    expect(charsFor(view(g), g.behaviourOf)(brute)?.keywords).toContain('haste');
    const hand = g.t.players[0].zones.hand.length;
    // It can attack the turn it came (haste): the engine asks for attackers.
    run(g, () => zoneOf(g, brute) !== 'battlefield' || g.t.turn > 1);
    expect(zoneOf(g, brute)).toBe('graveyard');
    expect(g.t.turn).toBe(1);
    settle(g);
    expect(g.t.players[0].zones.hand.length).toBe(hand + 1);
  });

  it('printed blitz is offered from the hand and works the same way', () => {
    const g = table(['Racer']);
    const racer = g.hand('Racer');
    expect(alts(g, racer).map((a) => a.label)).toEqual(['Blitz {R}']);
    tap(g, 1);
    g.act({ kind: 'cast', seat: 0, iid: racer, info: { alt: 'blitz' } });
    expect(floating(g)).toBe(0);
    settle(g);
    expect(charsFor(view(g), g.behaviourOf)(racer)?.keywords).toContain('haste');
    run(g, () => zoneOf(g, racer) !== 'battlefield' || g.t.turn > 1);
    expect(zoneOf(g, racer)).toBe('graveyard');
  });

  it('cast normally, nothing of blitz happens', () => {
    const g = table(['Racer']);
    const racer = g.hand('Racer');
    tap(g, 3);
    g.act({ kind: 'cast', seat: 0, iid: racer });
    settle(g);
    expect(charsFor(view(g), g.behaviourOf)(racer)?.keywords ?? []).not.toContain('haste');
    run(g, () => g.t.turn > 1);
    expect(zoneOf(g, racer)).toBe('battlefield');
  });
});

describe('one-shot "must attack" rules (508.1d): whose "you", and creatures that arrive later (Kardur, Doomscourge ruling)', () => {
  const CARDS: Record<string, CardSpec> = {
    Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
    Peak: ['Basic Land — Mountain', '({T}: Add {R}.)'],
    Warlord: ['Legendary Creature — Demon', '', ['4', '3'], 4, '{4}'],
    Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
    Cub: ['Creature — Bear', '', ['1', '1'], 1, '{G}'],
  };
  const records = {
    // "When this enters, until your next turn, creatures your opponents control attack each combat if able and attack a player other than you if able."
    Warlord: rec('Warlord', 'Legendary Creature — Demon', [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects: [{ kind: 'rule', rule: { kind: 'must', what: { quantifier: 'each', types: ['creature'], controller: 'opponent' }, action: 'attack', whom: 'opponent' }, duration: 'until_your_next_turn' }] }], ['4', '3']),
  };
  const setup = () => {
    const g = new LiveTable(CARDS, [['Warlord', 'Peak', 'Peak', 'Peak', 'Peak'], ['Bear', 'Cub'], ['Bear']], records);
    g.put(0, 'Peak', 'Peak', 'Peak', 'Peak').put(1, 'Bear').put(2, 'Bear');
    g.act({ kind: 'start' });
    tap(g, 4);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Warlord') });
    settle(g);
    expect(g.field('Warlord')).toHaveLength(1);
    // A creature that arrives after the trigger resolved.
    const cub = g.hand('Cub', 1);
    const e = { type: 'move' as const, seat: 1, iids: [cub], to: 'battlefield' as const };
    g.t = apply(g.t, e); g.log.push(e);
    run(g, () => g.t.turn === 2 && g.t.step === 'main1');
    expect(g.t.activeSeat).toBe(1);
    return { g, bear: g.field('Bear', 1)[0], cub };
  };

  it("the attackers must attack a player other than the effect's controller, and later creatures are bound too", () => {
    const { g, bear, cub } = setup();
    const v = view(g);
    const choices = attackChoices(v, g.behaviourOf);
    for (const iid of [bear, cub]) expect(choices.find((c) => c.iid === iid)?.must.join(' ')).toMatch(/must attack an opponent of Gabo/);
    // Attacking Gabo, or staying home, is refused with the reason; attacking Cara is fine.
    expect(declareAttackers(v, g.behaviourOf, [{ iid: bear, defender: 0 }, { iid: cub, defender: 2 }]).problems.join(' ')).toMatch(/Bear must attack an opponent of Gabo/);
    expect(declareAttackers(v, g.behaviourOf, [{ iid: bear, defender: 2 }]).problems.join(' ')).toMatch(/Cub/);
    expect(declareAttackers(v, g.behaviourOf, [{ iid: bear, defender: 2 }, { iid: cub, defender: 2 }]).problems).toEqual([]);
  });

  it("it ends at the start of its controller's next turn", () => {
    const { g, bear } = setup();
    run(g, () => g.t.turn === 4 && g.t.step === 'main1');
    expect(g.t.activeSeat).toBe(0);
    expect(attackChoices(view(g), g.behaviourOf).find((c) => c.iid === bear)).toBeUndefined();
  });
});

describe('"can\'t cast spells with the same name as that creature" (Reflector Mage shape)', () => {
  const CARDS: Record<string, CardSpec> = {
    Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
    Peak: ['Basic Land — Mountain', '({T}: Add {R}.)'],
    Mirror: ['Creature — Human Wizard', '', ['2', '3'], 3, '{3}'],
    Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
    Cub: ['Creature — Bear', '', ['1', '1'], 1, '{G}'],
  };
  const records = {
    Mirror: rec('Mirror', 'Creature — Human Wizard', [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects: [
      { kind: 'bounce', what: { quantifier: 'target', types: ['creature'], controller: 'opponent' }, to: 'hand' },
      { kind: 'rule', rule: { kind: 'cant', who: 'owner_of_target', what: { quantifier: 'each', noun: 'spell', sameNameAs: 'that' }, action: 'cast_spells' }, duration: 'until_your_next_turn' },
    ] }], ['2', '3']),
  };

  it("the returned card's name is remembered: only that name is refused, and the player's status says so", () => {
    const g = new LiveTable(CARDS, [['Mirror', 'Peak', 'Peak', 'Peak'], ['Bear', 'Cub', 'Forest', 'Forest', 'Forest']], records);
    g.put(0, 'Peak', 'Peak', 'Peak').put(1, 'Bear', 'Forest', 'Forest', 'Forest');
    g.act({ kind: 'start' });
    const bear = g.field('Bear', 1)[0];
    tap(g, 3);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Mirror') });
    for (let i = 0; i < 40 && (g.snap.stack.items.length || g.snap.pending); i++) {
      const q = g.question;
      if (q?.kind === 'choose_objects') answer(g, [bear]);
      else if (q) answer(g, q.kind === 'may' ? false : 0);
      else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    expect(zoneOf(g, bear)).toBe('hand');
    expect((g.snap.overlay.playerEffects ?? []).find((e) => e.seat === 1)?.rule).toMatchObject({ kind: 'cant', what: { named: ['Bear'] } });
    expect(playerBadges(g.t, 1).map((b) => b.line).join(' ')).toMatch(/Can't cast spells named Bear/);
    run(g, () => g.t.turn === 2 && g.t.step === 'main1');
    for (const f of g.field('Forest', 1)) g.act({ kind: 'activate', seat: 1, iid: f, index: 0 });
    expect(g.refusal({ kind: 'cast', seat: 1, iid: bear })).toMatch(/can't cast|Mirror/i);
    // Another name goes through, with no by-hand question.
    g.act({ kind: 'cast', seat: 1, iid: g.hand('Cub', 1) });
    expect(g.question).toBeUndefined();
    expect(g.stackNames()).toContain('Cub');
  });
});

describe('"you may …, do this only once each turn" as the whole trigger stops triggering once done (Riveteers Ascendancy ruling)', () => {
  const CARDS: Record<string, CardSpec> = {
    Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
    Rise: ['Enchantment', '', undefined, 3, '{3}'],
    Altar: ['Artifact', '', undefined, 1, '{1}'],
    Ogre: ['Creature — Ogre', '', ['3', '3'], 3, '{3}'],
    Brute: ['Creature — Ogre', '', ['5', '5'], 5, '{5}'],
    Cub: ['Creature — Bear', '', ['1', '1'], 1, '{G}'],
  };
  const records = {
    Rise: rec('Rise', 'Enchantment', [{ kind: 'triggered', event: { on: 'sacrifices', who: 'you', what: { quantifier: 'a', types: ['creature'] } }, effects: [{ kind: 'may', who: 'you', oncePerTurn: true, effects: [{ kind: 'return_from_graveyard', what: { quantifier: 'target', noun: 'card', types: ['creature'], zone: 'graveyard', controller: 'you', stat: { stat: 'mana_value', op: '<', value: { stat: 'mana_value', of: { quantifier: 'that' } } } }, to: 'battlefield', tapped: true }] }] }]),
    Altar: rec('Altar', 'Artifact', [{ kind: 'activated', costs: [{ kind: 'sacrifice', what: { quantifier: 'a', types: ['creature'] } }], effects: [{ kind: 'gain_life', who: 'you', amount: 1 }], isManaAbility: false }]),
  };

  it('after the return, the next sacrifice that turn puts no trigger on the stack', () => {
    const g = new LiveTable(CARDS, [['Rise', 'Altar', 'Ogre', 'Brute', 'Cub'], []], records);
    g.put(0, 'Rise', 'Altar', 'Ogre', 'Brute');
    const cub = g.hand('Cub');
    const e = { type: 'move' as const, seat: 0, iids: [cub], to: 'graveyard' as const };
    g.t = apply(g.t, e); g.log.push(e);
    g.act({ kind: 'start' });
    const altar = g.field('Altar')[0];
    const brute = g.field('Brute')[0];
    const ogre = g.field('Ogre')[0];
    g.act({ kind: 'activate', seat: 0, iid: altar, index: 0 });
    for (let i = 0; i < 20 && g.snap.pending; i++) { const q = g.question; if (!q) break; answer(g, q.kind === 'choose_objects' ? [brute] : 0); }
    expect(zoneOf(g, brute)).toBe('graveyard');
    expect(g.stackNames()).toContain('Rise');
    for (let i = 0; i < 40 && (g.snap.stack.items.length || g.snap.pending); i++) {
      const q = g.question;
      if (q) answer(g, q.kind === 'may' ? true : q.kind === 'choose_objects' ? [cub] : 0);
      else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    expect(zoneOf(g, cub)).toBe('battlefield');
    // A second sacrifice the same turn: no Rise trigger.
    g.act({ kind: 'activate', seat: 0, iid: altar, index: 0 });
    for (let i = 0; i < 5 && g.snap.pending; i++) { const q = g.question; if (!q) break; answer(g, q.kind === 'choose_objects' ? [ogre] : 0); }
    expect(zoneOf(g, ogre)).toBe('graveyard');
    expect(g.stackNames()).not.toContain('Rise');
  });
});

describe('kicker with a non-mana cost (Primal Growth shape), engine path', () => {
  const CARDS: Record<string, CardSpec> = {
    Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
    Grow: ['Sorcery', '', undefined, 2, '{1}{G}'],
    Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  };
  const records = {
    Grow: rec('Grow', 'Sorcery', [
      { kind: 'keyword', name: 'kicker', cost: [{ kind: 'sacrifice', what: { quantifier: 'a', types: ['creature'] } }] },
      { kind: 'spell', effects: [{ kind: 'if', condition: { kind: 'kicked' }, then: [{ kind: 'gain_life', who: 'you', amount: 5 }], else: [{ kind: 'gain_life', who: 'you', amount: 1 }] }] },
    ]),
  };
  it('asked, the sacrifice is charged, and the spell is kicked', () => {
    const g = new LiveTable(CARDS, [['Grow', 'Bear', 'Forest', 'Forest'], []], records);
    g.put(0, 'Bear', 'Forest', 'Forest');
    g.act({ kind: 'start' });
    for (const f of g.field('Forest')) g.act({ kind: 'activate', seat: 0, iid: f, index: 0 });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Grow') });
    expect(g.question?.kind).toBe('pay');
    answer(g, true);
    if (g.question?.kind === 'choose_objects') answer(g, [g.field('Bear')[0]]);
    expect(g.field('Bear')).toEqual([]);
    expect(notes(g)).not.toMatch(/by hand/);
    settle(g);
    expect(g.t.players[0].life).toBe(45);
  });
  it('kicked with nothing to sacrifice: refused with the reason', () => {
    const g = new LiveTable(CARDS, [['Grow', 'Forest', 'Forest'], []], records);
    g.put(0, 'Forest', 'Forest');
    g.act({ kind: 'start' });
    for (const f of g.field('Forest')) g.act({ kind: 'activate', seat: 0, iid: f, index: 0 });
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Grow'), info: { kicked: 1 } })).toBeTruthy();
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Grow'), info: { kicked: 0 } });
    settle(g);
    expect(g.t.players[0].life).toBe(41);
  });
});

describe('a name shared by a real card and an art or theme card (Savage Lands)', () => {
  it('matching by name picks the record with rules, whatever the order', () => {
    const land = { name: 'Dusk Moor', faces: [{ name: 'Dusk Moor', abilities: [{ kind: 'replacement', effect: { kind: 'enters_tapped' } }] }] };
    const art = { name: 'Dusk Moor', faces: [{ name: 'Dusk Moor', abilities: [] }] };
    expect(recordNames({ a: art, b: land } as never).get('dusk moor')).toBe('b');
    expect(recordNames({ b: land, a: art } as never).get('dusk moor')).toBe('b');
    const def = { id: 'x', name: 'Dusk Moor', typeLine: 'Land' } as CardDef;
    expect(behaviourFor(def, { a: art, b: land } as never)?.oracleId).toBe('b');
  });
});

describe('new vocabulary (convention 18j)', () => {
  const CARDS: Record<string, CardSpec> = {
    Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
    Peak: ['Basic Land — Mountain', '({T}: Add {R}.)'],
    Eater: ['Legendary Creature — Elder', '', ['10', '10'], 10, '{10}'],
    Void: ['Creature — Eldrazi', '', ['4', '9'], 9, '{9}'],
    Norn: ['Legendary Creature — Praetor', '', ['4', '7'], 5, '{4}{W}'],
    Watcher: ['Enchantment', '', undefined, 2, '{2}'],
    Caverns: ['Legendary Land', ''],
    Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
    Cub: ['Creature — Bear', '', ['1', '1'], 1, '{G}'],
  };
  const records = {
    // "Attacks an opponent with the most life among your opponents each combat if able."
    Eater: rec('Eater', 'Legendary Creature — Elder', [{ kind: 'static', effect: { kind: 'must', what: { quantifier: 'this' }, action: 'attack', whom: 'opponent_most_life' } }], ['10', '10']),
    // "Your opponents can't cast spells with even mana values" and "can't block with creatures with even mana values".
    Void: rec('Void', 'Creature — Eldrazi', [
      { kind: 'static', effect: { kind: 'cant', who: 'each_opponent', what: { quantifier: 'each', noun: 'spell', manaValueParity: 'even' }, action: 'cast_spells' } },
      { kind: 'static', effect: { kind: 'cant', what: { quantifier: 'each', types: ['creature'], controller: 'opponent', manaValueParity: 'even' }, action: 'block' } },
    ], ['4', '9']),
    // "Permanents entering don't cause abilities of permanents your opponents control to trigger."
    Norn: rec('Norn', 'Legendary Creature — Praetor', [{ kind: 'static', effect: { kind: 'no_triggers', cause: { on: 'enters', what: { quantifier: 'a', noun: 'permanent' } }, whose: 'opponent' } }], ['4', '7']),
    // "Whenever a creature enters, you gain 1 life."
    Watcher: rec('Watcher', 'Enchantment', [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'a', types: ['creature'] } }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }]),
    // Opening hand, not the starting player: begin with it on the battlefield with a luck counter, then exile a card from your hand.
    Caverns: rec('Caverns', 'Legendary Land', [{ kind: 'replacement', effect: { kind: 'opening_hand', optional: true, notStartingPlayer: true, withCounters: { counter: 'luck', amount: 1 }, exileFromHand: 1 } }]),
  };

  it('must attack an opponent with the most life; ties are the attacker\'s choice among them', () => {
    const g = new LiveTable(CARDS, [['Eater'], [], []], records);
    g.put(0, 'Eater');
    g.act({ kind: 'start' });
    const eater = g.field('Eater')[0];
    const life = (a: number, b: number) => { g.t = { ...g.t, players: g.t.players.map((p) => (p.seat === 1 ? { ...p, life: a } : p.seat === 2 ? { ...p, life: b } : p)) }; };
    life(30, 35);
    expect(attackChoices(view(g), g.behaviourOf).find((c) => c.iid === eater)?.must.join(' ')).toMatch(/must attack Cara/);
    expect(declareAttackers(view(g), g.behaviourOf, [{ iid: eater, defender: 1 }]).problems.join(' ')).toMatch(/Eater must attack Cara/);
    expect(declareAttackers(view(g), g.behaviourOf, [{ iid: eater, defender: 2 }]).problems).toEqual([]);
    expect(declareAttackers(view(g), g.behaviourOf, []).problems.join(' ')).toMatch(/Eater/);
    life(35, 35);
    expect(declareAttackers(view(g), g.behaviourOf, [{ iid: eater, defender: 1 }]).problems).toEqual([]);
    expect(declareAttackers(view(g), g.behaviourOf, [{ iid: eater, defender: 2 }]).problems).toEqual([]);
  });

  it('even mana values: opponents can\'t cast those spells or block with those creatures (zero is even)', () => {
    const g = new LiveTable(CARDS, [['Void', 'Bear', 'Peak', 'Peak'], ['Bear', 'Cub', 'Forest', 'Forest', 'Forest'], []], records);
    g.put(0, 'Void', 'Bear', 'Peak', 'Peak').put(1, 'Forest', 'Forest', 'Forest');
    g.act({ kind: 'start' });
    run(g, () => g.t.activeSeat === 1 && g.t.step === 'main1');
    for (const f of g.field('Forest', 1)) g.act({ kind: 'activate', seat: 1, iid: f, index: 0 });
    expect(g.refusal({ kind: 'cast', seat: 1, iid: g.hand('Bear', 1) })).toMatch(/spells with even mana values \(Void\)/);
    g.act({ kind: 'cast', seat: 1, iid: g.hand('Cub', 1) });
    settle(g);
    const cub = g.field('Cub', 1)[0];
    const bearCard = g.hand('Bear', 1);
    const e = { type: 'move' as const, seat: 1, iids: [bearCard], to: 'battlefield' as const };
    g.t = apply(g.t, e); g.log.push(e);
    const attacker = g.field('Bear', 0)[0];
    const v = { table: g.t, overlay: { ...g.snap.overlay, combat: { attackingSeat: 0, attackers: [{ iid: attacker, defender: 1, blockedBy: [], blocked: false }], blockers: {}, struckFirst: [], damageSteps: 0 } } } as never;
    expect(blockRestriction(v, g.behaviourOf, bearCard, attacker)).toMatch(/Void/);
    expect(blockRestriction(v, g.behaviourOf, cub, attacker)).toBeNull();
    // The rule binds only opponents: my own even spell is fine.
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Bear', 1) })).not.toMatch(/even/);
  });

  it("permanents entering trigger nothing of an opponent's permanents; the controller's own still trigger", () => {
    const g = new LiveTable(CARDS, [['Norn', 'Watcher', 'Cub', 'Forest'], ['Watcher', 'Bear', 'Forest', 'Forest']], records);
    g.put(0, 'Norn', 'Watcher', 'Forest').put(1, 'Watcher', 'Forest', 'Forest');
    g.act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Forest')[0], index: 0 });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Cub') });
    run(g, () => g.field('Cub').length > 0);
    expect(g.stackNames()).toEqual(['Watcher']);
    expect(g.snap.stack.items[0].controller).toBe(0);
    settle(g);
    expect([g.t.players[0].life, g.t.players[1].life]).toEqual([41, 40]);
    // The opponent's own creature entering: their Watcher doesn't trigger either; mine does.
    run(g, () => g.t.activeSeat === 1 && g.t.step === 'main1');
    for (const f of g.field('Forest', 1)) g.act({ kind: 'activate', seat: 1, iid: f, index: 0 });
    g.act({ kind: 'cast', seat: 1, iid: g.hand('Bear', 1) });
    run(g, () => g.field('Bear', 1).length > 0);
    settle(g);
    expect([g.t.players[0].life, g.t.players[1].life]).toEqual([42, 40]);
  });

  it('opening hand, not the starting player: asked, enters with a luck counter, then a card of the hand is exiled; the starting player is not asked', () => {
    const g = new LiveTable(CARDS, [['Caverns', 'Bear'], ['Caverns', 'Bear', 'Cub']], records).opening();
    g.act({ kind: 'start' });
    // Gabo won the roll (seat 0 starts): only Ana is asked.
    expect(g.question).toMatchObject({ kind: 'may', seat: 1 });
    expect(g.question!.text).toMatch(/luck counter.*exile a card/);
    g.act({ kind: 'answer', seat: 1, answer: true });
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 1, min: 1, max: 1 });
    const cub = g.hand('Cub', 1);
    g.act({ kind: 'answer', seat: 1, answer: [cub] });
    const caverns = g.find(1, 'Caverns', 'battlefield');
    expect(g.t.cards[caverns].counters).toMatchObject({ luck: 1 });
    expect(zoneOf(g, cub)).toBe('exile');
    expect(g.find(0, 'Caverns', 'battlefield')).toBeUndefined();
    expect(g.t.players[0].zones.hand).toContain(g.hand('Caverns'));
    expect(g.t.step).toBe('main1');
  });
});
