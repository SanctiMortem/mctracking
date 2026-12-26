/**
 * Effects that used to be left "by hand", at the live table: phasing (702.26), regeneration
 * (701.15), transform (701.28), "when you do" (603.12), removing and moving counters, effects on a
 * player (protection, a locked life total, extra land plays), skipped steps (614.10), choices a
 * permanent remembers (607), Class levels (716), emblems (114), damage dealt by another source,
 * and "them" after "for each".
 *
 * Made-up cards; records are given directly (the vocabulary of rules/behaviour/types.ts), so each
 * test pins what the engine does with that record.
 */
import { apply } from '@/game';
import { charsFor } from '@/rules/engine/characteristics';
import type { Ability, CardBehaviour, Effect } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec } from './liveTable';

const rec = (name: string, abilities: Ability[], more: { name: string; abilities: Ability[] }[] = []): CardBehaviour =>
  ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }, ...more] }) as unknown as CardBehaviour;
const spell = (name: string, effects: Effect[]) => rec(name, [{ kind: 'spell', effects }]);
const etb = (effects: Effect[], more: Partial<Extract<Ability, { kind: 'triggered' }>> = {}): Ability => ({ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects, ...more });

const BASE: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2],
  Ogre: ['Creature — Ogre', '', ['4', '4'], 4],
  Elf: ['Creature — Elf Druid', '', ['1', '1'], 1],
  Wrath: ['Sorcery', 'Destroy all creatures.'],
  Shock: ['Instant', 'Shock deals 2 damage to any target.'],
  Murder: ['Instant', 'Destroy target creature.'],
  'Holy Strength': ['Enchantment — Aura', 'Enchant creature\nEnchanted creature gets +1/+2.'],
};

/** Answer the question being asked, or pass priority, until the stack is empty and nothing is asked. */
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
const phased = (g: LiveTable, seat = 0) => (g.t.players[seat].zones.phased ?? []).map((i) => g.t.defs[g.t.cards[i].defId].name);
const names = (g: LiveTable, zone: 'battlefield' | 'graveyard' | 'hand' | 'exile' | 'command', seat = 0) => g.t.players[seat].zones[zone].map((i) => g.t.defs[g.t.cards[i].defId].name);
const notes = (g: LiveTable) => g.snap.notes.join('\n');

describe('phasing (702.26)', () => {
  const CARDS = { ...BASE, Vanish: ['Instant', ''] as CardSpec, Watcher: ['Creature — Spirit', '', ['1', '1']] as CardSpec };
  const records = {
    Vanish: spell('Vanish', [{ kind: 'phase_out', what: { quantifier: 'each', noun: 'permanent', controller: 'you' } }]),
    // "Whenever a creature leaves the battlefield, you gain 1 life": must NOT see phasing.
    Watcher: rec('Watcher', [{ kind: 'triggered', event: { on: 'leaves', what: { quantifier: 'another', types: ['creature'] } }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }]),
  };

  it('permanents phase out with their counters and Auras, nothing triggers, and a board wipe misses them', () => {
    const g = new LiveTable(CARDS, [['Vanish', 'Bear', 'Holy Strength', 'Forest'], ['Wrath', 'Watcher', 'Ogre']], records);
    g.put(0, 'Bear', 'Holy Strength', 'Forest').put(1, 'Watcher', 'Ogre');
    const bear = g.field('Bear')[0], aura = g.field('Holy Strength')[0];
    for (const e of [{ type: 'attach' as const, seat: 0, iid: aura, to: bear }, { type: 'counter' as const, seat: 0, iid: bear, kind: '+1/+1', delta: 3 }]) { g.t = apply(g.t, e); g.log.push(e); }
    g.act({ kind: 'start' });
    cast(g, 'Vanish'); settle(g);
    expect(names(g, 'battlefield')).toEqual([]);
    expect(phased(g).sort()).toEqual(['Bear', 'Forest', 'Holy Strength']);
    // 702.26d: not a zone change. The opponent's "whenever a creature leaves" didn't trigger.
    expect(g.t.players[1].life).toBe(40);
    // Still the same objects: counters and the attachment are kept.
    expect(g.t.cards[bear].counters['+1/+1']).toBe(3);
    expect(g.t.cards[aura].attachedTo).toBe(bear);

    // The opponent's turn: Wrath destroys their own creatures; the phased-out Bear doesn't exist for it.
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    settle(g, () => []);
    expect(g.t.activeSeat).toBe(1);
    cast(g, 'Wrath', 1); settle(g);
    expect(names(g, 'graveyard', 1).sort()).toEqual(['Ogre', 'Watcher', 'Wrath']);
    expect(phased(g).sort()).toEqual(['Bear', 'Forest', 'Holy Strength']);

    // Our untap step (502.1): they phase in, before untapping, with everything as it was.
    g.act({ kind: 'advance', seat: 1, until: 'next_turn' });
    settle(g, () => []);
    expect(g.t.activeSeat).toBe(0);
    expect(phased(g)).toEqual([]);
    expect(names(g, 'battlefield').sort()).toEqual(['Bear', 'Forest', 'Holy Strength']);
    expect(g.t.cards[bear].counters['+1/+1']).toBe(3);
    expect(g.t.cards[aura].attachedTo).toBe(bear);
    // Replaying the log rebuilds the same table (sync, undo).
    expect(g.replayed().players[0].zones.battlefield).toEqual(g.t.players[0].zones.battlefield);
  });
});

describe('regeneration (701.15)', () => {
  const CARDS = { ...BASE, Troll: ['Creature — Troll', '', ['2', '2']] as CardSpec, Smite: ['Instant', ''] as CardSpec };
  const records = {
    Troll: rec('Troll', [{ kind: 'activated', costs: [{ kind: 'mana', mana: '{G}' }], effects: [{ kind: 'regenerate', what: { quantifier: 'this' } }], isManaAbility: false }]),
    Smite: spell('Smite', [{ kind: 'destroy', what: { quantifier: 'target', types: ['creature'] }, noRegenerate: true }]),
  };

  it('a regenerated creature that would be destroyed is tapped and stays; the shield is used up', () => {
    const g = new LiveTable(CARDS, [['Troll', 'Murder', 'Murder']], records);
    g.put(0, 'Troll').act({ kind: 'start' });
    const troll = g.field('Troll')[0];
    g.act({ kind: 'activate', seat: 0, iid: troll, index: 0, pay: { self: true } }); settle(g);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Murder'), pay: { self: true } }); settle(g, (q) => (q.kind === 'choose_objects' ? [troll] : true));
    expect(names(g, 'battlefield')).toEqual(['Troll']);
    expect(g.t.cards[troll].tapped).toBe(true);
    expect(notes(g)).toMatch(/Troll regenerated/);
    // The shield is gone: a second Murder destroys it.
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Murder'), pay: { self: true } }); settle(g, (q) => (q.kind === 'choose_objects' ? [troll] : true));
    expect(names(g, 'graveyard')).toContain('Troll');
  });

  it('lethal damage is destruction too (704.5g); "can\'t be regenerated" gets through', () => {
    const g = new LiveTable(CARDS, [['Troll', 'Shock', 'Smite']], records);
    g.put(0, 'Troll').act({ kind: 'start' });
    const troll = g.field('Troll')[0];
    g.act({ kind: 'activate', seat: 0, iid: troll, index: 0, pay: { self: true } }); settle(g);
    cast(g, 'Shock'); settle(g, (q) => (q.kind === 'choose_objects' ? [troll] : true));
    expect(names(g, 'battlefield')).toEqual(['Troll']);
    expect(g.snap.overlay.damage[troll]).toBeUndefined(); // its damage was removed
    g.act({ kind: 'activate', seat: 0, iid: troll, index: 0, pay: { self: true } });
    // (it is tapped, but regeneration has no {T} in its cost)
    settle(g);
    cast(g, 'Smite'); settle(g, (q) => (q.kind === 'choose_objects' ? [troll] : true));
    expect(names(g, 'graveyard')).toContain('Troll');
  });
});

describe('"when you do" (603.12)', () => {
  const CARDS = { ...BASE, Offerer: ['Creature — Cleric', '', ['1', '1']] as CardSpec };
  const records = {
    // "When this enters, you may sacrifice another creature. When you do, this deals 3 damage to target creature."
    Offerer: rec('Offerer', [etb([
      { kind: 'may', who: 'you', effects: [{ kind: 'sacrifice', who: 'you', what: { quantifier: 'another', types: ['creature'] } }] },
      { kind: 'reflexive', effects: [{ kind: 'damage', to: { quantifier: 'target', types: ['creature'] }, amount: 3 }] },
    ])]),
  };

  it('doing it puts a new trigger on the stack with its own target, chosen then', () => {
    const g = new LiveTable(CARDS, [['Offerer', 'Elf'], ['Bear']], records);
    g.put(0, 'Elf').put(1, 'Bear').act({ kind: 'start' });
    cast(g, 'Offerer');
    const bear = g.field('Bear', 1)[0];
    let askedTarget = false;
    settle(g, (q) => {
      if (q.kind === 'may') return true;
      if (q.kind === 'choose_objects' && q.among.includes(bear)) { askedTarget = true; return [bear]; }
      return q.kind === 'choose_objects' ? q.among.slice(0, 1) : true;
    });
    expect(names(g, 'graveyard')).toContain('Elf');
    expect(askedTarget).toBe(true);
    expect(names(g, 'graveyard', 1)).toEqual(['Bear']); // 3 damage on a 2/2
  });

  it('not doing it makes no trigger', () => {
    const g = new LiveTable(CARDS, [['Offerer', 'Elf'], ['Bear']], records);
    g.put(0, 'Elf').put(1, 'Bear').act({ kind: 'start' });
    cast(g, 'Offerer');
    settle(g, (q) => (q.kind === 'may' ? false : []));
    expect(names(g, 'battlefield').sort()).toEqual(['Elf', 'Offerer']);
    expect(names(g, 'battlefield', 1)).toEqual(['Bear']);
  });
});

describe('counters: removed and moved', () => {
  const CARDS = { ...BASE, Shifter: ['Sorcery', ''] as CardSpec, Cleanser: ['Sorcery', ''] as CardSpec };
  const records = {
    // "Move all +1/+1 counters from target creature onto another target creature" kept simple: from this's target to a chosen one.
    Shifter: spell('Shifter', [{ kind: 'move_counters', from: { quantifier: 'target', types: ['creature'] }, to: { quantifier: 'chosen', types: ['creature'], controller: 'you' }, counter: '+1/+1', amount: 'all' }]),
    Cleanser: spell('Cleanser', [{ kind: 'remove_counters', what: { quantifier: 'each', types: ['creature'] }, counter: '+1/+1', amount: 'all' }]),
  };

  it('moving counters takes them off one creature and puts them on another', () => {
    const g = new LiveTable(CARDS, [['Shifter', 'Bear', 'Ogre']], records);
    g.put(0, 'Bear', 'Ogre');
    const bear = g.field('Bear')[0], ogre = g.field('Ogre')[0];
    g.t = apply(g.t, { type: 'counter', seat: 0, iid: bear, kind: '+1/+1', delta: 4 });
    g.act({ kind: 'start' });
    cast(g, 'Shifter');
    settle(g, (q) => (q.kind === 'choose_objects' ? (q.text.includes('move the counters') ? [ogre] : [bear]) : true));
    expect(g.t.cards[bear].counters['+1/+1'] ?? 0).toBe(0);
    expect(g.t.cards[ogre].counters['+1/+1']).toBe(4);
  });

  it('removing all counters of a kind', () => {
    const g = new LiveTable(CARDS, [['Cleanser', 'Bear', 'Ogre']], records);
    g.put(0, 'Bear', 'Ogre');
    for (const n of ['Bear', 'Ogre']) g.t = apply(g.t, { type: 'counter', seat: 0, iid: g.field(n)[0], kind: '+1/+1', delta: 2 });
    g.act({ kind: 'start' });
    cast(g, 'Cleanser'); settle(g);
    expect(g.t.cards[g.field('Bear')[0]].counters['+1/+1'] ?? 0).toBe(0);
    expect(g.t.cards[g.field('Ogre')[0]].counters['+1/+1'] ?? 0).toBe(0);
  });
});

describe('effects on a player', () => {
  const CARDS = { ...BASE, Sanctuary: ['Instant', ''] as CardSpec, Drain: ['Sorcery', ''] as CardSpec, Bounty: ['Sorcery', ''] as CardSpec, Blind: ['Sorcery', ''] as CardSpec, Reset: ['Sorcery', ''] as CardSpec, Doom: ['Sorcery', ''] as CardSpec };
  const records = {
    Sanctuary: spell('Sanctuary', [
      { kind: 'rule', rule: { kind: 'cant', who: 'you', action: 'life_change' }, duration: 'until_your_next_turn' },
      { kind: 'grant_player', who: 'you', keywords: ['protection from everything'], duration: 'until_your_next_turn' },
      { kind: 'exile', what: { quantifier: 'this' } },
    ]),
    Drain: spell('Drain', [{ kind: 'lose_life', who: 'each_opponent', amount: 5 }, { kind: 'gain_life', who: 'you', amount: 5 }]),
    Bounty: spell('Bounty', [{ kind: 'extra_land', who: 'you', amount: 1, duration: 'end_of_turn' }]),
    Blind: spell('Blind', [{ kind: 'skip', who: 'each_opponent', step: 'combat', next: true }]),
    Reset: spell('Reset', [{ kind: 'set_life', who: 'you', amount: 7 }]),
    Doom: spell('Doom', [{ kind: 'lose_game', who: 'target_opponent' }]),
  };

  it('"your life total can\'t change until your next turn": losing and gaining life do nothing, then it ends', () => {
    const g = new LiveTable(CARDS, [['Sanctuary'], ['Drain', 'Drain']], records);
    g.act({ kind: 'start' });
    cast(g, 'Sanctuary'); settle(g);
    // "Exile this": the spell's own card is exiled, not put into the graveyard.
    expect(names(g, 'exile')).toEqual(['Sanctuary']);
    expect(g.snap.overlay.playerEffects?.some((e) => e.seat === 0 && e.keywords?.includes('protection from everything'))).toBe(true);
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' }); settle(g, () => []);
    cast(g, 'Drain', 1); settle(g);
    expect(g.t.players[0].life).toBe(40); // can't change
    expect(g.t.players[1].life).toBe(45);
    // Our next turn: it ended.
    g.act({ kind: 'advance', seat: 1, until: 'next_turn' }); settle(g, () => []);
    expect(g.snap.overlay.playerEffects ?? []).toEqual([]);
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' }); settle(g, () => []);
    cast(g, 'Drain', 1); settle(g);
    expect(g.t.players[0].life).toBe(35);
  });

  it('an additional land play this turn', () => {
    const g = new LiveTable(CARDS, [['Bounty', 'Forest', 'Forest', 'Forest']], records);
    g.act({ kind: 'start' });
    g.act({ kind: 'play_land', seat: 0, iid: g.hand('Forest') });
    expect(g.refusal({ kind: 'play_land', seat: 0, iid: g.hand('Forest') })).toBeTruthy();
    cast(g, 'Bounty'); settle(g);
    g.act({ kind: 'play_land', seat: 0, iid: g.hand('Forest') });
    expect(names(g, 'battlefield')).toEqual(['Forest', 'Forest']);
    expect(g.refusal({ kind: 'play_land', seat: 0, iid: g.hand('Forest') })).toBeTruthy();
  });

  it('"skips their next combat phase": the turn goes from main 1 to main 2, once', () => {
    const g = new LiveTable(CARDS, [['Blind'], ['Bear']], records);
    g.put(1, 'Bear').act({ kind: 'start' });
    cast(g, 'Blind'); settle(g);
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' }); settle(g, () => []);
    expect(g.t.activeSeat).toBe(1);
    expect(g.t.step).toBe('main1');
    g.act({ kind: 'pass', seat: 1 });
    for (let i = 0; i < 6 && g.t.step === 'main1' && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 1 });
    expect(g.t.step).toBe('main2'); // no combat, and nobody was asked to attack
    expect(g.snap.overlay.skips ?? []).toEqual([]);
  });

  it('"your life total becomes 7" is losing the difference (119.5)', () => {
    const g = new LiveTable(CARDS, [['Reset']], records);
    g.act({ kind: 'start' });
    cast(g, 'Reset'); settle(g);
    expect(g.t.players[0].life).toBe(7);
  });

  it('"target opponent loses the game"', () => {
    const g = new LiveTable(CARDS, [['Doom'], [], []], records);
    g.act({ kind: 'start' });
    cast(g, 'Doom'); settle(g, (q) => (q.kind === 'choose_objects' ? ['p2'] : true));
    expect(g.t.players[2].lost).toBe('card_effect');
    expect(g.t.players[1].lost).toBeUndefined();
  });
});

describe('choices a permanent remembers (607, 614.12)', () => {
  const CARDS = { ...BASE, Banner: ['Artifact', ''] as CardSpec, Purge: ['Sorcery', ''] as CardSpec };
  const records = {
    // "As this enters, choose a creature type. Creatures you control of the chosen type get +1/+1."
    Banner: rec('Banner', [
      { kind: 'replacement', effect: { kind: 'as_enters_choose', choice: 'creature_type' } },
      { kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'each', types: ['creature'], controller: 'you', ofChosen: 'creature_type' }, power: 1, toughness: 1, layer: '7c' } },
    ]),
    // "Choose a creature type. Creatures that aren't of the chosen type get -3/-3 until end of turn."
    Purge: spell('Purge', [
      { kind: 'choose', who: 'you', choice: 'creature_type' },
      { kind: 'pump', what: { quantifier: 'each', types: ['creature'], notOfChosen: 'creature_type' }, power: -3, toughness: -3, duration: 'end_of_turn' },
    ]),
  };
  const pick = (type: string) => (q: NonNullable<LiveTable['question']>) => (q.kind === 'choose_option' ? q.options.indexOf(type) : true);

  it('"as it enters, choose a creature type": asked, remembered, and "of the chosen type" uses it', () => {
    const g = new LiveTable(CARDS, [['Banner', 'Bear', 'Elf']], records);
    g.put(0, 'Bear', 'Elf').act({ kind: 'start' });
    cast(g, 'Banner');
    settle(g, (q) => { if (q.kind === 'choose_option') { expect(q.options).toEqual(expect.arrayContaining(['Bear', 'Druid', 'Elf'])); return q.options.indexOf('Elf'); } return true; });
    const banner = g.field('Banner')[0];
    expect(g.t.cards[banner].chosen).toEqual({ creature_type: 'Elf' });
    const chars = charsFor({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf);
    expect(chars(g.field('Elf')[0])?.power).toBe(2);
    expect(chars(g.field('Bear')[0])?.power).toBe(2); // not an Elf: unchanged
    expect(notes(g)).not.toMatch(/choose a creature type/);
  });

  it('a spell\'s own choice: creatures not of the chosen type shrink, the chosen ones don\'t', () => {
    const g = new LiveTable(CARDS, [['Purge', 'Bear', 'Elf'], ['Ogre']], records);
    g.put(0, 'Bear', 'Elf').put(1, 'Ogre').act({ kind: 'start' });
    cast(g, 'Purge'); settle(g, pick('Elf'));
    expect(names(g, 'battlefield')).toEqual(['Elf']);   // the Bear (2/2 − 3) died
    expect(names(g, 'graveyard').sort()).toEqual(['Bear', 'Purge']);
    expect(names(g, 'battlefield', 1)).toEqual(['Ogre']); // 4/4 − 3 = 1/1
  });
});

describe('Class levels (716)', () => {
  const CARDS = { ...BASE, Lessons: ['Enchantment — Class', ''] as CardSpec };
  const records = {
    Lessons: rec('Lessons', [
      { kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'each', types: ['creature'], controller: 'you' }, power: 1, toughness: 0, layer: '7c' } },
      { kind: 'activated', costs: [{ kind: 'mana', mana: '{1}' }], effects: [{ kind: 'level_up', to: 2 }], isManaAbility: false, timing: 'sorcery' },
      { kind: 'triggered', event: { on: 'level_reached', level: 2 }, effects: [{ kind: 'draw', who: 'you', amount: 1 }] },
      { kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'each', types: ['creature'], controller: 'you' }, power: 0, toughness: 2, layer: '7c' }, level: 2 },
      { kind: 'activated', costs: [{ kind: 'mana', mana: '{2}' }], effects: [{ kind: 'level_up', to: 3 }], isManaAbility: false, timing: 'sorcery' },
    ]),
  };

  it('level 2 abilities work only from level 2; "level 3" needs level 2 first; "becomes level 2" triggers', () => {
    const g = new LiveTable(CARDS, [['Lessons', 'Bear']], records);
    g.put(0, 'Lessons', 'Bear').act({ kind: 'start' });
    const cls = g.field('Lessons')[0], bear = g.field('Bear')[0];
    const chars = () => charsFor({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf)(bear);
    expect([chars()?.power, chars()?.toughness]).toEqual([3, 2]);
    expect(g.refusal({ kind: 'activate', seat: 0, iid: cls, index: 4, pay: { self: true } })).toMatch(/level/);
    const hand = g.t.players[0].zones.hand.length;
    g.act({ kind: 'activate', seat: 0, iid: cls, index: 1, pay: { self: true } }); settle(g);
    expect(g.t.cards[cls].chosen?.level).toBe('2');
    expect([chars()?.power, chars()?.toughness]).toEqual([3, 4]);
    expect(g.t.players[0].zones.hand.length).toBe(hand + 1); // "when this becomes level 2, draw a card"
    expect(g.refusal({ kind: 'activate', seat: 0, iid: cls, index: 1, pay: { self: true } })).toMatch(/level/);
    g.act({ kind: 'activate', seat: 0, iid: cls, index: 4, pay: { self: true } }); settle(g);
    expect(g.t.cards[cls].chosen?.level).toBe('3');
  });
});

describe('emblems (114)', () => {
  const CARDS = { ...BASE, Sage: ['Sorcery', ''] as CardSpec };
  const records = {
    // "You get an emblem with 'Whenever you cast a creature spell, draw a card.'"
    Sage: spell('Sage', [{ kind: 'emblem', who: 'you', abilities: [{ kind: 'triggered', event: { on: 'cast', what: { quantifier: 'a', types: ['creature'], noun: 'spell' }, who: 'you' }, effects: [{ kind: 'draw', who: 'you', amount: 1 }] }] }]),
  };
  it('the emblem sits in the command zone and its trigger works', () => {
    const g = new LiveTable(CARDS, [['Sage', 'Bear']], records);
    g.act({ kind: 'start' });
    cast(g, 'Sage'); settle(g);
    expect(names(g, 'command')).toEqual(['Sage emblem']);
    const hand = g.t.players[0].zones.hand.length;
    cast(g, 'Bear'); settle(g);
    expect(names(g, 'battlefield')).toEqual(['Bear']);
    expect(g.t.players[0].zones.hand.length).toBe(hand - 1 + 1); // the Bear left the hand, the emblem drew one
  });
});

describe('damage dealt by another source, and "them"', () => {
  const CARDS = { ...BASE, Ignite: ['Sorcery', ''] as CardSpec, Volley: ['Sorcery', ''] as CardSpec, Mimic: ['Enchantment', ''] as CardSpec, Squad: ['Sorcery', 'Create two 1/1 white Soldier creature tokens.'] as CardSpec, Tapout: ['Sorcery', ''] as CardSpec };
  const records = {
    // "Target creature you control deals damage equal to its power to each other creature and each opponent."
    Ignite: spell('Ignite', [
      { kind: 'damage', source: { quantifier: 'target', types: ['creature'], controller: 'you' }, to: { quantifier: 'another_each', types: ['creature'] }, amount: { stat: 'power', of: { quantifier: 'that' } } },
      { kind: 'damage', source: { quantifier: 'that' }, to: 'each_opponent', amount: { stat: 'power', of: { quantifier: 'that' } } },
    ]),
    // "Each creature you control deals 1 damage to target creature."
    Volley: spell('Volley', [{ kind: 'damage', source: { quantifier: 'each', types: ['creature'], controller: 'you' }, to: { quantifier: 'target', types: ['creature'] }, amount: 1 }]),
    // "Whenever one or more tokens your opponents control enter, for each of them, create a tapped token that's a copy of it."
    Mimic: rec('Mimic', [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'one_or_more', is: ['token'], controller: 'opponent' } },
      effects: [{ kind: 'for_each', of: { quantifier: 'that' }, effects: [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'copy', types: [], copyOf: { quantifier: 'that' }, tapped: true } }] }] }]),
    // "Create two tapped 1/1 Soldier tokens."
    Tapout: spell('Tapout', [{ kind: 'create_token', who: 'you', amount: 2, token: { name: 'Soldier', power: '1', toughness: '1', types: ['creature'], tapped: true } }]),
  };

  it('a creature deals damage equal to its power to each other creature and each opponent', () => {
    const g = new LiveTable(CARDS, [['Ignite', 'Ogre', 'Bear'], ['Bear', 'Ogre']], records);
    g.put(0, 'Ogre', 'Bear').put(1, 'Bear', 'Ogre').act({ kind: 'start' });
    const ogre = g.field('Ogre')[0];
    cast(g, 'Ignite'); settle(g, (q) => (q.kind === 'choose_objects' ? [ogre] : true));
    expect(names(g, 'battlefield')).toEqual(['Ogre']);       // our Bear took 4; the Ogre didn't hit itself
    expect(names(g, 'battlefield', 1)).toEqual([]);          // their Bear and Ogre took 4 each
    expect(g.t.players[1].life).toBe(36);
    expect(g.t.players[0].life).toBe(40);
  });

  it('each creature you control deals 1 damage to the target', () => {
    const g = new LiveTable(CARDS, [['Volley', 'Bear', 'Bear', 'Elf'], ['Ogre']], records);
    g.put(0, 'Bear', 'Bear', 'Elf').put(1, 'Ogre').act({ kind: 'start' });
    const ogre = g.field('Ogre', 1)[0];
    cast(g, 'Volley'); settle(g, (q) => (q.kind === 'choose_objects' ? [ogre] : true));
    expect(g.snap.overlay.damage[ogre]).toBe(3);
  });

  it('"for each of them": only the tokens that entered are copied, and the copies enter tapped', () => {
    const g = new LiveTable(CARDS, [['Mimic', 'Bear'], ['Squad', 'Ogre']], records);
    g.put(0, 'Mimic', 'Bear').put(1, 'Ogre').act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' }); settle(g, () => []);
    cast(g, 'Squad', 1); settle(g);
    const mine = g.t.players[0].zones.battlefield.map((i) => ({ name: g.t.defs[g.t.cards[i].defId].name, tapped: g.t.cards[i].tapped, token: g.t.cards[i].isToken }));
    expect(mine.filter((c) => c.token)).toEqual([{ name: 'Soldier', tapped: true, token: true }, { name: 'Soldier', tapped: true, token: true }]);
    // Nothing else was copied (not the Ogre, not our own Bear or the enchantment itself).
    expect(mine.filter((c) => !c.token).map((c) => c.name).sort()).toEqual(['Bear', 'Mimic']);
  });

  it('tokens created tapped enter tapped', () => {
    const g = new LiveTable(CARDS, [['Tapout']], records);
    g.act({ kind: 'start' });
    cast(g, 'Tapout'); settle(g);
    expect(g.t.players[0].zones.battlefield.map((i) => g.t.cards[i].tapped)).toEqual([true, true]);
  });
});

describe('transform (701.28) and player counters', () => {
  it('a player gets energy counters; a single-faced permanent told to transform stays as it is', () => {
    const CARDS = { ...BASE, Charge: ['Sorcery', ''] as CardSpec };
    const g = new LiveTable(CARDS, [['Charge', 'Bear']], {
      Charge: spell('Charge', [{ kind: 'add_counters', what: 'you', counter: 'energy', amount: 3 }, { kind: 'transform', what: { quantifier: 'each', types: ['creature'] } }]),
    });
    g.put(0, 'Bear').act({ kind: 'start' });
    cast(g, 'Charge'); settle(g);
    expect(g.t.players[0].counters).toEqual({ energy: 3 });
    expect(g.t.cards[g.field('Bear')[0]].faceIndex).toBe(0);
    expect(notes(g)).not.toMatch(/by hand/);
  });
});

describe('more effects the engine does itself', () => {
  const CARDS = { ...BASE, Ritual: ['Instant', ''] as CardSpec, Summons: ['Sorcery', ''] as CardSpec, Revive: ['Sorcery', ''] as CardSpec, Bidding: ['Sorcery', ''] as CardSpec, Assault: ['Enchantment', ''] as CardSpec };
  const records = {
    // "Add {B}{B}{B}."
    Ritual: spell('Ritual', [{ kind: 'add_mana', produces: ['{B}{B}{B}'] }]),
    // "Search your library and/or graveyard for a creature card and put it onto the battlefield. Then shuffle."
    Summons: spell('Summons', [{ kind: 'search_library', who: 'you', what: { quantifier: 'a', types: ['creature'], noun: 'card' }, to: 'battlefield', alsoFrom: ['graveyard'], shuffle: true }]),
    // "Return up to two target creature cards from your graveyard to the battlefield. Put a deathtouch counter on either of them."
    Revive: spell('Revive', [
      { kind: 'return_from_graveyard', what: { quantifier: 'up_to_target', count: 2, types: ['creature'], noun: 'card', zone: 'graveyard', controller: 'you' }, to: 'battlefield' },
      { kind: 'add_counters', what: { quantifier: 'one_of_those' }, counter: 'deathtouch', amount: 1 },
    ]),
    // "Each player chooses a creature type. Each player returns all creature cards of a type chosen this way from their graveyard to the battlefield."
    Bidding: spell('Bidding', [
      { kind: 'choose', who: 'each_player', choice: 'creature_type' },
      { kind: 'return_from_graveyard', what: { quantifier: 'each', types: ['creature'], noun: 'card', zone: 'graveyard', ofChosen: 'creature_type' }, to: 'battlefield', underControlOf: 'its_owner' },
    ]),
    // "{1}: Untap all creatures you control. After this main phase, there is an additional combat phase followed by an additional main phase. Activate only as a sorcery."
    Assault: rec('Assault', [{ kind: 'activated', costs: [{ kind: 'mana', mana: '{1}' }], effects: [{ kind: 'untap', what: { quantifier: 'each', types: ['creature'], controller: 'you' } }, { kind: 'extra_combat', thenMainPhase: true }], isManaAbility: false, timing: 'sorcery' }]),
  };
  const toYard = (g: LiveTable, seat: number, ...cards: string[]) => { for (const n of cards) { const e = { type: 'move' as const, seat, iids: [g.hand(n, seat)], to: 'graveyard' as const }; g.t = apply(g.t, e); g.log.push(e); } };

  it('a ritual puts its mana into the floating pool', () => {
    const g = new LiveTable(CARDS, [['Ritual']], records);
    g.act({ kind: 'start' });
    cast(g, 'Ritual'); settle(g);
    expect(g.snap.pool?.['0']).toMatchObject({ B: 3 });
    expect(notes(g)).not.toMatch(/by hand/);
  });

  it('searching the library and/or graveyard offers both; a card found in the graveyard moves from there', () => {
    const g = new LiveTable(CARDS, [['Summons', 'Ogre']], records);
    toYard(g, 0, 'Ogre');
    g.act({ kind: 'start' });
    const ogre = g.t.players[0].zones.graveyard[0];
    cast(g, 'Summons');
    settle(g, (q) => { if (q.kind === 'search') { expect(q.among).toContain(ogre); return [ogre]; } return q.kind === 'choose_option' ? 0 : true; });
    expect(names(g, 'battlefield')).toEqual(['Ogre']);
    expect(names(g, 'graveyard')).toEqual(['Summons']);
  });

  it('"one of them" gets the counter: the player picks which of the returned creatures', () => {
    const g = new LiveTable(CARDS, [['Revive', 'Bear', 'Ogre']], records);
    toYard(g, 0, 'Bear', 'Ogre');
    g.act({ kind: 'start' });
    const [bear, ogre] = g.t.players[0].zones.graveyard;
    cast(g, 'Revive');
    settle(g, (q) => (q.kind === 'choose_objects' ? (q.text.includes('which of them') ? [ogre] : [bear, ogre]) : true));
    expect(names(g, 'battlefield').sort()).toEqual(['Bear', 'Ogre']);
    expect(g.t.cards[ogre].counters.deathtouch).toBe(1);
    expect(g.t.cards[bear].counters.deathtouch ?? 0).toBe(0);
    expect(charsFor({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf)(ogre)?.keywords).toContain('deathtouch');
  });

  it('each player chooses a creature type; creatures of any chosen type come back, the others don\'t', () => {
    const g = new LiveTable(CARDS, [['Bidding', 'Bear', 'Ogre'], ['Elf', 'Bear']], records);
    toYard(g, 0, 'Bear', 'Ogre'); toYard(g, 1, 'Elf', 'Bear');
    g.act({ kind: 'start' });
    cast(g, 'Bidding');
    settle(g, (q) => (q.kind === 'choose_option' ? q.options.indexOf(q.seat === 0 ? 'Bear' : 'Elf') : true));
    expect(names(g, 'battlefield').sort()).toEqual(['Bear']);          // our Ogre stays in the graveyard
    expect(names(g, 'graveyard').sort()).toEqual(['Bidding', 'Ogre']);
    expect(names(g, 'battlefield', 1).sort()).toEqual(['Bear', 'Elf']); // both types were chosen by someone
  });

  it('an additional combat phase after this main phase, followed by an additional main phase', () => {
    const g = new LiveTable({ ...CARDS, Knight: ['Creature — Knight', 'Vigilance', ['2', '2']] }, [['Assault', 'Knight']], records);
    g.put(0, 'Assault', 'Knight').act({ kind: 'start' });
    const knight = g.field('Knight')[0];
    g.act({ kind: 'activate', seat: 0, iid: g.field('Assault')[0], index: 0, pay: { self: true } }); settle(g);
    let attacks = 0;
    const mains: string[] = [];
    for (let i = 0; i < 40 && g.t.turn === 1; i++) {
      const q = g.question;
      if (q) {
        const attack = q.kind === 'choose_objects' && q.among.includes(knight);
        if (attack) { attacks++; mains.push(`combat ${attacks}`); }
        g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: attack ? [knight] : [] });
        continue;
      }
      if (g.t.step === 'main2' && mains[mains.length - 1] !== 'main') mains.push('main');
      if (g.t.step === 'end') break;
      g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    // Combat, a main phase, combat again, a main phase again.
    expect(mains).toEqual(['combat 1', 'main', 'combat 2', 'main']);
    expect(g.snap.overlay.goldfish?.life).toBe(36);
  });
});

describe('quoted abilities gained for a while (613.1f)', () => {
  it('"gains \'Whenever this attacks, you gain 2 life\' until end of turn": the trigger works this turn only', () => {
    const CARDS = { ...BASE, Bless: ['Instant', ''] as CardSpec, Knight: ['Creature — Knight', 'Vigilance', ['2', '2']] as CardSpec };
    const g = new LiveTable(CARDS, [['Bless', 'Knight']], {
      Bless: spell('Bless', [{ kind: 'grant', what: { quantifier: 'target', types: ['creature'] }, keywords: [], abilities: [{ kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'this' } }, effects: [{ kind: 'gain_life', who: 'you', amount: 2 }] }], duration: 'end_of_turn' }]),
    });
    g.put(0, 'Knight').act({ kind: 'start' });
    const knight = g.field('Knight')[0];
    cast(g, 'Bless'); settle(g, (q) => (q.kind === 'choose_objects' ? [knight] : true));
    expect(notes(g)).not.toMatch(/by hand/);
    for (let i = 0; i < 30 && g.t.step !== 'main2'; i++) {
      const q = g.question;
      if (q) { g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: q.kind === 'choose_objects' && q.among.includes(knight) ? [knight] : [] }); continue; }
      g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    expect(g.t.players[0].life).toBe(42);
  });
});
