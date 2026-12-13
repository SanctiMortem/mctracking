/**
 * LABS "Smart AI": does a plan move the computer's play the intended way? The same seeds, the same two
 * decks, seat 0 played once by the default opponent and once with its deck's plan (seat 1 always default).
 * Counts what seat 0 did: face-down casts, cards turned face up, plan cards cast and on which turn, the
 * kept hands' lands, wins. Plans are recorded fixtures (no API call): rules/data/generated/smart-ai-plans.json
 * (local, beside the gitignored app decks), keyed by a commander-name fragment.
 *
 *   npx tsx rules/scripts/smart-ai-sim.ts --games 12 --turns 14
 */
import fs from 'node:fs';
import path from 'node:path';
import RECORDS from '../data/records.json';
import { buildCatalog, type CouncilRecords } from '../engine/catalog';
import { simulateGame } from '../ai/simulate';
import { validatePlan, type GamePlan } from '../ai/plan';
import { appDecks, tableDeckOf } from './judge-sim/decks';

const args = process.argv.slice(2);
const opt = (k: string, d: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const GAMES = Number(opt('games', '12'));
const TURNS = Number(opt('turns', '14'));
const OPPONENT = opt('against', 'Skullbriar');

const plans = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'generated', 'smart-ai-plans.json'), 'utf8')) as Record<string, unknown>;
const all = appDecks();
const pick = (n: string) => all.find((x) => x.commanders.some((c) => c.toLowerCase().includes(n.toLowerCase())))!;
const opp = tableDeckOf(pick(OPPONENT));

const seeded = (seed: number) => { let m = seed * 7919 >>> 0; return () => { m = (m + 0x6d2b79f5) >>> 0; let t = m; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

for (const [key, raw] of Object.entries(plans)) {
  const me = tableDeckOf(pick(key));
  const v = validatePlan(raw, me.deck);
  if (!v) { console.log(`${key}: plan rejected`); continue; }
  const plan: GamePlan = v.plan;
  const top = [...plan.cards].sort((a, b) => b.priority - a.priority).slice(0, 6).map((c) => c.name);
  const catalog = buildCatalog([me, opp].map((s, seat) => ({ seat, defs: [...s.deck.commanders, ...s.deck.library.map((l) => l.def)] })), RECORDS as unknown as CouncilRecords);
  const run = (withPlan: boolean) => {
    const out = { faceDown: 0, faceUp: 0, topCasts: 0, topTurns: [] as number[], wins: 0, ends: {} as Record<string, number>, ms: 0 };
    for (let g = 0; g < GAMES; g++) {
      const real = Math.random;
      Math.random = seeded(1000 + g);
      const t0 = Date.now();
      const r = simulateGame([me.deck, opp.deck], catalog.behaviourOf, {
        seed: 1000 + g, maxTurns: TURNS, plans: [withPlan ? plan : null, null],
        trace: (line) => {
          const m = /^T(\d+) \S+ seat 0: (\S+) — (.*)$/.exec(line);
          if (!m) return;
          const [, turn, kind, why] = m;
          if (kind === 'cast' && / face down/.test(why)) out.faceDown++;
          if (kind === 'turn_face_up') out.faceUp++;
          if (kind === 'cast') { const hit = top.find((n) => why.startsWith(`cast ${n}`)); if (hit) { out.topCasts++; out.topTurns.push(Number(turn)); } }
        },
      });
      out.ms += Date.now() - t0;
      Math.random = real;
      if (r.winner === 0) out.wins++;
      out.ends[r.end] = (out.ends[r.end] ?? 0) + 1;
    }
    const avg = out.topTurns.length ? Math.round((out.topTurns.reduce((a, b) => a + b, 0) / out.topTurns.length) * 10) / 10 : null;
    return { faceDown: out.faceDown, faceUp: out.faceUp, planCardsCast: out.topCasts, avgTurnPlanCard: avg, wins: out.wins, ends: out.ends, avgGameS: Math.round(out.ms / GAMES / 100) / 10 };
  };
  console.log(`\n${me.deck.name} (${key}) vs ${opp.deck.name}, ${GAMES} games, ${TURNS} turns; plan cards: ${top.join(', ')}${v.unknown.length ? `; not in the deck: ${v.unknown.join(', ')}` : ''}`);
  console.log('  default:', JSON.stringify(run(false)));
  console.log('  plan:   ', JSON.stringify(run(true)));
}
