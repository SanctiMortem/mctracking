/**
 * "Exile … until this leaves the battlefield" (610.3) and the older two-ability wording ("when
 * this enters, exile …" / "when this leaves the battlefield, return the exiled card"), at the live
 * table: what comes back, when, under whose control, and what never does (tokens, a commander its
 * owner moved to the command zone, a card exiled after the exiler had already left).
 *
 * Made-up cards; records given directly.
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { board, cast, commander, deploy, toStep, toTurn, type CardSpec, etb, expectReplays, life, notes, offered, picking, rec, settle, setup, spell, table, where } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Jailer: ['Creature — Human Cleric', '', ['2', '2'], 3],
  Ring: ['Enchantment', '', undefined, 3],
  Blink: ['Instant', ''],
  Unsummon: ['Instant', ''],
  Naturalize: ['Instant', ''],
  Maker: ['Sorcery', ''],
  Greeter: ['Creature — Cleric', '', ['1', '1'], 1],
  Captain: ['Legendary Creature — Human', '', ['3', '3'], 3],
  'Holy Strength': ['Enchantment — Aura', 'Enchant creature\nEnchanted creature gets +1/+2.'],
};
const records: Record<string, CardBehaviour> = {
  // "When this enters, exile target creature an opponent controls until this leaves the battlefield."
  Jailer: rec('Jailer', [etb([{ kind: 'exile', what: { quantifier: 'target', types: ['creature'], controller: 'opponent' }, until: 'source_leaves' }])]),
  // "When this enters, exile another target nonland permanent." / "When this leaves the battlefield,
  // return the exiled card to the battlefield under its owner's control."
  Ring: rec('Ring', [
    etb([{ kind: 'exile', what: { quantifier: 'another_target', noun: 'permanent', notTypes: ['land'] } }]),
    { kind: 'triggered', event: { on: 'leaves', what: { quantifier: 'this' } }, effects: [{ kind: 'move', what: { quantifier: 'each', noun: 'card', zone: 'exile', exiledWith: 'this' }, from: 'exile', to: 'battlefield', underControlOf: 'its_owner' }] },
  ]),
  Blink: spell('Blink', [{ kind: 'exile', what: { quantifier: 'target', noun: 'permanent', controller: 'you' } }, { kind: 'move', what: { quantifier: 'that' }, from: 'exile', to: 'battlefield', underControlOf: 'you' }]),
  Unsummon: spell('Unsummon', [{ kind: 'bounce', what: { quantifier: 'target', noun: 'permanent' }, to: 'hand' }]),
  Naturalize: spell('Naturalize', [{ kind: 'destroy', what: { quantifier: 'target', noun: 'permanent' } }]),
  Maker: spell('Maker', [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Soldier', power: '1', toughness: '1', types: ['creature', 'Soldier'] } }]),
  Greeter: rec('Greeter', [etb([{ kind: 'gain_life', who: 'you', amount: 1 }])]),
};

/** Seat 0 casts Jailer and exiles seat 1's named creature. */
function jail(g: ReturnType<typeof table>, target: string, seat = 0) {
  cast(g, 'Jailer', seat);
  settle(g, picking(g, target));
  return g.field('Jailer', seat)[0];
}

describe('"exile until this leaves the battlefield" (610.3)', () => {
  it('the card returns when the exiler dies: under its owner\'s control, untapped, a new object; its Aura is long gone', () => {
    const g = table(CARDS, [['Jailer', 'Murder'], ['Greeter', 'Holy Strength', 'Bear']], records);
    g.put(1, 'Greeter', 'Holy Strength', 'Bear');
    const greeter = g.field('Greeter', 1)[0];
    setup(g, { type: 'attach', seat: 1, iid: g.field('Holy Strength', 1)[0], to: greeter }, { type: 'counter', seat: 1, iid: greeter, kind: '+1/+1', delta: 2 }, { type: 'tap', seat: 1, iids: [greeter], tapped: true });
    g.act({ kind: 'start' });
    const jailer = jail(g, 'Greeter');
    expect(board(g)).toEqual([{ battlefield: ['Jailer 2/2'], hand: ['Murder'] }, { battlefield: ['Bear 2/2'], graveyard: ['Holy Strength'], exile: ['Greeter'] }]);
    cast(g, 'Murder', 0, [jailer]); settle(g);
    expect(board(g)).toEqual([{ graveyard: ['Jailer', 'Murder'] }, { battlefield: ['Bear 2/2', 'Greeter 1/1'], graveyard: ['Holy Strength'] }]);
    // It entered again: its own enters ability triggered for its owner.
    expect(life(g)).toEqual([40, 41]);
    expect(notes(g)).not.toMatch(/by hand/);
    expectReplays(g);
  });

  it('610.3c: if the exiler left before its ability resolved, nothing is exiled at all', () => {
    const g = table(CARDS, [['Jailer', 'Murder'], ['Bear']], records);
    g.put(1, 'Bear').act({ kind: 'start' });
    cast(g, 'Jailer'); g.act({ kind: 'pass', seat: 0 }); g.act({ kind: 'pass', seat: 1 });
    // The enters ability is on the stack with its target; kill the Jailer in response.
    if (g.snap.pending) g.act({ kind: 'answer', seat: 0, answer: [g.field('Bear', 1)[0]] as never });
    expect(g.stackNames()).toEqual(['Jailer']);
    cast(g, 'Murder', 0, [g.field('Jailer')[0]]); settle(g);
    expect(board(g)).toEqual([{ graveyard: ['Jailer', 'Murder'] }, { battlefield: ['Bear 2/2'] }]);
    expectReplays(g);
  });

  it('a token exiled this way is gone; when the exiler leaves nothing returns and nothing is left by hand', () => {
    const g = table(CARDS, [['Jailer', 'Murder'], ['Maker']], records);
    g.act({ kind: 'start' });
    toTurn(g, 1);
    cast(g, 'Maker', 1); settle(g);
    toTurn(g, 0);
    const jailer = jail(g, 'Soldier');
    expect(board(g)[1]).toEqual({ graveyard: ['Maker'] });
    cast(g, 'Murder', 0, [jailer]); settle(g);
    expect(board(g)).toEqual([{ graveyard: ['Jailer', 'Murder'] }, { graveyard: ['Maker'] }]);
    expect(notes(g)).not.toMatch(/by hand/);
    expectReplays(g);
  });

  it('the exiler returned to its owner\'s hand (a new id on a real table): the card still comes back', () => {
    const g = table(CARDS, [['Jailer', 'Unsummon'], ['Bear']], records);
    g.put(1, 'Bear').act({ kind: 'start' });
    const jailer = jail(g, 'Bear');
    expect(board(g)[1]).toEqual({ exile: ['Bear'] });
    cast(g, 'Unsummon', 0, [jailer]); settle(g);
    expect(board(g)).toEqual([{ graveyard: ['Unsummon'], hand: ['Jailer'] }, { battlefield: ['Bear 2/2'] }]);
    expect(g.hand('Jailer')).not.toBe(jailer); // reminted
    // Cast again: it exiles again, and that one comes back when this Jailer leaves.
    const again = jail(g, 'Bear');
    expect(board(g)[1]).toEqual({ exile: ['Bear'] });
    setup(g, { type: 'move', seat: 0, iids: [again], to: 'graveyard' });
    g.act({ kind: 'manual', seat: 0, events: [] }); settle(g);
    expectReplays(g);
  });

  it('the exiler flickered: the first card returns, and its enters ability takes a new one', () => {
    const g = table(CARDS, [['Jailer', 'Blink'], ['Bear', 'Ogre']], records);
    g.put(1, 'Bear', 'Ogre').act({ kind: 'start' });
    const jailer = jail(g, 'Bear');
    cast(g, 'Blink', 0, [jailer]);
    settle(g, picking(g, 'Ogre'));
    expect(board(g)).toEqual([{ battlefield: ['Jailer 2/2'], graveyard: ['Blink'] }, { battlefield: ['Bear 2/2'], exile: ['Ogre'] }]);
    // The Ogre waits on the NEW Jailer: when that one dies it returns (and only it).
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.field('Jailer')[0]], to: 'graveyard' }] }); settle(g);
    expect(board(g)[1]).toEqual({ battlefield: ['Bear 2/2', 'Ogre 4/4'] });
    expectReplays(g);
  });

  it('two exilers chained: exiling the first exiler frees its card; when the second leaves, the first returns and exiles again', () => {
    const g = table(CARDS, [['Jailer'], ['Jailer', 'Bear', 'Murder']], records);
    g.put(1, 'Bear').act({ kind: 'start' });
    const j0 = jail(g, 'Bear');
    toTurn(g, 1);
    cast(g, 'Jailer', 1); settle(g, picking(g, j0));
    // Seat 0's Jailer is exiled, so the Bear came back.
    expect(board(g)).toEqual([{ exile: ['Jailer'] }, { battlefield: ['Bear 2/2', 'Jailer 2/2'], hand: ['Murder'] }]);
    // Seat 1 kills its own Jailer: seat 0's Jailer returns, enters, and its ability exiles the Bear again.
    cast(g, 'Murder', 1, [g.field('Jailer', 1)[0]]); settle(g, picking(g, 'Bear'));
    expect(board(g)).toEqual([{ battlefield: ['Jailer 2/2'] }, { graveyard: ['Jailer', 'Murder'], exile: ['Bear'] }]);
    expectReplays(g);
  });
});

describe('a commander exiled "until this leaves" (903.9a)', () => {
  const withCommander = () => {
    const g = table(CARDS, [['Jailer', 'Murder'], ['Captain']], records);
    const cap = commander(g, 'Captain', 1);
    deploy(g, cap).act({ kind: 'start' });
    return { g, cap };
  };
  it('its owner is asked once; moved to the command zone, it does NOT come back when the exiler leaves', () => {
    const { g, cap } = withCommander();
    const asked: string[] = [];
    cast(g, 'Jailer');
    settle(g, (q) => { if (q.kind === 'may') { asked.push(`${q.seat}: ${q.text}`); return true; } return picking(g, 'Captain')(q); });
    expect(asked.length).toBe(1);
    expect(asked[0]).toMatch(/^1: .*command zone/);
    expect(board(g)[1]).toEqual({ command: ['Captain'] });
    cast(g, 'Murder', 0, [g.field('Jailer')[0]]);
    settle(g, (q) => { asked.push(q.text); return true; });
    expect(asked.length).toBe(1);
    expect(board(g)).toEqual([{ graveyard: ['Jailer', 'Murder'] }, { command: ['Captain'] }]);
    expect(g.t.players[1].zones.command).toEqual([cap]);
    expectReplays(g);
  });
  it('left in exile, it returns when the exiler leaves, and nobody is asked again', () => {
    const { g } = withCommander();
    const asked: string[] = [];
    cast(g, 'Jailer');
    settle(g, (q) => { if (q.kind === 'may') { asked.push(q.text); return false; } return picking(g, 'Captain')(q); });
    expect(board(g)[1]).toEqual({ exile: ['Captain'] });
    cast(g, 'Murder', 0, [g.field('Jailer')[0]]);
    settle(g, (q) => { asked.push(q.text); return false; });
    expect(asked.length).toBe(1);
    expect(board(g)).toEqual([{ graveyard: ['Jailer', 'Murder'] }, { battlefield: ['Captain 3/3'] }]);
    expectReplays(g);
  });
});

describe('the two-ability wording: "exile" on entering, "return the exiled card" on leaving', () => {
  it('the exiled card returns to its owner when the exiler leaves', () => {
    const g = table(CARDS, [['Ring', 'Naturalize'], ['Ogre', 'Relic']], records);
    g.put(1, 'Ogre', 'Relic').act({ kind: 'start' });
    cast(g, 'Ring'); settle(g, picking(g, 'Ogre'));
    expect(board(g)).toEqual([{ battlefield: ['Ring'], hand: ['Naturalize'] }, { battlefield: ['Relic'], exile: ['Ogre'] }]);
    cast(g, 'Naturalize', 0, [g.field('Ring')[0]]); settle(g);
    expect(board(g)).toEqual([{ graveyard: ['Naturalize', 'Ring'] }, { battlefield: ['Ogre 4/4', 'Relic'] }]);
    expect(notes(g)).not.toMatch(/by hand|can't check/);
    expectReplays(g);
  });

  it('the exiler destroyed in response to its enters ability: the leaves ability returns nothing, then the card is exiled for good', () => {
    const g = table(CARDS, [['Ring', 'Naturalize'], ['Ogre']], records);
    g.put(1, 'Ogre').act({ kind: 'start' });
    cast(g, 'Ring'); g.act({ kind: 'pass', seat: 0 }); g.act({ kind: 'pass', seat: 1 });
    if (g.snap.pending) g.act({ kind: 'answer', seat: 0, answer: [g.field('Ogre', 1)[0]] as never });
    expect(g.stackNames()).toEqual(['Ring']);
    cast(g, 'Naturalize', 0, [g.field('Ring')[0]]); settle(g);
    expect(board(g)).toEqual([{ graveyard: ['Naturalize', 'Ring'] }, { exile: ['Ogre'] }]);
    expectReplays(g);
  });

  it('the exiler flickered: the first card comes back and the new one stays exiled with the new object only', () => {
    const g = table(CARDS, [['Ring', 'Blink', 'Naturalize'], ['Ogre', 'Bear']], records);
    g.put(1, 'Ogre', 'Bear').act({ kind: 'start' });
    cast(g, 'Ring'); settle(g, picking(g, 'Ogre'));
    cast(g, 'Blink', 0, [g.field('Ring')[0]]);
    settle(g, picking(g, 'Bear'));
    expect(board(g)).toEqual([{ battlefield: ['Ring'], graveyard: ['Blink'], hand: ['Naturalize'] }, { battlefield: ['Ogre 4/4'], exile: ['Bear'] }]);
    cast(g, 'Naturalize', 0, [g.field('Ring')[0]]); settle(g);
    expect(board(g)).toEqual([{ graveyard: ['Blink', 'Naturalize', 'Ring'] }, { battlefield: ['Bear 2/2', 'Ogre 4/4'] }]);
    expectReplays(g);
  });
});
void offered; void where;

describe('"cards exiled with this" (607.2a)', () => {
  const MORE: Record<string, CardSpec> = {
    Vault: ['Artifact', '', undefined, 2], Purge: ['Sorcery', ''], Rebirth: ['Sorcery', ''], Ghost: ['Creature — Spirit', '', ['2', '2'], 3],
  };
  const more: Record<string, CardBehaviour> = {
    // "{T}: Exile the top card of your library." / "Sacrifice this: put all cards exiled with this into their owners' hands."
    // "At the beginning of your end step, if there are two or more cards exiled with this, you gain 5 life."
    Vault: rec('Vault', [
      { kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'exile', what: { quantifier: 'each', noun: 'card', zone: 'library', position: 'top', controller: 'you' } }], isManaAbility: false },
      { kind: 'activated', costs: [{ kind: 'sacrifice', what: { quantifier: 'this' } }], effects: [{ kind: 'move', what: { quantifier: 'each', noun: 'card', exiledWith: 'this' }, from: 'exile', to: 'hand' }], isManaAbility: false },
      { kind: 'triggered', event: { on: 'step', step: 'end', whose: 'your' }, condition: { kind: 'compare', left: { countOf: { quantifier: 'each', noun: 'card', zone: 'exile', exiledWith: 'this' } }, op: '>=', right: 2 }, effects: [{ kind: 'gain_life', who: 'you', amount: 5 }] },
    ]),
    // "Exile all creature cards from all graveyards, then each player sacrifices all creatures, then the cards exiled this way return."
    Rebirth: spell('Rebirth', [
      { kind: 'exile', what: { quantifier: 'each', types: ['creature'], noun: 'card', zone: 'graveyard' } },
      { kind: 'sacrifice', who: 'each_player', what: { quantifier: 'each', types: ['creature'] } },
      { kind: 'move', what: { quantifier: 'each', noun: 'card', zone: 'exile', exiledWith: 'this' }, from: 'exile', to: 'battlefield', underControlOf: 'its_owner' },
    ]),
    Purge: spell('Purge', [{ kind: 'exile', what: { quantifier: 'target', types: ['creature'] } }]),
    // "When this leaves the battlefield, create an X/X token, where X is the exiled card's mana value." (after exiling on entering)
    Ghost: rec('Ghost', [
      etb([{ kind: 'exile', what: { quantifier: 'target', noun: 'permanent', notTypes: ['land'], controller: 'opponent' } }]),
      { kind: 'triggered', event: { on: 'leaves', what: { quantifier: 'this' } }, effects: [{ kind: 'create_token', who: 'each_opponent', amount: 1, token: { name: 'Illusion', power: 'X', toughness: 'X', sizeAmount: { stat: 'mana_value', of: { quantifier: 'that', noun: 'card', exiledWith: 'this' } }, types: ['creature', 'Illusion'] } }] },
    ]),
  };

  it('only the cards that permanent exiled count and return: others in exile are left alone', () => {
    const g = table({ ...CARDS, ...MORE }, [['Vault', 'Purge', 'Bear']], { ...records, ...more });
    g.put(0, 'Vault', 'Bear').act({ kind: 'start' });
    const vault = g.field('Vault')[0];
    cast(g, 'Purge', 0, [g.field('Bear')[0]]); settle(g);
    g.act({ kind: 'activate', seat: 0, iid: vault, index: 0, pay: { self: true } }); settle(g);
    setup(g, { type: 'tap', seat: 0, iids: [vault], tapped: false });
    g.act({ kind: 'activate', seat: 0, iid: vault, index: 0, pay: { self: true } }); settle(g);
    expect(board(g)[0].exile).toEqual(['Bear', 'Forest', 'Forest']);
    // Two cards exiled with the Vault (the Bear isn't one): its end step ability sees exactly two.
    toStep(g, 'end'); settle(g);
    expect(life(g)).toEqual([45]);
    toTurn(g, 0);
    const handBefore = g.t.players[0].zones.hand.length;
    g.act({ kind: 'activate', seat: 0, iid: g.field('Vault')[0], index: 1, pay: { self: true } }); settle(g);
    expect(board(g)[0]).toMatchObject({ graveyard: ['Purge', 'Vault'], exile: ['Bear'] });
    expect(g.t.players[0].zones.hand.length).toBe(handBefore + 2);
    expect(notes(g)).not.toMatch(/can't check|by hand/);
    expectReplays(g);
  });

  it('a spell\'s "cards exiled this way": the creature cards it exiled return, a card that was already in exile stays there', () => {
    const g = table({ ...CARDS, ...MORE }, [['Rebirth', 'Purge', 'Bear', 'Ogre'], ['Greeter', 'Bear']], { ...records, ...more });
    g.put(0, 'Bear', 'Ogre').put(1, 'Greeter', 'Bear').act({ kind: 'start' });
    // Seat 0's Bear is exiled (stays out); the Ogre and seat 1's Greeter die (they'll come back).
    cast(g, 'Purge', 0, [g.field('Bear')[0]]); settle(g);
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.field('Ogre')[0]], to: 'graveyard' }, { type: 'move', seat: 1, iids: [g.field('Greeter', 1)[0]], to: 'graveyard' }] }); settle(g);
    cast(g, 'Rebirth'); settle(g);
    expect(board(g)).toEqual([{ battlefield: ['Ogre 4/4'], graveyard: ['Purge', 'Rebirth'], exile: ['Bear'] }, { battlefield: ['Greeter 1/1'], graveyard: ['Bear'] }]);
    // The Greeter entered: its ability triggered for its owner.
    expect(life(g)).toEqual([40, 41]);
    expectReplays(g);
  });

  it('"the exiled card\'s mana value" when the exiler leaves: the card it exiled, not the exiler', () => {
    const g = table({ ...CARDS, ...MORE }, [['Ghost', 'Murder'], ['Ogre']], { ...records, ...more });
    g.put(1, 'Ogre').act({ kind: 'start' });
    cast(g, 'Ghost'); settle(g, picking(g, 'Ogre'));
    cast(g, 'Murder', 0, [g.field('Ghost')[0]]); settle(g);
    // The Ogre (mana value 4) stays exiled for good; its owner gets a 4/4.
    expect(board(g)).toEqual([{ graveyard: ['Ghost', 'Murder'] }, { battlefield: ['Illusion 4/4 token'], exile: ['Ogre'] }]);
    expectReplays(g);
  });
});

describe('more "until this leaves" shapes', () => {
  const MORE: Record<string, CardSpec> = { Captor: ['Creature — Pirate', '', ['2', '3'], 4], Grasp: ['Enchantment', '', undefined, 3], Shimmer: ['Instant', ''] };
  const more: Record<string, CardBehaviour> = {
    // "When this enters, exile another target creature until this leaves the battlefield. You may cast that card for as long as it remains exiled."
    Captor: rec('Captor', [etb([{ kind: 'exile', what: { quantifier: 'another_target', types: ['creature'] }, until: 'source_leaves' }, { kind: 'may_play', who: 'you', what: { quantifier: 'that' }, mode: 'cast', until: 'permanent' }])]),
    // "When this enters, for each opponent, exile up to one target nonland permanent that player controls until this leaves the battlefield."
    Grasp: rec('Grasp', [etb([{ kind: 'for_each', of: 'each_opponent', effects: [{ kind: 'exile', what: { quantifier: 'up_to_target', count: 1, noun: 'permanent', notTypes: ['land'], controller: 'that_player' }, until: 'source_leaves' }] }])]),
    // "Exile two target creatures you control, then return those cards to the battlefield under your control."
    Shimmer: spell('Shimmer', [{ kind: 'exile', what: { quantifier: 'target', count: 2, types: ['creature'], controller: 'you' } }, { kind: 'move', what: { quantifier: 'that' }, from: 'exile', to: 'battlefield', underControlOf: 'you' }]),
  };

  it('"you may cast that card for as long as it remains exiled": the captor\'s controller casts it and keeps it when the captor leaves', () => {
    const g = table({ ...CARDS, ...MORE }, [['Captor', 'Murder'], ['Ogre']], { ...records, ...more });
    g.put(1, 'Ogre').act({ kind: 'start' });
    const ogre = g.field('Ogre', 1)[0];
    cast(g, 'Captor'); settle(g, picking(g, 'Ogre'));
    expect(board(g)).toEqual([{ battlefield: ['Captor 2/3'], hand: ['Murder'] }, { exile: ['Ogre'] }]);
    // Its owner can't cast it from exile; the captor's controller can.
    expect(g.refusal({ kind: 'cast', seat: 1, iid: ogre, pay: { self: true } })).toBeTruthy();
    g.act({ kind: 'cast', seat: 0, iid: ogre, pay: { self: true } }); settle(g);
    expect(board(g)).toEqual([{ battlefield: ['Captor 2/3', 'Ogre 4/4 owner:1'], hand: ['Murder'] }, {}]);
    cast(g, 'Murder', 0, [g.field('Captor')[0]]); settle(g);
    // It isn't in exile any more: nothing "returns"; it stays where it is, under the caster's control.
    expect(board(g)).toEqual([{ battlefield: ['Ogre 4/4 owner:1'], graveyard: ['Captor', 'Murder'] }, {}]);
    expectReplays(g);
  });

  it('not cast: it returns to its owner when the captor leaves', () => {
    const g = table({ ...CARDS, ...MORE }, [['Captor', 'Murder'], ['Ogre']], { ...records, ...more });
    g.put(1, 'Ogre').act({ kind: 'start' });
    cast(g, 'Captor'); settle(g, picking(g, 'Ogre'));
    cast(g, 'Murder', 0, [g.field('Captor')[0]]); settle(g);
    expect(board(g)).toEqual([{ graveyard: ['Captor', 'Murder'] }, { battlefield: ['Ogre 4/4'] }]);
    // The permission ended with the exile: the old controller can't cast it from the battlefield or anywhere.
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.field('Ogre', 1)[0], pay: { self: true } })).toBeTruthy();
    expectReplays(g);
  });

  it('"for each opponent, exile up to one target permanent that player controls": one from each, all chosen as it goes on the stack; they all return', () => {
    const g = table({ ...CARDS, ...MORE }, [['Grasp', 'Naturalize', 'Bear'], ['Ogre', 'Elf'], ['Relic'], []], { ...records, ...more });
    g.put(0, 'Bear').put(1, 'Ogre', 'Elf').put(2, 'Relic').act({ kind: 'start' });
    const [ogre, elf, relic] = [g.field('Ogre', 1)[0], g.field('Elf', 1)[0], g.field('Relic', 2)[0]];
    cast(g, 'Grasp'); g.act({ kind: 'pass', seat: 0 }); g.act({ kind: 'pass', seat: 1 }); g.act({ kind: 'pass', seat: 2 }); g.act({ kind: 'pass', seat: 3 });
    // The targets are asked once, among the opponents' nonland permanents (not our own Bear).
    expect(g.question).toMatchObject({ kind: 'choose_objects', min: 0 });
    expect(offered(g).sort()).toEqual([ogre, elf, relic].sort());
    // Two of seat 1's can't both be picked ("up to one … that player controls"): refused, then one from each.
    expect(g.refusal({ kind: 'answer', seat: 0, answer: [ogre, elf, relic] as never })).toMatch(/at most one for each player/);
    g.act({ kind: 'answer', seat: 0, answer: [ogre, relic] as never }); settle(g);
    expect(board(g)).toEqual([{ battlefield: ['Bear 2/2', 'Grasp'], hand: ['Naturalize'] }, { battlefield: ['Elf 1/1'], exile: ['Ogre'] }, { exile: ['Relic'] }, {}]);
    cast(g, 'Naturalize', 0, [g.field('Grasp')[0]]); settle(g);
    expect(board(g)).toEqual([{ battlefield: ['Bear 2/2'], graveyard: ['Grasp', 'Naturalize'] }, { battlefield: ['Elf 1/1', 'Ogre 4/4'] }, { battlefield: ['Relic'] }, {}]);
    expect(notes(g)).not.toMatch(/by hand/);
    expectReplays(g);
  });

  it('"exile two target creatures you control, then return those cards": both come back', () => {
    const g = table({ ...CARDS, ...MORE }, [['Shimmer', 'Greeter', 'Bear']], { ...records, ...more });
    g.put(0, 'Greeter', 'Bear').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Shimmer'), pay: { self: true } });
    g.act({ kind: 'answer', seat: 0, answer: [g.field('Greeter')[0], g.field('Bear')[0]] as never }); settle(g);
    expect(board(g)).toEqual([{ battlefield: ['Bear 2/2', 'Greeter 1/1'], graveyard: ['Shimmer'] }]);
    expect(life(g)).toEqual([41]);
    expectReplays(g);
  });
});

describe('hideaway (702.75) and a flicker', () => {
  const MORE: Record<string, CardSpec> = { Cache: ['Artifact', '', undefined, 2], Blink: ['Instant', ''], A: ['Artifact', '', undefined, 1], B: ['Artifact', '', undefined, 1] };
  const more: Record<string, CardBehaviour> = {
    // "Hideaway 2" / "{T}: You may play the exiled card without paying its mana cost."
    Cache: rec('Cache', [{ kind: 'keyword', name: 'hideaway', param: '2' }, { kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'cast_free', who: 'you', what: { quantifier: 'that', noun: 'card', zone: 'exile', exiledWith: 'this' }, mode: 'play', optional: true }], isManaAbility: false }]),
    Blink: spell('Blink', [{ kind: 'exile', what: { quantifier: 'target', noun: 'permanent', controller: 'you' } }, { kind: 'move', what: { quantifier: 'that' }, from: 'exile', to: 'battlefield', underControlOf: 'you' }]),
  };

  it('the flickered permanent is a new object: it hides a new card, and the first one stays exiled face down for good', () => {
    const g = table({ ...CARDS, ...MORE }, [['Cache', 'Blink', 'A', 'B', 'Bear', 'Ogre']], { ...records, ...more });
    for (const n of ['Ogre', 'Bear', 'B', 'A']) setup(g, { type: 'move', seat: 0, iids: [g.hand(n)], to: 'library', where: 'top' });
    g.act({ kind: 'start' });
    cast(g, 'Cache'); settle(g, picking(g, 'A'));
    const cache = g.field('Cache')[0];
    const first = g.t.players[0].zones.exile[0];
    expect(g.t.cards[first]).toMatchObject({ faceDown: true });
    expect(g.snap.overlay.hidden?.[cache]).toBe(first);
    cast(g, 'Blink', 0, [cache]); settle(g, picking(g, 'Ogre'));
    const second = g.t.players[0].zones.exile.find((x) => x !== first)!;
    expect(g.snap.overlay.hidden?.[cache]).toBe(second);
    expect(g.t.players[0].zones.exile.length).toBe(2);
    // Its ability plays the card the NEW object hid.
    const idx = g.behaviours.Cache!.faces[0].abilities.findIndex((a) => a.kind === 'activated');
    g.act({ kind: 'activate', seat: 0, iid: cache, index: idx, pay: { self: true } }); settle(g);
    expect(board(g)[0].battlefield).toEqual(['Cache T hideaway', 'Ogre 4/4']);
    expect(g.t.players[0].zones.exile).toEqual([first]);
    expect(g.t.cards[first].faceDown).toBe(true);
    expectReplays(g);
  });
});

describe('exiling a spell, and casting it when the exiler leaves', () => {
  const MORE: Record<string, CardSpec> = { Queller: ['Creature — Spirit', '', ['2', '3'], 3], Rite: ['Sorcery', '', undefined, 2] };
  const more: Record<string, CardBehaviour> = {
    // Flash. "When this enters, exile target spell." / "When this leaves the battlefield, the exiled card's owner may cast it without paying its mana cost."
    Queller: rec('Queller', [{ kind: 'keyword', name: 'flash' },
      etb([{ kind: 'exile', what: { quantifier: 'target', noun: 'spell' } }]),
      { kind: 'triggered', event: { on: 'leaves', what: { quantifier: 'this' } }, effects: [{ kind: 'cast_free', who: 'its_owner', what: { quantifier: 'that', noun: 'card', zone: 'exile', exiledWith: 'this' }, mode: 'cast', optional: true }] }]),
    Rite: spell('Rite', [{ kind: 'gain_life', who: 'you', amount: 3 }]),
  };

  it('the spell leaves the stack for exile (it never resolves); when the exiler dies its owner may cast it for free', () => {
    const g = table({ ...CARDS, ...MORE }, [['Rite', 'Murder'], ['Queller']], { ...records, ...more });
    g.act({ kind: 'start' });
    cast(g, 'Rite');
    g.act({ kind: 'pass', seat: 0 });
    cast(g, 'Queller', 1);
    settle(g, (q) => (q.kind === 'choose_objects' ? q.among.slice(0, 1) : true));
    expect(board(g)).toEqual([{ exile: ['Rite'], hand: ['Murder'] }, { battlefield: ['Queller 2/3 flash'] }]);
    expect(life(g)).toEqual([40, 40]);
    const asked: string[] = [];
    cast(g, 'Murder', 0, [g.field('Queller', 1)[0]]);
    settle(g, (q) => { if (q.kind === 'may') asked.push(`${q.seat}:${q.text}`); return true; });
    // The spell's OWNER (seat 0) is asked, casts it, and it resolves this time.
    expect(asked.length).toBe(1);
    expect(asked[0]).toMatch(/^0:.*without paying/);
    expect(board(g)).toEqual([{ graveyard: ['Murder', 'Rite'] }, { graveyard: ['Queller'] }]);
    expect(life(g)).toEqual([43, 40]);
    expectReplays(g);
  });
});
