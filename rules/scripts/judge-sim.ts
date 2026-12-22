/**
 * Judge simulation: a full 4-player Commander game played headless through the real table and
 * rules engine — `TableEngine` (game/engine.ts) with the table server's rules plug
 * (rules/engine/server.ts → rules/engine/live.ts) and the per-match catalog compiled from
 * rules/data/records.json, exactly as the table server builds it (table-server/src/table.ts).
 *
 * Each seat is played by a `SeatPlayer` that sees only its own phone's view (hidden ids, other
 * hands and libraries redacted, only its own private question). A `Referee` checks every step
 * mechanically. The game record it writes is what the judge council reads.
 *
 *   npx tsx rules/scripts/judge-sim.ts                      # seed 1, the default four decks
 *   npx tsx rules/scripts/judge-sim.ts --seed 7 --rounds 14
 *   npx tsx rules/scripts/judge-sim.ts --decks "Skullbriar,Beorn,Goro-Goro,Kambal"   # by deck or commander name
 *
 * Needs (gitignored, local): rules/data/generated/app-decks.json (rules/scripts/app-decks.ts,
 * read-only on prod) and the Scryfall oracle bulk file (rules/scripts/build-rules-db.ts).
 * Writes rules/data/generated/judge-sim/seed-<n>/ : record.md (readable, turn by turn),
 * record.jsonl (every step), flags.json (the referee), summary.json.
 */
import { fixedRolls } from '@/game/actions';
import fs from 'node:fs';
import path from 'node:path';
import { apply } from '@/game/core';
import { describe } from '@/game/describe';
import { TableEngine, type ClientAction, type LogEntry } from '@/game/engine';
import type { SeatId, TableEvent, TableState } from '@/game/types';
import RECORDS from '../data/records.json';
import { buildCatalog, type CouncilRecords } from '../engine/catalog';
import type { RulesAction, RulesSnapshot } from '../engine/live';
import { rulesPlug } from '../engine/server';
import { defaultAnswer } from '../engine/sandbox';
import type { Question } from '../stack/resolve';
import type { StackItem, Target } from '../stack/stack';
import { charsFor } from '../engine/characteristics';
import { appDecks, DEFAULT_DECKS, tableDeckOf } from './judge-sim/decks';
import { SeatPlayer } from './judge-sim/player';
import { newNotes, Referee } from './judge-sim/referee';

// ── Arguments ──
const args = process.argv.slice(2);
const opt = (k: string, d: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const SEED = Number(opt('seed', '1'));
/** Rounds (each player one turn); the game stops at a winner or after this many. */
const ROUNDS = Number(opt('rounds', '12'));
const MAX_STEPS = Number(opt('steps', '9000'));
const DECKS = opt('decks', DEFAULT_DECKS.join(',')).split(',').map((s) => s.trim());
const NAMES = ['Gabo', 'Ana', 'Cara', 'Dani'].slice(0, DECKS.length);
if (DECKS.length < 2 || DECKS.length > 4) throw new Error('Two to four decks, separated by commas (a deck name with a comma: use part of its commander\'s name)');
const OUT = path.join(__dirname, '..', 'data', 'generated', 'judge-sim', `seed-${SEED}`);

/** mulberry32: a small seeded random source, so a seed replays the same game. */
function rngOf(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const snapOf = (t: TableState) => {
  const r = t.rules as unknown as RulesSnapshot | undefined;
  return r && r.v === 1 ? r : null;
};

// ── Setup ──
const all = appDecks();
const sim = DECKS.map((n) => {
  const d = all.find((x) => x.name === n) ?? all.find((x) => x.commanders.some((c) => c.toLowerCase().includes(n.toLowerCase())));
  if (!d) throw new Error(`No app deck named ${n}`);
  return tableDeckOf(d);
});
const catalog = buildCatalog(sim.map((s, seat) => ({ seat, defs: [...s.deck.commanders, ...s.deck.library.map((l) => l.def)] })), RECORDS as unknown as CouncilRecords);
const tableRng = rngOf(SEED);
const engine = TableEngine.create(sim.map((s, i) => ({ name: NAMES[i], deck: s.deck })), tableRng, rulesPlug(catalog, fixedRolls(...sim.map((_, i) => (i === SEED % sim.length ? 20 : 1 + i)))));
const referee = new Referee(engine, catalog.behaviourOf);
const players = sim.map((_, i) => new SeatPlayer(i, NAMES[i], catalog.behaviourOf, rngOf(SEED * 100 + i + 1)));

// ── The record ──
interface StepRecord {
  n: number; turn: number; step?: string; active: SeatId; seat: SeatId; action: string; why: string;
  result: string; lines: string[]; notes: string[]; ask?: string; life: number[];
  /** What each seat's phone showed for this step: its log lines, the board notes, and its own question. */
  seen?: Record<string, string[]>;
  /** The whole table before this step, in a judge's words (written at the first step of each turn and each combat). */
  board?: string[];
}
const steps: StepRecord[] = [];
const refusals: { turn: number; step?: string; seat: SeatId; action: string; reason: string }[] = [];
const asked: Record<string, number> = {};
const stats = { casts: 0, activations: 0, lands: 0, answers: 0, passes: 0, triggers: 0, resolved: 0, countered: 0, fizzled: 0, removed: 0 };

function nm(t: TableState, iid: string | null | undefined) {
  if (!iid) return '?';
  const c = t.cards[iid];
  const n = t.defs[c?.defId ?? '']?.name ?? iid;
  return c ? `${n}[${t.players[c.controller]?.name ?? c.controller}]` : n;
}
function tgt(t: TableState, s: RulesSnapshot | null, x: Target): string {
  if ('iid' in x) return nm(t, x.iid);
  if ('seat' in x) return t.players[x.seat]?.name ?? `seat ${x.seat}`;
  const it = s?.stack.items.find((i) => i.id === x.stackId) ?? s?.stack.history.find((h) => h.item.id === x.stackId)?.item;
  return `stack:${it?.source.name ?? x.stackId}`;
}
function itemWords(t: TableState, s: RulesSnapshot | null, i: StackItem) {
  const ts = Object.entries(i.targets ?? {}).map(([k, v]) => `${k}→${v.map((x) => tgt(t, s, x)).join('+') || 'none'}`).join(' ');
  return `${i.kind} ${i.source.name} (${t.players[i.controller]?.name})${ts ? ` targets ${ts}` : ''}${i.caveats?.length ? ` caveats: ${i.caveats.join('; ')}` : ''}`;
}
function actionWords(t: TableState, a: RulesAction): string {
  switch (a.kind) {
    case 'cast': return `cast ${nm(t, a.iid)}${a.pay?.sources?.length ? ` paying with ${a.pay.sources.map((s) => nm(t, s.iid)).join(', ')}` : ''}`;
    case 'activate': return `activate ${nm(t, a.iid)} #${a.index}${a.pay?.sources?.length ? ` paying with ${a.pay.sources.map((s) => nm(t, s.iid)).join(', ')}` : ''}`;
    case 'play_land': return `play land ${nm(t, a.iid)}`;
    case 'answer': return `answer ${JSON.stringify(a.answer, (_k, v) => (typeof v === 'string' && t.cards[v] ? nm(t, v) : typeof v === 'string' && /^p\d$/.test(v) ? t.players[Number(v.slice(1))]?.name : v))}`;
    default: return a.kind;
  }
}
function questionWords(t: TableState, q: Question): string {
  const n = (x: string) => (/^p\d+$/.test(x) ? t.players[Number(x.slice(1))]?.name ?? x : nm(t, x));
  switch (q.kind) {
    case 'choose_objects': return `${q.kind} [${q.min}-${q.max}] "${q.text}" among: ${q.among.map(n).join(', ')}`;
    case 'choose_option': return `${q.kind} "${q.text}" options: ${q.options.join(' | ')}`;
    case 'search': return `${q.kind} "${q.text}" among: ${q.among.map(n).join(', ')} unsure: ${q.unsure.map(n).join(', ')}`;
    case 'dig': return `${q.kind} "${q.text}" cards: ${q.cards.map(n).join(', ')} fit: ${q.fit.map(n).join(', ')}`;
    case 'order_library': return `${q.kind} "${q.text}" cards: ${q.cards.map(n).join(', ')}`;
    case 'divide': return `${q.kind} "${q.text}" parts: ${q.parts.map((p) => `${p.label}${p.need ? ` need ${p.need}` : ''}`).join(', ')} preset ${q.preset.join('/')}`;
    case 'choose_modes': return `${q.kind} [${q.min}-${q.max}] "${q.text}" ${q.options.length} options`;
    case 'order_items': return `${q.kind} "${q.text}" items: ${q.items.map((i) => i.label).join(' | ')}`;
    default: return `${q.kind} "${q.text}"`;
  }
}

/** What a committed step did, in an all-seeing judge's words (hidden cards named). */
function linesOf(before: TableState, entries: LogEntry[]): { lines: string[]; notes: string[] } {
  const lines: string[] = [];
  let notes: string[] = [];
  let t = before;
  for (const e of entries) {
    const ev = e.event as TableEvent;
    if (ev.type === 'rules') {
      const prev = snapOf(t);
      const next = ev.state as unknown as RulesSnapshot | null;
      if (next) {
        const had = new Set([...(prev?.stack.items ?? []), ...(prev?.stack.pendingTriggers ?? [])].map((i) => i.id));
        for (const i of [...next.stack.pendingTriggers, ...next.stack.items]) if (!had.has(i.id)) { lines.push(`  ⤷ stack + ${itemWords(t, next, i)}`); if (i.kind === 'triggered') stats.triggers++; }
        const gone = next.stack.history.slice(prev?.stack.history.length ?? 0);
        for (const h of gone) { lines.push(`  ⤷ stack − ${h.item.source.name}: ${h.outcome}${h.reason ? ` (${h.reason})` : ''}`); stats[h.outcome]++; }
        // Changed targets of items already there (targets asked after the push).
        for (const i of next.stack.items) {
          const was = prev?.stack.items.find((x) => x.id === i.id);
          if (was && JSON.stringify(was.targets) !== JSON.stringify(i.targets)) lines.push(`  ⤷ targets ${i.source.name}: ${Object.entries(i.targets).map(([k, v]) => `${k}→${v.map((x) => tgt(t, next, x)).join('+') || 'none'}`).join(' ')}`);
        }
        notes = notes.concat(newNotes(prev?.notes ?? [], next.notes));
        const pt = (x: RulesSnapshot | null) => JSON.stringify(x?.overlay.pumps ?? []);
        if (pt(prev) !== pt(next)) lines.push(`  ⤷ effects: ${(next.overlay.pumps ?? []).length} pump(s), ${(next.overlay.effects ?? []).length} continuous`);
      }
    } else {
      const who = ev.type === 'token_create' || ev.type === 'draw' || ev.type === 'mill' || ev.type === 'search_library' || ev.type === 'poison' || ev.type === 'shuffle' ? ` {${t.players[ev.seat]?.name}}` : '';
      const what = ev.type === 'counter' || ev.type === 'attach' || ev.type === 'transform' || ev.type === 'flip' || ev.type === 'control' || ev.type === 'become_copy' ? ` [${nm(t, ev.iid)}${ev.type === 'attach' ? ` → ${ev.to ? nm(t, ev.to) : 'nothing'}` : ''}${ev.type === 'control' ? ` → ${t.players[ev.controller]?.name}` : ''}]` : ev.type === 'tap' || ev.type === 'phase' || ev.type === 'goad' || ev.type === 'reveal' ? ` [${ev.iids.map((i) => nm(t, i)).join(', ')}]` : '';
      lines.push(`  · ${describe(t, ev).replace(/\b(c\d+)\b/g, (m) => nm(t, m))}${ev.type === 'move' && ev.iids.length ? ` [${ev.iids.map((i) => nm(t, i)).join(', ')}]` : ''}${who}${what}`);
    }
    t = apply(t, ev);
  }
  return { lines, notes };
}

/** The whole table in a judge's words: every zone of every player, hidden ones included (the judges see everything). */
function boardWords(t: TableState): string[] {
  const s = snapOf(t);
  if (!s) return [];
  const chars = charsFor({ table: t, overlay: s.overlay }, catalog.behaviourOf);
  const out: string[] = [];
  const plain = (i: string) => t.defs[t.cards[i]?.defId ?? '']?.name ?? i;
  for (const p of t.players) {
    if (p.lost) { out.push(`${p.name}: out of the game (${p.lost})`); continue; }
    const cd = Object.entries(p.commanderDamage ?? {}).filter(([, n]) => n).map(([k, n]) => `${n} from ${t.defs[k.split(':').slice(1).join(':')]?.name ?? t.defs[t.cards[k]?.defId ?? '']?.name ?? k}`).join(', ');
    out.push(`${p.name}: life ${p.life}${p.poison ? `, poison ${p.poison}` : ''}${cd ? `, commander damage ${cd}` : ''}, library ${p.zones.library.length}${poolWords(s, p.seat)}`);
    out.push(`  hand (${p.zones.hand.length}): ${p.zones.hand.map(plain).join(', ') || '—'}`);
    if (p.zones.command.length) out.push(`  command zone: ${p.zones.command.map(plain).join(', ')}`);
    const perms = p.zones.battlefield.map((i) => {
      const c = t.cards[i];
      const ch = chars(i);
      const tl = ch?.typeLine ?? t.defs[c.defId]?.typeLine ?? '';
      const bits: string[] = [];
      if (/\bCreature\b/.test(tl)) bits.push(`${ch?.power ?? '?'}/${ch?.toughness ?? '?'}`);
      if (c.controller !== p.seat) bits.push(`controlled by ${t.players[c.controller]?.name}`);
      if (c.owner !== p.seat) bits.push(`owned by ${t.players[c.owner]?.name}`);
      if (c.tapped) bits.push('tapped');
      if (c.faceDown) bits.push('FACE DOWN');
      if (c.isToken) bits.push('token');
      if (c.faceIndex) bits.push('back face');
      if (c.copyOf) bits.push(`copy of ${t.defs[c.copyOf]?.name ?? c.copyOf}`);
      const counters = Object.entries(c.counters).filter(([, n]) => n).map(([k, n]) => `${n} ${k}`).join(', ');
      if (counters) bits.push(`counters: ${counters}`);
      if (c.attachedTo) bits.push(`on ${plain(c.attachedTo)}`);
      if (s.overlay.damage[i]) bits.push(`damage ${s.overlay.damage[i]}`);
      if (c.goadedBy?.length) bits.push(`goaded by ${c.goadedBy.map((g) => t.players[g]?.name).join('+')}`);
      if (c.chosen && Object.keys(c.chosen).length) bits.push(`chosen ${JSON.stringify(c.chosen)}`);
      const kws = (ch?.keywords ?? []).filter((k) => !/^(equip|enchant)/.test(k));
      if (kws.length && /\bCreature\b/.test(tl)) bits.push(kws.join(' '));
      const entered = s.overlay.entered?.[i];
      if (entered && entered.turn === t.turn) bits.push('new this turn');
      return { land: /\bLand\b/.test(tl) && !/\bCreature\b/.test(tl), text: `${ch?.name ?? plain(i)}${bits.length ? ` (${bits.join('; ')})` : ''}` };
    });
    out.push(`  lands: ${perms.filter((x) => x.land).map((x) => x.text).join(', ') || '—'}`);
    out.push(`  other permanents: ${perms.filter((x) => !x.land).map((x) => x.text).join(', ') || '—'}`);
    if (p.zones.graveyard.length) out.push(`  graveyard (${p.zones.graveyard.length}): ${p.zones.graveyard.map(plain).join(', ')}`);
    if (p.zones.exile.length) out.push(`  exile (${p.zones.exile.length}): ${p.zones.exile.map((i) => `${plain(i)}${t.cards[i]?.faceDown ? ' (face down)' : ''}${Object.keys(t.cards[i]?.counters ?? {}).length ? ` (${Object.entries(t.cards[i].counters).map(([k, n]) => `${n} ${k}`).join(', ')})` : ''}`).join(', ')}`);
  }
  if (s.stack.items.length) out.push(`stack (top last): ${s.stack.items.map((i) => itemWords(t, s, i)).join(' | ')}`);
  return out;
}
function poolWords(s: RulesSnapshot, seat: SeatId): string {
  const pool = s.pool?.[String(seat)] as Record<string, number> | undefined;
  const got = pool ? Object.entries(pool).filter(([, n]) => typeof n === 'number' && n > 0).map(([k, n]) => `${n}${k}`).join(' ') : '';
  return got ? `, floating mana ${got}` : '';
}

// ── Play ──
/** How long each engine step took (ms), and the slow ones (over 250 ms: a phone would stutter). */
const timings: number[] = [];
const boardKeys = new Set<string>();
const slow: { ms: number; turn: number; step?: string; seat: SeatId; action: string }[] = [];
function step(seat: SeatId, action: RulesAction | { kind: 'events'; events: TableEvent[] }, why: string): boolean {
  const before = engine.state;
  const client = 'events' in action ? action : { kind: 'rules' as const, action };
  const t0 = performance.now();
  const { messages, entries } = engine.handle(seat, client as ClientAction);
  const ms = performance.now() - t0;
  timings.push(ms);
  const rej = [...messages.values()].find((m) => m.t === 'reject') as { reason: string } | undefined;
  const words = 'events' in action ? (action.events ?? []).map((e) => e.type).join(',') : actionWords(before, action);
  const rec: StepRecord = { n: steps.length + 1, turn: before.turn, step: before.step, active: before.activeSeat, seat, action: words, why, result: rej ? `REFUSED: ${rej.reason}` : 'ok', lines: [], notes: [], life: before.players.map((p) => p.life) };
  if (ms > 250) slow.push({ ms: Math.round(ms), turn: before.turn, step: before.step, seat, action: words });
  const key = `${before.turn}:${before.step === 'declare_attackers' ? before.step : ''}`;
  if (!boardKeys.has(key) && snapOf(before)) { boardKeys.add(key); rec.board = boardWords(before); }
  if (rej) {
    refusals.push({ turn: before.turn, step: before.step, seat, action: words, reason: rej.reason });
    steps.push(rec);
    return false;
  }
  const { lines, notes } = linesOf(before, entries);
  rec.lines = lines;
  rec.notes = notes;
  const s = snapOf(engine.state);
  if (s?.pending) {
    const q = s.private[String(s.pending.seat)]?.question;
    rec.ask = `${engine.state.players[s.pending.seat]?.name} asked (${s.pending.kind}): ${q ? questionWords(engine.state, q) : `NO PRIVATE QUESTION — "${s.pending.text}"`}`;
    if (q) asked[q.kind] = (asked[q.kind] ?? 0) + 1;
  }
  // Each seat's phone: the server's log lines for it, the step's notes, and the question it is asked.
  rec.seen = {};
  for (const p of engine.state.players) {
    const v = engine.view(p.seat);
    const vs = snapOf(v);
    const mine = vs?.private[String(p.seat)]?.question;
    rec.seen[p.seat] = [
      ...entries.filter((e) => e.event.type !== 'rules').map((e) => e.text[String(p.seat)] ?? ''),
      ...(vs?.recent ?? []).map((r) => `note: ${r}`),
      ...(vs?.pending && vs.pending.seat !== p.seat ? [`waiting: ${vs.pending.text}`] : []),
      ...(mine ? [`YOU ARE ASKED: ${questionWords(v, mine)}`] : []),
    ].filter(Boolean);
  }
  steps.push(rec);
  if (!('events' in action)) {
    if (action.kind === 'cast') stats.casts++;
    if (action.kind === 'activate') stats.activations++;
    if (action.kind === 'play_land') stats.lands++;
    if (action.kind === 'answer') stats.answers++;
    if (action.kind === 'pass') stats.passes++;
  }
  referee.afterStep(before, entries);
  return true;
}

engine.start(new Date(0));
for (let seat = 0; seat < sim.length; seat++) step(seat, { kind: 'events', events: [{ type: 'keep', seat }] }, 'keep the opening hand');
step(0, { kind: 'start' }, 'the host switches the rules engine on');

let stuck = 0;
let lastSeq = -1;
/** Each seat's last cast or activation: a question it asked that can't be answered stops it being tried again. */
const lastTry: Record<number, string> = {};
for (let n = 0; n < MAX_STEPS; n++) {
  const t = engine.state;
  const alive = t.players.filter((p) => !p.lost);
  if (alive.length <= 1 || t.turn > ROUNDS * DECKS.length) break;
  const s = snapOf(t);
  if (!s) break;
  const seat: SeatId | null = s.pending ? s.pending.seat : s.stack.priority;
  if (seat === null) {
    // Nobody has priority and nothing is asked: the active player moves the turn on (the phone's Next step).
    if (!step(t.activeSeat, { kind: 'advance', seat: t.activeSeat, until: 'next_turn' }, 'nobody has priority and nothing is asked: Next')) break;
    continue;
  }
  const p = players[seat];
  const view = engine.view(seat);
  const action = p.decide(view);
  if (!action) { stuck++; if (stuck > 3) break; continue; }
  if (action.kind === 'cast') lastTry[seat] = `cast:${action.iid}`;
  else if (action.kind === 'activate') lastTry[seat] = `act:${action.iid}:${action.index}`;
  const ok = step(seat, action, p.why);
  if (!ok) {
    // Refused: remember it and fall back to the plain choice (answer → engine default, else pass).
    const key = action.kind === 'cast' ? `cast:${action.iid}` : action.kind === 'activate' ? `act:${action.iid}:${action.index}` : action.kind === 'play_land' ? `land:${action.iid}` : action.kind;
    p.noteRefusal(key, t.turn);
    if (action.kind === 'answer') {
      const q = (snapOf(view)?.private[String(seat)]?.question);
      if (!(q && step(seat, { kind: 'answer', seat, answer: defaultAnswer(q) }, 'the plain answer after a refusal'))) {
        step(seat, { kind: 'cancel', seat }, 'drop the question');
        // The cast (or activation) that asked it can't go through this turn: don't try it again.
        const last = lastTry[seat];
        if (last) p.noteRefusal(last, t.turn);
      }
    } else if (action.kind === 'pass') {
      if (!step(seat, { kind: 'cancel', seat }, 'pass refused: cancel')) { stuck++; if (stuck > 5) break; }
    }
  }
  if (engine.state.seq === lastSeq) stuck++; else { stuck = 0; lastSeq = engine.state.seq; }
  if (stuck > 8) { steps.push({ n: steps.length + 1, turn: t.turn, step: t.step, active: t.activeSeat, seat, action: 'STUCK', why: 'no progress after 8 tries', result: 'aborted', lines: [], notes: [], life: t.players.map((x) => x.life) }); break; }
  if (n % 200 === 0) referee.replayCheck();
}
referee.replayCheck();

// ── Output ──
const end = engine.state;
const alive = end.players.filter((p) => !p.lost);
const winner = alive.length === 1 ? alive[0].name : null;
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'record.jsonl'), steps.map((r) => JSON.stringify(r)).join('\n'));
fs.writeFileSync(path.join(OUT, 'flags.json'), JSON.stringify(referee.flags, null, 1));
const summary = {
  seed: SEED, decks: sim.map((s, i) => ({ seat: i, player: NAMES[i], deck: s.deck.name, commander: s.owner, missing: s.missing })),
  catalog: { understood: catalog.understood, distinct: catalog.distinct, toConfirm: catalog.index.toConfirm.length },
  turns: end.turn, winner, final: end.players.map((p) => ({ name: p.name, life: p.life, lost: p.lost ?? null, poison: p.poison, commanderDamage: p.commanderDamage ?? {} })),
  steps: steps.length, stats, asked,
  timing: { maxMs: Math.round(Math.max(0, ...timings)), p99Ms: Math.round([...timings].sort((a, b) => a - b)[Math.floor(timings.length * 0.99)] ?? 0), totalS: Math.round(timings.reduce((a, b) => a + b, 0) / 100) / 10, slow: slow.sort((a, b) => b.ms - a.ms).slice(0, 8) }, refusals: refusals.length, flags: Object.fromEntries([...new Set(referee.flags.map((f) => f.check))].map((c) => [c, referee.flags.filter((f) => f.check === c).length])),
};
fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(summary, null, 1));

// Readable record, turn by turn (pure passes folded away).
const md: string[] = [`# Judge simulation — seed ${SEED}`, '', ...summary.decks.map((d) => `- Seat ${d.seat} **${d.player}**: ${d.deck} (${d.commander})${d.missing.length ? ` — missing ${d.missing.join(', ')}` : ''}`), '', `Result: ${winner ? `**${winner} wins**` : 'no winner'} after turn ${end.turn}. Life: ${end.players.map((p) => `${p.name} ${p.life}${p.lost ? ` (lost: ${p.lost})` : ''}`).join(', ')}`, ''];
let turn = -1;
for (const r of steps) {
  if (r.turn !== turn) { turn = r.turn; md.push('', `## Turn ${turn} — ${NAMES[r.active]} (life ${r.life.map((l, i) => `${NAMES[i]} ${l}`).join(', ')})`, ''); }
  if (r.board?.length) md.push('', `> Table before #${r.n} [${r.step ?? '-'}]:`, ...r.board.map((b) => `> ${b}`), '');
  const quiet = r.action === 'pass' && !r.lines.length && !r.ask && !r.notes.length;
  if (quiet) continue;
  md.push(`- **#${r.n}** [${r.step ?? '-'}] ${NAMES[r.seat]}: ${r.action}${r.why ? ` — _${r.why}_` : ''}${r.result !== 'ok' ? ` — **${r.result}**` : ''}`);
  for (const l of r.lines) if (!/^ {2}· (Shuffled|Untapped all|.*step)/.test(l)) md.push(`  ${l.trim()}`);
  for (const nte of r.notes) md.push(`  - note: ${nte}`);
  if (r.ask) md.push(`  - ❓ ${r.ask}`);
}
md.push('', '## Referee flags', '', ...referee.flags.map((f) => `- T${f.turn} [${f.step ?? '-'}] **${f.check}**: ${f.text}`));
md.push('', '## Refusals', '', ...refusals.map((r) => `- T${r.turn} [${r.step ?? '-'}] ${NAMES[r.seat]}: ${r.action} — ${r.reason}`));
fs.writeFileSync(path.join(OUT, 'record.md'), md.join('\n'));
// One record per seat: only what that seat's phone showed (the players' council reads these).
for (let seat = 0; seat < sim.length; seat++) {
  const out: string[] = [`# What ${NAMES[seat]}'s phone showed — seed ${SEED}`, '', `You are seat ${seat}, ${NAMES[seat]}, playing ${sim[seat].deck.name} (${sim[seat].owner}).`, ''];
  let tn = -1;
  for (const r of steps) {
    const seen = r.seen?.[seat] ?? [];
    const own = r.seat === seat && r.action !== 'pass';
    if (!seen.length && !own) continue;
    if (r.turn !== tn) { tn = r.turn; out.push('', `## Turn ${tn} — ${NAMES[r.active]}'s turn (life ${r.life.map((l, i) => `${NAMES[i]} ${l}`).join(', ')})`, ''); }
    out.push(`- #${r.n} [${r.step ?? '-'}] ${r.seat === seat ? `YOU: ${r.action}${r.why ? ` (${r.why})` : ''}${r.result !== 'ok' ? ` — ${r.result}` : ''}` : `${NAMES[r.seat]} acted`}`);
    for (const l of seen) out.push(`  - ${l}`);
  }
  fs.writeFileSync(path.join(OUT, `seat-${seat}.md`), out.join('\n'));
}
console.log(JSON.stringify(summary, null, 1));
console.log(`→ ${OUT}`);
