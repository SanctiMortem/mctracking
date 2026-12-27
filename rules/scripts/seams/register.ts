/**
 * The cause register: every fault found before the seam work (audit rounds 1 to 6 and the clause pass),
 * grouped by the mistake in the code that made it. `npx tsx rules/scripts/seams/register.ts` prints the table of docs/ENGINE_SEAMS.md.
 */
import { readFileSync } from 'fs';
import { join } from 'path';

type Fault = { id: string; kind: string; class: string; cause: string };
const data = (p: string) => readFileSync(join(__dirname, '../../data', p), 'utf8');

export const CLASSES: Record<string, string> = {
  triggers: 'Triggers and costs that wait for each other: when a trigger looks, how often, in which batch and when it goes on the stack',
  lastknown: 'What an object was when it left, and a new object taken for the old one; which object "that", "it" and "other" mean',
  printed: 'The printed card read where the current characteristics count',
  resolution: 'A resolving effect that reads the board as it was before its earlier parts, or asks before they have happened',
  costs: 'Paths that cast, activate or pay beside the main one and miss a step of it',
  structure: 'A rule of the turn, of state-based actions or of a leaving player that is missing or comes at the wrong moment',
  choices: "A choice that is a player's, made by the engine or never asked",
  words: 'A question or a log line that says something other than what happens',
};
/** Audit class → register class; a cause named here goes elsewhere than its class. */
const AUDIT: Record<string, string> = {
  log_vs_change: 'words', question_words: 'words', note_words: 'words', priority_steps: 'triggers', unasked_order: 'triggers', question_early: 'resolution', stale_board: 'resolution',
  rule_not_applied: 'structure', linked_identity: 'lastknown', last_known: 'lastknown', unasked_choice: 'choices', printed_vs_current: 'printed', costs_mana: 'costs', permissions_timing: 'costs',
};
const CAUSE: Record<string, string> = {
  replacement_order_unasked: 'choices', steps_skipped_attackers_gone: 'structure', reflexive_condition_unchecked: 'triggers', trigger_doubler_any_zone: 'triggers', reflexive_once_for_several: 'triggers',
};
/** The clause ledger's causes, by how they begin. */
const CLAUSE: [string, string][] = [
  ['questions:', 'choices'], ['as it happens', 'structure'], ['at the same time', 'resolution'], ['counting: X known', 'costs'], ['counting:', 'resolution'], ['entering', 'structure'],
  ['faces:', 'costs'], ['just made', 'lastknown'], ['last known', 'lastknown'], ['triggers:', 'triggers'], ['where cards go', 'resolution'], ['which object', 'lastknown'],
];

export function register(): Record<string, { audit: string[]; clauses: number; wrong: number; choice: number; text: number }> {
  const out = Object.fromEntries(Object.keys(CLASSES).map((k) => [k, { audit: [] as string[], clauses: 0, wrong: 0, choice: 0, text: 0 }]));
  const add = (k: string | undefined, kind: string, what: string) => {
    if (!k) throw new Error(`no class for ${what}`);
    out[k][kind.startsWith('wrong') ? 'wrong' : kind.startsWith('choice') ? 'choice' : 'text'] += 1;
    return out[k];
  };
  const raw = JSON.parse(data('auditFaults.json')) as Fault[] | { faults: Fault[] };
  for (const f of Array.isArray(raw) ? raw : raw.faults) add(CAUSE[f.cause] ?? AUDIT[f.class], f.kind, f.id).audit.push(f.id);
  for (const line of data('clauses/ledger.jsonl').split('\n').filter(Boolean)) {
    for (const c of (JSON.parse(line) as { clauses?: { found?: string; cause?: string }[] }).clauses ?? []) {
      if (c.found !== 'wrong' && c.found !== 'choice') continue;
      add(CLAUSE.find(([k]) => c.cause?.startsWith(k))?.[1], c.found, `clause cause "${c.cause}"`).clauses += 1;
    }
  }
  return out;
}

if (require.main === module) {
  const r = register();
  console.log('| Class | Audit rounds 1–6 | Clause pass | Wrong board | Choice lost | Misleading text |\n|---|---|---|---|---|---|');
  let a = 0; let c = 0;
  for (const [k, v] of Object.entries(r)) { a += v.audit.length; c += v.clauses; console.log(`| ${k} | ${v.audit.length} | ${v.clauses} | ${v.wrong} | ${v.choice} | ${v.text} |`); }
  console.log(`\n${a} + ${c} faults`);
}
