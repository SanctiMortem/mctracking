/**
 * Trigger bench: classic trigger scenarios played end to end through
 * detect → stack → resolve → state-based actions → triggers again, using the
 * real records (council records from rules.db, the reader re-run on the
 * rest), compared with answers a judge worked out from the Comprehensive Rules.
 *
 *   npx tsx rules/scripts/trigger-bench.ts [path/to/rules.db]
 *
 * The same scenarios run in the unit tests (__tests__/unit/rules/triggerScenarios.test.ts)
 * with records read from inline card text, so they also run without the database.
 */
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import type { CardDef } from '@/game/types';
import { readCard } from '../behaviour/read';
import type { CardBehaviour } from '../behaviour/types';
import { keywordMatcher } from '../oracle/analyze';
import { SCENARIOS } from '../engine/scenarios';
import type { SandboxCard } from '../engine/sandbox';

const file = process.argv[2] ?? path.join(__dirname, '..', 'data', 'generated', 'rules.db');
const db = new DatabaseSync(file, { readOnly: true });
const kw = db.prepare('SELECT name, kind, rule FROM keywords').all() as { name: string; kind: string; rule: string | null }[];
const ctx = {
  keywords: keywordMatcher(kw.filter((k) => k.kind === 'ability').map((k) => k.name)),
  keywordRules: new Map(kw.filter((k) => k.rule).map((k) => [k.name.toLowerCase(), k.rule!])),
};
const q = db.prepare(`SELECT c.oracle_id, c.name, c.type_line, c.oracle_text, c.power, c.toughness, c.colors, c.mana_cost, b.source, b.json
  FROM cards c LEFT JOIN behaviours_latest b ON b.oracle_id = c.oracle_id WHERE c.name = ?`);

/** Mana value from a mana cost like "{2}{G}{G}" (202.3); X counts as 0, hybrid as 1, {2/W} as 2. */
function manaValueOf(cost: string | null): number | null {
  if (cost == null) return null;
  return [...cost.matchAll(/\{([^}]+)\}/g)].reduce((t, [, sym]) => t + (/^\d+$/.test(sym) ? Number(sym) : sym === 'X' ? 0 : /^2\//.test(sym) ? 2 : 1), 0);
}

const sources: Record<string, string> = {};
function card(name: string): SandboxCard {
  const r = q.get(name) as Record<string, string | null> | undefined;
  if (!r) throw new Error(`No card named ${name} in ${file}`);
  const def: CardDef = { id: name, name, typeLine: r.type_line, oracleText: null, imageNormal: null, imageSmall: null, faces: null, colors: r.colors ? (JSON.parse(r.colors) as string[]) : [], manaValue: manaValueOf(r.mana_cost), power: r.power, toughness: r.toughness };
  let behaviour: CardBehaviour;
  if (r.source === 'council') {
    behaviour = { oracleId: r.oracle_id!, name, faces: JSON.parse(r.json!), source: 'council', version: 2, schema: 1 } as CardBehaviour;
  } else {
    // Re-run the reader so the bench sees today's reader, not the one the database was built with.
    behaviour = readCard({ oracle_id: r.oracle_id!, name, oracle_text: r.oracle_text ?? '', type_line: r.type_line ?? '' }, ctx);
  }
  sources[name] = behaviour.source;
  return { def, behaviour };
}

let pass = 0, total = 0;
for (const s of SCENARIOS) {
  let checks: { what: string; want: unknown; got: unknown }[];
  let extra: string[] = [];
  try {
    const r = s.play(card);
    checks = r.checks;
    extra = [
      `order: ${r.sandbox.order().join(' → ')}`,
      ...(r.sandbox.manual.length ? [`manual: ${[...new Set(r.sandbox.manual)].join(' | ')}`] : []),
      ...(r.sandbox.asked.length ? [`asked: ${r.sandbox.asked.map((x) => `${x.q.text} → ${JSON.stringify(x.a)}`).join(' | ')}`] : []),
      ...(r.sandbox.unsure.length ? [`detector unsure: ${[...new Set(r.sandbox.unsure)].join(' | ')}`] : []),
    ];
  } catch (e) {
    checks = [{ what: 'ran', want: 'no error', got: String(e) }];
  }
  const ok = checks.filter((c) => JSON.stringify(c.want) === JSON.stringify(c.got)).length;
  pass += ok; total += checks.length;
  console.log(`\n${s.id} ${s.title} — ${ok}/${checks.length}`);
  for (const c of checks) console.log(`  ${JSON.stringify(c.want) === JSON.stringify(c.got) ? '✓' : '✗'} ${c.what}: want ${JSON.stringify(c.want)} got ${JSON.stringify(c.got)}`);
  for (const x of extra) console.log(`  ${x}`);
}
console.log(`\nRecords: ${Object.entries(sources).map(([n, s]) => `${n} (${s})`).join(', ')}`);
console.log(`\nTOTAL ${pass}/${total}`);
