/**
 * Rules council, block B11b (CR 713–732: Sagas, adventurer cards, Classes, preparation cards, the
 * monarch, the initiative): each finding the review agreed with, pinned on the phone path with
 * made-up cards.
 */
import { apply } from '@/game/core';
import { cast, type CardSpec, life, names, notes, picking, printed, rec, settle, table, toTurn, type LiveTable } from './liveZonesKit';

/** 104.3a: the seat concedes (the table event a phone sends). */
const concede = (g: LiveTable, seat: number) => g.act({ kind: 'manual', seat, events: [{ type: 'player_lost', seat, reason: 'conceded' }] });
const inExile = (g: LiveTable, name: string, seat = 0) => g.t.players[seat].zones.exile.find((i) => g.t.defs[g.t.cards[i].defId].name === name)!;

describe('B11b-01: a land with an Adventure (305.9, 716.3, 716.3d)', () => {
  const TOWN = 'Old Town // Town Raid';
  const CARDS: Record<string, CardSpec> = {
    [TOWN]: ['Land — Town // Sorcery — Adventure', '{T}: Add {G}.\n//\nYou gain 3 life.', undefined, 0, ' // {G}'],
  };
  const start = () => table(CARDS, [[TOWN, 'Forest'], []]).act({ kind: 'start' });

  it('from the hand the land is played (a land drop, no stack); it is never cast', () => {
    const g = start();
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand(TOWN), info: { half: 0 }, pay: { self: true } })).toMatch(/is a land: play it/);
    g.act({ kind: 'play_land', seat: 0, iid: g.hand(TOWN) });
    expect(g.snap.stack.items).toEqual([]);
    expect(names(g, 'battlefield')).toContain(TOWN);
    expect(g.refusal({ kind: 'play_land', seat: 0, iid: g.hand('Forest') })).toMatch(/land/i);
  });

  it('the cast action casts only the Adventure (no choice of part); afterwards the card is exiled and may be PLAYED from there as the land for the turn', () => {
    const g = start();
    g.act({ kind: 'cast', seat: 0, iid: g.hand(TOWN), pay: { self: true } });
    expect(g.snap.pending).toBeFalsy();
    expect(g.snap.stack.items.map((i) => i.text).join()).toMatch(/Town Raid/);
    settle(g);
    expect(life(g)[0]).toBe(43);
    expect(names(g, 'exile')).toEqual([TOWN]);
    expect(notes(g)).toMatch(/may play it as a land from exile later/);
    const away = inExile(g, TOWN);
    // Never cast from exile: neither part.
    expect(g.refusal({ kind: 'cast', seat: 0, iid: away, pay: { self: true } })).toMatch(/is a land: play it/);
    expect(g.refusal({ kind: 'cast', seat: 0, iid: away, info: { half: 1 }, pay: { self: true } })).toBeTruthy();
    g.act({ kind: 'play_land', seat: 0, iid: away });
    expect(g.snap.stack.items).toEqual([]);
    expect(names(g, 'battlefield')).toContain(TOWN);
    expect(names(g, 'exile')).toEqual([]);
    expect(notes(g)).not.toMatch(/doesn't see what allows it/);
    // It was the land for the turn.
    expect(g.refusal({ kind: 'play_land', seat: 0, iid: g.hand('Forest') })).toMatch(/land/i);
  });

  it('from exile the land still needs a land drop', () => {
    const g = start();
    g.act({ kind: 'cast', seat: 0, iid: g.hand(TOWN), pay: { self: true } });
    settle(g);
    g.act({ kind: 'play_land', seat: 0, iid: g.hand('Forest') });
    expect(g.refusal({ kind: 'play_land', seat: 0, iid: inExile(g, TOWN) })).toMatch(/land/i);
    expect(names(g, 'exile')).toEqual([TOWN]);
  });
});

describe('B11b-02: the monarch or the player with the initiative concedes (726.4, 727.4)', () => {
  const CARDS: Record<string, CardSpec> = {
    Crown: ['Creature — Noble', 'When Crown enters, you become the monarch.', ['1', '1'], 1],
    Scout: ['Creature — Scout', 'When Scout enters, you take the initiative.', ['1', '1'], 1],
  };
  const crowned = (card: string) => { const g = table(CARDS, [[card], [], []]).act({ kind: 'start' }); cast(g, card); settle(g, picking(g)); return g; };

  it('the monarch concedes in another player\'s turn: the active player becomes the monarch, and draws at their end step', () => {
    const g = crowned('Crown');
    expect(g.t.monarch).toBe(0);
    toTurn(g, 1);
    concede(g, 0);
    expect(g.t.monarch).toBe(1);
  });

  it('the monarch concedes in their own turn: the next player in turn order becomes the monarch', () => {
    const g = crowned('Crown');
    concede(g, 0);
    expect(g.t.monarch).toBe(1);
  });

  it('the player with the initiative concedes: the active player takes it (and ventures)', () => {
    const g = crowned('Scout');
    expect(g.t.initiative).toBe(0);
    toTurn(g, 2);
    const before = g.snap.stack.items.length;
    concede(g, 0);
    expect(g.t.initiative).toBe(2);
    // 727.2: "whenever you take the initiative" triggers for the new holder.
    expect(g.snap.stack.items.length + (g.snap.pending ? 1 : 0)).toBeGreaterThan(before);
  });
});

describe('B11b-03: the main-phase lore counter goes only on a Saga with chapter abilities (715.3c)', () => {
  const CARDS: Record<string, CardSpec> = {
    Tale: ['Enchantment — Saga', 'I — You gain 1 life.\nII — You gain 1 life.\nIII — You gain 1 life.\nIV — You gain 1 life.', undefined, 2],
    Hush: ['Enchantment — Aura', 'Enchant permanent\nEnchanted permanent loses all abilities.', undefined, 1],
  };
  const lore = (g: LiveTable) => g.t.cards[g.field('Tale')[0]].counters.lore ?? 0;

  it('a Saga that lost its abilities stays at its count; with them back it goes on from there', () => {
    const g = table(CARDS, [['Tale', 'Hush'], []]).act({ kind: 'start' });
    cast(g, 'Tale'); settle(g);
    expect([lore(g), life(g)[0]]).toEqual([1, 41]);
    cast(g, 'Hush', 0, [g.field('Tale')[0]]); settle(g);
    toTurn(g, 0);
    expect([lore(g), life(g)[0]]).toEqual([1, 41]);
    // The Aura goes: the next precombat main phase gives the second counter, and chapter II.
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.field('Hush')[0]], to: 'graveyard' }] });
    toTurn(g, 0); settle(g);
    expect([lore(g), life(g)[0]]).toEqual([2, 42]);
  });

  it('an untouched Saga gets its counter each precombat main phase of its controller only', () => {
    const g = table(CARDS, [['Tale'], []]).act({ kind: 'start' });
    cast(g, 'Tale'); settle(g);
    toTurn(g, 1); settle(g);
    expect(lore(g)).toBe(1);
    toTurn(g, 0); settle(g);
    expect([lore(g), life(g)[0]]).toEqual([2, 42]);
  });
});

describe('B11b-04, B11b-06: preparation cards (723.2b, 723.3a, 723.3c)', () => {
  const CARDS: Record<string, CardSpec> = {
    Chaser: ['Creature — Human Wizard', '', ['2', '3'], 3, '{2}{U}'],
    Schemer: ['Creature — Human Rogue', '', ['1', '2'], 2, '{1}{B}'],
    Mimic: ['Creature — Shapeshifter', 'You may have Mimic enter as a copy of any creature on the battlefield.', ['0', '0'], 2],
    Reader: ['Creature — Human', 'At the beginning of your end step, this creature becomes prepared.', ['1', '1'], 1],
  };
  const spark = [{ name: 'Spark', abilities: [{ kind: 'spell' as const, effects: [{ kind: 'gain_life' as const, who: 'you' as const, amount: 2 }] }] }];
  const records = {
    Chaser: rec('Chaser', [{ kind: 'replacement', effect: { kind: 'enters_prepared' } }], spark as never),
    Schemer: rec('Schemer', [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects: [{ kind: 'keyword_action', name: 'prepared', who: 'you', rule: '723.3a' }] }], spark as never),
  };
  const faces = (name: string, words: string) => [{ name, typeLine: 'Creature — Human', oracleText: words, manaCost: '{2}{U}' }, { name: 'Spark', typeLine: 'Sorcery', oracleText: '', manaCost: '{1}{U}' }] as never;
  const start = (hand: string[]) => {
    const g = table(CARDS, [hand, []], records as never);
    printed(g, 'Chaser', { faces: faces('Chaser', 'This creature enters prepared.') });
    printed(g, 'Schemer', { faces: faces('Schemer', 'When this creature enters, it becomes prepared.') });
    return g.act({ kind: 'start' });
  };

  it('a copy of a preparation creature enters prepared and its controller casts the prepare spell from it', () => {
    const g = start(['Chaser', 'Mimic']);
    cast(g, 'Chaser'); settle(g);
    cast(g, 'Mimic'); settle(g, (q) => (q.kind === 'choose_objects' ? [g.field('Chaser')[0]] : true));
    const copy = g.field('Mimic')[0];
    expect(g.t.cards[copy].chosen?.prepared).toBe('1');
    g.act({ kind: 'cast', seat: 0, iid: copy, pay: { self: true } });
    expect(g.snap.stack.items.map((i) => i.text).join()).toMatch(/Spark/);
    expect(g.t.cards[copy].chosen?.prepared ?? '').toBe('');
    settle(g);
    expect(life(g)[0]).toBe(42);
    expect(names(g, 'battlefield')).toContain('Mimic');
    // Once: it is no longer prepared.
    expect(g.refusal({ kind: 'cast', seat: 0, iid: copy, pay: { self: true } })).toBeTruthy();
  });

  it('"becomes prepared" gives the designation (only once, only with a prepare spell), and the copy can then be cast', () => {
    const g = start(['Schemer']);
    cast(g, 'Schemer'); settle(g);
    const it = g.field('Schemer')[0];
    expect(g.t.cards[it].chosen?.prepared).toBe('1');
    expect(notes(g)).not.toMatch(/by hand/);
    g.act({ kind: 'cast', seat: 0, iid: it, pay: { self: true } });
    settle(g);
    expect(life(g)[0]).toBe(42);
  });

  it('the copy lies in exile while the permanent is prepared, is cast from there, and is no card (704.5e, 723.3c)', () => {
    const g = start(['Chaser']);
    cast(g, 'Chaser'); settle(g);
    const chaser = g.field('Chaser')[0];
    const copies = () => g.t.players.flatMap((p) => p.zones.exile).filter((x) => g.t.cards[x].chosen?.preparedBy === chaser);
    expect(copies()).toHaveLength(1);
    const copy = g.t.cards[copies()[0]], def = g.t.defs[copy.defId];
    expect([copy.controller, def.name, def.typeLine, def.manaValue, def.colors, def.faces]).toEqual([0, 'Spark', 'Sorcery', 2, ['U'], null]);
    // Another player can't cast it.
    expect(g.refusal({ kind: 'cast', seat: 1, iid: copy.iid, pay: { self: true } })).toBeTruthy();
    // Phased out it is gone; phasing in prepared makes one again.
    const back = g.t;
    g.t = apply(g.t, { type: 'phase', seat: 0, iids: [chaser], out: true }); expect(copies()).toHaveLength(0);
    g.t = apply(g.t, { type: 'phase', seat: 0, iids: [chaser], out: false }); expect(copies()).toHaveLength(1);
    // The permanent leaves: the copy goes with it. No copy is left behind under its id.
    g.t = apply(g.t, { type: 'move', seat: 0, iids: [chaser], to: 'graveyard' }); expect(copies()).toHaveLength(0);
    g.t = back;
    g.act({ kind: 'cast', seat: 0, iid: copy.iid, pay: { self: true } });
    expect(copies()).toHaveLength(0);
    expect(g.t.cards[chaser].chosen?.prepared ?? '').toBe('');
    settle(g);
    expect(life(g)[0]).toBe(42);
    expect(g.t.players[0].zones.exile).toEqual([]);
    expect(g.t.players[0].zones.graveyard).toEqual([]);
  });

  it('the reader reads "this creature becomes prepared"; on a card with no prepare spell it does nothing (723.3a)', () => {
    const g = start(['Reader']);
    const ab = g.behaviours.Reader!.faces[0].abilities[0];
    expect(ab.kind === 'triggered' && ab.effects[0]).toMatchObject({ kind: 'keyword_action', name: 'prepared' });
    cast(g, 'Reader'); settle(g);
    g.act({ kind: 'advance', seat: 0, until: 'end' }); settle(g);
    expect(g.t.cards[g.field('Reader')[0]].chosen?.prepared ?? '').toBe('');
  });
});

describe('B11b-05: "you may discard your hand; if you do, …" with no cards in hand (608.2d)', () => {
  const CARDS: Record<string, CardSpec> = {
    Wheel: ['Sorcery', 'You may discard your hand. If you do, draw three cards.', undefined, 1],
    Toll: ['Sorcery', 'You may discard a card. If you do, draw three cards.', undefined, 1],
  };

  it('a hand of no cards can still be discarded: the player is asked, and one who says yes draws', () => {
    const g = table(CARDS, [['Wheel'], []]).act({ kind: 'start' });
    cast(g, 'Wheel');
    const asked: string[] = [];
    settle(g, (q) => { asked.push(q.kind); return true; });
    expect(asked).toContain('may');
    expect(names(g, 'hand').length).toBe(3);
  });

  it('saying no draws nothing; a counted discard with no card is still not offered', () => {
    const g = table(CARDS, [['Wheel'], []]).act({ kind: 'start' });
    cast(g, 'Wheel'); settle(g, () => false);
    expect(names(g, 'hand').length).toBe(0);
    const h = table(CARDS, [['Toll'], []]).act({ kind: 'start' });
    cast(h, 'Toll');
    const asked: string[] = [];
    settle(h, (q) => { asked.push(q.kind); return true; });
    expect(asked).not.toContain('may');
    expect(names(h, 'hand').length).toBe(0);
  });
});

describe('B11b-07: the words of the which-part question and the Class refusals', () => {
  const DRAKE = 'Sky Drake // Far Sight';
  const ROGUE = 'Sly Rogue // Quick Theft';
  const CARDS: Record<string, CardSpec> = {
    [DRAKE]: ['Creature — Drake // Sorcery — Omen', 'Flying\n//\nYou gain 1 life.', ['2', '2'], 3, '{2}{U} // {U}'],
    [ROGUE]: ['Creature — Faerie Rogue // Sorcery — Adventure', 'Flying\n//\nYou gain 1 life.', ['3', '1'], 3, '{1}{U}{U} // {1}{U}'],
    School: ['Enchantment — Class', '(Gain the next level as a sorcery to add its ability.)\nWhen School enters, you gain 1 life.\n{1}: Level 2\nWhenever you gain life, draw a card.\n{2}: Level 3\nCreatures you control get +1/+1.', undefined, 1],
  };

  it('an Omen is labelled an omen under 721.3; an Adventure an adventure under 716.3', () => {
    const g = table(CARDS, [[DRAKE, ROGUE], []]).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand(DRAKE), pay: { self: true } });
    expect(g.question).toMatchObject({ kind: 'choose_option', options: ['Sky Drake {2}{U}', 'Far Sight {U} (omen)'] });
    expect(g.question!.text).toMatch(/\(721\.3\)/);
    const h = table(CARDS, [[ROGUE], []]).act({ kind: 'start' });
    h.act({ kind: 'cast', seat: 0, iid: h.hand(ROGUE), pay: { self: true } });
    expect(h.question).toMatchObject({ options: ['Sly Rogue {1}{U}{U}', 'Quick Theft {1}{U} (adventure)'] });
    expect(h.question!.text).toMatch(/\(716\.3\)/);
  });

  it('a Class level out of order is refused under 717.2a', () => {
    const g = table(CARDS, [['School'], []]).act({ kind: 'start' });
    cast(g, 'School'); settle(g);
    const school = g.field('School')[0];
    const abilities = g.behaviours.School!.faces[0].abilities;
    const level3 = abilities.findIndex((a) => a.kind === 'activated' && a.effects.some((e) => e.kind === 'level_up' && e.to === 3));
    expect(level3).toBeGreaterThanOrEqual(0);
    expect(g.refusal({ kind: 'activate', seat: 0, iid: school, index: level3, pay: { self: true } } as never)).toMatch(/level 3 comes after level 2 \(717\.2a\)/);
  });
});
