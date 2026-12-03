/**
 * Download the current Comprehensive Rules and parse them into JSON.
 *
 *   npx tsx rules/scripts/fetch-comprehensive-rules.ts            # newest TXT linked from the rules page
 *   npx tsx rules/scripts/fetch-comprehensive-rules.ts <file.txt> # parse a TXT you already have
 *
 * Writes rules/data/generated/ (gitignored):
 *   comprehensive-rules.txt   the raw download, as published
 *   comprehensive-rules.json  { effectiveDate, source, chapters, sections, rules, glossary }
 *
 * Why the output isn't committed: the rules text is Wizards' copyrighted
 * work. Reading it, and quoting single rules with a link back, is fine under
 * the Fan Content Policy for a free app; shipping a full copy inside our repo
 * or bundle is a decision to take on purpose (docs/RULES_ENGINE_PLAN.md §5.1).
 * The tests use a short excerpt instead.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseComprehensiveRules } from '../cr/parse';
import { politeFetch } from './http';

const RULES_PAGE = 'https://magic.wizards.com/en/rules';
const OUT_DIR = path.join(__dirname, '..', 'data', 'generated');

async function findTxtUrl(): Promise<string> {
  const html = await (await politeFetch(RULES_PAGE, 'text/html')).text();
  const links = [...html.matchAll(/https:\/\/media\.wizards\.com\/[^"'<>]+?\.txt/g)].map((m) => m[0]);
  if (!links.length) throw new Error(`No .txt link on ${RULES_PAGE}; the page layout may have changed`);
  // File names end in YYYYMMDD; take the newest.
  links.sort((a, b) => (a.match(/(\d{8})\.txt$/)?.[1] ?? '').localeCompare(b.match(/(\d{8})\.txt$/)?.[1] ?? ''));
  return links[links.length - 1].replace(/ /g, '%20');
}

async function main() {
  const given = process.argv[2];
  let source: string;
  let raw: string;
  if (given) {
    source = path.resolve(given);
    raw = fs.readFileSync(source, 'utf8');
  } else {
    source = await findTxtUrl();
    console.log(`Downloading ${source}`);
    raw = await (await politeFetch(source, 'text/plain')).text();
  }

  const cr = parseComprehensiveRules(raw);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, 'comprehensive-rules.txt'), raw);
  fs.writeFileSync(
    path.join(OUT_DIR, 'comprehensive-rules.json'),
    JSON.stringify({ source, ...cr }, null, 1),
  );
  console.log(
    `Effective ${cr.effectiveDate}: ${cr.chapters.length} chapters, ${cr.sections.length} sections, ` +
      `${cr.rules.length} rules, ${cr.glossary.length} glossary terms → ${OUT_DIR}`,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
