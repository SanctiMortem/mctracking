/**
 * Replays a game against the computer from the log a phone shared ("Game log for debugging").
 *
 *   npx tsx rules/scripts/replay-solo-log.ts game.txt                      # the whole game, checked step by step
 *   npx tsx rules/scripts/replay-solo-log.ts game.txt --list               # what happened, one line each
 *   npx tsx rules/scripts/replay-solo-log.ts game.txt --turn 7 --list      # the same, turn 7 only
 *   TRACE=1 npx tsx rules/scripts/replay-solo-log.ts game.txt --turn 7 --step 3      # before the 3rd line of turn 7:
 *       the table, what the computer sees, what it did then and what it decides there now
 *   … --step declare_attackers    # or the first line in that step; or --line N, as --list numbers them
 *   … --fixture out.json          # write the table at that point, for a test
 *
 * Card records come from this work tree (rules/data/records.json): cards that changed since are named.
 */
import fs from 'node:fs';

import type { SeatId, TableState } from '@/game/types';
import { viewFor } from '@/game/view';
import { COMPUTER_SEAT, parseLog, type LogEntry } from '@/components/table/soloLogFormat';
import RECORDS from '../data/records.json';
import { aiStep, waitingOn } from '../ai/driver';
import { AiPlayer } from '../ai/player';
import { buildCatalog, type CouncilRecords } from '../engine/catalog';
import { snapshotOf, type RulesAction } from '../engine/live';
import { cardsOf, changedCards, findEntry, replayLog } from './solo-log/replay';

const args = process.argv.slice(2);
const opt = (k: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] ?? null : null; };
const valued = new Set(['--turn', '--step', '--line', '--fixture']);
const file = args.find((a, i) => !a.startsWith('--') && !valued.has(args[i - 1] ?? ''));
if (!file) { console.log('Usage: npx tsx rules/scripts/replay-solo-log.ts <file> [--turn N] [--step n|name] [--line N] [--list] [--fixture out.json]   (TRACE=1: the table and the computer’s decision there)'); process.exit(1); }

/** A mistake in the command or the file: said plainly, without a stack. */
function orSay<T>(fn: () => T): T { try { return fn(); } catch (e) { console.error((e as Error).message); process.exit(1); } }

const log = orSay(() => parseLog(fs.readFileSync(file, 'utf8')));
const { header } = log;
const turn = opt('turn') === null ? null : Number(opt('turn'));
const stop = opt('line') !== null ? Math.min(Number(opt('line')), log.entries.length) : orSay(() => findEntry(log, turn, opt('step')));
const catalog = buildCatalog(cardsOf(log), RECORDS as unknown as CouncilRecords);

const name = (s: TableState, id: string) => (/^p\d+$/.test(id) ? s.players[Number(id.slice(1))]?.name ?? id : s.defs[s.cards[id]?.defId]?.name ?? id);
/** An action in words: its kind, its card, and the rest with card ids named. */
function words(s: TableState, a: RulesAction | null | undefined): string {
  if (!a) return 'nothing';
  const { kind, seat: _s, iid, ...rest } = a as { kind: string; seat?: number; iid?: string } & Record<string, unknown>;
  const more = Object.keys(rest).length ? ` ${JSON.stringify(rest).replace(/"([cp]\d+)"/g, (_, id: string) => `"${name(s, id)}"`)}` : '';
  return `${kind}${iid ? ` ${name(s, iid)}` : ''}${more.length > 260 ? `${more.slice(0, 260)}…` : more}`;
}
function lineWords(e: LogEntry, s: TableState): string {
  const what = e.k === 'do' ? words(s, e.a) : e.k === 'ev' ? (e.ev ?? []).map((x) => x.type).join(', ') : e.k === 'no' ? `REFUSED ${words(s, e.a)}: ${e.error}` : e.k === 'cards' ? '(what the phone knew of each card)' : e.k;
  return [`T${e.t ?? '?'} ${e.st ?? ''}`, e.by === 'ai' ? 'computer:' : e.by === 'you' ? 'player:' : '', what,
    e.why ? `— ${e.why}` : '', e.refusals?.length ? `(${e.refusals.length} refused first)` : '', (e.ms ?? 0) >= 250 ? `[SLOW ${e.ms} ms]` : '',
    e.stuck ? `[ENGINE STUCK on ${e.stuck}]` : '', e.said?.length ? `[engine: ${e.said.join(' · ')}]` : ''].filter(Boolean).join(' ');
}

function cardWords(s: TableState, iid: string): string {
  const c = s.cards[iid];
  if (!c) return iid;
  const n = Object.entries(c.counters).filter(([, v]) => v).map(([k, v]) => `${v} ${k}`);
  return `${s.defs[c.defId]?.name ?? '(hidden)'}${c.tapped ? ' (tapped)' : ''}${c.faceDown ? ' (face down)' : ''}${n.length ? ` (${n.join(', ')})` : ''}${c.attachedTo ? ` (on ${name(s, c.attachedTo)})` : ''}`;
}
function table(s: TableState, seen: string): void {
  console.log(`\n${seen}: turn ${s.turn}, ${s.step ?? s.phase}, ${s.players[s.activeSeat]?.name}'s turn; waiting on ${s.players[waitingOn(s) ?? -1]?.name ?? 'nobody'}`);
  for (const p of s.players) {
    console.log(`  ${p.name}: ${p.life} life${p.poison ? `, ${p.poison} poison` : ''}${p.lost ? `, lost (${p.lost})` : ''}, library ${p.zones.library.length}`);
    const hidden = p.zones.hand.every((i) => !s.cards[i] || !s.defs[s.cards[i].defId]?.name);
    console.log(`    hand: ${hidden && p.zones.hand.length ? `${p.zones.hand.length} cards it can't see` : p.zones.hand.map((i) => cardWords(s, i)).join(' · ') || '-'}`);
    for (const z of ['battlefield', 'graveyard', 'exile', 'command'] as const) if (p.zones[z].length) console.log(`    ${z}: ${p.zones[z].map((i) => cardWords(s, i)).join(' · ')}`);
  }
  const snap = snapshotOf(s);
  if (snap?.stack.items.length) console.log(`  stack (top last): ${snap.stack.items.map((i) => `${i.source.name}: ${i.text}`).join(' | ')}`);
  if (snap?.pending) console.log(`  asked of ${s.players[snap.pending.seat]?.name}: ${snap.pending.text}`);
}
type Weighed = NonNullable<LogEntry['considered']>;
const kept = (list: LogEntry['stayedHome'] | Readonly<NonNullable<LogEntry['stayedHome']>>) => { for (const c of list ?? []) console.log(`    not attacking: ${c.what} — ${c.why}`); };
const weighed = (list: Readonly<Weighed> | undefined) => { for (const c of list ?? []) console.log(`    ${c.chosen ? '→' : ' '} ${c.what}${c.value !== undefined ? ` (${Math.round(c.value * 100) / 100})` : ''}${c.why ? ` — ${c.why}` : ''}`); };

console.log(`${header.id}: ${header.seats.map((s) => s.deck.name).join(' vs ')}, begun ${header.startedAt}; app ${Object.entries(header.app).map(([k, v]) => `${k} ${v}`).join(', ') || 'unknown'}`);
if (header.table) console.log('The beginning of this game was not recorded: the log starts from a saved table.');
if (log.unreadable.length) console.log(`Lines that can't be read (the phone stopped while writing): ${log.unreadable.join(', ')}`);
for (const e of log.entries) if (e.k === 'cut') console.log(e.why);
const changed = changedCards(log, catalog.behaviourOf);
if (changed.length) console.log(`Cards whose record is not what the phone had (${changed.length}): ${changed.slice(0, 20).join(', ')}${changed.length > 20 ? '…' : ''}`);

// The computer remembers what it tried this turn: it decides each of its steps again from the start of the turn asked for.
const ai = new AiPlayer(COMPUTER_SEAT as SeatId, catalog.behaviourOf, { plan: header.plan ?? null });
const from = stop < log.entries.length ? log.entries.findIndex((e) => e.t === log.entries[stop].t) : Infinity;
const list = args.includes('--list');
const r = replayLog(log, catalog.behaviourOf, {
  until: list ? undefined : stop,
  onEntry(e, i, before) {
    if (list && (turn === null || e.t === turn)) console.log(`${String(i).padStart(5)} ${lineWords(e, before)}`);
    if (!list && process.env.TRACE && i >= from && e.by === 'ai' && e.k === 'do') { try { aiStep(before, COMPUTER_SEAT, ai, catalog.behaviourOf); } catch { /* only to remember */ } }
  },
});
console.log(`\nReplayed ${r.at} of ${log.entries.length} lines, to turn ${r.state.turn}.`);
if (!r.differences.length) console.log('Every step came out as it was recorded.');
for (const [n, d] of r.differences.entries()) {
  console.log(`${n ? 'Then' : 'First difference'} at line ${d.at}, turn ${d.turn} ${d.step}: ${d.what}. ${d.backAt === undefined ? 'Not put right before this point: the table below is NOT exactly the phone\'s.' : `Back on course at line ${d.backAt}.`}`);
  console.log(`    ${lineWords(log.entries[d.at], r.state)}`);
}

if (!list && process.env.TRACE) {
  table(r.state, 'The table');
  table(viewFor(r.state, COMPUTER_SEAT), 'What the computer sees');
  const e = log.entries[r.at];
  if (e) { console.log(`\nThen: ${lineWords(e, r.state)}`); weighed(e.considered); kept(e.stayedHome); for (const x of e.refusals ?? []) console.log(`    refused: ${words(r.state, x.action)}: ${x.error}`); }
  try {
    const now = aiStep(r.state, COMPUTER_SEAT, ai, catalog.behaviourOf);
    if (now) { console.log(`\nNow the computer would: ${words(r.state, now.action)} — ${now.why}`); weighed(now.considered); kept(now.stayedHome); for (const x of now.refusals ?? []) console.log(`    refused: ${words(r.state, x.action)}: ${x.error}`); }
    else console.log('\nNow: it is not the computer\'s move here.');
  } catch (err) { console.log(`\nNow the computer throws: ${(err as Error).message}`); }
}
const out = opt('fixture');
if (out) {
  fs.writeFileSync(out, `${JSON.stringify({ from: `${header.id} before line ${r.at} (turn ${r.state.turn} ${r.state.step ?? r.state.phase})`, exact: r.exact, seat: COMPUTER_SEAT, state: r.state })}\n`);
  console.log(`\nWrote the table to ${out} (it names real cards and holds both hands: keep it out of the repo unless they are made up).`);
}
