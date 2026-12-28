/**
 * What the app loads (docs/PERFORMANCE.md): opening it must not load the table or the rules engine, the council's records
 * never travel in the app, and the data that does travel keeps to a size. Read from the source files: no bundler.
 */
import fs from 'node:fs';
import path from 'node:path';

const root = path.join(__dirname, '..', '..', '..');
const ENDS = ['', '.ts', '.tsx', '.ios.ts', '.ios.tsx', '.native.ts', '.native.tsx', '.json', '/index.ts', '/index.tsx'];
const find = (at: string) => ENDS.map((e) => at + e).find((f) => fs.existsSync(f) && fs.statSync(f).isFile());

/** Every file of ours that opening `files` loads. (Types don't count, nor what is asked for later with `import()`.) */
function loads(files: string[]): Set<string> {
  const seen = new Set<string>(), todo = files.map((f) => path.join(root, f));
  while (todo.length) {
    const file = todo.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    if (!/\.tsx?$/.test(file)) continue;
    const source = fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of source.matchAll(/^\s*(?:import|export)\s+(?!type\b)([^;'"]*?\bfrom\s+)?['"]([^'"]+)['"]/gm)) {
      const names = /^\{([^}]*)\}\s*from\s*$/.exec((m[1] ?? '').trim());
      if (names && names[1].split(',').filter((n) => n.trim()).every((n) => /^\s*type\s/.test(n))) continue;
      const at = m[2].startsWith('@/') ? path.join(root, m[2].slice(2)) : m[2].startsWith('.') ? path.join(path.dirname(file), m[2]) : null;
      const found = at && find(at);
      if (found) todo.push(found);
    }
  }
  return new Set([...seen].map((f) => path.relative(root, f)));
}
const under = (files: Set<string>, re: RegExp) => [...files].filter((f) => re.test(f));
const KB = (f: string) => Math.round(fs.statSync(path.join(root, f)).size / 1024);

const TABS = fs.readdirSync(path.join(root, 'app/(tabs)')).filter((f) => f.endsWith('.tsx')).map((f) => `app/(tabs)/${f}`);
const SCREENS = (fs.readdirSync(path.join(root, 'app'), { recursive: true }) as string[]).filter((f) => f.endsWith('.tsx') && !f.startsWith('api/')).map((f) => `app/${f}`);

test('the walk finds what is there', () => {
  expect(under(loads(['app/table/[deckId].tsx']), /^rules\/engine\/live\.ts$/)).toHaveLength(1);
});

test('opening the app and its tabs loads neither the table nor the rules engine', () => {
  const start = loads(['app/_layout.tsx', ...TABS]);
  expect(under(start, /^(rules\/(engine|stack|ai|behaviour|state)\/|components\/table\/(GoldfishTable|RulesPanel)|game\/core)/)).toEqual([]);
  // 1,076 KB on 28 December 2026, 453 of them the words in both languages.
  expect([...start].reduce((n, f) => n + KB(f), 0)).toBeLessThan(1250);
});

test('the records stay on the server', () => {
  expect(under(loads(SCREENS), /records\.json|auditFaults|generated/)).toEqual([]);
});

test('data keeps to its size', () => {
  // [KB on 28 December 2026, ceiling]. The words travel with the app, both languages; the records are fetched by card.
  const sizes: Record<string, [number, number]> = { 'locales/en.json': [220, 270], 'locales/es.json': [233, 285], 'rules/data/keywords.json': [37, 60], 'rules/data/records.json': [1137, 1500] };
  for (const [f, [, most]] of Object.entries(sizes)) expect({ f, over: KB(f) > most }).toEqual({ f, over: false });
});

test('each font weight comes by its own path (the package itself brings every weight into the app: 22 MB in place of 9)', () => {
  const layout = fs.readFileSync(path.join(root, 'app/_layout.tsx'), 'utf8');
  const fonts = [...layout.matchAll(/from '@expo-google-fonts\/([^']+)'/g)].map((m) => m[1]);
  expect(fonts.filter((f) => !/^[a-z-]+\/\d00/.test(f))).toEqual([]);
  expect(fonts.length).toBeLessThanOrEqual(9);
});
