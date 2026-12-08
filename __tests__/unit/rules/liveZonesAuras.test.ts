/**
 * Auras and Equipment at the live table: an Aura spell whose target is gone goes to the graveyard
 * (608.2b); an Aura put onto the battlefield without being cast is attached by its controller's
 * choice, hexproof or not (303.4f), or stays put if nothing can be enchanted (303.4g); an Aura on
 * something it can no longer enchant is put into the graveyard (704.5m); "return this to hand when
 * it's put into a graveyard"; Equipment stays when its creature leaves and stays attached when the
 * creature is stolen (301.5); umbra armor (702.89).
 *
 * Made-up cards; records given directly.
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { board, cast, chars, type CardSpec, expectReplays, kw, life, notes, offered, picking, rec, settle, setup, spell, table, toTurn, where } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Strength: ['Enchantment — Aura', '', undefined, 1],
  Loyalty: ['Enchantment — Aura', '', undefined, 1],
  Vine: ['Enchantment — Aura', '', undefined, 1],
  Gift: ['Enchantment — Aura', '', undefined, 2],
  Umbra: ['Enchantment — Aura', '', undefined, 2],
  Mace: ['Artifact — Equipment', '', undefined, 1],
  Recall: ['Sorcery', ''],
  Steal: ['Sorcery', ''],
  Troll: ['Creature — Troll', '', ['3', '3'], 3],
  Blink: ['Instant', ''],
};
const records: Record<string, CardBehaviour> = {
  // "Enchant creature. Enchanted creature gets +1/+2."
  Strength: rec('Strength', [kw('enchant', 'creature'), { kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'enchanted', types: ['creature'] }, power: 1, toughness: 2, layer: '7c' } }]),
  // "Enchant creature you control. Enchanted creature gets +2/+2."
  Loyalty: rec('Loyalty', [kw('enchant', 'creature you control'), { kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'enchanted', types: ['creature'] }, power: 2, toughness: 2, layer: '7c' } }]),
  // "Enchant creature. Enchanted creature gets +2/+0. When this is put into a graveyard from the battlefield, return it to its owner's hand."
  Vine: rec('Vine', [kw('enchant', 'creature'), { kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'enchanted', types: ['creature'] }, power: 2, toughness: 0, layer: '7c' } },
    { kind: 'triggered', event: { on: 'put_into_graveyard', what: { quantifier: 'this' }, from: 'battlefield' }, effects: [{ kind: 'return_from_graveyard', what: { quantifier: 'this' }, to: 'hand' }] }]),
  // "Enchant creature. When enchanted creature dies, return that card to the battlefield under its owner's control."
  Gift: rec('Gift', [kw('enchant', 'creature'), { kind: 'triggered', event: { on: 'dies', what: { quantifier: 'enchanted', types: ['creature'] } }, effects: [{ kind: 'return_from_graveyard', what: { quantifier: 'that' }, to: 'battlefield', underControlOf: 'its_owner' }] }]),
  // "Enchant creature. Enchanted creature gets +1/+1. Umbra armor."
  Umbra: rec('Umbra', [kw('enchant', 'creature'), { kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'enchanted', types: ['creature'] }, power: 1, toughness: 1, layer: '7c' } }, kw('umbra armor')]),
  // "Equipped creature gets +2/+0. Equip {1}."
  Mace: rec('Mace', [{ kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'equipped', types: ['creature'] }, power: 2, toughness: 0, layer: '7c' } }, kw('equip', '{1}')]),
  // "Return target enchantment card from your graveyard to the battlefield."
  Recall: spell('Recall', [{ kind: 'return_from_graveyard', what: { quantifier: 'target', types: ['enchantment'], noun: 'card', zone: 'graveyard', owner: 'you' }, to: 'battlefield' }]),
  Steal: spell('Steal', [{ kind: 'gain_control', what: { quantifier: 'target', types: ['creature'] }, duration: 'permanent' }]),
  Troll: rec('Troll', [kw('hexproof')]),
  Blink: spell('Blink', [{ kind: 'exile', what: { quantifier: 'target', types: ['creature'] } }, { kind: 'move', what: { quantifier: 'that' }, from: 'exile', to: 'battlefield', underControlOf: 'its_owner' }]),
};
const equipIndex = (g: ReturnType<typeof table>) => g.behaviours.Mace!.faces[0].abilities.findIndex((a) => a.kind === 'activated');

describe('Aura spells', () => {
  it('cast on a creature: it enters attached and its bonus applies', () => {
    const g = table(CARDS, [['Strength', 'Bear']], records);
    g.put(0, 'Bear').act({ kind: 'start' });
    cast(g, 'Strength', 0, [g.field('Bear')[0]]); settle(g);
    expect(board(g)).toEqual([{ battlefield: ['Bear 3/4', 'Strength on:Bear'] }]);
    expectReplays(g);
  });

  it('the creature dies in response: the Aura spell has no legal target and goes to the graveyard, never the battlefield', () => {
    const g = table(CARDS, [['Strength', 'Bear', 'Murder']], records);
    g.put(0, 'Bear').act({ kind: 'start' });
    const bear = g.field('Bear')[0];
    cast(g, 'Strength', 0, [bear]);
    cast(g, 'Murder', 0, [bear]); settle(g);
    expect(board(g)).toEqual([{ graveyard: ['Bear', 'Murder', 'Strength'] }]);
    expectReplays(g);
  });

  it("an opponent's hexproof creature can't be the target of your Aura spell", () => {
    const g = table(CARDS, [['Strength'], ['Troll']], records);
    g.put(1, 'Troll').act({ kind: 'start' });
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Strength'), pay: { self: true } })).toMatch(/no legal target/);
  });
});

describe('an Aura put onto the battlefield without being cast (303.4f)', () => {
  it('its controller chooses what it enchants as it enters; it doesn\'t target, so a hexproof creature can be chosen', () => {
    const g = table(CARDS, [['Recall', 'Strength', 'Bear'], ['Troll']], records);
    g.put(0, 'Bear', 'Strength').put(1, 'Troll');
    const aura = g.field('Strength')[0];
    setup(g, { type: 'move', seat: 0, iids: [aura], to: 'graveyard' });
    g.act({ kind: 'start' });
    cast(g, 'Recall', 0, [aura]);
    let among: string[] = [];
    settle(g, (q) => { if (q.kind === 'choose_objects') { among = q.among; return [g.field('Troll', 1)[0]]; } return true; });
    expect(among.sort()).toEqual([g.field('Bear')[0], g.field('Troll', 1)[0]].sort());
    expect(board(g)).toEqual([{ battlefield: ['Bear 2/2', 'Strength on:Troll'], graveyard: ['Recall'] }, { battlefield: ['Troll 4/5 hexproof'] }]);
    expectReplays(g);
  });

  it('nothing it could enchant: it stays in the graveyard (303.4g)', () => {
    const g = table(CARDS, [['Recall', 'Strength']], records);
    g.put(0, 'Strength');
    const aura = g.field('Strength')[0];
    setup(g, { type: 'move', seat: 0, iids: [aura], to: 'graveyard' });
    g.act({ kind: 'start' });
    cast(g, 'Recall', 0, [aura]); settle(g);
    expect(board(g)).toEqual([{ graveyard: ['Recall', 'Strength'] }]);
    expectReplays(g);
  });
});

describe('an Aura falls off (704.5m)', () => {
  it('"enchant creature you control": the creature is stolen, the Aura is put into its owner\'s graveyard', () => {
    const g = table(CARDS, [['Loyalty', 'Bear'], ['Steal']], records);
    g.put(0, 'Bear').act({ kind: 'start' });
    const bear = g.field('Bear')[0];
    cast(g, 'Loyalty', 0, [bear]); settle(g);
    expect(board(g)[0].battlefield).toEqual(['Bear 4/4', 'Loyalty on:Bear']);
    toTurn(g, 1);
    cast(g, 'Steal', 1, [bear]); settle(g);
    expect(board(g)).toEqual([{ graveyard: ['Loyalty'] }, { battlefield: ['Bear 2/2 owner:0'], graveyard: ['Steal'] }]);
    expectReplays(g);
  });

  it('a plain "enchant creature" Aura stays on a stolen creature, and still belongs to its own controller', () => {
    const g = table(CARDS, [['Strength', 'Bear'], ['Steal']], records);
    g.put(0, 'Bear').act({ kind: 'start' });
    const bear = g.field('Bear')[0];
    cast(g, 'Strength', 0, [bear]); settle(g);
    toTurn(g, 1);
    cast(g, 'Steal', 1, [bear]); settle(g);
    expect(board(g)).toEqual([{ battlefield: ['Strength on:Bear'] }, { battlefield: ['Bear 3/4 owner:0'], graveyard: ['Steal'] }]);
    expectReplays(g);
  });

  it('"return it to its owner\'s hand when it\'s put into a graveyard from the battlefield": the creature dies, the Aura comes back to hand', () => {
    for (const seats of [1, 2]) {
      const g = table(CARDS, seats === 1 ? [['Vine', 'Bear', 'Murder']] : [['Vine', 'Bear', 'Murder'], []], records);
      g.put(0, 'Bear').act({ kind: 'start' });
      const bear = g.field('Bear')[0];
      cast(g, 'Vine', 0, [bear]); settle(g);
      expect(board(g)[0].battlefield).toEqual(['Bear 4/2', 'Vine on:Bear']);
      cast(g, 'Murder', 0, [bear]); settle(g);
      expect(board(g)[0]).toEqual({ graveyard: ['Bear', 'Murder'], hand: ['Vine'] });
      // And it can be cast again.
      g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [bear], to: 'battlefield' }] }); settle(g);
      cast(g, 'Vine', 0, [bear]); settle(g);
      expect(board(g)[0].battlefield).toEqual(['Bear 4/2', 'Vine on:Bear']);
      expectReplays(g);
    }
  });

  it('"when enchanted creature dies, return that card to the battlefield": it returns (a new object), the Aura goes to the graveyard', () => {
    const g = table(CARDS, [['Gift', 'Bear', 'Murder'], []], records);
    g.put(0, 'Bear').act({ kind: 'start' });
    const bear = g.field('Bear')[0];
    cast(g, 'Gift', 0, [bear]); settle(g);
    cast(g, 'Murder', 0, [bear]); settle(g);
    expect(board(g)[0]).toEqual({ battlefield: ['Bear 2/2'], graveyard: ['Gift', 'Murder'] });
    expect(notes(g)).not.toMatch(/by hand/);
    expectReplays(g);
  });

  it('a flickered creature loses its Auras: they go to their owners\' graveyards', () => {
    const g = table(CARDS, [['Strength', 'Bear'], ['Blink', 'Strength']], records);
    g.put(0, 'Bear').put(1, 'Strength');
    const bear = g.field('Bear')[0];
    setup(g, { type: 'attach', seat: 1, iid: g.field('Strength', 1)[0], to: bear });
    g.act({ kind: 'start' });
    cast(g, 'Strength', 0, [bear]); settle(g);
    expect(chars(g, bear)).toMatchObject({ power: 4, toughness: 6 });
    toTurn(g, 1);
    cast(g, 'Blink', 1, [bear]); settle(g);
    expect(board(g)).toEqual([{ battlefield: ['Bear 2/2'], graveyard: ['Strength'] }, { graveyard: ['Blink', 'Strength'] }]);
    expectReplays(g);
  });
});

describe('umbra armor (702.89)', () => {
  it('the enchanted creature would be destroyed: instead the Aura is destroyed and the creature stays, its damage removed', () => {
    const g = table(CARDS, [['Umbra', 'Bear', 'Murder', 'Shock', 'Shock']], records);
    g.put(0, 'Bear').act({ kind: 'start' });
    const bear = g.field('Bear')[0];
    cast(g, 'Umbra', 0, [bear]); settle(g);
    cast(g, 'Shock', 0, [bear]); settle(g);
    cast(g, 'Murder', 0, [bear]); settle(g);
    expect(board(g)[0]).toEqual({ battlefield: ['Bear 2/2'], graveyard: ['Murder', 'Shock', 'Umbra'], hand: ['Shock'] });
    expect(g.snap.overlay.damage[bear]).toBeUndefined();
    // The armor is gone: lethal damage now kills it.
    cast(g, 'Shock', 0, [bear]); settle(g);
    expect(board(g)[0]).toEqual({ graveyard: ['Bear', 'Murder', 'Shock', 'Shock', 'Umbra'] });
    expectReplays(g);
  });
});

describe('Equipment (301.5)', () => {
  it('equip: only your own creatures are offered, only at sorcery speed; the creature leaving leaves the Equipment on the battlefield', () => {
    const g = table(CARDS, [['Mace', 'Bear', 'Murder'], ['Ogre']], records);
    g.put(0, 'Mace', 'Bear').put(1, 'Ogre').act({ kind: 'start' });
    const mace = g.field('Mace')[0], bear = g.field('Bear')[0];
    g.act({ kind: 'activate', seat: 0, iid: mace, index: equipIndex(g), pay: { self: true } });
    expect(offered(g)).toEqual([bear]);
    g.act({ kind: 'answer', seat: 0, answer: [bear] as never }); settle(g);
    expect(board(g)[0].battlefield).toEqual(['Bear 4/2', 'Mace on:Bear']);
    cast(g, 'Murder', 0, [bear]);
    // Not while a spell is on the stack (702.6a: equip only as a sorcery).
    expect(g.refusal({ kind: 'activate', seat: 0, iid: mace, index: equipIndex(g), pay: { self: true } })).toBeTruthy();
    settle(g);
    expect(board(g)[0]).toEqual({ battlefield: ['Mace'], graveyard: ['Bear', 'Murder'] });
    expect(g.t.cards[mace].attachedTo).toBeNull();
    expectReplays(g);
  });

  it('the equipped creature is stolen: the Equipment stays attached and under its own controller, who can equip it away', () => {
    const g = table(CARDS, [['Mace', 'Bear', 'Elf'], ['Steal']], records);
    g.put(0, 'Mace', 'Bear', 'Elf').act({ kind: 'start' });
    const mace = g.field('Mace')[0], bear = g.field('Bear')[0], elf = g.field('Elf')[0];
    g.act({ kind: 'activate', seat: 0, iid: mace, index: equipIndex(g), pay: { self: true } });
    g.act({ kind: 'answer', seat: 0, answer: [bear] as never }); settle(g);
    toTurn(g, 1);
    cast(g, 'Steal', 1, [bear]); settle(g);
    expect(board(g)).toEqual([{ battlefield: ['Elf 1/1', 'Mace on:Bear'] }, { battlefield: ['Bear 4/2 owner:0'], graveyard: ['Steal'] }]);
    // The thief doesn't control the Mace: they can't move it.
    expect(g.refusal({ kind: 'activate', seat: 1, iid: mace, index: equipIndex(g), pay: { self: true } })).toBeTruthy();
    toTurn(g, 0);
    g.act({ kind: 'activate', seat: 0, iid: mace, index: equipIndex(g), pay: { self: true } });
    expect(offered(g)).toEqual([elf]);
    g.act({ kind: 'answer', seat: 0, answer: [elf] as never }); settle(g);
    expect(board(g)).toEqual([{ battlefield: ['Elf 3/1', 'Mace on:Elf'] }, { battlefield: ['Bear 2/2 owner:0'], graveyard: ['Steal'] }]);
    expectReplays(g);
  });
});
void life; void picking; void where;

describe("an Aura's own abilities about \"enchanted creature\"", () => {
  it('"when this enters, put a +1/+1 counter on enchanted creature" / "at your upkeep, double them": the counters go on what it is attached to', () => {
    const g = table({ ...CARDS, Growth: ['Enchantment — Aura', '', undefined, 1] }, [['Growth', 'Bear', 'Elf']], {
      ...records,
      Growth: rec('Growth', [kw('enchant', 'creature'),
        { kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects: [{ kind: 'add_counters', what: { quantifier: 'enchanted', types: ['creature'] }, counter: '+1/+1', amount: 1 }] },
        { kind: 'triggered', event: { on: 'step', step: 'upkeep', whose: 'your' }, effects: [{ kind: 'double', what: 'counters', of: { quantifier: 'enchanted', types: ['creature'] }, counter: '+1/+1' }] }]),
    });
    g.put(0, 'Bear', 'Elf').act({ kind: 'start' });
    cast(g, 'Growth', 0, [g.field('Bear')[0]]); settle(g);
    expect(board(g)[0].battlefield).toEqual(['Bear 3/3 +1/+1×1', 'Elf 1/1', 'Growth on:Bear']);
    expect(notes(g)).not.toMatch(/by hand/);
    toTurn(g, 0);
    expect(board(g)[0].battlefield).toEqual(['Bear 4/4 +1/+1×2', 'Elf 1/1', 'Growth on:Bear']);
    expectReplays(g);
  });
});

describe('an Aura with "enchant creature card in a graveyard"', () => {
  const MORE: Record<string, CardSpec> = { Raise: ['Enchantment — Aura', '', undefined, 2], Naturalize: ['Instant', ''], Mourner: ['Creature — Cleric', '', ['1', '1'], 2] };
  const more: Record<string, CardBehaviour> = {
    // "Enchant creature card in a graveyard" … "Enchanted creature gets -1/-0."
    Raise: rec('Raise', [kw('enchant', 'creature card in a graveyard'), { kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'enchanted', types: ['creature'] }, power: -1, toughness: 0, layer: '7c' } }]),
    Naturalize: spell('Naturalize', [{ kind: 'destroy', what: { quantifier: 'target', types: ['enchantment'] } }]),
  };
  const raised = () => {
    const g = table({ ...CARDS, ...MORE }, [['Raise', 'Naturalize', 'Blink'], ['Ogre']], { ...records, ...more });
    g.put(1, 'Ogre').act({ kind: 'start' });
    const ogre = g.field('Ogre', 1)[0];
    g.act({ kind: 'manual', seat: 1, events: [{ type: 'move', seat: 1, iids: [ogre], to: 'graveyard' }] }); settle(g);
    cast(g, 'Raise', 0, [ogre]); settle(g);
    return { g, ogre };
  };

  it('it resolves (never stuck on the stack): the card returns under your control with the Aura attached', () => {
    const { g } = raised();
    expect(g.snap.stack.items).toEqual([]);
    expect(board(g)).toEqual([{ battlefield: ['Ogre 3/4 owner:1', 'Raise on:Ogre'], hand: ['Blink', 'Naturalize'] }, {}]);
    expectReplays(g);
  });

  it('when the Aura leaves the battlefield, the creature is sacrificed: to its owner\'s graveyard', () => {
    const { g } = raised();
    cast(g, 'Naturalize', 0, [g.field('Raise')[0]]); settle(g);
    expect(board(g)).toEqual([{ graveyard: ['Naturalize', 'Raise'], hand: ['Blink'] }, { graveyard: ['Ogre'] }]);
    expectReplays(g);
  });

  it('the creature flickered away from it: the Aura goes to the graveyard and the new creature is not sacrificed', () => {
    const { g, ogre } = raised();
    cast(g, 'Blink', 0, [ogre]); settle(g);
    expect(board(g)).toEqual([{ graveyard: ['Blink', 'Raise'], hand: ['Naturalize'] }, { battlefield: ['Ogre 4/4'] }]);
    expectReplays(g);
  });
});
