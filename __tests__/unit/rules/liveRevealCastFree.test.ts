/**
 * "Whenever you cast a spell from your hand, reveal the top X cards of your library, where X is that spell's mana
 * value. You may cast a spell with mana value X or less from among them without paying its mana cost. Put the rest
 * on the bottom of your library in a random order." (Gabo, 2026-12-12: he picked a revealed 3-drop and it was only
 * selected; the engine then offered his hand instead.)
 *
 * The free cast is chosen among the revealed cards, in the reveal's own question; it is cast from the library (onto
 * the stack, its cast triggers fire); the rest go to the bottom; declining is allowed. Made-up cards, records given.
 */
import { BASE, LiveTable, cast, names, rec, settle, setup, type CardSpec } from './newDecksHelpers';

const CARDS: Record<string, CardSpec> = {
  ...BASE,
  Invocation: ['Enchantment', ''],
  Watcher: ['Enchantment', ''],
  Giant: ['Creature — Giant', '', ['6', '6'], 6, '{5}{G}'],
};
const THAT_SPELL = { quantifier: 'that', noun: 'spell' } as const;
const RECORDS = {
  Invocation: rec('Invocation', [{ kind: 'triggered', event: { on: 'cast', what: { quantifier: 'a', noun: 'spell', castFrom: ['hand'] }, who: 'you' }, effects: [
    { kind: 'dig', who: 'you', amount: { stat: 'mana_value', of: THAT_SPELL }, reveal: true, rest: 'bottom_random' },
    { kind: 'cast_free', who: 'you', what: { quantifier: 'one_of_those', noun: 'card', stat: { stat: 'mana_value', op: '<=', value: { stat: 'mana_value', of: THAT_SPELL } } }, mode: 'cast', optional: true },
  ] } as never]),
  // "Whenever you cast a creature spell, you gain 1 life": shows the free spell was really cast.
  Watcher: rec('Watcher', [{ kind: 'triggered', event: { on: 'cast', what: { quantifier: 'a', noun: 'spell', types: ['creature'] }, who: 'you' }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] } as never]),
};

/** Gabo's table: Invocation and Watcher out; Ogre (mana value 4) in hand; library top: Giant, Bear, Forest, Wolf. */
function table() {
  const g = new LiveTable(CARDS, [['Invocation', 'Watcher', 'Ogre', 'Giant', 'Bear', 'Wolf'], []], RECORDS).act({ kind: 'start' });
  g.put(0, 'Invocation', 'Watcher');
  const lib = g.t.players[0].zones.library;
  const forest = lib.find((i) => g.t.defs[g.t.cards[i].defId].name === 'Forest')!;
  // Onto the top one by one, last first: the top ends Giant, Bear, Forest, Wolf.
  for (const n of ['Wolf', 'Forest', 'Bear', 'Giant']) setup(g, { type: 'move', seat: 0, iids: [n === 'Forest' ? forest : g.hand(n)], to: 'library', where: 'top' });
  return g;
}
const top = (g: LiveTable, n: number) => g.t.players[0].zones.library.slice(0, n).map((i) => g.t.defs[g.t.cards[i].defId].name);
const bottom = (g: LiveTable, n: number) => g.t.players[0].zones.library.slice(-n).map((i) => g.t.defs[g.t.cards[i].defId].name);
const ANY = (q: unknown) => ((q as { kind: string }).kind === 'order_items' ? (q as { items: { id: string }[] }).items.map((x) => x.id) : true);
/** Pass until the reveal's question is asked. */
function toReveal(g: LiveTable) {
  for (let i = 0; i < 40; i++) {
    const q = g.question as { kind: string; to?: string } | undefined;
    if (q?.kind === 'dig' && q.to === 'cast') return q as unknown as { cards: string[]; fit: string[]; max: number; min: number };
    // (Two triggers at once, Invocation's and Watcher's: any order.)
    if (q?.kind === 'order_items') { g.act({ kind: 'answer', seat: 0, answer: (q as unknown as { items: { id: string }[] }).items.map((x) => x.id) as never }); continue; }
    if (g.snap.pending) throw new Error(`asked something else: ${JSON.stringify(q).slice(0, 300)}`);
    g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
  }
  throw new Error('no reveal question');
}

it('the chosen revealed card is cast for free from the library: on the stack, its cast triggers fire, the rest go to the bottom', () => {
  const g = table();
  expect(top(g, 4)).toEqual(['Giant', 'Bear', 'Forest', 'Wolf']);
  const life = g.t.players[0].life;
  cast(g, 'Ogre');
  const q = toReveal(g);
  // The four revealed; castable: the spells with mana value 4 or less (not the land, not the 6-drop).
  expect(q.cards.map((i) => g.t.defs[g.t.cards[i].defId].name)).toEqual(['Giant', 'Bear', 'Forest', 'Wolf']);
  expect(q.fit.map((i) => g.t.defs[g.t.cards[i].defId].name).sort()).toEqual(['Bear', 'Wolf']);
  expect([q.min, q.max]).toEqual([0, 1]);
  const wolf = q.cards.find((i) => g.t.defs[g.t.cards[i].defId].name === 'Wolf')!;
  g.act({ kind: 'answer', seat: 0, answer: { top: [wolf], away: [] } as never });
  // Never the hand: no second question offering hand cards.
  expect((g.question as { kind?: string } | undefined)?.kind).not.toBe('choose_objects');
  // Wolf is on the stack, cast (Watcher's trigger for it above it), and the other three went to the bottom.
  expect(g.snap.stack.items.some((it) => it.kind === 'spell' && it.source.iid === wolf)).toBe(true);
  expect(bottom(g, 3).sort()).toEqual(['Bear', 'Forest', 'Giant']);
  expect(g.t.players[0].zones.library).not.toContain(wolf);
  settle(g, ANY);
  expect(names(g, 'battlefield')).toEqual(expect.arrayContaining(['Ogre', 'Wolf']));
  // Watcher: once for Ogre, once for Wolf.
  expect(g.t.players[0].life).toBe(life + 2);
});

it('declining casts nothing: all the revealed cards go to the bottom', () => {
  const g = table();
  cast(g, 'Ogre');
  toReveal(g);
  g.act({ kind: 'answer', seat: 0, answer: { top: [], away: [] } as never });
  settle(g, ANY);
  expect(names(g, 'battlefield')).not.toContain('Wolf');
  expect(names(g, 'battlefield')).not.toContain('Bear');
  expect(bottom(g, 4).sort()).toEqual(['Bear', 'Forest', 'Giant', 'Wolf']);
  expect(names(g, 'hand')).not.toContain('Wolf');
});

it('a card that does not fit is refused (the 6-drop under a 4)', () => {
  const g = table();
  cast(g, 'Ogre');
  const q = toReveal(g);
  const giant = q.cards.find((i) => g.t.defs[g.t.cards[i].defId].name === 'Giant')!;
  expect(g.refusal({ kind: 'answer', seat: 0, answer: { top: [giant], away: [] } as never })).toMatch(/doesn't fit/);
  settle(g, ANY);
  expect(names(g, 'battlefield')).not.toContain('Giant');
  expect(bottom(g, 4)).toContain('Giant');
});

