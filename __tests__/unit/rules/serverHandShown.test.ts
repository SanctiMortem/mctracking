/**
 * Looking at another player's hand (council audit 2026-12-22, A-17), at a table game through the real TableEngine
 * with the rules plug, as the Durable Object runs it. Three seats: Gabo looks, Ana's hand is looked at, Cara is the
 * third player and must see nothing of it.
 *
 *  - A one-time look ("look at target player's hand"): Gabo's own question holds Ana's cards; gone once answered.
 *  - A lasting effect ("your opponents play with their hands revealed", 701.20a: every player sees them; "you may
 *    look at each opponent's hand any time": its controller only), for as long as the permanent is there.
 *  - By hand: "Show my hand to Gabo", only Ana can, logged; she stops it the same way.
 * Made-up cards.
 */
import { fixedRolls } from '@/game/actions';
import type { CardDef, TableDeck, TableState } from '@/game';
import { TableEngine, type ServerMessage } from '@/game/engine';
import { handViewers, isPlaceholder, swapSeats } from '@/game/view';
import { buildCatalog, type CouncilRecords } from '@/rules/engine/catalog';
import { snapshotOf, type RulesAction } from '@/rules/engine/live';
import { rulesPlug } from '@/rules/engine/server';

function seeded(seed = 11) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2 ** 31;
    return s / 2 ** 31;
  };
}
const card = (name: string, typeLine: string, oracleText: string, manaCost = ''): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: [], power: null, toughness: null, manaCost });
// A record (as the council writes them): "look at target player's hand".
const PEEK = card('Peek Bolt', 'Sorcery', '', '{U}');
const RECORDS = { 'Peek Bolt': { name: 'Peek Bolt', faces: [{ name: 'Peek Bolt', abilities: [{ kind: 'spell', effects: [{ kind: 'look_at', who: 'you', what: 'hand', of: 'target_player' }] }] }] } } as unknown as CouncilRecords;
const WINDOW = card('Mind Window', 'Enchantment', 'Your opponents play with their hands revealed.', '{2}{U}');
const SPY = card('Quiet Spy', 'Artifact', "You may look at each opponent's hand any time.", '{2}');
const SECRET = card('Ana Secret', 'Instant', 'Draw a card.');
const CARA = card('Cara Card', 'Instant', 'Draw a card.');

function table() {
  const gabo: TableDeck = { deckId: 'd0', name: 'D0', commanders: [], library: [{ def: PEEK, quantity: 10 }, { def: WINDOW, quantity: 5 }, { def: SPY, quantity: 5 }, { def: SECRET, quantity: 1 }] };
  const ana: TableDeck = { deckId: 'd1', name: 'D1', commanders: [], library: [{ def: SECRET, quantity: 30 }] };
  const cara: TableDeck = { deckId: 'd2', name: 'D2', commanders: [], library: [{ def: CARA, quantity: 30 }] };
  const catalog = buildCatalog([{ seat: 0, defs: [PEEK, WINDOW, SPY, SECRET] }, { seat: 1, defs: [SECRET] }, { seat: 2, defs: [CARA] }], RECORDS);
  const e = TableEngine.create([{ name: 'Gabo', deck: gabo }, { name: 'Ana', deck: ana }, { name: 'Cara', deck: cara }], seeded(), rulesPlug(catalog, fixedRolls(20, 1, 1)));
  e.start(new Date(0));
  for (const seat of [0, 1, 2]) e.handle(seat, { kind: 'events', events: [{ type: 'keep', seat }] });
  act(e, 0, { kind: 'start' });
  return e;
}
function send(e: TableEngine, seat: number, action: RulesAction) {
  return e.handle(seat, { kind: 'rules', action }).messages.get(seat) as ServerMessage;
}
function act(e: TableEngine, seat: number, action: RulesAction) {
  const m = send(e, seat, action);
  if (m.t === 'reject') throw new Error(m.reason);
  return m;
}
/** Cards of `seat`'s hand that `viewer`'s view names (not placeholders, with their card). */
const seen = (v: TableState, seat: number) => v.players[seat].zones.hand.filter((iid) => !isPlaceholder(iid) && v.cards[iid]);
const anaHand = (e: TableEngine) => e.state.players[1].zones.hand;
/** One of Gabo's cards (from his hand or library) put onto the battlefield by hand. */
const putOut = (e: TableEngine, name: string) => {
  const iid = [...e.state.players[0].zones.hand, ...e.state.players[0].zones.library].find((i) => e.state.defs[e.state.cards[i].defId].name === name)!;
  act(e, 0, { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [iid], to: 'battlefield' }] });
  return iid;
};

describe('a one-time look at a hand', () => {
  it('only the looker gets the cards, in his own question; a third seat and a spectator get nothing; gone once answered', () => {
    const e = table();
    const peek = [...e.state.players[0].zones.hand, ...e.state.players[0].zones.library].find((i) => e.state.defs[e.state.cards[i].defId].name === 'Peek Bolt')!;
    if (!e.state.players[0].zones.hand.includes(peek)) act(e, 0, { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [peek], to: 'hand' }] });
    act(e, 0, { kind: 'cast', seat: 0, iid: peek, pay: { self: true } });
    // Target Ana (the cast's own question; only Gabo is asked).
    expect(snapshotOf(e.state)?.private['0']?.question).toMatchObject({ kind: 'choose_objects', among: ['p0', 'p1', 'p2'] });
    act(e, 0, { kind: 'answer', seat: 0, answer: ['p1'] });
    for (let i = 0; i < 6 && !snapshotOf(e.state)?.pending; i++) act(e, snapshotOf(e.state)!.stack.priority!, { kind: 'pass', seat: snapshotOf(e.state)!.stack.priority! });
    const q = snapshotOf(e.state)?.private['0']?.question;
    expect(q?.kind).toBe('dig');
    // Gabo's view names every card of Ana's hand (from his question), and nothing else of hers.
    const gabo = e.view(0);
    expect((q as { cards: string[] }).cards.sort()).toEqual([...anaHand(e)].sort());
    expect(anaHand(e).every((iid) => gabo.cards[iid])).toBe(true);
    // Cara and a spectator: placeholders, no cards, no question.
    for (const v of [e.view(2), e.view(null)]) {
      expect(anaHand(e).some((iid) => v.cards[iid])).toBe(false);
      expect(seen(v, 1)).toEqual([]);
      expect((v.rules as { private?: Record<string, unknown> } | undefined)?.private?.['0']).toBeUndefined();
    }
    // Answered (he has looked): gone from his view too.
    act(e, 0, { kind: 'answer', seat: 0, answer: { top: [], away: [] } });
    expect(anaHand(e).some((iid) => e.view(0).cards[iid])).toBe(false);
  });
});

describe('a lasting effect keeps hands shown for as long as it applies', () => {
  it('"your opponents play with their hands revealed": every player sees Ana\'s and Cara\'s hands; nobody sees Gabo\'s; gone when it leaves', () => {
    const e = table();
    const w = putOut(e, 'Mind Window');
    expect(snapshotOf(e.state)?.handsShown).toEqual([{ seat: 1, to: [0, 2] }, { seat: 2, to: [0, 1] }]);
    expect(seen(e.view(0), 1).sort()).toEqual([...anaHand(e)].sort());
    expect(seen(e.view(2), 1).sort()).toEqual([...anaHand(e)].sort());
    expect(seen(e.view(1), 2).length).toBe(e.state.players[2].zones.hand.length);
    expect(seen(e.view(1), 0)).toEqual([]);
    expect(seen(e.view(2), 0)).toEqual([]);
    // A card Ana draws is seen at once; not a spectator.
    act(e, 1, { kind: 'manual', seat: 1, events: [{ type: 'draw', seat: 1, count: 1 }] });
    expect(seen(e.view(0), 1).length).toBe(anaHand(e).length);
    expect(seen(e.view(null), 1)).toEqual([]);
    // The enchantment leaves: hidden again.
    act(e, 0, { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [w], to: 'graveyard' }] });
    expect(snapshotOf(e.state)?.handsShown).toBeUndefined();
    expect(seen(e.view(0), 1)).toEqual([]);
    expect(seen(e.view(2), 1)).toEqual([]);
  });

  it('"you may look at each opponent\'s hand any time": its controller only, never the third player', () => {
    const e = table();
    putOut(e, 'Quiet Spy');
    expect(snapshotOf(e.state)?.handsShown).toEqual([{ seat: 1, to: [0] }, { seat: 2, to: [0] }]);
    expect(seen(e.view(0), 1).length).toBe(anaHand(e).length);
    expect(seen(e.view(0), 2).length).toBe(e.state.players[2].zones.hand.length);
    expect(seen(e.view(2), 1)).toEqual([]);
    expect(seen(e.view(1), 2)).toEqual([]);
    expect(seen(e.view(null), 1)).toEqual([]);
  });
});

describe('by hand: "Show my hand to Gabo"', () => {
  it('only Ana shows her hand; only Gabo sees it, Cara nothing; logged; stopped the same way', () => {
    const e = table();
    // Nobody else can show Ana's hand: not Gabo, not by hand, not in a by-hand action.
    expect(e.handle(0, { kind: 'events', events: [{ type: 'hand_shown', seat: 1, to: [0] }] }).messages.get(0)).toMatchObject({ t: 'reject' });
    expect(send(e, 0, { kind: 'by_hand', seat: 0, events: [{ type: 'hand_shown', seat: 1, to: [0] }] })).toMatchObject({ t: 'reject', reason: 'That is not your seat' });
    expect(send(e, 0, { kind: 'manual', seat: 0, events: [{ type: 'hand_shown', seat: 1, to: [0] }] })).toMatchObject({ t: 'reject' });
    expect(handViewers(e.state, 1)).toEqual([]);
    // Ana shows it to Gabo (the by-hand sheet's action).
    const m = act(e, 1, { kind: 'by_hand', seat: 1, events: [{ type: 'hand_shown', seat: 1, to: [0] }] });
    expect(e.state.players[1].handShownTo).toEqual([0]);
    expect(seen(e.view(0), 1).sort()).toEqual([...anaHand(e)].sort());
    expect(seen(e.view(2), 1)).toEqual([]);
    expect(seen(e.view(null), 1)).toEqual([]);
    expect(JSON.stringify(m)).toMatch(/Shows their hand to Gabo/);
    // Not to herself, not to a seat that isn't there.
    expect(send(e, 1, { kind: 'by_hand', seat: 1, events: [{ type: 'hand_shown', seat: 1, to: [1] }] })).toMatchObject({ t: 'reject' });
    expect(send(e, 1, { kind: 'by_hand', seat: 1, events: [{ type: 'hand_shown', seat: 1, to: [7] }] })).toMatchObject({ t: 'reject' });
    // Stopped.
    act(e, 1, { kind: 'by_hand', seat: 1, events: [{ type: 'hand_shown', seat: 1, to: [] }] });
    expect(e.state.players[1].handShownTo).toBeUndefined();
    expect(seen(e.view(0), 1)).toEqual([]);
  });

  it('the phone swap keeps who sees it right (seat numbers in the list are swapped too)', () => {
    const e = table();
    act(e, 1, { kind: 'by_hand', seat: 1, events: [{ type: 'hand_shown', seat: 1, to: [2] }] });
    // Cara's phone shows itself as seat 0: Ana (seat 1) shows her hand to "seat 0" there.
    const cara = swapSeats(e.view(2), 0, 2);
    expect(cara.players[1].handShownTo).toEqual([0]);
    expect(handViewers(cara, 1)).toEqual([0]);
    expect(seen(cara, 1).length).toBe(anaHand(e).length);
  });
});
