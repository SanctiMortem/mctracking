/**
 * Fast Comprehensive Rules lookup for scripts, tests and council agents (Node only: reads the
 * gitignored download in rules/data/generated/, never bundled into the app).
 *
 *   import { cr, crSearch, crSection } from '@/rules/cr/lookup';
 *   cr('702.19b')          // { id, text, examples, … } or null
 *   crSection('117')       // every rule in section 117
 *   crSearch('flash', 5)   // rules whose text mentions all the words, best first
 *   crGlossary('Priority')
 *
 * Command line: `npx tsx rules/scripts/cr.ts 702.19b` or `npx tsx rules/scripts/cr.ts search "untap step"`.
 * Missing file → run `npx tsx rules/scripts/fetch-comprehensive-rules.ts` first.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { ComprehensiveRules, CrGlossaryEntry, CrRule } from './parse';

export const CR_JSON = path.join(__dirname, '..', 'data', 'generated', 'comprehensive-rules.json');

interface Loaded {
  cr: ComprehensiveRules & { source?: string };
  byId: Map<string, CrRule>;
  bySection: Map<string, CrRule[]>;
  children: Map<string, CrRule[]>;
}

let loaded: Loaded | null = null;

function load(): Loaded {
  if (loaded) return loaded;
  if (!fs.existsSync(CR_JSON)) throw new Error(`No local Comprehensive Rules at ${CR_JSON}: run npx tsx rules/scripts/fetch-comprehensive-rules.ts`);
  const data = JSON.parse(fs.readFileSync(CR_JSON, 'utf8')) as Loaded['cr'];
  const byId = new Map<string, CrRule>();
  const bySection = new Map<string, CrRule[]>();
  const children = new Map<string, CrRule[]>();
  for (const r of data.rules) {
    byId.set(r.id, r);
    bySection.set(r.section, [...(bySection.get(r.section) ?? []), r]);
    if (r.parent) children.set(r.parent, [...(children.get(r.parent) ?? []), r]);
  }
  loaded = { cr: data, byId, bySection, children };
  return loaded;
}

/** True when the rules have been downloaded (tests skip rule citations otherwise). */
export function crAvailable(): boolean {
  return fs.existsSync(CR_JSON);
}

/** "702.19b", "702.19b.", " 117.1a " → the rule, or null. */
export function cr(id: string): CrRule | null {
  return load().byId.get(id.trim().replace(/\.$/, '')) ?? null;
}

/** A rule with its sub-rules ("117.1" → 117.1, 117.1a, 117.1b …). */
export function crWithSubrules(id: string): CrRule[] {
  const r = cr(id);
  return r ? [r, ...(load().children.get(r.id) ?? [])] : [];
}

/** Every rule in a section ("307"). */
export function crSection(section: string): CrRule[] {
  return load().bySection.get(section.trim()) ?? [];
}

/** Rules mentioning every word of `query` (case-insensitive), the ones that say it most first. */
export function crSearch(query: string, limit = 10): CrRule[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const phrase = query.toLowerCase().trim();
  const scored: { r: CrRule; s: number }[] = [];
  for (const r of load().cr.rules) {
    const t = `${r.text} ${r.examples.join(' ')}`.toLowerCase();
    if (!words.every((w) => t.includes(w))) continue;
    const s = (t.includes(phrase) ? 100 : 0) + words.reduce((n, w) => n + t.split(w).length - 1, 0) - r.text.length / 1000;
    scored.push({ r, s });
  }
  return scored.sort((a, b) => b.s - a.s).slice(0, limit).map((x) => x.r);
}

export function crGlossary(term: string): CrGlossaryEntry | null {
  const t = term.toLowerCase().trim();
  return load().cr.glossary.find((g) => g.term.toLowerCase() === t) ?? null;
}

/** "702.19b Trample …" — one line for a log, a test message or a note. */
export function crCite(id: string, max = 200): string {
  const r = cr(id);
  if (!r) return `${id} (not found)`;
  return `${r.id} ${r.text.length > max ? `${r.text.slice(0, max - 1)}…` : r.text}`;
}

export function crEffectiveDate(): string | null {
  return load().cr.effectiveDate;
}
