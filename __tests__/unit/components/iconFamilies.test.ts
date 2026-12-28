/** The app ships and reads only the icon families it draws with (docs/PERFORMANCE.md): 41 KB of glyph tables at the start, not 531. */
import fs from 'node:fs';
import path from 'node:path';

const root = path.join(__dirname, '..', '..', '..');
const resolver = jest.requireActual<(next?: unknown) => (c: object, n: string, p: string) => { filePath?: string }>('../../../metro.icons')();
const resolve = (from: string, name: string) => resolver({ originModulePath: path.join(root, from), resolveRequest: () => ({ filePath: 'as before' }) }, name, 'ios').filePath;

test('our icon import is our two families; a package keeps its own, and every other name is found as before', () => {
  expect(resolve('app/_layout.tsx', '@expo/vector-icons')).toBe(path.join(root, 'components/ui/iconFamilies.ts'));
  expect(resolve('node_modules/some/index.js', '@expo/vector-icons')).toBe('as before');
  expect(resolve('components/ui/iconFamilies.ts', '@expo/vector-icons/Feather')).toBe('as before');
});

test('every family the app imports is there', () => {
  const has = [...fs.readFileSync(path.join(root, 'components/ui/iconFamilies.ts'), 'utf8').matchAll(/default as (\w+)/g)].map((m) => m[1]);
  const asked = new Set<string>();
  for (const dir of ['app', 'components', 'hooks', 'services', 'styles']) for (const f of fs.readdirSync(path.join(root, dir), { recursive: true }) as string[]) {
    if (!/\.tsx?$/.test(f)) continue;
    for (const m of fs.readFileSync(path.join(root, dir, f), 'utf8').matchAll(/^import (?!type)([^;'\n]*?) from '@expo\/vector-icons'/gm)) for (const n of m[1].replace(/[{}]/g, '').split(',')) if (n.trim()) asked.add(n.trim().split(/\s+as\s+/)[0]);
  }
  expect([...asked].sort()).toEqual(['Feather', 'Ionicons']);
  expect(has).toEqual(expect.arrayContaining([...asked]));
});
