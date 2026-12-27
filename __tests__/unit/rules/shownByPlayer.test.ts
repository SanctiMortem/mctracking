/**
 * The owner's report: an effect that reveals or exiles the top cards of EACH player's library showed them as one player's.
 * What a step showed everyone is kept by whose cards they are (`shownBy`), for every phone from its own side, and the
 * question that follows says the same. Made-up cards of the two shapes: "exile the top card of each player's library"
 * and "each player exiles from the top of their library until a nonland card".
 */
import { inTurnOrder, revealBetween } from '@/components/table/reveals';
import type { CardDef, TableEvent, TableState } from '@/game';
import { swapSeats, viewFor } from '@/game/view';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { snapshotOf, swapSnapshotSeats } from '@/rules/engine/live';
import { Scene } from '../../../rules/scripts/judge-sim/scene';

const made = (name: string, typeLine: string, manaCost = '{1}') =>
  ({ id: name, name, typeLine, oracleText: '', manaCost, manaValue: manaCost ? 1 : 0, colors: [], imageNormal: null, imageSmall: null, faces: null }) as unknown as CardDef;
const spell = (name: string, ...effects: unknown[]) => ({ oracleId: `x-${name}`, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities: [{ kind: 'spell', effects }] }] }) as unknown as CardBehaviour;
const NONLAND = { quantifier: 'a', noun: 'card', notTypes: ['land'] };
const FREE = { kind: 'cast_free', who: 'you', optional: true, mode: 'cast', what: { quantifier: 'each', noun: 'card', notTypes: ['land'], zone: 'exile', exiledWith: 'this' } };
const LIFE = { kind: 'gain_life', who: 'you', amount: 1 };
const cards: [CardDef, CardBehaviour | null][] = [
  [made('Lab Surge', 'Sorcery'), spell('Lab Surge', { kind: 'impulse', who: 'you', from: 'each_player', amount: 1, mode: 'cast', until: 'resolution', free: true })],
  [made('Lab Veil', 'Sorcery'), spell('Lab Veil', { kind: 'impulse', who: 'you', from: 'each_player', amount: 1, mode: 'cast', until: 'end_of_turn', faceDown: true })],
  [made('Lab Riot', 'Sorcery'), spell('Lab Riot', { kind: 'reveal_until', who: 'each_player', until: NONLAND, to: 'exile', rest: 'exile' }, FREE)],
  [made('Lab Show', 'Sorcery'), spell('Lab Show', { kind: 'reveal', who: 'each_player', what: 'top_of_library' })],
  [made('Lab Grind', 'Sorcery'), spell('Lab Grind', { kind: 'mill', who: 'each_player', amount: 2 })],
  [made('Lab Dig', 'Sorcery'), spell('Lab Dig', { kind: 'mill', who: 'you', amount: 2 })],
  [made('Lab Peek', 'Sorcery'), spell('Lab Peek', { kind: 'scry', who: 'you', amount: 2 })],
  ...['Gabo Song', 'Ana Song', 'Cara Song', 'Dani Song'].map((n): [CardDef, CardBehaviour] => [made(n, 'Sorcery'), spell(n, LIFE)]),
];
const extra = cards.map(([d]) => d), behaviours = Object.fromEntries(cards.map(([d, b]) => [d.name, b]));
const NAMES = ['Gabo', 'Ana', 'Cara', 'Dani'];
const LANDS = Array(6).fill('Forest') as string[];

/** Gabo (seat 0) unless `by`, with the spell in hand; `tops`: each player's library from the top. */
function scene(card: string, tops: string[][], { by = 0, before }: { by?: number; before?: TableEvent } = {}) {
  const s = new Scene(tops.map((library, i) => ({ library, hand: i === by ? [card] : [] })), { extra: [...extra, made('Forest', 'Basic Land — Forest', '')], behaviours, names: NAMES } as never);
  if (by) s.setup({ type: 'next_turn', seat: by } as TableEvent);
  s.setup({ type: 'step', seat: by, step: 'main1' } as TableEvent);
  if (before) s.setup(before);
  s.start();
  s.cast(card, by);
  return s;
}
/** Everybody passes until the spell on top asks something or has resolved. */
function resolve(s: Scene): TableState {
  const n = s.snap!.stack.items.length;
  let was = s.t;
  for (let i = 0; i < 8 && s.snap!.stack.items.length >= n && !s.snap!.pending; i++) { was = s.t; s.act({ kind: 'pass', seat: s.snap!.stack.priority! }); }
  expect(s.errors).toEqual([]);
  return was;
}
function answer(s: Scene, a: unknown): TableState { const was = s.t; s.act({ kind: 'answer', seat: s.snap!.pending!.seat, answer: a as never }); expect(s.errors).toEqual([]); return was; }
/** What a seat's phone holds: its own view, itself as seat 0 (useSharedTable). */
function phone(t: TableState, seat: number): TableState {
  const v = swapSeats(viewFor(t, seat), seat, 0), snap = snapshotOf(v);
  return snap ? { ...v, rules: swapSnapshotSeats(snap, seat, 0) as unknown as TableState['rules'] } : v;
}
const seen = (was: TableState, t: TableState, seat: number) => revealBetween(phone(was, seat), phone(t, seat))?.groups.map((g) => [g.seat === 0 ? 'You' : g.who, g.how, g.cards.map((c) => c.def?.name)]);

const FOUR = [['Gabo Song', ...LANDS], ['Forest', 'Ana Song', ...LANDS], ['Cara Song', ...LANDS], ['Forest', 'Forest', 'Dani Song', ...LANDS]];

describe('each player\'s top cards, four players', () => {
  it('"until a nonland card": the question names the lands by player, and each phone reads the cards from its own side', () => {
    const s = scene('Lab Riot', FOUR);
    // (Everyone is shown them with the question, not after its answer.)
    const was = resolve(s), at = s.t;
    const q = s.question!;
    expect(q.kind === 'choose_objects' && q.among.map((x) => [s.name(x), s.t.cards[x].owner])).toEqual([['Gabo Song', 0], ['Ana Song', 1], ['Cara Song', 2], ['Dani Song', 3]]);
    expect(q.shownBy).toEqual([{ seat: 1, how: 'exiled', names: ['Forest'] }, { seat: 3, how: 'exiled', names: ['Forest', 'Forest'] }]);
    expect(q.revealed).toEqual(['Forest', 'Forest', 'Forest']); // older apps
    // Only the player asked has the question.
    expect(snapshotOf(phone(s.t, 1))!.private).toEqual({});
    // Chosen by id: the opponent's card is cast.
    const ana = (q as { among: string[] }).among[1];
    answer(s, [ana]);
    expect(s.snap!.stack.items.map((i) => i.source.iid)).toEqual([ana]);
    expect(seen(was, at, 0)).toEqual([['You', 'exiled', ['Gabo Song']], ['Ana', 'exiled', ['Forest', 'Ana Song']], ['Cara', 'exiled', ['Cara Song']], ['Dani', 'exiled', ['Forest', 'Forest', 'Dani Song']]]);
    // Cara's phone: hers first, then in turn order from her (Dani, Gabo, Ana), whatever seat numbers her phone gives them.
    expect(seen(was, at, 2)).toEqual([['You', 'exiled', ['Cara Song']], ['Dani', 'exiled', ['Forest', 'Forest', 'Dani Song']], ['Gabo', 'exiled', ['Gabo Song']], ['Ana', 'exiled', ['Forest', 'Ana Song']]]);
    // Kept for older apps.
    expect(s.snap!.revealed).toMatchObject({ seat: 3 });
    expect(s.snap!.revealed!.iids).toHaveLength(7);
  });

  it('"exile the top card of each player\'s library": the land nobody can cast is said with its owner; every phone gets the groups', () => {
    const s = scene('Lab Surge', FOUR);
    const was = resolve(s), at = s.t;
    expect(s.question).toMatchObject({ kind: 'choose_objects', shownBy: [{ seat: 1, how: 'exiled', names: ['Forest'] }, { seat: 3, how: 'exiled', names: ['Forest'] }] });
    answer(s, []);
    expect(s.snap!.revealed).toBeUndefined();
    expect(seen(was, at, 1)).toEqual([['You', 'exiled', ['Forest']], ['Cara', 'exiled', ['Cara Song']], ['Dani', 'exiled', ['Forest']], ['Gabo', 'exiled', ['Gabo Song']]]);
  });

  it('an opponent controls it and this phone\'s cards come last: they are still only its own ("you revealed" was said of all of them)', () => {
    // (Ana draws the first Forest for her turn.)
    const s = scene('Lab Riot', [FOUR[0], ['Forest', ...FOUR[1]], FOUR[2], FOUR[3]], { by: 1 });
    expect(s.t.players[1].zones.library.slice(0, 2).map((x) => s.name(x))).toEqual(['Forest', 'Ana Song']);
    const was = resolve(s);
    expect(s.snap!.pending!.seat).toBe(1);
    // The question on Ana's phone, seats swapped with the rest.
    expect(snapshotOf(phone(s.t, 1))!.private['0'].question!.shownBy).toEqual(expect.arrayContaining([{ seat: 0, how: 'exiled', names: ['Forest'] }, { seat: 3, how: 'exiled', names: ['Forest', 'Forest'] }]));
    expect(seen(was, s.t, 0)?.[0]).toEqual(['You', 'exiled', ['Gabo Song']]);
    expect(seen(was, s.t, 0)?.map((g) => g[0])).toEqual(['You', 'Ana', 'Cara', 'Dani']);
  });
});

it('each player reveals, two players; each player mills, three players', () => {
  const show = scene('Lab Show', FOUR.slice(0, 2)), a = resolve(show);
  expect(seen(a, show.t, 0)).toEqual([['You', 'revealed', ['Gabo Song']], ['Ana', 'revealed', ['Forest']]]);
  expect(seen(a, show.t, 1)).toEqual([['You', 'revealed', ['Forest']], ['Gabo', 'revealed', ['Gabo Song']]]);
  const grind = scene('Lab Grind', FOUR.slice(0, 3)), b = resolve(grind);
  expect(seen(b, grind.t, 2)).toEqual([['You', 'milled', ['Cara Song', 'Forest']], ['Gabo', 'milled', ['Gabo Song', 'Forest']], ['Ana', 'milled', ['Forest', 'Ana Song']]]);
});

it('a player with an empty library has no group; one who left the game has none, and their name is still known to an earlier reveal', () => {
  const s = scene('Lab Surge', [FOUR[0], [], FOUR[2], FOUR[3]]);
  const was = resolve(s);
  expect(seen(was, s.t, 0)?.map((g) => g[0])).toEqual(['You', 'Cara', 'Dani']);
  const left = scene('Lab Surge', FOUR, { before: { type: 'player_lost', seat: 2, reason: 'conceded' } as TableEvent });
  const w = resolve(left);
  expect(seen(w, left.t, 3)?.map((g) => g[0])).toEqual(['You', 'Gabo', 'Ana']);
  // (Out of the turn order after the cards were shown: last, never lost.)
  const t = phone(left.t, 3);
  expect(inTurnOrder(t, [{ seat: 2 }, { seat: 1 }, { seat: 0 }, { seat: 3 }]).map((g) => t.players[g.seat].name)).toEqual(['Dani', 'Gabo', 'Ana', 'Cara']);
});

describe('hidden information', () => {
  it('exiled face down: no names and no ids for anyone', () => {
    const s = scene('Lab Veil', FOUR);
    resolve(s);
    expect(s.t.players.map((p) => p.zones.exile.length)).toEqual([1, 1, 1, 1]);
    expect(s.snap!.shownBy).toBeUndefined();
  });
  it('a card looked at (scry) is in no group, on any phone', () => {
    const s = scene('Lab Peek', FOUR);
    resolve(s);
    expect(s.snap!.shownBy).toBeUndefined();
    expect(JSON.stringify(viewFor(s.t, 1).rules)).not.toContain('Gabo Song');
  });
  it('one player\'s own mill is no notice, and what was shown is gone from the view with the next step', () => {
    const s = scene('Lab Dig', FOUR);
    resolve(s);
    expect(s.snap!.shownBy).toBeUndefined();
    const show = scene('Lab Show', FOUR);
    resolve(show);
    const top = show.t.players[0].zones.library[0];
    expect(viewFor(show.t, 1).cards[top]).toBeDefined();
    show.act({ kind: 'pass', seat: show.snap!.stack.priority! });
    expect(show.snap!.shownBy).toBeUndefined();
    expect(viewFor(show.t, 1).cards[top]).toBeUndefined();
  });
});

it('a table server from before `shownBy`: the flat list is still grouped by owner', () => {
  const s = scene('Lab Riot', FOUR);
  resolve(s);
  const was = answer(s, []);
  const { shownBy: _s, ...old } = s.snap!;
  void _s;
  expect(seen(was, { ...s.t, rules: old as unknown as TableState['rules'] }, 1)?.map((g) => [g[0], (g[2] as string[]).length])).toEqual([['You', 2], ['Cara', 1], ['Dani', 3], ['Gabo', 1]]);
});
