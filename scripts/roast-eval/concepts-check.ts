/**
 * Checks the concept map (services/rulesCheck/concepts.ts) against the local Comprehensive Rules:
 * every rule number and glossary entry must exist. Run it after a new edition.
 *
 *   npx tsx scripts/roast-eval/concepts-check.ts [--show]     RULES_DATA as in rules.ts
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parseComprehensiveRules } from '../../rules/cr/parse';
import { CONCEPTS, CONCEPT_IDS, type Concept } from '../../services/rulesCheck/concepts';
import { buildRulesIndex, conceptRules } from '../../services/rulesCheck/lookup';

const DATA = process.env.RULES_DATA ?? join(__dirname, '../../rules/data/generated');
const idx = buildRulesIndex(parseComprehensiveRules(readFileSync(join(DATA, 'comprehensive-rules.txt'), 'utf8')));
let bad = 0;
for (const id of CONCEPT_IDS) {
  const c: Concept = CONCEPTS[id];
  const gone = [...c.rules.filter((r) => !idx.byId.has(r.replace('*', ''))), ...(c.glossary ?? []).filter((g) => !idx.glossary.has(g))];
  bad += gone.length;
  const rules = conceptRules(idx, id);
  if (gone.length) console.log('MISSING', id, gone.join(', '));
  if (process.argv.includes('--show')) console.log(`${id}: ${rules.length} rules, ${rules.reduce((n, r) => n + r.text.length, 0)} characters\n${rules.map((r) => `   ${r.id} ${r.text.slice(0, 90)}`).join('\n')}`);
}
console.log(`${CONCEPT_IDS.length} concepts, edition ${idx.edition}: ${bad ? `${bad} missing` : 'all found'}`);
process.exit(bad ? 1 : 0);
