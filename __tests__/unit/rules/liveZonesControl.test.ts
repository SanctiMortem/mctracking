/**
 * Control changes at the live table: a creature taken until end of turn (it can attack with haste,
 * and goes home at cleanup); wherever a stolen permanent goes next, it goes to its OWNER's zone
 * (400.3); control from an Aura ends when the Aura leaves; a player who leaves the game takes what
 * they own and gives back what they took (800.4a).
 *
 * Made-up cards; records given directly.
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { board, cast, type CardSpec, expectReplays, kw, life, notes, picking, rec, settle, spell, table, toTurn, where, type Q } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Threaten: ['Sorcery', ''],
  Steal: ['Sorcery', ''],
  Leash: ['Enchantment — Aura', '', undefined, 4],
  Altar: ['Artifact', '', undefined, 3],
  Mourner: ['Creature — Cleric', '', ['1', '1'], 2],
  Unsummon: ['Instant', ''],
  Tuck: ['Instant', ''],
  Pit: ['Instant', ''],
  Naturalize: ['Instant', ''],
};
const records: Record<string, CardBehaviour> = {
  // "Gain control of target creature until end of turn. Untap that creature. It gains haste until end of turn."
  Threaten: spell('Threaten', [{ kind: 'gain_control', what: { quantifier: 'target', types: ['creature'] }, duration: 'end_of_turn' }, { kind: 'untap', what: { quantifier: 'that' } }, { kind: 'grant', what: { quantifier: 'that' }, keywords: ['haste'], duration: 'end_of_turn' }]),
  Steal: spell('Steal', [{ kind: 'gain_control', what: { quantifier: 'target', types: ['creature'] }, duration: 'permanent' }]),
  // "Enchant creature. You control enchanted creature."
  Leash: rec('Leash', [kw('enchant', 'creature'), { kind: 'static', effect: { kind: 'control', what: { quantifier: 'enchanted', types: ['creature'] }, who: 'you', layer: '2' } }]),
  Altar: rec('Altar', [{ kind: 'activated', costs: [{ kind: 'sacrifice', what: { quantifier: 'a', types: ['creature'] } }], effects: [{ kind: 'gain_life', who: 'you', amount: 1 }], isManaAbility: false }]),
  // "Whenever another creature you control dies, you gain 2 life."
  Mourner: rec('Mourner', [{ kind: 'triggered', event: { on: 'dies', what: { quantifier: 'another', types: ['creature'], controller: 'you' } }, effects: [{ kind: 'gain_life', who: 'you', amount: 2 }] }]),
  Unsummon: spell('Unsummon', [{ kind: 'bounce', what: { quantifier: 'target', types: ['creature'] }, to: 'hand' }]),
  Tuck: spell('Tuck', [{ kind: 'bounce', what: { quantifier: 'target', types: ['creature'] }, to: 'library_top' }]),
  Pit: spell('Pit', [{ kind: 'exile', what: { quantifier: 'target', types: ['creature'] } }]),
  Naturalize: spell('Naturalize', [{ kind: 'destroy', what: { quantifier: 'target', types: ['enchantment'] } }]),
};
const none = (q: Q) => (q.kind === 'choose_objects' ? [] : q.kind === 'may' ? false : true);

describe('control until end of turn', () => {
  it('the creature untaps, has haste, attacks its owner, and goes home at the cleanup step (still tapped)', () => {
    const g = table(CARDS, [['Threaten'], ['Ogre']], records);
    g.put(1, 'Ogre');
    const ogre = g.field('Ogre', 1)[0];
    g.act({ kind: 'start' });
    g.act({ kind: 'manual', seat: 1, events: [{ type: 'tap', seat: 1, iids: [ogre], tapped: true }] });
    cast(g, 'Threaten', 0, [ogre]); settle(g);
    expect(board(g)).toEqual([{ battlefield: ['Ogre 4/4 owner:1 haste'], graveyard: ['Threaten'] }, {}]);
    // To combat: the stolen creature is offered as an attacker (haste), against its owner.
    g.act({ kind: 'pass', seat: 0 });
    expect(g.question).toMatchObject({ kind: 'choose_objects', among: [ogre] });
    g.act({ kind: 'answer', seat: 0, answer: [ogre] as never });
    settle(g, none);
    expect(g.t.step).toBe('main2');
    expect(life(g)).toEqual([40, 36]);
    toTurn(g, 1);
    expect(board(g)).toEqual([{ graveyard: ['Threaten'] }, { battlefield: ['Ogre 4/4'] }]);
    expect(g.t.cards[ogre].controller).toBe(1);
    expectReplays(g);
  });

  it('sacrificed while stolen: it goes to its owner\'s graveyard; "a creature you control died" is the thief\'s, not the owner\'s', () => {
    const g = table(CARDS, [['Threaten', 'Altar', 'Mourner'], ['Ogre', 'Mourner']], records);
    g.put(0, 'Altar', 'Mourner').put(1, 'Ogre', 'Mourner').act({ kind: 'start' });
    const ogre = g.field('Ogre', 1)[0];
    cast(g, 'Threaten', 0, [ogre]); settle(g);
    g.act({ kind: 'activate', seat: 0, iid: g.field('Altar')[0], index: 0, pay: { self: true } });
    settle(g, picking(g, ogre));
    expect(board(g)).toEqual([{ battlefield: ['Altar', 'Mourner 1/1'], graveyard: ['Threaten'] }, { battlefield: ['Mourner 1/1'], graveyard: ['Ogre'] }]);
    // Altar +1, the thief's Mourner +2; the owner's Mourner saw nothing of its own die.
    expect(life(g)).toEqual([43, 40]);
    expectReplays(g);
  });

  for (const [how, zone] of [['Unsummon', 'hand'], ['Tuck', 'library'], ['Pit', 'exile']] as const) {
    it(`a stolen creature sent to "its owner's ${zone}" goes to the owner's, never the thief's`, () => {
      const g = table(CARDS, [['Steal', how], ['Ogre']], records);
      g.put(1, 'Ogre').act({ kind: 'start' });
      const ogre = g.field('Ogre', 1)[0];
      cast(g, 'Steal', 0, [ogre]); settle(g);
      cast(g, how, 0, [ogre]); settle(g);
      expect(where(g, 'Ogre')).toMatchObject({ seat: 1, zone });
      expect(board(g)[0]).toEqual({ graveyard: [how, 'Steal'].sort() });
      // Nothing of the old control effect is left behind.
      expect((g.snap.overlay.effects ?? []).filter((e) => e.kind === 'control')).toEqual([]);
      expectReplays(g);
    });
  }
});

describe('control from an Aura', () => {
  it('"you control enchanted creature": it comes over; when the Aura is destroyed it goes back to its owner', () => {
    const g = table(CARDS, [['Leash'], ['Ogre', 'Naturalize']], records);
    g.put(1, 'Ogre').act({ kind: 'start' });
    const ogre = g.field('Ogre', 1)[0];
    cast(g, 'Leash', 0, [ogre]); settle(g);
    expect(board(g)).toEqual([{ battlefield: ['Leash on:Ogre', 'Ogre 4/4 owner:1'] }, { hand: ['Naturalize'] }]);
    toTurn(g, 1);
    cast(g, 'Naturalize', 1, [g.t.players[0].zones.battlefield.find((i) => g.t.defs[g.t.cards[i].defId].name === 'Leash')!]); settle(g);
    expect(board(g)).toEqual([{ graveyard: ['Leash'] }, { battlefield: ['Ogre 4/4'], graveyard: ['Naturalize'] }]);
    expectReplays(g);
  });
});

describe('a player leaves the game (800.4a)', () => {
  it('what they own leaves with them (even under another player\'s control); what they had taken goes back to its owner', () => {
    const g = table(CARDS, [['Steal', 'Bear'], ['Steal', 'Ogre'], ['Elf']], records);
    g.put(0, 'Bear').put(1, 'Ogre').put(2, 'Elf').act({ kind: 'start' });
    const bear = g.field('Bear')[0], ogre = g.field('Ogre', 1)[0], elf = g.field('Elf', 2)[0];
    // Seat 0 takes seat 2's Elf; seat 1 (on their turn) takes seat 0's Bear.
    cast(g, 'Steal', 0, [elf]); settle(g);
    toTurn(g, 1);
    cast(g, 'Steal', 1, [bear]); settle(g);
    expect(board(g).map((b) => b.battlefield)).toEqual([['Elf 1/1 owner:2'], ['Bear 2/2 owner:0', 'Ogre 4/4'], undefined]);
    // Seat 0 loses.
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'life', seat: 0, delta: -40 }] }); settle(g);
    expect(g.t.players[0].lost).toBeTruthy();
    // The Bear (owned by seat 0) left the game; the Elf went back to seat 2; seat 1 keeps its own Ogre.
    expect(board(g).map((b) => b.battlefield)).toEqual([undefined, ['Ogre 4/4'], ['Elf 1/1']]);
    expect(g.t.cards[elf].controller).toBe(2);
    expect(g.t.players.flatMap((p) => p.zones.battlefield)).not.toContain(bear);
    expect(g.t.players.flatMap((p) => p.zones.battlefield)).toContain(ogre);
    expect(notes(g)).toMatch(/left the game/);
    expectReplays(g);
  });
});
