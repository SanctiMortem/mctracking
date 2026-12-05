/**
 * Solo simulation: one app deck played against the goldfish, the way the phone's solo screen runs
 * it (useGoldfish + useRulesEngine → rulesStep on this phone, no server). Times every engine step,
 * to find steps slow enough to freeze a phone, and stops a game that gets stuck.
 *
 *   npx tsx rules/scripts/solo-sim.ts --deck "Wolves and Elves" --seeds 1-30 --turns 20
 */
import { apply, createTable, startEvents } from '@/game';
import type { TableEvent, TableState } from '@/game/types';
import RECORDS from '../data/records.json';
import { buildCatalog, type CouncilRecords } from '../engine/catalog';
import { rulesStep, snapshotOf, type RulesAction } from '../engine/live';
import { defaultAnswer } from '../engine/sandbox';
import { appDecks, tableDeckOf } from './judge-sim/decks';
import { SeatPlayer } from './judge-sim/player';

const args = process.argv.slice(2);
const opt = (k: string, d: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const [from, to] = opt('seeds', '1-10').split('-').map(Number);
const TURNS = Number(opt('turns', '20'));
const deckName = opt('deck', 'Wolves and Elves');

function rngOf(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const d = appDecks().find((x) => x.name === deckName || x.commanders.some((c) => c.toLowerCase().includes(deckName.toLowerCase())));
if (!d) throw new Error(`No app deck ${deckName}`);
const sim = tableDeckOf(d);
const catalog = buildCatalog([{ seat: 0, defs: [...sim.deck.commanders, ...sim.deck.library.map((l) => l.def)] }], RECORDS as unknown as CouncilRecords);

const all: { seed: number; turns: number; steps: number; maxMs: number; slow: string[]; refusals: number; stuck: string | null; errors: string[] }[] = [];
for (let seed = from; seed <= to; seed++) {
  const rng = rngOf(seed);
  // The engine's own shuffles and dice use Math.random: seeded too, so a seed replays the same game.
  Math.random = rngOf(seed * 7919);
  let t: TableState = createTable([{ name: 'Gabo', deck: sim.deck }]);
  for (const e of startEvents(t, rng)) t = apply(t, e);
  t = apply(t, { type: 'keep', seat: 0 });
  const player = new SeatPlayer(0, 'Gabo', catalog.behaviourOf, rngOf(seed * 100 + 1));
  const slow: string[] = [];
  const errors: string[] = [];
  let maxMs = 0, steps = 0, refusals = 0, idle = 0;
  const kinds = new Map<string, number>();
  let engineStuck: string | null = null;
  let shown = 0;
  let lastRefusal = '';
  const run = (a: RulesAction): boolean => {
    const t0 = performance.now();
    let r;
    try { r = rulesStep(t, a, catalog.behaviourOf); } catch (e) { errors.push(`THROWN ${a.kind}: ${(e as Error).message}`); return false; }
    const ms = performance.now() - t0;
    steps++;
    const k = `${a.kind}${'iid' in a ? ` ${t.defs[t.cards[a.iid]?.defId]?.name}` : ''}${a.kind === 'answer' ? ` ${snapshotOf(t)?.pending?.text?.slice(0, 60)}` : ''}`;
    kinds.set(k, (kinds.get(k) ?? 0) + 1);
    maxMs = Math.max(maxMs, ms);
    if (ms > 250) slow.push(`${Math.round(ms)}ms turn ${t.turn} ${t.step} ${a.kind}${'iid' in a ? ` ${t.defs[t.cards[a.iid]?.defId]?.name}` : ''}`);
    if (r.error) { refusals++; lastRefusal = `${a.kind}: ${r.error}`; return false; }
    for (const e of r.events as TableEvent[]) t = apply(t, e);
    return true;
  };
  run({ kind: 'start' });
  for (let n = 0; n < 6000 && t.turn <= TURNS; n++) {
    const s = snapshotOf(t);
    if (!s) break;
    if (s.stuck) { engineStuck = s.stuck.what; break; }
    const seq = t.seq;
    if (!s.pending && s.stack.priority === null) { run({ kind: 'advance', seat: 0, until: 'next_turn' }); }
    else {
      if (process.env.SHOW_Q && s.pending && new RegExp(process.env.SHOW_Q).test(s.pending.text) && !shown++) console.log('QUESTION', JSON.stringify(s.private['0']?.question).slice(0, 800));
      const a = player.decide(t);
      if (!a) { if (!run({ kind: 'pass', seat: 0 })) run({ kind: 'advance', seat: 0, until: 'next_turn' }); }
      else if (!run(a)) {
        const key = a.kind === 'cast' ? `cast:${a.iid}` : a.kind === 'activate' ? `act:${a.iid}:${a.index}` : a.kind === 'play_land' ? `land:${a.iid}` : a.kind;
        player.noteRefusal(key, t.turn);
        if (a.kind === 'answer') {
          const q = s.private['0']?.question;
          if (!(q && run({ kind: 'answer', seat: 0, answer: defaultAnswer(q) }))) run({ kind: 'cancel', seat: 0 });
        } else if (a.kind === 'pass') run({ kind: 'advance', seat: 0, until: 'next_turn' });
      }
    }
    idle = t.seq === seq ? idle + 1 : 0;
    if (idle > 12) { errors.push(`no progress at turn ${t.turn} ${t.step}: ${s.pending ? `asked ${s.pending.text}` : `priority ${s.stack.priority}, stack ${s.stack.items.length}`} (last refusal: ${lastRefusal})`); break; }
  }
  const top = [...kinds].sort((x, y) => y[1] - x[1]).slice(0, 4).map(([k, n]) => `${n}× ${k}`);
  const out = { seed, turns: t.turn, steps, ...(steps > 1500 ? { top } : {}), maxMs: Math.round(maxMs), slow: slow.slice(0, 5), refusals, stuck: engineStuck, errors: errors.slice(0, 3) };
  all.push(out);
  console.log(JSON.stringify(out));
}
const worst = Math.max(...all.map((x) => x.maxMs));
console.log(`SOLO ${deckName}: ${all.length} games, worst step ${worst}ms, slow steps ${all.reduce((n, x) => n + x.slow.length, 0)}, stuck ${all.filter((x) => x.stuck).length}, errors ${all.filter((x) => x.errors.length).length}`);
