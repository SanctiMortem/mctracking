/**
 * Round 3 judge pass (commander rules, multiplayer combat, the stack, turn structure): what real
 * deck cards showed wrong, pinned here with made-up cards through the phone path.
 */
import { charsFor } from '@/rules/engine/characteristics';
import type { CardBehaviour, Effect } from '@/rules/behaviour/types';
import { BASE, LiveTable, cast, names, notes, rec, settle, setup, spell, toQuestion, until, type CardSpec } from './newDecksHelpers';

/** Mark a card as its owner's commander (903.3), optionally putting it in the command zone. */
function commander(g: LiveTable, iid: string, toCommandZone = false) {
  if (toCommandZone) setup(g, { type: 'move', seat: g.t.cards[iid].owner, iids: [iid], to: 'command' });
  g.t = { ...g.t, cards: { ...g.t.cards, [iid]: { ...g.t.cards[iid], commander: true } } };
  return iid;
}
/** Players pass until `seat` has priority. */
function priorityTo(g: LiveTable, seat: number) { while (g.snap.stack.priority !== seat) g.act({ kind: 'pass', seat: g.snap.stack.priority! }); }
const main1 = (g: LiveTable) => until(g.act({ kind: 'start' }), (x) => x.t.step === 'main1');

const CARDS: Record<string, CardSpec> = {
  ...BASE,
  Warcraft: ['Instant', ''],
  Mandate: ['Instant', ''],
  Bolt: ['Instant', 'Bolt deals 3 damage to any target.'],
  Tactician: ['Creature — Human Soldier', '', ['3', '4']],
  Encore: ['Instant', ''],
};
const RECORDS: Record<string, CardBehaviour> = {
  Warcraft: spell('Warcraft', [{ kind: 'rule', rule: { kind: 'choose_combat', who: 'you', attackers: true, blockers: true }, duration: 'end_of_turn' }]),
  // When it attacks, its controller declares the blocks of that combat.
  Tactician: rec('Tactician', [{ kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'this' } }, effects: [{ kind: 'rule', rule: { kind: 'choose_combat', who: 'you', blockers: true }, duration: 'this_combat' }] }]),
  Encore: spell('Encore', [{ kind: 'untap', what: { quantifier: 'each', types: ['creature'] } }, { kind: 'extra_combat' }]),
  Mandate: spell('Mandate', [{ kind: 'untap', what: { quantifier: 'each', types: ['creature'] } }, { kind: 'end_combat' }]),
};
const ADD_COMBAT: Effect = { kind: 'extra_combat' };
const table = (seats: string[][], cards = CARDS, records = RECORDS) => new LiveTable(cards, seats, records);

describe('blocks chosen by another player', () => {
  it('every block question (which creatures, which attacker each blocks) goes to the chooser', () => {
    const g = table([['Bear', 'Ogre'], ['Wolf', 'Elf'], ['Warcraft']]).put(0, 'Bear', 'Ogre').put(1, 'Wolf', 'Elf');
    const [bear] = g.field('Bear'), [ogre] = g.field('Ogre'), [wolf] = g.field('Wolf', 1), [elf] = g.field('Elf', 1);
    until(g.act({ kind: 'start' }), (x) => x.t.step === 'main1');
    priorityTo(g, 2);
    cast(g, 'Warcraft', 2);
    settle(g);
    const seen: { seat: number; text: string }[] = [];
    until(g, (x) => x.t.step === 'main2', (q) => {
      seen.push({ seat: q.seat, text: q.text });
      if (/attack with which/.test(q.text)) return [bear, ogre];
      if (/block with which/.test(q.text)) return [wolf, elf];
      if (q.kind === 'choose_option') return 0;
      if (q.kind === 'divide') return q.preset;
      return [];
    });
    expect(seen.filter((s) => /block/.test(s.text)).every((s) => s.seat === 2)).toBe(true);
  });

  it('"you choose how creatures block this combat" ends with that combat: in an additional combat phase the defender chooses again', () => {
    const g = table([['Tactician', 'Encore'], ['Wolf']]).put(0, 'Tactician').put(1, 'Wolf');
    const [tac] = g.field('Tactician');
    g.act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: tac, defender: 1 }] });
    while (g.snap.stack.items.length) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    cast(g, 'Encore');
    while (g.snap.stack.items.length) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    until(g, (x) => !!x.snap.pending, () => []);
    // First combat: Gabo declares Ana's blocks.
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0 });
    expect(g.question!.text).toMatch(/Gabo \(for Ana\): block/);
    g.act({ kind: 'answer', seat: 0, answer: [] });
    until(g, (x) => x.t.step === 'beginning_of_combat', () => []);
    expect((g.snap.overlay.playerEffects ?? []).filter((e) => e.rule?.kind === 'choose_combat')).toHaveLength(0);
    // The additional combat phase starts with the rule gone: the attack is asked next.
    until(g, (x) => !!x.snap.pending, () => []);
    expect(g.question!.text).toMatch(/attack/);
  });
});

describe('"end the combat phase" (725.2)', () => {
  const END_TRIGGER = rec('Watcher', [{ kind: 'triggered', event: { on: 'step', step: 'end_combat', whose: 'each' }, effects: [{ kind: 'gain_life', who: 'you', amount: 5 }] }]);
  const cards = { ...CARDS, Watcher: ['Creature — Spirit', '', ['1', '1']] as CardSpec, Encore: ['Instant', ''] as CardSpec };
  const records = { ...RECORDS, Watcher: END_TRIGGER, Encore: spell('Encore', [ADD_COMBAT]) };

  it('the game goes straight to the postcombat main phase: no blocks asked, no damage, no "at end of combat" trigger', () => {
    const g = table([['Bear', 'Ogre', 'Watcher'], ['Mandate', 'Wolf']], cards, records).put(0, 'Bear', 'Ogre', 'Watcher').put(1, 'Wolf');
    g.act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: g.field('Bear')[0], defender: 1 }, { iid: g.field('Ogre')[0], defender: 1 }] });
    if (g.snap.stack.priority === 0) g.act({ kind: 'pass', seat: 0 });
    cast(g, 'Mandate', 1);
    // Both pass; the Mandate resolves, and with that one step the turn is in the second main phase.
    g.act({ kind: 'pass', seat: 1 });
    g.act({ kind: 'pass', seat: 0 });
    expect(g.t.step).toBe('main2');
    expect(g.snap.pending).toBeUndefined();
    expect(g.snap.overlay.combat ?? null).toBeNull();
    expect(g.t.players[1].life).toBe(40);
    // 725.2e: the end of combat step was skipped, so its trigger never happened.
    expect(g.t.players[0].life).toBe(40);
    expect(g.snap.stack.items).toHaveLength(0);
    expect(g.snap.stack.priority).toBe(0);
  });

  it('with an additional combat phase waiting, that phase comes next and attackers are asked again', () => {
    const g = table([['Bear', 'Encore'], ['Mandate']], cards, records).put(0, 'Bear');
    const [bear] = g.field('Bear');
    g.act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: bear, defender: 1 }] });
    cast(g, 'Encore');
    settle(g);
    expect(g.snap.overlay.extraCombats).toBe(1);
    if (g.snap.stack.priority === 0) g.act({ kind: 'pass', seat: 0 });
    cast(g, 'Mandate', 1);
    g.act({ kind: 'pass', seat: 1 });
    g.act({ kind: 'pass', seat: 0 });
    // (The Bear untapped: the attack of the new combat phase is asked straight away.)
    expect(g.t.step).toBe('beginning_of_combat');
    expect(g.snap.overlay.extraCombats ?? 0).toBe(0);
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0 });
  });
});

describe('commander rules (903)', () => {
  const cards: Record<string, CardSpec> = {
    ...CARDS,
    Shadow: ['Legendary Creature — Human Ninja', 'Commander ninjutsu {1}{G}', ['1', '3'], 3, '{2}{G}'],
    Sneak: ['Creature — Human Ninja', '', ['1', '1'], 2, '{1}{G}'],
    Will: ['Instant', ''],
  };
  const records: Record<string, CardBehaviour> = {
    // On combat damage to a player: reveal the top card, put it into the hand, each opponent loses life equal to its mana value.
    Sneak: rec('Sneak', [{ kind: 'triggered', event: { on: 'deals_combat_damage_to_player', what: { quantifier: 'this' } }, effects: [
      { kind: 'reveal', who: 'you', what: 'top_of_library' },
      { kind: 'move', what: { quantifier: 'that', noun: 'card' }, from: 'library', to: 'hand' },
      { kind: 'lose_life', who: 'each_opponent', amount: { stat: 'mana_value', of: { quantifier: 'that' } } },
    ] }]),
    // Choose one; both when its controller controls a commander as it is cast.
    Will: spell('Will', [{ kind: 'choose_modes', min: 1, max: 1, allIf: { kind: 'controls', who: 'you', what: { quantifier: 'a', is: ['commander'] }, atLeast: 1 }, modes: [
      [{ kind: 'gain_life', who: 'you', amount: 2 }],
      [{ kind: 'draw', who: 'you', amount: 1 }],
    ] }]),
  };

  it('"reveal the top card … that card": the revealed card is meant, not the creature that dealt the damage', () => {
    const g = table([['Sneak', 'Ogre', 'Wolf'], [], []], cards, records).put(0, 'Sneak');
    const [sneak] = g.field('Sneak');
    // The Ogre stays in hand; the Wolf (mana value 3) is the top card.
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Wolf')], to: 'library', where: 'top' });
    g.act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: sneak, defender: 1 }] });
    until(g, (x) => x.t.step === 'main2', (q) => (q.kind === 'choose_option' ? 0 : []));
    expect(names(g, 'hand').sort()).toEqual(['Ogre', 'Wolf']);
    // Combat damage 1 to Ana; each opponent then loses 3, the Wolf's mana value (not the Sneak's 2).
    expect(g.t.players[1].life).toBe(36);
    expect(g.t.players[2].life).toBe(37);
    expect(notes(g)).not.toMatch(/by hand/);
  });

  it('"you may choose both instead if you control a commander as you cast it": one mode without, both with', () => {
    const g = table([['Will', 'Will', 'Hero']], cards, records).put(0, 'Hero');
    main1(g);
    cast(g, 'Will');
    expect(g.question).toMatchObject({ kind: 'choose_modes', min: 1, max: 1 });
    g.act({ kind: 'answer', seat: 0, answer: ['0'] });
    settle(g);
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Will'), pay: { self: true }, modes: [0, 1] })).toMatch(/choose 1 mode/);
    commander(g, g.field('Hero')[0]);
    cast(g, 'Will');
    expect(g.question).toMatchObject({ kind: 'choose_modes', min: 1, max: 2 });
    const hand = g.t.players[0].zones.hand.length;
    g.act({ kind: 'answer', seat: 0, answer: ['0', '1'] });
    settle(g);
    expect(g.t.players[0].life).toBe(44);
    // (The Will left the hand, a card was drawn.)
    expect(g.t.players[0].zones.hand.length).toBe(hand);
  });

  it('commander ninjutsu from the command zone is not a cast: no commander tax for it (702.49d, 903.8)', () => {
    const g = table([['Shadow', 'Elf'], []], cards, records).put(0, 'Elf');
    const shadow = commander(g, g.hand('Shadow'), true);
    const [elf] = g.field('Elf');
    g.act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: elf, defender: 1 }] });
    until(g, (x) => x.t.step === 'declare_blockers', () => []);
    const index = g.behaviourOf('Shadow')!.faces[0].abilities.findIndex((a) => a.kind === 'activated' && a.keyword === 'ninjutsu' && a.zone === 'command');
    expect(index).toBeGreaterThanOrEqual(0);
    g.act({ kind: 'activate', seat: 0, iid: shadow, index, pay: { self: true } });
    g.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 });
    expect(g.t.players[0].zones.battlefield).toContain(shadow);
    expect(g.t.players[0].zones.hand).toContain(elf);
    expect(g.t.players[0].commanderCasts).toEqual({});
    until(g, (x) => x.t.step === 'main2', (q) => (q.kind === 'choose_option' ? 0 : []));
    // It dealt its combat damage as a commander (903.10a).
    expect(g.t.players[1].life).toBe(39);
    expect(Object.values(g.t.players[1].commanderDamage ?? {})).toEqual([1]);
  });
});

describe('the commander\'s zone choice (903.9b)', () => {
  it('a commander put into its owner\'s hand from the command zone: no "command zone instead?" question, and casting it from hand costs no tax', () => {
    const cards: Record<string, CardSpec> = { ...CARDS, Beacon: ['Artifact', ''] };
    const beacon = rec('Beacon', [{ kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'move', what: { quantifier: 'chosen', noun: 'card', is: ['commander'], controller: 'you', zone: 'command' }, from: 'command', to: 'hand' }], isManaAbility: false }]);
    const g = table([['Hero', 'Beacon'], []], cards, { Beacon: beacon }).put(0, 'Beacon');
    const hero = commander(g, g.hand('Hero'), true);
    main1(g);
    g.act({ kind: 'activate', seat: 0, iid: g.field('Beacon')[0], index: 0, pay: { self: true } });
    settle(g, (q) => { expect(q.text).not.toMatch(/903\.9b/); return q.kind === 'choose_objects' ? [hero] : true; });
    expect(g.t.players[0].zones.hand).toContain(hero);
    cast(g, 'Hero');
    settle(g);
    expect(g.t.players[0].zones.battlefield).toContain(hero);
    expect(g.t.players[0].commanderCasts).toEqual({});
  });
});

describe('a player leaving the game (800.4)', () => {
  it('the active player loses in their own turn: their spell leaves the stack and priority goes to the next player, never to them (800.4j)', () => {
    const g = table([['Bolt', 'Bear'], ['Bolt'], []]).put(0, 'Bear');
    main1(g);
    setup(g, { type: 'life', seat: 0, delta: -38 });
    // Gabo (2 life) bolts Ana; in response Ana bolts Gabo.
    cast(g, 'Bolt');
    g.act({ kind: 'answer', seat: 0, answer: ['p1'] });
    g.act({ kind: 'pass', seat: 0 });
    cast(g, 'Bolt', 1);
    g.act({ kind: 'answer', seat: 1, answer: ['p0'] });
    for (let i = 0; i < 3 && g.snap.stack.items.length === 2; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    expect(g.t.players[0].lost).toBeTruthy();
    // Gabo's Bolt stopped existing with him (800.4a); Ana took nothing.
    expect(g.snap.stack.items).toHaveLength(0);
    expect(g.t.players[1].life).toBe(40);
    expect(g.snap.stack.seats).toEqual([1, 2]);
    expect(g.snap.stack.priority).not.toBe(0);
    // The rest of the turn passes without him; Ana's turn comes next.
    until(g, (x) => x.t.activeSeat === 1 && x.t.step === 'main1', () => []);
    expect(g.t.players[0].zones.battlefield).toHaveLength(0);
  });
});

const keywords = (g: LiveTable, iid: string) => charsFor({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf)(iid)?.keywords ?? [];

describe('a departed player\'s permanents that belong to others (800.4a)', () => {
  it('a creature of another player that entered under their control (cast from that player\'s library) is exiled; one they took with a control effect goes back', () => {
    const cards: Record<string, CardSpec> = { ...CARDS, Storm: ['Creature — Dinosaur', '', ['6', '6']], Thief: ['Sorcery', 'Gain control of target creature.'] };
    const storm = rec('Storm', [{ kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'this' } }, effects: [{ kind: 'impulse', who: 'you', from: 'each_player', amount: 1, mode: 'cast', until: 'resolution', free: true }] }]);
    const g = table([['Storm', 'Thief'], ['Bear', 'Bolt', 'Wolf'], []], cards, { Storm: storm }).put(0, 'Storm').put(1, 'Wolf');
    const [st] = g.field('Storm'), [wolf] = g.field('Wolf', 1);
    // Ana's Bear is the top card of her library.
    setup(g, { type: 'move', seat: 1, iids: [g.hand('Bear', 1)], to: 'library', where: 'top' });
    main1(g);
    cast(g, 'Thief');
    settle(g, (q) => (q.kind === 'choose_objects' ? [wolf] : true));
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: st, defender: 2 }] });
    until(g, (x) => x.t.step === 'main2', (q) => (/cast (one of them|any of them|\w+) now/.test(q.text) ? (q as { among: string[] }).among : q.kind === 'choose_option' ? 0 : []));
    const bear = Object.keys(g.t.cards).find((i) => g.t.cards[i].defId === 'Bear')!;
    expect(g.t.players.flatMap((p) => p.zones.battlefield)).toContain(bear);
    expect(g.t.cards[bear]).toMatchObject({ owner: 1, controller: 0 });
    expect(g.t.cards[wolf]).toMatchObject({ owner: 1, controller: 0 });
    // Gabo is bolted out of the game.
    setup(g, { type: 'life', seat: 0, delta: -38 });
    priorityTo(g, 1);
    cast(g, 'Bolt', 1);
    g.act({ kind: 'answer', seat: 1, answer: ['p0'] });
    settle(g);
    expect(g.t.players[0].lost).toBeTruthy();
    // The Wolf's control effect ended: it is Ana's again. The Bear had only ever been Gabo's to control: exiled.
    expect(g.t.cards[wolf].controller).toBe(1);
    expect(g.t.players.flatMap((p) => p.zones.battlefield)).toContain(wolf);
    expect(g.t.players[1].zones.exile).toContain(bear);
  });
});

describe('"until your next turn" of a player who left the game (800.4m)', () => {
  it('their goad and their effects end when their next turn would have begun: not at once, not never', () => {
    const cards: Record<string, CardSpec> = { ...CARDS, Taunt: ['Sorcery', ''] };
    const taunt = spell('Taunt', [
      { kind: 'keyword_action', name: 'goad', what: { quantifier: 'each', controller: 'opponent', types: ['creature'] }, rule: '701.15' },
      { kind: 'rule', rule: { kind: 'cant', what: { quantifier: 'that' }, action: 'block' }, duration: 'until_your_next_turn' },
    ]);
    // Ana (seat 1) goads; Cara (seat 2) has the Wolf; Gabo (seat 0) will bolt Ana out of the game.
    const g = table([['Bolt'], ['Taunt'], ['Wolf']], cards, { Taunt: taunt }).put(2, 'Wolf');
    const [wolf] = g.field('Wolf', 2);
    g.act({ kind: 'start' });
    until(g, (x) => x.t.activeSeat === 1 && x.t.step === 'main1', () => []);
    cast(g, 'Taunt', 1);
    settle(g);
    expect(g.t.cards[wolf].goadedBy).toEqual([1]);
    setup(g, { type: 'life', seat: 1, delta: -38 });
    // Cara's turn: her Wolf is goaded and must attack. Then Gabo's turn: he bolts Ana, who leaves the game.
    until(g, (x) => x.t.activeSeat === 0 && x.t.step === 'main1', (q) => (q.kind === 'choose_objects' ? (q as { among: string[] }).among : 0));
    cast(g, 'Bolt');
    g.act({ kind: 'answer', seat: 0, answer: ['p1'] });
    settle(g);
    expect(g.t.players[1].lost).toBeTruthy();
    // Not at once: the Wolf is still goaded and still can't block while Gabo's turn lasts.
    expect(g.t.cards[wolf].goadedBy).toEqual([1]);
    expect((g.snap.overlay.effects ?? []).some((e) => e.kind === 'rule' && e.iid === wolf)).toBe(true);
    // Ana's turn would begin now: it doesn't, and what lasted until then is over as Cara's turn starts.
    until(g, (x) => x.t.activeSeat === 2 && x.t.step === 'main1', () => []);
    expect(g.t.cards[wolf].goadedBy).toBeUndefined();
    expect((g.snap.overlay.effects ?? []).some((e) => e.kind === 'rule' && e.iid === wolf)).toBe(false);
  });
});

describe('turn structure and durations', () => {
  const cards: Record<string, CardSpec> = { ...CARDS, Gamble: ['Instant', ''], Banner: ['Sorcery', ''] };
  const records: Record<string, CardBehaviour> = {
    ...RECORDS,
    // An extra turn; its controller loses at the beginning of that turn's end step.
    Gamble: spell('Gamble', [{ kind: 'extra_turn', who: 'you' }, { kind: 'delayed', event: { on: 'step', step: 'end', whose: 'that_turn' }, effects: [{ kind: 'lose_game', who: 'you' }] }]),
    // A counter on each creature you control; those creatures gain flying until your next turn.
    Banner: spell('Banner', [
      { kind: 'add_counters', what: { quantifier: 'each', types: ['creature'], controller: 'you' }, counter: '+1/+1', amount: 1 },
      { kind: 'grant', what: { quantifier: 'that' }, keywords: ['flying'], duration: 'until_your_next_turn' },
    ]),
  };

  it('"at the beginning of that turn\'s end step" waits for the extra turn: not the end step of the turn it was cast in', () => {
    const g = table([['Gamble'], [], []], cards, records);
    main1(g);
    cast(g, 'Gamble');
    settle(g);
    // The rest of this turn: its end step comes and goes, Gabo is still in the game.
    until(g, (x) => x.t.turn === 2 && x.t.step === 'main1', () => []);
    expect(g.t.activeSeat).toBe(0);
    expect(g.t.players[0].lost).toBeFalsy();
    // The extra turn's end step: he loses; Ana's turn follows.
    until(g, (x) => x.t.turn === 3 && x.t.step === 'main1', () => []);
    expect(g.t.players[0].lost).toBeTruthy();
    expect(g.t.activeSeat).toBe(1);
  });

  it('"those creatures gain flying until your next turn" after a counter on each: lasts through the other players\' turns, ends as yours begins', () => {
    const g = table([['Banner', 'Bear', 'Elf'], ['Wolf'], []], cards, records).put(0, 'Bear', 'Elf').put(1, 'Wolf');
    const [bear] = g.field('Bear'), [elf] = g.field('Elf'), [wolf] = g.field('Wolf', 1);
    main1(g);
    cast(g, 'Banner');
    settle(g);
    expect(g.t.cards[bear].counters['+1/+1']).toBe(1);
    expect(keywords(g, bear)).toContain('flying');
    expect(keywords(g, elf)).toContain('flying');
    expect(keywords(g, wolf)).not.toContain('flying');
    for (const seat of [1, 2]) {
      until(g, (x) => x.t.activeSeat === seat && x.t.step === 'main1', () => []);
      expect(keywords(g, bear)).toContain('flying');
    }
    until(g, (x) => x.t.activeSeat === 0 && x.t.turn > 1 && x.t.step === 'main1', () => []);
    expect(keywords(g, bear)).not.toContain('flying');
    expect(g.t.cards[bear].counters['+1/+1']).toBe(1);
  });
});

describe('combat restrictions read from the card', () => {
  const cards: Record<string, CardSpec> = {
    ...CARDS,
    Tyrant: ['Creature — Demon', 'First strike\nThis creature can only attack alone.\nWhenever this creature attacks a player and isn\'t blocked, that player\'s life total becomes 1. This creature assigns no combat damage this combat.', ['1', '4']],
  };

  it('"can only attack alone" is a rule of the declaration (508.1c); "that player\'s life total becomes 1" is done by the engine', () => {
    const g = table([['Tyrant', 'Bear'], []], cards, {}).put(0, 'Tyrant', 'Bear');
    const [tyrant] = g.field('Tyrant'), [bear] = g.field('Bear');
    g.act({ kind: 'start' });
    expect(g.refusal({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: tyrant, defender: 1 }, { iid: bear, defender: 1 }] })).toMatch(/can only attack alone/);
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: tyrant, defender: 1 }] });
    until(g, (x) => x.t.step === 'main2', (q) => (q.kind === 'choose_option' ? 0 : []));
    expect(g.t.players[1].life).toBe(1);
    expect(notes(g)).not.toMatch(/by hand/);
  });

  it('"goad all creatures your opponents control. Until your next turn, those creatures can\'t block": the goaded ones can\'t block', () => {
    const cards2: Record<string, CardSpec> = { ...CARDS, Taunt: ['Sorcery', ''] };
    const taunt = spell('Taunt', [
      { kind: 'keyword_action', name: 'goad', what: { quantifier: 'each', controller: 'opponent', types: ['creature'] }, rule: '701.15' },
      { kind: 'rule', rule: { kind: 'cant', what: { quantifier: 'that' }, action: 'block' }, duration: 'until_your_next_turn' },
    ]);
    const g = table([['Taunt', 'Bear'], ['Wolf'], []], cards2, { Taunt: taunt }).put(0, 'Bear').put(1, 'Wolf');
    const [bear] = g.field('Bear'), [wolf] = g.field('Wolf', 1);
    main1(g);
    cast(g, 'Taunt');
    settle(g);
    expect(g.t.cards[wolf].goadedBy).toEqual([0]);
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: bear, defender: 1 }] });
    // No block is asked of Ana (her only creature can't block): the Bear connects.
    until(g, (x) => x.t.step === 'main2', (q) => { expect(q.text).not.toMatch(/block with/); return q.kind === 'choose_option' ? 0 : []; });
    expect(g.t.players[1].life).toBe(38);
  });

  it('"as long as this is attacking, it gets +X/+0, where X is the number of lands defending player controls": counted per defender', () => {
    const cards2: Record<string, CardSpec> = { ...CARDS, Raider: ['Creature — Human Peasant', '', ['0', '4']] };
    const raider = rec('Raider', [{ kind: 'static', condition: { kind: 'that_is', what: { quantifier: 'this', is: ['attacking'] } }, effect: { kind: 'pump_all', what: { quantifier: 'this' }, power: { countOf: { quantifier: 'each', types: ['land'], controller: 'defending_player' } }, toughness: 0, layer: '7c' } }]);
    const g = table([['Raider'], ['Forest', 'Forest', 'Forest'], ['Forest']], cards2, { Raider: raider }).put(0, 'Raider').put(1, 'Forest', 'Forest', 'Forest').put(2, 'Forest');
    const [r] = g.field('Raider');
    const powerNow = () => charsFor({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf)(r)?.power;
    main1(g);
    expect(powerNow()).toBe(0);
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: r, defender: 1 }] });
    expect(g.t.players[1].life).toBe(37);
    expect(notes(g)).not.toMatch(/can't tell/);
    // Out of combat again: no bonus.
    expect(powerNow()).toBe(0);
  });

  it('declaring an attack nobody can block or answer stops after that combat, in the same turn', () => {
    const g = table([['Bear'], [], []]).put(0, 'Bear');
    g.act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: g.field('Bear')[0], defender: 2 }] });
    expect(g.t.turn).toBe(1);
    expect(g.t.activeSeat).toBe(0);
    expect(g.t.players[2].life).toBe(38);
  });
});

describe('the stack: copies with an exception, counterspells with a rider, targets', () => {
  const cards: Record<string, CardSpec> = {
    ...CARDS,
    Echo: ['Instant', ''],
    Drain: ['Instant', ''],
    Song: ['Instant', 'Counter target spell. Its controller creates a 2/2 blue Bird creature token with flying.'],
    Denial: ['Instant', ''],
    Rite: ['Sorcery', 'Draw a card.', undefined, 3, '{2}{B}'],
    Ward: ['Instant', 'Target creature gains hexproof until end of turn.'],
  };
  const TARGET_SPELL = { quantifier: 'target', noun: 'spell' } as const;
  const records: Record<string, CardBehaviour> = {
    ...RECORDS,
    // Copy target creature spell you control, except the copy isn't legendary.
    Echo: spell('Echo', [{ kind: 'copy_spell', what: { ...TARGET_SPELL, types: ['creature'], controller: 'you' }, exceptions: { notLegendary: true } }]),
    // Counter target spell; at its controller's next main phase, colourless mana equal to that spell's mana value.
    Drain: spell('Drain', [{ kind: 'counter_spell', what: TARGET_SPELL }, { kind: 'delayed', event: { on: 'step', step: 'main1', whose: 'your_next' }, effects: [{ kind: 'add_mana', produces: ['{C}'], amount: { stat: 'mana_value', of: { quantifier: 'that', noun: 'spell' } } }] }]),
    // Counter target spell; its controller may draw a card at the beginning of the next turn's upkeep.
    Denial: spell('Denial', [{ kind: 'counter_spell', what: TARGET_SPELL }, { kind: 'delayed', event: { on: 'step', step: 'upkeep', whose: 'next' }, effects: [{ kind: 'may', who: 'its_controller', effects: [{ kind: 'draw', who: 'its_controller', amount: 1 }] }] }]),
  };
  /** Gabo casts `what`; Ana answers with `answer` aimed at it. */
  const counterWith = (g: LiveTable, what: string, answer: string) => {
    cast(g, what);
    priorityTo(g, 1);
    cast(g, answer, 1);
    if (g.snap.pending) g.act({ kind: 'answer', seat: 1, answer: [(g.question as { among: string[] }).among[0]] });
    while (g.snap.stack.items.length && !g.snap.pending) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  };

  it('a copy of a legendary creature spell made "except it isn\'t legendary" becomes a token the legend rule leaves alone (707.9, 707.10f)', () => {
    const g = table([['Hero', 'Echo']], cards, records);
    main1(g);
    cast(g, 'Hero');
    cast(g, 'Echo');
    settle(g, (q) => (q.kind === 'choose_objects' ? [(q as { among: string[] }).among[0]] : true));
    // No legend rule question was asked: both are on the battlefield.
    expect(names(g, 'battlefield')).toEqual(['Hero', 'Hero']);
    expect(names(g, 'graveyard')).toEqual(['Echo']);
    expect(notes(g)).not.toMatch(/by hand/);
  });

  it('"counter target spell. Its controller creates a token": the countered spell\'s controller gets it', () => {
    const g = table([['Rite'], ['Song']], cards, records);
    main1(g);
    counterWith(g, 'Rite', 'Song');
    expect(names(g, 'graveyard')).toEqual(['Rite']);
    expect(names(g, 'battlefield')).toEqual(['Bird']);
    expect(names(g, 'battlefield', 1)).toEqual([]);
    expect(notes(g)).not.toMatch(/by hand/);
  });

  it('"… add {C} equal to that spell\'s mana value at your next main phase": the engine remembers the countered spell', () => {
    const g = table([['Rite'], ['Drain']], cards, records);
    main1(g);
    counterWith(g, 'Rite', 'Drain');
    until(g, (x) => x.t.activeSeat === 1 && x.t.step === 'main1' && !x.snap.stack.items.length, () => []);
    expect(g.snap.pool?.['1']).toEqual({ C: 3 });
    expect(notes(g)).not.toMatch(/by hand/);
  });

  it('"… its controller may draw a card at the next upkeep": asked of the countered spell\'s controller', () => {
    const g = table([['Rite'], ['Denial']], cards, records);
    main1(g);
    counterWith(g, 'Rite', 'Denial');
    const hand = g.t.players[0].zones.hand.length;
    until(g, (x) => !!x.snap.pending, () => []);
    expect(g.question).toMatchObject({ kind: 'may', seat: 0 });
    g.act({ kind: 'answer', seat: 0, answer: true });
    settle(g);
    expect(g.t.players[0].zones.hand.length).toBe(hand + 1);
  });

  it('only a target that was offered is accepted (115.1): a hexproof creature can\'t be picked', () => {
    const g = table([['Bolt'], ['Bear', 'Ward']], cards, records).put(1, 'Bear');
    const [bear] = g.field('Bear', 1);
    main1(g);
    priorityTo(g, 1);
    cast(g, 'Ward', 1);
    settle(g, (q) => (q.kind === 'choose_objects' ? [bear] : true));
    priorityTo(g, 0);
    cast(g, 'Bolt');
    expect((g.question as { among: string[] }).among).not.toContain(bear);
    expect(g.refusal({ kind: 'answer', seat: 0, answer: [bear] })).toMatch(/not a legal target/);
    g.act({ kind: 'answer', seat: 0, answer: ['p1'] });
    settle(g);
    expect(g.t.players[1].life).toBe(37);
  });
});

describe('hidden information in questions', () => {
  it('riot asked for a creature put onto the battlefield face down: the question never names the hidden card', () => {
    const cards: Record<string, CardSpec> = { ...CARDS, Drums: ['Enchantment', ''], Veil: ['Sorcery', ''], Secret: ['Instant', 'Draw a card.'] };
    const records: Record<string, CardBehaviour> = {
      // Nontoken creatures you control have riot.
      Drums: rec('Drums', [{ kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'each', types: ['creature'], controller: 'you', is: ['nontoken'] }, keywords: ['riot'], layer: '6' } }]),
      // Manifest a card from your hand.
      Veil: spell('Veil', [{ kind: 'keyword_action', name: 'manifest', who: 'you', what: { quantifier: 'chosen', noun: 'card', zone: 'hand', controller: 'you' }, rule: '701.40' }]),
    };
    const g = table([['Drums', 'Veil', 'Secret'], []], cards, records).put(0, 'Drums');
    main1(g);
    cast(g, 'Veil');
    const texts: string[] = [];
    settle(g, (q) => { texts.push(q.text); return q.kind === 'choose_objects' ? [g.hand('Secret')] : q.kind === 'choose_option' ? 0 : true; });
    const riot = texts.find((x) => /riot/.test(x));
    expect(riot).toBeDefined();
    expect(riot).not.toMatch(/Secret/);
    expect(notes(g)).not.toMatch(/Secret/);
  });
});

describe('numbers worked out as an ability resolves', () => {
  const cards: Record<string, CardSpec> = {
    ...CARDS,
    Hydra: ['Creature — Hydra', '', ['0', '0'], 2, '{X}{G}{G}'],
    Hoard: ['Sorcery', ''],
    Kill: ['Instant', 'Destroy target creature.'],
    Storm: ['Creature — Dinosaur', '', ['6', '6']],
    Rite: ['Sorcery', 'Draw a card.', undefined, 3, '{2}{B}'],
  };
  const records: Record<string, CardBehaviour> = {
    ...RECORDS,
    // Enters with X +1/+1 counters; when it dies, a 1/1 Snake for each +1/+1 counter on it.
    Hydra: rec('Hydra', [
      { kind: 'replacement', effect: { kind: 'enters_with_counters', counter: '+1/+1', amount: 'X' } },
      { kind: 'triggered', event: { on: 'dies', what: { quantifier: 'this' } }, effects: [{ kind: 'create_token', who: 'you', amount: { counters: '+1/+1', on: { quantifier: 'this' } }, token: { name: 'Snake', power: '1', toughness: '1', colors: ['green'], types: ['creature', 'Snake'] } }] },
    ]),
    // A Treasure for each artifact your opponents control.
    Hoard: spell('Hoard', [{ kind: 'create_token', who: 'you', amount: { countOf: { quantifier: 'each', controller: 'opponent', types: ['artifact'] } }, token: { name: 'Treasure', types: ['artifact', 'Treasure'] } }]),
    // On attack: exile the top card of each player's library; cast any of them now without paying.
    Storm: rec('Storm', [{ kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'this' } }, effects: [{ kind: 'impulse', who: 'you', from: 'each_player', amount: 1, mode: 'cast', until: 'resolution', free: true }] }]),
  };

  it('"create X tokens" with X = 0 creates none', () => {
    const g = table([['Hoard'], []], cards, records);
    main1(g);
    cast(g, 'Hoard');
    settle(g);
    expect(names(g, 'battlefield')).toEqual([]);
    expect(notes(g)).not.toMatch(/by hand/);
  });

  it('"when this dies, a token for each +1/+1 counter on it": the counters it had as it died (603.10a)', () => {
    const g = table([['Hydra'], ['Kill']], cards, records);
    main1(g);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Hydra'), pay: { self: true }, info: { x: 2 } });
    settle(g);
    const [hydra] = g.field('Hydra');
    expect(g.t.cards[hydra].counters['+1/+1']).toBe(2);
    priorityTo(g, 1);
    cast(g, 'Kill', 1);
    settle(g, (q) => (q.kind === 'choose_objects' ? [hydra] : true));
    expect(names(g, 'battlefield')).toEqual(['Snake', 'Snake']);
    // With X = 0 it dies at once and leaves nothing.
    const h = table([['Hydra'], []], cards, records);
    main1(h);
    h.act({ kind: 'cast', seat: 0, iid: h.hand('Hydra'), pay: { self: true }, info: { x: 0 } });
    settle(h);
    expect(names(h, 'graveyard')).toEqual(['Hydra']);
    expect(names(h, 'battlefield')).toEqual([]);
  });

  it('"exile the top card of each player\'s library, you may cast any of them without paying": other players\' cards are cast by the attacker and go to their owners\' graveyards', () => {
    const g = table([['Storm', 'Bear'], ['Rite'], ['Bolt']], cards, records).put(0, 'Storm');
    const [storm] = g.field('Storm');
    // Tops of the libraries: Gabo's Bear (after his draw), Ana's Rite, Cara's Bolt.
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Bear')], to: 'library', where: 'top' });
    setup(g, { type: 'move', seat: 1, iids: [g.hand('Rite', 1)], to: 'library', where: 'top' });
    setup(g, { type: 'move', seat: 2, iids: [g.hand('Bolt', 2)], to: 'library', where: 'top' });
    g.act({ kind: 'start' });
    const hand = g.t.players[0].zones.hand.length;
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: storm, defender: 1 }] });
    until(g, (x) => x.t.step === 'main2', (q) => {
      if (/cast any of them/.test(q.text)) return (q as { among: string[] }).among;
      if (q.kind === 'choose_objects' && /target/.test(q.text)) return ['p2'];
      return q.kind === 'choose_option' ? 0 : [];
    });
    // The Rite drew Gabo a card; the Bolt hit Cara; both went to their owners' graveyards.
    expect(g.t.players[0].zones.hand.length).toBe(hand + 1);
    expect(g.t.players[2].life).toBe(37);
    expect(names(g, 'graveyard', 1)).toEqual(['Rite']);
    expect(names(g, 'graveyard', 2)).toEqual(['Bolt']);
    expect(g.t.players[1].life).toBe(34);
    expect(notes(g)).not.toMatch(/by hand/);
  });
});

describe('a permanent on its back face (712.8)', () => {
  const cards: Record<string, CardSpec> = { ...CARDS, Noble: ['Legendary Creature — Human Noble', '', ['2', '2']] };
  const noble = rec('Noble', [], [{ name: 'Panther', abilities: [{ kind: 'keyword', name: 'double strike' }] }]);
  const faces = (pt: boolean) => [
    { name: 'Noble', typeLine: 'Legendary Creature — Human Noble', oracleText: '', imageNormal: null, imageSmall: null },
    { name: 'Panther', typeLine: 'Legendary Creature — Cat Warrior', oracleText: 'Double strike', imageNormal: null, imageSmall: null, ...(pt ? { power: '3', toughness: '3' } : {}) },
  ];
  const make = (pt: boolean) => {
    const g = table([['Noble'], []], cards, { Noble: noble }).put(0, 'Noble');
    g.t = { ...g.t, defs: { ...g.t.defs, Noble: { ...g.t.defs.Noble, faces: faces(pt) } } };
    const [n] = g.field('Noble');
    commander(g, n);
    setup(g, { type: 'transform', seat: 0, iid: n });
    return { g, n };
  };

  it('it has that face\'s power and toughness; a commander that changed face still deals commander damage under its own name', () => {
    const { g, n } = make(true);
    g.act({ kind: 'start' });
    expect(charsFor({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf)(n)).toMatchObject({ name: 'Panther', power: 3, toughness: 3 });
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: n, defender: 1 }] });
    until(g, (x) => x.t.step === 'main2', (q) => (q.kind === 'choose_option' ? 0 : []));
    // Double strike: 3 + 3, all of it commander damage from the one commander.
    expect(g.t.players[1].life).toBe(34);
    expect(g.t.players[1].commanderDamage).toEqual({ '0:Noble': 6 });
  });

  it('on a table whose card data lacks the back face\'s numbers, the engine says so instead of silently dealing nothing', () => {
    const { g, n } = make(false);
    g.act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: n, defender: 1 }] });
    expect(notes(g)).toMatch(/doesn't know its power and toughness/);
  });
});
