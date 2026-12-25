/**
 * Interactions council, play 3: what the played scenes got wrong, as classes, with made-up cards.
 *  - P3-01: a permission to play a card belongs to the object it was given for (400.7, 406.7): any zone change ends it;
 *  - P3-02: an answer that breaks a limit the question states is refused (608.2d), and the plain answer keeps to it;
 *  - P3-03: the targets of a triggered ability are never taken back, and the ability never lost (603.3d);
 *  - P3-04: "partner with": the target player may search (702.124j);
 *  - P3-05: nothing to copy, nothing asked.
 */
import { defaultAnswer } from '@/rules/engine/sandbox';
import { apply } from '@/game';
import type { Ability, Effect, ObjectSpec } from '@/rules/behaviour/types';
import {
  cast, commander, deploy, etb, kw, LiveTable, nameOf, names, notes, offered, picking, rec, settle, setup, spell, table, toStep, toTurn, where, type CardSpec, type Q,
} from './liveZonesKit';

const target: ObjectSpec = { quantifier: 'target', types: ['creature'] };
const airbend = { kind: 'keyword_action', name: 'airbend', rule: '701.65', what: { quantifier: 'up_to_target', count: 1, notThis: true, anyOf: [{ quantifier: 'up_to_target', types: ['creature'] }, { quantifier: 'up_to_target', noun: 'spell' }] } } as unknown as Effect;
const ROGUE = 'Sly Rogue // Quick Gain';
const CARDS: Record<string, CardSpec> = {
  Monk: ['Creature — Monk', '', ['2', '2'], 3, '{2}{W}'],
  Warden: ['Creature — Bird', '', ['2', '2'], 3, '{1}{W}{W}'],
  Boss: ['Legendary Creature — Bird Knight', '', ['2', '3'], 3, '{1}{W}{U}'],
  Banish: ['Instant', '', undefined, 1, '{W}'],
  Spark: ['Sorcery', '', undefined, 1, '{R}'],
  Prospect: ['Sorcery', '', undefined, 1, '{R}'],
  Herder: ['Creature — Angel', 'Flying\nWarp {1}{W}', ['3', '2'], 5, '{3}{W}{W}'],
  Plotter: ['Creature — Beast', '', ['3', '3'], 4, '{3}{G}'],
  [ROGUE]: ['Creature — Faerie Rogue // Instant — Adventure', 'Flash\n//\nYou gain 3 life.', ['3', '1'], 3, '{1}{U}{U} // {1}{U}'],
  Cage: ['Enchantment', '', undefined, 3, '{2}{W}'],
  Raze: ['Instant', '', undefined, 1, '{W}'],
  Cull: ['Sorcery', '', undefined, 3, '{1}{W}{W}'],
  Hunt: ['Sorcery', '', undefined, 4, '{3}{G}'],
  Whelp: ['Creature — Dragon', '', ['1', '1'], 2, '{1}{R}'],
  Drake: ['Creature — Dragon', '', ['3', '3'], 4, '{3}{R}'],
  Pirate: ['Creature — Pirate', '', ['2', '3'], 3, '{2}{U}'],
  Tunnel: ['Sorcery', '', undefined, 2, '{1}{U}'],
  Wagon: ['Artifact — Vehicle', '', ['4', '4'], 3, '{3}'],
  Raiser: ['Sorcery', '', undefined, 4, '{3}{B}'],
  Stinger: ['Creature — Insect', '', ['1', '1'], 2, '{1}{B}'],
  Helper: ['Creature — Cleric', '', ['1', '1'], 2, '{1}{W}'],
  Twin: ['Legendary Creature — Elf', '', ['1', '1'], 2, '{1}{G}'],
  Other: ['Legendary Creature — Elf', '', ['1', '1'], 2, '{1}{G}'],
  Mimic: ['Creature — Shapeshifter', '', ['0', '1'], 2, '{1}{U}'],
};
const RECORDS = {
  Monk: rec('Monk', [kw('flash'), etb([airbend])]),
  Warden: rec('Warden', [kw('flash'), etb([{ kind: 'exile', what: { quantifier: 'target', noun: 'spell' } }, { kind: 'keyword_action', name: 'plot', what: { quantifier: 'that' }, rule: '702.170' } as never])]),
  Banish: spell('Banish', [{ kind: 'exile', what: target } as Effect]),
  Spark: spell('Spark', [{ kind: 'gain_life', who: 'you', amount: 1 }]),
  Prospect: spell('Prospect', [{ kind: 'impulse', who: 'you', from: 'you', amount: 1, mode: 'play', until: 'until_end_of_your_next_turn' } as Effect]),
  Plotter: rec('Plotter', [kw('plot', '{1}{G}')]),
  Cage: rec('Cage', [etb([{ kind: 'exile', what: { ...target, controller: 'opponent' }, until: 'source_leaves' } as Effect])]),
  Raze: spell('Raze', [{ kind: 'destroy', what: { quantifier: 'target', types: ['enchantment'] } } as Effect]),
  Cull: spell('Cull', [{ kind: 'sacrifice_rest', who: 'each_player', among: { quantifier: 'each', types: ['creature'] }, keep: [{ quantifier: 'any_number', types: ['creature'], totalPower: { op: '<=', value: 4 } }] } as Effect]),
  Hunt: spell('Hunt', [{ kind: 'search_library', who: 'you', what: { quantifier: 'a', noun: 'card', subtypes: ['Dragon'], count: 3, differentNames: true }, to: 'hand', upTo: true, reveal: true, shuffle: true } as Effect]),
  Pirate: rec('Pirate', [etb([{ kind: 'tap', what: { quantifier: 'any_number_target', types: ['creature'], notThis: true, differentControllers: true } } as Effect])]),
  Tunnel: spell('Tunnel', [{ kind: 'tap', what: { quantifier: 'target', count: 2, types: ['creature'], controller: 'you', shareCreatureType: true } } as Effect]),
  Wagon: rec('Wagon', [kw('crew', '3')]),
  Raiser: spell('Raiser', [{ kind: 'move', what: { quantifier: 'any_number_target', noun: 'card', types: ['creature'], zone: 'graveyard', controller: 'you', totalManaValue: { op: '<=', value: 4 } }, from: 'graveyard', to: 'battlefield' } as Effect]),
  Stinger: rec('Stinger', [etb([{ kind: 'destroy', what: { ...target, controller: 'opponent' } } as Effect])]),
  Helper: rec('Helper', [etb([{ kind: 'destroy', what: { quantifier: 'up_to_target', count: 1, types: ['creature'], controller: 'opponent' } } as Effect])]),
  Twin: rec('Twin', [kw('partner with', 'Other')]),
  Mimic: rec('Mimic', [{ kind: 'replacement', effect: { kind: 'enters_as_copy', of: { quantifier: 'a', types: ['creature'] }, optional: true } } as unknown as Ability]),
};
const answer = (g: LiveTable, a: unknown) => g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: a as never });
/** Pass priority until something is asked (or nothing is left on the stack). */
const toQuestion = (g: LiveTable) => { for (let i = 0; i < 24 && !g.snap.pending && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); return g; };
const grants = (g: LiveTable) => (g.snap.overlay.mayPlay ?? []).flatMap((m) => m.iids.map((i) => nameOf(g, i)));
const inExile = (g: LiveTable, name: string, seat = 0) => g.t.players[seat].zones.exile.find((i) => nameOf(g, i) === name)!;
/** A move by hand, through the engine: the card is a new object where it lands. */
const byHand = (g: LiveTable, iid: string, ...to: string[]) => g.act({ kind: 'manual', seat: 0, events: to.map((z) => ({ type: 'move', seat: g.t.cards[iid].owner, iids: [iid], to: z })) } as never);

describe('IC-P3-01: a permission to play a card ends as it changes zones (400.7, 406.7, 903.9a)', () => {
  const airbent = (toCommand: boolean) => {
    const g = table(CARDS, [['Monk'], ['Boss']], RECORDS);
    const boss = commander(g, 'Boss', 1);
    deploy(g, boss);
    g.act({ kind: 'start' });
    cast(g, 'Monk');
    settle(g, (q) => (q.kind === 'may' ? toCommand : picking(g, 'Boss')(q)));
    return { g, boss };
  };
  it('airbent and moved to the command zone: its own cost again, not {2}', () => {
    const { g, boss } = airbent(true);
    expect(names(g, 'command', 1)).toEqual(['Boss']);
    expect(grants(g)).toEqual([]);
    toTurn(g, 1);
    g.act({ kind: 'cast', seat: 1, iid: boss, pay: { sources: [] } });
    // Its own {1}{W}{U}, and {2} for the time it left the command zone already (903.8).
    expect(notes(g)).toMatch(/no mana was paid for \{3\}\{W\}\{U\}/);
    expect(notes(g)).not.toMatch(/no mana was paid for \{2\}/);
  });
  it('airbent and left in exile: {2}, as before', () => {
    const { g } = airbent(false);
    expect(names(g, 'exile', 1)).toEqual(['Boss']);
    expect(grants(g)).toEqual(['Boss']);
  });
  it('a commander spell exiled and plotted, then moved to the command zone: not free from there', () => {
    const g = table(CARDS, [['Warden'], ['Boss']], RECORDS);
    const boss = commander(g, 'Boss', 1);
    g.act({ kind: 'start' });
    toTurn(g, 1);
    g.act({ kind: 'cast', seat: 1, iid: boss, pay: { self: true } });
    const id = g.snap.stack.items[0].id;
    g.act({ kind: 'pass', seat: 1 });
    cast(g, 'Warden');
    settle(g, (q) => (q.kind === 'may' ? true : picking(g, id)(q)));
    expect(names(g, 'command', 1)).toEqual(['Boss']);
    expect(grants(g)).toEqual([]);
  });
  const kinds: [string, (g: LiveTable) => string][] = [
    ['airbend', (g) => { g.put(1, 'Bear'); g.act({ kind: 'start' }); cast(g, 'Monk'); settle(g, picking(g, 'Bear')); return inExile(g, 'Bear', 1); }],
    ['plot', (g) => {
      g.act({ kind: 'start' });
      const index = g.behaviourOf('Plotter')!.faces[0].abilities.findIndex((a) => a.kind === 'activated');
      g.act({ kind: 'activate', seat: 0, iid: g.hand('Plotter'), index, pay: { self: true } }); settle(g); return inExile(g, 'Plotter');
    }],
    ['an impulse draw', (g) => { setup(g, { type: 'move', seat: 0, iids: [g.hand('Ogre')], to: 'library', where: 'top' }); g.act({ kind: 'start' }); g.act({ kind: 'manual', seat: 0, events: [] } as never); cast(g, 'Prospect'); settle(g); return g.t.players[0].zones.exile[0]; }],
    ['warp', (g) => { g.act({ kind: 'start' }); g.act({ kind: 'cast', seat: 0, iid: g.hand('Herder'), info: { alt: 'warp' }, pay: { self: true } }); settle(g); toStep(g, 'end'); settle(g); return inExile(g, 'Herder'); }],
  ];
  it.each(kinds)('%s: lost when the card leaves exile and comes back', (_kind, make) => {
    const g = table(CARDS, [['Monk', 'Plotter', 'Prospect', 'Herder', 'Ogre'], ['Bear']], RECORDS, false);
    const iid = make(g);
    expect(g.snap.overlay.mayPlay?.some((m) => m.iids.includes(iid))).toBe(true);
    byHand(g, iid, 'graveyard', 'exile');
    expect(g.snap.overlay.mayPlay?.some((m) => m.iids.includes(iid)) ?? false).toBe(false);
  });
  it('a permission given in the same events as the move stays: an airbent spell cast from exile and airbent again', () => {
    const g = table(CARDS, [['Monk', 'Monk'], ['Bear']], RECORDS, false);
    g.put(1, 'Bear');
    g.act({ kind: 'start' });
    cast(g, 'Monk'); settle(g, picking(g, 'Bear'));
    toTurn(g, 1);
    g.act({ kind: 'cast', seat: 1, iid: inExile(g, 'Bear', 1), pay: { self: true } });
    const id = g.snap.stack.items[0].id;
    g.act({ kind: 'pass', seat: 1 });
    cast(g, 'Monk'); settle(g, picking(g, id));
    expect(names(g, 'exile', 1)).toEqual(['Bear']);
    expect(grants(g)).toEqual(['Bear']);
  });
  it('a card cast from its adventure and exiled again is not "on an adventure" (716.3d)', () => {
    const g = table(CARDS, [[ROGUE, 'Banish'], []], RECORDS, false);
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand(ROGUE), info: { half: 1 }, pay: { self: true } }); settle(g);
    const rogue = inExile(g, ROGUE);
    expect(g.snap.adventures).toEqual([rogue]);
    g.act({ kind: 'cast', seat: 0, iid: rogue, pay: { self: true } }); settle(g);
    cast(g, 'Banish', 0, [rogue]); settle(g);
    expect(names(g, 'exile')).toEqual([ROGUE]);
    expect(g.snap.adventures ?? []).toEqual([]);
    // Nothing lets them cast it now: the engine asks for the card that would (601.3), and "no" refuses.
    g.act({ kind: 'cast', seat: 0, iid: rogue, info: { half: 0 }, pay: { self: true } });
    expect(g.question?.text).toMatch(/nothing the engine sees lets you cast/);
    expect(g.refusal({ kind: 'answer', seat: 0, answer: false })).toMatch(/601\.3/);
  });
  it('"exile it until this leaves": a card that left exile and came back isn\'t returned (610.3)', () => {
    const scene = (moved: boolean) => {
      const g = table(CARDS, [['Cage', 'Raze'], ['Bear']], RECORDS, false);
      g.put(1, 'Bear');
      g.act({ kind: 'start' });
      cast(g, 'Cage'); settle(g, picking(g, 'Bear'));
      expect(names(g, 'exile', 1)).toEqual(['Bear']);
      if (moved) byHand(g, inExile(g, 'Bear', 1), 'graveyard', 'exile');
      cast(g, 'Raze', 0, [g.field('Cage')[0]]); settle(g);
      return where(g, 'Bear')?.zone;
    };
    expect([scene(false), scene(true)]).toEqual(['battlefield', 'exile']);
  });
});

describe('IC-P3-02: a choice over a stated limit is refused, never replaced (608.2d)', () => {
  it('"keep any number with total power 4 or less": 6 is refused with the sum; the question stays; the plain answer keeps the most creatures', () => {
    const g = table(CARDS, [['Cull', 'Bear', 'Bear'], ['Ogre', 'Bear', 'Elf']], RECORDS);
    g.put(0, 'Bear', 'Bear').put(1, 'Ogre', 'Bear', 'Elf');
    g.act({ kind: 'start' });
    cast(g, 'Cull'); toQuestion(g);
    answer(g, offered(g));
    expect(g.snap.pending?.seat).toBe(1);
    const q = g.question as Extract<Q, { kind: 'choose_objects' }>;
    expect(q.total).toMatchObject({ stat: 'power', op: '<=', value: 4 });
    expect(Object.values(q.total!.of).sort()).toEqual([1, 2, 4]);
    expect(g.refusal({ kind: 'answer', seat: 1, answer: q.among })).toMatch(/powers add up to 7/);
    expect(defaultAnswer(q)).toEqual([g.field('Bear', 1)[0], g.field('Elf', 1)[0]]);
    answer(g, [g.field('Bear', 1)[0], g.field('Elf', 1)[0]]);
    settle(g);
    expect([names(g, 'battlefield', 0).sort(), names(g, 'battlefield', 1).sort()]).toEqual([['Bear', 'Bear'], ['Bear', 'Elf']]);
    expect(notes(g)).not.toMatch(/fix by hand/);
  });
  it('keeping none is still allowed, and says "creatures" even when there is one', () => {
    const g = table(CARDS, [['Cull'], ['Bear']], RECORDS);
    g.put(1, 'Bear');
    g.act({ kind: 'start' });
    cast(g, 'Cull'); toQuestion(g);
    expect(g.question!.text).toMatch(/any number of creatures/);
    answer(g, []); settle(g);
    expect(names(g, 'graveyard', 1)).toEqual(['Bear']);
  });
  it('a search for cards with different names: two of a name are refused; the plain answer has one of each', () => {
    const g = table(CARDS, [['Hunt', 'Whelp', 'Whelp', 'Drake'], []], RECORDS, false);
    setup(g, { type: 'move', seat: 0, iids: g.t.players[0].zones.hand.filter((i) => nameOf(g, i) !== 'Hunt'), to: 'library' });
    g.act({ kind: 'start' });
    cast(g, 'Hunt'); toQuestion(g);
    const q = g.question as Extract<Q, { kind: 'search' }>;
    expect(q.distinct?.by).toBe('name');
    const whelps = q.among.filter((i) => nameOf(g, i) === 'Whelp');
    expect(g.refusal({ kind: 'answer', seat: 0, answer: whelps })).toMatch(/different names/);
    expect((defaultAnswer(q) as string[]).map((i) => nameOf(g, i)).sort()).toEqual(['Drake', 'Whelp']);
  });
  it('targets: "at most one for each player" and a total mana value travel with the question', () => {
    const g = table(CARDS, [['Pirate', 'Raiser', 'Ogre', 'Bear'], ['Bear', 'Elf']], RECORDS);
    g.put(1, 'Bear', 'Elf');
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Ogre'), g.hand('Bear')], to: 'graveyard' });
    g.act({ kind: 'start' });
    cast(g, 'Pirate'); toQuestion(g);
    expect(g.question).toMatchObject({ distinct: { by: 'player' } });
    expect(g.refusal({ kind: 'answer', seat: 0, answer: offered(g) })).toMatch(/at most one for each player/);
    answer(g, []); settle(g);
    cast(g, 'Raiser');
    expect(g.question).toMatchObject({ total: { stat: 'mana_value', op: '<=', value: 4 } });
    expect(g.refusal({ kind: 'answer', seat: 0, answer: offered(g) })).toBeTruthy();
  });
  it('two targets that share a type: the plain answer is a legal pair; with no such pair the spell can\'t be cast', () => {
    const g = table(CARDS, [['Tunnel', 'Elf', 'Whelp', 'Drake'], []], RECORDS);
    g.put(0, 'Elf', 'Whelp', 'Drake');
    g.act({ kind: 'start' });
    cast(g, 'Tunnel');
    const plain = defaultAnswer(g.question!) as string[];
    expect(plain.map((i) => nameOf(g, i)).sort()).toEqual(['Drake', 'Whelp']);
    answer(g, plain); settle(g);
    const h = table(CARDS, [['Tunnel', 'Elf', 'Bear'], []], RECORDS);
    h.put(0, 'Elf', 'Bear');
    h.act({ kind: 'start' });
    expect(h.refusal({ kind: 'cast', seat: 0, iid: h.hand('Tunnel'), pay: { self: true } })).toMatch(/601\.2c/);
  });
  it('crew: the question carries the power still needed, and the plain answer pays it', () => {
    const g = table(CARDS, [['Wagon', 'Elf', 'Elf', 'Bear'], []], RECORDS);
    g.put(0, 'Wagon', 'Elf', 'Elf', 'Bear');
    g.act({ kind: 'start' });
    const index = g.behaviourOf('Wagon')!.faces[0].abilities.findIndex((a) => a.kind === 'activated');
    g.act({ kind: 'activate', seat: 0, iid: g.field('Wagon')[0], index } as never);
    const q = g.question as Extract<Q, { kind: 'choose_objects' }>;
    expect(q.total).toMatchObject({ stat: 'power', op: '>=', value: 3 });
    expect(g.refusal({ kind: 'answer', seat: 0, answer: [g.field('Elf')[0]] })).toBeTruthy();
    const sum = (defaultAnswer(q) as string[]).reduce((n, i) => n + (q.total!.of[i] ?? 0), 0);
    expect(sum).toBeGreaterThanOrEqual(3);
  });
});

describe('IC-P3-03: the targets of a triggered ability are chosen, never taken back (603.3d)', () => {
  const asked = (who = 'Stinger') => {
    const g = table(CARDS, [[who], ['Bear', 'Ogre'], []], RECORDS);
    g.put(1, 'Bear', 'Ogre');
    g.act({ kind: 'start' });
    cast(g, who); toQuestion(g);
    expect(g.snap.pending?.kind).toBe('targets');
    return g;
  };
  it('cancel is refused; the question stays and the trigger still happens', () => {
    const g = asked();
    expect(g.refusal({ kind: 'cancel', seat: 0 })).toMatch(/603\.3d/);
    answer(g, [g.field('Bear', 1)[0]]); settle(g);
    expect(names(g, 'graveyard', 1)).toEqual(['Bear']);
  });
  it('another player can\'t drop it (nor any other question that isn\'t theirs)', () => {
    const g = asked();
    expect(g.refusal({ kind: 'cancel', seat: 1 })).toMatch(/another player/);
    const h = table(CARDS, [['Cull', 'Bear'], ['Ogre']], RECORDS);
    h.put(0, 'Bear').put(1, 'Ogre');
    h.act({ kind: 'start' });
    cast(h, 'Cull'); toQuestion(h);
    expect(h.refusal({ kind: 'cancel', seat: 1 })).toMatch(/another player/);
  });
  it('"up to one target": none may be chosen, and the refusal says so', () => {
    const g = asked('Helper');
    expect(g.refusal({ kind: 'cancel', seat: 0 })).toMatch(/or none/);
    answer(g, []); settle(g);
    expect(names(g, 'battlefield', 1).sort()).toEqual(['Bear', 'Ogre']);
  });
  it('the engine stopped at such a question (an older game): resuming asks it again instead of losing the trigger', () => {
    const g = asked();
    const snap = JSON.parse(JSON.stringify(g.snap));
    delete snap.pending; snap.private = {}; snap.stuck = { text: 'x' };
    g.t = apply(g.t, { type: 'rules', state: snap, note: '' } as never);
    g.act({ kind: 'resume', seat: 0 });
    expect(g.snap.pending?.kind).toBe('targets');
    answer(g, [g.field('Ogre', 1)[0]]); settle(g);
    expect(names(g, 'graveyard', 1)).toEqual(['Ogre']);
  });
  it('a spell that asks for its target as it is cast can still be taken back', () => {
    const g = table(CARDS, [['Banish'], ['Bear', 'Ogre']], RECORDS);
    g.put(1, 'Bear', 'Ogre');
    g.act({ kind: 'start' });
    cast(g, 'Banish');
    g.act({ kind: 'cancel', seat: 0 });
    expect(g.snap.pending).toBeFalsy();
    expect(names(g, 'hand')).toContain('Banish');
  });
});

describe('IC-P3-04: "partner with": the target player may search (702.124j)', () => {
  const scene = (yes: boolean) => {
    const g = table(CARDS, [['Twin'], ['Other']], RECORDS, false);
    setup(g, { type: 'move', seat: 1, iids: [g.hand('Other', 1)], to: 'library' });
    g.act({ kind: 'start' });
    cast(g, 'Twin'); toQuestion(g);
    answer(g, ['p1']); toQuestion(g);
    expect(g.snap.pending?.seat).toBe(1);
    expect(g.question?.kind).toBe('may');
    const before = [...g.t.players[1].zones.library];
    answer(g, yes); settle(g, picking(g, 'Other'));
    return { g, same: JSON.stringify(before) === JSON.stringify(g.t.players[1].zones.library) };
  };
  it('declined: no search, no shuffle', () => { const { g, same } = scene(false); expect(same).toBe(true); expect(names(g, 'hand', 1)).toEqual([]); });
  it('accepted: the named card goes to that player\'s hand', () => { expect(names(scene(true).g, 'hand', 1)).toEqual(['Other']); });
});

it('IC-P3-05: "may enter as a copy" with nothing to copy asks nothing', () => {
  const g = table(CARDS, [['Mimic'], []], RECORDS);
  g.act({ kind: 'start' });
  cast(g, 'Mimic'); toQuestion(g);
  expect(g.snap.pending).toBeFalsy();
  expect(names(g, 'battlefield')).toEqual(['Mimic']);
});
