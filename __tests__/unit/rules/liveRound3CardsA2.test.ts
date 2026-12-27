/**
 * Round 3, cards A (second file): more of the pod's deck cards the card lab left "by hand".
 * Made-up cards with the same wording or the same record shape (never a printed card's text).
 */

import { spellCost } from '@/rules/engine/costs';
import { LiveTable, type CardSpec } from './liveTable';
import { BASE, cast, chars, names, notes, rec, settle, setup, spell, toQuestion } from './liveRound3Kit';

void spell; void names; void notes; void chars; void setup; void cast; void toQuestion; void rec;

describe('"Earthbend N. When you do, … fights …" read from the text', () => {
  const CARDS = { ...BASE, Tremor: ['Sorcery', 'Earthbend 2. When you do, up to one target creature you control fights target creature an opponent controls.'] as CardSpec };

  it('the land becomes a 0/0 haste creature with two counters; then the fight has its own targets', () => {
    const g = new LiveTable(CARDS, [['Tremor', 'Forest', 'Ogre'], ['Bear']]);
    g.put(0, 'Forest', 'Ogre').put(1, 'Bear');
    g.act({ kind: 'start' });
    cast(g, 'Tremor');
    const forest = g.field('Forest')[0], ogre = g.field('Ogre')[0], bear = g.field('Bear', 1)[0];
    settle(g, (q) => (q.kind === 'choose_objects' ? (q.among.includes(ogre) ? [ogre] : q.among.includes(bear) ? [bear] : [q.among[0]]) : true));
    expect(notes(g)).not.toMatch(/by hand/);
    expect(chars(g, forest)).toMatchObject({ power: 2, toughness: 2 });
    expect(chars(g, forest).typeLine).toMatch(/Creature/);
    expect(chars(g, forest).keywords).toContain('haste');
    // The Ogre (4/4) fought the Bear (2/2).
    expect(names(g, 'graveyard', 1)).toEqual(['Bear']);
    expect(g.snap.overlay.damage[ogre]).toBe(2);
  });
});

describe('"as long as this creature is attacking, it gets +X/+0, where X is the number of lands defending player controls"', () => {
  const CARDS = { ...BASE, Raider: ['Creature — Human', '', ['0', '4']] as CardSpec };
  const records = { Raider: rec('Raider', [{ kind: 'static', condition: { kind: 'that_is', what: { quantifier: 'this', is: ['attacking'] } },
    effect: { kind: 'pump_all', what: { quantifier: 'this' }, power: { countOf: { quantifier: 'each', types: ['land'], controller: 'defending_player' } }, toughness: 0, layer: '7c' } }]) };

  it('counts the lands of the player it attacks, only while it attacks, with no "by hand" note', () => {
    const g = new LiveTable(CARDS, [['Raider', 'Forest'], ['Forest', 'Forest', 'Forest', 'Elf'], ['Forest']], records);
    g.put(0, 'Raider', 'Forest').put(1, 'Forest', 'Forest', 'Forest', 'Elf').put(2, 'Forest');
    g.act({ kind: 'start' });
    const raider = g.field('Raider')[0];
    expect(chars(g, raider).power).toBe(0);
    g.act({ kind: 'advance', seat: 0, until: 'declare_blockers', attackers: [{ iid: raider, defender: 1 }] });
    // The defender is asked about blocks: the attack is on, and it counts their three lands.
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 1 });
    expect(chars(g, raider).power).toBe(3);
    settle(g, () => []);
    for (let i = 0; i < 8 && g.t.step !== 'main2'; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(g.t.players[1].life).toBe(37);
    expect(chars(g, raider).power).toBe(0);
    expect(notes(g)).not.toMatch(/can't tell|by hand/);
  });
});

describe('"exile all creatures except those that share a creature type with a creature that convoked this spell, all artifacts, and all enchantments"', () => {
  const CARDS = { ...BASE, Reckoning: ['Sorcery', '', undefined, 4, '{4}'] as CardSpec, Golem: ['Artifact Creature — Elf Golem', '', ['3', '3']] as CardSpec };
  const records = { Reckoning: rec('Reckoning', [{ kind: 'keyword', name: 'convoke', rule: '702.51' }, { kind: 'spell', effects: [{ kind: 'exile', what: { quantifier: 'each', noun: 'permanent', anyOf: [
    { quantifier: 'each', types: ['creature'], notSharesCreatureTypeWith: 'convoked' }, { quantifier: 'each', types: ['artifact'] }, { quantifier: 'each', types: ['enchantment'] },
  ] } }] }]) };
  const start = () => {
    const g = new LiveTable(CARDS, [['Reckoning', 'Elf', 'Bear', 'Forest'], ['Elf', 'Ogre', 'Relic', 'Shrine', 'Golem']], records);
    g.put(0, 'Elf', 'Bear', 'Forest').put(1, 'Elf', 'Ogre', 'Relic', 'Shrine', 'Golem');
    g.act({ kind: 'start' });
    return g;
  };

  it('the Elf that convoked it spares every Elf (not the artifact one); the question is asked even when the mana is paid by hand', () => {
    const g = start();
    cast(g, 'Reckoning');
    expect(g.question!.text).toMatch(/convoke: tap which creatures/);
    g.act({ kind: 'answer', seat: 0, answer: [g.field('Elf')[0]] });
    expect(g.t.cards[g.field('Elf')[0]].tapped).toBe(true);
    settle(g);
    expect(names(g, 'battlefield', 0).sort()).toEqual(['Elf', 'Forest']);
    // The opponent's Elf shares the type; their Elf Golem is exiled as an artifact all the same.
    expect(names(g, 'battlefield', 1)).toEqual(['Elf']);
    expect(names(g, 'exile', 1).sort()).toEqual(['Golem', 'Ogre', 'Relic', 'Shrine']);
    expect(notes(g)).not.toMatch(/can't check|by hand/);
  });

  it('nothing convoked it: every creature goes', () => {
    const g = start();
    cast(g, 'Reckoning');
    g.act({ kind: 'answer', seat: 0, answer: [] });
    settle(g);
    expect(names(g, 'battlefield', 0)).toEqual(['Forest']);
    expect(names(g, 'battlefield', 1)).toEqual([]);
  });
});

describe('eternalize and embalm: the token copy is black (white) and has no mana cost', () => {
  const CARDS = { ...BASE, Zealot: ['Creature — Snake Druid', 'Eternalize {2}{G}{G}', ['1', '4'], 2, '{1}{G}'] as CardSpec, Scribe: ['Creature — Human Cleric', 'Embalm {W}', ['1', '1'], 2, '{1}{U}'] as CardSpec };
  const run = (name: string) => {
    const g = new LiveTable(CARDS, [[name], []]);
    (g.t.defs[name] as { colors: string[] }).colors = name === 'Zealot' ? ['G'] : ['U'];
    g.act({ kind: 'start' });
    setup(g, { type: 'move', seat: 0, iids: [g.hand(name)], to: 'graveyard' });
    const card = g.find(0, name, 'graveyard');
    const index = g.behaviours[name]!.faces[0].abilities.findIndex((a) => a.kind === 'activated' && a.zone === 'graveyard');
    g.act({ kind: 'activate', seat: 0, iid: card, index, pay: { self: true } });
    settle(g);
    return { g, token: g.t.players[0].zones.battlefield.find((i) => g.t.cards[i].isToken)! };
  };

  it('eternalize: a 4/4 black Zombie with mana value 0, and nothing left to do by hand', () => {
    const { g, token } = run('Zealot');
    expect(chars(g, token)).toMatchObject({ power: 4, toughness: 4, colors: ['B'], manaValue: 0 });
    expect(chars(g, token).typeLine).toMatch(/Zombie Snake Druid|Snake Druid Zombie/);
    expect(notes(g)).not.toMatch(/by hand/);
  });

  it('embalm: a white Zombie of its own size, mana value 0', () => {
    const { g, token } = run('Scribe');
    expect(chars(g, token)).toMatchObject({ power: 1, toughness: 1, colors: ['W'], manaValue: 0 });
    expect(notes(g)).not.toMatch(/by hand/);
  });
});

describe('passing the suspicion on: "you may suspect one of the other creatures; if you do, this is no longer suspected"', () => {
  const CARDS = { ...BASE, Scapegoat: ['Creature — Goat', '', ['1', '1']] as CardSpec };
  const records = { Scapegoat: rec('Scapegoat', [
    { kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects: [{ kind: 'keyword_action', name: 'suspect', what: { quantifier: 'this' }, rule: '701.60' }] },
    { kind: 'triggered', event: { on: 'enters', what: { quantifier: 'one_or_more', controller: 'you', types: ['creature'], notThis: true } }, condition: { kind: 'that_is', what: { quantifier: 'this', is: ['suspected'] } },
      effects: [{ kind: 'may', who: 'you', effects: [{ kind: 'keyword_action', name: 'suspect', what: { quantifier: 'one_of_those', types: ['creature'], notThis: true }, rule: '701.60' }], ifDo: [{ kind: 'keyword_action', name: 'unsuspect', what: { quantifier: 'this' }, rule: '701.60' }] }] },
  ]) };
  const start = () => {
    const g = new LiveTable(CARDS, [['Scapegoat', 'Bear', 'Elf'], []], records);
    g.act({ kind: 'start' });
    cast(g, 'Scapegoat'); settle(g);
    return g;
  };

  it('yes: the new creature is suspected (menace, can\'t block) and the Scapegoat no longer is', () => {
    const g = start();
    const goat = g.field('Scapegoat')[0];
    expect(g.t.cards[goat].chosen?.suspected).toBeTruthy();
    cast(g, 'Bear'); toQuestion(g);
    expect(g.question).toMatchObject({ kind: 'may' });
    expect(g.question!.text).toMatch(/suspect Bear\?/);
    g.act({ kind: 'answer', seat: 0, answer: true });
    settle(g);
    const bear = g.field('Bear')[0];
    expect(g.t.cards[bear].chosen?.suspected).toBeTruthy();
    expect(chars(g, bear).keywords).toContain('menace');
    expect(g.t.cards[goat].chosen?.suspected).toBeFalsy();
    expect(chars(g, goat).keywords).not.toContain('menace');
    // It isn't suspected any more: the next creature doesn't trigger it (intervening "if").
    cast(g, 'Elf');
    settle(g, () => { throw new Error('nothing should be asked'); });
    expect(notes(g)).not.toMatch(/by hand/);
  });

  it('no: nothing changes', () => {
    const g = start();
    cast(g, 'Bear'); toQuestion(g);
    g.act({ kind: 'answer', seat: 0, answer: false });
    settle(g);
    expect(g.t.cards[g.field('Scapegoat')[0]].chosen?.suspected).toBeTruthy();
    expect(g.t.cards[g.field('Bear')[0]].chosen?.suspected).toBeFalsy();
  });
});

describe('"prevent half that damage, rounded up" for you and your permanents; double for opponents and theirs', () => {
  const CARDS = { ...BASE, Warden: ['Creature — Angel', '', ['5', '5']] as CardSpec, Zap: ['Instant', 'Zap deals 3 damage to any target.'] as CardSpec };
  const records = { Warden: rec('Warden', [
    { kind: 'replacement', effect: { kind: 'multiply', what: 'damage', factor: 2, to: { quantifier: 'a', noun: 'permanent', controller: 'opponent', orPlayer: 'opponent' } } },
    { kind: 'replacement', effect: { kind: 'prevent', damageTo: { quantifier: 'a', noun: 'permanent', controller: 'you', orPlayer: 'you' }, half: 'up' } },
  ]) };

  it('3 damage: 6 to an opponent or their creature, 1 to you or your creature', () => {
    const g = new LiveTable(CARDS, [['Warden', 'Zap', 'Zap', 'Bear'], ['Zap', 'Zap', 'Ogre']], records);
    g.put(0, 'Warden', 'Bear').put(1, 'Ogre');
    g.act({ kind: 'start' });
    cast(g, 'Zap', 0, { targets: { t0: [{ seat: 1 }] } }); settle(g);
    expect(g.t.players[1].life).toBe(34);
    cast(g, 'Zap', 0, { targets: { t0: [{ iid: g.field('Ogre', 1)[0] }] } }); settle(g);
    expect(names(g, 'graveyard', 1)).toContain('Ogre');
    g.act({ kind: 'hold', seat: 1 });
    g.act({ kind: 'pass', seat: 0 });
    cast(g, 'Zap', 1, { targets: { t0: [{ seat: 0 }] } }); settle(g);
    // 3 would be dealt: 2 prevented (half, rounded up), 1 dealt.
    expect(g.t.players[0].life).toBe(39);
    g.act({ kind: 'hold', seat: 1 });
    g.act({ kind: 'pass', seat: 0 });
    const bear = g.field('Bear')[0];
    cast(g, 'Zap', 1, { targets: { t0: [{ iid: bear }] } }); settle(g);
    expect(g.field('Bear')).toEqual([bear]);
    expect(g.snap.overlay.damage[bear]).toBe(1);
  });
});

describe('"its owner may play it for as long as it remains exiled; a spell cast this way costs {2} more"', () => {
  const CARDS = { ...BASE, Seizure: ['Sorcery', ''] as CardSpec };
  const records = { Seizure: spell('Seizure', [
    { kind: 'target', who: 'target_opponent' },
    { kind: 'look_at', who: 'you', what: 'hand', of: 'that_player' },
    { kind: 'may', who: 'you', effects: [{ kind: 'exile', what: { quantifier: 'chosen', noun: 'card', notTypes: ['land'], zone: 'hand', controller: 'that_player' } }],
      ifDo: [{ kind: 'may_play', who: 'that_player', what: { quantifier: 'that' }, mode: 'play', until: 'permanent', costChange: '+{2}' }] },
  ]) };

  it('the exiled card is its owner\'s to cast, for its cost plus {2} (on the pay sheet, not "by hand")', () => {
    const g = new LiveTable({ ...CARDS, Ogre: ['Creature — Ogre', '', ['4', '4'], 4, '{2}{R}{R}'] }, [['Seizure'], ['Ogre', 'Forest']], records);
    g.act({ kind: 'start' });
    cast(g, 'Seizure');
    const ogre = g.hand('Ogre', 1);
    settle(g, (q) => (q.kind === 'dig' ? { top: [], away: [] } : q.kind === 'choose_objects' ? [ogre] : true));
    expect(names(g, 'exile', 1)).toEqual(['Ogre']);
    expect(notes(g)).not.toMatch(/by hand/);
    expect(g.snap.overlay.mayPlay).toMatchObject([{ iids: [ogre], seat: 1, extra: '{2}' }]);
    const cost = spellCost({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf, 1, ogre)!;
    expect(cost.total).toBe(6);
    expect(cost.lines).toEqual(['{2}{R}{R}', '+ {2} (cast this way)', '= 6']);
    // On their turn the owner casts it from exile.
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' }); settle(g, () => []);
    g.act({ kind: 'cast', seat: 1, iid: ogre, pay: { self: true } });
    settle(g);
    expect(names(g, 'battlefield', 1)).toEqual(['Ogre']);
  });
});

describe('power-up (702.193)', () => {
  const CARDS = { ...BASE, Conqueror: ['Creature — Human Villain', '', ['4', '5'], 4, '{2}{U}{U}'] as CardSpec };
  const records = { Conqueror: rec('Conqueror', [{ kind: 'activated', keyword: 'power-up', costs: [{ kind: 'mana', mana: '{5}{U}{U}{U}' }], isManaAbility: false,
    effects: [{ kind: 'add_counters', what: { quantifier: 'this' }, counter: '+1/+1', amount: 1 }, { kind: 'extra_turn', who: 'you', noPowerUp: true }] }]) };

  it('the turn it entered its cost is reduced by its mana cost; it is activated only once; the extra turn follows', () => {
    const g = new LiveTable(CARDS, [['Conqueror'], []], records);
    g.act({ kind: 'start' });
    cast(g, 'Conqueror'); settle(g);
    const kang = g.field('Conqueror')[0];
    g.act({ kind: 'activate', seat: 0, iid: kang, index: 0 });
    // {5}{U}{U}{U} less {2}{U}{U} = {3}{U} (702.193b).
    expect(notes(g)).toMatch(/power-up — it entered this turn, so its cost is reduced by its mana cost \{2\}\{U\}\{U\}: pay \{3\}\{U\}/);
    settle(g);
    expect(g.t.cards[kang].counters['+1/+1']).toBe(1);
    expect(g.refusal({ kind: 'activate', seat: 0, iid: kang, index: 0 })).toMatch(/can be activated only once \(702\.193a\)/);
    // The extra turn: the same player again.
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' }); settle(g, () => []);
    expect(g.t.activeSeat).toBe(0);
    expect(g.t.turn).toBe(2);
  });

  it('on a later turn it costs its full cost; during the extra turn it grants, no power-up ability can be activated', () => {
    const g = new LiveTable(CARDS, [['Conqueror', 'Conqueror'], []], records);
    g.put(0, 'Conqueror', 'Conqueror');
    g.act({ kind: 'start' });
    const [first, second] = g.field('Conqueror');
    g.act({ kind: 'activate', seat: 0, iid: first, index: 0 });
    expect(notes(g)).not.toMatch(/reduced/);
    settle(g);
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' }); settle(g, () => []);
    expect(g.t.activeSeat).toBe(0);
    // "During that turn, power-up abilities can't be activated": the other one's too.
    expect(g.refusal({ kind: 'activate', seat: 0, iid: second, index: 0 })).toMatch(/power-up abilities can't be activated this turn/);
    // The opponent's turn passes (whoever holds priority passes), and on the next turn of ours it can be activated again.
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' }); settle(g, () => []);
    for (let i = 0; i < 40 && g.t.activeSeat !== 0; i++) { if (g.snap.pending) g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: [] as never }); else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 1 }); }
    expect(g.t.activeSeat).toBe(0);
    expect(g.t.turn).toBe(4);
    expect(g.refusal({ kind: 'activate', seat: 0, iid: second, index: 0 })).toBeNull();
  });
});

describe('refusals the card lab reported, checked on a board where the card can work', () => {
  it('"{T}, Remove X storage counters: Add X mana in any combination, only for Dragon spells": X is what was removed', () => {
    const CARDS = { ...BASE, Vault: ['Land', ''] as CardSpec, Wyrm: ['Creature — Dragon', '', ['4', '4'], 3, '{2}{R}'] as CardSpec };
    const records = { Vault: rec('Vault', [{ kind: 'activated', isManaAbility: true, costs: [{ kind: 'tap' }, { kind: 'remove_counters', counter: 'storage', amount: 'X', from: { quantifier: 'this' } }],
      effects: [{ kind: 'add_mana', produces: [], amount: 'X', choice: 'any_combination', spendOn: [{ quantifier: 'a', noun: 'spell', subtypes: ['Dragon'] }] }] }]) };
    const g = new LiveTable(CARDS, [['Vault', 'Wyrm', 'Bear'], []], records);
    g.put(0, 'Vault');
    const vault = g.field('Vault')[0];
    setup(g, { type: 'counter', seat: 0, iid: vault, kind: 'storage', delta: 3 });
    g.act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: vault, index: 0 });
    expect(g.question).toMatchObject({ kind: 'number' });
    // More than it has is refused; three is fine.
    expect(g.refusal({ kind: 'answer', seat: 0, answer: 4 })).toMatch(/it hasn't 4 storage counters/);
    g.act({ kind: 'answer', seat: 0, answer: 3 });
    expect(g.question).toMatchObject({ kind: 'divide', total: 3 });
    g.act({ kind: 'answer', seat: 0, answer: [0, 0, 0, 3, 0] });
    expect(notes(g)).not.toMatch(/add the mana by hand/);
    expect(g.t.cards[vault].counters.storage ?? 0).toBe(0);
    expect(g.snap.tied?.['0']).toMatchObject([{ mana: { R: 3 }, only: 'Dragon spells' }]);
    // It pays for a Dragon, not for a Bear.
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Bear') });
    expect(g.snap.tied?.['0']).toMatchObject([{ mana: { R: 3 } }]);
    settle(g);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Wyrm') });
    expect(g.snap.tied?.['0'] ?? []).toEqual([]);
  });

  it('"Tap three untapped Elves you control: …": the Elf with the ability can be one of the three', () => {
    const CARDS = { ...BASE, Noble: ['Creature — Elf Noble', '', ['4', '4']] as CardSpec };
    const records = { Noble: rec('Noble', [{ kind: 'activated', isManaAbility: false, costs: [{ kind: 'tap_other', what: { quantifier: 'a', count: 3, subtypes: ['Elf'], controller: 'you', is: ['untapped'] } }], effects: [{ kind: 'draw', who: 'you', amount: 1 }] }]) };
    const g = new LiveTable(CARDS, [['Noble', 'Elf', 'Elf', 'Bear'], []], records);
    g.put(0, 'Noble', 'Elf', 'Elf', 'Bear');
    g.act({ kind: 'start' });
    const noble = g.field('Noble')[0];
    g.act({ kind: 'activate', seat: 0, iid: noble, index: 0 });
    expect(g.t.cards[noble].tapped).toBe(true);
    expect(g.field('Elf').every((x) => g.t.cards[x].tapped)).toBe(true);
    expect(g.t.cards[g.field('Bear')[0]].tapped).toBe(false);
    // Nothing left to tap: refused.
    expect(g.refusal({ kind: 'activate', seat: 0, iid: noble, index: 0 })).toMatch(/not enough untapped permanents to tap/);
  });

  it('"This ability costs {1} less to activate for each legendary creature you control"', () => {
    const CARDS = { ...BASE, Seat: ['Legendary Land', ''] as CardSpec, Hero: ['Legendary Creature — Human', '', ['2', '2']] as CardSpec, Champion: ['Legendary Creature — Human', '', ['3', '3']] as CardSpec };
    const records = { Seat: rec('Seat', [{ kind: 'activated', isManaAbility: false, zone: 'hand', costs: [{ kind: 'mana', mana: '{2}{W}' }, { kind: 'discard', amount: 1, what: { quantifier: 'this' } }],
      effects: [{ kind: 'damage', to: { quantifier: 'target', types: ['creature'] }, amount: 4 }],
      costChange: { delta: '-{1}', per: { countOf: { quantifier: 'each', types: ['creature'], supertypes: ['legendary'], controller: 'you' } } } }]) };
    const g = new LiveTable(CARDS, [['Seat', 'Hero', 'Champion'], ['Ogre']], records);
    g.put(0, 'Hero', 'Champion').put(1, 'Ogre');
    g.act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.hand('Seat'), index: 0, targets: { t0: [{ iid: g.field('Ogre', 1)[0] }] } });
    expect(notes(g)).toMatch(/Seat: it costs \{2\} less to activate: pay \{W\}/);
    settle(g);
    expect(names(g, 'graveyard', 1)).toEqual(['Ogre']);
  });
});

describe('"its controller" of a countered spell', () => {
  const CARDS = { ...BASE, Jammer: ['Artifact Creature — Robot', '{U}, Sacrifice this creature: Counter target instant or sorcery spell unless its controller pays {3}.', ['2', '1']] as CardSpec,
    Warden: ['Creature — Faerie', '', ['3', '4']] as CardSpec, Rite: ['Sorcery', 'You gain 5 life.'] as CardSpec };
  const records = { Warden: rec('Warden', [{ kind: 'activated', isManaAbility: false, costs: [{ kind: 'mana', mana: '{1}{U}' }],
    effects: [{ kind: 'counter_spell', what: { quantifier: 'target', noun: 'spell', notTypes: ['creature'] } }, { kind: 'draw', who: 'its_controller', amount: 1 }] }]) };
  const start = (mine: string) => {
    const g = new LiveTable(CARDS, [[mine], ['Rite']], records);
    g.put(0, mine);
    g.act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' }); settle(g, () => []);
    for (let i = 0; i < 8 && !(g.t.step === 'main1' && g.snap.stack.priority === 1); i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    cast(g, 'Rite', 1);
    g.act({ kind: 'pass', seat: 1 });
    return g;
  };

  it('"counter target spell unless its controller pays {3}": the spell\'s controller is asked', () => {
    const g = start('Jammer');
    const index = g.behaviours.Jammer!.faces[0].abilities.findIndex((a) => a.kind === 'activated');
    g.act({ kind: 'activate', seat: 0, iid: g.field('Jammer')[0], index, pay: { self: true } });
    settle(g, (q) => (q.kind === 'choose_objects' ? q.among.slice(0, 1) : q.kind === 'pay' ? (expect(q.seat).toBe(1), false) : true));
    expect(notes(g)).not.toMatch(/by hand/);
    expect(g.t.players[1].life).toBe(40);
    expect(names(g, 'graveyard', 1)).toEqual(['Rite']);
  });

  it('"counter target noncreature spell; its controller draws a card": that player draws', () => {
    const g = start('Warden');
    const library = g.t.players[1].zones.library.length;
    const index = g.behaviours.Warden!.faces[0].abilities.findIndex((a) => a.kind === 'activated');
    g.act({ kind: 'activate', seat: 0, iid: g.field('Warden')[0], index, pay: { self: true } });
    settle(g, (q) => (q.kind === 'choose_objects' ? q.among.slice(0, 1) : true));
    expect(notes(g)).not.toMatch(/by hand/);
    expect(g.t.players[1].life).toBe(40);
    expect(g.t.players[1].zones.library.length).toBe(library - 1);
    expect(names(g, 'graveyard', 1)).toEqual(['Rite']);
  });
});

describe('more lab refusals that hid real gaps', () => {
  it('"copy target creature spell you control, except it isn\'t legendary": both stay (the token copy isn\'t legendary)', () => {
    const CARDS = { ...BASE, Hero: ['Legendary Creature — Human', '', ['2', '2']] as CardSpec, Twin: ['Instant', ''] as CardSpec };
    const records = { Twin: spell('Twin', [{ kind: 'copy_spell', what: { quantifier: 'target', noun: 'spell', types: ['creature'], controller: 'you' }, exceptions: { notLegendary: true } }]) };
    const g = new LiveTable(CARDS, [['Hero', 'Twin'], []], records);
    g.act({ kind: 'start' });
    cast(g, 'Hero');
    cast(g, 'Twin');
    settle(g, (q) => (q.kind === 'choose_objects' ? q.among.slice(0, 1) : true));
    const heroes = g.field('Hero');
    expect(heroes).toHaveLength(2);
    expect(heroes.filter((x) => g.t.cards[x].isToken)).toHaveLength(1);
    const token = heroes.find((x) => g.t.cards[x].isToken)!;
    expect(chars(g, token).typeLine).not.toMatch(/Legendary/);
    expect(notes(g)).not.toMatch(/by hand/);
  });

  it('"destroy target artifact defending player controls": only that player\'s artifacts can be chosen', () => {
    const CARDS = { ...BASE, Ape: ['Creature — Ape', '', ['7', '6']] as CardSpec };
    const records = { Ape: rec('Ape', [{ kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'this' } }, effects: [{ kind: 'destroy', what: { quantifier: 'target', anyTypes: ['artifact', 'enchantment'], controller: 'defending_player' } }] }]) };
    const g = new LiveTable(CARDS, [['Ape', 'Relic', 'Shrine'], ['Relic', 'Shrine', 'Elf'], ['Relic']], records);
    g.put(0, 'Ape', 'Relic', 'Shrine').put(1, 'Relic', 'Shrine', 'Elf').put(2, 'Relic');
    g.act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'declare_blockers', attackers: [{ iid: g.field('Ape')[0], defender: 1 }] });
    const q = g.question!;
    expect(q.kind === 'choose_objects' && q.among.sort()).toEqual([g.field('Relic', 1)[0], g.field('Shrine', 1)[0]].sort());
    g.act({ kind: 'answer', seat: 0, answer: [g.field('Relic', 1)[0]] });
    settle(g, () => []);
    expect(names(g, 'graveyard', 1)).toEqual(['Relic']);
    expect(names(g, 'battlefield', 0).sort()).toEqual(['Ape', 'Relic', 'Shrine']);
    expect(notes(g)).not.toMatch(/can't check/);
  });

  it('"equipped permanent isn\'t a planeswalker and is a creature; it gets +1/+1 for each counter on it": 0/0 plus its counters', () => {
    const CARDS = { ...BASE, Gift: ['Artifact — Equipment', ''] as CardSpec, Sage: ['Legendary Planeswalker — Sage', ''] as CardSpec };
    const records = { Gift: rec('Gift', [
      { kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'equipped', types: ['creature'] }, power: { counters: 'any', on: { quantifier: 'equipped' } }, toughness: { counters: 'any', on: { quantifier: 'equipped' } }, layer: '7c' } },
      { kind: 'static', effect: { kind: 'animate', what: { quantifier: 'equipped', noun: 'permanent' }, addTypes: ['creature'], removeTypes: ['planeswalker'], layer: '4' } },
    ]) };
    const g = new LiveTable(CARDS, [['Gift', 'Sage'], []], records);
    g.put(0, 'Gift', 'Sage');
    const sage = g.field('Sage')[0];
    setup(g, { type: 'counter', seat: 0, iid: sage, kind: 'loyalty', delta: 4 }, { type: 'attach', seat: 0, iid: g.field('Gift')[0], to: sage });
    g.act({ kind: 'start' });
    // (205.1a: a planeswalker's own type goes with the card type.)
    expect(chars(g, sage).typeLine).toBe('Legendary Creature');
    expect(chars(g, sage)).toMatchObject({ power: 4, toughness: 4 });
    // It stays on the battlefield (toughness 4, not "no toughness").
    expect(g.field('Sage')).toEqual([sage]);
  });
});
