/**
 * Night 2, warp given by another permanent, at the live table. Made-up cards only, given as records in the
 * vocabulary of rules/behaviour/types.ts (or read by the reader).
 *
 *  - 702.185a + 113.6: a static ability that gives warp to cards in its controller's hand: the cards it covers
 *    get the warp cost on the cast menu; cast that way the permanent is exiled at the next end step.
 *  - 702.185a–b: only the card its own warp ability exiled may be cast from exile, by its owner, once the turn
 *    it was exiled has ended; from exile there is no warp cost (warp is from the hand).
 *  - 601.3: a card that is simply in exile goes through by hand, with a note.
 *  - 118.9a: printed warp and a granted warp at another cost: the player's choice is the one charged.
 *  - 508.4: the question for a creature put onto the battlefield attacking doesn't take an empty answer.
 *  - 106.6: the note for a cost the floating mana doesn't cover names the tied mana that may pay for it.
 */
import { apply, type CardDef } from '@/game';
import type { Ability, CardBehaviour } from '@/rules/behaviour/types';
import { altCosts } from '@/rules/engine/altCosts';
import { behaviourFor } from '@/rules/engine/catalog';
import { spellCost } from '@/rules/engine/costs';
import { LiveTable, type CardSpec } from './liveTable';

const notes = (g: LiveTable) => [...(g.snap.notes ?? []), ...(g.snap.recent ?? [])].join('\n');
const rec = (name: string, typeLine: string, abilities: Ability[], pt?: [string, string]): CardBehaviour =>
  behaviourFor({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null } as CardDef, { [name]: { name, faces: [{ name, abilities }] } })!;
const answer = (g: LiveTable, a: unknown) => g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: a } as never);
/** Pass, answering every question the plain way (nothing chosen, "no"), until `done`. */
const run = (g: LiveTable, done: () => boolean) => {
  for (let i = 0; i < 200 && !done(); i++) {
    const q = g.question;
    if (q) answer(g, q.kind === 'choose_objects' ? [] : q.kind === 'divide' ? q.preset : q.kind === 'may' ? false : 0);
    else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
  }
};
const settle = (g: LiveTable) => run(g, () => !g.snap.stack.items.length && !g.snap.pending);
const setup = (g: LiveTable, seat: number, iids: string[], to: 'exile' | 'graveyard' | 'battlefield' | 'library') => { const e = { type: 'move' as const, seat, iids, to }; g.t = apply(g.t, e); g.log.push(e); return g; };
const zoneOf = (g: LiveTable, iid: string) => { for (const p of g.t.players) for (const [z, ids] of Object.entries(p.zones)) if ((ids as string[]).includes(iid)) return z; return null; };
const alts = (g: LiveTable, iid: string, seat = 0) => altCosts({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf, seat, iid).map((a) => a.label);
/** Tap `n` untapped Peaks for mana. */
const tap = (g: LiveTable, n: number, seat = 0) => { for (const iid of g.field('Peak', seat).filter((i) => !g.t.cards[i].tapped).slice(0, n)) g.act({ kind: 'activate', seat, iid, index: 0 }); };
const floating = (g: LiveTable, seat = 0) => Object.values(g.snap.pool?.[String(seat)] ?? {}).reduce((a: number, b) => a + (b as number), 0);
const warped = (g: LiveTable) => (g.snap.overlay.mayPlay ?? []).filter((m) => m.warped);

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Peak: ['Basic Land — Mountain', '({T}: Add {R}.)'],
  Captain: ['Creature — Human', '', ['3', '5'], 4, '{2}{R}{R}'],
  Imp: ['Creature — Imp', '', ['6', '6'], 6, '{4}{R}{R}'],
  Cog: ['Artifact', 'Flash', undefined, 4, '{4}'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Spark: ['Instant', 'Spark deals 1 damage to any target.', undefined, 1, '{R}'],
  Comet: ['Creature — Elemental', '', ['4', '4'], 5, '{3}{R}{R}'],
  Tinker: ['Creature — Human', '', ['1', '1'], 2, '{1}{R}'],
};
const COLORS: Record<string, string[]> = { Captain: ['R'], Imp: ['R'], Spark: ['R'], Comet: ['R'], Bear: ['G'], Tinker: ['R'] };
const records = {
  // "Artifact cards and red creature cards in your hand have warp {1}{R}."
  Captain: rec('Captain', 'Creature — Human', [{ kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'each', noun: 'card', zone: 'hand', controller: 'you', anyOf: [{ quantifier: 'each', types: ['artifact'] }, { quantifier: 'each', types: ['creature'], colors: ['red'] }] }, keywords: [], abilities: [{ kind: 'keyword', name: 'warp', param: '{1}{R}' }], layer: '6' } }], ['3', '5']),
  // Printed warp {R}.
  Comet: rec('Comet', 'Creature — Elemental', [{ kind: 'keyword', name: 'warp', param: '{R}' }], ['4', '4']),
  // "Artifact spells you cast cost {1} less to cast."
  Tinker: rec('Tinker', 'Creature — Human', [{ kind: 'static', effect: { kind: 'cost_change', what: { quantifier: 'a', noun: 'spell', types: ['artifact'] }, delta: '-{1}', who: 'you' } }], ['1', '1']),
};
const PEAKS = ['Peak', 'Peak', 'Peak', 'Peak', 'Peak', 'Peak'];
const table = (mine: string[], theirs: string[] = ['Bear'], onField: string[] = ['Captain'], theirField: string[] = []) => {
  const g = new LiveTable(CARDS, [[...onField, ...PEAKS, ...mine], [...theirField, ...theirs]], records);
  for (const [n, c] of Object.entries(COLORS)) if (g.t.defs[n]) g.t.defs[n].colors = c;
  g.put(0, ...onField, ...PEAKS);
  if (theirField.length) g.put(1, ...theirField);
  return g.act({ kind: 'start' });
};
/** Cast `name` from the hand for the granted warp cost, paid with two Peaks, and let it resolve. */
const warpIt = (g: LiveTable, name: string) => {
  const iid = g.hand(name);
  tap(g, 2);
  g.act({ kind: 'cast', seat: 0, iid, info: { alt: 'warp' } });
  expect(floating(g)).toBe(0);
  settle(g);
  return iid;
};
const myNextTurn = (g: LiveTable) => run(g, () => g.t.turn > 1 && g.t.activeSeat === 0 && g.t.step === 'main1' && !g.snap.stack.items.length);

describe('"cards in your hand have warp" (702.185a, 113.6)', () => {
  it('the cards the static covers get the warp cost; the others do not', () => {
    const g = table(['Imp', 'Cog', 'Bear', 'Spark', 'Forest'], ['Imp', 'Cog']);
    expect(alts(g, g.hand('Imp'))).toEqual(['Warp {1}{R} (Captain)']);
    expect(alts(g, g.hand('Cog'))).toEqual(['Warp {1}{R} (Captain)']);
    // A green creature, a red instant, a land: not covered.
    for (const n of ['Bear', 'Spark', 'Forest']) expect(alts(g, g.hand(n))).toEqual([]);
    // The opponent's hand isn't "your hand".
    expect(alts(g, g.hand('Imp', 1), 1)).toEqual([]);
    expect(alts(g, g.hand('Cog', 1), 1)).toEqual([]);
    // Nor a card of mine that isn't in my hand.
    const cog = g.hand('Cog');
    setup(g, 0, [cog], 'graveyard');
    expect(alts(g, cog)).toEqual([]);
  });

  it('without the permanent nobody has it, and that way of casting is refused', () => {
    const g = table(['Imp', 'Cog', 'Captain'], ['Bear'], []);
    expect(alts(g, g.hand('Imp'))).toEqual([]);
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Imp'), info: { alt: 'warp' } })).toMatch(/can't be cast that way/);
  });

  it('a creature cast for the granted cost is charged that cost and exiled at the next end step', () => {
    const g = table(['Imp']);
    const imp = warpIt(g, 'Imp');
    expect(zoneOf(g, imp)).toBe('battlefield');
    expect(notes(g)).toMatch(/Imp was warped/);
    expect(notes(g)).not.toMatch(/doesn't cover/);
    run(g, () => zoneOf(g, imp) === 'exile' || g.t.turn > 2);
    expect(zoneOf(g, imp)).toBe('exile');
    expect(warped(g)).toMatchObject([{ iids: [imp], seat: 0, mode: 'cast', turn: 1 }]);
  });

  it('a noncreature artifact too; its owner casts it from exile on a later turn for its mana cost, and then it stays', () => {
    const g = table(['Cog']);
    const cog = warpIt(g, 'Cog');
    // A raised hand keeps my priority in the end step once the warp trigger has resolved.
    run(g, () => g.t.step === 'end' && g.snap.stack.items.length > 0);
    g.act({ kind: 'hold', seat: 0, on: true });
    run(g, () => zoneOf(g, cog) === 'exile' || g.t.turn > 1);
    expect(zoneOf(g, cog)).toBe('exile');
    // The same turn (it has flash, so only warp's own "after the current turn has ended" stops it).
    expect([g.t.turn, g.t.step, g.snap.stack.priority]).toEqual([1, 'end', 0]);
    expect(g.refusal({ kind: 'cast', seat: 0, iid: cog })).toMatch(/once this turn has ended \(702\.185a\)/);
    // On the opponent's turn it may be cast (the turn it was exiled has ended), by its owner only.
    run(g, () => g.t.turn === 2 && g.t.step === 'main1');
    expect(g.refusal({ kind: 'cast', seat: 1, iid: cog })).toMatch(/Cast it from your hand/);
    myNextTurn(g);
    // From exile there is no warp cost: warp is from the hand.
    expect(alts(g, cog)).toEqual([]);
    expect(g.refusal({ kind: 'cast', seat: 0, iid: cog, info: { alt: 'warp' } })).toMatch(/can't be cast that way/);
    tap(g, 4);
    g.act({ kind: 'cast', seat: 0, iid: cog });
    expect(floating(g)).toBe(0);
    expect(notes(g)).not.toMatch(/doesn't see what allows it/);
    expect(warped(g)).toEqual([]);
    settle(g);
    expect(zoneOf(g, cog)).toBe('battlefield');
    const turn = g.t.turn;
    run(g, () => g.t.turn > turn);
    expect(zoneOf(g, cog)).toBe('battlefield');
  });

  it('the permanent that gave warp leaving after the cast changes nothing: still exiled, still castable later', () => {
    const g = table(['Cog']);
    const cog = warpIt(g, 'Cog');
    setup(g, 0, g.field('Captain'), 'graveyard');
    run(g, () => zoneOf(g, cog) === 'exile' || g.t.turn > 2);
    expect(zoneOf(g, cog)).toBe('exile');
    expect(warped(g)).toMatchObject([{ iids: [cog], seat: 0 }]);
    myNextTurn(g);
    tap(g, 4);
    g.act({ kind: 'cast', seat: 0, iid: cog });
    expect(notes(g)).not.toMatch(/doesn't see what allows it/);
    settle(g);
    expect(zoneOf(g, cog)).toBe('battlefield');
  });

  it('a cost reduction applies to the granted warp cost', () => {
    const g = table(['Cog', 'Imp'], ['Bear'], ['Captain', 'Tinker']);
    const view = { table: g.t, overlay: g.snap.overlay };
    const cost = (name: string) => spellCost(view, g.behaviourOf, 0, g.hand(name), 0, altCosts(view, g.behaviourOf, 0, g.hand(name))[0])!.total;
    expect(cost('Cog')).toBe(1);
    expect(cost('Imp')).toBe(2);
    tap(g, 1);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Cog'), info: { alt: 'warp' } });
    expect(floating(g)).toBe(0);
    expect(notes(g)).not.toMatch(/doesn't cover/);
  });

  it('printed warp and a granted warp at another cost: both are offered and the one chosen is charged (118.9a)', () => {
    const g = table(['Comet']);
    const comet = g.hand('Comet');
    expect(alts(g, comet)).toEqual(['Warp {R}', 'Warp {1}{R} (Captain)']);
    tap(g, 2);
    g.act({ kind: 'cast', seat: 0, iid: comet, info: { alt: 'warp', altCost: '{1}{R}' } });
    expect(floating(g)).toBe(0);
    const h = table(['Comet']);
    tap(h, 2);
    h.act({ kind: 'cast', seat: 0, iid: h.hand('Comet'), info: { alt: 'warp', altCost: '{R}' } });
    expect(floating(h)).toBe(1);
  });
});

describe('casting from exile because it was warped is a permission (702.185a–b, 601.3)', () => {
  it('a card that is simply in exile has none: its player is asked whether something allows it (601.3)', () => {
    const g = table(['Bear', 'Forest']);
    const bear = g.hand('Bear');
    setup(g, 0, [bear], 'exile');
    g.act({ kind: 'cast', seat: 0, iid: bear });
    expect(g.question?.kind).toBe('may');
    expect(g.question?.text).toMatch(/Bear from exile \(601\.3\)/);
  });

  it('a warped permanent exiled some other way before the end step has none either', () => {
    const g = table(['Cog']);
    const cog = warpIt(g, 'Cog');
    setup(g, 0, [cog], 'exile');
    run(g, () => g.t.turn > 1);
    expect(warped(g)).toEqual([]);
    myNextTurn(g);
    g.act({ kind: 'cast', seat: 0, iid: cog });
    expect(g.question?.kind).toBe('may');
    expect(g.question?.text).toMatch(/Cog from exile \(601\.3\)/);
  });

  it('printed warp: the exiled card has the permission, from the turn after', () => {
    const g = table(['Comet'], ['Bear'], []);
    const comet = g.hand('Comet');
    tap(g, 1);
    g.act({ kind: 'cast', seat: 0, iid: comet, info: { alt: 'warp' } });
    settle(g);
    run(g, () => zoneOf(g, comet) === 'exile' || g.t.turn > 2);
    expect(warped(g)).toMatchObject([{ iids: [comet], seat: 0, turn: 1 }]);
    expect(notes(g)).toMatch(/Comet: exiled by warp — Gabo may cast it from exile for its mana cost once this turn has ended/);
    myNextTurn(g);
    tap(g, 5);
    g.act({ kind: 'cast', seat: 0, iid: comet });
    expect(notes(g)).not.toMatch(/doesn't see what allows it/);
    expect(floating(g)).toBe(0);
  });
});

describe('put onto the battlefield attacking: the choice is never guessed (508.4)', () => {
  const C2: Record<string, CardSpec> = { Forest: CARDS.Forest, Bear: ['Creature — Bear', '', ['2', '2']], Caller: ['Creature — Human', '', ['1', '1']], Walker: ['Legendary Planeswalker — Test', ''] };
  const r2 = {
    Caller: rec('Caller', 'Creature — Human', [{ kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'this' } }, effects: [
      { kind: 'move', what: { quantifier: 'each', noun: 'card', types: ['creature'], zone: 'graveyard', controller: 'you' }, from: 'graveyard', to: 'battlefield', tapped: true, attacking: 'chosen' },
    ] }], ['1', '1']),
  };
  const toChoice = (seats: string[][], walkerSeat: number) => {
    const g = new LiveTable(C2, seats, r2).put(0, 'Caller').put(walkerSeat, 'Walker');
    const bear = g.hand('Bear');
    setup(g, 0, [bear], 'graveyard');
    const walker = g.field('Walker', walkerSeat)[0];
    g.t = apply(g.t, { type: 'counter', seat: walkerSeat, iid: walker, kind: 'loyalty', delta: 5 });
    g.act({ kind: 'start' });
    run(g, () => !!g.snap.pending);
    answer(g, g.field('Caller'));
    if (g.question?.kind === 'choose_option') answer(g, 0);
    run(g, () => /enters attacking/.test(g.question?.text ?? '') || g.t.step === 'main2');
    return { g, walker, bear };
  };
  it('two seats: the player or their planeswalker; an empty answer is refused and the question stays', () => {
    const { g, walker, bear } = toChoice([['Caller', 'Bear'], ['Walker']], 1);
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0, min: 1, max: 1, among: ['p1', walker] });
    expect(g.refusal({ kind: 'answer', seat: 0, answer: [] } as never)).toMatch(/choose which player or planeswalker it attacks \(508\.4\)/);
    expect(g.refusal({ kind: 'answer', seat: 0, answer: ['p7'] } as never)).toMatch(/508\.4/);
    expect(g.question?.text).toMatch(/enters attacking/);
    answer(g, [walker]);
    run(g, () => g.t.step === 'main2');
    // The Bear's 2 damage came off the planeswalker's loyalty; the Caller's 1 off the player.
    expect(g.t.cards[walker].counters.loyalty).toBe(3);
    expect(zoneOf(g, bear)).toBe('battlefield');
  });
  it('three seats: each opponent and the planeswalker one of them controls', () => {
    const { g, walker, bear } = toChoice([['Caller', 'Bear'], ['Bear'], ['Walker']], 2);
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0, min: 1, max: 1, among: ['p1', 'p2', walker] });
    expect(g.refusal({ kind: 'answer', seat: 0, answer: [] } as never)).toMatch(/508\.4/);
    const life = g.t.players.map((p) => p.life);
    answer(g, ['p2']);
    run(g, () => g.t.step === 'main2');
    // The Caller attacked the first opponent; the Bear the player chosen for it.
    expect(g.t.players.map((p) => p.life)).toEqual([life[0], life[1] - 1, life[2] - 2]);
    expect(g.t.cards[walker].counters.loyalty).toBe(5);
    expect(zoneOf(g, bear)).toBe('battlefield');
  });
});

describe('the note for a cost the floating mana doesn\'t cover names the tied mana that may pay (106.6)', () => {
  const C3: Record<string, CardSpec> = {
    Forest: CARDS.Forest,
    Stone: ['Artifact', "{T}: Add {C}. This mana can't be spent to cast a nonartifact spell."],
    Gear: ['Artifact', '', undefined, 2, '{1}{G}'],
  };
  it('tied mana that could pay part of it is listed, not "none"', () => {
    const g = new LiveTable(C3, [['Stone', 'Gear'], ['Forest']]).put(0, 'Stone').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Stone')[0], index: 0 });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Gear') });
    expect(notes(g)).toMatch(/Gear: the floating mana \(C\) doesn't cover \{1\}\{G\}; pay it by hand/);
    expect(notes(g)).not.toMatch(/none that may be spent on this/);
  });
});
