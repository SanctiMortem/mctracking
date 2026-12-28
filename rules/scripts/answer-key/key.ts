/** The answer key on disk (rules/data/answer-key/round<N>.json) and what comes out of playing it. */
import fs from 'node:fs';
import path from 'node:path';
import { AUDIT_DIR, type SampleItem } from '../audit/items';
import { fails, malformed, type Check } from './checks';
import { generalOf, type GeneralResult } from './general';
import { playItem, textOf } from './trace';

/** What goes wrong when a fact doesn't hold: the board or outcome, a choice taken away (or a play), or only words. */
export type FaultKind = 'result' | 'choice' | 'text';
export interface Fact {
  /** The fact, in the auditor's words (corrected where the round settled that the expectation was wrong). */
  what: string; rule: string;
  /** The auditor had it wrong: why, by the rules (`what` is the corrected fact). */
  corrected?: string;
  /** All of them must hold. */
  checks?: Check[];
  /** It can't be checked by a machine: why. */
  manual?: string;
  /** The app does this part otherwise on purpose (let through with a note, for the players to settle by hand, as the audit's rules have it): what. Nothing else counts as that. The checks hold it to that. */
  by_design?: string;
  /** The engine gets it wrong today: an open fault of docs/ENGINE_ANSWER_KEY.md. */
  known_fault?: { fault: string; kind: FaultKind };
  /** The check once read the "Deal combat damage" button, which the game no longer has (2026-12-28): what it reads instead. The fact is the round's own. */
  reread?: string;
  /** Not of the round's own expectation: the fault the judges found in that item, or a correction. */
  added?: string;
}
export interface Item { id: string; facts: Fact[] }

export const KEY_DIR = path.join(__dirname, '..', '..', 'data', 'answer-key');
export const rounds = (): number[] => fs.readdirSync(KEY_DIR).flatMap((f) => { const m = f.match(/^round(\d+)\.json$/); return m ? [Number(m[1])] : []; }).sort((a, b) => a - b);
export const readKey = (round: number): Item[] => JSON.parse(fs.readFileSync(path.join(KEY_DIR, `round${round}.json`), 'utf8')) as Item[];
/** One fact a line, so that a change of one shows as one. */
export function writeKey(round: number, items: Item[]): void {
  const body = items.map((i) => ` {"id": ${JSON.stringify(i.id)}, "facts": [\n${i.facts.map((f) => `  ${JSON.stringify(f)}`).join(',\n')}\n ]}`).join(',\n');
  fs.writeFileSync(path.join(KEY_DIR, `round${round}.json`), `[\n${body}\n]\n`);
}

/**
 * What became of a fact that failed, by "item.fact". Class a: the check was wrong or too strict (new `checks`); b: the script was put right (nothing
 * here); d: the engine is wrong today (`known_fault`); x: the expectation itself was wrong by the rules (`corrected`, with the fact as it should read).
 */
export type Patches = Record<string, { class: 'a' | 'b' | 'd' | 'x' | '+'; why: string } & Partial<Pick<Fact, 'what' | 'rule' | 'checks' | 'manual' | 'known_fault' | 'corrected' | 'by_design' | 'added'>>>;
/** Facts to add to an item ("R5-023+", "R5-023+2"): the fault its judges found, where the expected facts didn't hold it. `added` says whose it is. */
const extra = (id: string, patches: Patches): Fact[] => Object.entries(patches).filter(([k]) => k.split('+')[0] === id && k.includes('+')).map(([, p]) => ({ what: p.what!, rule: p.rule!, checks: p.checks, ...(p.known_fault ? { known_fault: p.known_fault } : {}), added: p.added ?? 'the fault the round found' }));
export function patched(items: Item[], patches: Patches): Item[] {
  return items.map((i) => { const more = extra(i.id, patches); return more.length ? { ...i, facts: [...i.facts.filter((f) => !more.some((m) => m.what === f.what)), ...more] } : i; }).map((i) => ({ ...i, facts: i.facts.map((f, n) => {
    const p = patches[`${i.id}.${n}`];
    if (!p) return f;
    const { what = f.what, rule = f.rule, checks = f.checks, manual, known_fault, corrected = f.corrected, by_design } = p;
    return { what, rule, ...(corrected ? { corrected } : {}), ...(manual ? { manual } : { checks }), ...(by_design ? { by_design } : {}), ...(known_fault ? { known_fault } : {}), ...(f.added ? { added: f.added } : {}) };
  }) }));
}

const readAll = <T>(round: number, prefix: string): T[] => { const dir = path.join(AUDIT_DIR, `round${round}`); return fs.readdirSync(dir).filter((f) => f.startsWith(prefix) && f.endsWith('.json')).sort().flatMap((f) => { const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as T[] | { items: T[] }; return Array.isArray(j) ? j : j.items; }); };
export interface Expected { id: string; status: string; setup: string; play: string[]; expect: { what: string; rule: string }[] }
export const expectedOf = (round: number) => readAll<Expected>(round, 'expected');
/** Expectations that were wrong by the rules, put right ("R6-124.4": the fact as it should read), with why. Applied when drafts are merged. */
export const corrections = (): Record<string, { what: string; rule: string; why: string }> => { const f = path.join(KEY_DIR, 'corrections.json'); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) as never : {}; };
export const sampleOf = (round: number) => readAll<SampleItem>(round, 'sample');
export interface Verdict { id: string; verdict: string; why?: string; fault?: string; words?: string; rule?: string; kind?: FaultKind }
/** What the round said of each item in the end, as rules/scripts/audit/score.ts reads it. */
export function verdictsOf(round: number): Map<string, Verdict & { said: Verdict[] }> {
  const out = new Map<string, Verdict & { said: Verdict[] }>();
  for (const p of ['judged', 'second', 'settled']) for (const v of readAll<Verdict>(round, p)) out.set(v.id, { ...out.get(v.id), ...v, said: [...(out.get(v.id)?.said ?? []), v] });
  return out;
}

export interface Result { id: string; fact: number; state: 'pass' | 'fail' | 'known_fault' | 'manual' | 'fixed'; why?: string }
/** Play an item and hold its facts against it. `fixed`: a known fault that holds now (its mark is to be taken off). */
export function resultsOf(item: Item): { results: Result[]; broken: string[]; text: string; general: GeneralResult } {
  const tr = playItem(item.id);
  const results = item.facts.map((f, fact): Result => {
    if (f.manual) return { id: item.id, fact, state: 'manual', why: f.manual };
    const bad = (f.checks ?? []).flatMap((c) => malformed(c).map((m) => `(${m})`).concat(malformed(c).length ? [] : [fails(tr, c)].flatMap((x) => (x ? [`${JSON.stringify(c)} ⇒ ${x}`] : []))));
    if (!f.checks?.length) bad.push('(nothing is checked)');
    if (f.known_fault) return { id: item.id, fact, state: bad.length ? 'known_fault' : 'fixed', why: bad.join(' ;; ') || f.known_fault.fault };
    return { id: item.id, fact, state: bad.length ? 'fail' : 'pass', why: bad.join(' ;; ') };
  });
  return { results, broken: tr.broken, text: textOf(tr), general: generalOf(tr) };
}
