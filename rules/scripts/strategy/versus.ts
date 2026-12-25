/**
 * The computer of now against the computer of before: whole games through the real engine, paired. Every seed is
 * dealt four times (each bot with each deck, in each seat) with the same shuffles, so neither the deck, the seat nor
 * the draw favours one of them.
 *
 *   npx tsx rules/scripts/strategy/versus.ts --pair Yedora,Atla --seeds 1-15 [--plan off|on] [--oldplan off|on] [--shards 4]
 *
 * Four decks (`--pair A,B,C,D`): four players, two of each computer (they don't know), the seats of the decks and of the
 * computers rotated over the four variants. A game nobody has won by `--turns` counts for no one.
 *
 * One line per game (JSON), then the count. `--shards n` runs n processes. The old bot: old-bot.sh.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import RECORDS from '../../data/records.json';
import { apply, createTable } from '@/game/core';
import { startEvents } from '@/game/actions';
import { buildCatalog, type CouncilRecords } from '../../engine/catalog';
import { rulesStep, snapshotOf } from '../../engine/live';
import { aiStep, faults, waitingOn } from '../../ai/driver';
import { AiPlayer } from '../../ai/player';
import { validatePlan } from '../../ai/plan';
import { rngOf } from '../../ai/types';
import { appDecks, tableDeckOf } from '../judge-sim/decks';

const args = process.argv.slice(2);
const opt = (k: string, d = '') => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const PAIR = opt('pair', 'Yedora,Atla').split(',');
const [lo, hi] = opt('seeds', '1-15').split('-').map(Number);
const TURNS = Number(opt('turns', '60'));
const SHARDS = Number(opt('shards', '1'));
const TRACE = args.includes('--trace');
export interface Row { pair: string; seed: number; variant: number; newDeck: string; newSeat: number; winner: 'new' | 'old' | null; end: string; turns: number; life: number[]; msNew: number; msOld: number; movesNew: number; movesOld: number; worst: number; /** Moves that took over a second. */ over1s: number; /** Who was knocked out, four players. */ out: string[]; won?: string }

function report(rows: Row[]) {
  const n = rows.length, w = rows.filter((r) => r.winner === 'new').length, l = rows.filter((r) => r.winner === 'old').length;
  const p = w / Math.max(1, w + l), se = Math.sqrt((p * (1 - p)) / Math.max(1, w + l));
  console.log(`\n${PAIR.join(' v ')}: ${n} games, new ${w}, old ${l}, unfinished ${n - w - l} → ${(p * 100).toFixed(0)}% ± ${(196 * se).toFixed(0)} | average turn ${(rows.reduce((x, r) => x + r.turns, 0) / n).toFixed(1)}`);
  if (PAIR.length > 2) console.log(`  knocked out: new ${rows.flatMap((r) => r.out).filter((x) => x === 'new').length}, old ${rows.flatMap((r) => r.out).filter((x) => x === 'old').length}; winners by deck: ${PAIR.map((d) => `${d} ${rows.filter((r) => r.won === d).length}`).join(', ')}`);
  else for (const d of PAIR) { const of = rows.filter((r) => r.newDeck === d); console.log(`  new with ${d}: ${of.filter((r) => r.winner === 'new').length}/${of.length}; old with it: ${rows.filter((r) => r.newDeck !== d && r.winner === 'old').length}/${rows.length - of.length}`); }
  console.log(`  decision (CPU ms per move): new ${(rows.reduce((x, r) => x + r.msNew, 0) / rows.reduce((x, r) => x + r.movesNew, 0)).toFixed(1)}, old ${(rows.reduce((x, r) => x + r.msOld, 0) / rows.reduce((x, r) => x + r.movesOld, 0)).toFixed(1)}; slowest new ${Math.max(...rows.map((r) => r.worst)).toFixed(0)}, over 1 s: ${rows.reduce((x, r) => x + r.over1s, 0)}`);
  for (const r of rows) if (!['win'].includes(r.end)) console.log(`  seed ${r.seed}/${r.variant}: ${r.end}`);
}

async function main() {
  if (SHARDS > 1) {
    const out: Row[] = [];
    await Promise.all(Array.from({ length: SHARDS }, (_, i) => new Promise<void>((ok) => {
      const c = spawn(process.execPath, [...process.execArgv, __filename, ...args.filter((a, j) => a !== '--shards' && args[j - 1] !== '--shards'), '--shard', `${i}/${SHARDS}`], { stdio: ['ignore', 'pipe', 'inherit'] });
      let buf = '';
      c.stdout.on('data', (d) => { buf += d; });
      c.on('exit', () => { for (const x of buf.split('\n')) if (x.startsWith('{')) { out.push(JSON.parse(x)); console.log(x); } ok(); });
    })));
    return report(out);
  }
  const old = path.join(__dirname, '..', 'scratch', 'ai-old');
  const [oPlayer, oDriver] = await Promise.all(['player', 'driver'].map((f) => import(path.join(old, `${f}.ts`))));
  const decks = PAIR.map((n) => { const d = appDecks().find((x) => x.name === n) ?? appDecks().find((x) => x.commanders.some((c) => c.toLowerCase().includes(n.toLowerCase()))); if (!d) throw new Error(`No deck ${n}`); return tableDeckOf(d); });
  const planOf = (file: string, i: number) => { const f = path.join(__dirname, file); const raw = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8'))[PAIR[i]] : null; return raw ? validatePlan(raw, decks[i].deck)?.plan ?? null : null; };
  const newPlans = decks.map((_, i) => (opt('plan') === 'on' ? planOf('plans.json', i) : null));
  const oldPlans = decks.map((_, i) => (opt('oldplan') === 'on' ? planOf('plans.v1.json', i) : null));
  const [shard, of] = opt('shard', '0/1').split('/').map(Number);
  const cpu = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };
  const rows: Row[] = [];
  let k = 0;
  for (let seed = lo; seed <= (hi || lo); seed++) for (let variant = 0; variant < 4; variant++) {
    if (k++ % of !== shard) continue;
    if (opt('variant') && Number(opt('variant')) !== variant) continue;
    const four = PAIR.length > 2;
    const order = four ? [0, 1, 2, 3].map((i) => (i + (variant >> 1)) % 4) : variant & 1 ? [1, 0] : [0, 1]; // which deck sits where
    // Two players: the deck the new one plays. Four: decks 0 and 2 (variants 0, 2), or 1 and 3.
    const news = four ? (variant & 1 ? [1, 3] : [0, 2]) : [variant & 2 ? 1 : 0];
    const isNew = order.map((d) => news.includes(d));
    const newDeck = news[0], newSeat = order.indexOf(newDeck);
    const seats = order.map((d) => decks[d]);
    const cat = buildCatalog(seats.map((s, seat) => ({ seat, defs: [...s.deck.commanders, ...s.deck.library.map((l) => l.def)] })), RECORDS as unknown as CouncilRecords);
    const real = Math.random;
    Math.random = rngOf(seed * 7919);
    const rng = rngOf(seed);
    let t = createTable(seats.map((s, i) => ({ name: PAIR[order[i]], deck: s.deck })));
    for (const e of startEvents(t, rng)) t = apply(t, e);
    const ps = order.map((_, i) => (isNew[i] ? new AiPlayer(i, cat.behaviourOf, { rng: rngOf(seed * 31 + i), plan: newPlans[order[i]] }) : new oPlayer.AiPlayer(i, cat.behaviourOf, { rng: rngOf(seed * 31 + i), plan: oldPlans[order[i]] })));
    let end = 'step_limit', worst = 0, over = 0;
    const ms = order.map(() => 0), moves = order.map(() => 0);
    try {
      for (let i = 0; i < 8000 * (PAIR.length - 1); i++) {
        if (t.players.filter((p) => !p.lost).length < 2) { end = 'win'; break; }
        if (t.turn > TURNS) { end = 'turn_limit'; break; }
        if (t.phase === 'playing' && !t.rules) { for (const e of rulesStep(t, { kind: 'start', flow: 'auto' }, cat.behaviourOf, rng).events) t = apply(t, e); continue; }
        if (snapshotOf(t)?.stuck) { end = `stuck: ${snapshotOf(t)!.stuck!.what}`; break; }
        const seat = waitingOn(t);
        if (seat === null) { end = 'stall: nobody to move'; break; }
        const c = cpu();
        const st = (isNew[seat] ? aiStep : oDriver.aiStep)(t, seat, ps[seat], cat.behaviourOf, rng);
        const d = cpu() - c;
        ms[seat] += d; moves[seat]++;
        if (isNew[seat] && d > worst) worst = d;
        if (isNew[seat] && d > 1000) over++;
        if (!st) { end = `stall: turn ${t.turn} ${t.step}`; break; }
        if (TRACE && (st.action?.kind !== 'pass' || args.includes('--passes'))) console.log(`T${t.turn} ${t.step} ${isNew[seat] ? 'NEW' : 'old'} ${PAIR[order[seat]]}: ${st.action?.kind ?? 'events'} — ${st.why}${st.text ? ` [${st.text}]` : ''} | ${t.players.map((p) => p.life).join('/')} hand ${t.players.map((p) => p.zones.hand.length).join('/')}`);
        for (const e of st.events) t = apply(t, e);
      }
    } catch (e) { end = `exception: ${(e as Error).stack?.split('\n').slice(0, 3).join(' | ')}`; }
    Math.random = real;
    const alive = t.players.filter((p) => !p.lost);
    const sum = (of: number[], n: boolean) => of.reduce((x, y, i) => x + (isNew[i] === n ? y : 0), 0);
    const row: Row = { pair: PAIR.join(' v '), seed, variant, newDeck: PAIR[newDeck], newSeat, winner: end === 'win' && alive.length === 1 ? (isNew[alive[0].seat] ? 'new' : 'old') : null, ...(four && alive.length === 1 ? { won: PAIR[order[alive[0].seat]] } : {}), out: t.players.filter((p) => p.lost).map((p) => (isNew[p.seat] ? 'new' : 'old')), end, turns: t.turn, life: t.players.map((p) => p.life), msNew: sum(ms, true), msOld: sum(ms, false), movesNew: sum(moves, true), movesOld: sum(moves, false), worst, over1s: over };
    rows.push(row);
    console.log(JSON.stringify(row));
  }
  if (!opt('shard')) report(rows);
}
process.on('exit', () => { if (faults.count) console.error(`!! ${faults.count} decisions threw; the last: ${faults.last.split('\n').slice(0, 4).join(' | ')}`); });
void main();
