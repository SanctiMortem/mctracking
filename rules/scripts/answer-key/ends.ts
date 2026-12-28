/**
 * Every judged play twice, with and without the stop right before damage (damagePause.ts): the table has to end the same, and
 * the players have to get priority at the same moments (117.3), before damage and between the two damage steps too.
 *
 *   npx tsx rules/scripts/answer-key/ends.ts [--round 1,2] [--only R1-034]
 */
import { notTheSame, windows } from './bothWays';
import { readKey, rounds } from './key';
import { playItem } from './trace';

const args = process.argv.slice(2), opt = (k: string) => { const i = args.indexOf(`--${k}`); return i < 0 ? undefined : args[i + 1]; };
const ids = (opt('only')?.split(',') ?? (opt('round')?.split(',').map(Number) ?? rounds()).flatMap((r) => readKey(r).map((i) => i.id)));
/** Read one by one: the script itself does something else without the stop. */
const READ: Record<string, string> = {
  'R2-077': 'its second run raises a hand while the button is up, to be heard right after damage; now that has to be before',
  'R3-029': 'the attacker says "go to main 2": their own stop between the damage steps is passed over, as asked',
  'R5-105': 'the script counts the questions to tell the damage steps apart, and divides 4 and 0 instead of 1 and 3',
  'R6-012': 'the attacker says "go to main 2" while holding priority: only their own stop after damage is passed over, as asked',
  'R7a-039': 'the attacker says "go to main 2" while holding priority: only their own stop after damage is passed over, as asked',
  'R7a-063': 'the attacker says "go to main 2" while holding priority: only their own stop after damage is passed over, as asked',
  'R7a-103': 'the attacker says "go to main 2" while holding priority: only their own stop after damage is passed over, as asked',
  'R7a-111': 'the attacker says "go to main 2" while holding priority: only their own stop after damage is passed over, as asked',
  'R7a-112': 'the attacker says "go to main 2" while holding priority: only their own stop after damage is passed over, as asked',
  'R7a-119': 'the attacker says "go to main 2" while holding priority: only their own stop after damage is passed over, as asked',
  'R7a-135': 'the attacker says "go to main 2" while holding priority: only their own stop after damage is passed over, as asked',
  'R7a-136': 'the attacker says "go to main 2" while holding priority: only their own stop after damage is passed over, as asked',
  'R7a-144': 'the attacker says "go to main 2" while holding priority: only their own stop after damage is passed over, as asked',
  'R7a-167': 'the attacker says "go to main 2" while holding priority: only their own stop after damage is passed over, as asked',
  'R6-013': 'the attacker says "go to main 2", as in R3-029',
  'R7a-148': 'the attacker says "go to main 2", as in R3-029; the second combat is then attacked otherwise',
};
let read = 0, bad = 0, paused = 0, stops = 0;
for (const id of ids) {
  const a = playItem(id, true), b = playItem(id, false), wrong = notTheSame(a, b);
  if (a.asked.some((q) => /^Combat damage/.test(q.q.text))) paused++;
  stops += windows(a).length;
  if (wrong.length) { if (READ[id]) read++; else bad++; console.log(`${id}${READ[id] ? ` (read: ${READ[id]})` : ''}: ${wrong.join(' ; ')}`); }
}
console.log(`${ids.length} plays, ${paused} with the stop before damage: ${ids.length - bad - read} go the same without it (end, combat damage, priority; ${stops} moments of priority), ${read} differ for a reason read in the script, ${bad} do not go the same`);
process.exit(bad ? 1 : 0);
