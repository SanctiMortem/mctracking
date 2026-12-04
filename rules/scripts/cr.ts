/**
 * Look up the local Comprehensive Rules (download first with fetch-comprehensive-rules.ts).
 *
 *   npx tsx rules/scripts/cr.ts 702.19b            # one rule
 *   npx tsx rules/scripts/cr.ts 117.1 --all        # a rule and its sub-rules
 *   npx tsx rules/scripts/cr.ts section 307        # a whole section
 *   npx tsx rules/scripts/cr.ts search "untap step" [n]
 *   npx tsx rules/scripts/cr.ts glossary Flash
 */
import { cr, crEffectiveDate, crGlossary, crSearch, crSection, crWithSubrules } from '../cr/lookup';
import type { CrRule } from '../cr/parse';

const show = (r: CrRule) => `${r.id} ${r.text}${r.examples.map((e) => `\n    ${e}`).join('')}`;
const [a, b, c] = process.argv.slice(2);
if (!a) {
  console.log(`Comprehensive Rules effective ${crEffectiveDate()}. Usage: cr.ts <rule> [--all] | section <n> | search <words> [n] | glossary <term>`);
} else if (a === 'section') {
  console.log(crSection(b).map(show).join('\n'));
} else if (a === 'search') {
  console.log(crSearch(b, Number(c) || 10).map(show).join('\n\n'));
} else if (a === 'glossary') {
  const g = crGlossary(b);
  console.log(g ? `${g.term}\n${g.text}` : 'not found');
} else {
  const rs = b === '--all' ? crWithSubrules(a) : [cr(a)].filter((x): x is CrRule => !!x);
  console.log(rs.length ? rs.map(show).join('\n') : `${a} not found`);
}
