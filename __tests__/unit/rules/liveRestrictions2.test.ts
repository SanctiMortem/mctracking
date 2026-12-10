/**
 * More standing rules at the live table: search limits, the legend rule switched off, abilities as
 * though the creature had haste, lands played from a graveyard or the top of the library, spells cast
 * for free, attacks a rule forbids, "enters tapped" and "enters with counters" for other permanents,
 * hand size, "can't be regenerated", and a "can't cast" that stops a spell cast as another resolves.
 *
 * Made-up cards; records are given directly (the vocabulary of rules/behaviour/types.ts).
 */
import { apply } from '@/game';
import type { TableEvent } from '@/game';
import type { Ability, CardBehaviour, Effect, ReplacementEffect, StaticEffect } from '@/rules/behaviour/types';
import { altCosts } from '@/rules/engine/altCosts';
import { charsFor } from '@/rules/engine/characteristics';
import { attackProblems, looksAtTop, playFrom } from '@/rules/engine/restrictions';
import { maxHandSize } from '@/rules/engine/turn';
import { viewFor } from '@/game/view';
import { LiveTable, type CardSpec } from './liveTable';

const rec = (name: string, abilities: Ability[]): CardBehaviour =>
  ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] }) as unknown as CardBehaviour;
const spell = (name: string, effects: Effect[]) => rec(name, [{ kind: 'spell', effects }]);
const stat = (effect: StaticEffect, more: Partial<Extract<Ability, { kind: 'static' }>> = {}): Ability => ({ kind: 'static', effect, ...more });
const repl = (effect: ReplacementEffect): Ability => ({ kind: 'replacement', effect });

const BASE: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2],
  Ogre: ['Creature — Ogre', '', ['4', '4'], 4],
  Shock: ['Instant', 'Shock deals 2 damage to any target.'],
  Murder: ['Instant', 'Destroy target creature.'],
  Pinger: ['Creature — Wizard', '{T}: Pinger deals 1 damage to any target.', ['1', '1'], 2],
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
const first = (q: NonNullable<LiveTable['question']>) => (q.kind === 'choose_objects' ? [q.among[0]] : true);
const cast = (g: LiveTable, name: string, seat = 0) => g.act({ kind: 'cast', seat, iid: g.hand(name, seat), pay: { self: true } });
const names = (g: LiveTable, zone: 'battlefield' | 'graveyard' | 'hand' | 'exile', seat = 0) => g.t.players[seat].zones[zone].map((i) => g.t.defs[g.t.cards[i].defId].name);
const notes = (g: LiveTable) => g.snap.notes.join('\n');
const by = (g: LiveTable, ...events: TableEvent[]) => { for (const e of events) { g.t = apply(g.t, e); g.log.push(e); } return g; };
const view = (g: LiveTable) => ({ table: g.t, overlay: g.snap.overlay });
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

describe('searching a library under a limit', () => {
  const CARDS = { ...BASE, Censor: ['Creature — Bird', '', ['2', '1']] as CardSpec, Tutor: ['Sorcery', ''] as CardSpec, Lockbox: ['Artifact', ''] as CardSpec };
  const records = {
    // "If an opponent would search a library, that player searches the top four cards of that library instead."
    Censor: rec('Censor', [repl({ kind: 'search_limit', who: 'opponent', top: 4 })]),
    // "Search your library for a creature card, put it into your hand, then shuffle."
    Tutor: spell('Tutor', [{ kind: 'search_library', who: 'you', what: { quantifier: 'a', types: ['creature'], noun: 'card' }, to: 'hand', shuffle: true } as Effect]),
    // "Players can't search libraries."
    Lockbox: rec('Lockbox', [stat({ kind: 'cant', who: 'each_player', action: 'search_libraries' })]),
  };
  /** Gabo's library: an Ogre on top, a Bear on the bottom, Forests between. */
  function table(opp: string) {
    const g = new LiveTable(CARDS, [['Tutor', 'Ogre', 'Bear'], [opp]], records);
    by(g, { type: 'move', seat: 0, iids: [g.hand('Ogre')], to: 'library', where: 'top' }, { type: 'move', seat: 0, iids: [g.hand('Bear')], to: 'library', where: 'bottom' });
    return g;
  }

  it('without a limit both creatures can be found', () => {
    const g = table('Bear');
    g.act({ kind: 'start' });
    cast(g, 'Tutor');
    g.act({ kind: 'pass', seat: 0 }); g.act({ kind: 'pass', seat: 1 });
    expect(g.question).toMatchObject({ kind: 'search' });
    expect((g.question as { among: string[] }).among.map((i) => g.t.defs[g.t.cards[i].defId].name).sort()).toEqual(['Bear', 'Ogre']);
  });

  it('an opponent\'s "searches the top four cards instead": only the Ogre on top can be found, and the table is told', () => {
    const g = table('Censor');
    g.put(1, 'Censor').act({ kind: 'start' });
    cast(g, 'Tutor');
    g.act({ kind: 'pass', seat: 0 }); g.act({ kind: 'pass', seat: 1 });
    expect((g.question as { among: string[] }).among.map((i) => g.t.defs[g.t.cards[i].defId].name)).toEqual(['Ogre']);
    settle(g, (q) => (q.kind === 'search' ? [q.among[0]] : true));
    expect(names(g, 'hand')).toContain('Ogre');
    expect(notes(g)).toMatch(/Gabo searches only the top 4 cards of the library \(Censor\)/);
  });

  it('"players can\'t search libraries": nothing can be found', () => {
    const g = table('Lockbox');
    g.put(1, 'Lockbox').act({ kind: 'start' });
    cast(g, 'Tutor'); settle(g, () => []);
    expect(names(g, 'hand')).toEqual([]);
    expect(notes(g)).toMatch(/Gabo can't search libraries \(Lockbox\)/);
  });
});

describe('the legend rule switched off; abilities as though haste', () => {
  const CARDS = { ...BASE, King: ['Legendary Creature — Human Noble', '', ['3', '3'], 3] as CardSpec, Mirror: ['Enchantment', ''] as CardSpec, Elixir: ['Artifact', ''] as CardSpec };
  const records = {
    // "The legend rule doesn't apply to permanents you control."
    Mirror: rec('Mirror', [stat({ kind: 'legend_rule_off', what: { quantifier: 'each', noun: 'permanent', controller: 'you' } })]),
    // "You may activate abilities of creatures you control as though those creatures had haste."
    Elixir: rec('Elixir', [stat({ kind: 'activate_as_though_haste', what: { quantifier: 'each', types: ['creature'], controller: 'you' } })]),
  };

  it('two legends with the same name: the legend rule asks; with the rule off both stay', () => {
    const g = new LiveTable(CARDS, [['King', 'King']], records);
    g.put(0, 'King').act({ kind: 'start' });
    cast(g, 'King');
    g.act({ kind: 'pass', seat: 0 });
    expect(g.question?.text).toMatch(/legend rule/);

    const h = new LiveTable(CARDS, [['King', 'King', 'Mirror']], records);
    h.put(0, 'King', 'Mirror').act({ kind: 'start' });
    cast(h, 'King'); settle(h);
    expect(names(h, 'battlefield').sort()).toEqual(['King', 'King', 'Mirror']);
    expect(h.snap.pending).toBeFalsy();
  });

  it('a creature cast this turn can\'t use its {T} ability; with "as though they had haste" it can', () => {
    const g = new LiveTable(CARDS, [['Pinger', 'Elixir']], records);
    g.act({ kind: 'start' });
    cast(g, 'Pinger'); settle(g);
    const pinger = g.field('Pinger')[0];
    expect(g.refusal({ kind: 'activate', seat: 0, iid: pinger, index: 0 })).toMatch(/summoning sickness/);
    cast(g, 'Elixir'); settle(g);
    expect(g.refusal({ kind: 'activate', seat: 0, iid: pinger, index: 0 })).toBeNull();
  });
});

describe('lands from a graveyard or the top of the library; spells for free', () => {
  const CARDS = { ...BASE, Crucible: ['Artifact', ''] as CardSpec, Augur: ['Creature — Elf Druid', '', ['2', '3']] as CardSpec, Omni: ['Enchantment', ''] as CardSpec, Spyglass: ['Artifact', ''] as CardSpec };
  const records = {
    // "You may play lands from your graveyard."
    Crucible: rec('Crucible', [stat({ kind: 'play_from', who: 'you', what: { quantifier: 'each', types: ['land'], noun: 'card' }, zone: 'graveyard', mode: 'play' })]),
    // "You may look at the top card of your library any time. You may play lands and cast creature spells from the top of your library."
    Augur: rec('Augur', [
      stat({ kind: 'look_at_top', who: 'you' }),
      stat({ kind: 'play_from', who: 'you', what: { quantifier: 'a', types: ['land'] }, zone: 'library_top', mode: 'play' }),
      stat({ kind: 'play_from', who: 'you', what: { quantifier: 'a', types: ['creature'], noun: 'spell' }, zone: 'library_top', mode: 'cast' }),
    ]),
    // "You may cast spells from your hand without paying their mana costs."
    Omni: rec('Omni', [stat({ kind: 'free_cast', who: 'you', what: { quantifier: 'each', noun: 'spell', zone: 'hand', controller: 'you' } })]),
  };

  it('a land in the graveyard: refused without the permission, played with it, and it still counts as the land for the turn', () => {
    const g = new LiveTable(CARDS, [['Forest', 'Forest', 'Crucible']], records);
    by(g, { type: 'move', seat: 0, iids: [g.hand('Forest')], to: 'graveyard' });
    g.act({ kind: 'start' });
    const buried = g.find(0, 'Forest', 'graveyard');
    expect(g.refusal({ kind: 'play_land', seat: 0, iid: buried })).toMatch(/Play a land from your hand/);
    cast(g, 'Crucible'); settle(g);
    expect(playFrom(view(g), g.behaviourOf, 0, buried, 'land')).toMatchObject({ source: 'Crucible', zone: 'graveyard' });
    g.act({ kind: 'play_land', seat: 0, iid: buried });
    expect(g.t.players[0].zones.battlefield).toContain(buried);
    expect(g.refusal({ kind: 'play_land', seat: 0, iid: g.hand('Forest') })).toMatch(/already played your land/);
    expect(g.replayed()).toEqual(g.t);
  });

  it('the top card of the library: a land can be played, the second card can\'t; a creature on top may be cast, a land may not be "cast"', () => {
    const g = new LiveTable(CARDS, [['Augur', 'Bear']], records);
    g.put(0, 'Augur').act({ kind: 'start' });
    const [top, second] = g.t.players[0].zones.library;
    expect(g.refusal({ kind: 'play_land', seat: 0, iid: second })).toMatch(/Only the top card of your library/);
    expect(playFrom(view(g), g.behaviourOf, 0, top, 'cast')).toBeNull();
    g.act({ kind: 'play_land', seat: 0, iid: top });
    expect(g.t.players[0].zones.battlefield).toContain(top);
    // A creature card put on top: the permission to cast it is there (and not for the opponent's library).
    by(g, { type: 'move', seat: 0, iids: [g.hand('Bear')], to: 'library', where: 'top' });
    expect(playFrom(view(g), g.behaviourOf, 0, g.t.players[0].zones.library[0], 'cast')).toMatchObject({ source: 'Augur', zone: 'library' });
    expect(playFrom(view(g), g.behaviourOf, 0, g.t.players[0].zones.library[1], 'land')).toBeNull();
    // "You may look at the top card of your library any time": for that player only.
    expect(looksAtTop(view(g), g.behaviourOf, 0)).toBe('Augur');
  });

  it('the top card of a library stays hidden from the other seat, even while its owner looks at it', () => {
    const g = new LiveTable(CARDS, [['Augur'], ['Bear']], records);
    g.put(0, 'Augur').act({ kind: 'start' });
    const top = g.t.players[0].zones.library[0];
    const peek = new Set([top]);
    expect(viewFor(g.t, 0, peek).cards[top]?.defId).toBe(g.t.cards[top].defId);
    expect(viewFor(g.t, 1, peek).cards[top]).toBeUndefined();
    expect(looksAtTop(view(g), g.behaviourOf, 1)).toBeNull();
  });

  it('"cast spells from your hand without paying their mana costs": offered as a free way to cast, from the hand only', () => {
    const g = new LiveTable(CARDS, [['Omni', 'Ogre', 'Bear']], records);
    g.put(0, 'Omni');
    by(g, { type: 'move', seat: 0, iids: [g.hand('Bear')], to: 'graveyard' });
    g.act({ kind: 'start' });
    const free = altCosts(view(g), g.behaviourOf, 0, g.hand('Ogre'));
    expect(free).toEqual([expect.objectContaining({ alt: 'other', mana: '{0}', label: 'Without paying its mana cost (Omni)' })]);
    expect(altCosts(view(g), g.behaviourOf, 0, g.find(0, 'Bear', 'graveyard'))).toEqual([]);
    // Cast that way with nothing in the pool: no "pay it by hand" note, and it resolves.
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Ogre'), info: { alt: 'other' } }); settle(g);
    expect(names(g, 'battlefield').sort()).toEqual(['Ogre', 'Omni']);
    expect(notes(g)).not.toMatch(/by hand/);
  });
});

/** Pass priority in the first main phase until the engine asks who attacks. */
function toAttacks(g: LiveTable) {
  for (let i = 0; i < 6 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
}

describe('attacks a rule forbids', () => {
  const CARDS = { ...BASE, Traitor: ['Creature — Human Rogue', '', ['4', '4']] as CardSpec, Rager: ['Creature — Demon', 'Vigilance', ['3', '3']] as CardSpec, Frenzy: ['Instant', ''] as CardSpec };
  const records = {
    // "This can't attack its owner."
    Traitor: rec('Traitor', [stat({ kind: 'cant', what: { quantifier: 'this' }, action: 'attack_owner' })]),
    // "This can't attack a player it has already attacked this turn."
    Rager: rec('Rager', [{ kind: 'keyword', name: 'vigilance' } as Ability, stat({ kind: 'cant', what: { quantifier: 'this' }, action: 'attack_same_player_again' })]),
    // "After this phase, there is an additional combat phase."
    Frenzy: spell('Frenzy', [{ kind: 'extra_combat' } as Effect]),
  };

  it('a creature an opponent controls can\'t be sent at its owner', () => {
    const g = new LiveTable(CARDS, [['Traitor'], ['Bear']], records);
    g.put(0, 'Traitor').put(1, 'Bear');
    const traitor = g.field('Traitor')[0];
    by(g, { type: 'control', seat: 1, iid: traitor, controller: 1 } as TableEvent);
    g.act({ kind: 'start' });
    nextTurn(g);
    expect(g.t.activeSeat).toBe(1);
    expect(g.t.cards[traitor].controller).toBe(1);
    expect(attackProblems(view(g), g.behaviourOf, [{ iid: traitor, defender: 0 }])).toEqual(["Traitor can't attack its owner (Traitor)"]);
    expect(g.refusal({ kind: 'advance', seat: 1, until: 'declare_attackers', attackers: [{ iid: traitor, defender: 0 }] })).toMatch(/Traitor can't attack its owner \(Traitor\)/);
    // Asked who attacks: only the Bear is offered.
    toAttacks(g);
    expect(g.question).toMatchObject({ kind: 'choose_objects', among: [g.field('Bear', 1)[0]] });
  });

  it('in a second combat phase it can\'t attack the same player again: only the other creature is offered', () => {
    const g = new LiveTable(CARDS, [['Rager', 'Frenzy', 'Bear'], ['Forest']], records);
    g.put(0, 'Rager', 'Bear').act({ kind: 'start' });
    const [rager, bear] = [g.field('Rager')[0], g.field('Bear')[0]];
    toAttacks(g);
    expect((g.question as { among: string[] }).among.sort()).toEqual([rager, bear].sort());
    g.act({ kind: 'answer', seat: 0, answer: [rager] });
    expect(g.t.step).toBe('declare_attackers');
    cast(g, 'Frenzy');
    // Through damage and the end of combat into the extra combat phase: who attacks now?
    for (let i = 0; i < 20 && !(g.snap.pending && /attack/.test(g.question?.text ?? '')) && g.t.step !== 'main2'; i++) {
      if (g.snap.pending) g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: [] as never });
      else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    expect(g.t.players[1].life).toBe(37);
    expect(g.t.step).toBe('beginning_of_combat');
    expect(g.question).toMatchObject({ kind: 'choose_objects', among: [bear] });
    expect(attackProblems(view(g), g.behaviourOf, [{ iid: rager, defender: 1 }])).toEqual(["Rager can't attack Ana again this turn (Rager)"]);
  });
});

describe('how other permanents enter; hand size', () => {
  const CARDS = { ...BASE, Blockade: ['Enchantment', ''] as CardSpec, Paragon: ['Creature — Elf Warrior', '', ['2', '2']] as CardSpec, Tower: ['Land', ''] as CardSpec, Augur: ['Creature — Praetor', '', ['5', '4']] as CardSpec };
  const records = {
    // "Creatures your opponents control enter tapped."
    Blockade: rec('Blockade', [repl({ kind: 'enters_tapped', what: { quantifier: 'each', types: ['creature'], controller: 'opponent' } })]),
    // "Each other Bear you control enters with an additional +1/+1 counter on it."
    Paragon: rec('Paragon', [repl({ kind: 'enters_with_counters', what: { quantifier: 'another_each', controller: 'you', types: ['creature'], subtypes: ['Bear'] }, counter: '+1/+1', amount: 1 })]),
    // "You have no maximum hand size."
    Tower: rec('Tower', [stat({ kind: 'no_max_hand_size', who: 'you' })]),
    // "Each opponent's maximum hand size is reduced by seven."
    Augur: rec('Augur', [stat({ kind: 'hand_size', who: 'each_opponent', delta: -7 })]),
  };

  it('"creatures your opponents control enter tapped": theirs do, ours and their lands don\'t', () => {
    const g = new LiveTable(CARDS, [['Blockade', 'Bear'], ['Bear', 'Forest']], records);
    g.put(0, 'Blockade').act({ kind: 'start' });
    cast(g, 'Bear'); settle(g);
    expect(g.t.cards[g.field('Bear')[0]].tapped).toBe(false);
    nextTurn(g);
    g.act({ kind: 'play_land', seat: 1, iid: g.hand('Forest', 1) });
    cast(g, 'Bear', 1); settle(g);
    expect(g.t.cards[g.field('Bear', 1)[0]].tapped).toBe(true);
    expect(g.t.cards[g.field('Forest', 1)[0]].tapped).toBe(false);
  });

  it('"each other Bear you control enters with an additional +1/+1 counter": ours yes, an Ogre and the opponent\'s Bear no', () => {
    const g = new LiveTable(CARDS, [['Paragon', 'Bear', 'Ogre'], ['Bear']], records);
    g.put(0, 'Paragon').act({ kind: 'start' });
    cast(g, 'Bear'); settle(g);
    cast(g, 'Ogre'); settle(g);
    expect(g.t.cards[g.field('Bear')[0]].counters['+1/+1']).toBe(1);
    expect(g.t.cards[g.field('Ogre')[0]].counters['+1/+1'] ?? 0).toBe(0);
    expect(g.t.cards[g.field('Paragon')[0]].counters['+1/+1'] ?? 0).toBe(0);
    nextTurn(g);
    cast(g, 'Bear', 1); settle(g);
    expect(g.t.cards[g.field('Bear', 1)[0]].counters['+1/+1'] ?? 0).toBe(0);
    expect(charsFor(view(g), g.behaviourOf)(g.field('Bear')[0])).toMatchObject({ power: 3, toughness: 3 });
  });

  it('maximum hand size: none with "no maximum hand size", zero for the opponents of "reduced by seven"', () => {
    const g = new LiveTable(CARDS, [['Tower', 'Augur'], ['Bear', 'Bear']], records);
    g.put(0, 'Tower', 'Augur').act({ kind: 'start' });
    expect(maxHandSize(view(g), g.behaviourOf, 0).max).toBeNull();
    expect(maxHandSize(view(g), g.behaviourOf, 1)).toMatchObject({ max: 0 });
    // Ana's cleanup step: she discards her whole hand (asked: which cards).
    nextTurn(g);
    const hand = g.t.players[1].zones.hand.length;
    expect(hand).toBeGreaterThan(0);
    g.act({ kind: 'advance', seat: 1, until: 'next_turn' });
    for (let i = 0; i < 10 && g.snap.pending && g.question?.kind !== 'choose_objects'; i++) g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: [] as never });
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 1, min: hand, max: hand });
    expect(g.question?.text).toMatch(/maximum hand size is 0 \(Augur/);
  });
});

describe('"can\'t be regenerated" as a standing rule; "can\'t cast" during a resolution', () => {
  const CARDS = { ...BASE, Troll: ['Creature — Troll', '', ['2', '2']] as CardSpec, Bane: ['Enchantment', ''] as CardSpec, Mend: ['Instant', ''] as CardSpec, Gift: ['Sorcery', ''] as CardSpec, Hush: ['Instant', ''] as CardSpec };
  const records = {
    // "Regenerate target creature."
    Mend: spell('Mend', [{ kind: 'regenerate', what: { quantifier: 'target', types: ['creature'] } }]),
    // "Creatures can't be regenerated."
    Bane: rec('Bane', [stat({ kind: 'cant', what: { quantifier: 'each', types: ['creature'] }, action: 'be_regenerated' })]),
    // "Your opponents can't cast spells this turn."
    Hush: spell('Hush', [{ kind: 'rule', rule: { kind: 'cant', who: 'each_opponent', action: 'cast_spells' }, duration: 'end_of_turn' }]),
  };

  it('a spell an ability would let a silenced player cast as it resolves isn\'t cast, and the table is told why', () => {
    const CARDS2 = { ...CARDS, Herald: ['Creature — Spirit', '', ['1', '1']] as CardSpec };
    // "Whenever another creature enters, you may cast a spell from your hand without paying its mana cost."
    const herald = rec('Herald', [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'another', types: ['creature'] } }, effects: [{ kind: 'cast_free', who: 'you', what: { quantifier: 'a', noun: 'card', zone: 'hand' } } as Effect] }]);
    const g = new LiveTable(CARDS2, [['Hush', 'Bear'], ['Herald', 'Shock']], { ...records, Herald: herald });
    g.put(1, 'Herald').act({ kind: 'start' });
    cast(g, 'Hush'); settle(g);
    cast(g, 'Bear');
    settle(g, (q) => (q.kind === 'choose_objects' ? [q.among.find((x) => x === g.hand('Shock', 1)) ?? q.among[0]] : true));
    expect(names(g, 'hand', 1)).toEqual(['Shock']);
    expect(notes(g)).toMatch(/Ana's card isn't cast: You can't cast spells \(Hush\)/) /* still in the hand: not named to the table (400.2) */;
  });

  it('a regeneration shield saves the creature; under "creatures can\'t be regenerated" it dies', () => {
    for (const bane of [false, true]) {
      const g = new LiveTable(CARDS, [['Troll', 'Mend', 'Murder', ...(bane ? ['Bane'] : [])]], records);
      g.put(0, 'Troll', ...(bane ? ['Bane'] : [])).act({ kind: 'start' });
      cast(g, 'Mend'); settle(g, first);
      cast(g, 'Murder'); settle(g, first);
      expect(names(g, 'battlefield').includes('Troll')).toBe(!bane);
    }
  });
});
