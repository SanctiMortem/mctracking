/**
 * "This was wrong" (components/table/faultReport.ts): a report holds what the reporter's own seat saw and no more, is kept
 * on the phone, marks a solo game's log at its step, and is handed to the share sheet whole or, when too long, in brief.
 */
import {
  KEEP_REPORTS, listReports, makeReport, markShared, MAX_SHARED_TEXT, parcelOf, removeReport, saveReport, setReportStore, shortText,
  type FaultReport, type ReportStore,
} from '@/components/table/faultReport';
import { setLogStore, SoloRecorder, type LogStore } from '@/components/table/soloLog';
import { parseLog } from '@/components/table/soloLogFormat';
import type { CardDef, TableDeck } from '@/game';
import { apply, createTable, startEvents } from '@/game';
import { viewFor } from '@/game/view';

const card = (name: string, typeLine: string): CardDef =>
  ({ id: name, name, typeLine, oracleText: '', imageNormal: `https://img/${name}`, imageSmall: `https://small/${name}`, faces: null, colors: [], power: null, toughness: null, manaCost: '', manaValue: 0 } as unknown as CardDef);
const deck = (id: string, a: string, b: string): TableDeck => ({ deckId: id, name: id, commanders: [], library: [{ def: card(a, 'Basic Land'), quantity: 30 }, { def: card(b, 'Creature'), quantity: 30 }] });
const MINE = deck('mine', 'Forest', 'Grove Bear');
const THEIRS = deck('theirs', 'Swamp', 'Secret Rat');

function dealt() {
  let state = createTable([{ name: 'Me', deck: MINE }, { name: 'Computer', deck: THEIRS }]);
  const events = startEvents(state);
  for (const e of events) { const r = apply(state, e); if (r.ok) state = r.state; }
  return { state, events };
}

function memory() {
  const files = new Map<string, string>();
  const store: ReportStore & LogStore = {
    list: () => [...files.keys()].filter((k) => /^(report|solo)-/.test(k)), read: (id) => files.get(id) ?? null, write: (id, t) => { files.set(id, t); },
    append: (id, t) => { files.set(id, (files.get(id) ?? '') + t); }, remove: (id) => { files.delete(id); }, uri: (id) => `file:///${id}.txt`,
  };
  return { files, store };
}
let files: Map<string, string>;
beforeEach(() => { const m = memory(); files = m.files; setReportStore(m.store); setLogStore(m.store); });
afterAll(() => { setReportStore(undefined); setLogStore(undefined); });

const LOG = [{ seq: 3, turn: 1, actor: 0 as const, text: 'You play Forest' }, { seq: 4, turn: 1, actor: 1 as const, text: 'Computer casts Secret Rat' }];
const ABOUT = { kind: 'line' as const, text: 'Computer casts Secret Rat', seq: 4, turn: 1 };

it('holds what this seat saw and nothing of another hand or any library', () => {
  const { state } = dealt();
  const view = viewFor(state, 0);
  const r = makeReport({ view, log: LOG, table: { id: 'm-1', seat: 2 } }, ABOUT, 'shouldnt', '  it has mana value 7  ');
  const text = JSON.stringify(r);
  expect(r.game).toEqual({ kind: 'table', tableId: 'm-1', seat: 2 });
  expect(r.note).toBe('it has mana value 7');
  expect(r.lines.map((l) => l.text)).toEqual(LOG.map((l) => l.text));
  // My own hand is mine to report; the other hand's cards and every library's are not in it, by name or by id.
  const hidden = [...state.players[1].zones.hand, ...state.players[1].zones.library, ...state.players[0].zones.library];
  expect(hidden.length).toBeGreaterThan(100);
  for (const iid of hidden) expect(r.view!.cards[iid]).toBeUndefined();
  expect(Object.keys(r.view!.defs).sort()).toEqual([...new Set(state.players[0].zones.hand.map((iid) => state.cards[iid].defId))].sort());
  expect(text).not.toContain('Swamp');
  expect(text).not.toContain('https://');
  expect(Object.keys(r.view!.cards).length).toBe(state.players[0].zones.hand.length);
});

it('is kept on the phone, newest first and without its table in the list; only the last few are kept', () => {
  const { state } = dealt();
  const view = viewFor(state, 0);
  const ids: string[] = [];
  for (let i = 0; i < KEEP_REPORTS + 3; i++) {
    const r = makeReport({ view, log: LOG }, ABOUT, 'other', undefined, new Date(Date.UTC(2026, 11, 27, 10, 0, i)));
    expect(saveReport(r, { view })).toBe(true);
    ids.push(r.id);
  }
  const list = listReports();
  expect(list).toHaveLength(KEEP_REPORTS);
  expect(list[0].id).toBe(ids[ids.length - 1]);
  expect(list.every((r) => r.view === undefined && r.game.kind === 'alone')).toBe(true);
  removeReport(list[0].id);
  expect(listReports()[0].id).toBe(ids[ids.length - 2]);
});

it('a phone that cannot keep files says so and the game goes on', () => {
  const { state } = dealt();
  const view = viewFor(state, 0);
  setReportStore(null);
  expect(saveReport(makeReport({ view, log: LOG }, ABOUT, 'text'), { view })).toBe(false);
  expect(listReports()).toEqual([]);
  expect(parcelOf('report-x', 'ios')).toBeNull();
});

it('against the computer: the game log is marked at this step, and the report is shared with the whole log under it', () => {
  const { state, events } = dealt();
  const view = viewFor(state, 0);
  const rec = new SoloRecorder({ game: { seats: [{ name: 'Me', deck: MINE }, { name: 'Computer', deck: THEIRS }], state, events } });
  const r = makeReport({ view, log: LOG, soloLog: rec }, ABOUT, 'wrongPlayer', 'note');
  expect(r.game).toEqual({ kind: 'solo', logId: rec.id });
  expect(saveReport(r, { view, soloLog: rec })).toBe(true);
  const parcel = parcelOf(r.id, 'ios', rec)!;
  expect(parcel.uri).toBe('file:///share-report-with-game.txt');
  const [first, ...rest] = parcel.text.split('\n');
  expect((JSON.parse(first) as FaultReport).id).toBe(r.id);
  const log = parseLog(rest.join('\n'));
  expect(log.header.seats.map((s) => s.name)).toEqual(['Me', 'Computer']);
  expect(log.entries.some((e) => e.k === 'note' && e.why?.includes(r.id) && e.why.includes('wrongPlayer'))).toBe(true);
  // Another game on the table since: the report goes alone, and names the log.
  const other = new SoloRecorder({ game: { seats: [{ name: 'Me', deck: MINE }, { name: 'Computer', deck: THEIRS }], state, events } });
  expect(parcelOf(r.id, 'ios', other)!.uri).toBe(`file:///${r.id}.txt`);
});

it('Android shares text: the whole report when it fits, a few readable lines when it does not; sharing is remembered', () => {
  const { state } = dealt();
  const view = viewFor(state, 0);
  const small = makeReport({ view, log: LOG, table: { id: 'm-1', seat: 1 } }, ABOUT, 'notAsked');
  saveReport(small, { view });
  expect(JSON.parse(parcelOf(small.id, 'android')!.text).id).toBe(small.id);
  const big = makeReport({ view, log: LOG, table: { id: 'm-1', seat: 1 } }, { ...ABOUT, kind: 'card', name: 'Grove Bear' }, 'notAsked', 'n');
  files.set(big.id, JSON.stringify({ ...big, pad: 'x'.repeat(MAX_SHARED_TEXT) }));
  const brief = parcelOf(big.id, 'android')!;
  expect(brief.uri).toBeUndefined();
  expect(brief.text).toBe(shortText({ ...big, pad: 'x'.repeat(MAX_SHARED_TEXT) } as FaultReport));
  expect(brief.text).toContain('table m-1 seat 1');
  expect(brief.text).toContain('T1 Computer casts Secret Rat');
  expect(listReports().find((r) => r.id === small.id)!.shared).toBeUndefined();
  markShared(small.id, new Date('2026-12-27T12:00:00Z'));
  expect(listReports().find((r) => r.id === small.id)!.shared).toBe('2026-12-27T12:00:00.000Z');
});
