/**
 * Computer vs computer: many full two-player games with the app's real decks, played by the
 * built-in opponent (rules/ai/) through the real engine, the way a phone runs a game against the
 * computer. Reports how each game ended; any stall, stuck engine or exception is a bug.
 *
 *   npx tsx rules/scripts/ai-sim.ts --games 40 --turns 30
 *   npx tsx rules/scripts/ai-sim.ts --decks "Kaalia,Beorn" --games 10
 *   npx tsx rules/scripts/ai-sim.ts --decks "Infect it,Beorn,Tuvasa,Dragons" --vs --games 24   # the first deck against each other
 *
 * Needs (gitignored, local): rules/data/generated/app-decks.json and the Scryfall oracle bulk file.
 */
import RECORDS from '../data/records.json';
import { buildCatalog, type CouncilRecords } from '../engine/catalog';
import { simulateGame, type SimResult } from '../ai/simulate';
import { appDecks, tableDeckOf } from './judge-sim/decks';

const args = process.argv.slice(2);
const opt = (k: string, d: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const GAMES = Number(opt('games', '20'));
const TURNS = Number(opt('turns', '30'));
const FROM = Number(opt('seed', '1'));
const VS = args.includes('--vs');
const only = opt('decks', '').split(',').map((s) => s.trim()).filter(Boolean);

const all = appDecks();
const pick = (n: string) => all.find((x) => x.name === n) ?? all.find((x) => x.commanders.some((c) => c.toLowerCase().includes(n.toLowerCase())));
const pool = (only.length ? only.map((n) => { const d = pick(n); if (!d) throw new Error(`No deck ${n}`); return d; }) : all).map(tableDeckOf);

const results: (SimResult & { seed: number; decks: string[]; ms: number })[] = [];
for (let g = 0; g < GAMES; g++) {
  const seed = FROM + g;
  // Two decks per game, walking the pool so every deck plays (a mirror when the pool has one deck).
  // `--vs`: the first deck plays each of the others in turn, on alternating seats.
  const [a, b] = VS && pool.length > 1
    ? (() => { const o = pool[1 + (Math.floor(g / 2) % (pool.length - 1))]; return g % 2 ? [o, pool[0]] : [pool[0], o]; })()
    : [pool[g % pool.length], pool[(g * 7 + 3) % pool.length]];
  const catalog = buildCatalog([a, b].map((s, seat) => ({ seat, defs: [...s.deck.commanders, ...s.deck.library.map((l) => l.def)] })), RECORDS as unknown as CouncilRecords);
  // The engine's own shuffles and dice use Math.random: seeded too, so a seed replays the same game.
  const real = Math.random;
  let m = seed * 7919 >>> 0;
  Math.random = () => { m = (m + 0x6d2b79f5) >>> 0; let t = m; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const t0 = Date.now();
  const r = simulateGame([a.deck, b.deck], catalog.behaviourOf, { seed, maxTurns: TURNS, names: [a.deck.name, b.deck.name], ...(process.env.TRACE ? { trace: (l: string) => console.log('  ', l) } : {}) });
  Math.random = real;
  const row = { ...r, seed, decks: [a.deck.name, b.deck.name], ms: Date.now() - t0 };
  results.push(row);
  console.log(JSON.stringify({ seed, decks: row.decks, end: r.end, winner: r.winner === null ? null : row.decks[r.winner], turns: r.turns, steps: r.steps, refusals: r.refusals, longestWindow: r.longestWindow, slowestMs: r.slowestMs, slowest: r.slowest, s: Math.round(row.ms / 100) / 10, ...(r.detail ? { detail: r.detail } : {}), lost: r.lost.map((l) => l.reason) }));
}
const by = (e: string) => results.filter((r) => r.end === e).length;
const reasons = new Map<string, number>();
for (const r of results) for (const l of r.lost) reasons.set(l.reason, (reasons.get(l.reason) ?? 0) + 1);
console.log(`\nAI SIM: ${results.length} games — wins ${by('win')}, turn limit ${by('turn_limit')}, stalls ${by('stall')}, engine stuck ${by('engine_stuck')}, exceptions ${by('exception')}, step limit ${by('step_limit')}`);
console.log(`losses by reason: ${[...reasons].map(([k, n]) => `${k} ${n}`).join(', ') || 'none'}; average turns ${Math.round(results.reduce((n, r) => n + r.turns, 0) / results.length * 10) / 10}; refusals ${results.reduce((n, r) => n + r.refusals, 0)}`);
