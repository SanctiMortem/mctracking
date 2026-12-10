/**
 * Night 2, silent gaps found by the council reviewers, at the live table. Made-up cards only, given as
 * records in the vocabulary of rules/behaviour/types.ts (or read by the reader).
 *
 *  - 603.7c / 607.2a: "those cards still exiled" in a delayed trigger counts the cards its effect exiled.
 *  - 702.75a: two instances of hideaway hide two cards; both are "exiled with" the permanent.
 *  - 707.9a: a triggered ability a copy gains through its "except" triggers.
 *  - 608.2c: "lands that entered this turn" counts the land the same resolution just fetched.
 *  - 702.82a/c: devour N and devour [quality] N.
 *  - 601.2f: a cost change made by a resolving effect about "your opponents' spells".
 *  - 603.10a: "if it was attacking" about a creature that died.
 *  - 115.3: "any other target". 601.2c: a number of targets that depends on the player the same spell targets.
 *  - 601.2f: a cost reduction of the card's own that looks at its targets is said, not dropped.
 *  - 508.4: a permanent put onto the battlefield attacking may attack a planeswalker.
 *  - 305.2b / 305.3 / 101.2: an effect that says to play a land when that player can't play one.
 *  - 702.62a: suspend is not run by the engine, and it says so.
 */
import { apply, type CardDef } from '@/game';
import type { Ability, CardBehaviour } from '@/rules/behaviour/types';
import { behaviourFor } from '@/rules/engine/catalog';
import { spellCost } from '@/rules/engine/costs';
import { LiveTable, type CardSpec } from './liveTable';

const notes = (g: LiveTable) => (g.snap.notes ?? []).join('\n');
const BASE: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2']],
  Ogre: ['Creature — Ogre', '', ['4', '4']],
  Zap: ['Instant', 'Destroy target creature.'],
};
/** A made-up card's council record, as the table's catalog builds it (keywords expanded into their abilities). */
const rec = (name: string, typeLine: string, abilities: Ability[], pt?: [string, string]): CardBehaviour =>
  behaviourFor({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null } as CardDef, { [name]: { name, faces: [{ name, abilities }] } })!;
const answer = (g: LiveTable, a: unknown) => g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: a } as never);
/** Pass priority round the table until the stack is empty (stops at a question). */
const settle = (g: LiveTable) => { for (let i = 0; i < 30 && g.snap.stack.items.length && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); };
/** Pass until something is asked. */
const toQuestion = (g: LiveTable) => { for (let i = 0; i < 40 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); };
/** Pass, answering every question the plain way (nothing chosen, "no"), until `done`. */
const run = (g: LiveTable, done: () => boolean) => {
  for (let i = 0; i < 120 && !done(); i++) {
    const q = g.question;
    if (q) answer(g, q.kind === 'choose_objects' ? [] : q.kind === 'divide' ? q.preset : q.kind === 'may' ? false : 0);
    else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
  }
};
/** Move cards by hand outside the engine (setup). */
const setup = (g: LiveTable, seat: number, iids: string[], to: 'exile' | 'graveyard' | 'battlefield' | 'library') => { const e = { type: 'move' as const, seat, iids, to }; g.t = apply(g.t, e); g.log.push(e); return g; };
const among = (g: LiveTable) => (g.question as { among: string[] }).among;

describe('"those cards still exiled" counts only the cards that resolution exiled (603.7c, 607.2a)', () => {
  const CARDS = { ...BASE, Hawk: ['Creature — Bird', '', ['4', '4']] as CardSpec };
  const records = {
    Hawk: rec('Hawk', 'Creature — Bird', [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects: [
      { kind: 'impulse', who: 'you', from: 'you', amount: 2, mode: 'play', until: 'until_your_next_end_step' },
      { kind: 'delayed', event: { on: 'step', step: 'end', whose: 'your_next' }, effects: [{ kind: 'damage', to: 'each_opponent', amount: { multiply: { countOf: { quantifier: 'that', noun: 'card', zone: 'exile' } }, by: 2 } }] },
    ] }], ['4', '4']),
  };
  it('other cards in exile are not counted', () => {
    const g = new LiveTable(CARDS, [['Hawk', 'Bear', 'Ogre'], ['Bear']], records);
    setup(g, 0, [g.hand('Bear'), g.hand('Ogre')], 'exile');
    g.act({ kind: 'start' });
    const life = g.t.players[1].life;
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Hawk') });
    settle(g);
    expect(g.t.players[0].zones.exile).toHaveLength(4);
    run(g, () => g.t.players[1].life !== life || g.t.turn !== 1);
    expect(g.t.players[1].life).toBe(life - 4);
  });
});

describe('hideaway twice on one permanent (702.75a)', () => {
  const CARDS = { ...BASE, Den: ['Creature — Bear', '', ['3', '3']] as CardSpec };
  const records = {
    Den: rec('Den', 'Creature — Bear', [
      { kind: 'keyword', name: 'hideaway', param: '3' },
      { kind: 'keyword', name: 'hideaway', param: '3' },
      { kind: 'triggered', event: { on: 'deals_combat_damage_to_player', what: { quantifier: 'this' } },
        condition: { kind: 'compare', left: { countOf: { quantifier: 'each', noun: 'card', zone: 'exile', exiledWith: 'this' } }, op: '>=', right: 1 },
        effects: [{ kind: 'cast_free', who: 'you', what: { quantifier: 'a', noun: 'card', zone: 'exile', exiledWith: 'this' }, mode: 'play', optional: true }] },
    ], ['3', '3']),
  };
  it('each instance hides a card; the damage trigger sees them and asks which one to play', () => {
    const g = new LiveTable(CARDS, [['Den'], ['Bear']], records).put(0, 'Den').act({ kind: 'start' });
    const den = g.field('Den')[0];
    const hides = g.behaviourOf('Den')!.faces[0].abilities.flatMap((a, k) => (a.kind === 'triggered' && a.effects[0]?.kind === 'keyword_action' ? [k] : []));
    expect(hides).toHaveLength(2);
    for (const index of hides) {
      g.act({ kind: 'put_ability', seat: 0, iid: den, index });
      toQuestion(g);
      expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0 });
      answer(g, [among(g)[0]]);
      settle(g);
    }
    const hidden = g.t.players[0].zones.exile;
    expect(hidden).toHaveLength(2);
    expect(hidden.every((x) => g.t.cards[x].faceDown)).toBe(true);
    // Attack: the Den connects, its trigger's "if a card is exiled with it" holds.
    toQuestion(g);
    answer(g, [den]);
    run(g, () => /which of the cards it hid/.test(g.question?.text ?? '') || g.t.step === 'main2');
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0, min: 1, max: 1 });
    expect([...among(g)].sort()).toEqual([...hidden].sort());
    const pick = hidden[1];
    answer(g, [pick]);
    expect(g.question).toMatchObject({ kind: 'may', seat: 0 });
    answer(g, true);
    // A land: played (305.1). The other card stays hidden under the Den.
    expect(g.t.players[0].zones.battlefield).toContain(pick);
    expect(g.t.players[0].zones.exile).toEqual([hidden[0]]);
    expect(g.snap.overlay.hidden?.[den]).toBe(hidden[0]);
  });
});

describe('an ability a copy gains through its "except" (707.9a)', () => {
  const CARDS = { ...BASE, Shrine: ['Enchantment', ''] as CardSpec, Mimic: ['Enchantment', ''] as CardSpec };
  const records = {
    Mimic: rec('Mimic', 'Enchantment', [{ kind: 'replacement', effect: { kind: 'enters_as_copy', of: { quantifier: 'a', types: ['enchantment'], controller: 'you', zone: 'battlefield' }, optional: true,
      exceptions: { abilities: [{ kind: 'triggered', event: { on: 'step', step: 'upkeep', whose: 'your' }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }] } } }]),
  };
  it('the copy has the upkeep trigger: it triggers at its controller\'s upkeep', () => {
    const g = new LiveTable(CARDS, [['Shrine', 'Mimic'], ['Bear']], records).put(0, 'Shrine').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Mimic') });
    for (let i = 0; i < 10 && (g.snap.stack.items.length || g.snap.pending); i++) {
      const q = g.question;
      if (q) answer(g, q.kind === 'may' ? true : q.kind === 'choose_objects' ? [among(g)[0]] : 0);
      else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    expect(g.t.players[0].zones.battlefield).toHaveLength(2);
    const life = g.t.players[0].life;
    run(g, () => g.t.turn === 3 && g.t.step === 'main1');
    expect(g.t.turn).toBe(3);
    expect(g.t.players[0].life).toBe(life + 1);
    expect(notes(g)).not.toMatch(/extra abilit/);
  });
});

describe('"for each land you had enter this turn" right after fetching one (608.2c)', () => {
  const CARDS = { ...BASE, Sprout: ['Sorcery', ''] as CardSpec };
  const records = {
    Sprout: rec('Sprout', 'Sorcery', [{ kind: 'spell', effects: [
      { kind: 'search_library', who: 'you', what: { quantifier: 'a', count: 1, noun: 'card', zone: 'library', controller: 'you', supertypes: ['basic'], types: ['land'] }, to: 'battlefield', tapped: true, shuffle: true },
      { kind: 'add_counters', what: { quantifier: 'that' }, counter: '+1/+1', amount: { thisTurn: { on: 'enters', what: { quantifier: 'a', types: ['land'], controller: 'you' } } } },
    ] }]),
  };
  it('the fetched land is counted', () => {
    const g = new LiveTable(CARDS, [['Sprout'], ['Bear']], records).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Sprout') });
    toQuestion(g);
    expect(g.question).toMatchObject({ kind: 'search', seat: 0 });
    answer(g, [among(g)[0]]);
    settle(g);
    const land = g.field('Forest')[0];
    expect(land).toBeTruthy();
    expect(g.t.cards[land].counters['+1/+1']).toBe(1);
  });
});

describe('devour (702.82)', () => {
  const CARDS = {
    ...BASE,
    Maw: ['Creature — Leviathan', '', ['1', '1']] as CardSpec,
    Glutton: ['Creature — Dragon', '', ['1', '1']] as CardSpec,
    Martyr: ['Creature — Cleric', 'When this creature dies, you gain 3 life.', ['1', '1']] as CardSpec,
  };
  const records = {
    Maw: rec('Maw', 'Creature — Leviathan', [{ kind: 'keyword', name: 'devour', param: 'land 2' }], ['1', '1']),
    Glutton: rec('Glutton', 'Creature — Dragon', [{ kind: 'keyword', name: 'devour', param: '1' }], ['1', '1']),
  };
  it('devour [quality] N: asks which of those permanents to sacrifice, N counters for each (702.82c)', () => {
    const g = new LiveTable(CARDS, [['Maw', 'Forest', 'Forest', 'Bear'], ['Bear']], records).put(0, 'Forest', 'Forest', 'Bear').act({ kind: 'start' });
    const lands = g.field('Forest');
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Maw') });
    toQuestion(g);
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0, min: 0, max: 2 });
    expect(g.question!.text).toMatch(/devour land 2/);
    expect([...among(g)].sort()).toEqual([...lands].sort());
    answer(g, lands);
    settle(g);
    expect(g.t.cards[g.field('Maw')[0]].counters['+1/+1']).toBe(4);
    expect(g.field('Forest')).toHaveLength(0);
    expect(g.t.players[0].zones.graveyard).toEqual(expect.arrayContaining(lands));
    expect(g.field('Bear')).toHaveLength(1);
  });
  it('devour N: creatures; what it devoured was sacrificed and died (its own trigger happens)', () => {
    const g = new LiveTable(CARDS, [['Glutton', 'Martyr', 'Forest'], ['Bear']], records).put(0, 'Martyr', 'Forest').act({ kind: 'start' });
    const life = g.t.players[0].life;
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Glutton') });
    toQuestion(g);
    expect(among(g)).toEqual(g.field('Martyr'));
    answer(g, g.field('Martyr'));
    settle(g);
    expect(g.t.cards[g.field('Glutton')[0]].counters['+1/+1']).toBe(1);
    expect(g.field('Martyr')).toHaveLength(0);
    expect(g.t.players[0].life).toBe(life + 3);
  });
  it('sacrificing nothing is allowed: no counters', () => {
    const g = new LiveTable(CARDS, [['Glutton', 'Bear'], ['Bear']], records).put(0, 'Bear').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Glutton') });
    toQuestion(g);
    answer(g, []);
    settle(g);
    expect(g.t.cards[g.field('Glutton')[0]].counters['+1/+1'] ?? 0).toBe(0);
    expect(g.field('Bear')).toHaveLength(1);
  });
});

describe('a cost change made by a resolving effect (601.2f)', () => {
  const CARDS = { ...BASE, Decree: ['Sorcery', ''] as CardSpec, Trinket: ['Artifact', '', undefined, 1, '{1}'] as CardSpec, Cub: ['Creature — Bear', '', ['1', '1'], 1, '{1}'] as CardSpec };
  const records = {
    Decree: rec('Decree', 'Sorcery', [{ kind: 'spell', effects: [{ kind: 'rule', rule: { kind: 'cost_change', what: { quantifier: 'each', noun: 'spell', notTypes: ['creature'] }, delta: '+{2}', who: 'opponent' }, duration: 'until_your_next_turn' }] }]),
  };
  it('"your opponents\' noncreature spells cost {2} more until your next turn" needs no one chosen', () => {
    const g = new LiveTable(CARDS, [['Decree', 'Trinket'], ['Trinket', 'Cub']], records).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Decree') });
    settle(g);
    expect(notes(g)).not.toMatch(/who\?/);
    const view = { table: g.t, overlay: g.snap.overlay };
    expect(spellCost(view, g.behaviourOf, 1, g.hand('Trinket', 1))!.total).toBe(3);
    expect(spellCost(view, g.behaviourOf, 1, g.hand('Cub', 1))!.total).toBe(1);
    expect(spellCost(view, g.behaviourOf, 0, g.hand('Trinket'))!.total).toBe(1);
  });
});

describe('"if it was attacking" about a creature that died (603.10a)', () => {
  const CARDS = { ...BASE, Chief: ['Creature — Human', '', ['1', '1']] as CardSpec };
  const records = {
    Chief: rec('Chief', 'Creature — Human', [{ kind: 'triggered', event: { on: 'dies', what: { quantifier: 'another', types: ['creature'], controller: 'you' } }, effects: [
      { kind: 'if', condition: { kind: 'that_is', what: { quantifier: 'that', is: ['attacking'] } }, then: [{ kind: 'draw', who: 'you', amount: 1 }], else: [{ kind: 'damage', to: 'each_opponent', amount: 1 }] },
    ] }], ['1', '1']),
  };
  const zap = (g: LiveTable) => {
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Zap') });
    if (g.snap.pending) answer(g, g.field('Bear'));
    settle(g);
  };
  it('it was not attacking: the other half happens, nobody is asked', () => {
    const g = new LiveTable(CARDS, [['Chief', 'Bear', 'Zap'], ['Ogre']], records).put(0, 'Chief', 'Bear').act({ kind: 'start' });
    const life = g.t.players[1].life, library = g.t.players[0].zones.library.length;
    zap(g);
    expect(g.snap.pending).toBeFalsy();
    expect(g.field('Bear')).toHaveLength(0);
    expect(g.t.players[1].life).toBe(life - 1);
    expect(g.t.players[0].zones.library).toHaveLength(library);
  });
  it('it was attacking as it died: draw, nobody is asked', () => {
    const g = new LiveTable(CARDS, [['Chief', 'Bear', 'Zap'], ['Ogre']], records).put(0, 'Chief', 'Bear').act({ kind: 'start' });
    const life = g.t.players[1].life, library = g.t.players[0].zones.library.length;
    toQuestion(g);
    answer(g, g.field('Bear'));
    expect(g.t.step).toBe('declare_attackers');
    zap(g);
    expect(g.snap.pending).toBeFalsy();
    expect(g.field('Bear')).toHaveLength(0);
    expect(g.t.players[0].zones.library).toHaveLength(library - 1);
    expect(g.t.players[1].life).toBe(life);
  });
});

describe('"any other target" (115.3)', () => {
  const CARDS = { ...BASE, Fork: ['Instant', ''] as CardSpec };
  const records = {
    Fork: rec('Fork', 'Instant', [{ kind: 'spell', effects: [
      { kind: 'damage', to: 'any_target', amount: 1 },
      { kind: 'damage', to: { quantifier: 'another_target', anyTypes: ['creature', 'planeswalker', 'battle'], orPlayer: 'any' }, amount: 1 },
    ] }]),
  };
  it('the second target can\'t be the first one, player or creature', () => {
    const g = new LiveTable(CARDS, [['Fork', 'Fork'], ['Bear']], records).put(1, 'Bear').act({ kind: 'start' });
    const bear = g.field('Bear', 1)[0];
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Fork') });
    expect(among(g)).toEqual(expect.arrayContaining(['p0', 'p1', bear]));
    answer(g, ['p1']);
    expect(among(g)).toEqual(expect.arrayContaining(['p0', bear]));
    expect(among(g)).not.toContain('p1');
    answer(g, [bear]);
    settle(g);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Fork') });
    answer(g, [bear]);
    expect(among(g)).not.toContain(bear);
    expect(among(g)).toContain('p1');
  });
});

describe('a number of targets that depends on the player the same spell targets (601.2c)', () => {
  const CARDS = { ...BASE, Harvest: ['Instant', ''] as CardSpec, Cub: ['Creature — Bear', '', ['1', '1']] as CardSpec };
  const records = {
    Harvest: rec('Harvest', 'Instant', [{ kind: 'spell', effects: [
      { kind: 'target', who: 'target_opponent' },
      { kind: 'return_from_graveyard', what: { quantifier: 'up_to_target', countAmount: { countOf: { quantifier: 'each', noun: 'permanent', types: ['creature'], controller: 'target_player' } }, noun: 'card', zone: 'graveyard', controller: 'you' }, to: 'hand' },
    ] }]),
  };
  it('"up to X target cards, where X is the creatures that player controls": counted as the cards are chosen', () => {
    const g = new LiveTable(CARDS, [['Harvest', 'Bear', 'Ogre', 'Cub'], ['Bear', 'Cub']], records).put(1, 'Bear', 'Cub');
    const yard = [g.hand('Bear'), g.hand('Ogre'), g.hand('Cub')];
    setup(g, 0, yard, 'graveyard');
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Harvest') });
    if (/player|opponent/i.test(g.question?.text ?? '') && among(g).includes('p1')) answer(g, ['p1']);
    expect(notes(g)).not.toMatch(/can't work out how many/);
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0, min: 0, max: 2 });
    expect([...among(g)].sort()).toEqual([...yard].sort());
    answer(g, yard.slice(0, 2));
    settle(g);
    expect(g.t.players[0].zones.hand).toEqual(expect.arrayContaining(yard.slice(0, 2)));
    expect(g.t.players[0].zones.graveyard).toContain(yard[2]);
  });
});

describe('a cost reduction of the card\'s own that looks at its targets (601.2f)', () => {
  const CARDS = { ...BASE, Denial: ['Instant', '', undefined, 2, '{2}'] as CardSpec };
  const records = {
    Denial: rec('Denial', 'Instant', [
      { kind: 'spell', effects: [{ kind: 'counter_spell', what: { quantifier: 'target', noun: 'spell_or_ability', targets: { quantifier: 'a', controller: 'you', noun: 'permanent' } } }] },
      { kind: 'static', zone: 'stack', effect: { kind: 'cost_change', what: { quantifier: 'this' }, delta: '-{2}', condition: { kind: 'that_is', what: { quantifier: 'this', noun: 'spell', targets: { quantifier: 'a', noun: 'spell_or_ability', targets: { quantifier: 'a', controller: 'you', types: ['creature'], stat: { stat: 'power', op: '>=', value: 4 } } } } } } },
    ]),
  };
  it('the engine can\'t judge it before the targets are chosen: it says so instead of dropping it', () => {
    const g = new LiveTable(CARDS, [['Denial', 'Ogre'], ['Bear']], records).put(0, 'Ogre').act({ kind: 'start' });
    const cost = spellCost({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf, 0, g.hand('Denial'))!;
    expect(cost.total).toBe(2);
    expect(cost.unsure?.[0]).toMatch(/Denial: it costs \{2\} less if its own condition holds .*what the spell targets.*pay \{2\} less by hand/);
  });
});

describe('put onto the battlefield attacking: a planeswalker may be what it attacks (508.4)', () => {
  const CARDS = { ...BASE, Caller: ['Creature — Human', '', ['1', '1']] as CardSpec, Walker: ['Legendary Planeswalker — Test', ''] as CardSpec };
  const records = {
    Caller: rec('Caller', 'Creature — Human', [{ kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'this' } }, effects: [
      { kind: 'move', what: { quantifier: 'each', noun: 'card', types: ['creature'], zone: 'graveyard', controller: 'you' }, from: 'graveyard', to: 'battlefield', tapped: true, attacking: 'chosen' },
    ] }], ['1', '1']),
  };
  it('with one opponent who controls a planeswalker, its controller is asked which', () => {
    const g = new LiveTable(CARDS, [['Caller', 'Bear'], ['Walker']], records).put(0, 'Caller').put(1, 'Walker');
    const bear = g.hand('Bear');
    setup(g, 0, [bear], 'graveyard');
    const walker = g.field('Walker', 1)[0];
    g.t = apply(g.t, { type: 'counter', seat: 1, iid: walker, kind: 'loyalty', delta: 5 });
    g.act({ kind: 'start' });
    toQuestion(g);
    answer(g, g.field('Caller'));
    // The Caller itself attacks the player.
    if (g.question?.kind === 'choose_option') answer(g, 0);
    run(g, () => /enters attacking/.test(g.question?.text ?? '') || g.t.step === 'main2');
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0, min: 1, max: 1 });
    expect(g.question!.text).toMatch(/which player or planeswalker\? \(508\.4\)/);
    expect(among(g)).toEqual(['p1', walker]);
    answer(g, [walker]);
    const life = g.t.players[1].life;
    run(g, () => g.t.step === 'main2');
    // The Bear's 2 damage came off the planeswalker's loyalty, not its controller's life.
    expect(g.t.cards[walker].counters.loyalty).toBe(3);
    expect(g.t.players[1].life).toBeGreaterThanOrEqual(life - 1);
  });
  it('with one opponent and no planeswalker there is nothing to ask', () => {
    const g = new LiveTable(CARDS, [['Caller', 'Bear'], ['Bear']], records).put(0, 'Caller');
    const bear = g.hand('Bear');
    setup(g, 0, [bear], 'graveyard');
    g.act({ kind: 'start' });
    const life = g.t.players[1].life;
    toQuestion(g);
    answer(g, g.field('Caller'));
    run(g, () => g.t.step === 'main2');
    expect(g.t.players[1].life).toBe(life - 3);
  });
});

describe('an effect that says to play a land when that player can\'t (305.2b, 305.3, 101.2)', () => {
  const CARDS = { ...BASE, Vault: ['Artifact', ''] as CardSpec, Ban: ['Enchantment', ''] as CardSpec };
  const records = {
    Vault: rec('Vault', 'Artifact', [
      { kind: 'keyword', name: 'hideaway', param: '3' },
      { kind: 'activated', costs: [], effects: [{ kind: 'cast_free', who: 'you', what: { quantifier: 'a', noun: 'card', zone: 'exile', exiledWith: 'this' }, mode: 'play', optional: true }], isManaAbility: false },
    ]),
    Ban: rec('Ban', 'Enchantment', [{ kind: 'static', effect: { kind: 'cant', who: 'you', action: 'play_lands' } }]),
  };
  /** A Vault with a land hidden under it, its "play the exiled card" ability resolving. */
  const open = (hand: string[], before: (g: LiveTable) => void = () => {}) => {
    const g = new LiveTable(CARDS, [['Vault', ...hand], ['Bear']], records).put(0, 'Vault', ...hand.filter((n) => n === 'Ban')).act({ kind: 'start' });
    const vault = g.field('Vault')[0];
    const abilities = g.behaviourOf('Vault')!.faces[0].abilities;
    g.act({ kind: 'put_ability', seat: 0, iid: vault, index: abilities.findIndex((a) => a.kind === 'triggered') });
    toQuestion(g);
    answer(g, [among(g)[0]]);
    settle(g);
    before(g);
    g.act({ kind: 'activate', seat: 0, iid: vault, index: abilities.findIndex((a) => a.kind === 'activated') });
    toQuestion(g);
    return g;
  };
  it('with a land play left on your turn, the hidden land is played', () => {
    const g = open([]);
    const hidden = g.t.players[0].zones.exile[0];
    expect(g.question).toMatchObject({ kind: 'may', seat: 0 });
    answer(g, true);
    expect(g.t.players[0].zones.battlefield).toContain(hidden);
  });
  it('"you can\'t play lands": it stays exiled, and only its owner is told why', () => {
    const g = open(['Ban']);
    const hidden = g.t.players[0].zones.exile[0];
    expect(g.question).toMatchObject({ kind: 'choose_option', seat: 0, options: ["It is a land and you can't play a land now (Ban says you can't play lands): leave it exiled"] });
    // What everyone reads says nothing about the card.
    expect(g.snap.pending!.text).not.toMatch(/land/i);
    answer(g, 0);
    settle(g);
    expect(g.t.players[0].zones.exile).toEqual([hidden]);
    expect(g.t.cards[hidden].faceDown).toBe(true);
    expect(notes(g)).not.toMatch(/land/i);
  });
  it('the land for the turn was already played: it stays exiled (305.2b)', () => {
    const g = open(['Forest'], (t) => t.act({ kind: 'play_land', seat: 0, iid: t.hand('Forest') }));
    const hidden = g.t.players[0].zones.exile[0];
    expect(g.question).toMatchObject({ kind: 'choose_option', seat: 0 });
    expect((g.question as { options: string[] }).options[0]).toMatch(/305\.2b/);
    answer(g, 0);
    expect(g.t.players[0].zones.exile).toEqual([hidden]);
  });
});

describe('suspend is not run by the engine, and it says so (702.62a)', () => {
  const CARDS = { ...BASE, Sleeper: ['Creature — Beast', '', ['9', '7']] as CardSpec };
  const records = { Sleeper: rec('Sleeper', 'Creature — Beast', [{ kind: 'keyword', name: 'suspend', param: '3—{R}' }], ['9', '7']) };
  it('casting a card with suspend from the hand says how to suspend it by hand instead', () => {
    const g = new LiveTable(CARDS, [['Sleeper'], ['Bear']], records).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Sleeper') });
    expect(notes(g)).toMatch(/Sleeper: the engine doesn't run suspend 3—\{R\} .*by hand.*\(702\.62a\)/);
  });
  it('a suspended card is named at its owner\'s upkeep, with what to do', () => {
    const g = new LiveTable(CARDS, [['Sleeper'], ['Bear']], records);
    const iid = g.hand('Sleeper');
    setup(g, 0, [iid], 'exile');
    g.t = apply(g.t, { type: 'counter', seat: 0, iid, kind: 'time', delta: 2 });
    g.act({ kind: 'start' });
    expect(g.t.cards[iid].counters.time).toBe(2);
    run(g, () => g.t.turn === 3 && g.t.step === 'main1');
    expect(notes(g)).toMatch(/Sleeper is suspended with 2 time counters: the engine doesn't run suspend — remove one by hand now \(702\.62a\)/);
  });
});
