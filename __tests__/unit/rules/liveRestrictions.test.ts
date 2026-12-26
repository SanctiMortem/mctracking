/**
 * "Can't" rules at the live table (101.2): can't cast spells, can't activate abilities, can't be
 * countered, doesn't untap (and stun counters, 122.1d), can't be sacrificed, can't have counters put
 * on it, can't draw more than one card each turn, can't win, players with hexproof and shroud.
 *
 * Made-up cards; records are given directly (the vocabulary of rules/behaviour/types.ts), so each
 * test pins what the engine does with that record. Every refusal names the card responsible.
 */
import { apply } from '@/game';
import type { TableEvent } from '@/game';
import type { Ability, CardBehaviour, Effect, StaticEffect } from '@/rules/behaviour/types';
import { timingProblem } from '@/rules/engine/timing';
import { LiveTable, type CardSpec } from './liveTable';

const rec = (name: string, abilities: Ability[]): CardBehaviour =>
  ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] }) as unknown as CardBehaviour;
const spell = (name: string, effects: Effect[]) => rec(name, [{ kind: 'spell', effects }]);
const stat = (effect: StaticEffect, more: Partial<Extract<Ability, { kind: 'static' }>> = {}): Ability => ({ kind: 'static', effect, ...more });

const BASE: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2],
  Ogre: ['Creature — Ogre', '', ['4', '4'], 4],
  Shock: ['Instant', 'Shock deals 2 damage to any target.'],
  Cancel: ['Instant', 'Counter target spell.'],
  Ambusher: ['Creature — Cat', 'Flash', ['2', '1'], 2],
  Pinger: ['Creature — Wizard', '{T}: Pinger deals 1 damage to any target.', ['1', '1'], 2],
  'Mana Elf': ['Creature — Elf Druid', '{T}: Add {G}.', ['1', '1'], 1],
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
const first = (q: NonNullable<LiveTable['question']>) => (q.kind === 'choose_objects' ? [q.among[0]] : true);
const cast = (g: LiveTable, name: string, seat = 0) => g.act({ kind: 'cast', seat, iid: g.hand(name, seat), pay: { self: true } });
const castNo = (g: LiveTable, name: string, seat = 0) => g.refusal({ kind: 'cast', seat, iid: g.hand(name, seat), pay: { self: true } });
const names = (g: LiveTable, zone: 'battlefield' | 'graveyard' | 'hand' | 'exile', seat = 0) => g.t.players[seat].zones[zone].map((i) => g.t.defs[g.t.cards[i].defId].name);
const notes = (g: LiveTable) => g.snap.notes.join('\n');
const by = (g: LiveTable, ...events: TableEvent[]) => { for (const e of events) { g.t = apply(g.t, e); g.log.push(e); } return g; };
/** Go to the next turn's first main phase: nobody attacks, every question gets "nothing", the stack resolves. */
function nextTurn(g: LiveTable) {
  const seat = g.t.activeSeat;
  for (let i = 0; i < 60; i++) {
    const sn = g.snap;
    if (g.t.activeSeat !== seat && g.t.step === 'main1' && !sn.pending && !sn.stack.items.length) return g;
    if (sn.pending) { g.act({ kind: 'answer', seat: sn.pending.seat, answer: [] as never }); continue; }
    if (sn.stack.items.length || sn.stack.priority !== g.t.activeSeat) { g.act({ kind: 'pass', seat: sn.stack.priority ?? 0 }); continue; }
    g.act({ kind: 'advance', seat: g.t.activeSeat, until: 'next_turn' });
  }
  throw new Error('the turn did not pass');
}
/** Gabo casts a Bear so that Ana gets priority with it on the stack. */
function givePriorityToAna(g: LiveTable) {
  cast(g, 'Bear');
  g.act({ kind: 'pass', seat: 0 });
  expect(g.snap.stack.priority).toBe(1);
}

describe("can't cast spells", () => {
  const CARDS = { ...BASE, Hush: ['Instant', ''] as CardSpec, Warden: ['Creature — Human', '', ['2', '2']] as CardSpec, Captain: ['Instant', ''] as CardSpec, Magistrate: ['Creature — Human', '', ['1', '3']] as CardSpec, Breaker: ['Creature — Cat', '', ['5', '4']] as CardSpec };
  const records = {
    // "Your opponents can't cast spells this turn."
    Hush: spell('Hush', [{ kind: 'rule', rule: { kind: 'cant', who: 'each_opponent', action: 'cast_spells' }, duration: 'end_of_turn' }]),
    // "During your turn, your opponents can't cast spells or activate abilities of artifacts, creatures, or enchantments."
    Warden: rec('Warden', [
      stat({ kind: 'cant', who: 'each_opponent', action: 'cast_spells', during: 'your_turn' }),
      stat({ kind: 'cant', who: 'each_opponent', what: { quantifier: 'each', noun: 'permanent', anyTypes: ['artifact', 'creature', 'enchantment'] }, action: 'activate_abilities', during: 'your_turn' }),
    ]),
    // "Your opponents can't cast noncreature spells this turn."
    Captain: spell('Captain', [{ kind: 'rule', rule: { kind: 'cant', who: 'each_opponent', action: 'cast_spells', what: { quantifier: 'each', noun: 'spell', notTypes: ['creature'] } }, duration: 'end_of_turn' }]),
    // "Your opponents can't cast spells from anywhere other than their hands."
    Magistrate: rec('Magistrate', [stat({ kind: 'cant', who: 'each_opponent', action: 'cast_spells', what: { quantifier: 'each', noun: 'spell', notCastFrom: ['hand'] } })]),
    // "Your opponents can't cast spells during combat."
    Breaker: rec('Breaker', [stat({ kind: 'cant', who: 'each_opponent', action: 'cast_spells', during: 'combat' })]),
  };

  it('"your opponents can\'t cast spells this turn": refused with the card\'s name, until the turn ends', () => {
    const g = new LiveTable(CARDS, [['Hush', 'Bear', 'Shock'], ['Shock', 'Bear']], records);
    g.act({ kind: 'start' });
    cast(g, 'Hush'); settle(g);
    givePriorityToAna(g);
    expect(castNo(g, 'Shock', 1)).toMatch(/You can't cast spells \(Hush\)/);
    // It's about the opponents only.
    g.act({ kind: 'pass', seat: 1 });
    expect(castNo(g, 'Shock', 0)).toBeNull();
    // Ana's own turn: the effect ended at cleanup.
    nextTurn(g);
    expect(g.t.activeSeat).toBe(1);
    expect(castNo(g, 'Bear', 1)).toBeNull();
  });

  it('a permanent\'s "during your turn, your opponents can\'t cast spells or activate abilities": only on that turn', () => {
    const g = new LiveTable(CARDS, [['Warden', 'Bear'], ['Shock', 'Pinger', 'Mana Elf', 'Forest']], records);
    g.put(0, 'Warden').put(1, 'Pinger', 'Mana Elf', 'Forest').act({ kind: 'start' });
    givePriorityToAna(g);
    expect(castNo(g, 'Shock', 1)).toMatch(/You can't cast spells during Gabo's turn \(Warden\)/);
    // Abilities of her creatures, mana abilities included (605.1a: they're activated abilities).
    expect(g.refusal({ kind: 'activate', seat: 1, iid: g.field('Pinger', 1)[0], index: 0 })).toMatch(/You can't activate abilities of Pinger during Gabo's turn \(Warden\)/);
    expect(g.refusal({ kind: 'activate', seat: 1, iid: g.field('Mana Elf', 1)[0], index: 0 })).toMatch(/can't activate abilities of Mana Elf/);
    // A land isn't an artifact, creature or enchantment.
    const forest = g.field('Forest', 1)[0];
    const landAbility = g.behaviourOf('Forest')!.faces[0].abilities.findIndex((a) => a.kind === 'activated');
    expect(g.refusal({ kind: 'activate', seat: 1, iid: forest, index: landAbility })).toBeNull();
    // Her own turn: all of it works again.
    g.act({ kind: 'pass', seat: 1 });
    nextTurn(g);
    expect(castNo(g, 'Shock', 1)).toBeNull();
    expect(g.refusal({ kind: 'activate', seat: 1, iid: g.field('Pinger', 1)[0], index: 0 })).toBeNull();
  });

  it('"can\'t cast noncreature spells": a creature spell with flash still goes', () => {
    const g = new LiveTable(CARDS, [['Captain', 'Bear'], ['Shock', 'Ambusher']], records);
    g.act({ kind: 'start' });
    cast(g, 'Captain'); settle(g);
    givePriorityToAna(g);
    expect(castNo(g, 'Shock', 1)).toMatch(/You can't cast noncreature spells \(Captain\)/);
    expect(castNo(g, 'Ambusher', 1)).toBeNull();
  });

  it('"can\'t cast spells from anywhere other than their hands": the graveyard is refused, the hand is fine', () => {
    const g = new LiveTable(CARDS, [['Magistrate', 'Bear'], ['Shock', 'Shock']], records);
    g.put(0, 'Magistrate');
    by(g, { type: 'move', seat: 1, iids: [g.hand('Shock', 1)], to: 'graveyard' });
    g.act({ kind: 'start' });
    givePriorityToAna(g);
    expect(g.refusal({ kind: 'cast', seat: 1, iid: g.find(1, 'Shock', 'graveyard'), pay: { self: true } })).toMatch(/You can't cast spells from anywhere but your hand \(Magistrate\)/);
    expect(castNo(g, 'Shock', 1)).toBeNull();
  });

  it('"your opponents can\'t cast spells during combat": refused in combat only', () => {
    const g = new LiveTable(CARDS, [['Breaker'], ['Shock']], records);
    g.put(0, 'Breaker').act({ kind: 'start' });
    g.act({ kind: 'pass', seat: 0 });
    if (g.snap.stack.priority === 1 && g.t.step === 'main1') { expect(castNo(g, 'Shock', 1)).toBeNull(); g.act({ kind: 'pass', seat: 1 }); }
    for (let i = 0; i < 6 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    g.act({ kind: 'answer', seat: 0, answer: [g.field('Breaker')[0]] });
    expect(g.t.step).toBe('declare_attackers');
    for (let i = 0; i < 4 && g.snap.stack.priority !== 1 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(g.snap.stack.priority).toBe(1);
    expect(castNo(g, 'Shock', 1)).toMatch(/You can't cast spells during combat \(Breaker\)/);
  });
});

describe('the card menu and the table are told', () => {
  const CARDS = { ...BASE, Hush: ['Instant', ''] as CardSpec, Vow: ['Enchantment', ''] as CardSpec, Tonic: ['Instant', 'You gain 3 life.'] as CardSpec, Jab: ['Instant', 'Each opponent loses 2 life.'] as CardSpec };
  const records = {
    Hush: spell('Hush', [{ kind: 'rule', rule: { kind: 'cant', who: 'each_opponent', action: 'cast_spells' }, duration: 'end_of_turn' }]),
    // "Your opponents can't gain life. Your life total can't change."
    Vow: rec('Vow', [stat({ kind: 'cant', who: 'each_opponent', action: 'gain_life' }), stat({ kind: 'cant', who: 'you', action: 'life_change' })]),
  };

  it('the menu\'s reason for a greyed-out Cast is the rule, with its card; the resolution says who can\'t cast', () => {
    const g = new LiveTable(CARDS, [['Hush', 'Bear'], ['Shock']], records);
    g.act({ kind: 'start' });
    cast(g, 'Hush'); settle(g);
    expect(notes(g)).toMatch(/Hush: Ana can't cast spells until end of turn/);
    const s = g.snap;
    const why = (seat: number, name: string) => timingProblem({ table: g.t, overlay: s.overlay }, { stack: s.stack, pending: s.pending, cleanupAgain: s.cleanupAgain }, g.behaviourOf, seat, g.hand(name, seat), { kind: 'cast' });
    expect(why(1, 'Shock')).toBe("You can't cast spells (Hush)");
    expect(why(0, 'Bear')).toBeNull();
  });

  it('life rules from a permanent\'s static abilities: opponents can\'t gain life, its controller\'s total can\'t change', () => {
    const g = new LiveTable(CARDS, [['Vow', 'Bear'], ['Tonic', 'Jab']], records);
    g.put(0, 'Vow').act({ kind: 'start' });
    givePriorityToAna(g);
    cast(g, 'Tonic', 1); settle(g);
    expect(g.t.players[1].life).toBe(40);
    expect(notes(g)).toMatch(/Ana's life total can't go up \(Vow\)/);
    nextTurn(g);
    cast(g, 'Jab', 1); settle(g);
    expect(g.t.players[0].life).toBe(40);
    expect(notes(g)).toMatch(/Gabo's life total can't go down \(Vow\)/);
  });
});

describe("can't activate abilities", () => {
  const CARDS = { ...BASE, Lockdown: ['Instant', ''] as CardSpec };
  const records = {
    // "Target permanent's activated abilities can't be activated this turn."
    Lockdown: spell('Lockdown', [{ kind: 'rule', rule: { kind: 'cant', what: { quantifier: 'target', noun: 'permanent' }, action: 'activate_abilities' }, duration: 'end_of_turn' }]),
  };

  it('"its activated abilities can\'t be activated this turn": that permanent only, named after the spell', () => {
    const g = new LiveTable(CARDS, [['Lockdown', 'Pinger', 'Mana Elf']], records);
    g.put(0, 'Pinger', 'Mana Elf').act({ kind: 'start' });
    const pinger = g.field('Pinger')[0];
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Lockdown'), pay: { self: true } });
    settle(g, (q) => (q.kind === 'choose_objects' ? [pinger] : true));
    expect(g.refusal({ kind: 'activate', seat: 0, iid: pinger, index: 0 })).toMatch(/You can't activate abilities of Pinger \(Lockdown\)/);
    expect(g.refusal({ kind: 'activate', seat: 0, iid: g.field('Mana Elf')[0], index: 0 })).toBeNull();
  });
});

describe("can't be countered", () => {
  const CARDS = { ...BASE, Titan: ['Creature — Giant', '', ['6', '6'], 6] as CardSpec, Grove: ['Enchantment', ''] as CardSpec, Veil: ['Instant', ''] as CardSpec };
  const records = {
    // "This spell can't be countered."
    Titan: rec('Titan', [stat({ kind: 'cant', what: { quantifier: 'this' }, action: 'be_countered' }, { zone: 'stack' })]),
    // "Creature spells you control can't be countered."
    Grove: rec('Grove', [stat({ kind: 'cant', what: { quantifier: 'each', types: ['creature'], noun: 'spell', controller: 'you' }, action: 'be_countered' })]),
    // "Spells you control can't be countered this turn."
    Veil: spell('Veil', [{ kind: 'rule', rule: { kind: 'cant', what: { quantifier: 'each', noun: 'spell', controller: 'you' }, action: 'be_countered' }, duration: 'end_of_turn' }]),
  };
  /** Gabo casts `name`; Ana answers with Cancel on it; everything resolves. */
  function counterIt(g: LiveTable, name: string) {
    cast(g, name);
    g.act({ kind: 'pass', seat: 0 });
    g.act({ kind: 'cast', seat: 1, iid: g.hand('Cancel', 1), pay: { self: true } });
    settle(g, first);
  }

  it('a spell that says so stays on the stack and resolves; an ordinary one is countered', () => {
    const g = new LiveTable(CARDS, [['Titan', 'Bear'], ['Cancel', 'Cancel']], records);
    g.act({ kind: 'start' });
    counterIt(g, 'Titan');
    expect(names(g, 'battlefield')).toEqual(['Titan']);
    expect(names(g, 'graveyard', 1)).toEqual(['Cancel']);
    expect(notes(g)).toMatch(/Titan can't be countered \(Titan\): it stays on the stack/);
    counterIt(g, 'Bear');
    expect(names(g, 'graveyard')).toEqual(['Bear']);
  });

  it('"creature spells you control can\'t be countered": creature spells yes, an instant no', () => {
    const g = new LiveTable(CARDS, [['Grove', 'Bear', 'Shock'], ['Cancel', 'Cancel']], records);
    g.put(0, 'Grove').act({ kind: 'start' });
    counterIt(g, 'Bear');
    expect(names(g, 'battlefield').sort()).toEqual(['Bear', 'Grove']);
    expect(notes(g)).toMatch(/Bear can't be countered \(Grove\)/);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Shock'), pay: { self: true } });
    g.act({ kind: 'answer', seat: 0, answer: ['p1'] });
    g.act({ kind: 'pass', seat: 0 });
    g.act({ kind: 'cast', seat: 1, iid: g.hand('Cancel', 1), pay: { self: true } });
    settle(g, first);
    expect(g.t.players[1].life).toBe(40);
    expect(names(g, 'graveyard').sort()).toEqual(['Shock']);
  });

  it('"spells you control can\'t be countered this turn": an effect on the player, for the turn', () => {
    const g = new LiveTable(CARDS, [['Veil', 'Bear'], ['Cancel']], records);
    g.act({ kind: 'start' });
    cast(g, 'Veil'); settle(g);
    counterIt(g, 'Bear');
    expect(names(g, 'battlefield')).toEqual(['Bear']);
    expect(notes(g)).toMatch(/Bear can't be countered \(Veil\)/);
  });
});

describe("doesn't untap (502.3), stun counters (122.1d)", () => {
  const CARDS = { ...BASE, Millstone: ['Artifact', ''] as CardSpec, Vault: ['Artifact', ''] as CardSpec, Muse: ['Creature — Spirit', '', ['2', '4']] as CardSpec };
  const records = {
    // "Creatures with power 3 or greater don't untap during their controllers' untap steps."
    Millstone: rec('Millstone', [stat({ kind: 'cant', what: { quantifier: 'each', types: ['creature'], stat: { stat: 'power', op: '>=', value: 3 } }, action: 'untap' })]),
    // "This doesn't untap during your untap step."
    Vault: rec('Vault', [stat({ kind: 'cant', what: { quantifier: 'this' }, action: 'untap' })]),
    // "Untap all permanents you control during each other player's untap step."
    Muse: rec('Muse', [stat({ kind: 'untap_during', what: { quantifier: 'each', noun: 'permanent', controller: 'you' }, when: 'each_other_untap_step' })]),
  };
  const tap = (g: LiveTable, seat: number, ...cards: string[]) => by(g, { type: 'tap', seat, iids: cards, tapped: true });
  const tapped = (g: LiveTable, iid: string) => g.t.cards[iid].tapped;
  /** Two turns on: back to seat 0's turn (its untap step happened). */
  const round = (g: LiveTable) => { nextTurn(g); nextTurn(g); return g; };

  it('big creatures and a "doesn\'t untap" artifact stay tapped; the rest untaps; the note names the card', () => {
    const g = new LiveTable(CARDS, [['Millstone', 'Vault', 'Bear', 'Ogre', 'Forest'], ['Bear']], records);
    g.put(0, 'Millstone', 'Vault', 'Bear', 'Ogre', 'Forest').act({ kind: 'start' });
    const [vault, bear, ogre, forest] = ['Vault', 'Bear', 'Ogre', 'Forest'].map((n) => g.field(n)[0]);
    tap(g, 0, vault, bear, ogre, forest);
    round(g);
    expect(g.t.activeSeat).toBe(0);
    expect([vault, bear, ogre, forest].map((x) => tapped(g, x))).toEqual([true, false, true, false]);
    expect(notes(g)).toMatch(/Ogre doesn't untap \(Millstone\)/);
    expect(notes(g)).toMatch(/Vault doesn't untap \(Vault\)/);
    expect(g.replayed()).toEqual(g.t);
  });

  it('a stun counter comes off instead of untapping, one each untap step', () => {
    const g = new LiveTable(CARDS, [['Bear', 'Ogre'], ['Bear']], records);
    g.put(0, 'Bear', 'Ogre').act({ kind: 'start' });
    const [bear, ogre] = [g.field('Bear')[0], g.field('Ogre')[0]];
    tap(g, 0, bear, ogre);
    by(g, { type: 'counter', seat: 0, iid: bear, kind: 'stun', delta: 2 });
    round(g);
    expect(tapped(g, bear)).toBe(true);
    expect(g.t.cards[bear].counters.stun).toBe(1);
    expect(tapped(g, ogre)).toBe(false);
    expect(notes(g)).toMatch(/Bear: a stun counter comes off instead of untapping \(122\.1d\)/);
    round(g);
    expect(tapped(g, bear)).toBe(true);
    expect(g.t.cards[bear].counters.stun ?? 0).toBe(0);
    round(g);
    expect(tapped(g, bear)).toBe(false);
  });

  it('a stunned permanent an effect would untap loses a counter instead', () => {
    const CARDS2 = { ...CARDS, Refresh: ['Instant', ''] as CardSpec };
    const g = new LiveTable(CARDS2, [['Bear', 'Refresh']], { ...records, Refresh: spell('Refresh', [{ kind: 'untap', what: { quantifier: 'each', types: ['creature'], controller: 'you' } } as Effect]) });
    g.put(0, 'Bear').act({ kind: 'start' });
    const bear = g.field('Bear')[0];
    tap(g, 0, bear);
    by(g, { type: 'counter', seat: 0, iid: bear, kind: 'stun', delta: 1 });
    cast(g, 'Refresh'); settle(g);
    expect(tapped(g, bear)).toBe(true);
    expect(g.t.cards[bear].counters.stun ?? 0).toBe(0);
  });

  it('"untap all permanents you control during each other player\'s untap step"', () => {
    const g = new LiveTable(CARDS, [['Bear'], ['Muse', 'Bear', 'Forest']], records);
    g.put(0, 'Bear').put(1, 'Muse', 'Bear', 'Forest').act({ kind: 'start' });
    const theirs = ['Muse', 'Bear', 'Forest'].map((n) => g.field(n, 1)[0]);
    nextTurn(g); // Ana's turn
    tap(g, 1, ...theirs);
    tap(g, 0, g.field('Bear')[0]);
    nextTurn(g); // Gabo's untap step: Ana's permanents untap too
    expect(g.t.activeSeat).toBe(0);
    expect(theirs.map((x) => tapped(g, x))).toEqual([false, false, false]);
    expect(tapped(g, g.field('Bear')[0])).toBe(false);
  });
});

describe("can't be sacrificed, can't have counters put on it", () => {
  const CARDS = { ...BASE, Stubborn: ['Creature — Ox', '', ['3', '3']] as CardSpec, Edict: ['Sorcery', ''] as CardSpec, Wither: ['Instant', ''] as CardSpec, Guardian: ['Creature — Angel', '', ['4', '4']] as CardSpec };
  const records = {
    // "This can't be sacrificed." / "Sacrifice this: Draw a card."
    Stubborn: rec('Stubborn', [stat({ kind: 'cant', what: { quantifier: 'this' }, action: 'be_sacrificed' }), { kind: 'activated', costs: [{ kind: 'sacrifice', what: { quantifier: 'this' } }], effects: [{ kind: 'draw', who: 'you', amount: 1 }] } as Ability]),
    // "Each opponent sacrifices a creature."
    Edict: spell('Edict', [{ kind: 'sacrifice', who: 'each_opponent', what: { quantifier: 'a', types: ['creature'] } }]),
    // "Put two -1/-1 counters on each creature."
    Wither: spell('Wither', [{ kind: 'add_counters', what: { quantifier: 'each', types: ['creature'] }, counter: '-1/-1', amount: 2 } as Effect]),
    // "Creatures you control can't have -1/-1 counters put on them."
    Guardian: rec('Guardian', [stat({ kind: 'cant', what: { quantifier: 'each', types: ['creature'], controller: 'you' }, action: 'have_counters_put', counter: '-1/-1' })]),
  };

  it('an edict finds nothing to sacrifice; the sacrifice cost is refused with the reason', () => {
    const g = new LiveTable(CARDS, [['Edict'], ['Stubborn']], records);
    g.put(1, 'Stubborn').act({ kind: 'start' });
    cast(g, 'Edict'); settle(g, first);
    expect(names(g, 'battlefield', 1)).toEqual(['Stubborn']);
    nextTurn(g);
    expect(g.refusal({ kind: 'activate', seat: 1, iid: g.field('Stubborn', 1)[0], index: 1 })).toMatch(/Stubborn can't be sacrificed \(Stubborn\)/);
  });

  it('an edict with another creature to give: only that one can be chosen', () => {
    const g = new LiveTable(CARDS, [['Edict'], ['Stubborn', 'Bear']], records);
    g.put(1, 'Stubborn', 'Bear').act({ kind: 'start' });
    cast(g, 'Edict'); settle(g, first);
    expect(names(g, 'battlefield', 1)).toEqual(['Stubborn']);
    expect(names(g, 'graveyard', 1)).toEqual(['Bear']);
  });

  it('-1/-1 counters go on the opponent\'s creatures only; the note names the card', () => {
    const g = new LiveTable(CARDS, [['Guardian', 'Ogre', 'Wither'], ['Ogre']], records);
    g.put(0, 'Guardian', 'Ogre').put(1, 'Ogre').act({ kind: 'start' });
    cast(g, 'Wither'); settle(g);
    expect(g.t.cards[g.field('Ogre')[0]].counters['-1/-1'] ?? 0).toBe(0);
    expect(g.t.cards[g.field('Guardian')[0]].counters['-1/-1'] ?? 0).toBe(0);
    expect(g.t.cards[g.field('Ogre', 1)[0]].counters['-1/-1']).toBe(2);
    expect(notes(g)).toMatch(/Guardian, Ogre can't have -1\/-1 counters put on them \(Guardian\)/);
  });
});

describe("can't draw more than one card each turn; can't win", () => {
  const CARDS = { ...BASE, Parter: ['Creature — Monk', '', ['1', '3']] as CardSpec, Insight: ['Instant', 'Draw three cards.'] as CardSpec, Triumph: ['Sorcery', ''] as CardSpec, Angel: ['Creature — Angel', '', ['4', '4']] as CardSpec };
  const records = {
    // "Each opponent can't draw more than one card each turn."
    Parter: rec('Parter', [stat({ kind: 'cant', who: 'each_opponent', action: 'draw_extra' })]),
    // "You win the game."
    Triumph: spell('Triumph', [{ kind: 'win_game', who: 'you' } as Effect]),
    // "You can't lose the game and your opponents can't win the game."
    Angel: rec('Angel', [stat({ kind: 'cant', who: 'you', action: 'lose' }), stat({ kind: 'cant', who: 'each_opponent', action: 'win' })]),
  };

  it('an opponent draws one card of three on our turn, and none after their draw step on theirs', () => {
    const g = new LiveTable(CARDS, [['Parter', 'Bear', 'Insight'], ['Insight', 'Insight']], records);
    g.put(0, 'Parter').act({ kind: 'start' });
    givePriorityToAna(g);
    const before = g.t.players[1].zones.hand.length;
    cast(g, 'Insight', 1); settle(g);
    expect(g.t.players[1].zones.hand.length).toBe(before - 1 + 1);
    expect(notes(g)).toMatch(/Ana can't draw more than one card this turn \(Parter\)/);
    // We aren't capped by our own card.
    const mine = g.t.players[0].zones.hand.length;
    cast(g, 'Insight'); settle(g);
    expect(g.t.players[0].zones.hand.length).toBe(mine - 1 + 3);
    // Her turn (multiplayer rules: she draws for the turn): that was her one card.
    nextTurn(g);
    const hers = g.t.players[1].zones.hand.length;
    cast(g, 'Insight', 1); settle(g);
    expect(g.t.players[1].zones.hand.length).toBe(hers - 1);
  });

  it('"your opponents can\'t win the game": the winning spell does nothing and says why', () => {
    const g = new LiveTable(CARDS, [['Triumph'], ['Angel']], records);
    g.put(1, 'Angel').act({ kind: 'start' });
    cast(g, 'Triumph'); settle(g);
    expect(g.t.players.map((p) => !!p.lost)).toEqual([false, false]);
    expect(notes(g)).toMatch(/Gabo can't win the game \(Angel\)/);
  });

  it('without that rule the same spell makes the opponent lose', () => {
    const g = new LiveTable(CARDS, [['Triumph'], ['Bear']], records);
    g.put(1, 'Bear').act({ kind: 'start' });
    cast(g, 'Triumph'); settle(g);
    expect(g.t.players[1].lost).toBeTruthy();
  });
});

describe('players with hexproof and shroud (702.11c, 702.18a)', () => {
  const CARDS = { ...BASE, Barricade: ['Artifact Creature — Wall', '', ['0', '4']] as CardSpec, Bolt: ['Instant', 'Bolt deals 3 damage to target player.'] as CardSpec, Drain: ['Sorcery', 'Target opponent loses 3 life.'] as CardSpec, Cloak: ['Enchantment', ''] as CardSpec, Sanctuary: ['Instant', ''] as CardSpec };
  const records = {
    // "You have hexproof."
    Barricade: rec('Barricade', [stat({ kind: 'grant_player', who: 'you', keywords: ['hexproof'] })]),
    // "You have shroud."
    Cloak: rec('Cloak', [stat({ kind: 'grant_player', who: 'you', keywords: ['shroud'] })]),
    // "You gain hexproof until end of turn."
    Sanctuary: spell('Sanctuary', [{ kind: 'grant_player', who: 'you', keywords: ['hexproof'], duration: 'end_of_turn' } as Effect]),
  };

  it('an opponent\'s "target player" can only be themselves; "any target" doesn\'t offer the player; "target opponent" is refused', () => {
    const g = new LiveTable(CARDS, [['Bolt', 'Shock', 'Drain'], ['Barricade']], records);
    g.put(1, 'Barricade').act({ kind: 'start' });
    // Target player: only Gabo himself is legal, so it's taken without asking.
    cast(g, 'Bolt'); settle(g);
    expect(g.t.players.map((p) => p.life)).toEqual([37, 40]);
    // Any target: the Barricade and Gabo, not Ana.
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Shock'), pay: { self: true } });
    expect(g.question).toMatchObject({ kind: 'choose_objects' });
    const among = (g.question as { among: string[] }).among;
    expect(among).toContain('p0');
    expect(among).not.toContain('p1');
    settle(g, (q) => (q.kind === 'choose_objects' ? ['p0'] : true));
    expect(g.t.players.map((p) => p.life)).toEqual([35, 40]);
    // Target opponent: nobody.
    expect(castNo(g, 'Drain')).toMatch(/Drain: no player it can target — Ana has hexproof \(Barricade\)/);
  });

  it('hexproof doesn\'t stop the player\'s own spells; shroud stops everyone\'s', () => {
    const g = new LiveTable(CARDS, [['Barricade', 'Bolt', 'Cloak', 'Bolt', 'Bear'], ['Drain', 'Bolt']], records);
    g.put(0, 'Barricade').act({ kind: 'start' });
    // Hexproof: Gabo may still target himself.
    cast(g, 'Bolt'); settle(g, (q) => (q.kind === 'choose_objects' ? ['p0'] : true));
    expect(g.t.players[0].life).toBe(37);
    // Shroud: his own "target player" can only be Ana now (taken without asking).
    g.put(0, 'Cloak');
    cast(g, 'Bolt'); settle(g);
    expect(g.t.players.map((p) => p.life)).toEqual([37, 37]);
    // Ana's "target player" can only be herself; her "target opponent" has nobody.
    givePriorityToAna(g);
    cast(g, 'Bolt', 1); settle(g);
    expect(g.t.players.map((p) => p.life)).toEqual([37, 34]);
    nextTurn(g);
    expect(castNo(g, 'Drain', 1)).toMatch(/no player it can target — Gabo has (shroud \(Cloak\)|hexproof \(Barricade\))/);
  });

  it('"you gain hexproof until end of turn": an effect on the player, gone next turn', () => {
    const g = new LiveTable(CARDS, [['Bear', 'Drain'], ['Sanctuary', 'Drain']], records);
    g.act({ kind: 'start' });
    givePriorityToAna(g);
    cast(g, 'Sanctuary', 1); settle(g);
    expect(castNo(g, 'Drain')).toMatch(/Ana has hexproof \(Sanctuary\)/);
    nextTurn(g); nextTurn(g);
    expect(castNo(g, 'Drain')).toBeNull();
  });
});
