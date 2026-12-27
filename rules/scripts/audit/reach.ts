/**
 * Which instructions of the app decks' cards a judged interaction has ever carried out: every item of the answer key and every seam
 * scene is played, and the engine's own hook (rules/stack/watch.ts) says which instruction of which card runs.
 *
 *   APP_DECKS=… npx tsx rules/scripts/audit/reach.ts [--out rules/data/audit/unplayed.json] [--cards names.json]
 *
 * What is left is the list the sampler draws "not reached" from since the census's own list ran out (sample.ts): there an instruction
 * counted as reached when the census played its card alone; here only when somebody judged a play in which it ran.
 */
import fs from 'node:fs';
import path from 'node:path';
import RECORDS from '../../data/records.json';
import { behaviourFor, type CouncilRecords } from '../../engine/catalog';
import { watch } from '../../stack/watch';
import { instructions } from '../census/lab';
import { readKey, rounds } from '../answer-key/key';
import { playItem } from '../answer-key/trace';
import { appDecks, defOf, oracleCards } from '../judge-sim/decks';
import { load as seamScenes, playScene } from '../seams/suite';

const args = process.argv.slice(2), opt = (k: string) => { const i = args.indexOf(`--${k}`); return i < 0 ? undefined : args[i + 1]; };
export interface Unplayed { name: string; key: string; what: string; instructions: string[] }

const done = new Set<string>();
// (What a delayed or a "when you do" trigger does runs under "Card (when you do)"; "you may … unless they pay" runs with the "may" moved inside.)
const same = (e: { kind: string }) => JSON.stringify(e.kind === 'unless_pays' ? { ...e, effects: undefined } : e);
const hook: typeof watch.effect = (item, e) => { done.add(`${item.source.name} ${same(e)}`); done.add(`${item.source.name.replace(/ \([^()]*\)$/, '')} ${same(e)}`); };
const play = (f: () => void) => { watch.effect = hook; f(); };
for (const r of rounds()) for (const i of readKey(r)) play(() => playItem(i.id));
for (const d of seamScenes()) play(() => playScene(d));
delete watch.effect;

const by = oracleCards(), only = opt('cards') ? new Set(JSON.parse(fs.readFileSync(opt('cards')!, 'utf8')) as string[]) : null;
const names = [...new Set(appDecks().flatMap((d) => [...d.commanders, ...d.cards]).map((n) => by.get(n)!.name))].filter((n) => !only || only.has(n)).sort();
const left: Unplayed[] = [];
let all = 0, played = 0, cards = 0;
for (const n of names) {
  const b = behaviourFor(defOf(by.get(n)!), RECORDS as unknown as CouncilRecords);
  if (!b) continue;
  cards++;
  const known = [n, ...n.split(' // '), ...b.faces.map((f) => f.name)];
  b.faces.forEach((f, k) => f.abilities.forEach((a, j) => {
    const l = instructions(a), missed = l.filter((e) => !known.some((w) => done.has(`${w} ${same(e)}`)));
    all += l.length; played += l.length - missed.length;
    if (missed.length) left.push({ name: n, key: `${k}.${j}`, what: a.kind === 'triggered' ? `triggered: ${a.event.on}` : a.kind, instructions: missed.map((e) => e.kind) });
  }));
}
console.log(`${cards} cards, ${all} instructions: ${played} have run in a judged play (${((100 * played) / all).toFixed(1)}%), ${all - played} never, in ${left.length} abilities of ${new Set(left.map((x) => x.name)).size} cards`);
if (opt('out')) fs.writeFileSync(path.resolve(opt('out')!), `[\n${left.map((x) => JSON.stringify(x)).join(',\n')}\n]\n`);
