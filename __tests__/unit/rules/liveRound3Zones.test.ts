/**
 * Round 3 of the zone-change audit (docs/JUDGE_ROUND3_ZONES.md): what scenes with the pod's real
 * cards got wrong, each pinned here on the phone path with made-up cards (records given directly,
 * or read from made-up text).
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import RECORDS from '@/rules/data/records.json';
import { behaviourFor, type CouncilRecords } from '@/rules/engine/catalog';
import { readCard } from '@/rules/behaviour/read';
import { keywordMatcher } from '@/rules/oracle/analyze';
import { board, cast, chars, type CardSpec, etb, kw, names, notes, printed, rec, settle, setup, spell, table, type LiveTable, type Q } from './liveZonesKit';

/** Put these cards from seat 0's hand on top of the library, the first one on top. */
function stack(g: LiveTable, ...top: string[]) {
  for (const n of [...top].reverse()) setup(g, { type: 'move', seat: 0, iids: [g.hand(n)], to: 'library', where: 'top' });
  return g;
}
/** Answers: cast the cascade hit, the named option when one is asked, the first legal choice otherwise; remembers the questions. */
const answering = (asked: string[] = [], option = 0, land = true) => (q: Q): unknown => {
  asked.push(q.text);
  if (q.kind === 'choose_objects' && /cascade exiled .*put one onto the battlefield/i.test(q.text)) return land ? q.among.slice(0, 1) : [];
  if (q.kind === 'choose_objects') return q.among.slice(0, Math.max(1, q.min));
  if (q.kind === 'choose_option') return option;
  if (q.kind === 'order_items') return q.items.map((i) => i.id);
  if (q.kind === 'number') return 0;
  return true;
};

describe('cascade with the pod\'s cards (702.85)', () => {
  const CARDS: Record<string, CardSpec> = {
    Agent: ['Creature — Human Rogue', '', ['2', '2'], 3, '{1}{G}{U}'],
    Raider: ['Creature — Elf Berserker', '', ['3', '2'], 4, '{2}{R}{G}'],
    Golem: ['Artifact Creature — Golem', '', ['7', '7'], 8, '{8}'],
    Herald: ['Creature — Naga', '', ['3', '1'], 5, '{3}{G}{U}'],
    Bloomcaller: ['Creature — Elemental', '', ['4', '2'], 3, '{G}{U}{R}'],
    'Rip // Mend': ['Instant // Instant', 'Destroy target artifact.\n//\nYou gain 4 life.', undefined, 3, '{1}{R} // {W}'],
    'Dusty Hall // Grand Vault': ['Enchantment — Room // Enchantment — Room', 'When you unlock this door, you gain 1 life.\n//\nWhen you unlock this door, you gain 5 life.', undefined, 8, '{1}{W} // {4}{W}{W}'],
    'Slow Knight // Sudden Strike': ['Creature — Knight // Instant — Adventure', 'Vigilance\n//\nYou gain 2 life.', ['2', '2'], 2, '{1}{W} // {W}'],
  };
  const records: Record<string, CardBehaviour> = {
    Agent: rec('Agent', [kw('cascade')]),
    Raider: rec('Raider', [kw('cascade')]),
    Golem: rec('Golem', [kw('cascade')]),
    // "Spells you cast with mana value 6 or greater have cascade."
    Herald: rec('Herald', [{ kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'each', noun: 'spell', controller: 'you', stat: { stat: 'mana_value', op: '>=', value: 6 } }, keywords: ['cascade'], layer: '6' } }]),
    // The reader leaves this sentence as it is; the engine knows it by its words.
    Bloomcaller: rec('Bloomcaller', [{ kind: 'static', effect: { kind: 'as_you_cascade', put: { quantifier: 'a', noun: 'card', types: ['land'] }, tapped: true } }]),
  };

  it('a spell that has cascade and is given cascade triggers once per instance (702.85c)', () => {
    const g = table(CARDS, [['Golem', 'Herald', 'Bear', 'Elf'], []], records);
    g.put(0, 'Herald');
    stack(g, 'Bear', 'Elf');
    g.act({ kind: 'start' });
    cast(g, 'Golem');
    expect(g.stackNames()).toEqual(['Golem', 'Golem', 'Golem']);
    settle(g, answering());
    expect(board(g)[0].battlefield).toEqual(['Bear 2/2', 'Elf 1/1', 'Golem 7/7 cascade', 'Herald 3/1']);
  });

  it('"as you cascade, you may put a land card from among the exiled cards onto the battlefield tapped": asked before the cast, the land is not put on the bottom', () => {
    const asked: string[] = [];
    const g = table(CARDS, [['Agent', 'Bloomcaller', 'Elf'], []], records);
    g.put(0, 'Bloomcaller');
    // Library: Forest, Forest (the kit's), then the Elf under them.
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Elf')], to: 'library', where: 'top' });
    const forests = g.t.players[0].zones.library.filter((i) => g.t.defs[g.t.cards[i].defId].name === 'Forest').slice(0, 2);
    setup(g, { type: 'move', seat: 0, iids: forests, to: 'library', where: 'top' });
    const before = names(g, 'library').length;
    g.act({ kind: 'start' });
    cast(g, 'Agent');
    settle(g, answering(asked));
    expect(asked[0]).toMatch(/Bloomcaller — cascade exiled .*put one onto the battlefield tapped/);
    expect(asked[1]).toMatch(/cascade .* cast Elf/);
    expect(board(g)[0].battlefield).toEqual(['Agent 2/2 cascade', 'Bloomcaller 4/2', 'Elf 1/1', 'Forest T']);
    // Three cards left the library (two Forests and the Elf); one Forest went back to the bottom.
    expect(names(g, 'library').length).toBe(before - 2);
    expect(names(g, 'exile')).toEqual([]);
  });

  it('declining the land leaves every exiled land on the bottom', () => {
    const g = table(CARDS, [['Agent', 'Bloomcaller', 'Elf'], []], records);
    g.put(0, 'Bloomcaller');
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Elf')], to: 'library', where: 'top' });
    setup(g, { type: 'move', seat: 0, iids: g.t.players[0].zones.library.filter((i) => g.t.defs[g.t.cards[i].defId].name === 'Forest').slice(0, 1), to: 'library', where: 'top' });
    const before = names(g, 'library').length;
    g.act({ kind: 'start' });
    cast(g, 'Agent');
    settle(g, answering([], 0, false));
    expect(board(g)[0].battlefield).toEqual(['Agent 2/2 cascade', 'Bloomcaller 4/2', 'Elf 1/1']);
    expect(names(g, 'library').length).toBe(before - 1);
  });

  it('cascading into a split card asks which half (709.3); the other half is not cast', () => {
    const asked: string[] = [];
    const g = table(CARDS, [['Raider', 'Rip // Mend', 'Relic'], []], { Raider: records.Raider }, false);
    g.put(0, 'Relic');
    stack(g, 'Rip // Mend');
    g.act({ kind: 'start' });
    cast(g, 'Raider');
    settle(g, answering(asked, 1));
    expect(asked.some((t) => /cast which half of Rip \/\/ Mend/.test(t))).toBe(true);
    expect(g.t.players[0].life).toBe(44);
    expect(names(g, 'graveyard')).toEqual(['Rip // Mend']);
  });

  it('a split card with one half that has no legal target is still cast as the other half (601.2c)', () => {
    const asked: string[] = [];
    const g = table(CARDS, [['Raider', 'Rip // Mend'], []], { Raider: records.Raider }, false);
    stack(g, 'Rip // Mend');
    g.act({ kind: 'start' });
    cast(g, 'Raider');
    settle(g, answering(asked));
    // No artifact to destroy: only the other half is on offer, so nothing is asked and it is cast.
    expect(asked.some((t) => /cast which half/.test(t))).toBe(false);
    expect(g.t.players[0].life).toBe(44);
    expect(notes(g)).not.toMatch(/isn't cast/);
  });

  it('a split card whose halves together cost too much is passed over (its mana value off the stack is both halves\')', () => {
    const g = table(CARDS, [['Agent', 'Rip // Mend', 'Elf'], []], { Agent: records.Agent }, false);
    stack(g, 'Rip // Mend', 'Elf');
    g.act({ kind: 'start' });
    cast(g, 'Agent');
    settle(g, answering());
    expect(board(g)[0].battlefield).toEqual(['Agent 2/2 cascade', 'Elf 1/1']);
    expect(names(g, 'library')).toContain('Rip // Mend');
  });

  it('cascading into a Room asks which door, and only a door that costs less is offered (702.85a, 709.5)', () => {
    const asked: string[] = [];
    const g = table({ ...CARDS, Colossus: ['Artifact Creature — Golem', '', ['9', '9'], 9, '{9}'] }, [['Colossus', 'Dusty Hall // Grand Vault'], []], { Colossus: rec('Colossus', [kw('cascade')]) }, false);
    stack(g, 'Dusty Hall // Grand Vault');
    g.act({ kind: 'start' });
    cast(g, 'Colossus');
    settle(g, answering(asked, 1));
    expect(asked.some((t) => /cast which door/.test(t))).toBe(true);
    const room = g.field('Dusty Hall // Grand Vault')[0];
    expect(g.t.cards[room].chosen).toMatchObject({ door1: '1' });
    expect(g.t.cards[room].chosen?.door0).toBeUndefined();
    expect(g.t.players[0].life).toBe(45);
  });

  it('cascading into an adventurer card offers the creature or its Adventure', () => {
    const asked: string[] = [];
    const g = table(CARDS, [['Raider', 'Slow Knight // Sudden Strike'], []], { Raider: records.Raider }, false);
    stack(g, 'Slow Knight // Sudden Strike');
    g.act({ kind: 'start' });
    cast(g, 'Raider');
    settle(g, answering(asked, 1));
    expect(asked.some((t) => /cast which part of Slow Knight \/\/ Sudden Strike/.test(t))).toBe(true);
    expect(g.t.players[0].life).toBe(42);
    // The Adventure resolved: the card waits in exile (715.3d).
    expect(names(g, 'exile')).toEqual(['Slow Knight // Sudden Strike']);
  });
});

describe('numbers counted as a card leaves or a spell resolves', () => {
  const CARDS: Record<string, CardSpec> = {
    Hydra: ['Creature — Hydra', '', ['0', '0'], 2, '{X}{G}{G}'],
    Tempest: ['Sorcery', '', undefined, 4, '{2}{R}{R}'],
    Titan: ['Creature — Giant', '', ['9', '9'], 9],
    Spark: ['Instant', '', undefined, 1, '{R}'],
  };
  const records: Record<string, CardBehaviour> = {
    // "When this dies, create a 1/1 Snake for each +1/+1 counter on it."
    Hydra: rec('Hydra', [{ kind: 'triggered', event: { on: 'dies', what: { quantifier: 'this' } }, effects: [{ kind: 'create_token', who: 'you', amount: { counters: '+1/+1', on: { quantifier: 'this' } }, token: { name: 'Snake', power: '1', toughness: '1', colors: ['green'], types: ['creature', 'Snake'] } }] }]),
    // "Deals damage to each creature your opponents control equal to the total mana value of other spells you've cast this turn."
    Tempest: spell('Tempest', [{ kind: 'damage', to: { quantifier: 'each', types: ['creature'], controller: 'opponent' }, amount: { thisTurn: { on: 'cast', what: { quantifier: 'a', noun: 'spell', notThis: true }, who: 'you' }, total: 'mana_value' } }]),
    Spark: spell('Spark', [{ kind: 'gain_life', who: 'you', amount: 1 }]),
  };

  it('"for each +1/+1 counter on it" in its own dies trigger counts the counters it had (608.2h)', () => {
    const g = table(CARDS, [['Hydra', 'Murder'], []], records, false);
    g.put(0, 'Hydra');
    const hydra = g.field('Hydra')[0];
    setup(g, { type: 'counter', seat: 0, iid: hydra, kind: '+1/+1', delta: 4 });
    g.act({ kind: 'start' });
    cast(g, 'Murder', 0, [hydra]);
    settle(g);
    expect(board(g)[0].battlefield).toEqual(['Snake 1/1 token', 'Snake 1/1 token', 'Snake 1/1 token', 'Snake 1/1 token']);
  });

  it('with no counters it makes no token at all', () => {
    const g = table(CARDS, [['Hydra'], []], records, false);
    g.act({ kind: 'start' });
    cast(g, 'Hydra'); // X = 0 is answered by `settle` when asked; a 0/0 dies at once
    settle(g, (q) => (q.kind === 'number' ? 0 : true));
    expect(names(g, 'graveyard')).toEqual(['Hydra']);
    expect(board(g)[0].battlefield).toBeUndefined();
    expect(notes(g)).not.toMatch(/by hand/);
  });

  it('"other spells you\'ve cast this turn" leaves the spell itself out of the total', () => {
    const g = table(CARDS, [['Tempest', 'Spark'], ['Titan', 'Bear']], records);
    g.put(1, 'Titan', 'Bear');
    g.act({ kind: 'start' });
    cast(g, 'Spark');
    settle(g);
    cast(g, 'Tempest');
    settle(g);
    // 1 damage (the Spark), not 5: both creatures live.
    expect(board(g)[1].battlefield).toEqual(['Bear 2/2', 'Titan 9/9']);
    const titan = g.field('Titan', 1)[0];
    expect(g.snap.overlay.damage[titan]).toBe(1);
  });
});

describe('who puts the counters, and how (614)', () => {
  const CARDS: Record<string, CardSpec> = {
    Raider: ['Legendary Creature — Praetor', '', ['6', '6'], 6],
    Season: ['Enchantment', ''],
    Mage: ['Legendary Planeswalker — Mage', '', undefined, 3],
    Gift: ['Instant', ''],
    Venom: ['Sorcery', ''],
    Stinger: ['Creature — Insect', '', ['1', '1'], 1],
  };
  const records: Record<string, CardBehaviour> = {
    // "If you would put one or more counters on a permanent or player, put twice that many instead. If an opponent would, they put half that many, rounded down."
    Raider: rec('Raider', [
      { kind: 'replacement', effect: { kind: 'multiply', what: 'counters', factor: 2, who: 'you' } },
      { kind: 'replacement', effect: { kind: 'multiply', what: 'counters', factor: 0.5, round: 'down', who: 'opponent' } },
    ]),
    // "If an effect would put counters on a permanent you control, it puts twice that many."
    Season: rec('Season', [{ kind: 'replacement', effect: { kind: 'multiply', what: 'counters', factor: 2, filter: { quantifier: 'a', noun: 'permanent', controller: 'you' }, effectOnly: true } }]),
    Mage: rec('Mage', [{ kind: 'activated', costs: [{ kind: 'loyalty', amount: 1 }], effects: [{ kind: 'gain_life', who: 'you', amount: 2 }], isManaAbility: false, timing: 'sorcery' }]),
    // "Put two +1/+1 counters on target creature."
    Gift: spell('Gift', [{ kind: 'add_counters', what: { quantifier: 'target', types: ['creature'] }, counter: '+1/+1', amount: 2 }]),
    // "Target player gets two poison counters."
    Venom: spell('Venom', [{ kind: 'add_counters', what: 'target_player', counter: 'poison', amount: 2 }]),
    Stinger: rec('Stinger', [kw('infect')]),
  };

  it('"if YOU would put counters": doubled on an opponent\'s creature too; an opponent putting counters on yours puts half', () => {
    const g = table(CARDS, [['Raider', 'Gift', 'Bear'], ['Gift', 'Ogre']], records);
    g.put(0, 'Raider', 'Bear').put(1, 'Ogre');
    const bear = g.field('Bear')[0], ogre = g.field('Ogre', 1)[0];
    g.act({ kind: 'start' });
    cast(g, 'Gift', 0, [ogre]); settle(g);
    expect(g.t.cards[ogre].counters['+1/+1']).toBe(4);
    g.act({ kind: 'pass', seat: 0 }); // seat 1 gets priority in seat 0's main phase
    cast(g, 'Gift', 1, [bear]); settle(g);
    expect(g.t.cards[bear].counters['+1/+1']).toBe(1);
  });

  it('counters on a player follow the same rule: poison you give is doubled, poison an opponent gives you is halved', () => {
    const g = table(CARDS, [['Raider', 'Venom'], ['Venom']], records);
    g.put(0, 'Raider');
    g.act({ kind: 'start' });
    cast(g, 'Venom', 0, [{ seat: 1 }]); settle(g);
    expect(g.t.players[1].poison).toBe(4);
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' }); settle(g);
    cast(g, 'Venom', 1, [{ seat: 0 }]); settle(g);
    expect(g.t.players[0].poison).toBe(1);
  });

  it('infect damage from an opponent\'s creature gives half the poison (rounded down)', () => {
    const g = table(CARDS, [['Raider'], ['Stinger']], records);
    g.put(0, 'Raider').put(1, 'Stinger');
    const stinger = g.field('Stinger', 1)[0];
    g.act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' }); settle(g);
    g.act({ kind: 'advance', seat: 1, until: 'main2', attackers: [{ iid: stinger, defender: 0 }] }); settle(g, (q) => (q.kind === 'choose_objects' ? [] : q.kind === 'choose_option' ? 0 : true));
    expect(g.t.players[0].poison).toBe(0);
    expect(g.t.players[0].life).toBe(40);
  });

  it('"if an EFFECT would put counters" doubles a planeswalker\'s starting loyalty but not the loyalty put as a cost; "if you would put" doubles both', () => {
    const g = table(CARDS, [['Season', 'Mage']], records);
    g.put(0, 'Season');
    printed(g, 'Mage', { loyalty: '3' }).act({ kind: 'start' });
    cast(g, 'Mage'); settle(g);
    const mage = g.field('Mage')[0];
    expect(g.t.cards[mage].counters.loyalty).toBe(6);
    g.act({ kind: 'activate', seat: 0, iid: mage, index: 0 }); settle(g);
    expect(g.t.cards[mage].counters.loyalty).toBe(7);

    const h = table(CARDS, [['Raider', 'Mage']], records);
    h.put(0, 'Raider');
    printed(h, 'Mage', { loyalty: '3' }).act({ kind: 'start' });
    cast(h, 'Mage'); settle(h);
    const m2 = h.field('Mage')[0];
    expect(h.t.cards[m2].counters.loyalty).toBe(6);
    h.act({ kind: 'activate', seat: 0, iid: m2, index: 0 }); settle(h);
    expect(h.t.cards[m2].counters.loyalty).toBe(8);
  });

  it('the reader marks "if an effect would put … counters" as about effects only', () => {
    const b = readCard({ oracle_id: 'id-Twin Season', name: 'Twin Season', type_line: 'Enchantment', oracle_text: 'If an effect would put one or more counters on a permanent you control, it puts twice that many of those counters on that permanent instead.' }, { keywords: keywordMatcher([]) });
    expect(b?.faces[0].abilities[0]).toMatchObject({ kind: 'replacement', effect: { kind: 'multiply', what: 'counters', factor: 2, effectOnly: true } });
  });
});

describe('counters a permanent had, and counters it enters with', () => {
  const CARDS: Record<string, CardSpec> = {
    Vault: ['Legendary Artifact', ''],
    Exile: ['Instant', ''],
    Unsummon: ['Instant', ''],
    Weaver: ['Legendary Creature — Elf Noble', '', ['2', '3'], 3],
    Hydra: ['Creature — Hydra', '', ['0', '0'], 2, '{X}{G}{G}'],
    Raise: ['Sorcery', ''],
    Mage: ['Legendary Planeswalker — Mage', '', undefined, 3],
    Gift: ['Legendary Artifact — Equipment', ''],
  };
  const records: Record<string, CardBehaviour> = {
    // "Whenever a creature you control leaves the battlefield, if it had counters on it, put those counters on this."
    Vault: rec('Vault', [{ kind: 'triggered', event: { on: 'leaves', what: { quantifier: 'a', types: ['creature'], controller: 'you' } }, condition: { kind: 'that_is', what: { quantifier: 'that', hasCounter: 'any' } }, effects: [{ kind: 'move_counters', from: { quantifier: 'that' }, to: { quantifier: 'this' }, counter: 'any', amount: 'all' }] }]),
    Exile: spell('Exile', [{ kind: 'exile', what: { quantifier: 'target', types: ['creature'] } }]),
    Unsummon: spell('Unsummon', [{ kind: 'bounce', what: { quantifier: 'target', types: ['creature'] }, to: 'hand' }]),
    // "Each other creature you control enters with a number of additional +1/+1 counters on it equal to this creature's toughness."
    Weaver: rec('Weaver', [{ kind: 'replacement', effect: { kind: 'enters_with_counters', what: { quantifier: 'another_each', controller: 'you', types: ['creature'] }, counter: '+1/+1', amount: { stat: 'toughness', of: { quantifier: 'this' } } } }]),
    Hydra: rec('Hydra', [{ kind: 'replacement', effect: { kind: 'enters_with_counters', counter: '+1/+1', amount: 'X' } }]),
    // "Return target creature card from your graveyard to the battlefield."
    Raise: spell('Raise', [{ kind: 'return_from_graveyard', what: { quantifier: 'target', types: ['creature'], noun: 'card', zone: 'graveyard', controller: 'you' }, to: 'battlefield' }]),
    Mage: rec('Mage', [{ kind: 'activated', costs: [{ kind: 'loyalty', amount: 1 }], effects: [{ kind: 'gain_life', who: 'you', amount: 2 }], isManaAbility: false, timing: 'sorcery' }]),
    // "Equipped creature gets +1/+1 for each counter on it. Equipped permanent isn't a planeswalker and is a creature in addition to its other types."
    Gift: rec('Gift', [
      { kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'equipped', types: ['creature'] }, power: { counters: 'any', on: { quantifier: 'equipped' } }, toughness: { counters: 'any', on: { quantifier: 'equipped' } }, layer: '7c' } },
      { kind: 'static', effect: { kind: 'animate', what: { quantifier: 'equipped', noun: 'permanent' }, addTypes: ['creature'], removeTypes: ['planeswalker'], layer: '4' } },
    ]),
  };

  it('"put a counter on target creature, then move counters from your other creatures onto THAT creature": the target, not the creature whose trigger it is', () => {
    const g = table({ ...CARDS, Binder: ['Creature — Human Druid', '', ['2', '2'], 4] }, [['Binder', 'Bear', 'Ogre']], {
      Binder: rec('Binder', [etb([
        { kind: 'add_counters', what: { quantifier: 'target', types: ['creature'] }, counter: 'hexproof', amount: 1 },
        { kind: 'move_counters', from: { quantifier: 'each', types: ['creature'], controller: 'you', notThat: true }, to: { quantifier: 'that' }, counter: 'any', amount: 'any_number' },
      ])]),
    }, false);
    g.put(0, 'Bear', 'Ogre');
    const bear = g.field('Bear')[0], ogre = g.field('Ogre')[0];
    setup(g, { type: 'counter', seat: 0, iid: bear, kind: '+1/+1', delta: 1 }, { type: 'counter', seat: 0, iid: ogre, kind: '+1/+1', delta: 3 });
    g.act({ kind: 'start' });
    cast(g, 'Binder');
    const asked: string[] = [];
    settle(g, (q) => { asked.push(q.text); return q.kind === 'choose_objects' ? [bear] : q.kind === 'number' ? 2 : true; });
    // Only the Ogre is asked about (the Bear is "that creature"; the Binder has no counters).
    expect(asked.filter((t) => /move how many/.test(t))).toHaveLength(1);
    expect(g.t.cards[bear].counters).toMatchObject({ '+1/+1': 3, hexproof: 1 });
    expect(g.t.cards[ogre].counters['+1/+1']).toBe(1);
    expect(g.t.cards[g.field('Binder')[0]].counters['+1/+1'] ?? 0).toBe(0);
  });

  it('"if it had counters on it, put those counters on this": the counters of a creature that was exiled, of every kind (608.2h)', () => {
    const g = table(CARDS, [['Vault', 'Exile', 'Bear']], records);
    g.put(0, 'Vault', 'Bear');
    const bear = g.field('Bear')[0];
    setup(g, { type: 'counter', seat: 0, iid: bear, kind: '+1/+1', delta: 2 }, { type: 'counter', seat: 0, iid: bear, kind: 'flying', delta: 1 });
    g.act({ kind: 'start' });
    cast(g, 'Exile', 0, [bear]); settle(g);
    expect(g.t.cards[g.field('Vault')[0]].counters).toEqual({ '+1/+1': 2, flying: 1 });
    expect(notes(g)).not.toMatch(/only if/);
  });

  it('… and of one returned to its owner\'s hand at a table with several phones (the card has a new id there)', () => {
    const g = table(CARDS, [['Vault', 'Unsummon', 'Bear', 'Elf'], []], records);
    g.put(0, 'Vault', 'Bear', 'Elf');
    const bear = g.field('Bear')[0];
    setup(g, { type: 'counter', seat: 0, iid: bear, kind: '+1/+1', delta: 3 });
    g.act({ kind: 'start' });
    cast(g, 'Unsummon', 0, [bear]); settle(g);
    expect(g.t.cards[g.field('Vault')[0]].counters).toEqual({ '+1/+1': 3 });
    // A creature with no counters leaving doesn't trigger it.
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: g.field('Elf'), to: 'graveyard' }] });
    expect(g.snap.stack.items).toHaveLength(0);
  });

  it('"enters with counters equal to THIS creature\'s toughness" reads the creature that says so, not the one entering', () => {
    const g = table(CARDS, [['Weaver', 'Ogre', 'Bear']], records);
    g.put(0, 'Weaver');
    g.act({ kind: 'start' });
    cast(g, 'Ogre'); settle(g);
    cast(g, 'Bear'); settle(g);
    expect(board(g)[0].battlefield).toEqual(['Bear 5/5 +1/+1×3', 'Ogre 7/7 +1/+1×3', 'Weaver 2/3']);
  });

  it('a creature with "enters with X counters" that returns from the graveyard has X = 0, with no note (107.3m)', () => {
    const g = table(CARDS, [['Hydra', 'Raise', 'Weaver']], records);
    g.put(0, 'Weaver');
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Hydra')], to: 'graveyard' });
    const hydra = g.find(0, 'Hydra', 'graveyard');
    g.act({ kind: 'start' });
    cast(g, 'Raise', 0, [hydra]); settle(g);
    expect(board(g)[0].battlefield).toEqual(['Hydra 3/3 +1/+1×3', 'Weaver 2/3']);
    expect(notes(g)).not.toMatch(/by hand/);
  });

  it('a planeswalker made a creature by an Equipment is a 0/0 that gets +1/+1 for each counter on it (208.3)', () => {
    const g = table(CARDS, [['Mage', 'Gift']], records);
    printed(g, 'Mage', { loyalty: '3' });
    g.put(0, 'Gift');
    g.act({ kind: 'start' });
    cast(g, 'Mage'); settle(g);
    const mage = g.field('Mage')[0];
    setup(g, { type: 'attach', seat: 0, iid: g.field('Gift')[0], to: mage });
    g.act({ kind: 'manual', seat: 0, events: [] });
    expect(chars(g, mage)).toMatchObject({ power: 3, toughness: 3 });
    expect(chars(g, mage)?.typeLine).toMatch(/Creature/);
    expect(chars(g, mage)?.typeLine).not.toMatch(/Planeswalker/);
    // It stays on the battlefield (not a 0/0 put into the graveyard).
    expect(g.field('Mage')).toHaveLength(1);
  });
});

describe('cards that come back', () => {
  const CARDS: Record<string, CardSpec> = {
    Pride: ['Legendary Creature — Cat Warrior', '', ['1', '2'], 2],
    Kitten: ['Creature — Cat', '', ['1', '1'], 1],
    Gardener: ['Legendary Creature — Treefolk', '', ['5', '5'], 5],
    Packlord: ['Creature — Elf Warrior', '', ['5', '5'], 4],
    Honoured: ['Creature — Elf Warrior', '', ['6', '6'], 4, '{3}{G}'],
  };
  const records: Record<string, CardBehaviour> = {
    // "Whenever one or more other Cats you control die, you may exile this, then return it to the battlefield under its owner's control."
    Pride: rec('Pride', [{ kind: 'triggered', event: { on: 'dies', what: { quantifier: 'one_or_more', controller: 'you', subtypes: ['Cat'], notThis: true } }, optional: true, effects: [{ kind: 'exile', what: { quantifier: 'this' } }, { kind: 'move', what: { quantifier: 'that' }, from: 'exile', to: 'battlefield', underControlOf: 'its_owner' }] }]),
    // "Whenever another nontoken creature you control dies, you may return it to the battlefield face down. It's a Forest land."
    Gardener: rec('Gardener', [{ kind: 'triggered', event: { on: 'dies', what: { quantifier: 'another', types: ['creature'], is: ['nontoken'], controller: 'you' } }, optional: true, effects: [{ kind: 'return_from_graveyard', what: { quantifier: 'that' }, to: 'battlefield', faceDown: true, underControlOf: 'its_owner' }, { kind: 'becomes', what: { quantifier: 'that' }, setTypes: ['land', 'Forest'], duration: 'permanent' }] }]),
    // "As an additional cost to cast this spell, behold an Elf and exile it."
    Honoured: rec('Honoured', [{ kind: 'static', effect: { kind: 'cost_change', what: { quantifier: 'this' }, delta: '', extraCosts: [{ kind: 'keyword', name: 'behold', param: 'Elf' }, { kind: 'exile', what: { quantifier: 'that' } }] }, zone: 'stack' }]),
  };

  it('"exile this, then return it" on a trigger about other creatures dying really brings it back (new object: no counters, nothing attached)', () => {
    const g = table({ ...CARDS, Blade: ['Artifact — Equipment', 'Equipped creature gets +1/+1.\nEquip {1}'] }, [['Pride', 'Kitten', 'Murder', 'Blade'], []], records);
    g.put(0, 'Pride', 'Kitten', 'Blade');
    const pride = g.field('Pride')[0], kitten = g.field('Kitten')[0];
    setup(g, { type: 'counter', seat: 0, iid: pride, kind: '+1/+1', delta: 2 }, { type: 'attach', seat: 0, iid: g.field('Blade')[0], to: pride });
    g.act({ kind: 'start' });
    cast(g, 'Murder', 0, [kitten]); settle(g);
    expect(names(g, 'exile')).toEqual([]);
    expect(board(g)[0].battlefield).toEqual(['Blade', 'Pride 1/2']);
  });

  it('several creatures die at once: each "you may return it" question names its creature; the one returned face down is a Forest land that taps for {G} (305.6, 708.2)', () => {
    const asked: string[] = [];
    const g = table(CARDS, [['Gardener', 'Bear', 'Ogre']], records, false);
    g.put(0, 'Gardener', 'Bear', 'Ogre');
    g.act({ kind: 'start' });
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.field('Bear')[0], g.field('Ogre')[0]], to: 'graveyard', destroy: true }] });
    settle(g, (q) => { asked.push(q.text); return q.kind === 'may' ? /\(Ogre\)/.test(q.text) : q.kind === 'order_items' ? q.items.map((i) => i.id) : true; });
    expect(asked.filter((t) => /Gardener \((Bear|Ogre)\)/.test(t))).toHaveLength(2);
    expect(names(g, 'graveyard')).toEqual(['Bear']);
    const land = g.t.players[0].zones.battlefield.find((i) => g.t.cards[i].faceDown)!;
    expect(chars(g, land)?.typeLine).toBe('Land — Forest');
    // The card's own abilities are gone; the land type's mana ability is the first one it has.
    g.act({ kind: 'activate', seat: 0, iid: land, index: 0 });
    expect(g.snap.pool?.['0']).toMatchObject({ G: 1 });
  });

  it('a face-down creature still has no abilities to activate (708.2)', () => {
    const g = table({ ...CARDS, Dork: ['Creature — Elf Druid', '{T}: Add {G}.', ['1', '1'], 1] }, [['Dork']], {}, false);
    g.put(0, 'Dork');
    setup(g, { type: 'flip', seat: 0, iid: g.field('Dork')[0], faceDown: true });
    g.act({ kind: 'start' });
    expect(g.refusal({ kind: 'activate', seat: 0, iid: g.field('Dork')[0], index: 0 })).toMatch(/face-down permanent has no abilities/);
  });

  it('champion (702.72) on the council record is one trigger: one creature is exiled, and it returns when the champion leaves', () => {
    const real = behaviourFor({ id: 'Packlord', name: "Wren's Run Packmaster", typeLine: 'Creature — Elf Warrior', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [] }, RECORDS as unknown as CouncilRecords)!;
    expect(real.source).toBe('council');
    const g = table(CARDS, [['Packlord', 'Elf', 'Elf']], {}, false);
    g.behaviours.Packlord = real;
    g.put(0, 'Elf', 'Elf');
    g.act({ kind: 'start' });
    cast(g, 'Packlord');
    settle(g, (q) => (q.kind === 'choose_objects' ? q.among.slice(0, 1) : true));
    expect(names(g, 'exile')).toEqual(['Elf']);
    expect(g.field('Elf')).toHaveLength(1);
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: g.field('Packlord'), to: 'graveyard', destroy: true }] });
    settle(g);
    expect(names(g, 'exile')).toEqual([]);
    expect(g.field('Elf')).toHaveLength(2);
  });

  it('an additional cost the engine can\'t charge is said, not skipped in silence', () => {
    const g = table(CARDS, [['Honoured', 'Elf']], records, false);
    g.put(0, 'Elf');
    g.act({ kind: 'start' });
    cast(g, 'Honoured'); settle(g);
    expect(notes(g)).toMatch(/Honoured: pay its additional cost by hand \(behold Elf, exile it\)/);
  });
});

describe('sacrifice (701.21)', () => {
  const CARDS: Record<string, CardSpec> = {
    Rebirth: ['Sorcery', ''],
    Legacy: ['Sorcery', ''],
    Blade: ['Artifact — Equipment', 'Equipped creature gets +3/+0.\nEquip {1}'],
  };
  const records: Record<string, CardBehaviour> = {
    // "Each player exiles all creature cards from their graveyard, then sacrifices all creatures they control, then puts all cards they exiled this way onto the battlefield."
    Rebirth: spell('Rebirth', [
      { kind: 'exile', what: { quantifier: 'each', types: ['creature'], noun: 'card', zone: 'graveyard' } },
      { kind: 'sacrifice', who: 'each_player', what: { quantifier: 'each', types: ['creature'] } },
      { kind: 'move', what: { quantifier: 'each', noun: 'card', zone: 'exile', exiledWith: 'this' }, from: 'exile', to: 'battlefield', underControlOf: 'its_owner' },
    ]),
    // "As an additional cost to cast this spell, sacrifice a creature. Draw cards equal to the sacrificed creature's power."
    Legacy: rec('Legacy', [{ kind: 'spell', additionalCosts: [{ kind: 'sacrifice', what: { quantifier: 'a', types: ['creature'] } }], effects: [{ kind: 'draw', who: 'you', amount: { stat: 'power', of: { quantifier: 'that' } } }] }]),
  };

  it('"each player sacrifices all creatures they control" takes every creature, with no choice; the exiled creature cards then come in', () => {
    const g = table(CARDS, [['Rebirth', 'Bear', 'Elf', 'Ogre'], ['Bear', 'Elf', 'Ogre']], records);
    g.put(0, 'Bear', 'Elf').put(1, 'Bear', 'Elf');
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Ogre')], to: 'graveyard' }, { type: 'move', seat: 1, iids: [g.hand('Ogre', 1)], to: 'graveyard' });
    g.act({ kind: 'start' });
    const asked: string[] = [];
    cast(g, 'Rebirth'); settle(g, (q) => { asked.push(q.text); return true; });
    expect(asked.filter((t) => /sacrifice/i.test(t))).toEqual([]);
    expect(board(g).map((b) => b.battlefield)).toEqual([['Ogre 4/4'], ['Ogre 4/4']]);
    expect(board(g).map((b) => b.graveyard)).toEqual([['Bear', 'Elf', 'Rebirth'], ['Bear', 'Elf']]);
    expect(names(g, 'exile')).toEqual([]);
  });

  it('"Sacrifice this: draw a card for each counter on it" counts the counters it had as it was sacrificed (608.2h)', () => {
    const g = table({ ...CARDS, Dais: ['Artifact', ''] }, [['Dais']], { Dais: rec('Dais', [{ kind: 'activated', costs: [{ kind: 'sacrifice', what: { quantifier: 'this' } }], effects: [{ kind: 'draw', who: 'you', amount: { counters: 'charge', on: { quantifier: 'this' } } }], isManaAbility: false }]) }, false);
    g.put(0, 'Dais');
    const dais = g.field('Dais')[0];
    setup(g, { type: 'counter', seat: 0, iid: dais, kind: 'charge', delta: 3 });
    g.act({ kind: 'start' });
    const before = names(g, 'hand').length;
    g.act({ kind: 'activate', seat: 0, iid: dais, index: 0 }); settle(g);
    expect(names(g, 'hand').length).toBe(before + 3);
    expect(names(g, 'graveyard')).toEqual(['Dais']);
  });

  it('"the sacrificed creature\'s power" of a spell\'s additional cost is its power as it was sacrificed (counters, Equipment), not the printed one', () => {
    const g = table(CARDS, [['Legacy', 'Bear', 'Blade']], records, false);
    g.put(0, 'Bear', 'Blade');
    const bear = g.field('Bear')[0];
    setup(g, { type: 'counter', seat: 0, iid: bear, kind: '+1/+1', delta: 1 }, { type: 'attach', seat: 0, iid: g.field('Blade')[0], to: bear });
    g.act({ kind: 'start' });
    const before = names(g, 'hand').length;
    cast(g, 'Legacy'); settle(g, (q) => (q.kind === 'choose_objects' ? q.among.slice(0, 1) : true));
    // 2 printed + 1 counter + 3 from the Equipment = 6 cards; the spell left the hand.
    expect(names(g, 'hand').length).toBe(before - 1 + 6);
  });
});

describe('Auras', () => {
  it('"if this would be put into a graveyard from anywhere, exile it instead" on an Aura whose creature dies: exiled, with no "by hand" note (614.1a)', () => {
    const g = table({ Grudge: ['Enchantment — Aura', ''] }, [['Grudge', 'Bear', 'Murder']], {
      Grudge: rec('Grudge', [
        kw('enchant', 'creature'),
        { kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'enchanted', types: ['creature'] }, power: 1, toughness: 1, layer: '7c' } },
        { kind: 'replacement', effect: { kind: 'instead', event: { on: 'put_into_graveyard', what: { quantifier: 'this' }, from: 'anywhere' }, effects: [{ kind: 'exile', what: { quantifier: 'this' } }] } },
      ]),
    }, false);
    g.put(0, 'Bear');
    const bear = g.field('Bear')[0];
    g.act({ kind: 'start' });
    cast(g, 'Grudge', 0, [bear]); settle(g);
    expect(board(g)[0].battlefield).toEqual(['Bear 3/3', 'Grudge on:Bear']);
    cast(g, 'Murder', 0, [bear]); settle(g);
    expect(names(g, 'exile')).toEqual(['Grudge']);
    expect(names(g, 'graveyard')).toEqual(['Bear', 'Murder']);
    expect(notes(g)).not.toMatch(/by hand/);
  });
});

void etb;
