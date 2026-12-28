/**
 * The audit's staged interactions under the checks (`corpus.ts stages`): each round's scripts, scene by scene.
 *
 * The scenes are taken from the script and played here, one at a time, whatever the script would make of the command line: until 28 December
 * 2026 the scripts of rounds 7 to 9 read this program's own words as item ids, played nothing, and the check said "0 violations".
 * What was played is counted, so that nothing played can never read as nothing found.
 */
import fs from 'node:fs';
import path from 'node:path';
import { stageWatch } from '../audit/stage';
import { unhurried } from '../replay/record';
import type { Tally } from './tally';
import type { Check } from './types';
import { Watch } from './index';

export const ROUNDS = path.join(__dirname, '..', 'audit', 'rounds');
export interface RoundPlayed { file: string; scenes: number; steps: number; /** The most seats a scene of it had, and how many tables were sent out to be compared. */ seats: number; views: number; /** Scenes that made no step, or whose script failed on the way, with why. */ broken: string[] }

const known = new Map<string, Record<string, () => void>>();

/** Named by file ("r7", "r7-a1") or by item ("R7a-213"); none: every round. */
export function playRounds(named: string[], checks: Check[], every: number, tally: Tally, o: { mine?: (i: number) => boolean; onFile?: (r: RoundPlayed) => void } = {}): RoundPlayed[] {
  const ids = named.filter((n) => /^R\d/.test(n)), starts = named.filter((n) => !/^R\d/.test(n)), found = new Set<string>(), out: RoundPlayed[] = [];
  const all = fs.readdirSync(ROUNDS).filter((x) => /^r\d.*\.ts$/.test(x)).sort();
  for (const n of starts) if (!all.some((x) => x.startsWith(`${n}-`) || x === `${n}.ts`)) throw new Error(`${n}: there is no such round or script`);
  const files = all.filter((x) => (!named.length || starts.some((n) => x.startsWith(`${n}-`) || x === `${n}.ts`) || ids.some((i) => fs.readFileSync(path.join(ROUNDS, x), 'utf8').includes(`'${i}'`))));
  const print = console.log;
  for (const [k, file] of files.entries()) {
    if (o.mine && !o.mine(k)) continue;
    // (A script is read once a process: its scenes are kept.)
    const scenes = known.get(file) ?? {}, r: RoundPlayed = { file, scenes: 0, steps: 0, seats: 0, views: 0, broken: [] };
    try {
      console.log = () => {};
      if (!known.has(file)) {
        stageWatch.collect = (s) => { Object.assign(scenes, s); };
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        try { require(path.join(ROUNDS, file)); } finally { delete stageWatch.collect; }
        known.set(file, scenes);
      }
      const whole = starts.some((n) => file.startsWith(`${n}-`) || file === `${n}.ts`) || !named.length;
      for (const [id, play] of Object.entries(scenes)) {
        if (!whole && !ids.includes(id)) continue;
        found.add(id); r.scenes++;
        const watches = new Map<object, Watch>(), was = r.steps;
        stageWatch.step = (s, before, a, events, after) => {
          let w = watches.get(s);
          if (!w) watches.set(s, w = new Watch(s.behaviourOf, checks, every));
          r.steps++; r.seats = Math.max(r.seats, after.players.length); r.views += after.players.length;
          tally.add(`${s.id}:${s.steps}`, unhurried(() => w!.step(before, a, events, after)));
        };
        try { play(); } catch (e) { r.broken.push(`${id}: ${(e as Error).message.slice(0, 160)}`); } finally { delete stageWatch.step; }
        for (const w of watches.values()) tally.add(`${id}:end`, unhurried(() => w.end()), true);
        if (r.steps === was) r.broken.push(`${id}: no step was played`);
      }
    } finally { console.log = print; }
    if (!r.scenes) r.broken.push('no scene was found in it');
    out.push(r); o.onFile?.(r);
  }
  for (const i of ids) if (!o.mine && !found.has(i)) throw new Error(`${i}: there is no such item`);
  return out;
}
