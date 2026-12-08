/**
 * Dying, leaving and being sacrificed at the live table: "dies" abilities look back at the board as
 * it was (603.10a), so creatures that die together all see each other; a creature exiled instead of
 * dying doesn't "die" but does "leave"; tokens die like cards and then cease to exist (704.5d); a
 * delayed "sacrifice it" loses track of a creature that left and came back (400.7); undying and
 * persist return the card with its counter, once.
 *
 * Made-up cards; records given directly.
 */
import type { Ability, CardBehaviour } from '@/rules/behaviour/types';
import { board, cast, chars, commander, deploy, type CardSpec, etb, expectReplays, kw, life, names, notes, picking, rec, settle, setup, spell, table, toStep, toTurn, type Q } from './liveZonesKit';

const dies = (what: Extract<Ability, { kind: 'triggered' }>['event'] extends infer E ? (E extends { on: 'dies' } ? E['what'] : never) : never, effects: Extract<Ability, { kind: 'triggered' }>['effects']): Ability => ({ kind: 'triggered', event: { on: 'dies', what }, effects });

const CARDS: Record<string, CardSpec> = {
  Artist: ['Creature — Vampire', '', ['0', '1'], 2],
  Watcher: ['Creature — Spirit', '', ['1', '1'], 2],
  Mourner: ['Creature — Cleric', '', ['1', '1'], 2],
  Tomb: ['Enchantment', '', undefined, 2],
  Altar: ['Artifact', '', undefined, 3],
  Butcher: ['Enchantment', '', undefined, 2],
  Edict: ['Sorcery', ''],
  Summon: ['Sorcery', ''],
  Sneak: ['Sorcery', ''],
  Blink: ['Instant', ''],
  Maker: ['Sorcery', ''],
  Phoenix: ['Creature — Phoenix', '', ['2', '2'], 3],
  Wolf: ['Creature — Wolf', '', ['2', '2'], 3],
  Scavenge: ['Instant', ''],
  Fatty: ['Creature — Beast', '', ['3', '3'], 4],
  Captain: ['Legendary Creature — Human', '', ['3', '3'], 3],
  Growth: ['Instant', ''],
  Pit: ['Instant', ''],
};
const records: Record<string, CardBehaviour> = {
  // "Whenever this or another creature dies, target player loses 1 life and you gain 1 life."
  Artist: rec('Artist', [dies({ quantifier: 'this_or_another', types: ['creature'] }, [{ kind: 'lose_life', who: 'target_player', amount: 1 }, { kind: 'gain_life', who: 'you', amount: 1 }])]),
  // "Whenever another creature leaves the battlefield, you gain 1 life."
  Watcher: rec('Watcher', [{ kind: 'triggered', event: { on: 'leaves', what: { quantifier: 'another', types: ['creature'] } }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }]),
  // "Whenever another creature you control dies, you gain 2 life."
  Mourner: rec('Mourner', [dies({ quantifier: 'another', types: ['creature'], controller: 'you' }, [{ kind: 'gain_life', who: 'you', amount: 2 }])]),
  // "If a card or token would be put into a graveyard from anywhere, exile it instead."
  Tomb: rec('Tomb', [{ kind: 'replacement', effect: { kind: 'instead', event: { on: 'put_into_graveyard', what: { quantifier: 'a' }, from: 'anywhere' }, effects: [{ kind: 'exile', what: { quantifier: 'that' } }] } }]),
  // "Sacrifice a creature: you gain 1 life."
  Altar: rec('Altar', [{ kind: 'activated', costs: [{ kind: 'sacrifice', what: { quantifier: 'a', types: ['creature'] } }], effects: [{ kind: 'gain_life', who: 'you', amount: 1 }], isManaAbility: false }]),
  // "Whenever you sacrifice a permanent, each opponent loses 1 life."
  Butcher: rec('Butcher', [{ kind: 'triggered', event: { on: 'sacrifices', who: 'you', what: { quantifier: 'a', noun: 'permanent' } }, effects: [{ kind: 'lose_life', who: 'each_opponent', amount: 1 }] }]),
  // "Target player sacrifices a creature."
  Edict: spell('Edict', [{ kind: 'sacrifice', who: 'target_player', what: { quantifier: 'a', types: ['creature'] } }]),
  // "Create a 3/1 Elemental creature token. Sacrifice it at the beginning of the next end step."
  Summon: spell('Summon', [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Elemental', power: '3', toughness: '1', types: ['creature', 'Elemental'] } }, { kind: 'delayed', event: { on: 'step', step: 'end', whose: 'next' }, effects: [{ kind: 'sacrifice', who: 'you', what: { quantifier: 'that' } }] }]),
  // "Put a creature card from your hand onto the battlefield. Sacrifice it at the beginning of the next end step."
  Sneak: spell('Sneak', [{ kind: 'move', what: { quantifier: 'a', types: ['creature'], noun: 'card', zone: 'hand', controller: 'you' }, from: 'hand', to: 'battlefield' }, { kind: 'delayed', event: { on: 'step', step: 'end', whose: 'next' }, effects: [{ kind: 'sacrifice', who: 'you', what: { quantifier: 'that' } }] }]),
  Blink: spell('Blink', [{ kind: 'exile', what: { quantifier: 'target', types: ['creature'], controller: 'you' } }, { kind: 'move', what: { quantifier: 'that' }, from: 'exile', to: 'battlefield', underControlOf: 'you' }]),
  Maker: spell('Maker', [{ kind: 'create_token', who: 'you', amount: 2, token: { name: 'Soldier', power: '1', toughness: '1', types: ['creature', 'Soldier'] } }]),
  Phoenix: rec('Phoenix', [kw('undying')]),
  Wolf: rec('Wolf', [kw('persist')]),
  // "Exile target card from a graveyard."
  Scavenge: spell('Scavenge', [{ kind: 'exile', what: { quantifier: 'target', noun: 'card', zone: 'graveyard' } }]),
  // "When this dies, you gain life equal to its power."
  Fatty: rec('Fatty', [dies({ quantifier: 'this' }, [{ kind: 'gain_life', who: 'you', amount: { stat: 'power', of: { quantifier: 'this' } } }])]),
  Growth: spell('Growth', [{ kind: 'pump', what: { quantifier: 'target', types: ['creature'] }, power: 3, toughness: 3, duration: 'end_of_turn' }]),
  // "Exile target creature."
  Pit: spell('Pit', [{ kind: 'exile', what: { quantifier: 'target', types: ['creature'] } }]),
};
const hit = (g: ReturnType<typeof table>, seat: number) => (q: Q) => (q.kind === 'choose_objects' && q.among.includes(`p${seat}`) ? [`p${seat}`] : picking(g)(q));

describe('"dies" abilities look back (603.10a)', () => {
  it('a board wipe: every "whenever a creature dies" ability counts every creature that died with it, its own included', () => {
    const g = table(CARDS, [['Wrath', 'Artist', 'Artist', 'Bear', 'Ogre'], ['Elf', 'Mourner', 'Bear']], records);
    g.put(0, 'Artist', 'Artist', 'Bear', 'Ogre').put(1, 'Elf', 'Mourner', 'Bear').act({ kind: 'start' });
    cast(g, 'Wrath');
    settle(g, hit(g, 1));
    // Seven creatures died. Each Artist saw all seven: 14 triggers, each takes 1 from seat 1 and gives 1 to seat 0.
    // Seat 1's Mourner saw the two other creatures its controller lost: +2 +2.
    expect(life(g)).toEqual([40 + 14, 40 - 14 + 4]);
    expect(board(g)).toEqual([{ graveyard: ['Artist', 'Artist', 'Bear', 'Ogre', 'Wrath'] }, { graveyard: ['Bear', 'Elf', 'Mourner'] }]);
    expectReplays(g);
  });

  it('tokens die too: they trigger "dies", then cease to exist (704.5d)', () => {
    const g = table(CARDS, [['Maker', 'Wrath', 'Artist']], records);
    g.put(0, 'Artist').act({ kind: 'start' });
    cast(g, 'Maker'); settle(g);
    expect(names(g, 'battlefield').sort()).toEqual(['Artist', 'Soldier', 'Soldier']);
    cast(g, 'Wrath'); settle(g, hit(g, -1));
    // Three deaths seen by the Artist: the goldfish lost 3, we gained 3. No token is left anywhere.
    expect(life(g)).toEqual([43]);
    expect(g.snap.overlay.goldfish?.life).toBe(37);
    expect(board(g)).toEqual([{ graveyard: ['Artist', 'Maker', 'Wrath'] }]);
    expect(Object.values(g.t.cards).filter((c) => c.isToken)).toEqual([]);
    expectReplays(g);
  });

  it('last known information: "when this dies, gain life equal to its power" uses its power as it died (counters and pumps included)', () => {
    const g = table(CARDS, [['Fatty', 'Growth', 'Murder']], records);
    g.put(0, 'Fatty');
    const fatty = g.field('Fatty')[0];
    setup(g, { type: 'counter', seat: 0, iid: fatty, kind: '+1/+1', delta: 2 });
    g.act({ kind: 'start' });
    cast(g, 'Growth', 0, [fatty]); settle(g);
    expect(chars(g, fatty)).toMatchObject({ power: 8, toughness: 8 });
    cast(g, 'Murder', 0, [fatty]); settle(g);
    expect(life(g)).toEqual([48]);
    expect(notes(g)).not.toMatch(/by hand/);
    expectReplays(g);
  });
});

describe('exiled instead of dying', () => {
  it('"would be put into a graveyard → exile it instead": the creature doesn\'t die ("dies" is silent) but it does leave ("leaves" triggers)', () => {
    const g = table(CARDS, [['Tomb', 'Artist', 'Watcher', 'Bear', 'Murder', 'Maker']], records);
    g.put(0, 'Tomb', 'Artist', 'Watcher', 'Bear').act({ kind: 'start' });
    cast(g, 'Murder', 0, [g.field('Bear')[0]]); settle(g, hit(g, -1));
    // The Bear and the Murder itself were exiled. Watcher: +1. Artist: nothing.
    expect(board(g)).toEqual([{ battlefield: ['Artist 0/1', 'Tomb', 'Watcher 1/1'], exile: ['Bear', 'Murder'], hand: ['Maker'] }]);
    expect(life(g)).toEqual([41]);
    expect(g.snap.overlay.goldfish?.life ?? 40).toBe(40);
    expectReplays(g);
  });

  it('a creature exiled by a spell never died: no "dies" trigger, a "leaves" trigger', () => {
    const g = table(CARDS, [['Pit', 'Artist', 'Watcher', 'Bear']], records);
    g.put(0, 'Artist', 'Watcher', 'Bear').act({ kind: 'start' });
    cast(g, 'Pit', 0, [g.field('Bear')[0]]); settle(g, hit(g, -1));
    expect(board(g)).toEqual([{ battlefield: ['Artist 0/1', 'Watcher 1/1'], graveyard: ['Pit'], exile: ['Bear'] }]);
    expect(life(g)).toEqual([41]);
    expectReplays(g);
  });

  it('a commander that dies did die: "dies" triggers, then its owner chooses the command zone (903.9a), asked once', () => {
    const g = table(CARDS, [['Murder', 'Artist'], ['Captain']], records);
    const cap = commander(g, 'Captain', 1);
    deploy(g, cap).put(0, 'Artist').act({ kind: 'start' });
    const asked: string[] = [];
    cast(g, 'Murder', 0, [cap]);
    settle(g, (q) => { if (q.kind === 'may') { asked.push(`${q.seat}:${q.text}`); return true; } return hit(g, 1)(q); });
    expect(asked.length).toBe(1);
    expect(asked[0]).toMatch(/^1:.*command zone/);
    expect(board(g)).toEqual([{ battlefield: ['Artist 0/1'], graveyard: ['Murder'] }, { command: ['Captain'] }]);
    expect(life(g)).toEqual([41, 39]);
    expectReplays(g);
  });
});

describe('sacrifice', () => {
  it('as a cost and as an effect, both are sacrifices: "whenever you sacrifice" sees each, and the creature dies', () => {
    const g = table(CARDS, [['Altar', 'Butcher', 'Bear', 'Elf', 'Edict', 'Artist'], ['Ogre']], records);
    g.put(0, 'Altar', 'Butcher', 'Bear', 'Elf', 'Artist').put(1, 'Ogre').act({ kind: 'start' });
    // A cost: the Bear is gone before anyone can respond; Butcher and Artist trigger.
    g.act({ kind: 'activate', seat: 0, iid: g.field('Altar')[0], index: 0, pay: { self: true } });
    settle(g, (q) => (q.kind === 'choose_objects' && q.among.includes(g.field('Bear')[0] ?? '') ? [g.field('Bear')[0]] : hit(g, 1)(q)));
    expect(board(g)[0].graveyard).toEqual(['Bear']);
    // Altar +1, Artist +1 / -1, Butcher -1.
    expect(life(g)).toEqual([42, 38]);
    // An effect, on the opponent: they choose (their only creature); it's their sacrifice, not ours: Butcher is silent.
    cast(g, 'Edict', 0, [{ seat: 1 }]); settle(g, hit(g, 1));
    expect(board(g)).toEqual([{ battlefield: ['Altar', 'Artist 0/1', 'Butcher', 'Elf 1/1'], graveyard: ['Bear', 'Edict'] }, { graveyard: ['Ogre'] }]);
    expect(life(g)).toEqual([43, 37]);
    expectReplays(g);
  });

  it('"sacrifice it at the beginning of the next end step": the token made is sacrificed then', () => {
    const g = table(CARDS, [['Summon', 'Artist']], records);
    g.put(0, 'Artist').act({ kind: 'start' });
    cast(g, 'Summon'); settle(g);
    expect(board(g)[0].battlefield).toEqual(['Artist 0/1', 'Elemental 3/1 token']);
    toStep(g, 'end', hit(g, -1)); settle(g, hit(g, -1));
    expect(board(g)).toEqual([{ battlefield: ['Artist 0/1'], graveyard: ['Summon'] }]);
    expect(life(g)).toEqual([41]);
    expectReplays(g);
  });

  it('the delayed "sacrifice it" loses track of a creature that was flickered meanwhile (400.7): it stays', () => {
    for (const seats of [1, 2]) {
      const g = table(CARDS, seats === 1 ? [['Sneak', 'Ogre', 'Blink']] : [['Sneak', 'Ogre', 'Blink'], []], records);
      g.act({ kind: 'start' });
      cast(g, 'Sneak'); settle(g, picking(g, 'Ogre'));
      const ogre = g.field('Ogre')[0];
      expect(ogre).toBeDefined();
      cast(g, 'Blink', 0, [ogre]); settle(g);
      toStep(g, 'end'); settle(g);
      expect(board(g)[0]).toEqual({ battlefield: ['Ogre 4/4'], graveyard: ['Blink', 'Sneak'] });
      expectReplays(g);
    }
  });

  it('without the flicker, the creature put out that way is sacrificed at the end step', () => {
    const g = table(CARDS, [['Sneak', 'Ogre']], records);
    g.act({ kind: 'start' });
    cast(g, 'Sneak'); settle(g, picking(g, 'Ogre'));
    toStep(g, 'end'); settle(g);
    expect(board(g)).toEqual([{ graveyard: ['Ogre', 'Sneak'] }]);
    expectReplays(g);
  });
});

describe('undying and persist (702.93, 702.79)', () => {
  it('undying: it returns with a +1/+1 counter; with the counter on it, it stays dead the next time', () => {
    const g = table(CARDS, [['Phoenix', 'Murder', 'Murder']], records);
    g.put(0, 'Phoenix').act({ kind: 'start' });
    cast(g, 'Murder', 0, [g.field('Phoenix')[0]]); settle(g);
    expect(board(g)).toEqual([{ battlefield: ['Phoenix 3/3 +1/+1×1 undying'], graveyard: ['Murder'], hand: ['Murder'] }]);
    cast(g, 'Murder', 0, [g.field('Phoenix')[0]]); settle(g);
    expect(board(g)).toEqual([{ graveyard: ['Murder', 'Murder', 'Phoenix'] }]);
    expectReplays(g);
  });

  it('persist: it returns with a -1/-1 counter, under its OWNER\'s control even when it died stolen', () => {
    const g = table({ ...CARDS, Steal: ['Sorcery', ''] }, [['Steal', 'Murder'], ['Wolf']], { ...records, Steal: spell('Steal', [{ kind: 'gain_control', what: { quantifier: 'target', types: ['creature'] }, duration: 'end_of_turn' }]) });
    g.put(1, 'Wolf').act({ kind: 'start' });
    const wolf = g.field('Wolf', 1)[0];
    cast(g, 'Steal', 0, [wolf]); settle(g);
    cast(g, 'Murder', 0, [wolf]); settle(g);
    expect(board(g)).toEqual([{ graveyard: ['Murder', 'Steal'] }, { battlefield: ['Wolf 1/1 -1/-1×1 persist'] }]);
    expectReplays(g);
  });

  it('the card left the graveyard before the return resolved (exiled in response): it does not return', () => {
    const g = table(CARDS, [['Phoenix', 'Murder', 'Scavenge']], records);
    g.put(0, 'Phoenix').act({ kind: 'start' });
    const phoenix = g.field('Phoenix')[0];
    cast(g, 'Murder', 0, [phoenix]);
    g.act({ kind: 'pass', seat: 0 }); // Murder resolves; undying is on the stack
    expect(g.stackNames()).toEqual(['Phoenix']);
    cast(g, 'Scavenge', 0, [phoenix]); settle(g);
    expect(board(g)).toEqual([{ graveyard: ['Murder', 'Scavenge'], exile: ['Phoenix'] }]);
    expect(notes(g)).not.toMatch(/by hand/);
    expectReplays(g);
  });
});
void etb; void toTurn;

describe('"if it would die this turn, exile it instead" (614.1a)', () => {
  const MORE: Record<string, CardSpec> = { Sear: ['Instant', 'Sear deals 1 damage to any target. If a permanent dealt damage this way would die this turn, exile it instead.'] };

  it('read from the text: the creature that then dies this turn is exiled (no "dies" trigger); next turn the effect is over', () => {
    const g = table({ ...CARDS, ...MORE }, [['Sear', 'Sear', 'Shock', 'Murder', 'Artist', 'Bear', 'Ogre']], records);
    g.put(0, 'Artist', 'Bear', 'Ogre').act({ kind: 'start' });
    const bear = g.field('Bear')[0], ogre = g.field('Ogre')[0];
    cast(g, 'Sear', 0, [bear]); settle(g);
    expect(board(g)[0].battlefield).toEqual(['Artist 0/1', 'Bear 2/2', 'Ogre 4/4']);
    cast(g, 'Shock', 0, [bear]); settle(g, hit(g, -1));
    // Lethal damage: it would die → exiled instead. The Artist didn't trigger.
    expect(board(g)[0]).toMatchObject({ battlefield: ['Artist 0/1', 'Ogre 4/4'], exile: ['Bear'] });
    expect(life(g)).toEqual([40]);
    expect(notes(g)).not.toMatch(/by hand|doesn't know/);
    // The Ogre: hit this turn, but it dies only next turn → it dies normally.
    cast(g, 'Sear', 0, [ogre]); settle(g);
    toTurn(g, 0, hit(g, -1));
    cast(g, 'Murder', 0, [ogre]); settle(g, hit(g, -1));
    expect(board(g)[0]).toMatchObject({ battlefield: ['Artist 0/1'], exile: ['Bear'] });
    expect(board(g)[0].graveyard).toContain('Ogre');
    expect(life(g)).toEqual([41]);
    expectReplays(g);
  });
});
