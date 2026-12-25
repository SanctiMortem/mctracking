/**
 * The debug log of a solo game against the computer (components/table/soloLog.ts) and its replay
 * (rules/scripts/solo-log/replay.ts): a whole game comes back exactly from its log, through undos, closing and
 * reopening the app, and a log that was cut; it stays within its bounds; and a log that fails never stops a game.
 */
import fs from 'node:fs';
import path from 'node:path';

import { KEEP_GAMES, setLogStore, SoloRecorder, type LogStore } from '@/components/table/soloLog';
import { bare, diff, fingerprint, lineOf, parseLog, patched, type LogEntry } from '@/components/table/soloLogFormat';
import type { CardDef, TableDeck, TableState } from '@/game';
import { apply, createTable, startEvents } from '@/game';
import { buildCatalog, type CouncilRecords } from '@/rules/engine/catalog';
import { aiStep, waitingOn } from '@/rules/ai/driver';
import { AiPlayer } from '@/rules/ai/player';
import { BUDGET, clockCuts } from '@/rules/engine/budget';
import { rulesStep, snapshotOf, type RulesAction } from '@/rules/engine/live';
import { defaultAnswer } from '@/rules/engine/sandbox';
import { playLogged } from '@/rules/scripts/solo-log/play';
import { cardsOf, changedCards, findEntry, replayLog } from '@/rules/scripts/solo-log/replay';
import { LiveTable } from '../rules/liveTable';

const card = (name: string, typeLine: string, oracleText: string, manaCost: string, pt?: [string, string]): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: `https://img/${name}`, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null, manaCost, manaValue: (manaCost.match(/\{[^}]+\}/g) ?? []).length });
const FOREST = card('Forest', 'Basic Land — Forest', '({T}: Add {G}.)', '');
const BEAR = card('Grove Bear', 'Creature — Bear', '', '{1}{G}', ['2', '2']);
const OGRE = card('Moss Ogre', 'Creature — Ogre', 'Trample', '{2}{G}{G}', ['5', '4']);
const SEEK = card('Path Seeker', 'Sorcery', 'Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.', '{1}{G}');
const DECK: TableDeck = { deckId: 'mine', name: 'Bears', commanders: [], library: [{ def: FOREST, quantity: 24 }, { def: BEAR, quantity: 14 }, { def: OGRE, quantity: 14 }, { def: SEEK, quantity: 8 }] };
const catalog = buildCatalog([{ seat: 0, defs: [FOREST, BEAR, OGRE, SEEK] }], {});

function memory() {
  const files = new Map<string, string>();
  const store: LogStore = {
    list: () => [...files.keys()], read: (id) => files.get(id) ?? null, write: (id, t) => { files.set(id, t); },
    append: (id, t) => { files.set(id, (files.get(id) ?? '') + t); }, remove: (id) => { files.delete(id); }, uri: (id) => `file:///${id}.txt`,
  };
  return { files, store };
}
let files: Map<string, string>;
beforeEach(() => { const m = memory(); files = m.files; setLogStore(m.store); });
afterEach(() => setLogStore(undefined));

const same = (a: TableState, b: TableState) => expect(diff(bare(a), bare(b))).toBeNull();
const newRecorder = () => {
  const seats = [{ name: 'You', deck: DECK }, { name: 'Computer', deck: DECK }];
  const t0 = createTable(seats);
  const events = startEvents(t0);
  const state = events.reduce(apply, t0);
  return { state, rec: new SoloRecorder({ game: { seats, state, events } }) };
};

it('the difference between two tables, written as text and read back, gives the second one', () => {
  const a = { x: 1, gone: 2, list: ['a', 'b', 'c'], cards: [{ id: 1, t: false }, { id: 2, t: false }], deep: { same: [1, 2] } };
  const b = { x: 1, list: ['a', 'z', 'q', 'c'], cards: [{ id: 1, t: false }, { id: 2, t: true }], deep: { same: [1, 2] }, new: null, blank: undefined };
  const d = JSON.parse(JSON.stringify(diff(a, b)));
  expect(patched(a, d)).toEqual({ x: 1, list: ['a', 'z', 'q', 'c'], cards: [{ id: 1, t: false }, { id: 2, t: true }], deep: { same: [1, 2] }, new: null });
  expect(diff(patched(a, d), b)).toBeNull();
  expect(a.cards[1].t).toBe(false);
});

it('lists inside lists inside lists (a stack item\'s effects) cost what they hold, not three times more at each level', () => {
  let reads = 0;
  const nest = (depth: number, n: number): unknown => (depth ? [{ kind: 'if', effects: nest(depth - 1, n) }] : [Object.defineProperty({}, 'n', { enumerable: true, get: () => { reads++; return n; } })]);
  const d = diff(nest(9, 1), nest(9, 2));
  expect(reads).toBeLessThan(200);
  expect(JSON.stringify(patched(JSON.parse(JSON.stringify(nest(9, 1))), d))).toBe(JSON.stringify(nest(9, 2)));
});

it('a whole game, with undos, comes back from its log step by step to the same table', () => {
  const g = playLogged([DECK, DECK], catalog.behaviourOf, { seed: 3, maxTurns: 11, undoEvery: 17 });
  const text = files.get(g.log.id)!;
  const log = parseLog(text);
  expect(log.header.seats.map((s) => s.deck.name)).toEqual(['Bears', 'Bears']);
  expect(text).not.toContain('https://img/'); // no picture addresses
  expect(log.entries.filter((e) => e.k === 'undo').length).toBeGreaterThan(2);
  expect(log.entries.some((e) => e.seed !== undefined)).toBe(true); // a search shuffled
  const r = replayLog(log, buildCatalog(cardsOf(log), {}).behaviourOf);
  expect(r.differences).toEqual([]);
  same(r.state, g.state);
  // The computer's lines say why, and what it weighed.
  const plays = log.entries.filter((e) => e.by === 'ai' && e.a?.kind === 'cast');
  expect(plays.length).toBeGreaterThan(0);
  expect(plays.every((e) => e.why && e.considered?.some((c) => c.chosen))).toBe(true);
  // The creatures it left at home, each with its reason, in the computer's own attack answers only (that there are some: the next test).
  const homes = log.entries.filter((e) => e.stayedHome?.length);
  expect(homes.every((e) => e.by === 'ai' && e.stayedHome!.length <= 20 && e.stayedHome!.every((x) => x.what && x.why))).toBe(true);
  // Text → log → text is the same.
  expect([lineOf(log.header), ...log.entries.map(lineOf)].join('')).toBe(text);
  // Stopping at a turn gives the table before that entry.
  const at = findEntry(log, 5, null);
  expect(replayLog(log, catalog.behaviourOf, { until: at }).state.turn).toBe(log.entries[at].t);
});

it('the same seed gives the same game: the dice of its steps come from it too', () => {
  const game = () => { const g = playLogged([DECK, DECK], catalog.behaviourOf, { seed: 3, maxTurns: 11, undoEvery: 17 }); return { g, log: parseLog(files.get(g.log.id)!) }; };
  const [a, b] = [game(), game()];
  const lines = (l: typeof a.log) => l.entries.map((e) => [e.k, e.a, e.seed, e.why, e.fp]);
  expect(a.log.entries.some((e) => e.seed !== undefined)).toBe(true);
  expect(lines(b.log)).toEqual(lines(a.log));
  same(b.g.state, a.g.state);
});

/** A table as it stands, and a log that starts from it. */
const logged = (g: LiveTable) => ({ rec: new SoloRecorder({ resume: { state: g.t } }), read: (rec: SoloRecorder) => { rec.close(); return parseLog(files.get(rec.id)!); } });
/** One step as the phone does it: dice, the engine, what it was, the events. */
const step = (g: LiveTable, rec: SoloRecorder, action: RulesAction) => {
  const dice = rec.dice(), before = g.t;
  const r = rulesStep(before, action, g.behaviourOf, dice?.rng);
  if (r.error) throw new Error(r.error);
  rec.intent({ by: 'you', action, dice });
  g.t = r.events.reduce(apply, before);
  rec.applied(before, g.t, r.events);
};

it('a creature that would only die in the attack stays home, and the log says which and why', () => {
  const g = new LiveTable({ Forest: ['Basic Land — Forest', '({T}: Add {G}.)'], Bear: ['Creature — Bear', '', ['2', '2'], 2], Ogre: ['Creature — Ogre', '', ['5', '4'], 4] }, [['Ogre'], ['Bear']]);
  g.put(0, 'Ogre'); g.put(1, 'Bear');
  g.act({ kind: 'start', flow: 'auto' });
  const { rec, read } = logged(g);
  const ai = new AiPlayer(1, g.behaviourOf);
  for (let i = 0; i < 60 && g.t.turn < 3; i++) {
    const seat = waitingOn(g.t)!;
    const q = snapshotOf(g.t)?.pending ? g.question! : null;
    if (seat === 0) { step(g, rec, q ? { kind: 'answer', seat, answer: q.kind === 'choose_objects' ? [] : defaultAnswer(q) } : { kind: 'pass', seat }); continue; }
    const dice = rec.dice(), before = g.t;
    const s = aiStep(before, seat, ai, g.behaviourOf, dice?.rng)!;
    rec.intent({ by: 'ai', action: s.action, dice, step: s });
    g.t = s.events.reduce(apply, before);
    rec.applied(before, g.t, s.events);
  }
  expect(g.t.turn).toBe(3);
  const log = read(rec);
  const homes = log.entries.filter((e) => e.stayedHome?.length);
  expect(homes.map((e) => [e.t, e.by, e.stayedHome!.map((x) => x.what)])).toEqual([[2, 'ai', [expect.stringMatching(/Bear/)]]]);
  expect(homes[0].stayedHome![0].why).toBeTruthy();
  const r = replayLog(log, g.behaviourOf);
  expect(r.differences).toEqual([]);
  same(r.state, g.t);
});

describe('a step the phone\'s clock cut short', () => {
  const real = Date.now;
  afterEach(() => { Date.now = real; });
  const slow = (ms: number) => { let now = real(); Date.now = () => (now += ms); };
  const landfall = (n: number) => {
    const field = Array(n).fill('Meadow Sprite') as string[];
    const g = new LiveTable({ Forest: ['Basic Land — Forest', '({T}: Add {G}.)'], 'Meadow Sprite': ['Creature — Faerie', 'Whenever a land you control enters, you gain 1 life.', ['1', '1']] }, [[...field, 'Forest'], []]);
    g.put(0, ...field);
    g.act({ kind: 'start', flow: 'auto' });
    return g;
  };
  const play = (ms: number) => {
    const g = landfall(24), { rec, read } = logged(g), cuts = clockCuts();
    step(g, rec, { kind: 'play_land', seat: 0, iid: g.hand('Forest') });
    if (ms) slow(ms);
    step(g, rec, { kind: 'pass', seat: snapshotOf(g.t)!.stack.priority! });
    Date.now = real;
    return { g, log: read(rec), cut: clockCuts() > cuts };
  };
  it('automatic passing paused by the time: the events go in the log, and a fast replay ends at the same table', () => {
    const { g, log, cut } = play(400);
    expect(cut).toBe(true);
    expect(snapshotOf(g.t)!.stack.items.length).toBeGreaterThan(0);
    expect(log.entries.filter((e) => e.k === 'do' && e.ev)).toHaveLength(1);
    const r = replayLog(log, g.behaviourOf);
    expect(r.differences).toEqual([]);
    same(r.state, g.t);
  });
  it('the engine out of time gives up: the same', () => {
    // (Without the pauses that come before it.)
    const was = BUDGET.pause;
    BUDGET.pause = { active: Infinity, other: Infinity, answer: Infinity };
    let played: ReturnType<typeof play>;
    try { played = play(9000); } finally { BUDGET.pause = was; }
    const { g, log, cut } = played;
    expect(cut).toBe(true);
    expect(snapshotOf(g.t)!.stuck).toBeDefined();
    const r = replayLog(log, g.behaviourOf);
    expect(r.differences).toEqual([]);
    same(r.state, g.t);
  });
  it('in time: the action alone', () => {
    const { log, cut } = play(0);
    expect(cut).toBe(false);
    expect(log.entries.some((e) => e.k === 'do' && e.ev)).toBe(false);
  });
});

it('a game closed and opened again goes on in the same log', () => {
  const g = playLogged([DECK, DECK], catalog.behaviourOf, { seed: 5, maxTurns: 10, resumeAt: 40, undoEvery: 23 });
  expect(files.size).toBe(1);
  const log = parseLog(files.get(g.log.id)!);
  expect(log.entries.filter((e) => e.k === 'resume')).toHaveLength(1);
  const r = replayLog(log, catalog.behaviourOf);
  expect(r.differences).toEqual([]);
  same(r.state, g.state);
});

it('a saved game whose log is gone starts one from the table as it stands', () => {
  const g = playLogged([DECK, DECK], catalog.behaviourOf, { seed: 5, maxTurns: 6 });
  files.clear();
  const rec = new SoloRecorder({ resume: { id: g.log.id, state: g.state } });
  const after = apply(g.state, { type: 'life', seat: 0, delta: -3 });
  rec.applied(g.state, after, [{ type: 'life', seat: 0, delta: -3 }]);
  rec.close();
  const log = parseLog(files.get(rec.id)!);
  expect(log.header.table).toBeDefined();
  same(replayLog(log, catalog.behaviourOf).state, after);
});

it('a line the phone could not finish is left out, and the reopened game still replays to its end', () => {
  const g = playLogged([DECK, DECK], catalog.behaviourOf, { seed: 8, maxTurns: 6 });
  files.set(g.log.id, files.get(g.log.id)!.slice(0, -40));
  const rec = new SoloRecorder({ resume: { id: g.log.id, state: g.state } });
  const after = apply(g.state, { type: 'life', seat: 1, delta: -1 });
  rec.applied(g.state, after, [{ type: 'life', seat: 1, delta: -1 }]);
  rec.close();
  const log = parseLog(files.get(rec.id)!);
  expect(log.unreadable).toHaveLength(1);
  same(replayLog(log, catalog.behaviourOf).state, after);
});

it('too long: the older part goes, the log says so, and the rest replays to the same table (undos too)', () => {
  const g = playLogged([DECK, DECK], catalog.behaviourOf, { seed: 3, maxTurns: 16, undoEvery: 13, maxChars: 40_000 });
  const text = files.get(g.log.id)!;
  expect(text.length).toBeLessThan(60_000);
  const log = parseLog(text);
  const cut = log.entries.filter((e) => e.k === 'cut');
  expect(cut).toHaveLength(1);
  expect(cut[0].why).toMatch(/size limit/);
  const r = replayLog(log, catalog.behaviourOf);
  expect(r.differences).toEqual([]);
  same(r.state, g.state);
});

it('only the last games are kept', () => {
  for (let i = 0; i < KEEP_GAMES + 3; i++) files.set(`solo-2026-01-${String(i + 10)}-000000-aaaa`, 'x');
  const { rec, state } = newRecorder();
  rec.note(state, 'hello');
  rec.close();
  expect(files.size).toBe(KEEP_GAMES);
  expect(files.has(rec.id)).toBe(true);
  expect(files.has('solo-2026-01-10-000000-aaaa')).toBe(false);
  expect(files.has(`solo-2026-01-${KEEP_GAMES + 12}-000000-aaaa`)).toBe(true);
});

it('an engine that does something else now: the replay says where first, and gets back on course at the next exact table', () => {
  const g = playLogged([DECK, DECK], catalog.behaviourOf, { seed: 3, maxTurns: 12 });
  const log = parseLog(files.get(g.log.id)!);
  // The Ogre's record is another one now.
  const other = buildCatalog([{ seat: 0, defs: [FOREST, BEAR, SEEK, { ...OGRE, oracleText: 'When this creature enters, you gain 3 life.' }] }], {});
  expect(changedCards(log, catalog.behaviourOf)).toEqual([]);
  expect(changedCards(log, other.behaviourOf)).toEqual(['Moss Ogre']);
  const r = replayLog(log, other.behaviourOf);
  expect(r.differences.length).toBeGreaterThan(0);
  const first = r.differences[0];
  expect(first.at).toBeGreaterThan(log.entries.findIndex((e: LogEntry) => e.a?.kind === 'cast' && g.state.cards[e.a.iid]?.defId === 'Moss Ogre'));
  expect(first.backAt).toBeGreaterThanOrEqual(first.at);
});

it('refusals, notes and a slow step are written; nothing is written at the moment of the move', () => {
  const { rec, state } = newRecorder();
  const kept = apply(state, { type: 'keep', seat: 0 });
  rec.refused(state, 'you', { kind: 'pass', seat: 0 }, 'Not now');
  rec.intent({ by: 'you', ms: 912 });
  rec.applied(state, kept, [{ type: 'keep', seat: 0 }]);
  rec.note(kept, 'watchdog: waited');
  expect(files.size).toBe(0);
  rec.flush();
  const { entries } = parseLog(files.get(rec.id)!);
  expect(entries.map((e) => e.k)).toEqual(['ev', 'no', 'ev', 'note']);
  expect(entries[1]).toMatchObject({ error: 'Not now', a: { kind: 'pass' }, st: 'mulligan' });
  expect(entries[2]).toMatchObject({ ms: 912, fp: fingerprint(kept) });
  rec.close();
});

it('a log that fails (a full phone, no files) turns itself off and says nothing to the game', () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const { store } = memory();
  setLogStore({ ...store, write: () => { throw new Error('disk full'); } });
  const g = playLogged([DECK, DECK], catalog.behaviourOf, { seed: 3, maxTurns: 5 });
  expect(g.state.turn).toBeGreaterThan(5);
  expect(g.log.share()).toBeNull();
  expect(warn).toHaveBeenCalledTimes(1);
  setLogStore(null);
  expect(playLogged([DECK, DECK], catalog.behaviourOf, { seed: 3, maxTurns: 3 }).state.turn).toBeGreaterThan(3);
  warn.mockRestore();
});

// Two of the app's real decks: only where their lists are (gitignored, as the card data).
const GEN = path.join(__dirname, '../../../rules/data/generated');
const haveDecks = fs.existsSync(path.join(GEN, 'app-decks.json')) && fs.readdirSync(GEN).some((f) => f.startsWith('oracle-cards-'));
(haveDecks ? it : it.skip)('two real decks: the replay ends at the same table', () => {
  const { appDecks, tableDeckOf } = require('@/rules/scripts/judge-sim/decks') as typeof import('@/rules/scripts/judge-sim/decks');
  const RECORDS = require('@/rules/data/records.json') as CouncilRecords;
  const [a, b] = ['Kaalia', 'Beorn'].map((n) => tableDeckOf(appDecks().find((d) => d.commanders.some((c) => c.includes(n)))!).deck);
  const real = buildCatalog([a, b].map((d, seat) => ({ seat, defs: [...d.commanders, ...d.library.map((l) => l.def)] })), RECORDS);
  const g = playLogged([a, b], real.behaviourOf, { seed: 1, maxTurns: 9, undoEvery: 31, resumeAt: 40 });
  const log = parseLog(files.get(g.log.id)!);
  const r = replayLog(log, buildCatalog(cardsOf(log), RECORDS).behaviourOf);
  expect(r.differences).toEqual([]);
  same(r.state, g.state);
}, 60_000);
