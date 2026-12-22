/**
 * What the computer-vs-computer sims on the dec22 batch found, at the live table with made-up cards:
 *
 *  1. "Search for any number of creature cards with total mana value 6 or less": the computer's answer and the
 *     engine's plain answer (`defaultAnswer`, also what the table host answers for a player who is away) took every
 *     card, over the total: both refused, the question dropped, the engine stuck. Now both keep to the total.
 *     And every question kind the batch added gets a legal default answer.
 *  2. A gift (702.174j) that sets off a trigger: the trigger went on the stack above the spell still resolving, so
 *     the spell couldn't finish ("only the top of the stack resolves") and the pass that resolved it was refused
 *     for ever. 603.3: the trigger waits until the spell has resolved, then goes on the stack.
 *  3. "When this dies, if it's not a token, create a token that's a copy of it, except it's an artifact in
 *     addition to its other types": made from the card as it last existed (707.2, 608.2h), with the exception (707.9).
 */
import type { CardDef } from '@/game';
import type { Ability, CardBehaviour, Effect } from '@/rules/behaviour/types';
import { behaviourFor } from '@/rules/engine/catalog';
import { defaultAnswer, pickWithinTotal } from '@/rules/engine/sandbox';
import { AiPlayer } from '@/rules/ai/player';
import { aiStep } from '@/rules/ai/driver';
import { rngOf } from '@/rules/ai/types';
import { viewFor } from '@/game/view';
import type { ChoiceTotal, Question } from '@/rules/stack/resolve';
import { LiveTable, type CardSpec } from './liveTable';

const rec = (name: string, typeLine: string, abilities: Ability[], pt?: [string, string]): CardBehaviour =>
  behaviourFor({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null } as CardDef, { [name]: { name, faces: [{ name, abilities }] } })!;
const tool = (name: string, effects: Effect[]) => rec(name, 'Artifact', [{ kind: 'activated', costs: [], isManaAbility: false, effects }]);
const settle = (g: LiveTable) => { for (let i = 0; i < 40 && g.snap.stack.items.length && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); };
const name = (g: LiveTable, iid: string) => g.t.defs[g.t.cards[iid].defId].name;
const names = (g: LiveTable, seat: number, zone: 'hand' | 'battlefield' | 'graveyard' | 'library' | 'exile') => g.t.players[seat].zones[zone].map((x) => name(g, x));
const toLibrary = (g: LiveTable, seat: number, ...cards: string[]) => { for (const n of [...cards].reverse()) { const e = { type: 'move' as const, seat, iids: [g.hand(n, seat)], to: 'library' as const, where: 'top' as const }; g.t = (require('@/game') as typeof import('@/game')).apply(g.t, e); g.log.push(e); } return g; };

const BASE: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Cub: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Elf: ['Creature — Elf', '', ['1', '1'], 1, '{G}'],
  Giant: ['Creature — Giant', '', ['6', '6'], 6, '{5}{G}'],
  Ogre: ['Creature — Ogre', '', ['5', '5'], 5, '{4}{G}'],
};

describe('1: a choice with a total mana value limit', () => {
  const CARDS: Record<string, CardSpec> = { ...BASE, Summoner: ['Artifact', ''] };
  const records = {
    // "Search your library for any number of creature cards with total mana value 6 or less, put them onto the battlefield."
    Summoner: tool('Summoner', [{ kind: 'search_library', who: 'you', what: { quantifier: 'any_number', noun: 'card', zone: 'library', controller: 'you', types: ['creature'], totalManaValue: { op: '<=', value: 6 } }, to: 'battlefield', shuffle: true }]),
  };
  const setup = () => {
    const g = toLibrary(new LiveTable(CARDS, [['Summoner', 'Giant', 'Ogre', 'Bear', 'Cub', 'Elf'], []], records).put(0, 'Summoner'), 0, 'Giant', 'Ogre', 'Bear', 'Cub', 'Elf').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Summoner')[0], index: 0 });
    settle(g);
    expect(g.question).toMatchObject({ kind: 'search', total: { op: '<=', value: 6 } });
    return g;
  };

  it("the plain answer keeps to the total and is accepted", () => {
    const g = setup();
    const a = defaultAnswer(g.question!) as string[];
    const sum = a.reduce((n, x) => n + (g.t.defs[g.t.cards[x].defId].manaValue ?? 0), 0);
    expect(sum).toBeLessThanOrEqual(6);
    expect(a.length).toBeGreaterThan(0);
    expect(g.refusal({ kind: 'answer', seat: 0, answer: a })).toBeNull();
  });

  it('the computer finds the best creatures that fit (the 6 or the 5 + 1, never over), and the engine takes it', () => {
    const g = setup();
    const ai = new AiPlayer(0, g.behaviourOf, { rng: rngOf(1) });
    const step = aiStep(g.t, 0, ai, g.behaviourOf);
    expect(step?.action?.kind).toBe('answer');
    expect(step!.refused).toBe(0);
    const picked = (step!.action as { answer: string[] }).answer.map((x) => name(g, x)).sort();
    const sum = picked.reduce((n, x) => n + ({ Giant: 6, Ogre: 5, Bear: 2, Cub: 2, Elf: 1 } as Record<string, number>)[x], 0);
    expect(sum).toBe(6);
    expect(new Set(picked).size).toBe(picked.length);
  });

  it('pickWithinTotal: or less, or more, exactly, unknown values left out, empty when nothing fits', () => {
    const of = { a: 1, b: 2, c: 4, d: null, e: 7 };
    const t = (op: ChoiceTotal['op'], value: number): ChoiceTotal => ({ stat: 'mana_value', op, value, of });
    const sum = (ids: string[]) => ids.reduce((n, x) => n + ((of as Record<string, number | null>)[x] ?? 0), 0);
    expect(sum(pickWithinTotal(['a', 'b', 'c', 'd', 'e'], t('<=', 6), 9))).toBeLessThanOrEqual(6);
    expect(pickWithinTotal(['a', 'b', 'c', 'd', 'e'], t('<=', 6), 9)).not.toContain('d');
    expect(sum(pickWithinTotal(['a', 'b', 'c', 'e'], t('<', 3), 9))).toBeLessThan(3);
    expect(pickWithinTotal(['a', 'b', 'c', 'e'], t('<=', 6), 1)).toHaveLength(1);
    expect(sum(pickWithinTotal(['a', 'b', 'c', 'e'], t('>=', 8), 9))).toBeGreaterThanOrEqual(8);
    expect(pickWithinTotal(['a', 'b'], t('>=', 8), 9)).toEqual([]);
    expect(sum(pickWithinTotal(['a', 'b', 'c'], t('==', 5), 9))).toBe(5);
    expect(pickWithinTotal(['e'], t('<=', 6), 9)).toEqual([]);
    expect(pickWithinTotal(['a', 'a', 'b'], t('<=', 9), 9).filter((x) => x === 'a')).toHaveLength(1);
  });

  it('every question kind and shape (the dec22 ones included) gets a legal default answer', () => {
    const total = (op: ChoiceTotal['op'], value: number, of: Record<string, number | null>): ChoiceTotal => ({ stat: 'mana_value', op, value, of });
    const Q: Question[] = [
      { kind: 'may', seat: 0, text: 'begin the game with it on the battlefield? (103.6a)' },
      { kind: 'pay', seat: 0, costs: 'Sacrifice a creature', text: 'kicker' },
      { kind: 'choose_objects', seat: 0, among: ['h1', 'h2', 'h3'], min: 2, max: 2, text: 'exile 2 cards from your hand (opening hand)' },
      { kind: 'choose_objects', seat: 0, among: ['p1', 'p2', 'p3'], min: 0, max: 2, text: 'which players (up to 2)' },
      { kind: 'choose_objects', seat: 0, among: ['p1', 'p2'], min: 2, max: 2, text: 'two players' },
      { kind: 'choose_objects', seat: 0, among: ['m1', 'm2', 'm3'], min: 0, max: 2, text: 'return up to 2 of them' },
      { kind: 'choose_objects', seat: 0, among: ['g1', 'g2', 'g3'], min: 0, max: 3, total: total('>=', 4, { g1: 1, g2: 2, g3: 4 }), text: 'collect evidence 4' },
      { kind: 'choose_objects', seat: 0, among: ['g1', 'g2', 'g3'], min: 1, max: 3, total: total('<=', 3, { g1: 1, g2: 2, g3: 4 }), text: 'one or more with total 3 or less' },
      { kind: 'search', seat: 0, among: ['l1', 'l2', 'l3', 'l4'], unsure: [], max: 4, to: 'battlefield', total: total('<=', 6, { l1: 6, l2: 5, l3: 2, l4: 1 }), text: 'any number with total 6 or less' },
      { kind: 'search', seat: 0, among: ['l1', 'l2'], unsure: ['l2'], max: 1, min: 1, to: 'hand', text: 'a card' },
      { kind: 'order_library', seat: 0, cards: ['a', 'b'], away: 'bottom', text: 'scry 2' },
      { kind: 'choose_option', seat: 0, options: ['Galactus', 'Ana'], text: 'attack which of the tied players' },
      { kind: 'number', seat: 0, text: 'replicate {1}: pay it how many times?' },
      { kind: 'number', seat: 0, text: 'squad {2}: pay it how many times?' },
      { kind: 'dig', seat: 0, cards: ['a', 'b', 'c'], fit: ['b'], min: 0, max: 1, to: 'hand', rest: 'bottom', reveal: false, text: 'look at the top 3' },
      { kind: 'roll', seat: 0, sides: 3, text: 'roll to destroy one of 3 at random' },
      { kind: 'choose_modes', seat: 0, options: ['a', 'b', 'c'], min: 1, max: 1, unavailable: { 0: 'no legal target' }, text: 'choose one' },
      { kind: 'order_items', seat: 0, items: [{ id: 'x', label: 'x' }, { id: 'y', label: 'y' }], text: 'order' },
      { kind: 'divide', seat: 0, total: 3, parts: [{ id: 'a', label: 'a' }, { id: 'b', label: 'b' }], preset: [3, 0], text: 'divide' },
    ];
    for (const q of Q) {
      const a = defaultAnswer(q);
      const ctx = `${q.kind}: ${q.text}`;
      switch (q.kind) {
        case 'may': case 'pay': expect(typeof a).toBe('boolean'); break;
        case 'choose_option': expect(a).toBeGreaterThanOrEqual(0); expect(a).toBeLessThan(q.options.length); break;
        case 'number': expect(a).toBe(0); break;
        case 'roll': expect(Number.isInteger(a)).toBe(true); expect(a).toBeGreaterThanOrEqual(1); expect(a).toBeLessThanOrEqual(q.sides); break;
        case 'choose_modes': {
          const picks = (a as string[]).map(Number);
          expect(picks.length).toBeGreaterThanOrEqual(q.min);
          expect(picks.length).toBeLessThanOrEqual(q.max);
          for (const p of picks) expect(q.unavailable?.[String(p)]).toBeUndefined();
          break;
        }
        case 'order_items': expect([...(a as string[])].sort()).toEqual(q.items.map((i) => i.id).sort()); break;
        case 'divide': expect((a as number[]).reduce((n, x) => n + x, 0)).toBe(q.total); break;
        case 'order_library': { const o = a as { top: string[]; away: string[] }; expect([...o.top, ...o.away].sort()).toEqual([...q.cards].sort()); break; }
        case 'dig': { const o = a as { top: string[]; away: string[] }; expect(o.top.length).toBeGreaterThanOrEqual(q.min); expect(o.top.length).toBeLessThanOrEqual(q.max); for (const x of o.top) expect(q.fit).toContain(x); break; }
        case 'choose_objects': case 'search': {
          const ids = a as string[];
          expect(new Set(ids).size).toBe(ids.length);
          for (const x of ids) expect(q.among).toContain(x);
          expect(ids.length).toBeLessThanOrEqual(q.max);
          const min = q.kind === 'search' ? q.min ?? 0 : q.min;
          if (!(q.total && ids.length === 0)) expect(ids.length).toBeGreaterThanOrEqual(min);
          if (q.total && ids.length) {
            const s = ids.reduce((n, x) => n + (q.total!.of[x] ?? 0), 0);
            const ok = { '<=': s <= q.total.value, '<': s < q.total.value, '>=': s >= q.total.value, '>': s > q.total.value, '==': s === q.total.value, '!=': s !== q.total.value }[q.total.op];
            expect([ctx, ok]).toEqual([ctx, true]);
          }
          break;
        }
      }
    }
  });
});

describe('2: a gift that sets off a trigger (702.174j, 603.3)', () => {
  const CARDS: Record<string, CardSpec> = { ...BASE, Parcel: ['Sorcery', 'Gift a tapped Fish', undefined, 1, '{U}'], Host: ['Creature — Human', '', ['2', '2'], 2, '{1}{W}'] };
  const records = {
    // "Gift a tapped Fish. Exile target creature."
    Parcel: rec('Parcel', 'Sorcery', [{ kind: 'keyword', name: 'gift', param: 'a tapped Fish' }, { kind: 'spell', effects: [{ kind: 'exile', what: { quantifier: 'target', types: ['creature'] } }] }]),
    // "Whenever another creature you control enters, choose one — you gain 1 life; or you gain 2 life."
    Host: rec('Host', 'Creature — Human', [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'another', types: ['creature'], controller: 'you' } }, effects: [{ kind: 'choose_modes', min: 1, max: 1, modes: [[{ kind: 'gain_life', who: 'you', amount: 1 }], [{ kind: 'gain_life', who: 'you', amount: 2 }]] } as Effect] }], ['2', '2']),
  };

  it("the opponent's trigger waits for the spell to finish, then goes on the stack; both resolve", () => {
    const g = new LiveTable(CARDS, [['Parcel'], ['Host']], records).put(1, 'Host').act({ kind: 'start' });
    const [host] = g.field('Host', 1);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Parcel'), targets: { t0: [{ iid: host }] }, pay: { self: true } });
    if (g.question?.kind === 'choose_objects') g.act({ kind: 'answer', seat: 0, answer: ['p1'] });
    expect(g.stackNames()).toEqual(['Parcel']);
    g.act({ kind: 'pass', seat: 0 });
    // Seat 1's pass resolves the spell: the Fish enters first, Host triggers; the mode is asked as it goes on the stack.
    g.act({ kind: 'pass', seat: 1 });
    expect(g.question).toMatchObject({ kind: 'choose_modes', seat: 1 });
    g.act({ kind: 'answer', seat: 1, answer: ['1'] });
    // The spell resolved (Host exiled) and the trigger is on the stack now, alone.
    expect(names(g, 1, 'exile')).toEqual(['Host']);
    expect(g.snap.stack.history.map((h) => h.item.source.name)).toContain('Parcel');
    expect(g.snap.stack.items.map((i) => i.source.name)).toEqual(['Host']);
    settle(g);
    expect(g.t.players[1].life).toBe(42);
    expect(g.t.players[1].zones.battlefield.map((x) => name(g, x))).toEqual(['Fish']);
    expect(g.replayed()).toEqual(g.t);
  });

  it('the computer answering for seat 1 gets through the whole thing without a refusal', () => {
    const g = new LiveTable(CARDS, [['Parcel'], ['Host']], records).put(1, 'Host').act({ kind: 'start' });
    const [host] = g.field('Host', 1);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Parcel'), targets: { t0: [{ iid: host }] }, pay: { self: true } });
    if (g.question?.kind === 'choose_objects') g.act({ kind: 'answer', seat: 0, answer: ['p1'] });
    g.act({ kind: 'pass', seat: 0 });
    const ai = new AiPlayer(1, g.behaviourOf, { rng: rngOf(3) });
    for (let i = 0; i < 6 && (g.snap.pending?.seat === 1 || g.snap.stack.priority === 1); i++) {
      const step = aiStep(g.t, 1, ai, g.behaviourOf);
      expect(step).not.toBeNull();
      expect(step!.refused).toBe(0);
      for (const e of step!.events) g.t = (require('@/game') as typeof import('@/game')).apply(g.t, e);
      void viewFor;
    }
    expect(names(g, 1, 'exile')).toEqual(['Host']);
  });
});

describe('3: "when this dies, if it\'s not a token, create a token that\'s a copy of it, except it\'s an artifact"', () => {
  const CARDS: Record<string, CardSpec> = { ...BASE, Tyrant: ['Creature — Dinosaur', '', ['6', '6'], 7, '{5}{G}{G}'], Doom: ['Instant', '', undefined, 1, '{B}'] };
  const records = {
    Tyrant: rec('Tyrant', 'Creature — Dinosaur', [
      { kind: 'keyword', name: 'trample' },
      { kind: 'triggered', event: { on: 'dies', what: { quantifier: 'this' } }, condition: { kind: 'that_is', what: { quantifier: 'this', is: ['nontoken'] } }, effects: [
        { kind: 'create_token', who: 'you', amount: 1, token: { name: 'copy', types: [], copyOf: { quantifier: 'this' }, exceptions: { addTypes: ['artifact'] } } } as Effect,
      ] },
    ], ['6', '6']),
    // "Destroy target creature."
    Doom: rec('Doom', 'Instant', [{ kind: 'spell', effects: [{ kind: 'destroy', what: { quantifier: 'target', types: ['creature'] } }] }]),
  };
  const kill = (g: LiveTable, iid: string) => {
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Doom'), targets: { t0: [{ iid }] }, pay: { self: true } });
    settle(g);
  };

  it('the card dies: a token copy of it, an artifact too, with its abilities; nothing by hand', () => {
    const g = new LiveTable(CARDS, [['Tyrant', 'Doom'], []], records).put(0, 'Tyrant').act({ kind: 'start' });
    kill(g, g.field('Tyrant')[0]);
    expect(names(g, 0, 'graveyard')).toContain('Tyrant');
    const [tok] = g.field('Tyrant');
    expect(tok).toBeDefined();
    expect(g.t.cards[tok].isToken).toBe(true);
    expect(g.snap.notes.join('\n')).not.toMatch(/by hand/);
    const chars = (require('@/rules/engine/characteristics') as typeof import('@/rules/engine/characteristics')).charsFor({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf)(tok)!;
    expect(chars.typeLine).toMatch(/Artifact/);
    expect(chars.typeLine).toMatch(/Creature/);
    expect(chars.keywords).toContain('trample');
    expect([chars.power, chars.toughness]).toEqual([6, 6]);
    expect(g.replayed()).toEqual(g.t);
  });

  it('the card is back in its hand before the trigger resolves (a new object, 400.7): the copy is of the card as it last was', () => {
    const g = new LiveTable(CARDS, [['Tyrant', 'Doom'], []], records).put(0, 'Tyrant').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Doom'), targets: { t0: [{ iid: g.field('Tyrant')[0] }] }, pay: { self: true } });
    for (let i = 0; i < 4 && !g.stackNames().includes('Tyrant'); i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(g.stackNames()).toEqual(['Tyrant']);
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.find(0, 'Tyrant', 'graveyard')], to: 'hand' }] });
    settle(g);
    expect(names(g, 0, 'hand')).toContain('Tyrant');
    const [tok] = g.field('Tyrant');
    expect(tok).toBeDefined();
    expect(g.t.cards[tok].isToken).toBe(true);
    const chars = (require('@/rules/engine/characteristics') as typeof import('@/rules/engine/characteristics')).charsFor({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf)(tok)!;
    expect(chars.typeLine).toMatch(/Artifact/);
    expect(g.snap.notes.join('\n')).not.toMatch(/token copies/);
  });

  it('the token copy dies: it is a token, so nothing more', () => {
    const g = new LiveTable(CARDS, [['Tyrant', 'Doom', 'Doom'], []], records).put(0, 'Tyrant').act({ kind: 'start' });
    kill(g, g.field('Tyrant')[0]);
    const [tok] = g.field('Tyrant');
    kill(g, tok);
    expect(g.field('Tyrant')).toHaveLength(0);
    // 603.4 / 704.5d: the token is gone, but it was a token: the "if" is false, nothing is left to do by hand.
    expect(g.snap.notes.join('\n')).not.toMatch(/token cop|by hand/);
    expect(g.snap.stack.history.filter((h) => h.item.source.name === 'Tyrant')).toHaveLength(1);
  });
});

describe('PH-05: the computer blitzes', () => {
  const CARDS: Record<string, CardSpec> = {
    ...BASE,
    Peak: ['Basic Land — Mountain', '({T}: Add {R}.)'],
    Boss: ['Legendary Creature — Devil Rogue', '', ['2', '3'], 3, '{B}{R}{G}'],
    Brute: ['Creature — Ogre', '', ['5', '5'], 5, '{4}{R}'],
  };
  const records = {
    // "Each creature spell you cast with mana value 4 or greater has blitz; its blitz cost is its mana cost."
    // "Blitz costs you pay cost {1} less for each time you've cast your commander from the command zone this game."
    Boss: rec('Boss', 'Legendary Creature — Devil Rogue', [
      { kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'each', noun: 'spell', types: ['creature'], controller: 'you', stat: { stat: 'mana_value', op: '>=', value: 4 } }, keywords: ['blitz'], keywordCost: 'its_mana_cost', layer: '6' } },
      { kind: 'static', effect: { kind: 'cost_change', what: { quantifier: 'each', noun: 'spell', controller: 'you' }, delta: '-{1}', per: { ref: 'commander_casts' }, who: 'you', onlyAlt: 'blitz' } },
    ] as Ability[], ['2', '3']),
  };
  const table = (lands: number, oppLife = 40) => {
    const peaks = Array.from({ length: lands }, () => 'Peak');
    const g = new LiveTable(CARDS, [['Boss', ...peaks, 'Brute'], []], records).put(0, 'Boss', ...peaks);
    const boss = g.field('Boss')[0];
    g.t = { ...g.t, cards: { ...g.t.cards, [boss]: { ...g.t.cards[boss], commander: true } }, players: g.t.players.map((p) => (p.seat === 0 ? { ...p, commanderCasts: { [g.t.cards[boss].defId]: 2 } } : { ...p, life: oppLife })) };
    return g.act({ kind: 'start' });
  };

  it('the plain cost is out of reach but the cheaper blitz is not: it blitzes, and the engine takes it', () => {
    const g = table(3);
    const a = new AiPlayer(0, g.behaviourOf, { rng: rngOf(1) }).decide(viewFor(g.t, 0));
    expect(a).toMatchObject({ kind: 'cast', iid: g.hand('Brute'), info: { alt: 'blitz' } });
    g.act(a!);
    settle(g);
    expect(g.field('Brute')).toHaveLength(1);
  });

  it('it can pay the plain cost and the blitz is not lethal: the plain cast', () => {
    const g = table(6);
    const a = new AiPlayer(0, g.behaviourOf, { rng: rngOf(1) }).decide(viewFor(g.t, 0)) as { kind: string; iid: string; info?: { alt?: string } };
    expect(a).toMatchObject({ kind: 'cast', iid: g.hand('Brute') });
    expect(a.info?.alt).toBeUndefined();
  });

  it('a hasty blitzed creature would be lethal: it blitzes even with the plain cost in reach', () => {
    const g = table(6, 5);
    const a = new AiPlayer(0, g.behaviourOf, { rng: rngOf(1) }).decide(viewFor(g.t, 0));
    expect(a).toMatchObject({ kind: 'cast', iid: g.hand('Brute'), info: { alt: 'blitz' } });
  });
});

describe('PA-09: a 0-power token fed to a sacrifice outlet', () => {
  const CARDS: Record<string, CardSpec> = { ...BASE, Altar: ['Artifact', ''], Nest: ['Artifact', ''] };
  const records = {
    // "Sacrifice a creature: you gain 2 life."
    Altar: rec('Altar', 'Artifact', [{ kind: 'activated', isManaAbility: false, costs: [{ kind: 'sacrifice', what: { quantifier: 'a', types: ['creature'] } }], effects: [{ kind: 'gain_life', who: 'you', amount: 2 }] } as Ability]),
    // "{T}: create a 0/1 Egg creature token." (setup for the fodder)
    Nest: rec('Nest', 'Artifact', [{ kind: 'activated', isManaAbility: false, costs: [{ kind: 'tap' }], effects: [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Egg', power: '0', toughness: '1', types: ['creature', 'Egg'] } } as Effect] } as Ability]),
  };
  const egg = () => {
    const g = new LiveTable(CARDS, [['Altar', 'Nest', 'Bear'], []], records).put(0, 'Altar', 'Nest', 'Bear').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Nest')[0], index: 0 });
    settle(g);
    expect(g.field('Egg')).toHaveLength(1);
    return g;
  };

  it('with an Egg: it activates the outlet and gives up the Egg, never the Bear', () => {
    const g = egg();
    const p = new AiPlayer(0, g.behaviourOf, { rng: rngOf(1) });
    let used = false;
    for (let i = 0; i < 12 && g.field('Egg').length; i++) {
      const st = aiStep(g.t, 0, p, g.behaviourOf);
      if (!st) break;
      if (st.action?.kind === 'activate' && st.action.iid === g.field('Altar')[0]) used = true;
      for (const e of st.events) g.t = (require('@/game') as typeof import('@/game')).apply(g.t, e);
      if (st.action?.kind === 'pass' && !g.snap.stack.items.length) break;
    }
    expect(used).toBe(true);
    settle(g);
    expect(g.field('Egg')).toHaveLength(0);
    expect(g.field('Bear')).toHaveLength(1);
    expect(g.t.players[0].life).toBe(42);
  });

  it('without a 0-power token: the outlet is left alone', () => {
    const g = new LiveTable(CARDS, [['Altar', 'Bear'], []], records).put(0, 'Altar', 'Bear').act({ kind: 'start' });
    const a = new AiPlayer(0, g.behaviourOf, { rng: rngOf(1) }).decide(viewFor(g.t, 0));
    expect(a).not.toMatchObject({ kind: 'activate', iid: g.field('Altar')[0] });
  });
});

describe('PH-06: "any target" damage is never aimed at the computer itself', () => {
  const CARDS: Record<string, CardSpec> = { ...BASE, Martyr: ['Creature — Human', '', ['1', '1'], 1, '{R}'], Doom: ['Instant', '', undefined, 1, '{B}'] };
  const records = {
    // "When this dies, it deals 2 damage to any target."
    Martyr: rec('Martyr', 'Creature — Human', [{ kind: 'triggered', event: { on: 'dies', what: { quantifier: 'this' } }, effects: [{ kind: 'damage', to: 'any_target', amount: 2 } as Effect] }], ['1', '1']),
    Doom: rec('Doom', 'Instant', [{ kind: 'spell', effects: [{ kind: 'destroy', what: { quantifier: 'target', types: ['creature'] } }] }]),
  };
  const run = (oppCreature: boolean) => {
    const g = new LiveTable(CARDS, [['Martyr', 'Bear', 'Doom'], oppCreature ? ['Elf'] : []], records).put(0, 'Martyr', 'Bear');
    if (oppCreature) g.put(1, 'Elf');
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Doom'), targets: { t0: [{ iid: g.field('Martyr')[0] }] }, pay: { self: true } });
    for (let i = 0; i < 6 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(g.snap.pending?.seat).toBe(0);
    const p = new AiPlayer(0, g.behaviourOf, { rng: rngOf(2) });
    const a = p.decide(viewFor(g.t, 0)) as { kind: string; answer: string[] };
    expect(a.kind).toBe('answer');
    return { g, picked: a.answer };
  };
  it('no creature of theirs: the opponent, never itself or its own creature', () => {
    const { g, picked } = run(false);
    expect(picked).toEqual(['p1']);
    expect(picked).not.toContain(g.field('Bear')[0]);
  });
  it('with a creature of theirs: that creature or the opponent, never its own side', () => {
    const { g, picked } = run(true);
    expect(picked).toHaveLength(1);
    expect(['p1', g.field('Elf', 1)[0]]).toContain(picked[0]);
  });
});
