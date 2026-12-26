/**
 * The seams of costs and permissions: one object or one life never pays two parts of a cost (118.3, 118.10), a permission
 * once used is used whatever the spell was cast as, what triggers on a cast hears every way of casting, and where a spell
 * goes when it leaves the stack. The tests at the end read the engine's own source: they close each class.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { blockersLeftOut } from '../../../rules/engine/combat';
import { parseCost } from '../../../rules/engine/mana';
import { leftovers } from '../../../rules/engine/manaLeft';
import { Seam, type SeamScene } from '../../../rules/scripts/seams/kit';

jest.setTimeout(120000);
beforeAll(() => { jest.spyOn(console, 'log').mockImplementation(() => {}); });
afterAll(() => { jest.restoreAllMocks(); });

/* eslint-disable @typescript-eslint/no-explicit-any */
const card = (name: string, typeLine: string, manaCost: string, manaValue: number, colors: string[] = [], oracleText = ''): any =>
  ({ id: name, name, typeLine, manaCost, manaValue, colors, oracleText, imageNormal: null, imageSmall: null, faces: null });
const table = (seats: SeamScene['seats'], made: any[] = []): any =>
  new Seam({ id: 't', seam: 't', setup: '', steps: [], seats: [...seats, {}, {}].slice(0, 3), play: () => {}, facts: [], made } as any);
const record = (name: string, abilities: any[]) => ({ name, oracleId: name, source: 'reader', version: 1, schema: 1, faces: [{ name, abilities }] });
/** The card's own record, with these abilities first. */
const withFirst = (s: any, name: string, abilities: any[]) => {
  const id = s.t.cards[s.findAny(name, 0)].defId, b = s.behaviourOf(id);
  s.behaviours[id] = { ...b, faces: [{ ...b.faces[0], abilities: [...abilities, ...b.faces[0].abilities] }, ...b.faces.slice(1)] };
};
const T = 'Lab Treasure';
const TREASURE = card(T, 'Artifact — Treasure', '', 0, [], '{T}, Sacrifice this artifact: Add one mana of any color.');
const cast = (s: any, n: string, seat: number, info: object, pay: string[] | null, from?: string) =>
  s.act({ kind: 'cast', seat, iid: s.findAny(n, seat, from), info, pay: pay ? { sources: s.sources(pay, seat) } : { self: true } }, `cast ${n}`);
const spells = (s: any): any[] => (s.snap?.stack.items ?? []).filter((i: any) => i.kind === 'spell');
const triggers = (s: any): string[] => (s.snap?.stack.items ?? []).filter((i: any) => i.kind === 'triggered').map((i: any) => `${i.text} ${JSON.stringify(i.effects)}`);
const texts = (s: any, seat = 0): string => s.askedOf(seat).map((a: any) => a.text).join('\n');
const why = (s: any): string => s.errors.join('\n');
const lifeAt = (s: any, seat: number, n: number) => s.setup({ type: 'life', seat, delta: n - s.life(seat) });
/** A permanent of seat 0 becomes prepared (723.3a). */
const prepare = (s: any, name: string): string => {
  const iid = s.one(name);
  s.t = { ...s.t, cards: { ...s.t.cards, [iid]: { ...s.t.cards[iid], chosen: { ...s.t.cards[iid].chosen, prepared: '1' } } } };
  return iid;
};
const withKeywords = (s: any, iid: string): any[] => s.behaviourOf(s.t.cards[iid].defId).faces[0].abilities;
const poolSize = (p: object): number => Object.values(p).reduce((n: number, v) => n + Number(v), 0);
const castPrepared = (s: any, iid: string, pay: string[] | null = null) =>
  s.act({ kind: 'cast', seat: 0, iid, info: {}, pay: pay ? { sources: s.sources(pay, 0) } : { self: true } }, 'cast its prepare spell');
/** Exile the top cards of seat 0's library, playable (Escape to the Wilds). */
const wilds = (top: string[]) => ({ hand: ['Escape to the Wilds'], library: [...top, 'Lab Bolt', 'Lab Bear', 'Lab Elf', 'Lab Relic'].slice(0, 5) });
const exileThem = (s: any) => { s.casts('Escape to the Wilds', 0); s.all_(); };

describe('one object pays one part of a cost (118.10)', () => {
  it('a Treasure used for mana is not offered to bargain with', () => {
    const s = table([{ hand: ['Torch the Tower'], battlefield: [T] }, { battlefield: ['Lab Ox'] }], [TREASURE]);
    s.choose(0, T); s.choose(0, 'Lab Ox');
    cast(s, 'Torch the Tower', 0, {}, [T]); s.replies();
    expect(texts(s)).not.toMatch(/bargain/i);
    expect(spells(s)[0].cast.bargained).toBe(false);
  });
  it('nor as an offering', () => {
    const s = table([{ hand: ['Blast-Furnace Hellkite'], battlefield: [T, ...Array(8).fill('Mountain')] }], [TREASURE]);
    cast(s, 'Blast-Furnace Hellkite', 0, {}, [T, ...Array(8).fill('Mountain')]); s.replies();
    expect(texts(s)).not.toMatch(/offering/i);
  });
  it('nor when its mana ability is one it was given', () => {
    const s = table([{ hand: ['Deadly Dispute'], battlefield: ['Goldspan Dragon', T, T] }], [TREASURE]);
    const [a, b] = s.perms(T, 0);
    s.act({ kind: 'cast', seat: 0, iid: s.findAny('Deadly Dispute', 0), info: {}, pay: { sources: [{ iid: a, index: 1, color: 'B' }] } }, 'cast');
    // One Treasure made both mana; the Dragon and the other Treasure are left to sacrifice.
    expect(s.question?.among).toEqual(expect.arrayContaining([b]));
    expect(s.question?.among).not.toContain(a);
  });
  it('one creature is not sacrificed for the kicker and for the additional cost', () => {
    const s = table([{ hand: ['Village Rites', 'Primal Growth'], battlefield: ['Lab Bear'] }]);
    withFirst(s, 'Village Rites', [s.behaviourOf(s.t.cards[s.findAny('Primal Growth', 0)].defId).faces[0].abilities[0]]);
    expect(s.casts('Village Rites', 0, { kicked: 1 })).toBe(false);
    expect(why(s)).toMatch(/nothing to sacrifice/);
    expect(s.where('Lab Bear')).toBe('You battlefield');
  });
  it('one land of two types is not both of what a cost sacrifices', () => {
    const s = table([{ battlefield: ['Overgrown Tomb'], graveyard: ['Jarad, Golgari Lich Lord'] }]);
    const iid = s.findAny('Jarad, Golgari Lich Lord', 0);
    const index = s.behaviourOf(s.t.cards[iid].defId).faces[0].abilities.findIndex((a: any) => a.costs?.length === 2 && a.costs.every((c: any) => c.kind === 'sacrifice'));
    expect(s.act({ kind: 'activate', seat: 0, iid, index, pay: { self: true } }, 'activate')).toBe(false);
    expect(s.where('Overgrown Tomb')).toBe('You battlefield');
  });
  it('a land of two types is kept for the part only it can pay', () => {
    const s = table([{ battlefield: ['Overgrown Tomb', 'Swamp'], graveyard: ['Jarad, Golgari Lich Lord'] }]);
    const iid = s.findAny('Jarad, Golgari Lich Lord', 0);
    const index = s.behaviourOf(s.t.cards[iid].defId).faces[0].abilities.findIndex((a: any) => a.costs?.length === 2 && a.costs.every((c: any) => c.kind === 'sacrifice'));
    expect(s.act({ kind: 'activate', seat: 0, iid, index, pay: { self: true } }, 'activate')).not.toBe(false);
    s.replies();
    expect([s.where('Overgrown Tomb'), s.where('Swamp')]).toEqual(['You graveyard', 'You graveyard']);
  });
  it('a creature tapped for mana is not one of those tapped for the cost', () => {
    const s = table([{ hand: ["Sephara, Sky's Blade"], battlefield: ['Birds of Paradise', 'Ornithopter of Paradise', 'Gilded Goose', 'Lab Dragon'] }]);
    expect(cast(s, "Sephara, Sky's Blade", 0, { alt: 'other' }, ['Birds of Paradise:W'])).toBe(false);
    expect(why(s)).toMatch(/not enough untapped/);
  });
  it('nor one of the two that conspire', () => {
    const s = table([{ hand: ['Rally the Galadhrim'], battlefield: ['Llanowar Elves', 'Elvish Mystic', 'Forest', 'Forest', 'Island'] }]);
    cast(s, 'Rally the Galadhrim', 0, {}, ['Llanowar Elves', 'Forest', 'Forest', 'Island']); s.replies();
    expect(texts(s)).not.toMatch(/conspire/);
    expect(s.notes.join('\n')).toMatch(/conspire not possible/);
  });
  it('but a creature tapped for mana may be sacrificed too: costs are paid in any order (601.2h)', () => {
    const s = table([{ hand: ['Village Rites'], battlefield: ['Elvish Mystic', 'Lab Bear', 'Swamp'] }]);
    s.choose(0, 'Elvish Mystic');
    expect(s.casts('Village Rites', 0)).not.toBe(false); s.replies();
    expect(s.where('Elvish Mystic')).toBe('You graveyard');
  });
});

describe('the same life is not paid twice (119.4)', () => {
  const played = (life: number) => {
    const s = table([{ hand: ['Lab Door', 'Lab Elf'], library: ['Bitter Triumph'] }, { battlefield: ['Lab Ox'] }], [card('Lab Door', 'Sorcery', '{1}', 1, ['B'])]);
    s.behaviours['Lab Door'] = record('Lab Door', [{ kind: 'spell', effects: [{ kind: 'impulse', who: 'you', from: 'you', amount: 1, mode: 'play', until: 'end_of_turn', altCosts: [{ kind: 'pay_life', amount: { stat: 'mana_value', of: { quantifier: 'that' } } }] }] }]);
    s.casts('Lab Door', 0); s.all_(); lifeAt(s, 0, life);
    s.choose(0, 'ife');
    s.casts('Bitter Triumph', 0, { from: 'exile', at: 'Lab Ox' });
    return s;
  };
  it('its mana value in life and 3 life more need 5', () => {
    const s = played(4);
    expect(s.life(0)).toBeGreaterThanOrEqual(0);
    expect(texts(s)).not.toMatch(/3 life/);
    expect(played(5).life(0)).toBe(0);
  });
  it('2 life for a Phyrexian symbol is not offered out of life promised already', () => {
    const PHY = card('Lab Phy', 'Sorcery', '{B/P}', 1, ['B'], 'As an additional cost to cast this spell, pay 5 life.\nDraw a card.');
    for (const [life, asked] of [[6, false], [7, true]] as const) {
      const s = table([{ hand: ['Lab Phy'] }], [PHY]);
      lifeAt(s, 0, life); s.yes(0);
      cast(s, 'Lab Phy', 0, {}, []); s.replies();
      expect(/2 life/.test(texts(s))).toBe(asked);
      expect(s.life(0)).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('permissions and the ways of casting', () => {
  it('face down from a graveyard with nothing that allows it is asked, like face up (601.3)', () => {
    const s = table([{ graveyard: ['Jeering Instigator'], battlefield: ['Mountain', 'Mountain', 'Mountain'] }]);
    s.no(0);
    s.casts('Jeering Instigator', 0, { faceDown: 'morph', from: 'graveyard', pay: 'lands' });
    expect(texts(s)).toMatch(/graveyard/);
    expect(s.where('Jeering Instigator')).toBe('You graveyard');
    expect(spells(s)).toHaveLength(0);
  });
  it('a once-each-turn free cast is there once each turn', () => {
    const s = table([{ hand: ['Charred Foyer', 'Escape to the Wilds'], library: ['Lab Dragon', 'Lab Ox', 'Lab Bear', 'Lab Elf', 'Lab Relic'] }]);
    s.casts('Charred Foyer', 0, { half: 1 }); s.all_(); exileThem(s);
    expect(cast(s, 'Lab Dragon', 0, { alt: 'other' }, [], 'exile')).not.toBe(false); s.all_();
    expect(cast(s, 'Lab Ox', 0, { alt: 'other' }, [], 'exile')).toBe(false);
    expect(s.where('Lab Dragon')).toBe('You battlefield');
  });
  it('airbent for {2}: no overload besides (118.9a)', () => {
    const s = table([{ battlefield: ['Lab Bear'], hand: ['Aang, Swift Savior'] }, { hand: ['Cyclonic Rift'] }]);
    s.turnOf(1); s.casts('Cyclonic Rift', 1, { at: 'Lab Bear' }); s.casts('Aang, Swift Savior', 0); s.choose(0, 'Cyclonic Rift'); s.resolve(2);
    expect(s.where('Cyclonic Rift')).toMatch(/exile/);
    s.all_();
    expect(s.casts('Cyclonic Rift', 1, { alt: 'overload', from: 'exile' })).toBe(false);
    expect(why(s)).toMatch(/only one alternative cost/);
  });
  it.each([['Fury', 'evoke'], ['Skitterbeam Battalion', 'prototype'], ['Springheart Nantuko', 'bestow'], ['Elder Deep-Fiend', 'emerge']])('%s: %s works from exile when it may be cast from there', (name, alt) => {
    const s = table([{ ...wilds([name]), battlefield: ['Lab Bear'] }]);
    exileThem(s);
    if (alt === 'evoke') s.setup({ type: 'move', seat: 0, iids: [s.findAny('Lab Bolt', 0)], to: 'hand' }); // (a red card for its evoke cost)
    s.casts(name, 0, { alt, from: 'exile', ...(alt === 'bestow' ? { at: 'Lab Bear' } : {}) }); s.replies();
    expect(why(s)).toBe('');
    expect(spells(s)[0]?.cast.alt).toBe(alt);
  });
  it('given blitz too, and spectacle and surge once their condition holds', () => {
    const s = table([{ ...wilds(['Lab Dragon']), battlefield: ['Henzie "Toolbox" Torre'] }]);
    exileThem(s);
    s.casts('Lab Dragon', 0, { alt: 'blitz', from: 'exile' });
    expect(spells(s)[0]?.cast.alt).toBe('blitz');
    for (const k of ['Spectacle', 'Surge']) {
      const x = table([wilds([`Lab ${k}`])], [card(`Lab ${k}`, 'Sorcery', '{4}{R}', 5, ['R'])]);
      x.behaviours[`Lab ${k}`] = record(`Lab ${k}`, [{ kind: 'keyword', name: k, param: '{R}' }, { kind: 'spell', effects: [{ kind: 'draw', who: 'you', amount: 1 }] }]);
      exileThem(x);
      x.act({ kind: 'manual', seat: 1, events: [{ type: 'life', seat: 1, delta: -1 }] }, 'loses 1 life');
      x.casts(`Lab ${k}`, 0, { alt: k.toLowerCase(), from: 'exile' });
      expect(why(x)).toBe('');
      expect(spells(x)[0]?.cast.alt).toBe(k.toLowerCase());
    }
  });
  it('but not where nothing lets it be cast from: no evoke in silence from a graveyard', () => {
    const s = table([{ graveyard: ['Fury'] }]);
    s.no(0);
    s.casts('Fury', 0, { alt: 'evoke', from: 'graveyard' });
    expect(spells(s)).toHaveLength(0);
    expect(texts(s) + why(s)).toMatch(/graveyard/);
  });
  it('an effect that has you play a land heeds "you can\'t play lands" (101.2)', () => {
    const s = table([{ battlefield: ['Aggressive Mining'], hand: ['Lab Peek'], library: ['Island'] }], [card('Lab Peek', 'Sorcery', '{1}', 1)]);
    s.behaviours['Lab Peek'] = record('Lab Peek', [{ kind: 'spell', effects: [{ kind: 'reveal', who: 'you', what: 'top_of_library' }, { kind: 'cast_free', who: 'you', what: { quantifier: 'that', noun: 'card' }, mode: 'play', optional: true }] }]);
    s.yes(0); s.casts('Lab Peek', 0); s.all_();
    expect(s.where('Island')).toBe('You library');
    expect(s.notes.join('\n')).toMatch(/Aggressive Mining says you can't play lands/);
  });
});

describe('what you control, in whoever\'s pile it lies (109.4)', () => {
  it('conspire taps a borrowed creature, and never one an opponent took', () => {
    const s = table([{ battlefield: ['Lab Elf', 'Elvish Mystic', 'Llanowar Elves'], hand: ['Rally the Galadhrim'] }, { battlefield: ['Gilded Goose'] }]);
    s.setup({ type: 'control', seat: 0, iid: s.one('Gilded Goose'), controller: 0 });
    s.setup({ type: 'control', seat: 1, iid: s.one('Llanowar Elves'), controller: 1 });
    cast(s, 'Rally the Galadhrim', 0, {}, null);
    const q = s.question;
    expect(q?.text).toMatch(/conspire/);
    expect(q.among).toContain(s.one('Gilded Goose'));
    expect(q.among).not.toContain(s.one('Llanowar Elves'));
  });
  it('emerge sacrifices a borrowed creature', () => {
    const s = table([{ hand: ['Elder Deep-Fiend'] }, { battlefield: ['Lab Ox'] }]);
    s.setup({ type: 'control', seat: 0, iid: s.one('Lab Ox'), controller: 0 });
    s.casts('Elder Deep-Fiend', 0, { alt: 'emerge' });
    expect(why(s)).toBe('');
    expect(s.where('Lab Ox')).toMatch(/graveyard/);
  });
  it('a borrowed creature that can\'t block is shown with why', () => {
    const s = table([{ battlefield: ['Void Winnower', 'Lab Ox', 'Lab Bear'] }, {}]);
    s.setup({ type: 'control', seat: 1, iid: s.one('Lab Bear'), controller: 1 });
    s.attacks(['Lab Ox'], 1);
    const left = blockersLeftOut({ table: s.t, overlay: s.snap.overlay }, s.behaviourOf, 1);
    expect(left.get(s.one('Lab Bear'))).toMatch(/can't block/);
  });
  it('an offering is something that can be sacrificed', () => {
    const s = table([{ hand: ['Blast-Furnace Hellkite'], battlefield: ['Lab Anchor'] }], [card('Lab Anchor', 'Artifact', '{4}', 4)]);
    s.behaviours['Lab Anchor'] = record('Lab Anchor', [{ kind: 'static', effect: { kind: 'cant', what: { quantifier: 'this' }, action: 'be_sacrificed' } }]);
    s.casts('Blast-Furnace Hellkite', 0);
    expect(texts(s)).not.toMatch(/offering/);
    expect(s.where('Lab Anchor')).toBe('You battlefield');
    s.all_(); s.turnOf(1);
    expect(s.casts('Blast-Furnace Hellkite', 0)).toBe(false);
  });
});

describe('costs named by an ability or known late', () => {
  it('what changes the cost of abilities in a hand changes ninjutsu (602.2b)', () => {
    const s = table([{ battlefield: ['Lab Seal', 'Lab Bear', 'Island', 'Swamp'], hand: ['Fallen Shinobi'] }], [card('Lab Seal', 'Enchantment', '{1}', 1)]);
    s.behaviours['Lab Seal'] = record('Lab Seal', [{ kind: 'static', effect: { kind: 'cost_change', who: 'you', what: { quantifier: 'each', noun: 'ability', abilityKind: 'activated', zone: 'hand' }, delta: '-{2}' } }]);
    s.attacks(['Lab Bear']); s.blocks([]);
    const iid = s.findAny('Fallen Shinobi', 0);
    const index = s.behaviourOf(s.t.cards[iid].defId).faces[0].abilities.findIndex((a: any) => a.keyword === 'ninjutsu');
    s.act({ kind: 'activate', seat: 0, iid, index, pay: { sources: s.sources(['Island', 'Swamp'], 0) } }, 'ninjutsu');
    expect(s.notes.join('\n')).toMatch(/− 2 \(Lab Seal\): pay \{U\}\{B\}/);
    expect(s.notes.join('\n')).not.toMatch(/doesn't cover/);
  });
  it('suspend X: X counters, and {X} in what it costs (702.62a, 107.3)', () => {
    const s = table([{ hand: ['Aeon Chronicler'], battlefield: Array(6).fill('Island') }]);
    const iid = s.findAny('Aeon Chronicler', 0);
    const index = withKeywords(s, iid).findIndex((a: any) => a.keyword === 'suspend');
    expect(index).toBeGreaterThanOrEqual(0);
    expect(s.act({ kind: 'activate', seat: 0, iid, index, x: 0, pay: { self: true } }, 'suspend')).toBe(false);
    s.act({ kind: 'activate', seat: 0, iid, index, x: 2, pay: { sources: s.sources(Array(6).fill('Island'), 0) } }, 'suspend');
    expect(s.where('Aeon Chronicler')).toBe('You exile');
    expect(s.t.cards[iid].counters.time).toBe(2);
    expect(s.snap.pool?.['0'] ?? {}).not.toMatchObject({ U: expect.any(Number) });
  });
  it('strive: what the targets add is paid from the sources left (601.2f)', () => {
    const s = table([{ hand: ['Lab Strive'], battlefield: ['Mountain', 'Mountain', 'Mountain', 'Mountain', 'Lab Bear', 'Lab Elf'] }], [card('Lab Strive', 'Instant', '{R}', 1, ['R'])]);
    s.behaviours['Lab Strive'] = record('Lab Strive', [{ kind: 'keyword', name: 'strive', param: '{1}{R}' }, { kind: 'spell', effects: [{ kind: 'untap', what: { quantifier: 'any_number_target', types: ['creature'] } }] }]);
    s.choose(0, 'Lab Bear', 'Lab Elf');
    cast(s, 'Lab Strive', 0, {}, ['Mountain']); s.replies();
    expect(spells(s)).toHaveLength(1);
    expect(s.perms('Mountain', 0).filter((x: string) => s.t.cards[x].tapped)).toHaveLength(3);
    expect(s.notes.join('\n')).toMatch(/also taps Mountain, Mountain for its targets/);
  });
});

describe('which mana is spent, and what colour it is, is the player\'s to say', () => {
  const TWO = card('Lab Two', 'Sorcery', '{1}{G}', 2, ['G']), RING = card('Lab Well', 'Land', '', 0), SPRAWL = card('Lab Sprawl', 'Enchantment', '{G}', 1, ['G']);
  const seat0 = (more: string[]) => {
    const s = table([{ hand: ['Lab Two'], battlefield: ['Plains', 'Forest', 'Forest', ...more] }], [TWO, RING, SPRAWL]);
    s.behaviours['Lab Two'] = record('Lab Two', [{ kind: 'spell', effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }]);
    s.behaviours['Lab Well'] = record('Lab Well', [{ kind: 'activated', isManaAbility: true, costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['R', 'G'], amount: 1 }] }]);
    s.behaviours['Lab Sprawl'] = record('Lab Sprawl', [{ kind: 'triggered', event: { on: 'tapped_for_mana', what: { quantifier: 'a', noun: 'land', subtypes: ['Forest'], controller: 'you' } }, effects: [{ kind: 'add_mana', who: 'you', produces: [], amount: 1, choice: 'any_color' }] }]);
    return s;
  };
  const pool = (s: any) => Object.fromEntries(Object.entries(s.snap.pool?.['0'] ?? {}).filter(([, n]) => n));
  const tap = (s: any, iid: string) => s.act({ kind: 'activate', seat: 0, iid, index: 0 }, 'tap for mana');
  const forests = (s: any, n: number) => ({ sources: s.perms('Forest', 0).slice(0, n).map((iid: string) => ({ iid, index: 0 })) });
  const castTwo = (s: any, pay: any) => s.act({ kind: 'cast', seat: 0, iid: s.findAny('Lab Two', 0), info: {}, pay }, 'cast');
  it('the sources tapped for a cost pay it; what was floating stays (118.3a)', () => {
    const s = seat0([]);
    tap(s, s.one('Plains'));
    castTwo(s, forests(s, 2));
    expect(s.question).toBeFalsy();
    expect(pool(s)).toEqual({ W: 1 });
  });
  it('all of it floating: the player is asked which mana stays', () => {
    for (const [keep, left] of [['{W}', { W: 1 }], ['{G}', { G: 1 }]] as const) {
      const s = seat0([]);
      tap(s, s.one('Plains')); s.perms('Forest', 0).forEach((x: string) => tap(s, x));
      s.choose(0, keep);
      castTwo(s, { sources: [] }); s.replies();
      expect(texts(s)).toMatch(/keep which mana floating/);
      expect(pool(s)).toEqual(left);
    }
  });
  it('nothing to choose, nothing asked: the same mana left either way, or none', () => {
    const s = seat0([]);
    s.perms('Forest', 0).forEach((x: string) => tap(s, x));
    castTwo(s, { sources: [] });
    expect(texts(s)).toBe('');
    expect(pool(s)).toEqual({});
    const one = seat0([]);
    tap(one, one.one('Plains')); castTwo(one, forests(one, 1));
    expect(texts(one)).toBe('');
    expect(pool(one)).toEqual({});
  });
  it('a source that makes more than the cost: which of it stays', () => {
    const s = seat0(['Lab Well']);
    s.choose(0, '{R}');
    castTwo(s, { sources: [{ iid: s.one('Lab Well'), index: 0 }, ...forests(s, 1).sources] }); s.replies();
    expect(texts(s)).toMatch(/keep which mana floating/);
    expect(pool(s)).toEqual({ R: 1 });
  });
  it('"one mana of any color" of a triggered mana ability is chosen as it resolves (605.4a, 608.2d)', () => {
    const s = seat0(['Lab Sprawl']);
    s.choose(0, '{B}');
    tap(s, s.perms('Forest', 0)[0]); s.replies();
    expect(texts(s)).toMatch(/Lab Sprawl — add which mana/);
    expect(pool(s)).toEqual({ G: 1, B: 1 });
  });
  it('tapped to pay: asked only when some of it stays', () => {
    const s = seat0(['Lab Sprawl']);
    castTwo(s, forests(s, 1)); s.replies();
    expect(texts(s)).toBe('');
    expect(spells(s)).toHaveLength(1);
    expect(pool(s)).toEqual({});
    const x = seat0(['Lab Sprawl', 'Lab Sprawl']);
    x.choose(0, '{U}'); x.choose(0, '{R}');
    castTwo(x, forests(x, 1)); x.replies();
    expect(texts(x)).toMatch(/add which mana/);
    expect(pool(x)).not.toHaveProperty('any');
    expect(poolSize(pool(x))).toBe(1);
  });
  it('a triggered mana ability never leaves mana of no colour in the pool', () => {
    const s = seat0(['Lab Sprawl', 'Lab Sprawl']);
    tap(s, s.perms('Forest', 0)[0]); s.replies(); s.all_();
    expect(pool(s)).not.toHaveProperty('any');
  });
  it('leftovers: what is no better than another way is not a choice', () => {
    expect(leftovers({ W: 1, any: 1 }, parseCost('{1}'))).toEqual([{ any: 1 }]);
    expect(leftovers({ W: 1, G: 2 }, parseCost('{1}{G}'))).toHaveLength(2);
    expect(leftovers({ W: 1 }, parseCost('{1}{G}'))).toBeNull();
    expect(leftovers({ G: 1, U: 1, W: 1 }, parseCost('{G/W}{G/U}'))).toHaveLength(3);
  });
});

describe('every way of casting is a cast (601.2i)', () => {
  it('a given cast trigger: face down, and a prepared copy', () => {
    const s = table([{ battlefield: ['Rain of Riches', T, T, T], hand: ['Jeering Instigator'], library: ['Lab Elf'] }], [TREASURE]);
    cast(s, 'Jeering Instigator', 0, { faceDown: 'morph' }, [T, T, T]);
    expect(triggers(s).join()).toMatch(/cascade/i);
    expect(JSON.stringify(s.snap.stack)).not.toMatch(/Instigator/);
    s.all_();
    expect(s.where('Lab Elf')).not.toBe('You battlefield'); // its mana value is 0 (708.2a): nothing is less
    const p = table([{ battlefield: ['Rain of Riches', 'Studious First-Year', T, T], library: ['Lab Elf'] }], [TREASURE]);
    castPrepared(p, prepare(p, 'Studious First-Year'), [T, T]);
    expect(triggers(p).join()).toMatch(/cascade/i);
  });
  it('"the next spell you cast has cascade" is used by the next spell, whatever it is', () => {
    const s = table([{ battlefield: ['Studious First-Year', 'Forest'], hand: ['Bigger on the Inside', 'Lab Bear'], library: ['Lab Elf', 'Lab Elf'] }]);
    const iid = prepare(s, 'Studious First-Year');
    s.casts('Bigger on the Inside', 0, { at: 'Forest' }); s.all_();
    s.act({ kind: 'activate', seat: 0, iid: s.one('Forest'), index: 1, pay: { self: true } }, 'use'); s.replies(); s.all_();
    castPrepared(s, iid);
    expect(triggers(s).join()).toMatch(/cascade/i);
    s.all_(); s.casts('Lab Bear', 0);
    expect(triggers(s).join()).not.toMatch(/cascade/i);
  });
  it('a permission for one spell is used by one cast face down', () => {
    const s = table([wilds(['Jeering Instigator'])]);
    exileThem(s);
    const iid = s.findAny('Jeering Instigator', 0);
    expect((s.snap.overlay.mayPlay ?? []).some((m: any) => m.iids.includes(iid))).toBe(true);
    s.casts('Jeering Instigator', 0, { faceDown: 'morph', from: 'exile' });
    expect(spells(s)).toHaveLength(1);
    expect((s.snap.overlay.mayPlay ?? []).some((m: any) => m.iids.includes(iid))).toBe(false);
  });
  it('mana that can do something for the spell does it for one cast face down', () => {
    const s = table([{ battlefield: ['Lab Spring', 'Forest', 'Forest'], hand: ['Jeering Instigator'] }], [card('Lab Spring', 'Land', '', 0)]);
    s.behaviours['Lab Spring'] = record('Lab Spring', [{ kind: 'activated', isManaAbility: true, costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['G'], amount: 1 }, { kind: 'delayed', event: { on: 'mana_spent', what: { quantifier: 'a', noun: 'spell', types: ['creature'] } }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }] }]);
    cast(s, 'Jeering Instigator', 0, { faceDown: 'morph' }, ['Lab Spring', 'Forest', 'Forest']);
    expect(why(s)).toBe('');
    expect(triggers(s)).toHaveLength(1);
  });
  it('conspire, storm and replicate trigger when their copies must wait for targets or a payment (603.3b)', () => {
    const s = table([{ hand: ['Rally the Galadhrim'], battlefield: ['Llanowar Elves', 'Elvish Mystic', 'Forest', 'Forest', 'Forest', 'Island'] }]);
    s.choose(0, 'Llanowar Elves', 'Elvish Mystic');
    cast(s, 'Rally the Galadhrim', 0, {}, ['Forest', 'Forest', 'Forest', 'Island']); s.replies();
    expect(triggers(s).join()).toMatch(/conspire/);
  });
});

describe('where a spell goes when it leaves the stack', () => {
  const bounce = (s: any, name: string) => {
    s.prio(1); s.put('Sink into Stupor', 1, { face: 0 }, { pay: 'self', hold: true });
    s.reply(() => [spells(s).find((i) => i.source.name.startsWith(name)).id]); s.replies(); s.resolve();
  };
  it('cast with flashback, exile in place of a hand (702.34a)', () => {
    const s = table([{ graveyard: ['Faithless Looting'] }, { hand: ['Sink into Stupor'] }]);
    s.casts('Faithless Looting', 0, { alt: 'flashback' }); bounce(s, 'Faithless');
    expect(s.where('Faithless Looting')).toBe('You exile');
    expect(s.notes.join('\n')).toMatch(/exiled instead of returning to its owner's hand \(flashback, 702\.34a\)/);
  });
  it.each([[true, 'You command'], [false, 'You hand']])("a commander spell returned to hand: its owner is asked, %s (903.9b)", (say, at) => {
    for (const from of ['command', 'hand'] as const) {
      const s = table([{ command: ['Imoti, Celebrant of Bounty'] }, { hand: ['Sink into Stupor'] }]);
      if (from === 'hand') { s.setup({ type: 'move', seat: 0, iids: [s.findAny('Imoti, Celebrant of Bounty', 0)], to: 'hand' }); }
      if (say) s.yes(0); else s.no(0);
      s.casts('Imoti, Celebrant of Bounty', 0, { from }); bounce(s, 'Imoti');
      expect(texts(s)).toMatch(/command zone instead/);
      expect(s.where('Imoti, Celebrant of Bounty')).toBe(at);
    }
  });
});

describe('the classes stay closed: what the engine\'s own source may not say', () => {
  const src = (f: string) => readFileSync(join(__dirname, '../../../rules/engine', f), 'utf8');
  const live = src('live.ts');
  it('"you control" never reads one player\'s own list of permanents', () => {
    // A card stays in its owner's list whoever controls it: payment.ts `controlledBy`.
    for (const f of ['live.ts', 'altCosts.ts', 'costs.ts', 'combat.ts', 'payable.ts', 'timing.ts', 'restrictions.ts', 'manaSources.ts']) {
      const bad = src(f).split('\n').filter((l) => /players\[[^\]]+\]\??\.zones\.battlefield(?!\??\.?includes)/.test(l) && !/includes\(/.test(l));
      expect({ f, bad }).toEqual({ f, bad: [] });
    }
  });
  it('a cost asks what is free for this payment, and life through the ledger', () => {
    const pay = live.slice(live.indexOf('private payCosts('), live.indexOf('  activate(...how'));
    expect(pay).not.toMatch(/[^.]cantPayLife\(/);
    // Every pick that takes something says how; what only names a permanent (a counter put, a choice) has no `how`.
    const taking = pay.split('\n').filter((l) => /= pick\(/.test(l) && !/costChoose/.test(l));
    expect(taking.length).toBeGreaterThanOrEqual(5);
    expect(taking.filter((l) => !/'(tap|give)'\)/.test(l))).toEqual([]);
  });
  it('one place tells the table a spell was cast', () => {
    expect(live.match(/kind: 'cast', seat, iid, obj:/g)).toHaveLength(2); // both in `becameCast`: the event, and the one its keywords are judged by
    expect(live.match(/this\.becameCast\(/g)).toHaveLength(3); // as printed, face down, a prepared copy
  });
});
