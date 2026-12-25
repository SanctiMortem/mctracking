/**
 * The engine keeps the whole action it is waiting to finish (`pending`): the card just found in a library, those put
 * on the bottom, the card in a hand being cast. No phone may read the id of a card its seat can't see there, or
 * anywhere else in what it gets: over a game with searches, every message of the table server and the view and
 * snapshot of a solo game are walked for ids.
 */
import type { CardDef, TableDeck } from '@/game';
import { fixedRolls } from '@/game/actions';
import { TableEngine, type ServerMessage } from '@/game/engine';
import { snapshotFor, viewFor, type Viewer } from '@/game/view';
import { rngOf } from '@/rules/ai/types';
import { buildCatalog, type CouncilRecords } from '@/rules/engine/catalog';
import { snapshotOf, type RulesAction } from '@/rules/engine/live';
import { defaultAnswer } from '@/rules/engine/sandbox';
import { rulesPlug } from '@/rules/engine/server';

const card = (name: string, typeLine: string, oracleText: string, pt?: [string, string]): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null });
const CARDS = [
  card('Far Path', 'Sorcery', 'Search your library for a land card, put it onto the battlefield, then shuffle.'),
  card('Sore Garden', 'Land — Forest Plains', 'As this land enters, you may pay 2 life. If you don\'t, it enters tapped.'),
  card('Long Look', 'Sorcery', 'Scry 2, then draw a card.'),
  card('Hard Choice', 'Sorcery', 'Choose one —\n• You gain 2 life.\n• Draw a card.'),
  card('Round Again', 'Sorcery', 'You gain 1 life. Shuffle Round Again into its owner\'s library.'),
];
// (The reader leaves that shuffle to a card's record, as for the real cards that say it.)
const RECORDS = { r1: { name: 'Round Again', faces: [{ name: 'Round Again', abilities: [{ kind: 'spell', effects: [{ kind: 'gain_life', who: 'you', amount: 1 }, { kind: 'shuffle', who: 'its_owner', what: { quantifier: 'this' } }] }] }] } } as unknown as CouncilRecords;
const deck = (seat: number): TableDeck => ({ deckId: `d${seat}`, name: `D${seat}`, commanders: [], library: CARDS.map((def) => ({ def, quantity: 12 })) });

function table(seats = 3) {
  const catalog = buildCatalog(Array.from({ length: seats }, (_, seat) => ({ seat, defs: CARDS })), RECORDS);
  const e = TableEngine.create(Array.from({ length: seats }, (_, i) => ({ name: `P${i}`, deck: deck(i) })), rngOf(11), rulesPlug(catalog, fixedRolls(20, 1, 1, 1)));
  e.start(new Date(0));
  for (let seat = 0; seat < seats; seat++) e.handle(seat, { kind: 'events', events: [{ type: 'keep', seat }] });
  return e;
}
/** Every card id in `x`'s JSON for which `bad`, with where it is. */
function leaks(x: unknown, bad: (i: string) => boolean): [string, string][] {
  const found = new Set(JSON.stringify(x ?? null).match(/\bc\d+\b/g) ?? []);
  return [...found].some(bad) ? ids(x).filter(([i]) => bad(i)) : [];
}
function ids(x: unknown, at = ''): [string, string][] {
  if (typeof x === 'string') return (x.match(/\bc\d+\b/g) ?? []).map((i) => [i, at]);
  if (Array.isArray(x)) return x.flatMap((v) => ids(v, `${at}[]`));
  if (x && typeof x === 'object') return Object.entries(x).flatMap(([k, v]) => [...ids(k, `${at}.key`), ...ids(v, `${at}.${k}`)]);
  return [];
}

/** Plays the table on, and checks each message; returns what it saw go by. */
function play(e: TableEngine, turns: number) {
  const seats = e.state.players.map((p) => p.seat);
  const viewers: Viewer[] = [...seats, null];
  const seen = { search: 0, replay: 0, hiddenInPending: 0, backInLibrary: 0 };
  let steps = 0;
  let before = new Map(viewers.map((v) => [v, e.view(v)]));
  const step = (seat: number, action: RulesAction) => {
    steps++;
    const { messages } = e.handle(seat, { kind: 'rules', action });
    const mine = messages.get(seat) as ServerMessage;
    if (mine.t === 'reject') throw new Error(`${action.kind}: ${mine.reason}`);
    const now = new Map(viewers.map((v) => [v, e.view(v)]));
    const p = snapshotOf(e.state)?.pending;
    if (p?.kind === 'replay') { seen.replay++; if (ids(p).some(([i]) => !now.get(null)!.cards[i])) seen.hiddenInPending++; }
    if ((snapshotOf(e.state)?.stack.history ?? []).some((h) => h.item.source.iid && !now.get(null)!.cards[h.item.source.iid] && e.state.cards[h.item.source.iid])) seen.backInLibrary++;
    for (const v of viewers) {
      // (A message says what became of a card this seat did see: it is about the table before it too.)
      const hidden = (i: string) => !!e.state.cards[i] && !now.get(v)!.cards[i];
      expect({ v, message: leaks(messages.get(v), (i) => hidden(i) && !before.get(v)!.cards[i]) }).toEqual({ v, message: [] });
      const own = viewFor(e.state, v), snap = snapshotOf(e.state);
      if (snap) expect({ v, solo: leaks([snapshotFor(snap, v, e.state, own), own], (i) => !!e.state.cards[i] && !own.cards[i]) }).toEqual({ v, solo: [] });
      if (v !== null && steps % 10 === 0) expect({ v, welcome: leaks(e.welcome(v), hidden) }).toEqual({ v, welcome: [] });
    }
    before = now;
  };
  step(0, { kind: 'start' });
  for (let n = 0; n < turns; n++) {
    const s = snapshotOf(e.state)!;
    if (s.pending) {
      const seat = s.pending.seat, q = s.private[String(seat)].question!;
      if (q.kind === 'search') seen.search++;
      const garden = q.kind === 'search' ? q.among.filter((i) => e.state.cards[i].defId === 'Sore Garden').slice(0, 1) : null;
      step(seat, { kind: 'answer', seat, answer: garden ?? (q.kind === 'order_library' ? { top: [], away: q.cards } : defaultAnswer(q)) });
      continue;
    }
    const seat = s.stack.priority;
    if (seat === null) { step(e.state.activeSeat, { kind: 'advance', seat: e.state.activeSeat, until: 'next_turn' }); continue; }
    const spell = e.state.activeSeat === seat && e.state.step === 'main1' && !s.stack.items.length
      ? e.state.players[seat].zones.hand.find((i) => /Path|Look|Choice|Again/.test(e.state.cards[i].defId)) : undefined;
    if (spell) step(seat, { kind: 'cast', seat, iid: spell, pay: { self: true } });
    else step(seat, { kind: 'pass', seat });
  }
  return seen;
}

it('no phone gets the id of a card its seat cannot see, over a game with searches', () => {
  const seen = play(table(), 110);
  // (The game did go through what leaked: searches, questions asked in the middle of an action, hidden ids kept in them.)
  expect(seen.search).toBeGreaterThan(3);
  expect(seen.replay).toBeGreaterThan(3);
  expect(seen.hiddenInPending).toBeGreaterThan(3);
  expect(seen.backInLibrary).toBeGreaterThan(3);
});

it('the land just found is in nobody\'s view while its question waits; the server still has it, and the answer goes on from there', () => {
  const e = table(2);
  const act = (seat: number, action: RulesAction) => { const m = e.handle(seat, { kind: 'rules', action }).messages.get(seat)!; if (m.t === 'reject') throw new Error(m.reason); };
  act(0, { kind: 'start' });
  while (e.state.step !== 'main1') act(snapshotOf(e.state)!.stack.priority!, { kind: 'pass', seat: snapshotOf(e.state)!.stack.priority! });
  const path = [...e.state.players[0].zones.hand].find((i) => e.state.cards[i].defId === 'Far Path')!;
  act(0, { kind: 'cast', seat: 0, iid: path, pay: { self: true } });
  act(0, { kind: 'pass', seat: 0 });
  act(1, { kind: 'pass', seat: 1 });
  const q = snapshotOf(e.state)!.private['0'].question as { among: string[] };
  const land = q.among.find((i) => e.state.cards[i].defId === 'Sore Garden')!;
  act(0, { kind: 'answer', seat: 0, answer: [land] });
  expect(snapshotOf(e.state)!.pending).toMatchObject({ kind: 'replay', action: { kind: 'answer', answer: [land] } });
  const theirs = snapshotOf(e.view(1))!;
  expect(JSON.stringify(theirs)).not.toContain(`"${land}"`);
  // What the phone draws from is still there: a question is open, whose, and its words.
  expect(theirs.pending).toMatchObject({ kind: 'replay', seat: 0, text: snapshotOf(e.state)!.pending!.text, action: { kind: 'answer', seat: 0 } });
  act(0, { kind: 'answer', seat: 0, answer: true });
  expect(e.state.players[0].zones.battlefield.some((i) => e.state.cards[i].defId === 'Sore Garden')).toBe(true);
  expect(e.state.players[0].life).toBe(38);
});
