/**
 * Rules council, block B13d (CR 702.151 onward, keyword abilities): each finding the review agreed
 * with, pinned on the phone path with made-up cards.
 */
import { altCosts } from '@/rules/engine/altCosts';
import { cast, chars, type CardSpec, etb, kw, names, notes, picking, rec, settle, setup, table, toTurn, where, type LiveTable } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Adept: ['Creature — Monk', 'Firebending 2', ['2', '2'], 2],
  Kindle: ['Instant', 'Target creature gains firebending 2 until end of turn.', undefined, 1],
  Stoke: ['Instant', 'Target creature gains firebending 3 until end of turn.', undefined, 1],
  Brood: ['Creature — Insect', 'Offspring {2}', ['3', '2'], 2, '{1}{G}'],
  Hulk: ['Artifact Creature — Construct', 'Prototype {2}{R} — 2/1', ['6', '5'], 7, '{7}'],
  Twin: ['Sorcery', "Create a token that's a copy of target creature.", undefined, 1],
  Lurker: ['Creature — Ninja', 'Sneak {1}', ['3', '1'], 4, '{3}{B}'],
  Warden: ['Creature — Bird', 'Flash\nWhen this creature enters, exile target spell. It becomes plotted.', ['2', '2'], 2],
  Rite: ['Sorcery', 'You gain 3 life.', undefined, 3, '{2}{W}'],
  Dock: ['Artifact — Spacecraft', 'Station', undefined, 2],
  Rallier: ['Creature — Soldier', 'Mobilize 2', ['2', '2'], 2],
  Racer: ['Creature — Goblin', 'Max speed — Flying', ['2', '2'], 2],
  Giver: ['Creature — Bear', 'Gift a card\nWhen this creature enters, if the gift was promised, you gain 2 life.', ['2', '2'], 2],
  Pact: ['Sorcery', 'Bargain\nYou gain 1 life. If this spell was bargained, you gain 3 life.', undefined, 1],
};
const RECORDS = {
  Adept: rec('Adept', [kw('firebending', '2')]),
  Kindle: rec('Kindle', [{ kind: 'spell', effects: [{ kind: 'grant', what: { quantifier: 'target', types: ['creature'] }, keywords: ['firebending 2'], duration: 'end_of_turn' }] }]),
  Stoke: rec('Stoke', [{ kind: 'spell', effects: [{ kind: 'grant', what: { quantifier: 'target', types: ['creature'] }, keywords: ['firebending 3'], duration: 'end_of_turn' }] }]),
};
const WARDEN = rec('Warden', [kw('flash'), etb([{ kind: 'exile', what: { quantifier: 'target', noun: 'spell' } }, { kind: 'keyword_action', name: 'plot', what: { quantifier: 'that' }, rule: '702.170' } as never])]);
const zone = (g: LiveTable, name: string) => where(g, name)?.zone ?? null;
const onField = (g: LiveTable, name: string, seat = 0) => g.t.players[seat].zones.battlefield.filter((i) => g.t.defs[g.t.cards[i].defId]?.name === name);
/** Seat 0 attacks seat 1 with the named creatures, then both pass until the declare blockers step (no blocks). */
const attackTo = (g: LiveTable, attackers: string[], until: 'declare_attackers' | 'declare_blockers' = 'declare_blockers') => {
  g.act({ kind: 'advance', seat: 0, until: 'beginning_of_combat' } as never);
  settle(g);
  g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: attackers.map((n) => ({ iid: g.find(0, n, 'battlefield'), defender: 1 })) } as never);
  if (until === 'declare_attackers') return g;
  g.act({ kind: 'hold', seat: 0 } as never);
  for (let i = 0; i < 20 && !(g.t.step === 'declare_blockers' && !g.snap.pending && !g.snap.stack.items.length); i++) {
    if (g.snap.pending) g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: [] as never });
    else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
  }
  return g;
};

describe('B13d-01: a given instance of a triggered keyword it already has in print is a second ability (603.2c, 702.189a)', () => {
  const start = (spellName: string) => {
    const g = table(CARDS, [['Adept', spellName], []], RECORDS);
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Adept')], to: 'battlefield' });
    g.act({ kind: 'start' });
    return g;
  };
  const triggersOnAttack = (g: LiveTable) => { attackTo(g, ['Adept'], 'declare_attackers'); const q = g.question; if (q?.kind === 'order_items') g.act({ kind: 'answer', seat: 0, answer: q.items.map((x) => x.id) }); return g.stackNames().filter((n) => /Adept/.test(n)).length; };
  it('printed alone: one trigger', () => {
    const g = table(CARDS, [['Adept'], []], RECORDS);
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Adept')], to: 'battlefield' });
    g.act({ kind: 'start' });
    expect(triggersOnAttack(g)).toBe(1);
  });
  it('printed, and given the same number: two triggers', () => {
    const g = start('Kindle');
    cast(g, 'Kindle', 0, [g.find(0, 'Adept', 'battlefield')]); settle(g);
    expect(triggersOnAttack(g)).toBe(2);
  });
  it('printed, and given another number: two triggers', () => {
    const g = start('Stoke');
    cast(g, 'Stoke', 0, [g.find(0, 'Adept', 'battlefield')]); settle(g);
    expect(triggersOnAttack(g)).toBe(2);
  });
});

describe('B13d-02: offspring is an optional additional cost; paid, the permanent makes a 1/1 token copy of itself (702.175a)', () => {
  const start = () => { const g = table(CARDS, [['Brood'], []]); g.act({ kind: 'start' }); return g; };
  it('asked as it is cast; paid: a 1/1 token copy beside the 3/2', () => {
    const g = start();
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Brood'), pay: { self: true } });
    expect(g.snap.pending?.text).toMatch(/offspring cost \{2\}/);
    g.act({ kind: 'answer', seat: 0, answer: true as never });
    expect(g.snap.stack.items[0]?.cast?.offspring).toBe(true);
    settle(g);
    const both = onField(g, 'Brood');
    expect(both.map((i) => `${chars(g, i)?.power}/${chars(g, i)?.toughness}${g.t.cards[i].isToken ? ' token' : ''}`).sort()).toEqual(['1/1 token', '3/2']);
  });
  it('not paid: no token', () => {
    const g = start();
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Brood'), pay: { self: true } });
    g.act({ kind: 'answer', seat: 0, answer: false as never });
    settle(g);
    expect(onField(g, 'Brood')).toHaveLength(1);
  });
});

describe('B13d-03: a prototype card may be cast prototyped: its other mana cost, colour and size (702.160a)', () => {
  it('offered with its cost; the permanent is the small red one, and a copy of it too', () => {
    const g = table(CARDS, [['Hulk', 'Twin'], []]);
    g.act({ kind: 'start' });
    const iid = g.hand('Hulk');
    expect(altCosts({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf, 0, iid).map((a) => [a.alt, a.mana])).toEqual([['prototype', '{2}{R}']]);
    g.act({ kind: 'cast', seat: 0, iid, info: { alt: 'prototype' }, pay: { self: true } });
    settle(g);
    const me = chars(g, where(g, 'Hulk')!.iid);
    expect([me?.power, me?.toughness, me?.colors, me?.manaValue]).toEqual([2, 1, ['R'], 3]);
    cast(g, 'Twin', 0, [where(g, 'Hulk')!.iid]); settle(g);
    expect(onField(g, 'Hulk').map((i) => `${chars(g, i)?.power}/${chars(g, i)?.toughness} mv${chars(g, i)?.manaValue}`)).toEqual(['2/1 mv3', '2/1 mv3']);
  });
  it('cast for its mana cost: the big colourless one', () => {
    const g = table(CARDS, [['Hulk'], []]);
    g.act({ kind: 'start' });
    cast(g, 'Hulk'); settle(g);
    const me = chars(g, where(g, 'Hulk')!.iid);
    expect([me?.power, me?.toughness, me?.colors, me?.manaValue]).toEqual([6, 5, [], 7]);
  });
});

describe('B13d-04: sneak: in your declare blockers step, for its cost and an unblocked attacker returned to hand; it enters tapped and attacking (702.190)', () => {
  const start = () => {
    const g = table(CARDS, [['Lurker', 'Bear'], []], {}, false);
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Bear')], to: 'battlefield' });
    g.act({ kind: 'start' });
    return g;
  };
  it('not offered in a main phase, and refused there', () => {
    const g = start();
    expect(altCosts({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf, 0, g.hand('Lurker'))).toEqual([]);
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Lurker'), info: { alt: 'sneak' }, pay: { self: true } })).toMatch(/can't be cast that way now/);
  });
  it('with an unblocked attacker: the attacker goes back to hand, the creature enters tapped and attacking the same player', () => {
    const g = attackTo(start(), ['Bear']);
    expect(altCosts({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf, 0, g.hand('Lurker')).map((a) => [a.alt, a.mana])).toEqual([['sneak', '{1}']]);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Lurker'), info: { alt: 'sneak' }, pay: { self: true } });
    expect(names(g, 'hand')).toContain('Bear');
    settle(g, picking(g));
    const iid = where(g, 'Lurker')!.iid;
    expect(zone(g, 'Lurker')).toBe('battlefield');
    expect(g.t.cards[iid].tapped).toBe(true);
    // (Nobody had anything to do: the engine went on through combat damage: 3 from the creature that sneaked in, none from the Bear.)
    expect(g.t.players.map((p) => p.life)).toEqual([40, 37]);
    expect(notes(g)).toMatch(/enters tapped and attacking \(702\.190b\)/);
  });
});

describe('B13d-08: "if the gift was promised" and "if this spell was bargained" are known from the cast, never asked (702.174k, 702.166c)', () => {
  const asked: string[] = [];
  const answering = (g: LiveTable, pick: boolean) => (q: NonNullable<LiveTable['question']>): unknown => { asked.push(g.snap.pending?.text ?? ''); return q.kind === 'choose_objects' ? (pick ? q.among.slice(0, 1) : []) : true; };
  it.each([[true, 42], [false, 40]])('gift promised %s: life %i, and the condition is not asked', (promised, life) => {
    asked.length = 0;
    const g = table(CARDS, [['Giver'], []]);
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Giver'), pay: { self: true } });
    settle(g, answering(g, promised));
    expect(g.t.players[0].life).toBe(life);
    expect(asked.filter((t) => /is it true/i.test(t))).toEqual([]);
    expect(notes(g)).not.toMatch(/by hand/);
  });
  it.each([[true, 44], [false, 41]])('bargained %s: life %i', (bargained, life) => {
    asked.length = 0;
    const g = table(CARDS, [['Pact', 'Relic'], []]);
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Relic')], to: 'battlefield' });
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Pact'), pay: { self: true } });
    settle(g, answering(g, bargained));
    expect(g.t.players[0].life).toBe(life);
    expect(asked.filter((t) => /is it true/i.test(t))).toEqual([]);
    expect(notes(g)).not.toMatch(/by hand/);
  });
});

describe('B13d-05: "it becomes plotted": its owner casts it free, in their own main phase with an empty stack, on a later turn (702.170c-d)', () => {
  it('exiled and plotted; refused the same turn; cast without paying on the owner\'s next turn', () => {
    const g = table(CARDS, [['Rite'], ['Warden']], { Warden: WARDEN }, false);
    g.act({ kind: 'start' });
    const rite = g.hand('Rite');
    g.act({ kind: 'cast', seat: 0, iid: rite, pay: { self: true } });
    g.act({ kind: 'pass', seat: 0 });
    g.act({ kind: 'cast', seat: 1, iid: g.hand('Warden', 1), pay: { self: true } });
    settle(g, picking(g));
    expect(zone(g, 'Rite')).toBe('exile');
    expect(notes(g)).toMatch(/Rite is plotted: its owner \(Gabo\) may cast it from exile without paying its mana cost/);
    expect(notes(g)).not.toMatch(/do it by hand/);
    expect(g.refusal({ kind: 'cast', seat: 0, iid: rite, pay: { self: true } })).toMatch(/on a later turn than it became plotted \(702\.170d\)/);
    toTurn(g, 0);
    g.act({ kind: 'cast', seat: 0, iid: rite, pay: { self: true } });
    expect(g.snap.pending).toBeFalsy();
    expect(g.snap.stack.items[0]?.cast?.free).toBe(true);
    settle(g);
    expect(g.t.players[0].life).toBe(43);
    expect(zone(g, 'Rite')).toBe('graveyard');
  });
});

describe('B13d-09: keywords the engine does not run say so; a max speed ability is not always on (702.178a)', () => {
  it('a made-up card with one of them: the general note as it is cast', () => {
    const g = table(CARDS, [['Rallier'], []]);
    g.act({ kind: 'start' });
    cast(g, 'Rallier'); settle(g);
    expect(notes(g)).toMatch(/Rallier has mobilize 2 \(702\.181\): the engine doesn't run this ability yet/);
  });
  it('max speed: the creature does not have the ability, and the card says it is by hand', () => {
    const g = table(CARDS, [['Racer'], []]);
    g.act({ kind: 'start' });
    cast(g, 'Racer'); settle(g);
    expect(chars(g, where(g, 'Racer')!.iid)?.keywords).toEqual([]);
    expect(notes(g)).toMatch(/Racer: the engine doesn't know part of this card yet — do it by hand: "Max speed — Flying"/);
  });
});

describe('B13d-10: station has its own refusal (702.184a)', () => {
  it('no creature picked: the message is about station, not saddle', () => {
    const g = table(CARDS, [['Dock', 'Bear'], []]);
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Dock'), g.hand('Bear')], to: 'battlefield' });
    g.act({ kind: 'start' });
    const index = (g.behaviours.Dock?.faces[0].abilities ?? []).findIndex((a) => a.kind === 'activated' && (a as { keyword?: string }).keyword === 'station');
    const go = () => { g.act({ kind: 'activate', seat: 0, iid: g.find(0, 'Dock', 'battlefield'), index, pay: { self: true } }); if (g.snap.pending) g.act({ kind: 'answer', seat: 0, answer: [] as never }); };
    expect(go).toThrow(/station — tap which creature\?/);
  });
});
