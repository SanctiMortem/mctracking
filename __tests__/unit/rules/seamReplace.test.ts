/**
 * Replacement effects do all they say (614.1a, 614.6), and what the engine doesn't carry out is said: the table of
 * rules/engine/replaceTable.ts against every form a record can take. And the memory that looks back: over the last turn,
 * over what this resolution did, over the players of a "for each player".
 */
import { Seam, type SeamScene } from '../../../rules/scripts/seams/kit';
import { UNIONS } from '../../../rules/behaviour/validate';
import { INSTEAD, MULTIPLY, leftToPlayers } from '../../../rules/engine/replaceTable';
import { unparsedParts } from '../../../rules/engine/unknown';
import { evalCondition } from '../../../rules/engine/conditions';
import { keptOfLastTurn } from '../../../rules/stack/triggers';
import type { CardDef } from '../../../game/types';
import type { CardBehaviour, ReplacementEffect } from '../../../rules/behaviour/types';

jest.setTimeout(180000);
beforeAll(() => { jest.spyOn(console, 'log').mockImplementation(() => {}); });
afterAll(() => { jest.restoreAllMocks(); });

const card = (name: string, typeLine: string, oracleText = '', o: Partial<CardDef> = {}): CardDef => ({ id: name, name, typeLine, oracleText, power: null, toughness: null, manaCost: '{1}', manaValue: 1, colors: [], imageNormal: null, imageSmall: null, ...o }) as unknown as CardDef;
const rec = (name: string, abilities: unknown[]): CardBehaviour => ({ oracleId: name, name, faces: [{ name, abilities }], source: 'council', version: 1, schema: 1 }) as unknown as CardBehaviour;
const MADE = [
  card('Lab Heal', 'Sorcery', 'You gain 3 life.'), card('Lab Hurt', 'Sorcery', 'Target player loses 3 life.'), card('Lab Grind', 'Sorcery', 'Target player mills two cards.'),
  card('Lab Sprout', 'Sorcery', 'Create a 1/1 green Saproling creature token.'), card('Lab Study', 'Sorcery', 'Draw two cards.'), card('Lab Grow', 'Sorcery', 'Put a +1/+1 counter on target creature.'),
  card('Lab Breed', 'Sorcery', 'Proliferate.'),
];
/** A table; `rules`: made-up enchantments "Lab Rule", "Lab Rule 2", … with these replacement effects (and conditions), all in play for you. */
const table = (seats: SeamScene['seats'], rules: object[] = [], more: Partial<SeamScene> = {}) => {
  const names = rules.map((_, i) => `Lab Rule${i ? ` ${i + 1}` : ''}`);
  return new Seam({
    id: 't', seam: 't', setup: '', steps: [], play: () => {}, facts: [], ...more,
    seats: seats.map((s, i) => (i ? s : { ...s, battlefield: [...(s.battlefield ?? []), ...names] })),
    made: [...MADE, ...names.map((n) => card(n, 'Enchantment')), ...(more.made ?? [])],
    behaviours: { ...Object.fromEntries(names.map((n, i) => [n, rec(n, ['effect' in rules[i] ? { kind: 'replacement', ...rules[i] } : { kind: 'replacement', effect: rules[i] }])])), ...(more.behaviours ?? {}) },
  });
};
const ZOMBIE = { kind: 'create_token', who: 'you', amount: 1, token: { name: 'Zombie', power: '2', toughness: '2', colors: ['black'], types: ['creature', 'Zombie'] } };
const FIVE = { kind: 'gain_life', who: 'you', amount: 5 };
const instead = (on: string, event: object, effects: object[], o: object = {}) => ({ kind: 'instead', event: { on, ...event }, effects, ...o });
const THAT = { quantifier: 'that' };
const cast = (s: Seam, name: string, at?: string) => { s.casts(name, 0, at ? { at } : {}); s.all_(); return s; };
/** Only the top `n` cards of your library stay (the rest is exiled). */
const library = (s: Seam, n: number) => { const l = s.t.players[0].zones.library.slice(n); if (l.length) s.setup({ type: 'move', seat: 0, iids: l, to: 'exile' }); return s; };
const notes = (s: Seam) => s.notes.join('\n');

/** Something of each kind of event the engine replaces, done under a made-up effect: what the table shows after. */
const PLAYED: Record<string, () => void> = {
  token_created: () => {
    const s = cast(table([{ hand: ['Lab Sprout'] }, {}], [instead('token_created', { who: 'you', what: { quantifier: 'a', types: ['creature'] } }, [ZOMBIE])]), 'Lab Sprout');
    expect([s.count('Saproling'), s.count('Zombie')]).toEqual([0, 1]);
  },
  draws: () => {
    for (const [effects, hand, life, zombies] of [[[{ kind: 'draw', who: 'you', amount: 2 }], 2, 40, 0], [[FIVE, ZOMBIE], 0, 45, 1]] as const) {
      const s = cast(table([{ hand: ['Lab Rite'] }, {}], [instead('draws', { who: 'you', exceptFirstInDrawStep: true }, [...effects])]), 'Lab Rite');
      expect([s.handSize(0), s.life(0), s.count('Zombie')]).toEqual([hand, life, zombies]);
    }
  },
  mills: () => {
    const twice = cast(table([{ hand: ['Lab Grind'] }, {}], [instead('mills', { who: 'opponent' }, [{ kind: 'mill', who: 'that_player', amount: { multiply: { ref: 'that_much' }, by: 2 } }])]), 'Lab Grind', 'Opp');
    expect(twice.t.players[1].zones.graveyard).toHaveLength(4);
    const else_ = cast(table([{ hand: ['Lab Grind'] }, {}], [instead('mills', { who: 'opponent' }, [ZOMBIE])]), 'Lab Grind', 'Opp');
    expect([else_.t.players[1].zones.graveyard.length, else_.count('Zombie')]).toEqual([0, 1]);
  },
  gains_life: () => {
    const s = cast(table([{ hand: ['Lab Heal'] }, {}], [instead('gains_life', { who: 'you' }, [ZOMBIE])]), 'Lab Heal');
    expect([s.life(0), s.count('Zombie')]).toEqual([40, 1]);
  },
  loses_life: () => {
    const s = cast(table([{ hand: ['Lab Hurt'] }, {}], [instead('loses_life', { who: 'opponent' }, [ZOMBIE])]), 'Lab Hurt', 'Opp');
    expect([s.life(1), s.count('Zombie')]).toEqual([40, 1]);
  },
  dies: () => {
    const s = cast(table([{ hand: ['Lab Kill'] }, { battlefield: ['Lab Ox'] }], [instead('dies', { what: { quantifier: 'a', types: ['creature'] } }, [{ kind: 'exile', what: THAT }, ZOMBIE, FIVE])]), 'Lab Kill', 'Lab Ox');
    expect([s.where('Lab Ox'), s.count('Zombie'), s.life(0)]).toEqual(['Opp exile', 1, 45]);
  },
  put_into_graveyard: () => {
    const s = cast(table([{ hand: ['Lab Grind'] }, {}], [instead('put_into_graveyard', { what: { quantifier: 'a', noun: 'card', owner: 'opponent' }, from: 'anywhere' }, [{ kind: 'exile', what: THAT }, ZOMBIE])]), 'Lab Grind', 'Opp');
    expect([s.t.players[1].zones.exile.length, s.count('Zombie')]).toEqual([2, 2]);
  },
  enters: () => {
    const s = table([{ hand: ['Mox Diamond', 'Gaea\'s Cradle'] }, {}]); s.choose(0, 'Gaea\'s Cradle'); cast(s, 'Mox Diamond');
    expect([s.where('Mox Diamond'), s.where('Gaea\'s Cradle')]).toEqual(['You battlefield', 'You graveyard']);
  },
  keyword_action: () => {
    const twice = { kind: 'keyword_action', name: 'proliferate' };
    const s = table([{ hand: ['Lab Breed'], battlefield: ['Lab Bear'] }, {}], [instead('keyword_action', { name: 'proliferate', who: 'you' }, [twice, twice])]).counters('Lab Bear', '+1/+1', 1);
    s.choose(0, 'Lab Bear'); s.choose(0, 'Lab Bear'); cast(s, 'Lab Breed');
    expect(s.counter('Lab Bear')).toBe(3);
  },
};

describe('every kind of event against every form of replacement: done, or left to the players visibly', () => {
  const OBJ = { quantifier: 'a', noun: 'card' };
  const sample = (f: string): unknown => (f === 'what' ? { quantifier: 'this' } : f === 'who' ? 'you' : f === 'name' ? 'proliferate' : /^except|^untapped|Only$/.test(f) ? true : f === 'from' ? 'anywhere' : 1);
  const shown = (effect: unknown) => unparsedParts(rec('x', [{ kind: 'replacement', effect }]));
  const forms: Record<string, object[]> = {
    enters: [{ kind: 'may', effects: [{ kind: 'pay', costs: [{ kind: 'discard', amount: 1, what: OBJ }] }], ifDo: [{ kind: 'move', what: { quantifier: 'this' }, to: 'battlefield' }], ifNot: [{ kind: 'move', what: { quantifier: 'this' }, to: 'graveyard' }] }],
    keyword_action: [{ kind: 'keyword_action', name: 'proliferate' }], token_created: [ZOMBIE],
  };
  it('"instead": nothing is dropped silently, and what counts as done is played below', () => {
    const kinds = UNIONS.TriggerEvent.kinds, done = new Set<string>();
    expect(Object.keys(INSTEAD)).toEqual(expect.arrayContaining(Object.keys(kinds)));
    for (const [on, fields] of Object.entries(kinds)) for (const f of ['', ...Object.keys(fields)]) for (const optional of [false, true]) for (const effects of [forms[on] ?? [FIVE], [{ kind: 'shuffle', who: 'you' }]]) {
      const base = Object.fromEntries(Object.entries(fields).filter(([, t]) => !String(t).endsWith('?')).map(([k]) => [k, sample(k)]));
      const effect = instead(on, { ...base, ...(f ? { [f]: sample(f) } : {}) }, effects, optional ? { optional } : {}) as unknown as ReplacementEffect;
      const left = leftToPlayers(effect);
      if (left) { expect(shown(effect)).toContain(left); continue; }
      done.add(on);
      for (const k of Object.keys((effect as { event: object }).event)) if (k !== 'on') expect(INSTEAD[on as keyof typeof INSTEAD]!.fields).toContain(k);
    }
    expect([...done].sort()).toEqual(Object.keys(PLAYED).sort());
    const would = { kind: 'instead', event: { would: 'begin_turn' }, effects: [FIVE] } as unknown as ReplacementEffect;
    expect(shown(would)).toContain(leftToPlayers(would));
  });
  it('"multiply" and the rest: a field nobody reads makes it the players\'', () => {
    for (const [what, reads] of Object.entries(MULTIPLY)) for (const f of Object.keys(UNIONS.ReplacementEffect.kinds.multiply)) {
      if (f === 'what') continue;
      const effect = { kind: 'multiply', what, factor: 2, [f]: f === 'filter' || f === 'source' ? OBJ : f === 'who' ? 'you' : f === 'to' ? 'you' : f === 'round' ? 'up' : f === 'factor' ? 3 : 1 } as unknown as ReplacementEffect;
      const left = leftToPlayers(effect);
      if (!reads?.includes(f)) expect(left).not.toBeNull();
      if (left) expect(shown(effect)).toContain(left);
    }
    for (const kind of Object.keys(UNIONS.ReplacementEffect.kinds)) {
      const left = leftToPlayers({ kind, event: { would: 'x' }, effects: [], text: 'words', what: 'draws' } as unknown as ReplacementEffect);
      if (left) expect(shown({ kind, event: { would: 'x' }, effects: [], text: 'words', what: 'draws' })).toContain(left);
    }
  });
  for (const [on, play] of Object.entries(PLAYED)) it(`played: ${on}`, play);
  it('one it leaves to the players is said again when the event happens', () => {
    const s = cast(table([{ hand: ['Lab Grow'], battlefield: ['Lab Bear'] }, {}], [instead('counter_placed', { what: { quantifier: 'a', types: ['creature'] } }, [ZOMBIE])]), 'Lab Grow', 'Lab Bear');
    expect(notes(s)).toMatch(/Lab Rule: it may replace what just happened \(counter placed\)/);
  });
  it('"you may": asked of its controller, and no keeps the event', () => {
    for (const yes of [true, false]) {
      const gain = table([{ hand: ['Lab Heal'] }, {}], [instead('gains_life', { who: 'you' }, [ZOMBIE], { optional: true })]);
      if (yes) gain.yes(0); else gain.no(0);
      cast(gain, 'Lab Heal');
      expect([gain.life(0), gain.count('Zombie')]).toEqual(yes ? [40, 1] : [43, 0]);
      const die = table([{ hand: ['Lab Kill'] }, { battlefield: ['Lab Ox'] }], [instead('dies', { what: { quantifier: 'a', types: ['creature'] } }, [{ kind: 'exile', what: THAT }, FIVE], { optional: true })]);
      if (yes) die.yes(0); else die.no(0);
      cast(die, 'Lab Kill', 'Lab Ox');
      expect([die.where('Lab Ox'), die.life(0)]).toEqual(yes ? ['Opp exile', 45] : ['Opp graveyard', 40]);
    }
  });
});

describe('all of what it says, in the order the affected player picks', () => {
  it('a token made by a replacement is doubled like any other (614.6, 616.1f)', () => {
    const s = cast(table([{ hand: ['Lab Kill'], battlefield: ['Kalitas, Traitor of Ghet', 'Parallel Lives'] }, { battlefield: ['Lab Ox'] }]), 'Lab Kill', 'Lab Ox');
    expect([s.where('Lab Ox'), s.count('Zombie')]).toEqual(['Opp exile', 2]);
  });
  it('a gain that becomes a loss is then changed as a loss (616.1f)', () => {
    const lose = instead('gains_life', { who: 'you' }, [{ kind: 'lose_life', who: 'that_player', amount: { ref: 'that_much' } }]);
    const s = cast(table([{ hand: ['Lab Heal'] }, {}], [lose, { kind: 'multiply', what: 'life_loss', factor: 2, who: 'you' }]), 'Lab Heal');
    expect(s.life(0)).toBe(34);
    expect(notes(s)).toMatch(/Lab Rule: You loses 3 life instead/);
  });
  it('nobody does the rest of a prevention that is limited to some damage without the limit (615.7)', () => {
    const s = cast(table([{ hand: ['Lab Zap'] }, {}], [{ kind: 'prevent', damageTo: 'you', amount: 1, then: [ZOMBIE] }]), 'Lab Zap', 'You');
    expect([s.life(0), s.count('Zombie')]).toEqual([38, 1]);
  });
  it('milled cards exiled "with a void counter" get it (122.1, 701.17a)', () => {
    const s = cast(table([{ hand: ['Lab Grind'], battlefield: ['Dauthi Voidwalker'] }, {}]), 'Lab Grind', 'Opp');
    expect(s.t.players[1].zones.exile.map((i) => s.t.cards[i].counters.void)).toEqual([1, 1]);
  });
  it('dredge: only from that player\'s graveyard, with enough cards to mill, for each draw of several (702.52, 121.2)', () => {
    const deck = ['Lab Ox', 'Lab Relic', 'Lab Shrine', 'Lab Blade', 'Lab Dragon', 'Lab Elf'];
    const s = table([{ hand: ['Lab Study'], graveyard: ['Life from the Loam', 'Stinkweed Imp'], library: deck }, {}]);
    library(s, 6); s.choose(0, 'Life from the Loam'); cast(s, 'Lab Study');
    // Three of six milled, one draw left and three cards: enough for the other only with five. One card is drawn.
    expect([s.where('Life from the Loam'), s.where('Stinkweed Imp'), s.t.players[0].zones.library.length]).toEqual(['You hand', 'You graveyard', 2]);
    const few = cast(library(table([{ hand: ['Lab Rite'], graveyard: ['Life from the Loam'], library: deck }, {}]), 2), 'Lab Rite');
    expect([few.where('Life from the Loam'), few.where('Lab Ox')]).toEqual(['You graveyard', 'You hand']);
    const theirs = cast(table([{ hand: ['Lab Rite'], library: deck }, { graveyard: ['Life from the Loam'] }]), 'Lab Rite');
    expect(theirs.askedOf(0, { kind: 'may' })).toEqual([]);
    const no = table([{ hand: ['Lab Rite'], graveyard: ['Life from the Loam'], library: deck }, {}]); no.no(0); cast(no, 'Lab Rite');
    expect([no.where('Life from the Loam'), no.where('Lab Ox')]).toEqual(['You graveyard', 'You hand']);
  });
});

describe('a replacement that applies only while something holds (614.1)', () => {
  const EMPTY = { kind: 'compare', left: { countOf: { quantifier: 'each', noun: 'card', zone: 'library', controller: 'you' } }, op: '==', right: 0 };
  it('is judged at each draw (121.2)', () => {
    const s = cast(library(table([{ hand: ['Lab Study'], library: ['Lab Ox'] }, {}], [{ effect: instead('draws', { who: 'you' }, [FIVE]), condition: EMPTY }]), 1), 'Lab Study');
    expect([s.where('Lab Ox'), s.life(0), s.lost(0)]).toEqual(['You hand', 45, false]);
  });
  it('Laboratory Maniac wins there', () => {
    const s = cast(library(table([{ hand: ['Lab Rite'], battlefield: ['Laboratory Maniac'] }, {}, {}]), 0), 'Lab Rite');
    expect([s.lost(0), s.lost(1), s.lost(2)]).toEqual([false, true, true]);
  });
  it('a condition the engine doesn\'t ask makes the effect the players\'', () => {
    const of = (effect: object) => unparsedParts(rec('x', [{ kind: 'replacement', effect, condition: EMPTY }]));
    expect(of({ kind: 'multiply', what: 'life_gain', factor: 2, who: 'you' })).toEqual([]);
    for (const e of [{ kind: 'multiply', what: 'triggers', factor: 2 }, { kind: 'enters_untapped', what: THAT }, { kind: 'as_transforms', effects: [] }]) expect(of(e)).toHaveLength(1);
  });
  it('one that can\'t be judged is said, not applied', () => {
    const s = cast(table([{ hand: ['Lab Heal'] }, {}], [{ effect: instead('gains_life', { who: 'you' }, [ZOMBIE]), condition: { kind: 'text', text: 'the stars are right' } }]), 'Lab Heal');
    expect([s.life(0), s.count('Zombie')]).toEqual([43, 0]);
    expect(notes(s)).toMatch(/can't tell whether its condition holds/);
    const twice = cast(table([{ hand: ['Lab Heal'] }, {}], [{ effect: { kind: 'multiply', what: 'life_gain', factor: 2, who: 'you' }, condition: { kind: 'text', text: 'the stars are right' } }]), 'Lab Heal');
    expect(twice.life(0)).toBe(43);
    expect(notes(twice)).toMatch(/Lab Rule: it may change what just happened \(life\)/);
  });
});

it('"opponents can\'t make you sacrifice": not their effects, but yes one\'s own costs and effects (101.2, 118.8)', () => {
  const made = [card('Lab Toll', 'Sorcery', 'Each player sacrifices a creature.')];
  const seats = (mine: string[], theirs: string[]): SeamScene['seats'] => [{ hand: ['Lab Toll'], battlefield: mine }, { battlefield: theirs }];
  const s = cast(table(seats(['Lab Ox'], ['Sigarda, Host of Herons', 'Lab Bear']), [], { made }), 'Lab Toll');
  expect([s.where('Lab Ox'), s.where('Sigarda, Host of Herons'), s.where('Lab Bear')]).toEqual(['You graveyard', 'Opp battlefield', 'Opp battlefield']);
  const own = table(seats(['Sigarda, Host of Herons', 'Lab Ox'], ['Lab Bear']), [], { made }); own.choose(0, 'Lab Ox'); cast(own, 'Lab Toll');
  expect([own.where('Lab Ox'), own.where('Lab Bear')]).toEqual(['You graveyard', 'Opp graveyard']);
});
it('an opponent\'s "you may sacrifice" or "unless you sacrifice" isn\'t offered, and it is said which permanent stops it (ruling D-14)', () => {
  const made = [card('Lab Offer', 'Sorcery', ''), card('Lab Ransom', 'Sorcery', '')], sacrifice = { what: { quantifier: 'a', types: ['creature'], controller: 'you' } };
  const says: Record<string, object[]> = {
    'Lab Offer': [{ kind: 'may', who: 'target_opponent', effects: [{ kind: 'sacrifice', who: 'that_player', what: { quantifier: 'a', types: ['creature'] } }] }],
    'Lab Ransom': [{ kind: 'unless_pays', who: 'target_opponent', costs: [{ kind: 'sacrifice', ...sacrifice }], effects: [{ kind: 'lose_life', who: 'that_player', amount: 3 }] }],
  };
  for (const [name, life] of [['Lab Offer', 40], ['Lab Ransom', 37]] as const) for (const guard of [true, false]) {
    const s = table([{ hand: [name] }, { battlefield: guard ? ['Sigarda, Host of Herons', 'Lab Bear'] : ['Lab Bear'] }], [], { made });
    s.behaviours[s.t.cards[s.findAny(name, 0)].defId] = { name, oracleId: name, source: 'reader', version: 1, schema: 1, faces: [{ name, abilities: [{ kind: 'spell', effects: says[name] }] }] } as unknown as CardBehaviour;
    s.choose(0, 'Opp'); if (!guard) s.yes(1); cast(s, name);
    expect([name, guard, s.where('Lab Bear'), s.life(1)]).toEqual([name, guard, guard ? 'Opp battlefield' : 'Opp graveyard', guard ? life : 40]);
    expect(/can't sacrifice anything for it \(Sigarda, Host of Herons\)/.test(notes(s))).toBe(guard);
  }
});

describe('memory that looks back', () => {
  it('of the turn before: what a condition can ask is kept; any other kind can\'t be told, never "it didn\'t happen"', () => {
    const s = table([{ hand: ['Lab Rite'] }, {}]); cast(s, 'Lab Rite'); s.turnOf(1);
    const env = { table: s.t, overlay: s.snap!.overlay, controller: 0, memory: s.snap!.overlay.memory } as never;
    const last = (event: object) => evalCondition({ kind: 'last_turn', event } as never, env);
    expect(last({ on: 'cast', who: 'you', what: { quantifier: 'a', noun: 'spell' } })).toBe(true);
    expect(last({ on: 'cast', who: 'opponent', what: { quantifier: 'a', noun: 'spell' } })).toBe(false);
    for (const on of Object.keys(UNIONS.TriggerEvent.kinds)) if (!keptOfLastTurn({ on, events: [{ on: 'untaps' }] } as never)) expect([on, last({ on, events: [{ on: 'untaps' }] })]).toEqual([on, null]);
  });
  it('"a token that\'s a copy of that card": the card this resolution exiled without targeting it (608.2c)', () => {
    const made = [card('Lab Cast', 'Sorcery')];
    const behaviours = { 'Lab Cast': rec('Lab Cast', [{ kind: 'spell', effects: [{ kind: 'exile', what: { quantifier: 'a', zone: 'graveyard', types: ['creature'], noun: 'card', controller: 'you' } }, { kind: 'create_token', who: 'you', amount: 1, token: { name: 'copy', types: [], copyOf: THAT } }] }]) };
    const s = table([{ hand: ['Lab Cast'], graveyard: ['Lab Ox', 'Lab Bear'] }, {}], [], { made, behaviours }); s.choose(0, 'Lab Ox'); cast(s, 'Lab Cast');
    expect([s.count('Lab Ox', 0), s.count('Lab Bear', 0)]).toEqual([1, 0]);
  });
  it('"that creature" of one player isn\'t the next player\'s (608.2c)', () => {
    const made = [card('Lab Purge', 'Sorcery')];
    const behaviours = { 'Lab Purge': rec('Lab Purge', [{ kind: 'spell', effects: [{ kind: 'for_each', of: 'each_opponent', effects: [{ kind: 'sacrifice', who: 'that_player', what: { quantifier: 'a', types: ['creature'] } }, { kind: 'move', what: THAT, to: 'exile', from: 'graveyard' }] }] }]) };
    const s = cast(table([{ hand: ['Lab Purge'] }, { battlefield: ['Lab Ox'] }, {}, { battlefield: ['Lab Bear'] }], [], { made, behaviours }), 'Lab Purge');
    expect([s.where('Lab Ox'), s.where('Lab Bear')]).toEqual(['Opp exile', 'Dani exile']);
  });
  it('a creature given suspend comes back: counters on the exiled card, both triggers, haste (702.62a)', () => {
    const s = table([{}, { battlefield: ['Lab Ox'] }, { hand: ['Suspend'] }, {}]);
    s.casts('Suspend', 2, { at: 'Lab Ox' }); s.all_();
    const ox = s.t.players[1].zones.exile[0];
    expect(s.t.cards[ox].counters.time).toBe(2);
    s.turnOf(1); expect(s.t.cards[ox].counters.time).toBe(1);
    s.yes(1); s.turnOf(1);
    expect([s.where('Lab Ox'), s.has('Lab Ox', 'haste')]).toEqual(['Opp battlefield', true]);
  });
});
