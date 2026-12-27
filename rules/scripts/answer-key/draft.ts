/**
 * Drafts into the key (rules/scripts/answer-key/README.md). A draft: [{ "id", "facts": [ [check, …] | { "manual": "why" }, … ] }], one entry per
 * expected fact, in the auditor's order.
 *
 *   npx tsx rules/scripts/answer-key/draft.ts lint draft.json --items dir     # form, and whether the moments and plays it names are there (dir: show.ts --out). Nothing of results
 *   npx tsx rules/scripts/answer-key/draft.ts merge --round 6 a.json b.json   # into rules/data/answer-key/round6.json, with the auditors' words; a fact already there is replaced
 *   npx tsx rules/scripts/answer-key/draft.ts patch a.json …                  # single facts after a look at what failed: { "R6-001.2": { "class": "a", "why": "…", "checks": […] } }
 */
import fs from 'node:fs';
import path from 'node:path';
import { KEY_DIR, corrections, expectedOf, patched, readKey, type Patches, writeKey, type Fact, type Item } from './key';
import { malformed, momentOf, type Check } from './checks';
import type { Trace } from './trace';

interface Draft { id: string; facts: (Check[] | { manual: string })[] }
const args = process.argv.slice(2), files = args.slice(1).filter((a, i, l) => /\.json$/.test(a) && !l[i - 1]?.startsWith('--'));
const opt = (k: string) => { const i = args.indexOf(`--${k}`); return i < 0 ? undefined : args[i + 1]; };
const drafts = args[0] === 'patch' ? [] : files.flatMap((f) => JSON.parse(fs.readFileSync(f, 'utf8')) as Draft[]);

if (args[0] === 'lint') {
  const all = new Map([...new Set(drafts.map((d) => Number(d.id.match(/^R(\d+)[a-z]?-/)![1])))].flatMap((r) => expectedOf(r)).map((e) => [e.id, e]));
  let bad = 0;
  const say = (l: string) => { bad++; console.log(l); };
  for (const d of drafts) {
    const e = all.get(d.id);
    if (!e) { say(`${d.id}: no such item`); continue; }
    if (d.facts.length !== e.expect.length) say(`${d.id}: ${d.facts.length} facts, ${e.expect.length} expected`);
    const text = fs.readFileSync(path.join(opt('items')!, `${d.id}.txt`), 'utf8'), tr = { lines: text.slice(text.indexOf('\n=== ')).split('\n').map((t) => ({ text: t })) } as unknown as Trace;
    d.facts.forEach((f, i) => {
      if (!Array.isArray(f)) { if (typeof f?.manual !== 'string') say(`${d.id}.${i}: neither a list of checks nor manual`); return; }
      if (!f.length) say(`${d.id}.${i}: checks nothing`);
      const each = (c: Check) => {
        const no = malformed(c);
        for (const m of no) say(`${d.id}.${i}: ${m}`);
        if (no.length) return;
        if ('any' in c) { c.any.flat().forEach(each); return; }
        const r = c as Record<string, unknown>;
        for (const k of ['at', 'from', 'to', 'since']) if (typeof r[k] === 'string') try { momentOf(tr, r[k] as string); } catch (x) { say(`${d.id}.${i}: ${(x as Error).message}`); }
        for (const k of ['refused', 'allowed']) if (typeof r[k] === 'string' && !tr.lines.some((l) => /^> /.test(l.text) && new RegExp(r[k] as string, 'i').test(l.text.slice(2)))) say(`${d.id}.${i}: no such play in the timeline: "${r[k] as string}"`);
      };
      f.forEach(each);
    });
  }
  console.log(bad ? `${bad} to put right` : `${drafts.length} items, the form is right`);
} else if (args[0] === 'merge') {
  const right = corrections(), round = Number(opt('round')), had = new Map((fs.existsSync(path.join(KEY_DIR, `round${round}.json`)) ? readKey(round) : []).map((i) => [i.id, i])), by = new Map(drafts.map((d) => [d.id, d]));
  const items = expectedOf(round).flatMap((e): Item[] => {
    const d = by.get(e.id), was = had.get(e.id);
    if (!d) return was ? [was] : [];
    if (d.facts.length !== e.expect.length) throw new Error(`${e.id}: ${d.facts.length} facts for ${e.expect.length}`);
    return [{ id: e.id, facts: [...d.facts.map((f, i): Fact => ({ what: right[`${e.id}.${i}`]?.what ?? e.expect[i].what, rule: right[`${e.id}.${i}`]?.rule ?? e.expect[i].rule, ...(right[`${e.id}.${i}`] ? { corrected: right[`${e.id}.${i}`].why } : {}), ...(Array.isArray(f) ? { checks: f } : { manual: f.manual }) })), ...(was?.facts.filter((f) => f.added) ?? [])] }];
  });
  writeKey(round, items);
  console.log(`round ${round}: ${items.length} items, ${items.reduce((n, i) => n + i.facts.length, 0)} facts, ${items.flatMap((i) => i.facts).filter((f) => f.manual).length} manual`);
} else if (args[0] === 'patch') {
  const all = Object.assign({}, ...files.map((f) => JSON.parse(fs.readFileSync(f, 'utf8')) as Patches)) as Patches;
  for (const r of new Set(Object.keys(all).map((k) => Number(k.match(/^R(\d+)/)![1])))) { writeKey(r, patched(readKey(r), all)); console.log(`round ${r}: ${Object.keys(all).filter((k) => new RegExp(`^R${r}[a-z]?-`).test(k)).length} facts patched`); }
} else console.log('lint, merge or patch');
