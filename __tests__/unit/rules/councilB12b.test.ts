/**
 * Rules council, block B12b (CR 701.40–701.68 keyword actions: manifest, exert, explore, amass,
 * connive, manifest dread, cloak, airbend …): each finding the review agreed with, pinned on the
 * phone path with made-up cards.
 */
import type { Ability, Effect, ObjectSpec } from '@/rules/behaviour/types';
import { cast, type CardSpec, chars, kw, type LiveTable, nameOf, names, notes, offered, picking, type Q, rec, settle, setup, spell, table, toTurn } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Arena: ['Land', ''],
  Stone: ['Artifact', '', undefined, 2],
  Statue: ['Artifact', "Statue doesn't untap during your untap step.", undefined, 2],
  Altar: ['Artifact', '', undefined, 2],
  Lantern: ['Artifact', '', undefined, 2],
  Veil: ['Sorcery', '', undefined, 1],
  Unmask: ['Sorcery', '', undefined, 1],
  Nightmare: ['Sorcery', '', undefined, 3],
  Impostor: ['Creature — Nightmare', '', ['3', '2'], 3],
  Monk: ['Creature — Monk', '', ['2', '2'], 3],
  Hydra: ['Creature — Hydra', '', ['3', '3'], 1, '{G}'],
  Raider: ['Creature — Pirate', '', ['3', '3'], 3],
  Horde: ['Sorcery', '', undefined, 3],
  Scheme: ['Sorcery', '', undefined, 1],
  Idle: ['Sorcery', '', undefined, 1],
  Survey: ['Sorcery', '', undefined, 2],
  Dread: ['Sorcery', '', undefined, 2],
  Watcher: ['Enchantment', '', undefined, 2],
};
const gain = (n: number): Effect => ({ kind: 'gain_life', who: 'you', amount: n });
const you: ObjectSpec = { quantifier: 'a', types: ['creature'], controller: 'you' };
const RECORDS = {
  // "Exile a creature you control: you gain 1 life."
  Altar: rec('Altar', [{ kind: 'activated', isManaAbility: false, costs: [{ kind: 'exile', what: you }], effects: [gain(1)] } as Ability]),
  // "{T}: reveal target face-down permanent."
  Lantern: rec('Lantern', [{ kind: 'activated', isManaAbility: false, costs: [{ kind: 'tap' }], effects: [{ kind: 'reveal', who: 'you', what: { quantifier: 'target', noun: 'permanent', is: ['face_down'] } }] } as Ability]),
  Veil: spell('Veil', [{ kind: 'keyword_action', name: 'manifest', who: 'you', rule: '701.40' }]),
  Unmask: spell('Unmask', [{ kind: 'turn_face_up', what: { quantifier: 'target', types: ['creature'] } } as Effect]),
  // "Manifest dread twice, then put two +1/+1 counters on each creature manifested this way."
  Nightmare: spell('Nightmare', [{ kind: 'repeat', times: 2, effects: [{ kind: 'keyword_action', name: 'manifest dread', who: 'you', rule: '701.62' }] } as Effect, { kind: 'add_counters', what: { quantifier: 'that' }, counter: '+1/+1', amount: 2 }]),
  // Flash; "when this enters, counter target spell. Its controller manifests dread."
  Impostor: rec('Impostor', [kw('flash'), { kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects: [{ kind: 'counter_spell', what: { quantifier: 'target', noun: 'spell' } }, { kind: 'keyword_action', name: 'manifest dread', who: 'its_controller', rule: '701.62' }] } as Ability]),
  // Flash; "when this enters, airbend up to one other target creature or spell."
  Monk: rec('Monk', [kw('flash'), { kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects: [{ kind: 'keyword_action', name: 'airbend', rule: '701.65', what: { quantifier: 'up_to_target', count: 1, notThis: true, anyOf: [{ quantifier: 'up_to_target', types: ['creature'] }, { quantifier: 'up_to_target', noun: 'spell' }] } }] } as Ability]),
  Hydra: rec('Hydra', [kw('megamorph', '{4}')]),
  // "Whenever this attacks, gain control of a creature of your choice the defending player controls until end of turn. Tap it."
  Raider: rec('Raider', [{ kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'this' } }, effects: [{ kind: 'gain_control', what: { quantifier: 'chosen', types: ['creature'], controller: 'defending_player' }, duration: 'end_of_turn' }, { kind: 'tap', what: { quantifier: 'that' } }] } as Ability]),
  Horde: spell('Horde', [{ kind: 'keyword_action', name: 'amass', param: 'Orcs', amount: 2, who: 'you', rule: '701.47' }, { kind: 'keyword_action', name: 'amass', param: 'Orcs', amount: 1, who: 'you', rule: '701.47' }]),
  Scheme: spell('Scheme', [{ kind: 'keyword_action', name: 'connive', what: { quantifier: 'target', types: ['creature'], controller: 'you' }, rule: '701.50' }]),
  Idle: spell('Idle', [{ kind: 'keyword_action', name: 'connive', amount: 0, what: { quantifier: 'target', types: ['creature'], controller: 'you' }, rule: '701.50' }]),
  Survey: spell('Survey', [{ kind: 'keyword_action', name: 'explore', what: { quantifier: 'each', types: ['creature'], controller: 'you' }, rule: '701.44' }]),
  Dread: spell('Dread', [{ kind: 'keyword_action', name: 'manifest dread', who: 'you', rule: '701.62' }]),
  // "Whenever you manifest dread, you gain 1 life."
  Watcher: rec('Watcher', [{ kind: 'triggered', event: { on: 'keyword_action', name: 'manifest dread', who: 'you' }, effects: [gain(1)] } as Ability]),
};
/** Put these cards of a seat's hand on top of their library, the first on top. */
const onTop = (g: LiveTable, seat: number, ...top: string[]) => { for (const n of [...top].reverse()) setup(g, { type: 'move', seat, iids: [g.hand(n, seat)], to: 'library', where: 'top' }); };
const faceDown = (g: LiveTable, seat = 0) => g.t.players.flatMap((p) => p.zones.battlefield).filter((i) => g.t.cards[i].faceDown && g.t.cards[i].controller === seat);
const real = (g: LiveTable, iid: string) => g.t.defs[g.t.cards[iid].defId].name;
const counters = (g: LiveTable, iid: string) => g.t.cards[iid].counters['+1/+1'] ?? 0;
const toQuestion = (g: LiveTable) => { for (let i = 0; i < 12 && !g.snap.pending && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); return g; };
const answer = (g: LiveTable, a: unknown) => g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: a as never });
// "{T}, Exert this: you gain 1 life."
const ARENA = rec('Arena', [{ kind: 'activated', isManaAbility: false, costs: [{ kind: 'tap' }, { kind: 'keyword', name: 'exert' }], effects: [gain(1)] } as Ability]);
const tapped = (g: LiveTable, iid: string) => g.t.cards[iid].tapped;
const tap = (g: LiveTable, ...iids: string[]) => setup(g, { type: 'tap', seat: 0, iids, tapped: true });
const give = (g: LiveTable, iid: string, controller: number) => setup(g, { type: 'control', seat: controller, iid, controller } as never);

describe('B12b-01: the untap step untaps what the active player CONTROLS (502.3)', () => {
  it('a permanent another player took stays tapped in its owner\'s untap step and untaps in its controller\'s', () => {
    const g = table(CARDS, [['Bear', 'Elf'], ['Ogre']]);
    g.put(0, 'Bear', 'Elf').put(1, 'Ogre');
    g.act({ kind: 'start' });
    const [bear] = g.field('Bear'), [elf] = g.field('Elf'), [ogre] = g.field('Ogre', 1);
    toTurn(g, 1);
    give(g, bear, 1);
    tap(g, bear, elf, ogre);
    toTurn(g, 0);
    // The owner's untap step: their own Elf untaps, the Bear the other player controls does not.
    expect([tapped(g, bear), tapped(g, elf), tapped(g, ogre)]).toEqual([true, false, true]);
    toTurn(g, 1);
    expect([tapped(g, bear), tapped(g, ogre)]).toEqual([false, false]);
    expect(g.replayed()).toEqual(g.t);
  });

  it('with a "doesn\'t untap" card in play the same holds, and that card stays tapped for whoever controls it', () => {
    const g = table(CARDS, [['Bear', 'Statue'], ['Ogre']]);
    g.put(0, 'Bear', 'Statue').put(1, 'Ogre');
    g.act({ kind: 'start' });
    const [bear] = g.field('Bear'), [statue] = g.field('Statue'), [ogre] = g.field('Ogre', 1);
    toTurn(g, 1);
    give(g, bear, 1);
    tap(g, bear, statue, ogre);
    toTurn(g, 0);
    expect([tapped(g, bear), tapped(g, statue), tapped(g, ogre)]).toEqual([true, true, true]);
    toTurn(g, 1);
    expect([tapped(g, bear), tapped(g, statue), tapped(g, ogre)]).toEqual([false, true, false]);
  });

  it('a phased-out permanent is left alone by the untap of the table without the engine\'s list', () => {
    const g = table(CARDS, [['Bear'], ['Ogre']]);
    g.put(0, 'Bear').put(1, 'Ogre');
    g.act({ kind: 'start' });
    const [bear] = g.field('Bear');
    tap(g, bear);
    setup(g, { type: 'phase', seat: 0, iids: [bear], out: true } as never);
    setup(g, { type: 'untap_all', seat: 0 } as never);
    expect(tapped(g, bear)).toBe(true);
  });
});

describe('B12b-07: exert is about the exerting player\'s next untap step (701.43a)', () => {
  it('exerted by one player, controlled by another by then: it untaps in the new controller\'s untap step, and the note ends in the exerting player\'s', () => {
    const g = table(CARDS, [['Arena'], ['Ogre']], { Arena: ARENA });
    g.put(0, 'Arena').put(1, 'Ogre');
    g.act({ kind: 'start' });
    const [arena] = g.field('Arena');
    g.act({ kind: 'activate', seat: 0, iid: arena, index: 0 });
    settle(g);
    expect(g.t.cards[arena].chosen).toMatchObject({ exerted: '1', exertedBy: '0' });
    give(g, arena, 1);
    toTurn(g, 1);
    // The new controller's untap step is not the one the exerting player chose: it untaps.
    expect(tapped(g, arena)).toBe(false);
    expect(notes(g)).not.toMatch(/exerted/);
    tap(g, arena);
    toTurn(g, 0);
    // The exerting player's untap step: the note comes off; the permanent isn't theirs to untap.
    expect(g.t.cards[arena].chosen).toBeUndefined();
    expect(tapped(g, arena)).toBe(true);
    toTurn(g, 1);
    expect(tapped(g, arena)).toBe(false);
    expect(g.replayed()).toEqual(g.t);
  });

  it('still its exerting controller\'s: it stays tapped through their next untap step, once', () => {
    const g = table(CARDS, [['Arena'], ['Ogre']], { Arena: ARENA });
    g.put(0, 'Arena').put(1, 'Ogre');
    g.act({ kind: 'start' });
    const [arena] = g.field('Arena');
    g.act({ kind: 'activate', seat: 0, iid: arena, index: 0 });
    settle(g);
    toTurn(g, 1);
    toTurn(g, 0);
    expect(tapped(g, arena)).toBe(true);
    expect(g.t.cards[arena].chosen).toBeUndefined();
    toTurn(g, 1);
    toTurn(g, 0);
    expect(tapped(g, arena)).toBe(false);
  });
});

describe('B12b-04: a cost is paid with what it names (118.3)', () => {
  it('"exile a creature you control" takes a creature from the battlefield, never a card from the graveyard', () => {
    const g = table(CARDS, [['Altar', 'Bear', 'Ogre']], RECORDS);
    g.put(0, 'Altar', 'Bear');
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Ogre')], to: 'graveyard' });
    g.act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Altar')[0], index: 0 });
    settle(g);
    expect(names(g, 'exile')).toEqual(['Bear']);
    expect(names(g, 'graveyard')).toEqual(['Ogre']);
    expect(g.t.players[0].life).toBe(41);
    // With no creature left on the battlefield the cost can't be paid: the card in the graveyard is no help.
    expect(g.refusal({ kind: 'activate', seat: 0, iid: g.field('Altar')[0], index: 0 })).toMatch(/nothing to exile/);
  });

  it('with two creatures the player is asked which one', () => {
    const g = table(CARDS, [['Altar', 'Bear', 'Elf']], RECORDS);
    g.put(0, 'Altar', 'Bear', 'Elf');
    g.act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Altar')[0], index: 0 });
    expect(offered(g).map((i) => nameOf(g, i)).sort()).toEqual(['Bear', 'Elf']);
    settle(g, picking(g, 'Elf'));
    expect(names(g, 'exile')).toEqual(['Elf']);
  });
});

describe('B12b-02, B12b-09: a manifested instant or sorcery card (701.40g, 701.58g, 701.20a)', () => {
  const manifested = (top: string) => {
    const g = table(CARDS, [['Veil', 'Unmask', top, 'Lantern'], ['Elf']], RECORDS);
    g.put(0, 'Lantern');
    onTop(g, 0, top);
    g.act({ kind: 'start' });
    cast(g, 'Veil');
    settle(g);
    return g;
  };

  it('an effect that would turn it face up reveals it and leaves it face down', () => {
    const g = manifested('Shock');
    const [fd] = faceDown(g);
    expect(real(g, fd)).toBe('Shock');
    cast(g, 'Unmask', 0, [fd]);
    settle(g);
    expect(g.t.cards[fd].faceDown).toBe(true);
    expect(chars(g, fd)).toMatchObject({ power: 2, toughness: 2 });
    expect(notes(g)).toMatch(/face-down card is revealed: Shock.*stays face down \(701\.40g\)/);
    expect(g.replayed()).toEqual(g.t);
  });

  it('a creature card is turned face up by the same effect', () => {
    const g = manifested('Ogre');
    const [fd] = faceDown(g);
    cast(g, 'Unmask', 0, [fd]);
    settle(g);
    expect(g.t.cards[fd].faceDown).toBeFalsy();
    expect(chars(g, fd)).toMatchObject({ name: 'Ogre', power: 4 });
  });

  it('"reveal target face-down permanent": everyone is told what it is, and it stays face down', () => {
    const g = manifested('Shock');
    const [fd] = faceDown(g);
    g.act({ kind: 'activate', seat: 0, iid: g.field('Lantern')[0], index: 0 });
    answer(g, [fd]);
    settle(g);
    expect(notes(g)).toMatch(/face-down permanent: it is Shock \(revealed/);
    expect(g.t.cards[fd].faceDown).toBe(true);
  });
});

describe('B12b-05: "the creatures manifested this way" (701.62a, 701.40e)', () => {
  it('manifest dread twice, then counters on each of the two creatures made', () => {
    const g = table(CARDS, [['Nightmare', 'Bear', 'Shock', 'Ogre', 'Elf']], RECORDS);
    onTop(g, 0, 'Bear', 'Shock', 'Ogre', 'Elf');
    g.act({ kind: 'start' });
    cast(g, 'Nightmare');
    settle(g, picking(g, 'Bear', 'Ogre'));
    const fd = faceDown(g);
    expect(fd.map((i) => real(g, i)).sort()).toEqual(['Bear', 'Ogre']);
    expect(fd.map((i) => counters(g, i))).toEqual([2, 2]);
    expect(fd.map((i) => chars(g, i)!.power)).toEqual([4, 4]);
    expect(names(g, 'graveyard').sort()).toEqual(['Elf', 'Nightmare', 'Shock']);
    expect(g.replayed()).toEqual(g.t);
  });
});

describe('B12b-15: "counter target spell. Its controller …" on an enters trigger (608.2c)', () => {
  it('the countered spell\'s controller manifests dread, from their library, by their choice', () => {
    const g = table(CARDS, [['Impostor'], ['Ogre', 'Relic', 'Bear', 'Elf']], RECORDS);
    onTop(g, 1, 'Relic', 'Bear', 'Elf'); // (the Relic is drawn for their turn)
    g.act({ kind: 'start' });
    toTurn(g, 1);
    cast(g, 'Ogre', 1);
    g.act({ kind: 'pass', seat: 1 });
    cast(g, 'Impostor');
    toQuestion(g);
    // (The only spell on the stack: the target may be settled without a question.)
    if (g.question?.seat === 0) { answer(g, offered(g).slice(0, 1)); toQuestion(g); }
    // The player who cast the countered spell looks at their own top two and chooses.
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 1 });
    settle(g, picking(g, 'Bear'));
    expect(faceDown(g, 1).map((i) => real(g, i))).toEqual(['Bear']);
    expect(faceDown(g, 0)).toEqual([]);
    expect(names(g, 'graveyard', 1).sort()).toEqual(['Elf', 'Ogre']);
  });
});

describe('B12b-03: "target creature or spell" (115.1, 701.65a)', () => {
  it('only creatures are offered among the permanents: no land, no artifact, not itself', () => {
    const g = table(CARDS, [['Monk', 'Bear', 'Relic', 'Forest'], ['Ogre', 'Relic']], RECORDS);
    g.put(0, 'Bear', 'Relic', 'Forest').put(1, 'Ogre', 'Relic');
    g.act({ kind: 'start' });
    cast(g, 'Monk');
    toQuestion(g);
    expect(offered(g).map((i) => nameOf(g, i)).sort()).toEqual(['Bear', 'Ogre']);
    answer(g, [g.field('Ogre', 1)[0]]);
    settle(g);
    expect(names(g, 'exile', 1)).toEqual(['Ogre']);
  });

  it('a spell on the stack is offered too; airbending it exiles it, and its owner may cast it for {2}', () => {
    const g = table(CARDS, [['Monk'], ['Wrath', 'Ogre']], RECORDS);
    g.put(1, 'Ogre');
    g.act({ kind: 'start' });
    toTurn(g, 1);
    cast(g, 'Wrath', 1);
    const wrath = g.snap.stack.items[0].id;
    g.act({ kind: 'pass', seat: 1 });
    cast(g, 'Monk');
    toQuestion(g);
    expect(offered(g)).toContain(wrath);
    expect(offered(g)).toContain(g.field('Ogre', 1)[0]);
    answer(g, [wrath]);
    settle(g);
    expect(names(g, 'exile', 1)).toEqual(['Wrath']);
    expect(names(g, 'battlefield', 1)).toContain('Ogre');
    expect(g.field('Monk')).toHaveLength(1);
    expect(notes(g)).not.toMatch(/by hand/);
    expect(JSON.stringify(g.snap.overlay)).toMatch(/"cost":"\{2\}"/);
    expect(g.replayed()).toEqual(g.t);
  });
});

describe('B12b-06: a manifested card with morph or disguise: either cost (701.40c-d)', () => {
  const manifestedHydra = () => {
    const g = table(CARDS, [['Veil', 'Hydra']], RECORDS);
    onTop(g, 0, 'Hydra');
    g.act({ kind: 'start' });
    cast(g, 'Veil');
    settle(g);
    const [fd] = faceDown(g);
    g.act({ kind: 'turn_face_up', seat: 0, iid: fd, pay: { self: true } });
    return { g, fd };
  };

  it('the player is asked which cost; the mana cost way gives no megamorph counter', () => {
    const { g, fd } = manifestedHydra();
    expect(g.question).toMatchObject({ kind: 'choose_option', seat: 0, options: ['Its megamorph cost {4}', 'Its mana cost {G}'] });
    // The question names nothing hidden.
    expect(g.question!.text).not.toMatch(/Hydra/);
    answer(g, 1);
    settle(g);
    expect(g.t.cards[fd].faceDown).toBeFalsy();
    expect(counters(g, fd)).toBe(0);
    expect(g.replayed()).toEqual(g.t);
  });

  it('the megamorph way puts its counter on', () => {
    const { g, fd } = manifestedHydra();
    answer(g, 0);
    settle(g);
    expect(g.t.cards[fd].faceDown).toBeFalsy();
    expect(counters(g, fd)).toBe(1);
  });
});

describe('B12b-08: "gain control of a creature of your choice. Tap it" (608.2c, 701.55a)', () => {
  it('the creature chosen as it resolves is the one tapped', () => {
    const g = table(CARDS, [['Raider'], ['Ogre', 'Elf']], RECORDS);
    g.put(0, 'Raider').put(1, 'Ogre', 'Elf');
    g.act({ kind: 'start' });
    const [ogre] = g.field('Ogre', 1), [elf] = g.field('Elf', 1);
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: g.field('Raider')[0], defender: 1 }] });
    settle(g, picking(g, 'Ogre'));
    expect(chars(g, ogre)!.controller).toBe(0);
    expect([tapped(g, ogre), !!tapped(g, elf)]).toEqual([true, false]);
  });
});

describe('B12b-10, B12b-11, B12b-12, B12b-14: amass, connive, explore, manifest dread', () => {
  it('B12b-10: a second amass in the same resolution finds the Army the first one made (701.47a)', () => {
    const g = table(CARDS, [['Horde']], RECORDS);
    g.act({ kind: 'start' });
    cast(g, 'Horde');
    settle(g);
    const armies = g.t.players[0].zones.battlefield.filter((i) => /Army/.test(chars(g, i)?.typeLine ?? ''));
    expect(armies).toHaveLength(1);
    expect(counters(g, armies[0])).toBe(3);
    expect(chars(g, armies[0])).toMatchObject({ power: 3, toughness: 3 });
  });

  it('B12b-11: the resolving spell is not a card to discard for its own connive (701.50a)', () => {
    const g = table(CARDS, [['Scheme', 'Elf', 'Bear']], RECORDS);
    g.put(0, 'Bear');
    g.act({ kind: 'start' });
    cast(g, 'Scheme', 0, [g.field('Bear')[0]]);
    toQuestion(g);
    expect(offered(g).map((i) => nameOf(g, i)).sort()).toEqual(['Elf', 'Forest']);
    settle(g, picking(g, 'Elf'));
    expect(counters(g, g.field('Bear')[0])).toBe(1);
    expect(names(g, 'graveyard').sort()).toEqual(['Elf', 'Scheme']);
  });

  it('B12b-11: conniving 0 does nothing and asks nothing (701.50e)', () => {
    const g = table(CARDS, [['Idle', 'Elf', 'Bear']], RECORDS);
    g.put(0, 'Bear');
    g.act({ kind: 'start' });
    cast(g, 'Idle', 0, [g.field('Bear')[0]]);
    const asked: Q[] = [];
    settle(g, (q) => { asked.push(q); return picking(g)(q); });
    expect(asked).toEqual([]);
    expect(names(g, 'hand')).toEqual(['Elf']);
  });

  it('B12b-12: several of your permanents explore: you choose which goes first (701.44d)', () => {
    const g = table(CARDS, [['Survey', 'Bear', 'Elf', 'Shock']], RECORDS, false);
    g.put(0, 'Bear', 'Elf');
    onTop(g, 0, 'Shock');
    g.act({ kind: 'start' });
    const [bear] = g.field('Bear'), [elf] = g.field('Elf');
    cast(g, 'Survey');
    toQuestion(g);
    expect(g.question).toMatchObject({ kind: 'order_items', seat: 0 });
    answer(g, [elf, bear]);
    settle(g);
    // The Elf went first: it met the nonland card (a counter, the card put into the graveyard); the Bear met the land under it.
    expect([counters(g, elf), counters(g, bear)]).toEqual([1, 0]);
    expect(names(g, 'hand')).toEqual(['Forest']);
  });

  it('B12b-14: manifest dread with an empty library still counts as done (701.62b)', () => {
    const g = table(CARDS, [['Dread', 'Watcher']], RECORDS);
    g.put(0, 'Watcher');
    setup(g, { type: 'move', seat: 0, iids: [...g.t.players[0].zones.library], to: 'exile' });
    g.act({ kind: 'start' });
    cast(g, 'Dread');
    settle(g);
    expect(faceDown(g)).toEqual([]);
    expect(g.t.players[0].life).toBe(41);
  });
});
