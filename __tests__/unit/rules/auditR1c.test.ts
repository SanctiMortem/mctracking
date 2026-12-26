/**
 * Engine audit, round 1, group C: free spells cast in any order, which zones are searched, "other" that isn't the source,
 * what a permanent entered with, targets behind a "you may … if you do". Each test failed before its fix.
 */
import { Scene, eagerAnswer } from '../../../rules/scripts/judge-sim/scene';
import type { CardDef } from '../../../game/types';
import type { CardBehaviour } from '../../../rules/behaviour/types';
import { spellCost } from '../../../rules/engine/costs';
import { AiPlayer } from '../../../rules/ai/player';
import type { Answer, Question } from '../../../rules/stack/resolve';

jest.setTimeout(120000);

const made = (name: string, typeLine: string, more: Record<string, unknown> = {}) =>
  ({ id: name, name, typeLine, oracleText: '', manaCost: '{1}', manaValue: 1, colors: [], imageNormal: null, imageSmall: null, faces: null, ...more }) as unknown as CardDef;
const rec = (name: string, ...abilities: unknown[]) => ({ oracleId: `x-${name}`, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] }) as unknown as CardBehaviour;
const spell = (name: string, ...effects: unknown[]) => rec(name, { kind: 'spell', effects });
const enters = (...effects: unknown[]) => ({ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects });
const YOURS = { types: ['creature'], controller: 'you' };
const BASIC = { quantifier: 'a', noun: 'card', types: ['land'], supertypes: ['basic'] };

const cards: [CardDef, CardBehaviour][] = [
  [made('Lab Riot', 'Sorcery'), spell('Lab Riot',
    { kind: 'reveal_until', who: 'each_player', until: { quantifier: 'a', noun: 'card', notTypes: ['land'] }, to: 'exile', rest: 'exile' },
    { kind: 'cast_free', who: 'you', optional: true, mode: 'cast', what: { quantifier: 'each', noun: 'card', notTypes: ['land'], zone: 'exile', exiledWith: 'this' } })],
  [made('Lab Jolt', 'Instant'), spell('Lab Jolt', { kind: 'gain_life', who: 'you', amount: 1 })],
  [made('Lab Echo', 'Instant'), spell('Lab Echo', { kind: 'copy_spell', what: { quantifier: 'target', noun: 'spell', anyTypes: ['instant', 'sorcery'] } })],
  [made('Lab Scout', 'Sorcery'), spell('Lab Scout', { kind: 'search_library', who: 'you', what: BASIC, to: 'hand', reveal: true, shuffle: true, alsoFrom: ['graveyard'] })],
  [made('Lab Pity', 'Instant'), spell('Lab Pity', { kind: 'exile', what: { quantifier: 'target', types: ['creature'] } },
    { kind: 'search_library', who: 'controller_of_target', what: { ...BASIC, count: 1, zone: 'library' }, to: 'battlefield', tapped: true, optional: true, shuffle: true })],
  [made('Lab Storm', 'Sorcery'), spell('Lab Storm', { kind: 'damage', amount: 1, to: { quantifier: 'each', types: ['creature'] } })],
  [made('Lab Warden', 'Creature — Wall', { power: '0', toughness: '4' }), rec('Lab Warden', { kind: 'replacement', effect: { kind: 'prevent', damageTo: { quantifier: 'another_each', ...YOURS }, noncombatOnly: true } })],
  [made('Lab Shaper', 'Creature — Shapeshifter', { power: '0', toughness: '0' }), rec('Lab Shaper',
    { kind: 'replacement', effect: { kind: 'as_enters_choose', choice: 'option', options: ['tall', 'winged'] } },
    { kind: 'static', effect: { kind: 'set_pt', what: { quantifier: 'this' }, power: 2, toughness: 5, layer: '7b' } },
    { kind: 'static', chosen: 'tall', effect: { kind: 'grant_all', what: { quantifier: 'this' }, keywords: ['defender'], layer: '6' } })],
  [made('Lab Marshal', 'Creature — Human', { power: '1', toughness: '1' }), rec('Lab Marshal',
    { kind: 'triggered', event: { on: 'enters', what: { quantifier: 'a', ...YOURS, hasKeyword: 'defender' } }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] },
    { kind: 'triggered', event: { on: 'enters', what: { quantifier: 'a', ...YOURS, stat: { stat: 'power', op: '>=', value: 4 } } }, effects: [{ kind: 'gain_life', who: 'you', amount: 10 }] })],
  [made('Lab Grower', 'Creature — Plant', { power: '1', toughness: '1' }), rec('Lab Grower', { kind: 'replacement', effect: { kind: 'enters_with_counters', counter: '+1/+1', amount: 3 } })],
  [made('Lab Tally', 'Creature — Dragon', { power: '9', toughness: '9', manaValue: 9 }), rec('Lab Tally',
    enters({ kind: 'damage', to: 'each_opponent', amount: { aggregate: 'total', stat: 'mana_value', among: { quantifier: 'another_each', noun: 'permanent', controller: 'you' } } },
      { kind: 'gain_life', who: 'you', amount: { countOf: { quantifier: 'another_each', ...YOURS } } }))],
  [made('Lab Vandal', 'Creature — Elf', { power: '1', toughness: '1' }), rec('Lab Vandal', enters({ kind: 'may', who: 'you',
    effects: [{ kind: 'exile', what: { quantifier: 'a', noun: 'card', types: ['creature'], zone: 'graveyard', controller: 'you' } }],
    ifDo: [{ kind: 'exile', what: { quantifier: 'target', anyTypes: ['artifact', 'enchantment'], controller: 'opponent' } }] }))],
  [made('Lab Rend', 'Instant'), rec('Lab Rend', { kind: 'keyword', name: 'kicker', param: '{1}', rule: '702.33' }, { kind: 'spell', effects: [{ kind: 'if', condition: { kind: 'kicked' },
    then: [{ kind: 'exile', what: { quantifier: 'target', noun: 'permanent', notTypes: ['land'] } }], else: [{ kind: 'exile', what: { quantifier: 'target', anyTypes: ['artifact', 'enchantment'] } }] }] })],
  [made('Lab Tax', 'Sorcery'), spell('Lab Tax', { kind: 'rule', rule: { kind: 'cost_change', what: { quantifier: 'each', noun: 'spell', notTypes: ['creature'] }, delta: '+{2}', who: 'opponent' }, duration: 'until_your_next_turn' })],
];
const extra = cards.map(([d]) => d), behaviours = Object.fromEntries(cards.map(([d, b]) => [d.name, b]));
type Seat = ConstructorParameters<typeof Scene>[0][number];
const scene = (...seats: Seat[]) => {
  const s = new Scene(seats.map((x) => ({ library: Array(8).fill('Island'), ...x })), { extra, behaviours } as never);
  s.setup({ type: 'step', seat: 0, step: 'main1' } as never);
  s.start();
  return s;
};
const names = (s: Scene, zone: 'hand' | 'graveyard' | 'battlefield' | 'exile' | 'library', seat = 0) => s.t.players[seat].zones[zone].map((x) => s.name(x));
const life = (s: Scene, seat = 0) => s.t.players[seat].life;
/** Drain, keeping the questions; `say` answers those it knows (undefined: the eager answer). */
const drained = (s: Scene, say: (q: Question) => Answer | undefined = () => undefined) => {
  const asked: Question[] = [];
  s.drain('d', (q) => { asked.push(q); return say(q) ?? eagerAnswer(q); });
  expect(s.errors).toEqual([]);
  expect(s.crashed).toBeUndefined();
  return asked;
};
const card = (s: Scene, q: Question, name: string) => (q as { among: string[] }).among.find((x) => s.name(x) === name)!;

describe('several free spells while something resolves (R1-035; 608.2g)', () => {
  const start = (mine: string, theirs: string) => scene({ hand: ['Lab Riot'], library: ['Forest', mine, 'Island'] }, { library: [theirs, 'Island'] });
  it.each([[['Lab Jolt', 'Lab Bear']], [['Lab Bear', 'Lab Jolt']]])('are cast in the order picked: %s', (order) => {
    const s = start('Lab Jolt', 'Lab Bear');
    s.cast('Lab Riot');
    let stack: string[] = [];
    for (let i = 0; i < 30 && !stack.length; i++) {
      const p = s.snap!.pending;
      if (!p) { if (s.zoneOf(s.find('Lab Riot')) === 'graveyard') { stack = s.snap!.stack.items.map((x) => x.source.name); break; } s.act({ kind: 'pass', seat: s.snap!.stack.priority! }); continue; }
      const q = s.question!;
      expect(q).toMatchObject({ kind: 'choose_objects', inOrder: true, min: 0, max: 2 });
      s.act({ kind: 'answer', seat: p.seat, answer: order.map((n) => card(s, q, n)) });
    }
    expect(stack).toEqual(order);
  });
  it('a later one may target one cast before it; none may be cast at all', () => {
    const s = start('Lab Echo', 'Lab Jolt');
    s.cast('Lab Riot');
    drained(s, (q) => (q.ask?.key === 'castOfAnyFree' ? [card(s, q, 'Lab Jolt'), card(s, q, 'Lab Echo')] : undefined));
    expect(life(s)).toBe(42);
    const none = start('Lab Echo', 'Lab Jolt');
    none.cast('Lab Riot');
    drained(none, (q) => (q.ask?.key === 'castOfAnyFree' ? [] : undefined));
    expect(life(none)).toBe(40);
    expect(names(none, 'exile').sort()).toEqual(['Forest', 'Lab Echo']);
  });
});

describe('"your library and/or graveyard" (R1-063; 701.23a, 608.2d)', () => {
  const library = ['Lab Dragon', 'Forest', 'Island', 'Swamp', 'Plains'];
  const search = (where: number) => {
    const s = scene({ hand: ['Lab Scout'], graveyard: ['Mountain'], library }, {});
    const shuffled = jest.spyOn(Math, 'random');
    s.cast('Lab Scout');
    const asked = drained(s, (q) => (q.ask?.key === 'searchWhere' ? where : q.kind === 'search' ? [card(s, q, 'Mountain')] : undefined));
    shuffled.mockRestore();
    return { s, found: asked.find((q) => q.kind === 'search') as Extract<Question, { kind: 'search' }> };
  };
  it('only the graveyard: the library is neither offered nor shuffled', () => {
    const { s, found } = search(1);
    expect(found.among.map((x) => s.name(x))).toEqual(['Mountain']);
    expect(names(s, 'hand')).toEqual(['Mountain']);
    expect(names(s, 'library')).toEqual(library);
    expect(s.snap!.overlay.memory?.events.some((e) => e.kind === 'searched')).toBe(false);
  });
  it('both: cards of both, and the library was searched', () => {
    const { s, found } = search(0);
    expect(found.among.map((x) => s.name(x)).sort()).toEqual(['Forest', 'Island', 'Mountain', 'Plains', 'Swamp']);
    expect(names(s, 'hand')).toEqual(['Mountain']);
    expect(s.snap!.overlay.memory?.events.some((e) => e.kind === 'searched')).toBe(true);
  });
});

describe('what a permanent entered with, and "other" (R1-076, R1-123, R1-127)', () => {
  it.each([[0, 41], [1, 40]])('an enters trigger sees the defender chosen as it entered (614.12, 603.6a): option %i', (pick, total) => {
    const s = scene({ hand: ['Lab Shaper'], battlefield: ['Lab Marshal'] }, {});
    s.cast('Lab Shaper');
    drained(s, (q) => (q.kind === 'choose_option' ? pick : undefined));
    expect(life(s)).toBe(total);
  });
  it('and the counters it entered with', () => {
    const s = scene({ hand: ['Lab Grower'], battlefield: ['Lab Marshal'] }, {});
    s.cast('Lab Grower');
    drained(s);
    expect(life(s)).toBe(50);
  });
  it('damage to "other creatures" is prevented, not to the source itself (615.1)', () => {
    const s = scene({ hand: ['Lab Storm'], battlefield: ['Lab Warden', 'Lab Bear'] }, {});
    s.cast('Lab Storm');
    drained(s);
    expect(s.snap!.overlay.damage[s.find('Lab Warden')]).toBeTruthy();
    expect(s.snap!.overlay.damage[s.find('Lab Bear')]).toBeFalsy();
  });
  it('the total and the number of the other permanents leave the source out (608.2h)', () => {
    const s = scene({ hand: ['Lab Tally'], battlefield: ['Lab Bear', 'Lab Relic'] }, {});
    s.cast('Lab Tally');
    drained(s);
    expect(life(s, 1)).toBe(36);
    expect(life(s)).toBe(41);
  });
  it('a token that enters with a counter for each other creature counts the creature that made it (614.12)', () => {
    const s = scene({ battlefield: ['Printlifter Ooze', 'Lab Bear'] }, {});
    s.setup({ type: 'flip', seat: 0, iid: s.find('Printlifter Ooze'), faceDown: true } as never);
    expect(s.act({ kind: 'turn_face_up', seat: 0, iid: s.find('Printlifter Ooze'), pay: { self: true } } as never)).toBe(true);
    drained(s);
    const token = s.t.players[0].zones.battlefield.find((x) => s.t.cards[x].isToken)!;
    expect(s.chars(token)).toMatchObject({ power: 2, toughness: 2 });
  });
});

describe('targets behind a choice (R1-179; 603.3d, 601.2c)', () => {
  it('"you may exile a card. If you do, exile target …": the target is chosen as it goes on the stack', () => {
    const s = scene({ hand: ['Lab Vandal'], graveyard: ['Lab Bear'] }, { battlefield: ['Lab Relic', 'Lab Shrine'] });
    s.cast('Lab Vandal');
    const asked = drained(s, (q) => (q.kind === 'choose_objects' && q.among.length === 2 ? [card(s, q, 'Lab Shrine')] : undefined));
    expect(asked[0]).toMatchObject({ kind: 'choose_objects', min: 1, max: 1 });
    expect(names(s, 'exile')).toEqual(['Lab Bear']);
    expect(names(s, 'exile', 1)).toEqual(['Lab Shrine']);
    expect(names(s, 'battlefield', 1)).toEqual(['Lab Relic']);
  });
  it('a kicker that changes the target: only the part that applies asks for one', () => {
    const cast = (kicked: number) => {
      const s = scene({ hand: ["Galadriel's Dismissal"] }, { battlefield: ['Lab Bear', 'Lab Elf'] });
      s.cast("Galadriel's Dismissal", 0, { info: { kicked } } as never);
      drained(s, (q) => (q.kind === 'choose_objects' ? [q.among.includes('p1') ? 'p1' : card(s, q, 'Lab Bear')] : undefined));
      return names(s, 'battlefield', 1);
    };
    expect(cast(0)).toEqual(['Lab Elf']);
    expect(cast(1)).toEqual([]);
    const s = scene({ hand: ['Lab Rend'] }, { battlefield: ['Lab Bear', 'Lab Relic', 'Lab Shrine'] });
    s.cast('Lab Rend', 0, { info: { kicked: 0 } } as never);
    const first = drained(s)[0] as Extract<Question, { kind: 'choose_objects' }>;
    expect(first.among.map((x) => s.name(x)).sort()).toEqual(['Lab Relic', 'Lab Shrine']);
  });
});

describe('a search a player may decline, and a tax said right (R1-184; 608.2d)', () => {
  const library = ['Lab Dragon', 'Forest', 'Island', 'Swamp'];
  it('no: nothing is searched or shuffled; yes: the search', () => {
    for (const yes of [false, true]) {
      const s = scene({ hand: ['Lab Pity'] }, { battlefield: ['Lab Bear'], library });
      s.cast('Lab Pity');
      const asked = drained(s, (q) => (q.kind === 'may' ? yes : undefined));
      expect(asked.filter((q) => q.kind === 'may' || q.kind === 'search').map((q) => [q.kind, q.seat])).toEqual(yes ? [['may', 1], ['search', 1]] : [['may', 1]]);
      expect(names(s, 'battlefield', 1)).toHaveLength(yes ? 1 : 0);
      if (!yes) expect(names(s, 'library', 1)).toEqual(library);
      expect(asked.find((q) => q.kind === 'may')!.text).toBe('Opp: Lab Pity — search your library for a basic land card and put it onto the battlefield tapped?');
    }
  });
  it('the computer searches, also after its own spell exiled its own creature', () => {
    const s = scene({ hand: ['Lab Pity'], battlefield: ['Lab Bear'], library }, {});
    s.cast('Lab Pity');
    const ai = new AiPlayer(0, s.behaviourOf);
    drained(s, (q) => (q.kind === 'may' ? ai.answer(s.t, q, s.snap!) : undefined));
    expect(names(s, 'battlefield')).toHaveLength(1);
  });
  it('the note names the spells that are taxed, and the others are not', () => {
    const s = scene({ hand: ['Lab Tax'] }, { hand: ['Lab Bear', 'Lab Jolt'] });
    s.cast('Lab Tax');
    drained(s);
    expect(s.notes.join('\n')).toContain('each noncreature spell Opp casts costs {2} more');
    const cost = (name: string) => spellCost({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, 1, s.find(name, 1))!.total;
    expect([cost('Lab Bear'), cost('Lab Jolt')]).toEqual([2, 3]);
  });
});
