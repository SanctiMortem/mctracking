/**
 * The first turn's draw at a real table (103.8), through the table server's engine from the deal on: every seat keeps
 * (or mulligans), the host's phone switches the rules engine on, the roll is made and the first turn begins.
 *  - 103.8a: with two players the starting player skips the draw; 103.8c: with more nobody does; a table of one draws.
 *    How many sat down decides, not how many are left.
 *  - 103.6a: a question about a card in the opening hand stands between the roll and the first turn. However it ends
 *    (yes, no, Cancel, its player leaves), the roll counts and the turn begins with its untap, upkeep and draw steps.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fixedRolls } from '@/game/actions';
import type { CardDef, SeatId, TableDeck, TableEvent } from '@/game';
import { TableEngine, type ServerMessage } from '@/game/engine';
import RECORDS from '@/rules/data/records.json';
import { buildCatalog, type CouncilRecords } from '@/rules/engine/catalog';
import { rulesStep, snapshotOf, type RulesAction } from '@/rules/engine/live';
import { rulesPlug } from '@/rules/engine/server';
import { appDecks, tableDeckOf } from '@/rules/scripts/judge-sim/decks';

const seeded = (s: number) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
const card = (id: string, name: string, typeLine: string, oracleText = ''): CardDef => ({ id, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: [], power: null, toughness: null });
const FOREST = card('Forest', 'Forest', 'Basic Land — Forest', '({T}: Add {G}.)');
// The council's own records, by oracle id.
const CAVERNS = card('c0adbddc-b070-4c5f-afe0-0474c72a9251', 'Gemstone Caverns', 'Legendary Land');
const LEYLINE = card('1197a595-3afc-4f18-b868-bbb096771922', 'Leyline of Abundance', 'Enchantment');
const plain = (...first: CardDef[]): TableDeck => ({ deckId: 'd', name: 'D', commanders: [], library: [...first.map((def) => ({ def, quantity: 1 })), { def: FOREST, quantity: 30 }] });

type Start = { rolls?: number[]; seed?: number; mulligans?: Record<number, number>; order?: SeatId[]; beforeStart?: (e: TableEngine) => void };
const send = (e: TableEngine, seat: SeatId, ...events: TableEvent[]) => { const m = e.handle(seat, { kind: 'events', events }).messages.get(seat) as ServerMessage; if (m.t === 'reject') throw new Error(m.reason); };
const act = (e: TableEngine, seat: SeatId, action: RulesAction) => { const m = e.handle(seat, { kind: 'rules', action }).messages.get(seat) as ServerMessage; if (m.t === 'reject') throw new Error(m.reason); };
/** `rolls`: the d20s for who goes first, seat by seat (seat 0 wins unless said). */
function table(decks: TableDeck[], o: Start = {}): TableEngine {
  const catalog = buildCatalog(decks.map((d, seat) => ({ seat, defs: [...d.commanders, ...d.library.map((l) => l.def)] })), RECORDS as unknown as CouncilRecords);
  const e = TableEngine.create(decks.map((deck, i) => ({ name: ['Gabo', 'Ana', 'Cara', 'Dani'][i], deck })), seeded(o.seed ?? 5), rulesPlug(catalog, fixedRolls(...(o.rolls ?? [20, 1, 2, 3].slice(0, decks.length)))));
  e.start(new Date(0));
  for (const seat of o.order ?? decks.map((_, i) => i)) {
    const n = o.mulligans?.[seat] ?? 0;
    for (let k = 0; k < n; k++) send(e, seat, { type: 'mulligan', seat, order: [] });
    send(e, seat, { type: 'keep', seat });
    const owed = e.state.players[seat].toBottom;
    if (owed) send(e, seat, { type: 'move', seat, iids: e.state.players[seat].zones.hand.slice(0, owed), to: 'library', where: 'bottom' });
  }
  o.beforeStart?.(e);
  act(e, 0, { kind: 'start', ...(decks.length > 1 ? { flow: 'auto' as const } : {}) });
  return e;
}
const hands = (e: TableEngine) => e.state.players.map((p) => p.zones.hand.length);
const live = (e: TableEngine) => e.log.filter((x) => !x.undone);
const steps = (e: TableEngine) => live(e).flatMap(({ event: x }) => (x.type === 'step' ? [x.step] : x.type === 'draw' && e.state.phase === 'playing' ? [`draw ${x.seat}`] : [])).filter((x, k, all) => k >= all.indexOf('untap'));
/** Opening-hand question for `seat`: the deal is tried until the card is in its hand. */
function asked(decks: TableDeck[], seat: SeatId, name: string, o: Start = {}): TableEngine {
  for (let seed = 1; seed < 400; seed++) {
    const e = table(decks, { ...o, seed });
    const p = snapshotOf(e.state)?.pending;
    if (p?.seat === seat && snapshotOf(e.state)!.private[String(seat)]?.question?.text.includes(name)) return e;
  }
  throw new Error('never dealt');
}

describe('the starting player draws on turn 1 (103.8)', () => {
  for (const n of [1, 2, 3, 4]) for (const first of Array.from({ length: n }, (_, i) => i)) {
    it(`${n} seat(s), seat ${first} first: ${n === 2 ? 'no draw (103.8a)' : 'a draw (103.8c)'}, said in the log, the card shown to nobody else`, () => {
      const e = table(Array.from({ length: n }, () => plain()), { rolls: Array.from({ length: n }, (_, i) => (i === first ? 20 : 1 + i)) });
      expect(e.state).toMatchObject({ turn: 1, activeSeat: first, step: 'main1' });
      expect(hands(e)).toEqual(Array.from({ length: n }, (_, i) => (i === first && n !== 2 ? 8 : 7)));
      expect(steps(e)).toEqual(['untap', 'upkeep', 'draw', ...(n === 2 ? [] : [`draw ${first}`]), 'main1']);
      if (n === 2) return;
      const drew = live(e).find((x) => x.event.type === 'draw' && x.actor !== 'server')!;
      expect(Object.values(drew.text).every((t) => /draw|drew/i.test(t))).toBe(true);
      const top = e.state.players[first].zones.hand[7];
      for (let v = 0; v < n; v++) if (v !== first) { expect(e.view(v).cards[top]).toBeUndefined(); expect(e.view(v).players[first].zones.hand).toHaveLength(8); }
      // "Cards drawn this turn" is one: the opening hand isn't counted.
      const memory = snapshotOf(e.state)!.overlay.memory as unknown as { events: { kind: string; seat?: number }[] };
      expect(memory.events.filter((x) => /draw/.test(x.kind) && x.seat === first)).toHaveLength(1);
    });
  }

  it('mulligans: the first is free with three seats (103.5c), the second costs a card; the draw comes on top', () => {
    const e = table([plain(), plain(), plain()], { mulligans: { 0: 1, 1: 2 }, order: [2, 1, 0] });
    expect(hands(e)).toEqual([8, 6, 7]);
    // The log says how many cards each hand has, on every phone.
    const kept = (seat: SeatId) => Object.values(live(e).find((x) => x.event.type === 'keep' && x.actor === seat)!.text);
    expect(new Set(kept(0))).toEqual(new Set(['Kept the hand: 7 cards after 1 mulligan (the first is free)']));
    expect(new Set(kept(1))).toEqual(new Set(['Kept the hand: 6 cards after 2 mulligans (the first is free)']));
    expect(new Set(kept(2))).toEqual(new Set(['Kept the hand']));
    expect(hands(table([plain(), plain(), plain()], { mulligans: { 1: 2 }, rolls: [1, 20, 2] }))).toEqual([7, 7, 7]);
  });

  it('whoever keeps last, the starting player draws', () => {
    for (const order of [[0, 1, 2], [2, 0, 1], [1, 2, 0]]) expect(hands(table([plain(), plain(), plain()], { order, rolls: [3, 20, 1] }))).toEqual([7, 8, 7]);
  });

  it('three sat down and one left, before or after keeping a hand: still not a two-player game; the first turn is a whole turn', () => {
    const leave = (e: TableEngine) => send(e, 2, { type: 'player_lost', seat: 2, reason: 'conceded' });
    // Kept, then left before the engine came on.
    expect(hands(table([plain(), plain(), plain()], { rolls: [3, 20], beforeStart: leave })).slice(0, 2)).toEqual([7, 8]);
    // Left without keeping.
    const e = table([plain(), plain(), plain()], { order: [0, 1], rolls: [3, 20], beforeStart: leave });
    expect(e.state).toMatchObject({ activeSeat: 1, step: 'main1' });
    expect(hands(e).slice(0, 2)).toEqual([7, 8]);
    expect(steps(e)).toEqual(['untap', 'upkeep', 'draw', 'draw 1', 'main1']);
  });

  it('a land played by hand before the engine came on: the turn is still theirs and they still draw', () => {
    const e = table([plain(), plain(), plain()], { rolls: [1, 20, 2], beforeStart: (t) => send(t, 0, { type: 'move', seat: 0, iids: [t.state.players[0].zones.hand[0]], to: 'battlefield' }) });
    expect(e.state).toMatchObject({ activeSeat: 0, step: 'main1' });
    expect(hands(e)).toEqual([7, 7, 7]);
  });

  it('switched on in a later turn: no extra draw', () => {
    const e = table([plain(), plain(), plain()], { beforeStart: (t) => send(t, 0, { type: 'next_turn', seat: 1 }) });
    expect(e.state).toMatchObject({ turn: 2, activeSeat: 1, step: 'main1' });
    expect(hands(e)).toEqual([7, 8, 7]);
    // Off and on again during turn 1: that turn's draw is not made twice.
    const again = table([plain(), plain(), plain()]);
    act(again, 0, { kind: 'stop' }); act(again, 0, { kind: 'start', flow: 'auto' });
    expect(hands(again)).toEqual([8, 7, 7]);
  });
});

describe('an opening-hand question between the roll and the first turn (103.6a)', () => {
  const three = (o: Start = {}) => asked([plain(CAVERNS), plain(), plain()], 0, 'Gemstone Caverns', { rolls: [3, 20, 1], ...o });
  const begun = (e: TableEngine, first: SeatId, sizes: number[]) => {
    expect(snapshotOf(e.state)?.pending).toBeUndefined();
    expect(e.state).toMatchObject({ turn: 1, activeSeat: first, step: 'main1' });
    expect(hands(e)).toEqual(sizes);
    expect(steps(e)).toEqual(['untap', 'upkeep', 'draw', `draw ${first}`, 'main1']);
    expect(snapshotOf(e.state)!.firstRoll?.seat).toBe(first);
  };

  it('No and Cancel are the same: the card stays in the hand, the roll counts, the starting player draws', () => {
    const no = three(); act(no, 0, { kind: 'answer', seat: 0, answer: false }); begun(no, 1, [7, 8, 7]);
    const cancel = three(); act(cancel, 0, { kind: 'cancel', seat: 0 }); begun(cancel, 1, [7, 8, 7]);
  });

  it('the starting player cancels their own question: they draw, and have 7 cards after a land', () => {
    const e = asked([plain(LEYLINE), plain(), plain()], 0, 'Leyline');
    act(e, 0, { kind: 'cancel', seat: 0 });
    begun(e, 0, [8, 7, 7]);
    act(e, 0, { kind: 'play_land', seat: 0, iid: e.state.players[0].zones.hand.find((i) => e.state.cards[i].defId === 'Forest')! });
    expect(hands(e)).toEqual([7, 7, 7]);
  });

  it('Yes, then Cancel at the card to exile: the card does not begin the game on the battlefield', () => {
    const e = three();
    act(e, 0, { kind: 'answer', seat: 0, answer: true });
    expect(snapshotOf(e.state)!.pending).toMatchObject({ seat: 0, kind: 'replay' });
    act(e, 0, { kind: 'cancel', seat: 0 });
    begun(e, 1, [7, 8, 7]);
    expect(e.state.players[0].zones.battlefield).toEqual([]);
  });

  it("one player's Cancel leaves what another already chose, and the next is still asked", () => {
    const e = asked([plain(LEYLINE), plain(LEYLINE), plain()], 0, 'Leyline');
    act(e, 0, { kind: 'answer', seat: 0, answer: true });
    if (snapshotOf(e.state)!.pending) act(e, 1, { kind: 'cancel', seat: 1 });
    begun(e, 0, [7, 7, 7]);
    expect(e.state.players.map((p) => p.zones.battlefield.length)).toEqual([1, 0, 0]);
  });

  it('something moved by hand while the question is open: the roll already made still counts', () => {
    const e = three();
    act(e, 2, { kind: 'manual', seat: 2, events: [{ type: 'move', seat: 2, iids: [e.state.players[2].zones.hand[0]], to: 'battlefield' }] });
    act(e, 0, { kind: 'answer', seat: 0, answer: false });
    begun(e, 1, [7, 8, 6]);
  });

  it('the player who won the roll leaves while another is asked: the game begins without them, with a new roll', () => {
    const e = three({ rolls: [3, 20, 1, 2, 9] });
    act(e, 1, { kind: 'manual', seat: 1, events: [{ type: 'player_lost', seat: 1, reason: 'conceded' }] });
    if (snapshotOf(e.state)!.pending) act(e, 0, { kind: 'answer', seat: 0, answer: false });
    expect(e.state).toMatchObject({ turn: 1, step: 'main1' });
    expect(e.state.players[e.state.activeSeat].lost).toBeUndefined();
    expect(e.state.players[e.state.activeSeat].zones.hand).toHaveLength(8);
  });

  it('on the phone (no server): Cancel begins the turn too, with one seat', () => {
    const e = asked([plain(LEYLINE)], 0, 'Leyline');
    const r = rulesStep(e.state, { kind: 'cancel', seat: 0 }, buildCatalog([{ seat: 0, defs: [LEYLINE, FOREST] }], RECORDS as unknown as CouncilRecords).behaviourOf);
    expect(r.events.filter((x) => x.type === 'draw')).toHaveLength(1);
    expect(r.events.flatMap((x) => (x.type === 'step' ? [x.step] : []))).toEqual(['untap', 'upkeep', 'draw', 'main1']);
  });
});

// Every deck of the app, where its list is on this machine (users' data: never committed).
const GEN = path.join(__dirname, '../../../rules/data/generated');
const local = fs.existsSync(path.join(GEN, 'app-decks.json')) && fs.readdirSync(GEN).some((f) => f.startsWith('oracle-cards-')) ? it : it.skip;
local("with the app's own decks: 8 cards in hand with one, three and four seats, 7 with two", () => {
  const all = appDecks().map((d) => tableDeckOf(d).deck), off: string[] = [];
  for (let k = 0; k < all.length * 2; k++) {
    const n = 1 + (k % 4), decks = Array.from({ length: n }, (_, i) => all[(k + i * 5) % all.length]);
    const e = table(decks, { seed: k + 1, rolls: Array.from({ length: n }, (_, i) => (i === k % n ? 20 : 1 + i)) });
    // Half of the opening-hand questions are cancelled, the others answered with no.
    for (let g = 0; g < 9 && snapshotOf(e.state)?.pending && !e.state.step; g++) { const seat = snapshotOf(e.state)!.pending!.seat; act(e, seat, (k + g) % 2 ? { kind: 'cancel', seat } : { kind: 'answer', seat, answer: false }); }
    const a = e.state.activeSeat, size = e.state.players[a].zones.hand.length;
    if (a !== k % n || e.state.step !== 'main1' || size !== (n === 2 ? 7 : 8)) off.push(`${n} seats, ${decks[a].name}: ${e.state.step}, ${size} cards`);
  }
  expect(off).toEqual([]);
}, 180000);

it('an engine that stopped as the game was beginning takes the first turn from its untap step when it goes on', () => {
  const e = asked([plain(LEYLINE), plain(), plain()], 0, 'Leyline'), snap = snapshotOf(e.state)!;
  const { pending: _p, ...rest } = snap;
  void _p;
  const stopped = { ...e.state, rules: { ...rest, private: {}, stuck: { what: 'the start', action: 'start' } } as unknown as NonNullable<typeof e.state.rules> };
  const behaviourOf = buildCatalog([{ seat: 0, defs: [FOREST] }], {}).behaviourOf;
  const r = rulesStep(stopped, { kind: 'resume', seat: 0 }, behaviourOf, fixedRolls(20, 1, 2));
  expect(r.events.flatMap((x) => (x.type === 'step' ? [x.step] : x.type === 'draw' ? ['draw it'] : []))).toEqual(['untap', 'upkeep', 'draw', 'draw it', 'main1']);
});
