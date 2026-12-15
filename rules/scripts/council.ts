/**
 * Council tooling (docs/RULES_ENGINE_PLAN.md §6): pick the next cards, hand
 * them to the writers, check what comes back, and file the result.
 *
 *   npx tsx rules/scripts/council.ts coverage              # how much is understood, by group
 *   npx tsx rules/scripts/council.ts queue                 # cards still to do, in priority order
 *   npx tsx rules/scripts/council.ts export <batch> [n]    # next n (default 25) → generated/council/<batch>/input.json
 *   npx tsx rules/scripts/council.ts validate <file.json>  # a writer's or checker's file against the schema
 *   npx tsx rules/scripts/council.ts diff <batch>          # where writers a.json and b.json differ
 *   npx tsx rules/scripts/council.ts accept <batch>        # final.json → rules/data/behaviours/<batch>.json + disputed list
 *
 * Priority: cards in decks people added in the app (most decks first; run
 * app-decks.ts to refresh), then EDHREC's most-played (the top `TOP`). Cards whose latest
 * record is complete are skipped, as are cards waiting on the disputed list.
 *
 * Work files live in rules/data/generated/council/ (gitignored: they hold
 * card text and rulings). Only accepted records and the disputed list are committed.
 */
import fs from 'node:fs';
import path from 'node:path';
// eslint-disable-next-line import/no-unresolved
import { DatabaseSync } from 'node:sqlite';
import { BEHAVIOURS_DIR, recordProblems, type CouncilFile, type CouncilRecord, type RulingCheck } from '../behaviour/store';
import { validateFaces } from '../behaviour/validate';

const GEN = path.join(__dirname, '..', 'data', 'generated');
const WORK = path.join(GEN, 'council');
const DISPUTED = path.join(BEHAVIOURS_DIR, 'disputed.json');
/** How far down EDHREC's most-played list the queue reaches (plan §6: 500, then 2,000, then the rest). */
const TOP = 2000;

interface Disputed {
  /** Two readings that can't both be right; Gabo picks. */
  disputed: { oracleId: string; name: string; batch: string; question: string; readingA: string; readingB: string }[];
  /** Cards the schema can't describe yet, with the concept that is missing. */
  blocked: { oracleId: string; name: string; batch: string; missing: string }[];
}

const readJson = <T>(f: string, fallback: T): T => (fs.existsSync(f) ? (JSON.parse(fs.readFileSync(f, 'utf8')) as T) : fallback);
const openDb = () => {
  const f = path.join(GEN, 'rules.db');
  if (!fs.existsSync(f)) throw new Error('Run rules/scripts/build-rules-db.ts first');
  return new DatabaseSync(f, { readOnly: true });
};

interface QueueItem { oracleId: string; name: string; why: string }

function appCards(db: DatabaseSync): { oracleId: string; name: string; decks: number }[] {
  const app = readJson<{ cards: { name: string; oracleId: string | null; decks: number }[]; commanders: string[] } | null>(path.join(GEN, 'app-decks.json'), null);
  if (!app) return [];
  const byName = db.prepare('SELECT oracle_id FROM card_names WHERE name_lower = ?');
  const out = new Map<string, { oracleId: string; name: string; decks: number }>();
  const add = (name: string, decks: number) => {
    const id = (byName.get(name.toLowerCase()) as { oracle_id: string } | undefined)?.oracle_id ?? (byName.get(name.split(' // ')[0].toLowerCase()) as { oracle_id: string } | undefined)?.oracle_id;
    if (id && !out.has(id)) out.set(id, { oracleId: id, name, decks });
  };
  for (const c of app.cards) add(c.name, c.decks);
  for (const c of app.commanders) add(c, 1);
  return [...out.values()];
}

function queue(db: DatabaseSync): QueueItem[] {
  const complete = db.prepare('SELECT complete, source FROM behaviours_latest WHERE oracle_id = ?');
  const waiting = readJson<Disputed>(DISPUTED, { disputed: [], blocked: [] });
  const skip = new Set([...waiting.disputed, ...waiting.blocked].map((d) => d.oracleId));
  // To do: only the reader has looked at it, and something is still open.
  const todo = (id: string) => {
    const r = complete.get(id) as { complete: number; source: string } | undefined;
    return !skip.has(id) && r?.complete === 0 && r.source === 'reader';
  };
  const out: QueueItem[] = [];
  const seen = new Set<string>();
  for (const c of appCards(db).sort((a, b) => b.decks - a.decks || a.name.localeCompare(b.name))) {
    if (todo(c.oracleId) && !seen.has(c.oracleId)) (seen.add(c.oracleId), out.push({ oracleId: c.oracleId, name: c.name, why: `in ${c.decks} app deck${c.decks === 1 ? '' : 's'}` }));
  }
  const top = db.prepare(`SELECT oracle_id, name, edhrec_rank r FROM cards WHERE commander_legal = 1 AND edhrec_rank IS NOT NULL ORDER BY edhrec_rank LIMIT ${TOP}`).all() as { oracle_id: string; name: string; r: number }[];
  top.forEach((c, i) => {
    if (todo(c.oracle_id) && !seen.has(c.oracle_id)) (seen.add(c.oracle_id), out.push({ oracleId: c.oracle_id, name: c.name, why: `most-played #${i + 1}` }));
  });
  return out;
}

function coverage(db: DatabaseSync) {
  const pct = (done: number, all: number) => `${done}/${all} (${all ? ((done / all) * 100).toFixed(1) : '0'}%)`;
  const complete = db.prepare('SELECT complete, source FROM behaviours_latest WHERE oracle_id = ?');
  const app = appCards(db);
  if (app.length) {
    const rows = app.map((c) => complete.get(c.oracleId) as { complete: number; source: string });
    console.log(`cards in app decks:  ${pct(rows.filter((r) => r.complete).length, rows.length)}  · by council: ${rows.filter((r) => r.source === 'council').length}`);
  } else console.log('cards in app decks:  (run rules/scripts/app-decks.ts)');
  for (const n of [100, 500, 2000]) {
    const r = db.prepare(`SELECT SUM(b.complete) done, COUNT(*) n_all FROM (SELECT oracle_id FROM cards WHERE commander_legal = 1 AND edhrec_rank IS NOT NULL ORDER BY edhrec_rank LIMIT ${n}) c JOIN behaviours_latest b USING (oracle_id)`).get() as { done: number; n_all: number };
    console.log(`most-played ${String(n).padEnd(5)}:   ${pct(r.done, r.n_all)}`);
  }
  const all = db.prepare('SELECT SUM(b.complete) done, COUNT(*) n_all FROM cards c JOIN behaviours_latest b USING (oracle_id) WHERE c.commander_legal = 1').get() as { done: number; n_all: number };
  console.log(`all Commander-legal: ${pct(all.done, all.n_all)}`);
  const w = readJson<Disputed>(DISPUTED, { disputed: [], blocked: [] });
  console.log(`waiting for Gabo: ${w.disputed.length} disputed · blocked on vocabulary: ${w.blocked.length} · still queued: ${queue(db).length}`);
}

function exportBatch(db: DatabaseSync, batch: string, n: number) {
  const dir = path.join(WORK, batch);
  fs.mkdirSync(dir, { recursive: true });
  // Cards already handed to a batch that hasn't been accepted yet are not handed out twice.
  const inFlight = new Set<string>();
  for (const b of fs.readdirSync(WORK)) {
    if (b === batch || fs.existsSync(path.join(BEHAVIOURS_DIR, `${b}.json`))) continue;
    for (const c of readJson<{ cards: { oracleId: string }[] }>(path.join(WORK, b, 'input.json'), { cards: [] }).cards) inFlight.add(c.oracleId);
  }
  // `--only "<name>,<name>"` (or a file of names, one per line, after `--only @`): exactly those cards, queued or not
  // (one deck's pass: the council also confirms readings the reader got complete).
  const onlyArg = process.argv.indexOf('--only');
  const only = onlyArg > 0 ? (process.argv[onlyArg + 1].startsWith('@') ? fs.readFileSync(process.argv[onlyArg + 1].slice(1), 'utf8').split('\n') : process.argv[onlyArg + 1].split(',')).map((x) => x.trim()).filter(Boolean) : null;
  const byName = db.prepare('SELECT oracle_id FROM card_names WHERE name_lower = ?');
  const picked = only
    ? only.map((name) => ({ name, oracleId: (byName.get(name.toLowerCase()) as { oracle_id: string } | undefined)?.oracle_id ?? '', why: 'asked for by name' })).filter((q) => q.oracleId && !inFlight.has(q.oracleId)).slice(0, n)
    : queue(db).filter((q) => !inFlight.has(q.oracleId)).slice(0, n);
  const card = db.prepare('SELECT name, layout, mana_cost, type_line, oracle_text, power, toughness, loyalty, keywords, faces FROM cards WHERE oracle_id = ?');
  const rulings = db.prepare('SELECT published_at, comment FROM rulings WHERE oracle_id = ? ORDER BY published_at');
  const tags = db.prepare('SELECT t.label FROM card_tags ct JOIN tags t ON t.tag_id = ct.tag_id WHERE ct.oracle_id = ?');
  const draft = db.prepare('SELECT json FROM behaviours WHERE oracle_id = ? AND version = 1');
  const kwRule = db.prepare('SELECT rule FROM keywords WHERE lower(name) = ? AND rule IS NOT NULL');
  const rule = db.prepare('SELECT id, text FROM cr_rules WHERE id = ? OR id LIKE ? ORDER BY id LIMIT 6');
  const cards = picked.map((q) => {
    const c = card.get(q.oracleId) as Record<string, string | null>;
    const faces = c.faces ? (JSON.parse(c.faces) as { name: string; mana_cost?: string; type_line?: string; oracle_text?: string; power?: string; toughness?: string; loyalty?: string }[]) : null;
    const keywords = JSON.parse(c.keywords ?? '[]') as string[];
    return {
      oracleId: q.oracleId, name: c.name, why: q.why, layout: c.layout, typeLine: c.type_line,
      faces: faces
        ? faces.map((f) => ({ name: f.name, manaCost: f.mana_cost, typeLine: f.type_line, text: f.oracle_text, power: f.power, toughness: f.toughness, loyalty: f.loyalty }))
        : [{ name: c.name, manaCost: c.mana_cost, typeLine: c.type_line, text: c.oracle_text, power: c.power, toughness: c.toughness, loyalty: c.loyalty }],
      keywords: keywords.map((k) => {
        const r = (kwRule.get(k.toLowerCase()) as { rule: string } | undefined)?.rule;
        return { name: k, rule: r ?? null, text: r ? (rule.all(r, `${r}a`) as { id: string; text: string }[]).map((x) => `${x.id} ${x.text}`).join(' ').slice(0, 900) : null };
      }),
      rulings: (rulings.all(q.oracleId) as { published_at: string; comment: string }[]).map((r) => ({ date: r.published_at, text: r.comment })),
      tags: (tags.all(q.oracleId) as { label: string }[]).map((t) => t.label),
      readerDraft: JSON.parse((draft.get(q.oracleId) as { json: string }).json),
    };
  });
  fs.writeFileSync(path.join(dir, 'input.json'), JSON.stringify({ batch, cards }, null, 1));
  console.log(`${batch}: ${cards.length} cards → ${path.relative(process.cwd(), path.join(dir, 'input.json'))}`);
}

/** A writer's file: { "<oracleId>": { "faces": [...] } }. A checker's: { agreed: {…}, disputed: […], blocked: […] }. */
function validateFile(file: string): number {
  const j = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
  const records = (j.agreed ?? j) as Record<string, { faces?: unknown; checks?: RulingCheck[] }>;
  let bad = 0;
  for (const [id, r] of Object.entries(records)) {
    const problems = 'checks' in r || j.agreed
      ? recordProblems({ name: id, typeLine: (r as { typeLine?: string }).typeLine ?? '', faces: r.faces as CouncilRecord['faces'], checks: r.checks })
      : validateFaces(r.faces);
    if (problems.length) {
      bad++;
      console.log(`✗ ${id}\n   ${problems.slice(0, 8).join('\n   ')}`);
    }
  }
  console.log(`${Object.keys(records).length - bad} of ${Object.keys(records).length} records fit the schema`);
  return bad;
}

const canon = (v: unknown): string =>
  JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));

function diff(batch: string) {
  const dir = path.join(WORK, batch);
  const input = readJson<{ cards: { oracleId: string; name: string }[] }>(path.join(dir, 'input.json'), { cards: [] });
  const a = readJson<Record<string, { faces: unknown }>>(path.join(dir, 'a.json'), {});
  const b = readJson<Record<string, { faces: unknown }>>(path.join(dir, 'b.json'), {});
  const lines = input.cards.map((c) => {
    const [x, y] = [a[c.oracleId], b[c.oracleId]];
    const state = !x || !y ? `missing from ${!x ? 'a' : ''}${!x && !y ? ' and ' : ''}${!y ? 'b' : ''}` : canon(x.faces) === canon(y.faces) ? 'identical' : 'differ';
    return `${state.padEnd(20)} ${c.oracleId}  ${c.name}`;
  });
  console.log(lines.sort().join('\n'));
}

function accept(db: DatabaseSync, batch: string) {
  const dir = path.join(WORK, batch);
  const final = JSON.parse(fs.readFileSync(path.join(dir, 'final.json'), 'utf8')) as {
    agreed: Record<string, { faces: CouncilRecord['faces']; checks?: RulingCheck[]; notes?: string }>;
    disputed?: { oracleId: string; question: string; readingA: string; readingB: string }[];
    blocked?: { oracleId: string; missing: string }[];
  };
  const card = db.prepare('SELECT name, type_line FROM cards WHERE oracle_id = ?');
  const info = (id: string) => card.get(id) as { name: string; type_line: string | null } | undefined;
  const waiting = readJson<Disputed>(DISPUTED, { disputed: [], blocked: [] });
  const records: CouncilFile['records'] = {};
  for (const [id, r] of Object.entries(final.agreed)) {
    const c = info(id);
    if (!c) throw new Error(`${id} is not a card`);
    const rec: CouncilRecord = { name: c.name, typeLine: c.type_line ?? '', faces: r.faces, ...(r.checks?.length ? { checks: r.checks } : {}), ...(r.notes ? { notes: r.notes } : {}) };
    const problems = recordProblems(rec);
    if (problems.length) {
      console.log(`✗ ${c.name}: ${problems.slice(0, 4).join('; ')}`);
      waiting.blocked.push({ oracleId: id, name: c.name, batch, missing: problems[0].startsWith('left in words') ? problems[0] : `record failed its checks: ${problems[0]}` });
    } else records[id] = rec;
  }
  for (const d of final.disputed ?? []) waiting.disputed.push({ oracleId: d.oracleId, name: info(d.oracleId)?.name ?? '?', batch, question: d.question, readingA: d.readingA, readingB: d.readingB });
  for (const b of final.blocked ?? []) waiting.blocked.push({ oracleId: b.oracleId, name: info(b.oracleId)?.name ?? '?', batch, missing: b.missing });
  const dedupe = <T extends { oracleId: string }>(xs: T[]) => [...new Map(xs.filter((x) => !(x.oracleId in records)).map((x) => [x.oracleId, x])).values()];
  waiting.disputed = dedupe(waiting.disputed);
  waiting.blocked = dedupe(waiting.blocked);
  fs.mkdirSync(BEHAVIOURS_DIR, { recursive: true });
  const file: CouncilFile = { batch, createdAt: new Date().toISOString(), by: 'council: 2 writers + checker', records };
  fs.writeFileSync(path.join(BEHAVIOURS_DIR, `${batch}.json`), `${JSON.stringify(file, null, 1)}\n`);
  fs.writeFileSync(DISPUTED, `${JSON.stringify(waiting, null, 1)}\n`);
  writeDisputedDoc(waiting);
  console.log(`${batch}: ${Object.keys(records).length} accepted · ${(final.disputed ?? []).length} disputed · ${(final.blocked ?? []).length} blocked`);
}

function writeDisputedDoc(w: Disputed) {
  const lines = [
    '# Card readings waiting for a decision',
    '',
    'Written by `rules/scripts/council.ts accept`; the data is `disputed.json`. Do not edit by hand.',
    '',
    `## Disputed (${w.disputed.length})`,
    '',
    'The two writers read the card differently and the rulings did not settle it. Pick A or B (or neither).',
    '',
    ...w.disputed.flatMap((d) => [`### ${d.name}`, '', d.question, '', `- **A:** ${d.readingA}`, `- **B:** ${d.readingB}`, '']),
    `## Blocked on vocabulary (${w.blocked.length})`,
    '',
    'The schema cannot describe these yet. Each line names what is missing; cards that share a gap are fixed together by extending `rules/behaviour/types.ts`.',
    '',
    ...w.blocked.sort((a, b) => a.missing.localeCompare(b.missing)).map((b) => `- **${b.name}** — ${b.missing}`),
    '',
  ];
  fs.writeFileSync(path.join(BEHAVIOURS_DIR, 'DISPUTED.md'), lines.join('\n'));
}

function main() {
  const [cmd, arg, arg2] = process.argv.slice(2);
  if (cmd === 'validate') process.exit(validateFile(arg) ? 1 : 0);
  if (cmd === 'diff') return diff(arg);
  // After editing disputed.json by hand (a decision made, a gap closed): rewrite DISPUTED.md.
  if (cmd === 'doc') return writeDisputedDoc(readJson<Disputed>(DISPUTED, { disputed: [], blocked: [] }));
  const db = openDb();
  if (cmd === 'coverage') return coverage(db);
  if (cmd === 'queue') {
    const q = queue(db);
    console.log(q.map((c) => `${c.name}  (${c.why})`).join('\n'));
    return console.log(`\n${q.length} cards queued`);
  }
  if (cmd === 'export') return exportBatch(db, arg, Number(arg2 ?? 25));
  if (cmd === 'accept') return accept(db, arg);
  throw new Error('Usage: council.ts coverage | queue | export <batch> [n] [--only names|@file] | validate <file> | diff <batch> | accept <batch>');
}

main();
