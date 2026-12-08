/**
 * Round 3 judge pass (commander rules, multiplayer combat, the stack, turn structure): what real
 * deck cards showed wrong, pinned here with made-up cards through the phone path.
 */
import type { CardBehaviour, Effect } from '@/rules/behaviour/types';
import { BASE, LiveTable, cast, names, notes, rec, settle, setup, spell, toQuestion, until, type CardSpec } from './newDecksHelpers';

/** Mark a card as its owner's commander (903.3), optionally putting it in the command zone. */
function commander(g: LiveTable, iid: string, toCommandZone = false) {
  if (toCommandZone) setup(g, { type: 'move', seat: g.t.cards[iid].owner, iids: [iid], to: 'command' });
  g.t = { ...g.t, cards: { ...g.t.cards, [iid]: { ...g.t.cards[iid], commander: true } } };
  return iid;
}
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
    while (g.snap.stack.priority !== 2) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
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
    // The Ogre is drawn this turn; the Wolf (mana value 3) is then the top card.
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Ogre'), g.hand('Wolf')], to: 'library', where: 'top' });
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
    expect(g.t.players[0].zones.battlefield).toContain(shadow);
    expect(g.t.players[0].zones.hand).toContain(elf);
    expect(g.t.players[0].commanderCasts).toEqual({});
    until(g, (x) => x.t.step === 'main2', (q) => (q.kind === 'choose_option' ? 0 : []));
    // It dealt its combat damage as a commander (903.10a).
    expect(g.t.players[1].life).toBe(39);
    expect(Object.values(g.t.players[1].commanderDamage ?? {})).toEqual([1]);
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
