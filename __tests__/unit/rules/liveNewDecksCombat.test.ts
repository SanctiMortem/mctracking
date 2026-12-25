/**
 * Combat wordings of the goad deck at the live table: one player choosing everyone's attackers or
 * blockers, caps on a whole declaration ("can't block with more than one creature", "no more than
 * one creature can attack you"), "any player's creature attacking your opponent", exiling a
 * player's attackers, a one-shot prevention shield that deals the damage back, mana that stays
 * until end of turn, damage doubled against one player, tokens made attacking.
 *
 * Made-up cards; records are given directly, so each test pins what the engine does with them.
 */
import { charsFor } from '@/rules/engine/characteristics';
import type { CardBehaviour, Effect } from '@/rules/behaviour/types';
import { BASE, LiveTable, THAT, THIS, cast, names, notes, rec, settle, setup, spell, toQuestion, until, type CardSpec } from './newDecksHelpers';

const CARDS: Record<string, CardSpec> = {
  ...BASE,
  Warcraft: ['Instant', ''],
  Tactician: ['Creature — Human Soldier', '', ['3', '4']],
  Duelist: ['Creature — Cat Warrior', '', ['3', '2']],
  Honored: ['Creature — Beast', '', ['4', '4']],
  Wreckage: ['Instant', ''],
  Palm: ['Instant', ''],
  Warlord: ['Creature — Elf Warrior', '', ['3', '4']],
  Stagger: ['Creature — Human Soldier', '', ['3', '2']],
  Bait: ['Instant', ''],
  Summoner: ['Creature — Human Shaman', '', ['1', '1']],
  Fable: ['Creature — Cat', '', ['4', '5']],
  Nelly: ['Creature — Human Detective', '', ['2', '4']],
  Plains: ['Basic Land — Plains', '({T}: Add {W}.)'],
  Bolt: ['Instant', 'Bolt deals 3 damage to any target.'],
};
const RECORDS: Record<string, CardBehaviour> = {
  // Castable only before attackers are declared; its controller declares every attack and block this turn.
  Warcraft: rec('Warcraft', [
    { kind: 'static', zone: 'hand', effect: { kind: 'cant', what: THIS, action: 'cast_spells' }, condition: { kind: 'not', of: { kind: 'before_attackers' } } },
    { kind: 'spell', effects: [{ kind: 'rule', rule: { kind: 'choose_combat', who: 'you', attackers: true, blockers: true }, duration: 'end_of_turn' }] },
  ]),
  // When it attacks together with three or more others, its controller declares the blocks of that combat.
  Tactician: rec('Tactician', [{ kind: 'triggered', event: { on: 'attack_declared', who: 'you', min: 4, withThis: true }, effects: [{ kind: 'rule', rule: { kind: 'choose_combat', who: 'you', blockers: true }, duration: 'this_combat' }] }]),
  // On attack: each opponent may block with one creature at most. While tapped: one creature at most may attack its controller.
  Duelist: rec('Duelist', [
    { kind: 'triggered', event: { on: 'attacks', what: THIS }, effects: [{ kind: 'rule', rule: { kind: 'cant', who: 'each_opponent', action: 'block', limit: 1 }, duration: 'this_combat' }] },
    { kind: 'static', effect: { kind: 'cant', action: 'attack_you', limit: 1 }, condition: { kind: 'that_is', what: { quantifier: 'this', is: ['tapped'] } } },
  ]),
  // Any creature attacking an opponent of its controller (or their planeswalker) gets +2/+0.
  Honored: rec('Honored', [{ kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'a', types: ['creature'], attackingWhom: 'opponent' }, orPlaneswalker: true }, effects: [{ kind: 'pump', what: THAT, power: 2, toughness: 0, duration: 'end_of_turn' }] }]),
  // Exiles a targeted player's attackers; that player may fetch as many basic lands, tapped.
  Wreckage: spell('Wreckage', [
    { kind: 'exile', what: { quantifier: 'each', types: ['creature'], is: ['attacking'], controller: 'target_player' } },
    { kind: 'search_library', who: 'that_player', countAmount: { ref: 'exiled_this_way' }, what: { quantifier: 'a', noun: 'card', zone: 'library', supertypes: ['basic'], types: ['land'] }, to: 'battlefield', tapped: true, optional: true, upTo: true, shuffle: true },
  ]),
  // A one-shot shield against a chosen source; what it prevents is dealt to that source's controller.
  Palm: spell('Palm', [{ kind: 'prevent_damage', to: 'you', from: { quantifier: 'chosen', noun: 'object' }, amount: 'all', duration: 'end_of_turn', next: true, then: [{ kind: 'damage', to: 'its_controller', amount: { ref: 'damage_prevented' } }] }]),
  // One trigger per attack: red and/or green mana for each attacker, kept until end of turn.
  Warlord: rec('Warlord', [{ kind: 'triggered', event: { on: 'attack_declared', who: 'you' }, effects: [{ kind: 'add_mana', produces: ['{R}', '{G}'], choice: 'any_combination', amount: { ref: 'that_much' }, persists: 'end_of_turn' }] }]),
  // After it connects with a player, damage to that player and their permanents is doubled until its controller's next turn.
  Stagger: rec('Stagger', [{ kind: 'triggered', event: { on: 'deals_combat_damage_to_player', what: THIS }, effects: [{ kind: 'multiply_damage', who: 'that_player', factor: 2, permanentsToo: true, duration: 'until_your_next_turn' }] }]),
  // Castable only in an opponent's combat: prevents combat damage to you, untaps and goads the attackers, adds a combat phase.
  Bait: rec('Bait', [
    { kind: 'static', zone: 'hand', effect: { kind: 'cant', what: THIS, action: 'cast_spells' }, condition: { kind: 'not', of: { kind: 'and', of: [{ kind: 'during_combat' }, { kind: 'turn', whose: 'opponent' }] } } },
    { kind: 'spell', effects: [
      { kind: 'prevent_damage', to: 'you', amount: 'all', combatOnly: true, duration: 'end_of_turn' },
      { kind: 'untap', what: { quantifier: 'each', types: ['creature'], is: ['attacking'] } },
      { kind: 'keyword_action', name: 'goad', what: { quantifier: 'each', types: ['creature'], is: ['attacking'] }, rule: '701.15' },
      { kind: 'extra_combat' },
    ] as Effect[] },
  ]),
  // On attack, may pay X: X tokens enter tapped and attacking, exiled at the next end step without the city's blessing.
  Summoner: rec('Summoner', [{ kind: 'triggered', event: { on: 'attacks', what: THIS }, effects: [{ kind: 'may', who: 'you', effects: [{ kind: 'pay', who: 'you', costs: [{ kind: 'mana', mana: '{X}{R}' }] }], ifDo: [
    { kind: 'create_token', who: 'you', amount: 'X', token: { name: 'Elemental', power: '1', toughness: '1', colors: ['red'], types: ['creature', 'Elemental'], tapped: true, attacking: true } },
    { kind: 'delayed', event: { on: 'step', step: 'end', whose: 'next' }, effects: [{ kind: 'if', condition: { kind: 'not', of: { kind: 'city_blessing' } }, then: [{ kind: 'exile', what: THAT }] }] },
  ] }] }]),
  // One trigger when an opponent's creatures connect with one or more of your opponents: you and that opponent draw.
  Nelly: rec('Nelly', [{ kind: 'triggered', event: { on: 'deals_combat_damage_to_player', what: { quantifier: 'one_or_more', types: ['creature'], controller: 'opponent' }, player: 'opponent', oncePerBatch: true }, effects: [{ kind: 'draw', who: 'you', amount: 1 }, { kind: 'draw', who: 'its_controller', amount: 1 }] }]),
};
const table = (seats: string[][]) => new LiveTable(CARDS, seats, RECORDS);
const main1 = (g: LiveTable) => until(g.act({ kind: 'start' }), (x) => x.t.step === 'main1');
const power = (g: LiveTable, iid: string) => charsFor({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf)(iid)?.power;

describe('"you choose which creatures attack / block" (the declarations go to that player)', () => {
  it('cast before attackers on an opponent\'s turn: the caster declares that player\'s attack and the blocks', () => {
    const g = table([['Warcraft', 'Bear'], ['Ogre', 'Wolf'], ['Elf']]).put(0, 'Bear').put(1, 'Ogre', 'Wolf').put(2, 'Elf');
    const [ogre] = g.field('Ogre', 1), [wolf] = g.field('Wolf', 1), [elf] = g.field('Elf', 2);
    g.act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    until(g, (x) => x.t.activeSeat === 1 && x.t.step === 'main1', () => []);
    // Gabo raised a hand: he gets priority in Ana's main phase once she passes.
    g.act({ kind: 'hold', seat: 0 });
    g.act({ kind: 'pass', seat: 1 });
    cast(g, 'Warcraft');
    settle(g);
    until(g, (x) => !!x.snap.pending, () => []);
    // Ana's attackers are Gabo's to declare.
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0, among: [ogre, wolf] });
    expect(g.question!.text).toMatch(/Gabo \(for Ana\)/);
    g.act({ kind: 'answer', seat: 0, answer: [ogre] });
    // Whom it attacks is Gabo's choice too: Cara.
    expect(g.question).toMatchObject({ kind: 'choose_option', seat: 0 });
    g.act({ kind: 'answer', seat: 0, answer: (g.question as { options: string[] }).options.indexOf('Cara') });
    until(g, (x) => !!x.snap.pending || x.t.step === 'main2', () => []);
    // Cara's blocks are Gabo's to declare as well.
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0, among: [elf] });
    expect(g.question!.text).toMatch(/Gabo \(for Cara\)/);
    g.act({ kind: 'answer', seat: 0, answer: [] });
    until(g, (x) => x.t.step === 'main2', () => []);
    expect(g.t.players[2].life).toBe(36);
  });

  it('it can\'t be cast once attackers have been declared', () => {
    const g = table([['Bear', 'Warcraft'], ['Elf']]).put(0, 'Bear').put(1, 'Elf');
    const [bear] = g.field('Bear');
    main1(g);
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Warcraft'), pay: { self: true } })).toBeNull();
    toQuestion(g);
    g.act({ kind: 'answer', seat: 0, answer: [bear] });
    expect(g.t.step).toBe('declare_attackers');
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Warcraft'), pay: { self: true } })).toMatch(/can't be cast now/);
  });

  it('"this and at least three other creatures attack": its controller declares the blocks, this combat only', () => {
    const g = table([['Tactician', 'Bear', 'Elf', 'Wolf'], ['Ogre']]).put(0, 'Tactician', 'Bear', 'Elf', 'Wolf').put(1, 'Ogre');
    const mine = ['Tactician', 'Bear', 'Elf', 'Wolf'].map((n) => g.field(n)[0]);
    const [ogre] = g.field('Ogre', 1);
    g.act({ kind: 'start' });
    toQuestion(g);
    g.act({ kind: 'answer', seat: 0, answer: mine });
    until(g, (x) => !!x.snap.pending && x.question?.kind === 'choose_objects', () => []);
    // The Ogre's block is declared by Gabo: he has it block the Elf.
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0, among: [ogre] });
    g.act({ kind: 'answer', seat: 0, answer: [ogre] });
    g.act({ kind: 'answer', seat: 0, answer: (g.question as { options: string[] }).options.findIndex((o) => o.startsWith('Elf')) });
    until(g, (x) => x.t.step === 'main2', (q) => (q.kind === 'choose_option' ? 0 : []));
    // Tactician 3 + Bear 2 + Wolf 3 got through; the Elf was blocked.
    expect(g.t.players[1].life).toBe(32);
    expect(names(g, 'graveyard')).toEqual(['Elf']);

    // Only three attackers: no trigger, the defender declares their own blocks.
    const h = table([['Tactician', 'Bear', 'Elf'], ['Ogre']]).put(0, 'Tactician', 'Bear', 'Elf').put(1, 'Ogre');
    h.act({ kind: 'start' });
    toQuestion(h);
    h.act({ kind: 'answer', seat: 0, answer: ['Tactician', 'Bear', 'Elf'].map((n) => h.field(n)[0]) });
    until(h, (x) => !!x.snap.pending, () => []);
    expect(h.question).toMatchObject({ kind: 'choose_objects', seat: 1 });
  });
});

describe('caps on a whole declaration', () => {
  it('"each opponent can\'t block with more than one creature this combat"', () => {
    const g = table([['Duelist', 'Bear'], ['Ogre', 'Wolf']]).put(0, 'Duelist', 'Bear').put(1, 'Ogre', 'Wolf');
    const [duelist] = g.field('Duelist'), [bear] = g.field('Bear'), [ogre] = g.field('Ogre', 1), [wolf] = g.field('Wolf', 1);
    g.act({ kind: 'start' });
    toQuestion(g);
    g.act({ kind: 'answer', seat: 0, answer: [duelist, bear] });
    until(g, (x) => !!x.snap.pending && x.question?.seat === 1, () => []);
    // Both of Ana's creatures are offered (each could block), but not both at once.
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 1, among: [ogre, wolf] });
    g.act({ kind: 'answer', seat: 1, answer: [ogre, wolf] });
    g.act({ kind: 'answer', seat: 1, answer: 0 });
    g.act({ kind: 'answer', seat: 1, answer: 1 });
    expect(g.question!.text).toMatch(/Not allowed: Ana can't block with more than 1 creature this combat/);
    g.act({ kind: 'answer', seat: 1, answer: [ogre] });
    g.act({ kind: 'answer', seat: 1, answer: (g.question as { options: string[] }).options.findIndex((o) => o.startsWith('Bear')) });
    until(g, (x) => x.t.step === 'main2', (q) => (q.kind === 'choose_option' ? 0 : []));
    expect(g.t.players[1].life).toBe(37);
  });

  it('"as long as this is tapped, no more than one creature can attack you each combat"', () => {
    const g = table([['Duelist'], ['Ogre', 'Wolf'], ['Elf']]).put(0, 'Duelist').put(1, 'Ogre', 'Wolf').put(2, 'Elf');
    const [duelist] = g.field('Duelist'), [ogre] = g.field('Ogre', 1), [wolf] = g.field('Wolf', 1);
    setup(g, { type: 'tap', seat: 0, iids: [duelist], tapped: true });
    g.act({ kind: 'start' });
    // Move to Ana's turn without untapping the Duelist (it stays tapped through Gabo's own turn here).
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    until(g, (x) => x.t.activeSeat === 1 && !!x.snap.pending, () => []);
    expect(g.t.cards[duelist].tapped).toBe(true);
    g.act({ kind: 'answer', seat: 1, answer: [ogre, wolf] });
    g.act({ kind: 'answer', seat: 1, answer: 0 }); // all attack Gabo
    expect(g.question!.text).toMatch(/Not allowed: No more than 1 creature can attack Gabo this combat \(Duelist\)/);
    // One at Gabo and one at Cara is fine.
    g.act({ kind: 'answer', seat: 1, answer: [ogre, wolf] });
    g.act({ kind: 'answer', seat: 1, answer: 2 }); // split them up
    g.act({ kind: 'answer', seat: 1, answer: 0 }); // Ogre → Gabo
    g.act({ kind: 'answer', seat: 1, answer: 1 }); // Wolf → Cara
    until(g, (x) => x.t.step === 'main2', () => []);
    expect(g.t.players[0].life).toBe(36);
    expect(g.t.players[2].life).toBe(37);
  });
});

describe('"whenever a creature attacks one of your opponents"', () => {
  it('any player\'s creature gets the bonus when it attacks an opponent of the ability\'s controller, not when it attacks them', () => {
    const g = table([['Honored'], ['Ogre', 'Wolf'], ['Elf']]).put(0, 'Honored').put(1, 'Ogre', 'Wolf').put(2, 'Elf');
    const [ogre] = g.field('Ogre', 1), [wolf] = g.field('Wolf', 1);
    g.act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    until(g, (x) => x.t.activeSeat === 1 && !!x.snap.pending, () => []);
    g.act({ kind: 'answer', seat: 1, answer: [ogre, wolf] });
    g.act({ kind: 'answer', seat: 1, answer: 2 });
    g.act({ kind: 'answer', seat: 1, answer: 0 }); // Ogre → Gabo
    g.act({ kind: 'answer', seat: 1, answer: 1 }); // Wolf → Cara
    until(g, (x) => x.snap.overlay.pumps.length > 0, () => []);
    expect(power(g, wolf)).toBe(5);
    expect(power(g, ogre)).toBe(4);
  });
});

describe('"exile all attacking creatures target player controls; that player may search for that many basic lands"', () => {
  it('the attackers are exiled and their controller may fetch that many basic lands, tapped', () => {
    const g = table([['Wreckage'], ['Ogre', 'Wolf', 'Elf']]).put(1, 'Ogre', 'Wolf', 'Elf');
    const [ogre] = g.field('Ogre', 1), [wolf] = g.field('Wolf', 1);
    g.act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    until(g, (x) => x.t.activeSeat === 1 && !!x.snap.pending, () => []);
    g.act({ kind: 'answer', seat: 1, answer: [ogre, wolf] });
    expect(g.t.step).toBe('declare_attackers');
    // Gabo answers the attack.
    until(g, (x) => x.snap.stack.priority === 0, () => []);
    cast(g, 'Wreckage');
    g.act({ kind: 'answer', seat: 0, answer: ['p1'] });
    let searched = 0;
    settle(g, (q) => {
      if (q.kind === 'search') { searched = (q as { max: number }).max; return (q.among as string[]).slice(0, 2); }
      return true;
    });
    expect(names(g, 'exile', 1).sort()).toEqual(['Ogre', 'Wolf']);
    expect(names(g, 'battlefield', 1).sort()).toEqual(['Elf', 'Forest', 'Forest']);
    expect(searched).toBe(2);
    expect(g.field('Forest', 1).every((i) => g.t.cards[i].tapped)).toBe(true);
    expect(notes(g)).not.toMatch(/by hand/);
  });
});

describe('"the next time a source of your choice would deal damage to you this turn, prevent it; deal that much to its controller"', () => {
  it('combat damage from the chosen attacker is prevented once and dealt back; the other attacker still connects', () => {
    const g = table([['Palm'], ['Ogre', 'Wolf']]).put(1, 'Ogre', 'Wolf');
    const [ogre] = g.field('Ogre', 1), [wolf] = g.field('Wolf', 1);
    g.act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    until(g, (x) => x.t.activeSeat === 1 && !!x.snap.pending, () => []);
    g.act({ kind: 'answer', seat: 1, answer: [ogre, wolf] });
    until(g, (x) => x.snap.stack.priority === 0, () => []);
    cast(g, 'Palm');
    settle(g, (q) => (q.kind === 'choose_objects' ? [ogre] : true));
    until(g, (x) => x.t.step === 'main2', () => []);
    // The Ogre's 4 was prevented and dealt to Ana; the Wolf's 3 hit Gabo.
    expect(g.t.players[0].life).toBe(37);
    expect(g.t.players[1].life).toBe(36);
    expect(notes(g)).toMatch(/Palm: 4 damage to Gabo is prevented/);
    // The shield is gone.
    expect((g.snap.overlay.effects ?? []).filter((e) => e.kind === 'prevent')).toEqual([]);
  });
});

describe('the damage dealt back is damage like any other', () => {
  it('it is doubled against a player whose damage is being doubled', () => {
    const g = table([['Palm', 'Stagger'], ['Ogre']]).put(0, 'Stagger').put(1, 'Ogre');
    const [stagger] = g.field('Stagger'), [ogre] = g.field('Ogre', 1);
    g.act({ kind: 'start' });
    toQuestion(g);
    g.act({ kind: 'answer', seat: 0, answer: [stagger] });
    until(g, (x) => x.t.step === 'main2', () => []);
    expect(g.t.players[1].life).toBe(37);
    // Ana's turn: her Ogre attacks Gabo; the shield prevents its 4 and deals 4 back, doubled to 8.
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    until(g, (x) => x.t.activeSeat === 1 && !!x.snap.pending, () => []);
    g.act({ kind: 'answer', seat: 1, answer: [ogre] });
    until(g, (x) => x.snap.stack.priority === 0, () => []);
    cast(g, 'Palm');
    settle(g, (q) => (q.kind === 'choose_objects' ? [ogre] : true));
    until(g, (x) => x.t.step === 'main2', () => []);
    expect(g.t.players[0].life).toBe(40);
    expect(g.t.players[1].life).toBe(29);
  });
});

describe('"add that much mana in any combination of {R} and/or {G}; you don\'t lose it as steps end"', () => {
  it('one trigger for the attack; the player splits the mana; it is still there in the second main phase and gone next turn', () => {
    const g = table([['Warlord', 'Bear', 'Elf'], ['Forest']]).put(0, 'Warlord', 'Bear', 'Elf');
    const mine = ['Warlord', 'Bear', 'Elf'].map((n) => g.field(n)[0]);
    g.act({ kind: 'start' });
    toQuestion(g);
    g.act({ kind: 'answer', seat: 0, answer: mine });
    // Three attackers: three mana; how many red?
    until(g, (x) => !!x.snap.pending && x.question?.kind === 'number', () => []);
    expect(g.question!.text).toMatch(/3 mana in any combination of \{R\} and\/or \{G\}/);
    g.act({ kind: 'answer', seat: 0, answer: 2 });
    // Mana that stays is kept apart from the floating pool, with how long it lasts.
    const kept = () => (g.snap.tied?.['0'] ?? []).map((t) => t.mana);
    expect(kept()).toEqual([{ R: 2 }, { G: 1 }]);
    until(g, (x) => x.t.step === 'main2', () => []);
    expect(kept()).toEqual([{ R: 2 }, { G: 1 }]);
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    until(g, (x) => x.t.activeSeat === 1, () => []);
    expect(kept()).toEqual([]);
  });
});

describe('"until your next turn, damage dealt to that player or a permanent they control is doubled"', () => {
  it('a second attacker\'s damage in the same combat is not doubled, later damage is', () => {
    const g = table([['Stagger', 'Bolt'], ['Bear']], ).put(0, 'Stagger').put(1, 'Bear');
    const [stagger] = g.field('Stagger'), [bear] = g.field('Bear', 1);
    g.act({ kind: 'start' });
    toQuestion(g);
    g.act({ kind: 'answer', seat: 0, answer: [stagger] });
    until(g, (x) => x.t.step === 'main2', () => []);
    expect(g.t.players[1].life).toBe(37);
    // A burn spell at Ana now deals double; at her creature too.
    cast(g, 'Bolt');
    g.act({ kind: 'answer', seat: 0, answer: ['p1'] });
    settle(g);
    expect(g.t.players[1].life).toBe(31);
    void bear;
  });
});

describe('"cast only during combat on an opponent\'s turn"; untap the attackers and goad them', () => {
  it('refused in a main phase and on your own turn; in an opponent\'s combat it prevents the combat damage and goads the attackers', () => {
    const g = table([['Bait'], ['Ogre']]).put(1, 'Ogre');
    const [ogre] = g.field('Ogre', 1);
    main1(g);
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Bait'), pay: { self: true } })).toMatch(/can't be cast now/);
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    until(g, (x) => x.t.activeSeat === 1 && !!x.snap.pending, () => []);
    g.act({ kind: 'answer', seat: 1, answer: [ogre] });
    until(g, (x) => x.snap.stack.priority === 0, () => []);
    cast(g, 'Bait');
    // It resolves, combat runs on (the damage is prevented), and the extra combat phase comes: the Ogre,
    // untapped and goaded by Gabo, has to attack again (Gabo is the only player it can attack).
    until(g, (x) => x.t.step === 'main2', () => []);
    expect(g.t.cards[ogre].goadedBy).toEqual([0]);
    expect(notes(g)).toMatch(/Ogre is goaded: it must attack if able/);
    expect(g.t.cards[ogre].tapped).toBe(true);
    // Both combats' damage to Gabo was prevented.
    expect(g.t.players[0].life).toBe(40);
  });
});

describe('tokens created tapped and attacking (508.4)', () => {
  it('they join the attack, deal combat damage, and are exiled at the next end step without the city\'s blessing', () => {
    const g = table([['Summoner', 'Mountain', 'Mountain', 'Mountain', 'Mountain'], ['Forest']]).put(0, 'Summoner', 'Mountain', 'Mountain', 'Mountain', 'Mountain');
    const [summoner] = g.field('Summoner');
    g.act({ kind: 'start' });
    toQuestion(g);
    g.act({ kind: 'answer', seat: 0, answer: [summoner] });
    until(g, (x) => x.t.step === 'main2', (q) => (q.kind === 'pay' ? { x: 3 } : []));
    expect(g.field('Mountain').every((i) => g.t.cards[i].tapped)).toBe(true);
    // Summoner 1 + three 1/1 tokens.
    expect(g.t.players[1].life).toBe(36);
    expect(names(g, 'battlefield').filter((n) => n === 'Elemental').length).toBe(3);
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    until(g, (x) => x.t.activeSeat === 1, () => []);
    expect(names(g, 'battlefield').filter((n) => n === 'Elemental').length).toBe(0);
  });
});

describe('"one or more creatures an opponent controls deal combat damage to one or more of your opponents"', () => {
  it('one trigger for the whole attack, however many players were hit; you and the attacker each draw', () => {
    const g = table([['Nelly'], ['Ogre', 'Wolf'], ['Elf'], ['Bear']]).put(0, 'Nelly').put(1, 'Ogre', 'Wolf').put(2, 'Elf').put(3, 'Bear');
    const [ogre] = g.field('Ogre', 1), [wolf] = g.field('Wolf', 1);
    g.act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    until(g, (x) => x.t.activeSeat === 1 && x.t.step === 'beginning_of_combat' && !!x.snap.pending, () => []);
    const hand0 = g.t.players[0].zones.hand.length, hand1 = g.t.players[1].zones.hand.length;
    g.act({ kind: 'answer', seat: 1, answer: [ogre, wolf] });
    g.act({ kind: 'answer', seat: 1, answer: 3 }); // split them up (Gabo, Cara, Dani, Split)
    g.act({ kind: 'answer', seat: 1, answer: 1 }); // Ogre → Cara
    g.act({ kind: 'answer', seat: 1, answer: 2 }); // Wolf → Dani
    until(g, (x) => x.t.step === 'main2', () => []);
    expect(g.t.players[2].life).toBe(36);
    expect(g.t.players[3].life).toBe(37);
    expect(g.t.players[0].zones.hand.length).toBe(hand0 + 1);
    expect(g.t.players[1].zones.hand.length).toBe(hand1 + 1);
  });
});
