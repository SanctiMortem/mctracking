/**
 * A move by hand while a question is open (rules/engine/handAnswer.ts): what the question asks for, done on the table, is its
 * answer or is refused; never one more on top of it. Anything else goes by hand, and what left is offered no longer.
 */
import type { TableEvent, ZoneId } from '@/game/types';
import { offered } from '@/rules/engine/handAnswer';
import { rulesStep, type RulesAction } from '@/rules/engine/live';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec } from './liveTable';

const spell: CardSpec = ['Sorcery', '', undefined, 0, '{0}'];
const mine = (zone: ZoneId, noun = 'card', more: object = {}) => ({ quantifier: 'a', noun, zone, controller: 'you', ...more });
/** What each spell does, as the records say it, and where its cards lie. */
const EFFECTS: Record<string, { zone: ZoneId; to?: ZoneId; bottom?: true; tapped?: boolean; does: object }> = {
  Discard: { zone: 'hand', to: 'graveyard', does: { kind: 'discard', who: 'you', amount: 1 } },
  Sacrifice: { zone: 'battlefield', to: 'graveyard', does: { kind: 'sacrifice', who: 'you', what: mine('battlefield', 'creature', { types: ['creature'] }) } },
  ExileHand: { zone: 'hand', to: 'exile', does: { kind: 'exile', what: mine('hand') } },
  ExileGrave: { zone: 'graveyard', to: 'exile', does: { kind: 'exile', what: mine('graveyard') } },
  Bottom: { zone: 'hand', to: 'library', bottom: true, does: { kind: 'move', what: mine('hand'), from: 'hand', to: 'library_bottom' } },
  Return: { zone: 'battlefield', to: 'hand', does: { kind: 'move', what: mine('battlefield', 'creature', { types: ['creature'] }), from: 'battlefield', to: 'hand' } },
  Regrow: { zone: 'graveyard', to: 'hand', does: { kind: 'move', what: mine('graveyard'), from: 'graveyard', to: 'hand' } },
  Tap: { zone: 'battlefield', tapped: true, does: { kind: 'tap', what: mine('battlefield', 'creature', { types: ['creature'] }) } },
  PutIn: { zone: 'hand', to: 'battlefield', does: { kind: 'move', what: mine('hand', 'card', { types: ['creature'] }), from: 'hand', to: 'battlefield' } },
};
const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'], Ox: ['Creature — Ox', '', ['2', '4'], 2, '{1}{G}'], Elk: ['Creature — Elk', '', ['3', '3'], 3, '{2}{G}'],
  ...Object.fromEntries(Object.keys(EFFECTS).map((n) => [n, spell])),
  DiscardTwo: spell,
  ...Object.fromEntries(['Mill', 'Altar', 'Lantern', 'Nest', 'Drum', 'Wake', 'Vault'].map((n): [string, CardSpec] => [n, ['Artifact', '']])),
};
const creature = mine('battlefield', 'creature', { types: ['creature'] });
/** "[Cost]: You gain 1 life." */
const PAID: Record<string, object> = {
  Mill: { kind: 'discard', amount: 1 }, Altar: { kind: 'sacrifice', what: creature }, Lantern: { kind: 'exile', what: mine('graveyard') }, Vault: { kind: 'exile', what: mine('hand') },
  Nest: { kind: 'return_to_hand', what: creature }, Drum: { kind: 'tap_other', what: creature }, Wake: { kind: 'untap_other', what: creature },
};
const COSTS: Record<string, { zone: ZoneId; to?: ZoneId; bottom?: true; tapped?: boolean }> = {
  Mill: EFFECTS.Discard, Altar: EFFECTS.Sacrifice, Lantern: EFFECTS.ExileGrave, Nest: EFFECTS.Return, Drum: EFFECTS.Tap, Vault: EFFECTS.ExileHand, Wake: { zone: 'battlefield', tapped: false },
};
const behaviour = (name: string, effects: object[]) => ({ name, faces: [{ name, abilities: [{ kind: 'spell', effects }] }] }) as unknown as CardBehaviour;
const BEHAVIOURS = { ...Object.fromEntries(Object.entries(EFFECTS).map(([n, e]) => [n, behaviour(n, [e.does])])), DiscardTwo: behaviour('DiscardTwo', [{ kind: 'discard', who: 'you', amount: 2 }]),
  ...Object.fromEntries(Object.entries(PAID).map(([n, cost]) => [n, { name: n, faces: [{ name: n, abilities: [{ kind: 'activated', costs: [cost], effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }] }] } as unknown as CardBehaviour])) };

const manual = (...events: TableEvent[]): RulesAction => ({ kind: 'manual', seat: 0, events });
/** Gabo has three cards in the zone the question is about, and is asked. */
function asked(name: string, zone: ZoneId) {
  const g = new LiveTable(CARDS, [[name, 'Bear', 'Ox', 'Elk'], ['Forest']], BEHAVIOURS).act({ kind: 'start' });
  if (zone !== 'hand') g.act(manual({ type: 'move', seat: 0, iids: ['Bear', 'Ox', 'Elk'].map((n) => g.hand(n)), to: zone }));
  if (COSTS[name]) {
    if (name === 'Wake') g.act(manual({ type: 'tap', seat: 0, iids: ['Bear', 'Ox', 'Elk'].flatMap((n) => g.field(n)), tapped: true }));
    g.act(manual({ type: 'move', seat: 0, iids: [g.hand(name)], to: 'battlefield' }));
    g.act({ kind: 'activate', seat: 0, iid: g.field(name)[0], index: 0 });
  } else {
    g.act({ kind: 'cast', seat: 0, iid: g.hand(name), pay: { self: true } } as RulesAction);
    for (let k = 0; k < 4 && !g.snap.pending && g.snap.stack.items.length; k++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  }
  expect(offered(g.question)).toHaveLength(3);
  return g;
}
const event = (d: { to?: ZoneId; bottom?: true; tapped?: boolean }, iids: string[]): TableEvent =>
  (d.to ? { type: 'move', seat: 0, iids, to: d.to, ...(d.bottom ? { where: 'bottom' } : {}) } : { type: 'tap', seat: 0, iids, tapped: d.tapped! }) as TableEvent;
/** What the table is like, whoever did it: where every card lies, tapped or not, and the life. */
const table = (g: LiveTable) => JSON.stringify([g.t.players.map((p) => [p.life, Object.entries(p.zones).map(([z, l]) => [z, [...(l ?? [])].sort()])]), Object.values(g.t.cards).map((c) => [c.iid, c.tapped]).sort(), g.snap.pending?.text ?? null, g.snap.stack.items.length]);

describe.each([...Object.entries(EFFECTS), ...Object.entries(COSTS)])('%s', (name, d) => {
  it('done by hand is the answer: the same table as choosing it, and nothing more is asked', () => {
    const one = asked(name, d.zone), two = asked(name, d.zone), pick = [offered(one.question)[1]];
    one.act({ kind: 'answer', seat: 0, answer: pick });
    two.act(manual(event(d, pick)));
    expect(two.snap.pending).toBeUndefined();
    expect(table(two)).toBe(table(one));
  });
  it('two at once are refused, nothing moves, and the question stays', () => {
    const g = asked(name, d.zone), was = table(g);
    const r = rulesStep(g.t, manual(event(d, offered(g.question).slice(0, 2))), g.behaviourOf, g.rng);
    expect(r).toMatchObject({ events: [], error: expect.stringMatching(/^You are asked to (discard|sacrifice|choose) 1, not 2: nothing was moved$/) });
    expect(table(g)).toBe(was);
  });
  it('a card that leaves another way goes by hand, and is offered no longer', () => {
    const g = asked(name, d.zone), gone = offered(g.question)[0], rest = offered(g.question).slice(1);
    g.act(manual({ type: 'move', seat: 0, iids: [gone], to: d.to === 'exile' ? 'library' : 'exile' }));
    expect(offered(g.question).sort()).toEqual([...rest].sort());
    g.act({ kind: 'answer', seat: 0, answer: [rest[0]] });
    expect(g.snap.pending).toBeUndefined();
  });
});

describe('more than one', () => {
  it('"discard two cards": one by hand is refused, two are the answer', () => {
    const g = asked('DiscardTwo', 'hand'), [a, b] = offered(g.question);
    expect(rulesStep(g.t, manual(event(EFFECTS.Discard, [a])), g.behaviourOf, g.rng).error).toBe('You are asked to discard 2, not 1: nothing was moved');
    g.act(manual(event(EFFECTS.Discard, [a, b])));
    expect(g.snap.pending).toBeUndefined();
    expect(g.t.players[0].zones.hand).toHaveLength(1);
  });
  it('the cleanup step: the cards too many, by hand', () => {
    const g = new LiveTable(CARDS, [Array(9).fill('Bear'), ['Forest']]).act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    for (let k = 0; k < 20 && g.snap.pending?.kind !== 'step'; k++) g.act(g.snap.pending ? { kind: 'answer', seat: g.snap.pending.seat, answer: [] } : { kind: 'pass', seat: g.snap.stack.priority! });
    const q = g.question as { min: number; among: string[] };
    const had = g.t.players[0].zones.hand.length;
    expect(had - q.min).toBe(7);
    // One put into exile first: one fewer to discard.
    if (q.min > 1) { g.act(manual({ type: 'move', seat: 0, iids: [q.among[0]], to: 'exile' })); expect((g.question as { min: number }).min).toBe(q.min - 1); }
    g.act(manual(event(EFFECTS.Discard, offered(g.question).slice(0, (g.question as { min: number }).min))));
    expect(g.t.players[0].zones.hand).toHaveLength(7);
    expect(g.snap.pending?.kind).not.toBe('step');
  });
});

it("another player's move by hand answers nothing for the one asked, and takes the card off the list", () => {
  const g = asked('Sacrifice', 'battlefield'), [a] = offered(g.question);
  g.act({ kind: 'by_hand', seat: 1, events: [{ type: 'move', seat: 1, iids: [a], to: 'graveyard' }] });
  expect(g.question?.seat).toBe(0);
  expect(offered(g.question)).toHaveLength(2);
});
