/**
 * Flicker / blink at the live table: "exile it, then return it to the battlefield". The card that
 * returns is a new object (400.7): no counters, no damage, Auras fall off and go to the graveyard
 * (704.5m), Equipment stays unattached, enters-the-battlefield abilities trigger again, it is
 * summoning sick and out of combat. A token never returns (111.7); a stolen creature returns to
 * its owner; a commander just passing through exile asks nothing (903.9a).
 *
 * Made-up cards; records given directly.
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { advance, board, cast, chars, type CardSpec, etb, expectReplays, kw, life, names, notes, picking, rec, settle, setup, spell, table, where } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Blink: ['Instant', ''],
  'Blink Home': ['Instant', ''],
  'Slow Blink': ['Instant', ''],
  Steal: ['Sorcery', ''],
  Greeter: ['Creature — Cleric', '', ['1', '1'], 1],
  Hydra: ['Creature — Hydra', '', ['0', '0'], 2],
  Mace: ['Artifact — Equipment', 'Equipped creature gets +1/+1.\nEquip {1}'],
  'Holy Strength': ['Enchantment — Aura', 'Enchant creature\nEnchanted creature gets +1/+2.'],
  Maker: ['Sorcery', ''],
  Mirror: ['Creature — Shapeshifter', '', ['0', '0'], 4],
  Captain: ['Legendary Creature — Human', '', ['3', '3'], 3],
};
const records: Record<string, CardBehaviour> = {
  // "Exile target creature you control, then return that card to the battlefield under your control."
  Blink: spell('Blink', [{ kind: 'exile', what: { quantifier: 'target', types: ['creature'], controller: 'you' } }, { kind: 'move', what: { quantifier: 'that' }, from: 'exile', to: 'battlefield', underControlOf: 'you' }]),
  // "Exile target creature, then return it to the battlefield under its owner's control."
  'Blink Home': spell('Blink Home', [{ kind: 'exile', what: { quantifier: 'target', types: ['creature'] } }, { kind: 'move', what: { quantifier: 'that' }, from: 'exile', to: 'battlefield', underControlOf: 'its_owner' }]),
  // "Exile target permanent. Return it to the battlefield under its owner's control at the beginning of the next end step."
  'Slow Blink': spell('Slow Blink', [{ kind: 'exile', what: { quantifier: 'target', noun: 'permanent' }, until: 'next_end_step' }]),
  Steal: spell('Steal', [{ kind: 'gain_control', what: { quantifier: 'target', types: ['creature'] }, duration: 'end_of_turn' }, { kind: 'untap', what: { quantifier: 'that' } }]),
  Greeter: rec('Greeter', [etb([{ kind: 'gain_life', who: 'you', amount: 1 }])]),
  Hydra: rec('Hydra', [{ kind: 'replacement', effect: { kind: 'enters_with_counters', counter: '+1/+1', amount: 2 } }]),
  Maker: spell('Maker', [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Soldier', power: '1', toughness: '1', types: ['creature', 'Soldier'] } }]),
  Mirror: rec('Mirror', [{ kind: 'replacement', effect: { kind: 'enters_as_copy', of: { quantifier: 'a', types: ['creature'] }, optional: true } }]),
};

describe('flicker: a new object comes back (400.7)', () => {
  it('solo: counters and damage are gone, the Aura goes to the graveyard, the Equipment stays, the enters ability triggers again', () => {
    const g = table(CARDS, [['Blink', 'Greeter', 'Mace', 'Holy Strength', 'Shock']], records);
    g.put(0, 'Greeter', 'Mace', 'Holy Strength');
    const greeter = g.field('Greeter')[0];
    setup(g, { type: 'attach', seat: 0, iid: g.field('Mace')[0], to: greeter }, { type: 'attach', seat: 0, iid: g.field('Holy Strength')[0], to: greeter },
      { type: 'counter', seat: 0, iid: greeter, kind: '+1/+1', delta: 2 }, { type: 'tap', seat: 0, iids: [greeter], tapped: true });
    g.act({ kind: 'start' });
    cast(g, 'Shock', 0, [greeter]); settle(g);
    expect(g.snap.overlay.damage[greeter]).toBe(2);
    expect(board(g)[0].battlefield).toEqual(['Greeter 5/6 T +1/+1×2', 'Holy Strength on:Greeter', 'Mace on:Greeter']);

    cast(g, 'Blink', 0, [greeter]); settle(g);
    const back = g.field('Greeter')[0];
    expect(board(g)).toEqual([{ battlefield: ['Greeter 1/1', 'Mace'], graveyard: ['Blink', 'Holy Strength', 'Shock'] }]);
    expect(g.snap.overlay.damage[back]).toBeUndefined();
    // It entered again: its ability triggered (40 + 1) and it is summoning sick (302.6).
    expect(life(g)).toEqual([41]);
    expect(g.snap.overlay.entered?.[back]?.turn).toBe(g.t.turn);
    expect(notes(g)).not.toMatch(/by hand/);
    expectReplays(g);
  });

  it('a creature with "enters with counters" gets them again, not the old ones on top', () => {
    const g = table(CARDS, [['Blink', 'Hydra']], records);
    g.act({ kind: 'start' });
    cast(g, 'Hydra'); settle(g);
    const hydra = g.field('Hydra')[0];
    setup(g, { type: 'counter', seat: 0, iid: hydra, kind: '+1/+1', delta: 5 });
    expect(chars(g, hydra)?.power).toBe(7);
    cast(g, 'Blink', 0, [hydra]); settle(g);
    expect(board(g)).toEqual([{ battlefield: ['Hydra 2/2 +1/+1×2'], graveyard: ['Blink'] }]);
    expectReplays(g);
  });

  it('a token that is flickered is gone for good: nothing returns, nothing is left to do by hand', () => {
    const g = table(CARDS, [['Blink', 'Maker']], records);
    g.act({ kind: 'start' });
    cast(g, 'Maker'); settle(g);
    const token = g.field('Soldier')[0];
    cast(g, 'Blink', 0, [token]); settle(g);
    expect(board(g)).toEqual([{ graveyard: ['Blink', 'Maker'] }]);
    expect(g.t.cards[token]).toBeUndefined();
    expect(notes(g)).not.toMatch(/by hand/);
    expectReplays(g);
  });

  it('an attacking creature that is flickered is no longer attacking: it deals no combat damage', () => {
    const g = table(CARDS, [['Blink', 'Bear', 'Ogre'], []], records, true);
    g.put(0, 'Bear', 'Ogre').act({ kind: 'start' });
    const bear = g.field('Bear')[0], ogre = g.field('Ogre')[0];
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: bear, defender: 1 }, { iid: ogre, defender: 1 }] });
    expect(g.t.step).toBe('declare_attackers');
    cast(g, 'Blink', 0, [bear]); settle(g);
    // Nobody had anything else to do, so combat ran on: only the Ogre dealt damage. The Bear came back
    // untapped (it had been tapped by attacking) and out of combat (506.4).
    expect(g.t.step).toBe('main2');
    expect(g.snap.overlay.lastCombat?.attackers.map((a) => a.iid)).toEqual([ogre]);
    expect(board(g)[0].battlefield).toEqual(['Bear 2/2', 'Ogre 4/4 T']);
    expect(life(g)).toEqual([40, 36]);
    expectReplays(g);
  });
});

describe('flicker and control', () => {
  it('"under its owner\'s control": a stolen creature goes home, for good', () => {
    const g = table(CARDS, [['Steal', 'Blink Home'], ['Ogre']], records);
    g.put(1, 'Ogre').act({ kind: 'start' });
    const ogre = g.field('Ogre', 1)[0];
    cast(g, 'Steal', 0, [ogre]); settle(g);
    expect(board(g)[0].battlefield).toEqual(['Ogre 4/4 owner:1']);
    cast(g, 'Blink Home', 0, [ogre]); settle(g);
    expect(board(g)).toEqual([{ graveyard: ['Blink Home', 'Steal'] }, { battlefield: ['Ogre 4/4'] }]);
    // The control effect was about the old object: nothing pulls it back, now or at cleanup.
    advance(g, 'next_turn');
    expect(board(g)[1].battlefield).toEqual(['Ogre 4/4']);
    expect(g.t.cards[where(g, 'Ogre')!.iid].controller).toBe(1);
    expectReplays(g);
  });

  it('"under your control": a stolen creature flickered stays with the thief after the turn ends', () => {
    const g = table(CARDS, [['Steal', 'Blink'], ['Ogre']], records);
    g.put(1, 'Ogre').act({ kind: 'start' });
    const ogre = g.field('Ogre', 1)[0];
    cast(g, 'Steal', 0, [ogre]); settle(g);
    cast(g, 'Blink', 0, [ogre]); settle(g);
    expect(board(g)[0].battlefield).toEqual(['Ogre 4/4 owner:1']);
    advance(g, 'next_turn');
    expect(g.t.activeSeat).toBe(1);
    expect(board(g)[0].battlefield).toEqual(['Ogre 4/4 owner:1']);
    expect(board(g)[1].battlefield).toBeUndefined();
    expectReplays(g);
  });

  it("an opponent's creature can't be the target of \"target creature you control\"", () => {
    const g = table(CARDS, [['Blink'], ['Ogre']], records);
    g.put(1, 'Ogre').act({ kind: 'start' });
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Blink'), pay: { self: true } })).toMatch(/no legal target/);
  });
});

describe('flicker until the next end step', () => {
  it('the card waits in exile and returns under its owner\'s control at the beginning of the end step, as a new object', () => {
    const g = table(CARDS, [['Slow Blink', 'Steal', 'Holy Strength'], ['Greeter']], records);
    g.put(1, 'Greeter').put(0, 'Holy Strength');
    const greeter = g.field('Greeter', 1)[0];
    setup(g, { type: 'attach', seat: 0, iid: g.field('Holy Strength')[0], to: greeter }, { type: 'counter', seat: 1, iid: greeter, kind: '+1/+1', delta: 1 });
    g.act({ kind: 'start' });
    cast(g, 'Steal', 0, [greeter]); settle(g);
    cast(g, 'Slow Blink', 0, [greeter]); settle(g);
    expect(board(g)).toEqual([{ graveyard: ['Holy Strength', 'Slow Blink', 'Steal'] }, { exile: ['Greeter'] }]);
    advance(g, 'end');
    settle(g);
    // Back with its owner (not the thief), no counter; its enters ability triggered for its owner.
    expect(board(g)).toEqual([{ graveyard: ['Holy Strength', 'Slow Blink', 'Steal'] }, { battlefield: ['Greeter 1/1'] }]);
    expect(life(g)).toEqual([40, 41]);
    expect(notes(g)).not.toMatch(/by hand/);
    expectReplays(g);
  });

  it('if the card left exile meanwhile, nothing returns', () => {
    const g = table(CARDS, [['Slow Blink'], ['Bear']], records);
    g.put(1, 'Bear').act({ kind: 'start' });
    const bear = g.field('Bear', 1)[0];
    cast(g, 'Slow Blink', 0, [bear]); settle(g);
    // Moved by hand out of exile (say, another effect put it into the graveyard).
    g.act({ kind: 'manual', seat: 1, events: [{ type: 'move', seat: 1, iids: [bear], to: 'graveyard' }] });
    advance(g, 'end'); settle(g);
    expect(board(g)[1]).toEqual({ graveyard: ['Bear'] });
    expectReplays(g);
  });
});

describe('flicker: commanders, face-down cards, copies', () => {
  it('a commander that is flickered asks nothing: it comes straight back (903.9a applies only if it stays)', () => {
    const g = table(CARDS, [['Blink', 'Captain']], records);
    const cap = g.hand('Captain');
    g.t = { ...g.t, cards: { ...g.t.cards, [cap]: { ...g.t.cards[cap], commander: true } } }; g.start = g.t;
    g.put(0, 'Captain').act({ kind: 'start' });
    cast(g, 'Blink', 0, [cap]);
    const asked: string[] = [];
    settle(g, (q) => { asked.push(q.text); return true; });
    expect(asked).toEqual([]);
    expect(board(g)).toEqual([{ battlefield: ['Captain 3/3'], graveyard: ['Blink'] }]);
    expectReplays(g);
  });

  it('a face-down creature returns face up (it enters as the card it is)', () => {
    const g = table(CARDS, [['Blink', 'Greeter']], records);
    g.put(0, 'Greeter');
    const c = g.field('Greeter')[0];
    setup(g, { type: 'flip', seat: 0, iid: c, faceDown: true });
    g.act({ kind: 'start' });
    expect(chars(g, c)).toMatchObject({ power: 2, toughness: 2 });
    cast(g, 'Blink', 0, [c]); settle(g);
    expect(g.t.cards[c].faceDown).toBeFalsy();
    expect(board(g)).toEqual([{ battlefield: ['Greeter 1/1'], graveyard: ['Blink'] }]);
    // Face up, its enters ability triggered.
    expect(life(g)).toEqual([41]);
    expectReplays(g);
  });

  it('a copy that is flickered returns as itself and chooses again what to copy', () => {
    const g = table(CARDS, [['Blink', 'Mirror', 'Bear', 'Ogre']], records);
    g.put(0, 'Bear', 'Ogre').act({ kind: 'start' });
    cast(g, 'Mirror'); settle(g, picking(g, 'Bear'));
    const mirror = where(g, 'Mirror')?.iid ?? g.t.players[0].zones.battlefield.find((i) => g.t.cards[i].copyOf)!;
    expect(chars(g, mirror)).toMatchObject({ name: 'Bear', power: 2 });
    cast(g, 'Blink', 0, [mirror]);
    settle(g, picking(g, 'Ogre'));
    expect(chars(g, mirror)).toMatchObject({ name: 'Ogre', power: 4 });
    expect(names(g, 'battlefield').length).toBe(3);
    expectReplays(g);
  });
});
void kw;
