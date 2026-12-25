/**
 * The computer of now against the computer of before: whole games through the real engine, paired. Every seed is
 * dealt four times (each bot with each deck, in each seat) with the same shuffles, so neither the deck, the seat nor
 * the draw favours one of them.
 *
 *   npx tsx rules/scripts/strategy/versus.ts --pair Yedora,Atla --seeds 1-15 [--plan off|on] [--oldplan off|on] [--shards 4]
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
export interface Row { pair: string; seed: number; variant: number; newDeck: string; newSeat: number; winner: 'new' | 'old' | null; end: string; turns: number; life: number[]; msNew: number; msOld: number; movesNew: number; movesOld: number; worst: number }

function report(rows: Row[]) {
  const n = rows.length, w = rows.filter((r) => r.winner === 'new').length, l = rows.filter((r) => r.winner === 'old').length;
  const p = w / Math.max(1, w + l), se = Math.sqrt((p * (1 - p)) / Math.max(1, w + l));
  console.log(`\n${PAIR.join(' v ')}: ${n} games, new ${w}, old ${l}, unfinished ${n - w - l} → ${(p * 100).toFixed(0)}% ± ${(196 * se).toFixed(0)} | average turn ${(rows.reduce((x, r) => x + r.turns, 0) / n).toFixed(1)}`);
  for (const d of PAIR) { const of = rows.filter((r) => r.newDeck === d); console.log(`  new with ${d}: ${of.filter((r) => r.winner === 'new').length}/${of.length}; old with it: ${rows.filter((r) => r.newDeck !== d && r.winner === 'old').length}/${rows.length - of.length}`); }
  console.log(`  decision (CPU ms per move): new ${(rows.reduce((x, r) => x + r.msNew, 0) / rows.reduce((x, r) => x + r.movesNew, 0)).toFixed(1)}, old ${(rows.reduce((x, r) => x + r.msOld, 0) / rows.reduce((x, r) => x + r.movesOld, 0)).toFixed(1)}; slowest new ${Math.max(...rows.map((r) => r.worst)).toFixed(0)}`);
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
    const order = variant & 1 ? [1, 0] : [0, 1]; // which deck sits where
    const newDeck = variant & 2 ? 1 : 0;
    const newSeat = order.indexOf(newDeck);
    const seats = order.map((d) => decks[d]);
    const cat = buildCatalog(seats.map((s, seat) => ({ seat, defs: [...s.deck.commanders, ...s.deck.library.map((l) => l.def)] })), RECORDS as unknown as CouncilRecords);
    const real = Math.random;
    Math.random = rngOf(seed * 7919);
    const rng = rngOf(seed);
    let t = createTable(seats.map((s, i) => ({ name: PAIR[order[i]], deck: s.deck })));
    for (const e of startEvents(t, rng)) t = apply(t, e);
    const ps = [0, 1].map((i) => (i === newSeat ? new AiPlayer(i, cat.behaviourOf, { rng: rngOf(seed * 31 + i), plan: newPlans[order[i]] }) : new oPlayer.AiPlayer(i, cat.behaviourOf, { rng: rngOf(seed * 31 + i), plan: oldPlans[order[i]] })));
    let end = 'step_limit', worst = 0;
    const ms = [0, 0], moves = [0, 0];
    try {
      for (let i = 0; i < 8000; i++) {
        if (t.players.some((p) => p.lost)) { end = 'win'; break; }
        if (t.turn > TURNS) { end = 'turn_limit'; break; }
        if (t.phase === 'playing' && !t.rules) { for (const e of rulesStep(t, { kind: 'start', flow: 'auto' }, cat.behaviourOf, rng).events) t = apply(t, e); continue; }
        if (snapshotOf(t)?.stuck) { end = `stuck: ${snapshotOf(t)!.stuck!.what}`; break; }
        const seat = waitingOn(t);
        if (seat === null) { end = 'stall: nobody to move'; break; }
        const c = cpu();
        const st = (seat === newSeat ? aiStep : oDriver.aiStep)(t, seat, ps[seat], cat.behaviourOf, rng);
        const d = cpu() - c;
        ms[seat] += d; moves[seat]++;
        if (seat === newSeat && d > worst) worst = d;
        if (!st) { end = `stall: turn ${t.turn} ${t.step}`; break; }
        if (TRACE && (st.action?.kind !== 'pass' || args.includes('--passes'))) console.log(`T${t.turn} ${t.step} ${seat === newSeat ? 'NEW' : 'old'} ${PAIR[order[seat]]}: ${st.action?.kind ?? 'events'} — ${st.why}${st.text ? ` [${st.text}]` : ''} | ${t.players.map((p) => p.life).join('/')} hand ${t.players.map((p) => p.zones.hand.length).join('/')}`);
        for (const e of st.events) t = apply(t, e);
      }
    } catch (e) { end = `exception: ${(e as Error).stack?.split('\n').slice(0, 3).join(' | ')}`; }
    Math.random = real;
    const alive = t.players.filter((p) => !p.lost);
    const row: Row = { pair: PAIR.join(' v '), seed, variant, newDeck: PAIR[newDeck], newSeat, winner: end === 'win' && alive.length === 1 ? (alive[0].seat === newSeat ? 'new' : 'old') : null, end, turns: t.turn, life: t.players.map((p) => p.life), msNew: ms[newSeat], msOld: ms[1 - newSeat], movesNew: moves[newSeat], movesOld: moves[1 - newSeat], worst };
    rows.push(row);
    console.log(JSON.stringify(row));
  }
  if (!opt('shard')) report(rows);
}
process.on('exit', () => { if (faults.count) console.error(`!! ${faults.count} decisions threw; the last: ${faults.last.split('\n').slice(0, 4).join(' | ')}`); });
void main();
