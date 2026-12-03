/**
 * Comprehensive Rules parser (docs/RULES_ENGINE_PLAN.md §5).
 *
 * Turns the plain-text Comprehensive Rules that Wizards publishes
 * (magic.wizards.com/en/rules → "TXT") into structured data: chapters,
 * sections, numbered rules, sub-rules with their examples, and the glossary.
 *
 * Pure: no file or network access, so it runs in tests and on any runtime.
 * The download lives in `rules/scripts/fetch-comprehensive-rules.ts`.
 *
 * Format of the TXT (checked against the 2026-11-06 edition):
 *   "1. Game Concepts"            chapter (one digit)
 *   "100. General"                section (three digits)
 *   "100.1. These Magic rules…"   rule (section.number, trailing dot)
 *   "100.1a A two-player game…"   sub-rule (letters, skipping l and o; can be "aa")
 *   A few lines break the pattern ("606.5 …" without its dot, "119.1d. …" with
 *   one), so the dot is optional in both.
 *   "Example: …"                  belongs to the rule or sub-rule above it
 *   "Glossary" … "Credits"        term line, then one or more definition lines, blank line
 * The table of contents repeats the chapter and section titles before the
 * rules start; the parser skips it by starting at the second "1. Game Concepts".
 */

export interface CrChapter {
  /** "7" */
  id: string;
  title: string;
}

export interface CrSection {
  /** "704" */
  id: string;
  chapter: string;
  title: string;
}

export interface CrRule {
  /** "704.5a" */
  id: string;
  /** "704" */
  section: string;
  /** The rule this one belongs to: "704.5" for "704.5a", null for "704.5". */
  parent: string | null;
  text: string;
  examples: string[];
  /** Rule numbers this rule mentions ("See rule 903" → "903"), in order, no duplicates. */
  refs: string[];
}

export interface CrGlossaryEntry {
  term: string;
  text: string;
  refs: string[];
}

export interface ComprehensiveRules {
  /** "2026-11-06", from "These rules are effective as of November 6, 2026." */
  effectiveDate: string | null;
  chapters: CrChapter[];
  sections: CrSection[];
  rules: CrRule[];
  glossary: CrGlossaryEntry[];
}

const CHAPTER = /^(\d)\. (.+)$/;
const SECTION = /^(\d{3})\. (.+)$/;
const RULE = /^(\d{3})\.(\d+)\.? (.+)$/;
const SUB_RULE = /^(\d{3})\.(\d+)([a-z]+)\.? (.+)$/;
const EXAMPLE = /^Example: (.+)$/;
const REF = /\brules? (\d{3}(?:\.\d+[a-z]*)?)/g;
const REF_LIST = /\b(\d{3}\.\d+[a-z]*)\b/g;

const MONTHS = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
];

/** Rule numbers a piece of text points at: "See rule 903" and "rules 704.5a and 704.6c". */
export function ruleRefs(text: string): string[] {
  const out: string[] = [];
  const add = (id: string) => {
    if (!out.includes(id)) out.push(id);
  };
  for (const m of text.matchAll(REF)) {
    add(m[1]);
    // "rules 704.5a and 704.6c": pick up the rest of the list after "rules".
    if (m[0].startsWith('rules')) {
      const tail = text.slice(m.index! + m[0].length, m.index! + m[0].length + 80);
      const stop = tail.search(/[.;:)](\s|$)/);
      for (const n of (stop >= 0 ? tail.slice(0, stop) : tail).matchAll(REF_LIST)) add(n[1]);
    }
  }
  return out;
}

function parseDate(text: string): string | null {
  const m = text.match(/effective as of (\w+) (\d{1,2}), (\d{4})/i);
  if (!m) return null;
  const month = MONTHS.indexOf(m[1].toLowerCase());
  if (month < 0) return null;
  return `${m[3]}-${String(month + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}`;
}

export class CrParseError extends Error {}

export function parseComprehensiveRules(raw: string): ComprehensiveRules {
  const lines = raw
    .replace(/^﻿/, '')
    .split(/\r\n|\r|\n/)
    .map((l) => l.replace(/\s+$/, ''));

  const effectiveDate = parseDate(lines.slice(0, 20).join(' '));

  // Skip the table of contents: the rules start at the SECOND "1. …" chapter line.
  const chapterOnes = lines.flatMap((l, i) => (/^1\. \S/.test(l) ? [i] : []));
  if (chapterOnes.length < 2) throw new CrParseError('Could not find the start of the rules');
  const start = chapterOnes[1];
  // The glossary and credits headings also appear twice (contents, then for real).
  const glossaryAt = lines.findIndex((l, i) => i > start && l.trim() === 'Glossary');
  if (glossaryAt < 0) throw new CrParseError('Could not find the glossary');
  let creditsAt = lines.findIndex((l, i) => i > glossaryAt && l.trim() === 'Credits');
  if (creditsAt < 0) creditsAt = lines.length;

  const chapters: CrChapter[] = [];
  const sections: CrSection[] = [];
  const rules: CrRule[] = [];
  const byId = new Map<string, CrRule>();
  let chapter: string | null = null;
  let last: CrRule | null = null;
  const unknown: string[] = [];

  const addRule = (rule: CrRule) => {
    if (byId.has(rule.id)) throw new CrParseError(`Rule ${rule.id} appears twice`);
    byId.set(rule.id, rule);
    rules.push(rule);
    last = rule;
  };

  for (let i = start; i < glossaryAt; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    let m: RegExpMatchArray | null;
    if ((m = line.match(RULE))) {
      addRule({ id: `${m[1]}.${m[2]}`, section: m[1], parent: null, text: m[3], examples: [], refs: ruleRefs(m[3]) });
    } else if ((m = line.match(SUB_RULE))) {
      const parent = `${m[1]}.${m[2]}`;
      addRule({ id: `${parent}${m[3]}`, section: m[1], parent, text: m[4], examples: [], refs: ruleRefs(m[4]) });
    } else if ((m = line.match(SECTION))) {
      if (!chapter) throw new CrParseError(`Section ${m[1]} before any chapter`);
      sections.push({ id: m[1], chapter, title: m[2] });
      last = null;
    } else if ((m = line.match(CHAPTER))) {
      chapter = m[1];
      chapters.push({ id: m[1], title: m[2] });
      last = null;
    } else if ((m = line.match(EXAMPLE))) {
      if (!last) throw new CrParseError(`Example with no rule above it: ${line.slice(0, 60)}`);
      const rule: CrRule = last;
      rule.examples.push(m[1]);
      for (const r of ruleRefs(m[1])) if (!rule.refs.includes(r)) rule.refs.push(r);
    } else if (last) {
      // A continuation line (a few rules carry a list or a second paragraph).
      const rule: CrRule = last;
      if (rule.examples.length) rule.examples[rule.examples.length - 1] += `\n${line}`;
      else rule.text += `\n${line}`;
      for (const r of ruleRefs(line)) if (!rule.refs.includes(r)) rule.refs.push(r);
    } else {
      unknown.push(line);
    }
  }
  if (unknown.length) {
    throw new CrParseError(`Lines outside any rule: ${unknown.slice(0, 3).join(' | ')}`);
  }

  // Glossary: blocks separated by blank lines; first line is the term.
  const glossary: CrGlossaryEntry[] = [];
  let block: string[] = [];
  const flush = () => {
    if (block.length >= 2) {
      const text = block.slice(1).join('\n');
      glossary.push({ term: block[0], text, refs: ruleRefs(text) });
    } else if (block.length === 1) {
      throw new CrParseError(`Glossary term with no definition: ${block[0]}`);
    }
    block = [];
  };
  for (let i = glossaryAt + 1; i < creditsAt; i++) {
    const line = lines[i].trim();
    if (line) block.push(line);
    else flush();
  }
  flush();

  return { effectiveDate, chapters, sections, rules, glossary };
}

/** Index for lookups: rule id → rule, and parent id → its sub-rules in order. */
export function indexRules(cr: ComprehensiveRules) {
  const byId = new Map(cr.rules.map((r) => [r.id, r]));
  const children = new Map<string, CrRule[]>();
  for (const r of cr.rules) {
    const key = r.parent ?? r.section;
    if (!children.has(key)) children.set(key, []);
    children.get(key)!.push(r);
  }
  return { byId, children };
}
