/**
 * Rules council, block B11a (707 copying, 708 face-down, 709 split cards and Rooms, 712 double-faced
 * cards): what the section check found, each pinned on the phone path with made-up cards.
 */
import { describe as logLine } from '@/game/describe';
import { behaviourFor } from '@/rules/engine/catalog';
import { cast, chars, commander, type CardSpec, life, names, notes, printed, rec, settle, setup, spell, table, toTurn, type LiveTable, type Q } from './liveZonesKit';

const first = (q: Q): unknown => (q.kind === 'choose_objects' ? q.among.slice(0, Math.max(1, q.min)) : q.kind === 'choose_modes' ? ['0'] : q.kind === 'order_items' ? q.items.map((i) => i.id) : q.kind === 'choose_option' ? 0 : true);
const face = (name: string, typeLine: string, more: object = {}) => ({ name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, ...more });
const sorted = (xs: string[] | undefined) => [...(xs ?? [])].sort().join('');

describe('709.3b / 709.4d: a split spell is only the half being cast; fused, it is both', () => {
  const CARDS: Record<string, CardSpec> = {
    'Rend // Mend': ['Instant // Instant', 'You gain 1 life.\nFuse\n//\nYou gain 1 life.\nFuse', undefined, 3, '{1}{R} // {W}'],
    Watcher: ['Enchantment', 'Whenever you cast a red spell, each opponent loses 2 life.\nWhenever you cast a white spell, each opponent loses 10 life.\nWhenever you cast a spell with mana value 3 or greater, each opponent loses 5 life.'],
  };
  const game = (half: 0 | 1 | 'fuse') => {
    const g = table(CARDS, [['Rend // Mend', 'Watcher'], []], {});
    printed(g, 'Rend // Mend', { colors: ['R', 'W'] });
    g.put(0, 'Watcher');
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Rend // Mend'), info: { half } as never, pay: { self: true } });
    settle(g, first);
    return g;
  };

  it('the red half is a red spell with its own mana value: only the red trigger', () => {
    expect(life(game(0))[1]).toBe(38);
  });
  it('the white half is a white spell: only the white trigger', () => {
    expect(life(game(1))[1]).toBe(30);
  });
  it('fused it is red and white with the combined mana value: all three, once each', () => {
    expect(life(game('fuse'))[1]).toBe(40 - 2 - 10 - 5);
  });
});

describe('709.5: a Room is only its unlocked doors', () => {
  const CARDS: Record<string, CardSpec> = {
    'Attic // Cellar': ['Enchantment — Room // Enchantment — Room', 'When you unlock this door, you gain 1 life.\n//\nWhen you unlock this door, you gain 1 life.', undefined, 6, '{1}{W} // {3}{U}'],
    Blink: ['Instant', 'Exile target permanent you control, then return it to the battlefield under its owner\'s control.'],
  };

  it('one door: that half\'s name, mana value and colour; both: both; neither: none', () => {
    const g = table(CARDS, [['Attic // Cellar', 'Blink']], {});
    printed(g, 'Attic // Cellar', { colors: ['W', 'U'] });
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Attic // Cellar'), info: { half: 0 } as never, pay: { self: true } });
    settle(g, first);
    const room = g.field('Attic // Cellar')[0];
    expect(chars(g, room)).toMatchObject({ name: 'Attic', manaValue: 2, colors: ['W'] });
    g.act({ kind: 'unlock', seat: 0, iid: room, door: 1, pay: { self: true } } as never);
    settle(g, first);
    expect(chars(g, room)).toMatchObject({ name: 'Attic // Cellar', manaValue: 6 });
    expect(sorted(chars(g, room)!.colors)).toBe('UW');
    cast(g, 'Blink', 0, [room]);
    settle(g, first);
    const back = g.field('Attic // Cellar')[0];
    expect(chars(g, back)).toMatchObject({ name: '', manaValue: 0, colors: [] });
    expect(chars(g, back)!.typeLine).toBe('Enchantment — Room');
  });
});

describe('712.6: a back face that is up has its own colours, a modal one its own mana value', () => {
  const CARDS: Record<string, CardSpec> = {
    Mimic: ['Creature — Shapeshifter', '', ['2', '2'], 3, '{2}{U}'],
    Idol: ['Creature — God', '', ['1', '4'], 3, '{1}{G}{G}'],
    Wolfman: ['Creature — Human', 'Daybound', ['2', '2'], 4, '{2}{R}{R}'],
    Warden: ['Legendary Creature — God', 'When this dies, return it to the battlefield tapped and transformed under its owner\'s control.', ['6', '6'], 6, '{4}{W}{W}'],
  };
  const dfc = (g: LiveTable) => {
    printed(g, 'Mimic', { colors: ['U'], faces: [face('Mimic', 'Creature — Shapeshifter', { manaCost: '{2}{U}', colors: ['U'] }), face('Mimic Shore', 'Land', { manaCost: '', colors: [] })] });
    printed(g, 'Idol', { colors: ['G'], faces: [face('Idol', 'Creature — God', { manaCost: '{1}{G}{G}', power: '1', toughness: '4' }), face('Rainbow Road', 'Legendary Enchantment', { manaCost: '{W}{U}{B}{R}{G}' })] });
    printed(g, 'Wolfman', { colors: ['R'], faces: [face('Wolfman', 'Creature — Human', { manaCost: '{2}{R}{R}', power: '2', toughness: '2', oracleText: 'Daybound' }), face('Wolfbeast', 'Creature — Wolf', { power: '5', toughness: '5', colors: ['R', 'G'], oracleText: 'Nightbound' })] });
    printed(g, 'Warden', { colors: ['W'], faces: [face('Warden', 'Legendary Creature — God', { manaCost: '{4}{W}{W}', power: '6', toughness: '6', oracleText: 'transformed' }), face('Temple', 'Land', { oracleText: 'transform' })] });
    return g;
  };

  it('a modal land face is colourless with mana value 0; a modal spell face has its own cost', () => {
    const g = dfc(table(CARDS, [['Mimic', 'Idol']], {}));
    g.put(0, 'Mimic', 'Idol');
    const [mimic, idol] = [g.field('Mimic')[0], g.field('Idol')[0]];
    setup(g, { type: 'transform', seat: 0, iid: mimic }, { type: 'transform', seat: 0, iid: idol });
    g.act({ kind: 'start' });
    expect(chars(g, mimic)).toMatchObject({ name: 'Mimic Shore', manaValue: 0, colors: [] });
    expect(chars(g, idol)).toMatchObject({ name: 'Rainbow Road', manaValue: 5 });
    expect(sorted(chars(g, idol)!.colors)).toBe('BGRUW');
  });

  it('a transforming back face: its own colours (indicator, or none for a land), the front\'s mana value', () => {
    const g = dfc(table(CARDS, [['Wolfman', 'Warden']], {}));
    g.put(0, 'Wolfman', 'Warden');
    const [wolf, warden] = [g.field('Wolfman')[0], g.field('Warden')[0]];
    setup(g, { type: 'transform', seat: 0, iid: wolf }, { type: 'transform', seat: 0, iid: warden });
    g.act({ kind: 'start' });
    expect(chars(g, wolf)).toMatchObject({ name: 'Wolfbeast', manaValue: 4 });
    expect(sorted(chars(g, wolf)!.colors)).toBe('GR');
    expect(chars(g, warden)).toMatchObject({ name: 'Temple', manaValue: 6, colors: [] });
  });
});

describe('707: copies of double-faced, face-down and Aura permanents', () => {
  const CARDS: Record<string, CardSpec> = {
    Shifter: ['Creature — Shapeshifter', 'You may have this creature enter as a copy of any creature on the battlefield.', ['0', '0'], 4, '{3}{U}'],
    Glass: ['Enchantment', 'You may have this enchantment enter as a copy of any enchantment on the battlefield.', undefined, 3, '{1}{U}{U}'],
    Morpher: ['Creature — Shapeshifter', '', ['1', '1'], 2],
    Wolfman: ['Creature — Human', 'Daybound', ['2', '2'], 4, '{2}{R}{R}'],
    Warden: ['Creature — God', 'When this creature dies, return it to the battlefield tapped and transformed under its owner\'s control.', ['6', '6'], 6, '{4}{W}{W}'],
    Wings: ['Enchantment — Aura', 'Enchant creature\nEnchanted creature gets +2/+2 and has flying.', undefined, 2],
    Hexer: ['Creature — Wizard', 'Hexproof', ['1', '1'], 1],
    Sneak: ['Creature — Rogue', 'Menace', ['3', '1'], 3, '{2}{B}'],
  };
  const dfc = (g: LiveTable) => {
    if (g.t.defs.Wolfman) printed(g, 'Wolfman', { colors: ['R'], faces: [face('Wolfman', 'Creature — Human', { manaCost: '{2}{R}{R}', power: '2', toughness: '2', oracleText: 'Daybound' }), face('Wolfbeast', 'Creature — Wolf', { power: '5', toughness: '5', colors: ['R', 'G'], oracleText: 'Trample\nNightbound' })] });
    if (g.t.defs.Warden) printed(g, 'Warden', { colors: ['W'], faces: [face('Warden', 'Creature — God', { manaCost: '{4}{W}{W}', power: '6', toughness: '6', oracleText: CARDS.Warden[1] }), face('Temple', 'Land', { oracleText: '(Transforms from Warden.)' })] });
    for (const n of ['Wolfman', 'Warden']) if (g.t.defs[n]) g.behaviours[n] = behaviourFor(g.t.defs[n], {});
    return g;
  };
  const MORPHER = { Morpher: rec('Morpher', [{ kind: 'activated', costs: [], isManaAbility: false, effects: [{ kind: 'becomes', what: { quantifier: 'this' }, copyOf: { quantifier: 'target', types: ['creature'] }, duration: 'end_of_turn' }] } as never]) };
  const copyPick = (g: LiveTable, name: string) => (q: Q): unknown => (q.kind === 'choose_objects' && /copy of/.test(q.text ?? '') ? q.among.filter((x) => g.t.defs[g.t.cards[x].defId].name === name).slice(0, 1) : first(q));

  it('707.8: a clone of a permanent with its back face up is that back face, with mana value 0 (712.6d)', () => {
    const g = dfc(table(CARDS, [['Shifter', 'Wolfman']], {}));
    g.put(0, 'Wolfman');
    setup(g, { type: 'transform', seat: 0, iid: g.field('Wolfman')[0] });
    g.act({ kind: 'start' });
    cast(g, 'Shifter');
    settle(g, copyPick(g, 'Wolfman'));
    const clone = g.field('Shifter')[0];
    expect(chars(g, clone)).toMatchObject({ name: 'Wolfbeast', power: 5, toughness: 5, manaValue: 0 });
    expect(sorted(chars(g, clone)!.colors)).toBe('GR');
    expect(chars(g, clone)!.keywords).toContain('trample');
  });

  it('707.8: "becomes a copy until end of turn" takes the face that is up, and its own face comes back', () => {
    const g = dfc(table(CARDS, [['Morpher', 'Wolfman']], MORPHER));
    g.put(0, 'Morpher', 'Wolfman');
    const [morpher, wolf] = [g.field('Morpher')[0], g.field('Wolfman')[0]];
    setup(g, { type: 'transform', seat: 0, iid: wolf });
    g.act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: morpher, index: 0, pay: { self: true } } as never);
    settle(g, (q) => (q.kind === 'choose_objects' ? [wolf] : first(q)));
    expect(chars(g, morpher)).toMatchObject({ name: 'Wolfbeast', power: 5 });
    setup(g, { type: 'become_copy', seat: 0, iid: morpher, of: null });
    expect(g.t.cards[morpher].faceIndex).toBe(0);
    expect(chars(g, morpher)).toMatchObject({ name: 'Morpher', power: 1 });
  });

  it('712.11a: a clone of a "returns transformed" creature is not double-faced: it stays in the graveyard', () => {
    const g = dfc(table({ ...CARDS, Kill: ['Instant', 'Destroy target creature.'] }, [['Shifter', 'Warden', 'Kill', 'Kill']], {}));
    g.put(0, 'Warden');
    g.act({ kind: 'start' });
    cast(g, 'Shifter');
    settle(g, copyPick(g, 'Warden'));
    const clone = g.field('Shifter')[0];
    expect(chars(g, clone)!.name).toBe('Warden');
    cast(g, 'Kill', 0, [clone]);
    settle(g, first);
    expect(names(g, 'graveyard')).toContain('Shifter');
    expect(names(g, 'battlefield')).not.toContain('Shifter');
    expect(notes(g)).toMatch(/712\.11a/);
    // The real double-faced card does return, back face up.
    const warden = g.field('Warden')[0];
    cast(g, 'Kill', 0, [warden]);
    settle(g, first);
    expect(g.field('Warden').map((x) => chars(g, x)!.name)).toEqual(['Temple']);
  });

  it('707.5 / 303.4f: entering as a copy of an Aura, its controller chooses what it enchants (hexproof is no bar)', () => {
    const g = table(CARDS, [['Glass', 'Wings'], ['Hexer']], {});
    g.put(1, 'Hexer');
    const hexer = g.field('Hexer', 1)[0];
    g.put(0, 'Wings');
    setup(g, { type: 'attach', seat: 0, iid: g.field('Wings')[0], to: hexer });
    g.act({ kind: 'start' });
    cast(g, 'Glass');
    const asked: string[] = [];
    settle(g, (q) => { asked.push(q.text ?? ''); return copyPick(g, 'Wings')(q); });
    expect(asked.some((t) => /303\.4f/.test(t))).toBe(true);
    const glass = g.field('Glass')[0];
    expect(g.t.cards[glass].attachedTo).toBe(hexer);
    expect(chars(g, hexer)).toMatchObject({ power: 5, toughness: 5 });
  });

  it('707.2 / 708.2: a clone of a face-down creature is a nameless 2/2 with no subtypes and mana value 0; "becomes a copy" too', () => {
    const g = table(CARDS, [['Shifter', 'Sneak', 'Morpher']], MORPHER);
    g.put(0, 'Sneak', 'Morpher');
    const [sneak, morpher] = [g.field('Sneak')[0], g.field('Morpher')[0]];
    setup(g, { type: 'flip', seat: 0, iid: sneak, faceDown: true });
    g.act({ kind: 'start' });
    cast(g, 'Shifter');
    settle(g, (q) => (q.kind === 'choose_objects' && /copy of/.test(q.text ?? '') ? [sneak] : first(q)));
    const clone = g.field('Shifter')[0];
    expect(chars(g, clone)).toMatchObject({ name: '', typeLine: 'Creature', power: 2, toughness: 2, manaValue: 0, colors: [], keywords: [] });
    g.act({ kind: 'activate', seat: 0, iid: morpher, index: 0, pay: { self: true } } as never);
    settle(g, (q) => (q.kind === 'choose_objects' ? [sneak] : first(q)));
    expect(chars(g, morpher)).toMatchObject({ name: '', typeLine: 'Creature', power: 2, toughness: 2, manaValue: 0 });
    // Nobody learns what the face-down card is.
    expect(JSON.stringify(g.snap.notes)).not.toContain('Sneak');
  });
});

describe('707.9a / 707.5: what a copy gains, and what it may copy', () => {
  const CARDS: Record<string, CardSpec> = {
    Echo: ['Enchantment', '', undefined, 3],
    Lamp: ['Enchantment', '', undefined, 2],
    Parrot: ['Creature — Bird', '', ['1', '1'], 2, '{G}{G}'],
  };
  const RECORDS = {
    Echo: rec('Echo', [{ kind: 'replacement', effect: { kind: 'enters_as_copy', of: { quantifier: 'a', types: ['enchantment'], zone: 'battlefield' }, optional: true, exceptions: { abilities: [{ kind: 'triggered', event: { on: 'step', step: 'upkeep', whose: 'your' }, effects: [{ kind: 'gain_life', who: 'you', amount: 3 }] }] } } } as never]),
    Parrot: rec('Parrot', [{ kind: 'replacement', effect: { kind: 'enters_as_copy', of: { quantifier: 'a', types: ['creature'], zone: 'battlefield', stat: { stat: 'mana_value', op: '<=', value: { ref: 'mana_spent_to_cast', of: { quantifier: 'this' } } } }, optional: true } } as never]),
  };
  const copying = (q: Q): unknown => (q.kind === 'choose_objects' && /copy of/.test(q.text ?? '') ? q.among.slice(0, 1) : first(q));

  it('707.9a: a triggered ability the copy gains "except it has …" triggers like its copied ones', () => {
    const g = table(CARDS, [['Echo', 'Lamp']], RECORDS);
    g.put(0, 'Lamp');
    g.act({ kind: 'start' });
    cast(g, 'Echo');
    settle(g, copying);
    expect(chars(g, g.field('Echo')[0])!.name).toBe('Lamp');
    toTurn(g, 0);
    expect(life(g)[0]).toBe(43);
    expect(notes(g)).not.toMatch(/extra abilities/);
  });

  it('707.5: "mana value up to the mana spent to cast it": the creatures that fit are offered', () => {
    const g = table(CARDS, [['Parrot', 'Bear', 'Ogre']], RECORDS);
    g.put(0, 'Bear', 'Ogre');
    const forests = g.t.players[0].zones.library.slice(0, 2);
    setup(g, { type: 'move', seat: 0, iids: forests, to: 'battlefield' });
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Parrot'), pay: { sources: forests.map((iid) => ({ iid, index: 0 })) } } as never);
    let among: string[] = [];
    settle(g, (q) => { if (q.kind === 'choose_objects' && /copy of/.test(q.text ?? '')) among = q.among.map((x) => g.t.defs[g.t.cards[x].defId].name); return copying(q); });
    expect(among).toEqual(['Bear']);
    expect(chars(g, g.field('Parrot')[0])).toMatchObject({ name: 'Bear', power: 2 });
  });

  it('707.5: paid by hand, the number is unknown: every creature is offered and the player is told', () => {
    const g = table(CARDS, [['Parrot', 'Bear', 'Ogre']], RECORDS);
    g.put(0, 'Bear', 'Ogre');
    g.act({ kind: 'start' });
    cast(g, 'Parrot');
    let among: string[] = [];
    settle(g, (q) => { if (q.kind === 'choose_objects' && /copy of/.test(q.text ?? '')) among = q.among.map((x) => g.t.defs[g.t.cards[x].defId].name); return copying(q); });
    expect(among.sort()).toEqual(['Bear', 'Ogre']);
    expect(notes(g)).toMatch(/Parrot: the engine doesn't know the number/);
  });
});

describe('709.3a / 702.127a: an aftermath card in the graveyard', () => {
  const CARDS: Record<string, CardSpec> = {
    'Dim // Dayspring': ['Sorcery // Sorcery', 'You gain 1 life.\n//\nAftermath\nYou gain 5 life.', undefined, 5, '{1}{W} // {2}{W}'],
  };
  const game = () => {
    const g = table(CARDS, [['Dim // Dayspring']], {});
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Dim // Dayspring')], to: 'graveyard' });
    g.act({ kind: 'start' });
    return g;
  };

  it('only the aftermath half is offered from the graveyard (no question), and it is exiled afterwards', () => {
    const g = game();
    g.act({ kind: 'cast', seat: 0, iid: g.find(0, 'Dim // Dayspring', 'graveyard'), pay: { self: true } });
    expect(g.snap.pending).toBeFalsy();
    settle(g, first);
    expect(life(g)[0]).toBe(45);
    expect(names(g, 'exile')).toEqual(['Dim // Dayspring']);
  });

  it('the other half named outright is the by-hand hatch: allowed, with the word that nothing the engine sees allows it', () => {
    const g = game();
    g.act({ kind: 'cast', seat: 0, iid: g.find(0, 'Dim // Dayspring', 'graveyard'), info: { half: 0 } as never, pay: { self: true } });
    settle(g, first);
    expect(life(g)[0]).toBe(41);
    expect(notes(g)).toMatch(/from the graveyard: the engine doesn't see what allows it/);
  });
});

describe('708: face-down permanents', () => {
  const CARDS: Record<string, CardSpec> = {
    Lurker: ['Creature — Beast', 'Morph {1}{G}', ['3', '3'], 4, '{3}{G}'],
    Recall: ['Instant', "Return target creature to its owner's hand."],
    Bury: ['Instant', "Put target creature on the bottom of its owner's library."],
    Shroud: ['Instant', ''],
    Wolfman: ['Creature — Human', 'Daybound', ['2', '2'], 4, '{2}{R}{R}'],
  };
  const SHROUD = { Shroud: spell('Shroud', [{ kind: 'turn_face_down', what: { quantifier: 'target', types: ['creature'] } } as never]) };
  const down = (g: LiveTable, seat = 0) => {
    g.put(seat, 'Lurker');
    const iid = g.field('Lurker', seat)[0];
    setup(g, { type: 'flip', seat, iid, faceDown: true });
    return iid;
  };

  it('708.9: bounced or put into the library, it is revealed: the note says what it was', () => {
    for (const how of ['Recall', 'Bury']) {
      const g = table(CARDS, [['Lurker', how], []], {});
      const lurker = down(g);
      g.act({ kind: 'start' });
      expect(JSON.stringify(g.snap.notes)).not.toContain('Lurker');
      cast(g, how, 0, [lurker]);
      settle(g, first);
      expect(notes(g)).toMatch(/Face-down creature 1 was Lurker: revealed as it left the battlefield \(708\.9\)/);
    }
  });

  it('708.9: its owner leaving the game reveals it', () => {
    const g = table(CARDS, [['Bear'], ['Lurker'], ['Bear']], {});
    down(g, 1);
    g.act({ kind: 'start' });
    g.act({ kind: 'manual', seat: 1, events: [{ type: 'player_lost', seat: 1, reason: 'conceded' }] } as never);
    settle(g, first);
    expect(notes(g)).toMatch(/Face-down creature 1 was Lurker: revealed as its owner left the game \(708\.9\)/);
  });

  it('708.5: the commander-damage line does not name a face-down commander', () => {
    const g = table(CARDS, [['Lurker'], []], {});
    const cmd = commander(g, 'Lurker');
    setup(g, { type: 'move', seat: 0, iids: [cmd], to: 'battlefield' });
    const event = { type: 'commander_damage' as const, seat: 0, to: 1, commander: `0:${g.t.cards[cmd].defId}`, delta: 2 };
    expect(logLine(g.t, event)).toMatch(/commander damage from Lurker \+2/);
    setup(g, { type: 'flip', seat: 0, iid: cmd, faceDown: true });
    expect(logLine(g.t, event)).toMatch(/commander damage from a face-down commander \+2/);
    expect(logLine(g.t, event)).not.toContain('Lurker');
  });

  it('702.37c / 903.8: a morph commander is cast face down from the command zone, and it counts for the tax', () => {
    const g = table(CARDS, [['Lurker']], {});
    const cmd = commander(g, 'Lurker');
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: cmd, info: { faceDown: 'morph' } as never, pay: { self: true } });
    expect(g.stackNames()).toEqual(['Face-down spell']);
    settle(g, first);
    const on = g.t.players[0].zones.battlefield.find((x) => g.t.cards[x].commander)!;
    expect(g.t.cards[on].faceDown).toBe(true);
    expect(chars(g, on)).toMatchObject({ name: '', power: 2, toughness: 2 });
    expect(Object.values(g.t.players[0].commanderCasts)).toEqual([1]);
  });

  it('712.13: an effect can\'t turn a double-faced permanent face down; another creature it can', () => {
    const g = table(CARDS, [['Shroud', 'Shroud', 'Wolfman', 'Bear']], SHROUD);
    printed(g, 'Wolfman', { faces: [face('Wolfman', 'Creature — Human', { power: '2', toughness: '2', oracleText: 'Daybound' }), face('Wolfbeast', 'Creature — Wolf', { power: '5', toughness: '5', oracleText: 'Nightbound' })] });
    g.put(0, 'Wolfman', 'Bear');
    const [wolf, bear] = [g.field('Wolfman')[0], g.field('Bear')[0]];
    g.act({ kind: 'start' });
    cast(g, 'Shroud', 0, [wolf]);
    settle(g, first);
    expect(g.t.cards[wolf].faceDown).toBe(false);
    cast(g, 'Shroud', 0, [bear]);
    settle(g, first);
    expect(g.t.cards[bear].faceDown).toBe(true);
  });
});

describe('707.10: copies of spells', () => {
  const CARDS: Record<string, CardSpec> = {
    Wings: ['Enchantment — Aura', 'Enchant creature\nEnchanted creature gets +2/+2 and has flying.', undefined, 2],
    Fork: ['Instant', ''],
    Sprout: ['Creature — Hydra', 'Sprout enters with X +1/+1 counters on it.', ['1', '1'], 2, '{X}{G}{G}'],
    Shifter: ['Creature — Shapeshifter', 'You may have this creature enter as a copy of any creature on the battlefield.', ['0', '0'], 4, '{3}{U}'],
    Herald: ['Creature — Wizard', '', ['3', '3'], 4],
    Kite: ['Creature — Bird', "Flying\nKite's power and toughness are each equal to the number of lands you control.", ['*', '*'], 3],
    Gaunt: ['Creature — Shapeshifter', '', ['0', '0'], 4],
  };
  const RECORDS = {
    Fork: spell('Fork', [{ kind: 'copy_spell', what: { quantifier: 'target', noun: 'spell' }, newTargets: true } as never]),
    Herald: rec('Herald', [{ kind: 'triggered', event: { on: 'cast', who: 'you', what: { quantifier: 'a', noun: 'spell', types: ['creature'], hasKeyword: 'flying' } }, effects: [{ kind: 'copy_spell', what: { quantifier: 'that' }, exceptions: { power: 1, toughness: 1, addSubtypes: ['Spirit'] } }] } as never]),
    Gaunt: rec('Gaunt', [{ kind: 'replacement', effect: { kind: 'enters_as_copy', of: { quantifier: 'a', types: ['creature'], zone: 'battlefield' }, optional: true, exceptions: { power: 1, toughness: 1 } } } as never]),
  };
  const lands = (g: LiveTable, n: number) => setup(g, { type: 'move', seat: 0, iids: g.t.players[0].zones.library.slice(0, n), to: 'battlefield' });

  it('707.10f / 303.4a: a copy of an Aura spell enters attached to the copy\'s target, with no new choice', () => {
    const g = table(CARDS, [['Wings', 'Fork', 'Bear', 'Elf']], RECORDS);
    g.put(0, 'Bear', 'Elf');
    const [bear, elf] = [g.field('Bear')[0], g.field('Elf')[0]];
    g.act({ kind: 'start' });
    cast(g, 'Wings', 0, [bear]);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Fork'), pay: { self: true } });
    const asked: string[] = [];
    settle(g, (q) => { asked.push(q.text ?? ''); return q.kind === 'choose_objects' && /— new target for/.test(q.text ?? '') ? [elf] : first(q); });
    expect(asked.some((t) => /303\.4f/.test(t))).toBe(false);
    expect(chars(g, elf)).toMatchObject({ power: 3, toughness: 3 });
    expect(chars(g, bear)).toMatchObject({ power: 4, toughness: 4 });
  });

  it('707.10: the token a copied X spell becomes enters with the same X; a clone of it on the battlefield has X = 0 (107.3m)', () => {
    const g = table(CARDS, [['Sprout', 'Fork', 'Shifter']], RECORDS);
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Sprout'), info: { x: 3 } as never, pay: { self: true } });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Fork'), pay: { self: true } });
    settle(g, (q) => (q.kind === 'number' ? 3 : first(q)));
    const sprouts = g.field('Sprout');
    expect(sprouts.map((x) => g.t.cards[x].counters['+1/+1'])).toEqual([3, 3]);
    cast(g, 'Shifter');
    settle(g, (q) => (q.kind === 'choose_objects' && /copy of/.test(q.text ?? '') ? q.among.slice(0, 1) : first(q)));
    // A 1/1 with the counters it does not get: nothing is left "by hand".
    expect(notes(g)).not.toMatch(/Shifter: enters with/);
    expect(g.field('Shifter').map((x) => g.t.cards[x].counters['+1/+1'] ?? 0)).toEqual([0]);
  });

  it('707.10 / 707.9b / 707.9d: "whenever you cast …, copy it, except it is 1/1": the token is a 1/1 with the added type, without the original\'s own size', () => {
    const g = table(CARDS, [['Herald', 'Kite']], RECORDS);
    g.put(0, 'Herald');
    lands(g, 4);
    g.act({ kind: 'start' });
    cast(g, 'Kite');
    settle(g, first);
    const kites = g.field('Kite').map((x) => chars(g, x)!);
    expect(kites.map((k) => `${k.power}/${k.toughness}`).sort()).toEqual(['1/1', '4/4']);
    expect(kites.find((k) => k.power === 1)!.typeLine).toMatch(/Spirit/);
    expect(notes(g)).not.toMatch(/by hand/);
  });

  it('707.9d: a clone "except it\'s 1/1" of a creature whose size its own ability defines is 1/1', () => {
    const g = table(CARDS, [['Gaunt', 'Kite']], RECORDS);
    g.put(0, 'Kite');
    lands(g, 5);
    g.act({ kind: 'start' });
    cast(g, 'Gaunt');
    settle(g, (q) => (q.kind === 'choose_objects' && /copy of/.test(q.text ?? '') ? q.among.slice(0, 1) : first(q)));
    expect(chars(g, g.field('Kite')[0])).toMatchObject({ power: 5, toughness: 5 });
    expect(chars(g, g.field('Gaunt')[0])).toMatchObject({ name: 'Kite', power: 1, toughness: 1 });
  });
});

describe('709.3b / 115.1: a spell\'s colour and mana value as a target', () => {
  const CARDS: Record<string, CardSpec> = {
    'Rend // Mend': ['Instant // Instant', 'You gain 1 life.\n//\nYou gain 1 life.', undefined, 3, '{1}{R} // {W}'],
    Douse: ['Instant', 'Counter target red spell.'],
  };
  it('"target red spell" takes the red half and not the white one', () => {
    for (const [half, legal] of [[0, true], [1, false]] as const) {
      const g = table(CARDS, [['Rend // Mend'], ['Douse']], {});
      printed(g, 'Rend // Mend', { colors: ['R', 'W'] });
      g.act({ kind: 'start' });
      g.act({ kind: 'cast', seat: 0, iid: g.hand('Rend // Mend'), info: { half } as never, pay: { self: true } });
      g.act({ kind: 'pass', seat: 0 });
      const refusal = g.refusal({ kind: 'cast', seat: 1, iid: g.hand('Douse', 1), pay: { self: true } });
      if (legal) expect(refusal).toBeNull(); else expect(refusal).toMatch(/no legal target/);
    }
  });
});

describe('709.5i / 711: eerie and levelers', () => {
  const CARDS: Record<string, CardSpec> = {
    'Attic // Cellar': ['Enchantment — Room // Enchantment — Room', '\n//\n', undefined, 6, '{1}{W} // {3}{U}'],
    Tracker: ['Creature — Scout', 'Eerie — Whenever an enchantment you control enters and whenever you fully unlock a Room, you gain 2 life.', ['2', '3'], 3],
    Climber: ['Creature — Soldier', 'Level up {1}\nLEVEL 2-3\n3/3\nFlying\nLEVEL 4+\n5/5\nFlying, lifelink', ['1', '1'], 2],
  };
  it('709.5i: eerie triggers when an enchantment enters, and again when the Room gets its second unlocked door', () => {
    const g = table(CARDS, [['Attic // Cellar', 'Tracker']], {});
    g.put(0, 'Tracker');
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Attic // Cellar'), info: { half: 0 } as never, pay: { self: true } });
    settle(g, first);
    expect(life(g)[0]).toBe(42);
    g.act({ kind: 'unlock', seat: 0, iid: g.field('Attic // Cellar')[0], door: 1, pay: { self: true } } as never);
    settle(g, first);
    expect(life(g)[0]).toBe(44);
  });
  it('711.2: a leveler\'s level-band keywords are not always on (they stay in the card\'s words, by hand)', () => {
    const g = table(CARDS, [['Climber']], {});
    g.put(0, 'Climber');
    g.act({ kind: 'start' });
    const k = chars(g, g.field('Climber')[0])!;
    expect(k.keywords).not.toContain('flying');
    expect(k.keywords).not.toContain('lifelink');
  });
});
